using System;
using System.Linq;
using Microsoft.EntityFrameworkCore;
using TanaadCollege.Api.Data;
using TanaadCollege.Api.Models;

namespace TanaadCollege.Api.Services
{
    // One-time real-use wipe (Mubarik, 2026-12-27): headquarter starts
    // using the system for real, so erase ONLY students, payments and
    // attendance, plus records that belong to students (enrolments,
    // enrolment-section links, exam marks/results, certificates,
    // branch transfers).
    //
    // KEPT untouched: courses/categories/components, fee structures,
    // time slots, exams structure, intakes, class sections/schedules,
    // branches, rooms, instructors, grade scales, roles and the
    // Manager/Cashier users (no user is deleted or recreated, so
    // current logins keep working exactly as they are).
    //
    // Safety contract (same pattern as ProductionReset):
    // - No TANAAD_REAL_USE_WIPE env var = absolutely no wipe.
    // - Runs only when the env token differs from the token stored
    //   in the SystemSettings marker row; the same token can never
    //   wipe twice, even if the env var is left in place.
    // - All deletes happen in one transaction.
    public static class RealUseWipe
    {
        public const string TokenEnvVar = "TANAAD_REAL_USE_WIPE";
        public const string MarkerKey = "real-use-wipe-token";

        public static void ApplyIfRequested(TanaadDbContext context)
        {
            var marker = context.SystemSettings
                .FirstOrDefault(s => s.Key == MarkerKey);
            var token = Environment.GetEnvironmentVariable(TokenEnvVar)?.Trim();

            if (string.IsNullOrEmpty(token))
                return;
            if (marker != null && string.Equals(marker.Value, token, StringComparison.Ordinal))
                return; // Already applied; never wipe twice.
            if (token.Length < 16)
                throw new InvalidOperationException(
                    TokenEnvVar + " is set but too short (min 16 characters); " +
                    "refusing to run the real-use wipe. Nothing was deleted.");

            using var transaction = context.Database.BeginTransaction();

            // Delete in foreign-key-safe order (children before parents).
            var deleted = new (string Table, int Rows)[]
            {
                ("AttendanceRecords", context.AttendanceRecords.ExecuteDelete()),
                ("BranchTransfers", context.BranchTransfers.ExecuteDelete()),
                ("Certificates", context.Certificates.ExecuteDelete()),
                ("ExamResults", context.ExamResults.ExecuteDelete()),
                ("Payments", context.Payments.ExecuteDelete()),
                ("EnrollmentSections", context.EnrollmentSections.ExecuteDelete()),
                ("Enrollments", context.Enrollments.ExecuteDelete()),
                ("Students", context.Students.ExecuteDelete()),
            };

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

            Console.WriteLine("[RealUseWipe] Applied. Deleted: " +
                string.Join(", ", deleted.Select(d => $"{d.Table}={d.Rows}")) +
                ". Kept: courses, fees, time slots, exams, intakes, " +
                "sections, branches, rooms, instructors, users.");
        }
    }
}
