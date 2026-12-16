using System;
using System.Linq;
using Microsoft.EntityFrameworkCore;
using TanaadCollege.Api.Data;
using TanaadCollege.Api.Models;

namespace TanaadCollege.Api.Services
{
    // One-time production fresh start (Mubarik, 2026-12-17): wipe all
    // test/transactional data and recreate exactly two login users,
    // keeping the college structure (branches, categories, courses,
    // components, fee structures, grade scale, rooms, instructors,
    // time slots).
    //
    // Safety contract:
    // - No TANAAD_PRODUCTION_RESET env var = absolutely no wipe;
    //   normal startup is unchanged.
    // - The reset runs only when the env token differs from the token
    //   stored in the SystemSettings marker row. The same token can
    //   never wipe twice, even if the env var is left in place.
    //   Setting a NEW token value deliberately re-runs the wipe.
    // - Manager/cashier passwords come from TANAAD_MANAGER_PASSWORD /
    //   TANAAD_CASHIER_PASSWORD env vars only. There is no default or
    //   hardcoded password anywhere. If either is missing, too short,
    //   or both are equal, startup aborts BEFORE anything is deleted,
    //   so the data stays intact until the env vars are fixed.
    // - Once the marker exists (even after the env var is removed),
    //   the database is "production clean": DbInitializer must not
    //   reseed monthly test batches or recreate login users.
    public static class ProductionReset
    {
        public const string TokenEnvVar = "TANAAD_PRODUCTION_RESET";
        public const string MarkerKey = "production-reset-token";

        // True once a production reset has ever been applied to this
        // database, regardless of whether the env var is still set.
        public static bool IsProductionClean(TanaadDbContext context) =>
            context.SystemSettings.Any(s => s.Key == MarkerKey);

        // Applies the reset when a new token is present. Returns true
        // when the database is production-clean afterwards (reset just
        // applied, or applied on an earlier start).
        public static bool ApplyIfRequested(
            TanaadDbContext context, Role managerRole, Role cashierRole)
        {
            var marker = context.SystemSettings
                .FirstOrDefault(s => s.Key == MarkerKey);
            var token = Environment.GetEnvironmentVariable(TokenEnvVar)?.Trim();

            if (string.IsNullOrEmpty(token))
                return marker != null;
            if (marker != null && string.Equals(marker.Value, token, StringComparison.Ordinal))
                return true; // Already applied; never wipe twice.
            if (token.Length < 8)
                throw new InvalidOperationException(
                    TokenEnvVar + " is set but too short; refusing to run " +
                    "the production reset. Nothing was deleted.");

            // Validate credentials BEFORE deleting anything. Aborting
            // here leaves every record intact.
            var managerPassword = Environment.GetEnvironmentVariable("TANAAD_MANAGER_PASSWORD");
            var cashierPassword = Environment.GetEnvironmentVariable("TANAAD_CASHIER_PASSWORD");
            if (string.IsNullOrWhiteSpace(managerPassword) || managerPassword.Length < 12)
                throw new InvalidOperationException(
                    "Production reset aborted: TANAAD_MANAGER_PASSWORD must be " +
                    "set to at least 12 characters. Nothing was deleted.");
            if (string.IsNullOrWhiteSpace(cashierPassword) || cashierPassword.Length < 12)
                throw new InvalidOperationException(
                    "Production reset aborted: TANAAD_CASHIER_PASSWORD must be " +
                    "set to at least 12 characters. Nothing was deleted.");
            if (managerPassword == cashierPassword)
                throw new InvalidOperationException(
                    "Production reset aborted: TANAAD_MANAGER_PASSWORD and " +
                    "TANAAD_CASHIER_PASSWORD must be different. Nothing was deleted.");

            using var transaction = context.Database.BeginTransaction();

            // Delete in foreign-key-safe order (children before parents).
            // ExecuteDelete issues one DELETE per table and works on both
            // PostgreSQL and SQLite. Structure tables are untouched:
            // Roles, Branches, CourseCategories, Courses,
            // CurriculumModules, Rooms, Instructors, TimeSlots,
            // GradeScales, course-level FeeStructures + items.
            var deleted = new (string Table, int Rows)[]
            {
                ("AttendanceRecords", context.AttendanceRecords.ExecuteDelete()),
                ("BranchTransfers", context.BranchTransfers.ExecuteDelete()),
                ("Certificates", context.Certificates.ExecuteDelete()),
                ("ExamResults", context.ExamResults.ExecuteDelete()),
                ("Payments", context.Payments.ExecuteDelete()),
                ("EnrollmentSections", context.EnrollmentSections.ExecuteDelete()),
                ("ClassSchedules", context.ClassSchedules.ExecuteDelete()),
                ("Exams", context.Exams.ExecuteDelete()),
                ("Enrollments", context.Enrollments.ExecuteDelete()),
                ("ClassSections", context.ClassSections.ExecuteDelete()),
                // Fee structures tied to a wiped batch go with it;
                // course-level fee structures are college structure.
                ("FeeStructureItems(batch)", context.FeeStructureItems
                    .Where(i => context.FeeStructures.Any(
                        f => f.Id == i.FeeStructureId && f.IntakeId != null))
                    .ExecuteDelete()),
                ("FeeStructures(batch)", context.FeeStructures
                    .Where(f => f.IntakeId != null).ExecuteDelete()),
                ("Intakes", context.Intakes.ExecuteDelete()),
                ("Students", context.Students.ExecuteDelete()),
                ("Users", context.Users.ExecuteDelete()),
            };

            // Exactly two production users (Mubarik, 2026-12-17):
            // Manager with full control of all branches (BranchId
            // null), Cashier on the first branch (Campus One).
            // No admin or staff login survives the wipe.
            var firstBranchId = context.Branches.OrderBy(b => b.Id)
                .Select(b => (int?)b.Id).FirstOrDefault();
            context.Users.Add(new User
            {
                Username = "manager",
                Email = "manager@tanaad.edu.so",
                FullName = "Manager",
                PasswordHash = PasswordHasher.Hash(managerPassword),
                RoleId = managerRole.Id,
                BranchId = null,
                IsActive = true
            });
            context.Users.Add(new User
            {
                Username = "cashier",
                Email = "cashier@tanaad.edu.so",
                FullName = "Cashier",
                PasswordHash = PasswordHasher.Hash(cashierPassword),
                RoleId = cashierRole.Id,
                BranchId = firstBranchId,
                IsActive = true
            });

            if (marker == null)
            {
                context.SystemSettings.Add(new SystemSetting
                {
                    Key = MarkerKey,
                    Value = token,
                    UpdatedAt = DateTime.UtcNow
                });
            }
            else
            {
                marker.Value = token;
                marker.UpdatedAt = DateTime.UtcNow;
            }

            context.SaveChanges();
            transaction.Commit();

            Console.WriteLine("[ProductionReset] Applied. Deleted: " +
                string.Join(", ", deleted.Select(d => $"{d.Table}={d.Rows}")) +
                ". Created users: manager, cashier. Structure kept.");
            return true;
        }
    }
}
