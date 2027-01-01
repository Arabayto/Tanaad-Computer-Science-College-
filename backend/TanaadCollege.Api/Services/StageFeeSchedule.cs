using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using TanaadCollege.Api.Data;
using TanaadCollege.Api.Models;

namespace TanaadCollege.Api.Services
{
    /// <summary>
    /// Stage/month fee schedule derived server-side from the course fee
    /// structure. Money in Tanaad is stage-based (Diploma $15 per
    /// month + $65 certificate stage; Basic $10 / $7 / $25 per
    /// month): there is no student-facing grand total of all months.
    /// The tuition/certificate split below is internal stage math only
    /// (it feeds Enrollment.TotalExpectedAmount, which is never
    /// returned in an API DTO or displayed) so Register, bulk import
    /// and backend defaults always agree on the same schedule.
    /// </summary>
    public static class StageFeeSchedule
    {
        public static bool IsDiploma(Course course) =>
            string.Equals(course.Code, "DIP-ICT", StringComparison.OrdinalIgnoreCase)
            || string.Equals(course.Category?.Code, "DIP", StringComparison.OrdinalIgnoreCase);

        public static bool IsBasic(Course course) =>
            string.Equals(course.Code, "BCA-01", StringComparison.OrdinalIgnoreCase)
            || string.Equals(course.Category?.Code, "BCA", StringComparison.OrdinalIgnoreCase);

        public static bool IsCertificateItem(string? itemName) =>
            (itemName ?? string.Empty).IndexOf("certificate", StringComparison.OrdinalIgnoreCase) >= 0;

        internal static string NormalizeDiplomaItemName(string itemName) => itemName.Trim().ToUpperInvariant() switch
        {
            "A+ MONTH 1" or "A+ MONTH 1 (STAGE 1)" or "A+ (STAGE 1)" => "A+",
            "A+ MONTH 2" or "A+ MONTH 2 (STAGE 2)" or "A+2 (STAGE 2)" => "A+2",
            _ => itemName
        };

        internal static IEnumerable<FeeStructureItem> ItemsFor(FeeStructure structure, bool usesNineMonthDiplomaPlan)
        {
            var hasExtendedPlan = structure.IntakeId == null &&
                (structure.Name == DbInitializer.DiplomaFeeScheduleName ||
                 structure.Name == DbInitializer.LegacyDiplomaFeeScheduleName) &&
                structure.Items.Any(item => item.ItemName == DbInitializer.ProgrammingMonth2Fee);
            if (usesNineMonthDiplomaPlan || !hasExtendedPlan)
                return structure.Items;

            // Preserve the original month and amount of each stage for
            // enrollments created before the curriculum was extended.
            return structure.Items.Where(item => item.ItemName != DbInitializer.ProgrammingMonth2Fee)
                .Select(item => new FeeStructureItem
                {
                    Id = item.Id,
                    ItemName = item.ItemName == DbInitializer.ProgrammingMonth1Fee ? "Programming" : item.ItemName,
                    Amount = item.Amount,
                    SequenceOrder = IsCertificateItem(item.ItemName) ? 9 : item.SequenceOrder,
                    DueMonth = IsCertificateItem(item.ItemName) ? 9 : item.DueMonth
                });
        }

        /// <summary>
        /// Internal (tuition stages, certificate stage) for a new
        /// enrollment. An intake-specific fee structure wins over the
        /// generic one; a structure for a different intake never leaks.
        /// Falls back to the locked stage defaults for Diploma/Basic
        /// when no structure is seeded yet, otherwise the course
        /// default fee with no certificate stage.
        /// </summary>
        public static async Task<(decimal Tuition, decimal CertificateFee)> ResolveAsync(
            TanaadDbContext db, Course course, int? intakeId = null, bool usesNineMonthDiplomaPlan = true)
        {
            var structures = await db.FeeStructures
                .AsNoTracking()
                .Include(f => f.Items)
                .Where(f => f.CourseId == course.Id && f.Items.Count > 0)
                .ToListAsync();
            var structure = structures
                .Where(f => !f.IntakeId.HasValue
                            || (intakeId.HasValue && f.IntakeId.Value == intakeId.Value))
                .OrderByDescending(f => intakeId.HasValue && f.IntakeId.HasValue
                                        && f.IntakeId.Value == intakeId.Value)
                .ThenByDescending(f => f.Id)
                .FirstOrDefault();
            if (structure != null)
            {
                var items = ItemsFor(structure, usesNineMonthDiplomaPlan);
                decimal tuition = Money(items
                    .Where(i => !IsCertificateItem(i.ItemName)).Sum(i => i.Amount));
                decimal certificate = Money(items
                    .Where(i => IsCertificateItem(i.ItemName)).Sum(i => i.Amount));
                if (tuition + certificate > 0m)
                    return (tuition, certificate);
            }

            if (IsDiploma(course)) return (usesNineMonthDiplomaPlan ? 135m : 120m, 65m);
            if (IsBasic(course)) return (17m, 25m);      // Month 1 $10 + Month 2 $7, Month 3 certificate $25
            return (Money(course.DefaultFee), 0m);
        }

