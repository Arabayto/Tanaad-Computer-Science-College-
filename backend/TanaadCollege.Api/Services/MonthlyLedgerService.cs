using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using TanaadCollege.Api.Data;
using TanaadCollege.Api.Models;

namespace TanaadCollege.Api.Services
{
    public class MonthlyLedgerMonthDto
    {
        public int Sequence { get; set; }
        public string Label { get; set; } = string.Empty;
        public string Month { get; set; } = string.Empty;       // yyyy-MM
        public string MonthLabel { get; set; } = string.Empty;  // December 2026
        public decimal Expected { get; set; }
        public decimal Paid { get; set; }
        public decimal Balance { get; set; }
        // Paid | Partial | Missing | Upcoming
        public string Status { get; set; } = "Upcoming";
        public bool IsCurrentMonth { get; set; }
        // True for the certificate-fee stage (e.g. Diploma stage 9,
        // Basic Month 3).
        public bool IsCertificate { get; set; }
    }

    public class MonthlyLedgerDto
    {
        public int EnrollmentId { get; set; }
        public int StudentId { get; set; } // database id
        public string StudentCode { get; set; } = string.Empty;
        public string StudentName { get; set; } = string.Empty;
        public string StudentPhone { get; set; } = string.Empty;
        public int CourseId { get; set; }
        public string CourseName { get; set; } = string.Empty;
        // Current component (from the primary section), for
        // course + component filtering.
        public int? ModuleId { get; set; }
        public string ModuleName { get; set; } = string.Empty;
        public int IntakeId { get; set; }
        public string IntakeName { get; set; } = string.Empty;
        public int? BranchId { get; set; }
        public string? BranchName { get; set; }
        // Paid so far: a fact of payments received, never progress
        // toward a grand total (there is no grand-total field here).
        public decimal TotalPaid { get; set; }
        public decimal PaidSoFar { get; set; }
        // Money owed NOW: unpaid stages/months already due (missing
        // months). Future stages are never counted here.
        public decimal DueNowAmount { get; set; }
        public decimal MissingMonthsDue { get; set; }
        public bool UpToDate { get; set; }
        public bool AllStagesPaid { get; set; }
        public int UnpaidStagesCount { get; set; }
        // Due-to-date status: Paid = nothing due is unpaid (future
        // stages may still be ahead), Partial/Unpaid = due stages owe.
        public string PaymentStatus { get; set; } = "Unpaid"; // Paid | Partial | Unpaid
        // Stage view of the same schedule: the first due/unpaid stage
        // (or the next upcoming stage when nothing is due yet), its
        // outstanding balance, and paid/total stage counts. Label is
        // empty and due 0 once every stage is paid.
        public string CurrentStageLabel { get; set; } = string.Empty;
        public decimal CurrentStageDue { get; set; }
        public int? CurrentStageSequence { get; set; }
        public int PaidStages { get; set; }
        public int TotalStages { get; set; }
        public List<MonthlyLedgerMonthDto> MissingMonths { get; set; } = new List<MonthlyLedgerMonthDto>();
        public List<MonthlyLedgerMonthDto> Months { get; set; } = new List<MonthlyLedgerMonthDto>();
    }

    public interface IMonthlyLedgerService
    {
        Task<MonthlyLedgerDto?> BuildAsync(int enrollmentId);
        Task<List<MonthlyLedgerDto>> BuildManyAsync(IReadOnlyCollection<int> enrollmentIds);
    }

    /// <summary>
    /// Per-enrollment monthly fee ledger. The schedule comes from the
    /// course fee structure (an intake-specific structure wins over the
    /// generic one) grouped by due month, labelled with the fee item
    /// names (component / certificate stage), and adjusted so it sums
    /// to the enrollment's internal TotalExpectedAmount (stage math
    /// only; never returned in a DTO or displayed). The whole adjustment
    /// difference lands on the certificate stage (or the last stage
    /// when there is no certificate item), so fixed stages such as the
    /// Diploma $15 components are never distorted; only a discount
    /// larger than the certificate stage walks backwards. Without a fee
    /// structure the total is split evenly over the course duration.
    /// Non-voided payments are allocated FIFO across the months, so the
    /// earliest unpaid month is always the missing one.
    /// </summary>
    public class MonthlyLedgerService : IMonthlyLedgerService
    {
        private readonly TanaadDbContext _db;

