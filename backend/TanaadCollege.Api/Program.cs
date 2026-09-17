using System;
using System.Text;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Builder;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.IdentityModel.Tokens;
using TanaadCollege.Api.Data;
using TanaadCollege.Api.Services;

var builder = WebApplication.CreateBuilder(args);

// ─── 1. Database Connection ────────────────────────────────────────────────
// Railway injects DATABASE_URL as a standard postgresql:// URI.
// Fall back to appsettings.json DefaultConnection for local development.
string connectionString;

var databaseUrl = Environment.GetEnvironmentVariable("DATABASE_URL");
if (!string.IsNullOrEmpty(databaseUrl))
{
    // Convert postgresql://user:pass@host:port/db  →  Npgsql connection string
    connectionString = ConvertDatabaseUrl(databaseUrl);
}
else
{
    connectionString = builder.Configuration.GetConnectionString("DefaultConnection")
        ?? "Host=localhost;Port=5432;Database=tanaad_college_db;Username=postgres;Password=postgres";
}

builder.Services.AddDbContext<TanaadDbContext>(options =>
{
    options.UseNpgsql(connectionString);
});

// ─── 2. JWT Authentication ─────────────────────────────────────────────────
var jwtSecret   = Environment.GetEnvironmentVariable("JWT_SECRET")
               ?? builder.Configuration["Jwt:Secret"]
               ?? "TanaadCollege@2025!SuperSecretJwtKey#256bits#Secure";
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
            IssuerSigningKey         = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSecret))
        };
    });

builder.Services.AddAuthorization();

// ─── 3. Application Services ───────────────────────────────────────────────
builder.Services.AddScoped<ISchedulingConflictService, SchedulingConflictService>();
builder.Services.AddScoped<IFeeLedgerService, FeeLedgerService>();
builder.Services.AddScoped<IExamGradingService, ExamGradingService>();

// ─── 4. Controllers & JSON ─────────────────────────────────────────────────
builder.Services.AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.ReferenceHandler = ReferenceHandler.IgnoreCycles;
        options.JsonSerializerOptions.DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull;
    });

// ─── 5. CORS ───────────────────────────────────────────────────────────────
builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowAll", policy =>
    {
        policy.AllowAnyOrigin()
              .AllowAnyHeader()
              .AllowAnyMethod();
    });
});

// ─── 6. OpenAPI ────────────────────────────────────────────────────────────
builder.Services.AddOpenApi();

var app = builder.Build();

// ─── 7. Database Init & Seeding ────────────────────────────────────────────
// NOTE: Skip CanConnect() — it fails synchronously under Aiven SSL.
// Attempt EnsureCreated directly; catch and log any failure without crashing.
try
{
    using var scope = app.Services.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<TanaadDbContext>();
    DbInitializer.Initialize(db);
    app.Logger.LogInformation("✅ Database connected and initialized successfully.");
}
catch (Exception ex)
{
    app.Logger.LogWarning("⚠️  DB init deferred: {Message}", ex.Message);
}

// ─── 8. HTTP Pipeline ──────────────────────────────────────────────────────
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.UseCors("AllowAll");
app.UseDefaultFiles();
app.UseStaticFiles();

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

// Health check endpoint - no auth required, tests DB connectivity
app.MapGet("/api/health", async (TanaadDbContext db) =>
{
    try
    {
        var canConnect = await db.Database.CanConnectAsync();
        var studentCount = canConnect ? await db.Students.CountAsync() : -1;
        var userCount = canConnect ? await db.Users.CountAsync() : -1;
        return Results.Ok(new
        {
            status = canConnect ? "healthy" : "unhealthy",
            database = canConnect ? "connected" : "disconnected",
            studentCount,
            userCount,
            hasDbUrl = !string.IsNullOrEmpty(Environment.GetEnvironmentVariable("DATABASE_URL")),
            environment = Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT") ?? "unknown"
        });
    }
    catch (Exception ex)
    {
        return Results.Ok(new
        {
            status = "error",
            database = "failed",
            error = ex.Message,
            hasDbUrl = !string.IsNullOrEmpty(Environment.GetEnvironmentVariable("DATABASE_URL")),
            environment = Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT") ?? "unknown"
        });
    }
});

app.MapFallbackToFile("index.html");

// ─── Render / Railway injects PORT env variable ────────────────────────────
var port = Environment.GetEnvironmentVariable("PORT") ?? "5000";
app.Run($"http://0.0.0.0:{port}");

// ─── Helper: convert postgres:// URI (Aiven/Render) → Npgsql keyword format 
static string ConvertDatabaseUrl(string url)
{
    if (string.IsNullOrWhiteSpace(url)) return url;

    // If already in keyword format (e.g. "Host=...;Database=...;Username=...")
    if (!url.Contains("://"))
    {
        if (!url.Contains("SSL Mode", StringComparison.OrdinalIgnoreCase))
        {
            url += ";SSL Mode=Require;Trust Server Certificate=true";
        }
        return url;
    }

    // Format: postgres://user:password@host:port/database?sslmode=require
    // Replace postgres:// with postgresql:// if needed for standard Uri parser
    if (url.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase))
    {
        url = "postgresql://" + url.Substring("postgres://".Length);
    }

    var uri = new Uri(url);
    var userInfoParts = uri.UserInfo.Split(':');
    var user     = Uri.UnescapeDataString(userInfoParts[0]);
    var password = userInfoParts.Length > 1 ? Uri.UnescapeDataString(userInfoParts[1]) : "";
    var host     = uri.Host;
    var port2    = uri.Port > 0 ? uri.Port : 5432;
    var database = uri.AbsolutePath.TrimStart('/');
    if (database.Contains('?'))
    {
        database = database.Split('?')[0];
    }

    return $"Host={host};Port={port2};Database={database};Username={user};Password={password};SSL Mode=Require;Trust Server Certificate=true";
}
