using System;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Security.Claims;
using System.Text;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.ResponseCompression;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.IdentityModel.Tokens;
using Npgsql;
using TanaadCollege.Api.Data;
using TanaadCollege.Api.Services;

var builder = WebApplication.CreateBuilder(args);

// ─── 1. Database Connection ────────────────────────────────────────────────
// DATABASE_URL is environment-only. Do not put database credentials in
// appsettings.json or source control.
var databaseUrl = Environment.GetEnvironmentVariable("DATABASE_URL")
    ?? throw new InvalidOperationException("DATABASE_URL environment variable is not set.");
var connectionString = ConvertDatabaseUrl(databaseUrl);

builder.Services.AddDbContext<TanaadDbContext>(options =>
{
    options.UseNpgsql(connectionString);
});

// ─── 2. JWT Authentication ─────────────────────────────────────────────────
var jwtSecret   = Environment.GetEnvironmentVariable("JWT_SECRET")
               ?? throw new InvalidOperationException("JWT_SECRET environment variable is not set.");
if (jwtSecret.Length < 32)
    throw new InvalidOperationException("JWT_SECRET must be at least 32 characters.");
var jwtIssuer   = builder.Configuration["Jwt:Issuer"]   ?? "TanaadCollege";
var jwtAudience = builder.Configuration["Jwt:Audience"] ?? "TanaadCollegeUsers";

builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer           = true,
            ValidateAudience         = true,
            ValidateLifetime         = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer              = jwtIssuer,
            ValidAudience            = jwtAudience,
            IssuerSigningKey         = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSecret)),
            ClockSkew                = TimeSpan.FromMinutes(1),
            NameClaimType            = ClaimTypes.Name,
            RoleClaimType            = ClaimTypes.Role
        };
        options.Events = new JwtBearerEvents
        {
            // A signature-valid token is not enough: the user must still
            // exist, be active, and carry the current token version.
            // Role is refreshed from the database so demotions apply
            // immediately. Any doubt fails closed.
            OnTokenValidated = async context =>
            {
                var principal = context.Principal;
                var sub = principal?.FindFirst(JwtRegisteredClaimNames.Sub)?.Value
                       ?? principal?.FindFirst(ClaimTypes.NameIdentifier)?.Value;
                var versionClaim = principal?.FindFirst("tokenVersion")?.Value;
                if (principal == null
                    || !int.TryParse(sub, out var userId)
                    || !int.TryParse(versionClaim, out var tokenVersion))
                {
                    context.Fail("Invalid token.");
                    return;
                }

                var db = context.HttpContext.RequestServices
                    .GetRequiredService<TanaadDbContext>();
                var user = await db.Users
                    .Include(u => u.Role)
                    .AsNoTracking()
                    .FirstOrDefaultAsync(u => u.Id == userId);

                if (user == null || !user.IsActive
                    || user.TokenVersion != tokenVersion
                    || string.IsNullOrWhiteSpace(user.Role?.Name))
                {
                    context.Fail("Session is no longer valid.");
                    return;
                }

                if (principal.Identity is ClaimsIdentity identity)
                {
                    foreach (var claim in identity.FindAll(ClaimTypes.Role).ToList())
                        identity.RemoveClaim(claim);
                    foreach (var claim in identity.FindAll("role").ToList())
                        identity.RemoveClaim(claim);
                    identity.AddClaim(new Claim(ClaimTypes.Role, user.Role.Name));
                }
            }
        };
    });

builder.Services.AddAuthorization();

// ─── 3. Rate Limiting (login brute-force protection) ──────────────────────
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("login", httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 10,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0
            }));
    options.OnRejected = async (context, cancellationToken) =>
    {
        context.HttpContext.Response.ContentType = "application/json";
        await context.HttpContext.Response.WriteAsJsonAsync(
            new { message = "Too many login attempts. Please wait a minute and try again." },
            cancellationToken);
    };
});

// ─── 4. Application Services ───────────────────────────────────────────────
builder.Services.AddScoped<ISchedulingConflictService, SchedulingConflictService>();
builder.Services.AddScoped<IFeeLedgerService, FeeLedgerService>();
builder.Services.AddScoped<IExamGradingService, ExamGradingService>();
builder.Services.AddScoped<IBranchScopeService, BranchScopeService>();
builder.Services.AddScoped<IMonthlyLedgerService, MonthlyLedgerService>();

// ─── 5. Controllers & JSON ─────────────────────────────────────────────────
builder.Services.AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.ReferenceHandler = ReferenceHandler.IgnoreCycles;
        // Null fields stay present in responses; the frontend relies on
        // stable shapes (e.g. lastLoginAt: null).
    });

// Consistent validation-error shape: { message, errors: { field: [..] } }
builder.Services.Configure<ApiBehaviorOptions>(options =>
{
    options.InvalidModelStateResponseFactory = context =>
    {
        var errors = context.ModelState
            .Where(e => e.Value != null && e.Value.Errors.Count > 0)
            .ToDictionary(
                e => e.Key,
                e => e.Value!.Errors.Select(err => err.ErrorMessage).ToArray());
        return new BadRequestObjectResult(new { message = "Validation failed.", errors });
    };
});