        public MonthlyLedgerService(TanaadDbContext db)
        {
            _db = db;
        }

        public async Task<MonthlyLedgerDto?> BuildAsync(int enrollmentId)
        {
            var ledgers = await BuildManyAsync(new[] { enrollmentId });
            return ledgers.FirstOrDefault();
        }

        public async Task<List<MonthlyLedgerDto>> BuildManyAsync(IReadOnlyCollection<int> enrollmentIds)
        {
            if (enrollmentIds.Count == 0) return new List<MonthlyLedgerDto>();

            var enrollments = await _db.Enrollments
                .AsNoTracking()
                .Include(e => e.Student)
                .Include(e => e.Course)
                .Include(e => e.Intake)
                .Include(e => e.PrimarySection)
                    .ThenInclude(cs => cs!.Module)
                .Include(e => e.Payments)
                .Where(e => enrollmentIds.Contains(e.Id))
                .ToListAsync();
            if (enrollments.Count == 0) return new List<MonthlyLedgerDto>();

            var courseIds = enrollments.Select(e => e.CourseId).Distinct().ToList();
            var structures = await _db.FeeStructures
                .AsNoTracking()
                .Include(f => f.Items)
                .Where(f => courseIds.Contains(f.CourseId))
                .ToListAsync();

            var branchNames = await _db.Branches
                .AsNoTracking()
                .ToDictionaryAsync(b => b.Id, b => b.Name);

            // Somalia time (UTC+3, no DST) decides the current month,
            // matching the dashboard.
            var somaliaNow = DateTime.UtcNow.AddHours(3);
            var currentMonth = new DateTime(somaliaNow.Year, somaliaNow.Month, 1);

            var byId = enrollments.ToDictionary(e => e.Id);
            var result = new List<MonthlyLedgerDto>();
            foreach (var id in enrollmentIds)
            {
                if (byId.TryGetValue(id, out var enrollment))
                    result.Add(Build(enrollment, structures, branchNames, currentMonth));
            }
            return result;
        }

