using System;
using System.Collections.Generic;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TanaadCollege.Api.Data;
using TanaadCollege.Api.DTOs;
using TanaadCollege.Api.Models;
using TanaadCollege.Api.Services;

namespace TanaadCollege.Api.Controllers
{
    [ApiController]
    [Route("api/users")]
    [Authorize(Roles = "Admin")]
    public class UsersController : ControllerBase
    {
        private readonly TanaadDbContext _db;

        public UsersController(TanaadDbContext db)
        {
            _db = db;
        }

        [HttpGet]
        public async Task<IActionResult> GetUsers()
        {
            var users = await _db.Users
                .Include(u => u.Role)
                .OrderBy(u => u.Username)
                .ToListAsync();
            return Ok(users.Select(ToDto).ToList());
        }

        [HttpGet("{id:int}")]
        public async Task<IActionResult> GetUser(int id)
        {
            var user = await _db.Users
                .Include(u => u.Role)
                .FirstOrDefaultAsync(u => u.Id == id);
            if (user == null)
                return NotFound(new { message = "User not found." });
            return Ok(ToDto(user));
        }

        [HttpPost]
        public async Task<IActionResult> CreateUser([FromBody] CreateUserRequest request)
        {
            var username = (request.Username ?? string.Empty).Trim();
            var email = (request.Email ?? string.Empty).Trim();
            var fullName = (request.FullName ?? string.Empty).Trim();
            if (username.Length < 3)
                return BadRequest(new { message = "Username must be at least 3 characters." });
            if (email.Length == 0 || fullName.Length == 0)
                return BadRequest(new { message = "Email and full name are required." });
            if (string.IsNullOrWhiteSpace(request.Password) || request.Password.Length < 12)
                return BadRequest(new { message = "Password must be at least 12 characters." });

            var role = await FindRoleAsync(request.Role);
            if (role == null)
                return BadRequest(new { message = "Role must be Admin or Staff." });

            var loweredUsername = username.ToLower();
            var loweredEmail = email.ToLower();
            if (await _db.Users.AnyAsync(u => u.Username.ToLower() == loweredUsername))
                return Conflict(new { message = "A user with this username already exists." });
            if (await _db.Users.AnyAsync(u => u.Email.ToLower() == loweredEmail))
                return Conflict(new { message = "A user with this email already exists." });

            var user = new User
            {
                Username = username,
                Email = email,
                FullName = fullName,
                PasswordHash = PasswordHasher.Hash(request.Password),
                RoleId = role.Id,
                IsActive = request.IsActive,
                TokenVersion = 1,
                CreatedAt = DateTime.UtcNow
            };
            _db.Users.Add(user);
            await _db.SaveChangesAsync();
            user.Role = role;

            return CreatedAtAction(nameof(GetUser), new { id = user.Id },
                new { message = "User created successfully.", user = ToDto(user) });
        }