// The frontend is served from this same origin, so no CORS policy is needed.

// Response compression (brotli/gzip) for API JSON and static assets.
// The host may already compress; the middleware skips responses that
// already carry a Content-Encoding, so there is no double compression.
builder.Services.AddResponseCompression(options =>
{
    options.EnableForHttps = true;
    options.Providers.Add<BrotliCompressionProvider>();
    options.Providers.Add<GzipCompressionProvider>();
    options.MimeTypes = ResponseCompressionDefaults.MimeTypes.Concat(
        new[] { "application/json", "image/svg+xml" });
});

// ─── 6. OpenAPI (Development only) ─────────────────────────────────────────
if (builder.Environment.IsDevelopment())
{
    builder.Services.AddOpenApi();
}

var app = builder.Build();

// ─── 7. Database Init & Seeding ────────────────────────────────────────────
// If init fails the app still starts so /api/health can report unhealthy,
// but the failure is logged as an error, never silently swallowed.
try
{
    using var scope = app.Services.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<TanaadDbContext>();
    DbInitializer.Initialize(db);
    app.Logger.LogInformation("✅ Database connected and initialized successfully.");
}
catch (Exception ex)
{
    app.Logger.LogError(ex,
        "❌ Database initialization FAILED. The app will start, but /api/health will report unhealthy until the database is reachable and initialized.");
}

// ─── 8. HTTP Pipeline ──────────────────────────────────────────────────────
// Global exception handler: log details server-side, return a generic
// JSON message. Never leak exception text/stack traces to clients.
app.UseExceptionHandler(errorApp =>
{
    errorApp.Run(async context =>
    {
        var feature = context.Features.Get<IExceptionHandlerFeature>();
        if (feature?.Error != null)
        {
            app.Logger.LogError(feature.Error,
                "Unhandled exception on {Method} {Path}",
                context.Request.Method, context.Request.Path);
        }
        if (!context.Response.HasStarted)
        {
            context.Response.StatusCode = StatusCodes.Status500InternalServerError;
            context.Response.ContentType = "application/json";
            await context.Response.WriteAsJsonAsync(
                new { message = "An unexpected error occurred. Please try again." });
        }
    });
});

// Security headers on every response; API responses are never cached.
app.Use(async (context, next) =>
{
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    context.Response.Headers["X-Frame-Options"] = "DENY";
    context.Response.Headers["Referrer-Policy"] = "no-referrer";
    if (context.Request.Path.StartsWithSegments("/api"))
        context.Response.Headers["Cache-Control"] = "no-store";
    await next();
});

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.UseResponseCompression();

app.UseDefaultFiles();
// Static cache policy: index.html is never cached (it points at the
// versioned assets), versioned js/css (?v=hash) is immutable for a year,
// other static files (logo) cache for a week.
app.UseStaticFiles(new StaticFileOptions
{
    OnPrepareResponse = ctx =>
    {
        var path = ctx.Context.Request.Path.Value ?? "";
        var headers = ctx.Context.Response.Headers;
        if (path.EndsWith(".html", StringComparison.OrdinalIgnoreCase) || path == "/")
            headers["Cache-Control"] = "no-cache";
        else if (ctx.Context.Request.Query.ContainsKey("v"))
            headers["Cache-Control"] = "public, max-age=31536000, immutable";
        else
            headers["Cache-Control"] = "public, max-age=604800";
    }
});

app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

// Public health check: report availability only, never record counts or
// internal configuration details.
app.MapGet("/api/health", async (TanaadDbContext db) =>
{
    try
    {
        var canConnect = await db.Database.CanConnectAsync();
        return Results.Json(
            new { status = canConnect ? "healthy" : "unhealthy" },
            statusCode: canConnect ? 200 : 503);
    }
    catch
    {
        return Results.Json(new { status = "unhealthy" }, statusCode: 503);
    }
});

// Unknown /api/* routes are JSON 404s (any method); everything else is the
// SPA, served index.html for client-side routing.
app.MapFallback(async context =>
{
    if (context.Request.Path.StartsWithSegments("/api")
        || !(HttpMethods.IsGet(context.Request.Method)
             || HttpMethods.IsHead(context.Request.Method)))
    {
        context.Response.StatusCode = StatusCodes.Status404NotFound;
        context.Response.ContentType = "application/json";
        await context.Response.WriteAsJsonAsync(new { message = "Not found." });
        return;
    }

    var indexPath = app.Environment.WebRootPath == null
        ? null
        : System.IO.Path.Combine(app.Environment.WebRootPath, "index.html");
    if (indexPath == null || !System.IO.File.Exists(indexPath))
    {
        context.Response.StatusCode = StatusCodes.Status404NotFound;
        context.Response.ContentType = "application/json";
        await context.Response.WriteAsJsonAsync(new { message = "Not found." });
        return;
    }

    context.Response.ContentType = "text/html; charset=utf-8";
    context.Response.Headers["Cache-Control"] = "no-cache";
    await context.Response.SendFileAsync(indexPath);
});

