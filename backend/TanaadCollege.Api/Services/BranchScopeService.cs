using System;
using System.Collections.Generic;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using TanaadCollege.Api.Data;

namespace TanaadCollege.Api.Services
{
    /// <summary>
    /// The branch scope of the signed-in user. Admin is the Super Admin and
    /// sees every branch. Every other role sees only its own branch; a
    /// non-admin user with no branch assigned falls back to the first
    /// branch (lowest Id) so legacy accounts keep working on Campus One.
    /// </summary>
    public sealed class BranchScope
    {
        public bool IsSuperAdmin { get; init; }
        public int? BranchId { get; init; }
        public string? BranchName { get; init; }
        public int? UserId { get; init; }
        public int? FirstBranchId { get; init; }
        public string Role { get; init; } = string.Empty;

        /// <summary>
        /// True when a record with this branch is visible. A null branch is
        /// a shared record (courses/intakes) and is only visible to
        /// non-admins when <paramref name="allowShared"/> is set.
        /// </summary>
        public bool CanAccess(int? branchId, bool allowShared = false)
        {
            if (IsSuperAdmin) return true;
            if (!branchId.HasValue)
            {
                // Shared records (courses/intakes) are visible to all.
                // Other null-branch rows predate branches and belong to
                // the first branch.
                return allowShared
                    || (BranchId.HasValue && FirstBranchId.HasValue
                        && BranchId.Value == FirstBranchId.Value);
            }
            return BranchId.HasValue && branchId.Value == BranchId.Value;
        }

        /// <summary>True when null-branch legacy rows belong to this scope.</summary>
        public bool IncludesLegacyNullBranch =>
            IsSuperAdmin
            || (BranchId.HasValue && FirstBranchId.HasValue
                && BranchId.Value == FirstBranchId.Value);
    }

    public interface IBranchScopeService
    {
        Task<BranchScope> GetAsync(ClaimsPrincipal user);
        Task<int?> FirstBranchIdAsync();
        Task<string?> BranchNameAsync(int? branchId);
        Task<Dictionary<int, string>> BranchNamesAsync();
        Task<bool> BranchExistsAsync(int branchId);
    }

    public class BranchScopeService : IBranchScopeService
    {
        private readonly TanaadDbContext _db;

        public BranchScopeService(TanaadDbContext db)
        {
            _db = db;
        }

        public async Task<BranchScope> GetAsync(ClaimsPrincipal user)
        {
            var sub = user.FindFirst(JwtRegisteredClaimNames.Sub)?.Value
                   ?? user.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            int? userId = int.TryParse(sub, out var parsed) ? parsed : null;

            string role = user.FindFirst(ClaimTypes.Role)?.Value
                       ?? user.FindFirst("role")?.Value
                       ?? string.Empty;
            int? assignedBranchId = null;

            if (userId.HasValue)
            {
                var dbUser = await _db.Users
                    .AsNoTracking()
                    .Include(u => u.Role)
                    .FirstOrDefaultAsync(u => u.Id == userId.Value);
                if (dbUser != null)
                {
                    // The database role/branch win over token claims so a
                    // reassignment applies immediately.
                    if (!string.IsNullOrWhiteSpace(dbUser.Role?.Name))
                        role = dbUser.Role.Name;
                    assignedBranchId = dbUser.BranchId;
                }
            }

            bool isSuperAdmin = string.Equals(role.Trim(), "Admin", StringComparison.OrdinalIgnoreCase);

            int? firstBranchId = await FirstBranchIdAsync();
            int? effectiveBranchId = isSuperAdmin
                ? assignedBranchId
                : assignedBranchId ?? firstBranchId;

            return new BranchScope
            {
                IsSuperAdmin = isSuperAdmin,
                BranchId = effectiveBranchId,
                BranchName = await BranchNameAsync(effectiveBranchId),
                UserId = userId,
                FirstBranchId = firstBranchId,
                Role = role.Trim()
            };
        }

        public async Task<int?> FirstBranchIdAsync()
        {
            return await _db.Branches
                .AsNoTracking()
                .OrderBy(b => b.Id)
                .Select(b => (int?)b.Id)
                .FirstOrDefaultAsync();
        }

        public async Task<string?> BranchNameAsync(int? branchId)
        {
            if (!branchId.HasValue) return null;
            return await _db.Branches
                .AsNoTracking()
                .Where(b => b.Id == branchId.Value)
                .Select(b => b.Name)
                .FirstOrDefaultAsync();
        }

        public async Task<Dictionary<int, string>> BranchNamesAsync()
        {
            return await _db.Branches
                .AsNoTracking()
                .ToDictionaryAsync(b => b.Id, b => b.Name);
        }

        public async Task<bool> BranchExistsAsync(int branchId)
        {
            return await _db.Branches.AsNoTracking().AnyAsync(b => b.Id == branchId);
        }
    }
}