        private static MonthlyLedgerDto Build(
            Enrollment enrollment,
            List<FeeStructure> structures,
            Dictionary<int, string> branchNames,
            DateTime currentMonth)
        {
            decimal totalExpected = Money(enrollment.TotalExpectedAmount);
            decimal totalPaid = Money(enrollment.Payments.Where(p => !p.IsVoided).Sum(p => p.Amount));

            var schedule = BuildSchedule(enrollment, structures, totalExpected);
            var startMonth = new DateTime(enrollment.StartDate.Year, enrollment.StartDate.Month, 1);

            var months = new List<MonthlyLedgerMonthDto>();
            decimal unallocated = totalPaid;
            foreach (var stage in schedule)
            {
                decimal paid = Math.Min(stage.Expected, Math.Max(0m, unallocated));
                unallocated -= paid;
                decimal balance = Money(stage.Expected - paid);
                var dueMonth = startMonth.AddMonths(stage.Sequence - 1);
                bool isDue = dueMonth <= currentMonth;
                bool isCurrent = dueMonth == currentMonth;

                string status;
                if (balance <= 0m) status = "Paid";
                else if (!isDue) status = "Upcoming";
                else if (paid > 0m) status = "Partial";
                else status = "Missing";

                months.Add(new MonthlyLedgerMonthDto
                {
                    Sequence = stage.Sequence,
                    Label = stage.Label,
                    Month = dueMonth.ToString("yyyy-MM", CultureInfo.InvariantCulture),
                    MonthLabel = dueMonth.ToString("MMMM yyyy", CultureInfo.InvariantCulture),
                    Expected = stage.Expected,
                    Paid = Money(paid),
                    Balance = balance,
                    Status = status,
                    IsCurrentMonth = isCurrent,
                    IsCertificate = stage.IsCertificate
                });
            }

            // Current stage: first due stage still owing money; if none
            // is due yet, the next upcoming unpaid stage.
            var currentStage = months.FirstOrDefault(m =>
                                   m.Balance > 0m && (m.Status == "Missing" || m.Status == "Partial"))
                               ?? months.FirstOrDefault(m => m.Balance > 0m);

            var missing = months
                .Where(m => m.Balance > 0m && (m.Status == "Missing" || m.Status == "Partial"))
                .ToList();
            decimal dueNow = Money(missing.Sum(m => m.Balance));
            int? branchId = enrollment.BranchId ?? enrollment.Student?.BranchId;

            return new MonthlyLedgerDto
            {
                EnrollmentId = enrollment.Id,
                StudentId = enrollment.StudentId,
                StudentCode = enrollment.Student?.StudentId ?? string.Empty,
                StudentName = enrollment.Student?.FullName ?? string.Empty,
                StudentPhone = enrollment.Student?.Phone ?? string.Empty,
                CourseId = enrollment.CourseId,
                CourseName = enrollment.Course?.Name ?? string.Empty,
                ModuleId = enrollment.PrimarySection?.ModuleId,
                ModuleName = enrollment.PrimarySection?.Module?.Name ?? string.Empty,
                IntakeId = enrollment.IntakeId,
                IntakeName = enrollment.Intake?.Name ?? string.Empty,
                BranchId = branchId,
                BranchName = branchId.HasValue && branchNames.TryGetValue(branchId.Value, out var name)
                    ? name
                    : null,
                TotalPaid = totalPaid,
                PaidSoFar = totalPaid,
                DueNowAmount = dueNow,
                MissingMonthsDue = dueNow,
                UpToDate = dueNow <= 0m,
                AllStagesPaid = months.All(m => m.Balance <= 0m),
                UnpaidStagesCount = months.Count(m => m.Balance > 0m),
                PaymentStatus = dueNow <= 0m ? "Paid" : totalPaid > 0m ? "Partial" : "Unpaid",
                CurrentStageLabel = currentStage?.Label ?? string.Empty,
                CurrentStageDue = currentStage?.Balance ?? 0m,
                CurrentStageSequence = currentStage?.Sequence,
                PaidStages = months.Count(m => m.Balance <= 0m),
                TotalStages = months.Count,
                MissingMonths = missing,
                Months = months
            };
        }

        private sealed class ScheduleStage
        {
            public int Sequence { get; set; }
            public string Label { get; set; } = string.Empty;
            public decimal Expected { get; set; }
            public bool IsCertificate { get; set; }
        }

        private static bool IsCertificateItem(string? itemName) =>
            (itemName ?? string.Empty).IndexOf("certificate", StringComparison.OrdinalIgnoreCase) >= 0;