// ─── Container hosts inject PORT; IIS (MonsterASP) assigns the binding ────
// Only force a URL when PORT is set. With no PORT, app.Run() lets the host
// decide — required under IIS in-process hosting, where a hard-coded
// http://0.0.0.0:5000 binding would fight the site's assigned port.
var port = Environment.GetEnvironmentVariable("PORT");
if (!string.IsNullOrWhiteSpace(port))
    app.Run($"http://0.0.0.0:{port}");
else
    app.Run();

// ─── Helper: convert postgres:// URI → Npgsql keyword format ───────────────
// NpgsqlConnectionStringBuilder does the quoting, so passwords containing
// ';', '=', quotes or spaces survive intact.
//
// SSL decision: DATABASE_SSL=disable|require overrides everything;
// otherwise honour sslmode= in the URL; default Require for public dotted
// hosts (Neon/Aiven/Northflank external), Disable for dot-less internal
// hostnames (Docker Compose / Northflank addon).
static string ConvertDatabaseUrl(string url)
{
    if (string.IsNullOrWhiteSpace(url))
        throw new InvalidOperationException("DATABASE_URL environment variable is empty.");

    var sslOverride = Environment.GetEnvironmentVariable("DATABASE_SSL");
    var forceDisable = string.Equals(sslOverride, "disable", StringComparison.OrdinalIgnoreCase);
    var forceRequire = string.Equals(sslOverride, "require", StringComparison.OrdinalIgnoreCase);

    if (!url.Contains("://"))
    {
        // Keyword connection string: parse and re-emit through the builder
        // so values are quoted safely. Only touch SSL when the string does
        // not already specify it (or DATABASE_SSL overrides); never force
        // Trust Server Certificate here.
        NpgsqlConnectionStringBuilder keywordBuilder;
        try
        {
            keywordBuilder = new NpgsqlConnectionStringBuilder(url);
        }
        catch (ArgumentException ex)
        {
            throw new InvalidOperationException("DATABASE_URL is not a valid connection string.", ex);
        }

        var specifiesSsl = Regex.IsMatch(url, @"(?i)(ssl\s*mode|sslmode)\s*=");
        if (forceDisable)
        {
            keywordBuilder.SslMode = SslMode.Disable;
        }
        else if (forceRequire)
        {
            keywordBuilder.SslMode = SslMode.Require;
        }
        else if (!specifiesSsl)
        {
            keywordBuilder.SslMode = SslMode.Require;
        }
        return keywordBuilder.ConnectionString;
    }

    if (url.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase))
    {
        url = "postgresql://" + url.Substring("postgres://".Length);
    }

    Uri uri;
    try
    {
        uri = new Uri(url);
    }
    catch (UriFormatException ex)
    {
        throw new InvalidOperationException("DATABASE_URL is not a valid URI.", ex);
    }

    var userInfo = uri.UserInfo;
    var colon = userInfo.IndexOf(':');
    var user     = Uri.UnescapeDataString(colon >= 0 ? userInfo.Substring(0, colon) : userInfo);
    var password = colon >= 0 ? Uri.UnescapeDataString(userInfo.Substring(colon + 1)) : "";
    var host     = uri.Host;
    var dbPort   = uri.Port > 0 ? uri.Port : 5432;
    var database = Uri.UnescapeDataString(uri.AbsolutePath.TrimStart('/'));

    var sslModeParam = uri.Query.TrimStart('?').Split('&')
        .Select(kv => kv.Split('=', 2))
        .Where(kv => kv.Length == 2 && kv[0].Equals("sslmode", StringComparison.OrdinalIgnoreCase))
        .Select(kv => Uri.UnescapeDataString(kv[1]))
        .FirstOrDefault();

    var builder = new NpgsqlConnectionStringBuilder
    {
        Host = host,
        Port = dbPort,
        Database = database,
        Username = user,
        Password = password
    };

    if (forceDisable)
    {
        builder.SslMode = SslMode.Disable;
    }
    else if (forceRequire)
    {
        builder.SslMode = SslMode.Require;
        builder.TrustServerCertificate = true;
    }
    else if (sslModeParam != null)
    {
        switch (sslModeParam.ToLowerInvariant())
        {
            case "disable":
                builder.SslMode = SslMode.Disable;
                break;
            case "allow":
                builder.SslMode = SslMode.Allow;
                break;
            case "prefer":
                builder.SslMode = SslMode.Prefer;
                break;
            case "verify-ca":
                builder.SslMode = SslMode.VerifyCA;
                break;
            case "verify-full":
                builder.SslMode = SslMode.VerifyFull;
                break;
            default: // "require" and anything unrecognised
                builder.SslMode = SslMode.Require;
                builder.TrustServerCertificate = true;
                break;
        }
    }
    else if (host.Contains('.'))
    {
        // Public managed Postgres (Northflank/Neon/Aiven) presents certs
        // that need trust-server-certificate with Require.
        builder.SslMode = SslMode.Require;
        builder.TrustServerCertificate = true;
    }
    else
    {
        builder.SslMode = SslMode.Disable;
    }

    return builder.ConnectionString;
}