        [HttpPut("{id:int}")]
        public async Task<IActionResult> UpdateUser(int id, [FromBody] UpdateUserRequest request)
        {
            var user = await _db.Users
                .Include(u => u.Role)
                .FirstOrDefaultAsync(u => u.Id == id);
            if (user == null)
                return NotFound(new { message = "User not found." });

            var email = (request.Email ?? string.Empty).Trim();
            var fullName = (request.FullName ?? string.Empty).Trim();
            if (email.Length == 0 || fullName.Length == 0)
                return BadRequest(new { message = "Email and full name are required." });

            var role = await FindRoleAsync(request.Role);
            if (role == null)
                return BadRequest(new { message = "Role must be Admin or Staff." });

            var isSelf = CurrentUserId() == user.Id;
            var roleChanges = user.RoleId != role.Id;
            var activeChanges = user.IsActive != request.IsActive;
            var losesAdmin = string.Equals(user.Role?.Name, "Admin", StringComparison.OrdinalIgnoreCase)
                             && (!string.Equals(role.Name, "Admin", StringComparison.OrdinalIgnoreCase)
                                 || !request.IsActive);

            if (isSelf && (!request.IsActive || roleChanges))
                return BadRequest(new { message = "You cannot deactivate or change the role of your own account." });

            if (losesAdmin && await ActiveAdminCountAsync() <= 1)
                return BadRequest(new { message = "Cannot remove the last active Admin." });

            var loweredEmail = email.ToLower();
            if (await _db.Users.AnyAsync(u => u.Id != id && u.Email.ToLower() == loweredEmail))
                return Conflict(new { message = "A user with this email already exists." });

            user.Email = email;
            user.FullName = fullName;
            user.RoleId = role.Id;
            user.IsActive = request.IsActive;
            // Role/active changes take effect immediately: outstanding
            // tokens for this user stop validating.
            if (roleChanges || activeChanges)
                user.TokenVersion++;
            await _db.SaveChangesAsync();
            user.Role = role;

            return Ok(new { message = "User updated successfully.", user = ToDto(user) });
        }

        [HttpPost("{id:int}/reset-password")]
        public async Task<IActionResult> ResetPassword(int id, [FromBody] ResetPasswordRequest request)
        {
            var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == id);
            if (user == null)
                return NotFound(new { message = "User not found." });
            if (string.IsNullOrWhiteSpace(request.NewPassword) || request.NewPassword.Length < 12)
                return BadRequest(new { message = "Password must be at least 12 characters." });

            user.PasswordHash = PasswordHasher.Hash(request.NewPassword);
            user.TokenVersion++;
            await _db.SaveChangesAsync();
            return Ok(new { message = "Password reset successfully. The user must log in again." });
        }

        [HttpDelete("{id:int}")]
        public async Task<IActionResult> DeleteUser(int id)
        {
            var user = await _db.Users
                .Include(u => u.Role)
                .FirstOrDefaultAsync(u => u.Id == id);
            if (user == null)
                return NotFound(new { message = "User not found." });
            if (CurrentUserId() == user.Id)
                return BadRequest(new { message = "You cannot delete your own account. Deactivate it from another Admin account instead." });
            if (user.IsActive
                && string.Equals(user.Role?.Name, "Admin", StringComparison.OrdinalIgnoreCase)
                && await ActiveAdminCountAsync() <= 1)
                return BadRequest(new { message = "Cannot delete the last active Admin." });

            // Prefer deactivation (PUT with isActive=false) to keep history;
            // hard delete is allowed because users are not FK-referenced by
            // other tables.
            _db.Users.Remove(user);
            await _db.SaveChangesAsync();
            return Ok(new { message = "User deleted successfully." });
        }

        private async Task<Role?> FindRoleAsync(string? roleName)
        {
            var name = (roleName ?? string.Empty).Trim();
            if (!string.Equals(name, "Admin", StringComparison.OrdinalIgnoreCase)
                && !string.Equals(name, "Staff", StringComparison.OrdinalIgnoreCase))
                return null;
            var lowered = name.ToLower();
            return await _db.Roles.FirstOrDefaultAsync(r => r.Name.ToLower() == lowered);
        }

        private async Task<int> ActiveAdminCountAsync()
        {
            return await _db.Users.CountAsync(u =>
                u.IsActive && u.Role != null && u.Role.Name.ToLower() == "admin");
        }

        private int? CurrentUserId()
        {
            var sub = User.FindFirst(JwtRegisteredClaimNames.Sub)?.Value
                   ?? User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            return int.TryParse(sub, out var id) ? id : null;
        }

        private static object ToDto(User user) => new
        {
            id = user.Id,
            username = user.Username,
            email = user.Email,
            fullName = user.FullName,
            role = user.Role?.Name,
            isActive = user.IsActive,
            lastLoginAt = user.LastLoginAt,
            createdAt = user.CreatedAt
        };
    }
}
