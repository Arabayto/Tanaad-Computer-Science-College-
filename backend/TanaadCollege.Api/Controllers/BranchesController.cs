using Microsoft.AspNetCore.Authorization;
using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TanaadCollege.Api.Data;
using TanaadCollege.Api.DTOs;
using TanaadCollege.Api.Models;

namespace TanaadCollege.Api.Controllers
{
    [Authorize]
    [ApiController]
    [Route("api/[controller]")]
    public class BranchesController : ControllerBase
    {
        private readonly TanaadDbContext _db;

        public BranchesController(TanaadDbContext db)
        {
            _db = db;
        }

        [HttpGet]
        public async Task<IActionResult> GetBranches()
        {
            var branches = await _db.Branches
                .AsNoTracking()
                .OrderBy(b => b.Name)
                .ToListAsync();
            return Ok(branches.Select(MapBranch).ToList());
        }

        [HttpGet("{id}")]
        public async Task<IActionResult> GetBranchById(int id)
        {
            var branch = await _db.Branches.AsNoTracking()
                .FirstOrDefaultAsync(b => b.Id == id);
            if (branch == null)
                return NotFound(new { message = $"Branch #{id} not found." });
            return Ok(MapBranch(branch));
        }

        [Authorize(Roles = "Manager")]
        [HttpPost]
        public async Task<IActionResult> CreateBranch([FromBody] CreateBranchRequest request)
        {
            if (request == null)
                return BadRequest(new { message = "Branch details are required." });

            var (input, error) = ValidateBranch(request);
            if (error != null || input == null)
                return BadRequest(new { message = error ?? "Invalid branch details." });

            if (await BranchNameExistsAsync(input.Name, null))
                return Conflict(new { message = $"Branch '{input.Name}' already exists." });

            var branch = new Branch
            {
                Name = input.Name,
                Code = input.Code,
                Address = input.Address,
                Phone = input.Phone,
                IsActive = input.IsActive,
                CreatedAt = DateTime.UtcNow
            };

            _db.Branches.Add(branch);
            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                _db.ChangeTracker.Clear();
                if (await BranchNameExistsAsync(input.Name, null))
                    return Conflict(new { message = $"Branch '{input.Name}' already exists." });
                throw;
            }

            return CreatedAtAction(nameof(GetBranchById), new { id = branch.Id }, MapBranch(branch));
        }

        [Authorize(Roles = "Manager")]
        [HttpPut("{id}")]
        public async Task<IActionResult> UpdateBranch(int id, [FromBody] CreateBranchRequest request)
        {
            if (request == null)
                return BadRequest(new { message = "Branch details are required." });

            var branch = await _db.Branches.FirstOrDefaultAsync(b => b.Id == id);
            if (branch == null)
                return NotFound(new { message = $"Branch #{id} not found." });

            var (input, error) = ValidateBranch(request);
            if (error != null || input == null)
                return BadRequest(new { message = error ?? "Invalid branch details." });

            if (await BranchNameExistsAsync(input.Name, id))
                return Conflict(new { message = $"Branch '{input.Name}' already exists." });

            branch.Name = input.Name;
            branch.Code = input.Code;
            branch.Address = input.Address;
            branch.Phone = input.Phone;
            branch.IsActive = input.IsActive;

            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                _db.ChangeTracker.Clear();
                if (await BranchNameExistsAsync(input.Name, id))
                    return Conflict(new { message = $"Branch '{input.Name}' already exists." });
                throw;
            }

            return Ok(MapBranch(branch));
        }

        [Authorize(Roles = "Manager")]
        [HttpDelete("{id}")]
        public async Task<IActionResult> DeleteBranch(int id)
        {
            var branch = await _db.Branches.FirstOrDefaultAsync(b => b.Id == id);
            if (branch == null)
                return NotFound(new { message = $"Branch #{id} not found." });

            _db.Branches.Remove(branch);
            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                _db.ChangeTracker.Clear();
                return Conflict(new
                {
                    message = $"Branch '{branch.Name}' cannot be deleted because related records exist. Set it to Inactive instead."
                });
            }

            return Ok(new { message = $"Branch '{branch.Name}' deleted successfully." });
        }

        private async Task<bool> BranchNameExistsAsync(string name, int? excludeId)
        {
            var normalized = name.Trim().ToLower();
            return await _db.Branches.AsNoTracking().AnyAsync(b =>
                (!excludeId.HasValue || b.Id != excludeId.Value) &&
                b.Name.ToLower() == normalized);
        }

        private static (ValidatedBranchInput? Input, string? Error) ValidateBranch(
            CreateBranchRequest request)
        {
            var name = (request.Name ?? "").Trim();
            if (name.Length == 0)
                return (null, "Branch name is required.");
            if (name.Length > 100)
                return (null, "Branch name must be 100 characters or fewer.");

            var code = (request.Code ?? "").Trim();
            if (code.Length > 20)
                return (null, "Branch code must be 20 characters or fewer.");

            var address = (request.Address ?? "").Trim();
            if (address.Length > 500)
                return (null, "Address must be 500 characters or fewer.");

            var phone = (request.Phone ?? "").Trim();
            if (phone.Length > 30)
                return (null, "Phone must be 30 characters or fewer.");

            return (new ValidatedBranchInput(name, code, address, phone, request.IsActive), null);
        }

        private static object MapBranch(Branch branch)
        {
            return new
            {
                branch.Id,
                branch.Name,
                branch.Code,
                branch.Address,
                branch.Phone,
                branch.IsActive,
                branch.CreatedAt
            };
        }

        private sealed record ValidatedBranchInput(
            string Name,
            string Code,
            string Address,
            string Phone,
            bool IsActive);
    }
}