        // Stages ascending by due month, labelled from the fee items.
        private static List<ScheduleStage> BuildSchedule(
            Enrollment enrollment, List<FeeStructure> structures, decimal totalExpected)
        {
            var structure = structures
                .Where(f => f.CourseId == enrollment.CourseId && f.Items.Count > 0)
                .OrderByDescending(f => f.IntakeId.HasValue && f.IntakeId.Value == enrollment.IntakeId)
                .ThenByDescending(f => !f.IntakeId.HasValue)
                .ThenByDescending(f => f.Id)
                .FirstOrDefault();

            // An intake-specific structure for a different intake must not
            // leak into this enrollment: only exact-intake or generic win.
            if (structure != null && structure.IntakeId.HasValue
                && structure.IntakeId.Value != enrollment.IntakeId)
            {
                structure = structures
                    .Where(f => f.CourseId == enrollment.CourseId && f.Items.Count > 0 && !f.IntakeId.HasValue)
                    .OrderByDescending(f => f.Id)
                    .FirstOrDefault();
            }

            if (structure != null)
            {
                var grouped = structure.Items
                    .GroupBy(i => Math.Max(1, i.DueMonth))
                    .OrderBy(g => g.Key)
                    .Select(g => new ScheduleStage
                    {
                        Sequence = g.Key,
                        Label = string.Join(" + ", g
                            .OrderBy(i => i.SequenceOrder).ThenBy(i => i.Id)
                            .Select(i => i.ItemName.Trim())
                            .Where(n => n.Length > 0)),
                        Expected = Money(g.Sum(i => i.Amount)),
                        IsCertificate = g.Any(i => IsCertificateItem(i.ItemName))
                    })
                    .ToList();
                foreach (var stage in grouped)
                {
                    if (stage.Label.Length == 0)
                        stage.Label = $"Month {stage.Sequence}";
                }

                if (grouped.Count > 0)
                {
                    // Adjust so the schedule sums to what this enrollment
                    // actually owes (discounts, legacy totals such as
                    // $177, ...). The whole difference lands on the
                    // certificate stage (last stage when there is no
                    // certificate item) so fixed $15 component stages
                    // stay exact.
                    decimal difference = Money(totalExpected - grouped.Sum(g => g.Expected));
                    int targetIndex = grouped.FindLastIndex(g => g.IsCertificate);
                    if (targetIndex < 0) targetIndex = grouped.Count - 1;
                    var target = grouped[targetIndex];
                    decimal adjusted = Money(target.Expected + difference);
                    if (adjusted >= 0m)
                    {
                        target.Expected = adjusted;
                    }
                    else
                    {
                        // Pathological discount bigger than the
                        // certificate stage: keep every stage
                        // non-negative, walking backwards from the
                        // certificate stage, preserving the exact total.
                        target.Expected = 0m;
                        decimal excess = -adjusted;
                        for (int i = targetIndex - 1; i >= 0 && excess > 0m; i--)
                        {
                            decimal cut = Math.Min(grouped[i].Expected, excess);
                            grouped[i].Expected = Money(grouped[i].Expected - cut);
                            excess = Money(excess - cut);
                        }
                        // Certificate stage not last and still short:
                        // continue with any stages after it.
                        for (int i = grouped.Count - 1; i > targetIndex && excess > 0m; i--)
                        {
                            decimal cut = Math.Min(grouped[i].Expected, excess);
                            grouped[i].Expected = Money(grouped[i].Expected - cut);
                            excess = Money(excess - cut);
                        }
                    }
                    return grouped;
                }
            }

            int duration = Math.Max(1, enrollment.Course?.DurationMonths ?? 1);
            var split = new List<ScheduleStage>();
            decimal each = duration > 0
                ? Math.Floor(totalExpected * 100m / duration) / 100m
                : totalExpected;
            decimal allocated = 0m;
            for (int i = 1; i <= duration; i++)
            {
                decimal amount = i == duration ? Money(totalExpected - allocated) : each;
                allocated = Money(allocated + amount);
                split.Add(new ScheduleStage
                {
                    Sequence = i,
                    Label = $"Month {i}",
                    Expected = amount
                });
            }
            return split;
        }

        private static decimal Money(decimal value) =>
            Math.Round(value, 2, MidpointRounding.AwayFromZero);

        /// <summary>True for a well-formed yyyy-MM month string.</summary>
        public static bool IsValidFeeMonth(string? value)
        {
            if (string.IsNullOrWhiteSpace(value)) return false;
            return DateTime.TryParseExact(value.Trim(), "yyyy-MM",
                CultureInfo.InvariantCulture, DateTimeStyles.None, out _);
        }
    }
}
