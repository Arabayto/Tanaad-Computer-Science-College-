using System;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.IdentityModel.Tokens;
using TanaadCollege.Api.Data;
using TanaadCollege.Api.DTOs;

namespace TanaadCollege.Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class AuthController : ControllerBase
    {
        private readonly TanaadDbContext _db;
        private readonly IConfiguration _config;

        public AuthController(TanaadDbContext db, IConfiguration config)
        {
            _db = db;
            _config = config;
        }

        [HttpPost("login")]
        public async Task<IActionResult> Login([FromBody] LoginRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Username) || string.IsNullOrWhiteSpace(request.Password))
                return BadRequest(new { message = "Username and password are required." });

            var user = await _db.Users
                .Include(u => u.Role)
                .FirstOrDefaultAsync(u => u.Username.ToLower() == request.Username.ToLower() && u.IsActive);

            if (user == null)
                return Unauthorized(new { message = "Invalid username or password." });

            string inputHash = HashPassword(request.Password);
            if (user.PasswordHash != inputHash)
                return Unauthorized(new { message = "Invalid username or password." });

            var token = GenerateJwtToken(user.Id, user.Username, user.FullName, user.Role?.Name ?? "Staff");

            return Ok(new LoginResponse
            {
                UserId = user.Id,
                Username = user.Username,
                FullName = user.FullName,
                Role = user.Role?.Name ?? "Staff",
                Token = token
            });
        }

        [Authorize]
        [HttpGet("me")]
        public async Task<IActionResult> GetCurrentUser()
        {
            var username = User.FindFirst(ClaimTypes.Name)?.Value ?? "";
            var user = await _db.Users
                .Include(u => u.Role)
                .FirstOrDefaultAsync(u => u.Username.ToLower() == username.ToLower());

            if (user == null) return NotFound(new { message = "User not found." });

            return Ok(new
            {
                user.Id,
                user.Username,
                user.FullName,
                user.Email,
                Role = user.Role?.Name ?? "Staff"
            });
        }

        [HttpPost("change-password")]
        [Authorize]
        public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest request)
        {
            var username = User.FindFirst(ClaimTypes.Name)?.Value ?? "";
            var user = await _db.Users.FirstOrDefaultAsync(u => u.Username.ToLower() == username.ToLower());
            if (user == null) return NotFound();

            if (user.PasswordHash != HashPassword(request.CurrentPassword))
                return BadRequest(new { message = "Current password is incorrect." });

            user.PasswordHash = HashPassword(request.NewPassword);
            await _db.SaveChangesAsync();
            return Ok(new { message = "Password changed successfully." });
        }

        private string GenerateJwtToken(int userId, string username, string fullName, string role)
        {
            var secret = _config["Jwt:Secret"] ?? "TanaadCollege@2025!SuperSecretJwtKey#256bits#Secure";
            var issuer = _config["Jwt:Issuer"] ?? "TanaadCollege";
            var audience = _config["Jwt:Audience"] ?? "TanaadCollegeUsers";
            var expiryHours = int.TryParse(_config["Jwt:ExpiryHours"], out int h) ? h : 12;

            var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret));
            var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

            var claims = new[]
            {
                new Claim(JwtRegisteredClaimNames.Sub, userId.ToString()),
                new Claim(ClaimTypes.Name, username),
                new Claim(ClaimTypes.GivenName, fullName),
                new Claim(ClaimTypes.Role, role),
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

        private static string HashPassword(string password)
        {
            using var sha = SHA256.Create();
            var bytes = sha.ComputeHash(Encoding.UTF8.GetBytes(password));
            return Convert.ToBase64String(bytes);
        }
    }
}
