using System;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.IdentityModel.Tokens;
using TanaadCollege.Api.Data;
using TanaadCollege.Api.DTOs;
using TanaadCollege.Api.Models;
using TanaadCollege.Api.Services;

namespace TanaadCollege.Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class AuthController : ControllerBase
    {
        // Valid-format PBKDF2 hash of a random value. Verifying against it
        // for unknown/inactive users keeps login timing roughly uniform so
        // usernames cannot be enumerated by response time.
        private const string DummyHash =
            "pbkdf2-sha256$600000$cAOnhTfY8f7o+To5Hl25gA==$ZOu0T29ziBtuS6o055LSt39KKB/0hWm9YPuW+OcncgQ=";

        private readonly TanaadDbContext _db;
        private readonly IConfiguration _config;
        private readonly IBranchScopeService _branchScope;

        public AuthController(TanaadDbContext db, IConfiguration config, IBranchScopeService branchScope)
        {
            _db = db;
            _config = config;
            _branchScope = branchScope;
        }

        [HttpPost("login")]
        [EnableRateLimiting("login")]
        public async Task<IActionResult> Login([FromBody] LoginRequest request)
        {
            var username = (request.Username ?? string.Empty).Trim();
            if (username.Length == 0 || string.IsNullOrEmpty(request.Password))
                return BadRequest(new { message = "Username and password are required." });

            var lowered = username.ToLower();
            var user = await _db.Users
                .Include(u => u.Role)
                .FirstOrDefaultAsync(u => u.Username.ToLower() == lowered);

            // Unknown or deactivated account: burn the same PBKDF2 work as a
            // real verification, then fail with the generic message.
            if (user == null || !user.IsActive)
            {
                PasswordHasher.Verify(request.Password, DummyHash, out _);
                return Unauthorized(new { message = "Invalid username or password." });
            }

            if (!PasswordHasher.Verify(request.Password, user.PasswordHash, out var needsRehash))
                return Unauthorized(new { message = "Invalid username or password." });

            // Fail closed: a user without a real role gets no token
            // (never silently default to Staff).
            var roleName = user.Role?.Name;
            if (string.IsNullOrWhiteSpace(roleName))
                return Unauthorized(new { message = "Invalid username or password." });

            if (needsRehash)
                user.PasswordHash = PasswordHasher.Hash(request.Password);
            user.LastLoginAt = DateTime.UtcNow;
            await _db.SaveChangesAsync();

            var token = GenerateJwtToken(user, roleName);

            bool isSuperAdmin = string.Equals(roleName, "Admin", StringComparison.OrdinalIgnoreCase);
            int? effectiveBranchId = isSuperAdmin
                ? user.BranchId
                : user.BranchId ?? await _branchScope.FirstBranchIdAsync();

            return Ok(new LoginResponse
            {
                UserId = user.Id,
                Username = user.Username,
                FullName = user.FullName,
                Role = roleName,
                Token = token,
                BranchId = effectiveBranchId,
                BranchName = await _branchScope.BranchNameAsync(effectiveBranchId),
                IsSuperAdmin = isSuperAdmin
            });
        }

        [Authorize]
        [HttpGet("me")]
        public async Task<IActionResult> GetCurrentUser()
        {
            var user = await GetCurrentUserEntityAsync();
            if (user == null || !user.IsActive)
                return Unauthorized(new { message = "Session is no longer valid." });

            var scope = await _branchScope.GetAsync(User);
            return Ok(new
            {
                id = user.Id,
                username = user.Username,
                fullName = user.FullName,
                email = user.Email,
                role = user.Role?.Name,
                isActive = user.IsActive,
                lastLoginAt = user.LastLoginAt,
                branchId = scope.BranchId,
                branchName = scope.BranchName,
                isSuperAdmin = scope.IsSuperAdmin
            });
        }

        [HttpPost("change-password")]
        [Authorize]
        public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest request)
        {
            var user = await GetCurrentUserEntityAsync();
            if (user == null || !user.IsActive)
                return Unauthorized(new { message = "Session is no longer valid." });

            if (!PasswordHasher.Verify(request.CurrentPassword, user.PasswordHash, out _))
                return BadRequest(new { message = "Current password is incorrect." });

            if (string.IsNullOrWhiteSpace(request.NewPassword) || request.NewPassword.Length < 12)
                return BadRequest(new { message = "New password must be at least 12 characters." });

            if (string.Equals(request.NewPassword, request.CurrentPassword, StringComparison.Ordinal))
                return BadRequest(new { message = "New password must be different from the current password." });

            user.PasswordHash = PasswordHasher.Hash(request.NewPassword);
            // Revoke every outstanding token, including the one used for
            // this request; the user must log in again with the new password.
            user.TokenVersion++;
            await _db.SaveChangesAsync();
            return Ok(new { message = "Password changed successfully. Please log in again." });
        }

        [HttpPost("logout")]
        [Authorize]
        public async Task<IActionResult> Logout()
        {
            var user = await GetCurrentUserEntityAsync();
            if (user == null)
                return Unauthorized(new { message = "Session is no longer valid." });

            // JWTs are stateless, so logout revokes by bumping the token
            // version: every token issued so far stops validating.
            user.TokenVersion++;
            await _db.SaveChangesAsync();
            return Ok(new { message = "Logged out successfully." });
        }

        private async Task<User?> GetCurrentUserEntityAsync()
        {
            var sub = User.FindFirst(JwtRegisteredClaimNames.Sub)?.Value
                   ?? User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            if (int.TryParse(sub, out var id))
            {
                return await _db.Users
                    .Include(u => u.Role)
                    .FirstOrDefaultAsync(u => u.Id == id);
            }

            var username = (User.FindFirst(ClaimTypes.Name)?.Value ?? string.Empty).Trim().ToLower();
            if (username.Length == 0) return null;
            return await _db.Users
                .Include(u => u.Role)
                .FirstOrDefaultAsync(u => u.Username.ToLower() == username);
        }

        private string GenerateJwtToken(User user, string role)
        {
            // Must match Program.cs validation. The secret is environment-only;
            // never put it in appsettings.json or source control.
            var secret = Environment.GetEnvironmentVariable("JWT_SECRET")
                      ?? throw new InvalidOperationException("JWT_SECRET environment variable is not set.");
            var issuer = _config["Jwt:Issuer"] ?? "TanaadCollege";
            var audience = _config["Jwt:Audience"] ?? "TanaadCollegeUsers";
            var expiryHours = int.TryParse(_config["Jwt:ExpiryHours"], out int h) ? h : 12;
            expiryHours = Math.Clamp(expiryHours, 1, 24);

            var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret));
            var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

            var claims = new[]
            {
                new Claim(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
                new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
                new Claim(ClaimTypes.Name, user.Username),
                new Claim(ClaimTypes.GivenName, user.FullName),
                new Claim(ClaimTypes.Role, role),
                new Claim("tokenVersion", user.TokenVersion.ToString()),
                new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString())
            };

            var token = new JwtSecurityToken(
                issuer: issuer,
                audience: audience,
                claims: claims,
                expires: DateTime.UtcNow.AddHours(expiryHours),
                signingCredentials: creds
            );

            return new JwtSecurityTokenHandler().WriteToken(token);
        }
    }
}