        /// <summary>
        /// Startup repair for enrollments created while Register sent
        /// only the first stage as tuition (Diploma $15 / Basic $10,
        /// certificate $0), which stored a one-stage internal total
        /// and broke stage math. Narrow guard: Diploma/Basic course,
        /// tuition exactly the first stage amount, certificate fee 0,
        /// stored total exactly tuition minus discount. Recomputes
        /// the internal schedule from the fee structure; payments and
        /// history are untouched. Returns log lines (no grand total
        /// is ever printed).
        /// </summary>
        public static List<string> ReconcileOneStageTotals(TanaadDbContext context)
        {
            var lines = new List<string>();
            var enrollments = context.Enrollments
                .Include(e => e.Course)
                    .ThenInclude(c => c!.Category)
                .Where(e => e.CertificateFee == 0m)
                .ToList();
            foreach (var enrollment in enrollments)
            {
                var course = enrollment.Course;
                if (course == null || (!IsDiploma(course) && !IsBasic(course)))
                    continue;

                var (tuition, certificate) = ResolveAsync(
                    context, course, enrollment.IntakeId, enrollment.UsesNineMonthDiplomaPlan).GetAwaiter().GetResult();
                if (tuition + certificate <= 0m) continue;

                // First stage amount from the same structure the
                // schedule came from (Diploma $15, Basic $10).
                decimal firstStage = FirstStageAmount(context, course, enrollment.IntakeId);
                if (firstStage <= 0m) continue;
                // One-stage shape, or Basic's old whole-course tuition
                // with no certificate split (same internal total, wrong
                // split): both normalize to the stage schedule.
                bool oneStage = Money(enrollment.TuitionFee) == firstStage;
                bool basicWholeCourse = IsBasic(course)
                    && Money(enrollment.TuitionFee) == Money(tuition + certificate);
                if (!oneStage && !basicWholeCourse) continue;
                if (Money(enrollment.TotalExpectedAmount)
                    != Money(enrollment.TuitionFee - enrollment.Discount)) continue;
                // Already in stage shape: leave it.
                if (Money(enrollment.TuitionFee) == tuition
                    && Money(enrollment.CertificateFee) == certificate) continue;

                enrollment.TuitionFee = tuition;
                enrollment.CertificateFee = certificate;
                enrollment.TotalExpectedAmount =
                    Money(tuition + certificate - enrollment.Discount);
                lines.Add(
                    $"Enrollment #{enrollment.Id} ({course.Name}): internal stage schedule " +
                    "recomputed from the fee structure (was stored as one stage only).");
            }
            if (lines.Count > 0) context.SaveChanges();
            return lines;
        }

        private static decimal FirstStageAmount(
            TanaadDbContext db, Course course, int? intakeId)
        {
            var structures = db.FeeStructures
                .AsNoTracking()
                .Include(f => f.Items)
                .Where(f => f.CourseId == course.Id && f.Items.Count > 0)
                .ToList();
            var structure = structures
                .Where(f => !f.IntakeId.HasValue
                            || (intakeId.HasValue && f.IntakeId.Value == intakeId.Value))
                .OrderByDescending(f => intakeId.HasValue && f.IntakeId.HasValue
                                        && f.IntakeId.Value == intakeId.Value)
                .ThenByDescending(f => f.Id)
                .FirstOrDefault();
            var first = structure?.Items
                .OrderBy(i => i.DueMonth).ThenBy(i => i.SequenceOrder).ThenBy(i => i.Id)
                .FirstOrDefault();
            if (first != null) return Money(first.Amount);
            if (IsDiploma(course)) return 15m;
            if (IsBasic(course)) return 10m;
            return 0m;
        }

        private static decimal Money(decimal value) =>
            Math.Round(value, 2, MidpointRounding.AwayFromZero);
    }
}
