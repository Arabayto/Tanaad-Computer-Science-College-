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
        public int IntakeId { get; set; }
        public string IntakeName { get; set; } = string.Empty;
        public int? BranchId { get; set; }
        public string? BranchName { get; set; }
        public decimal TotalExpected { get; set; }
        public decimal TotalPaid { get; set; }
        public decimal RemainingBalance { get; set; }
        public string PaymentStatus { get; set; } = "Unpaid"; // Paid | Partial | Unpaid
        public decimal CurrentMonthOutstanding { get; set; }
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
    /// generic one) grouped by due month and adjusted so it sums to the
    /// enrollment's TotalExpectedAmount, with the difference on the last
    /// month. Without a fee structure the total is split evenly over the
    /// course duration. Non-voided payments are allocated FIFO across
    /// the months, so the earliest unpaid month is always the missing one.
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
            foreach (var (sequence, expected) in schedule)
            {
                decimal paid = Math.Min(expected, Math.Max(0m, unallocated));
                unallocated -= paid;
                decimal balance = Money(expected - paid);
                var dueMonth = startMonth.AddMonths(sequence - 1);
                bool isDue = dueMonth <= currentMonth;
                bool isCurrent = dueMonth == currentMonth;

                string status;
                if (balance <= 0m) status = "Paid";
                else if (!isDue) status = "Upcoming";
                else if (paid > 0m) status = "Partial";
                else status = "Missing";

                months.Add(new MonthlyLedgerMonthDto
                {
                    Sequence = sequence,
                    Label = $"Month {sequence}",
                    Month = dueMonth.ToString("yyyy-MM", CultureInfo.InvariantCulture),
                    MonthLabel = dueMonth.ToString("MMMM yyyy", CultureInfo.InvariantCulture),
                    Expected = expected,
                    Paid = Money(paid),
                    Balance = balance,
                    Status = status,
                    IsCurrentMonth = isCurrent
                });
            }

            decimal remaining = Math.Max(0m, Money(totalExpected - totalPaid));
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
                IntakeId = enrollment.IntakeId,
                IntakeName = enrollment.Intake?.Name ?? string.Empty,
                BranchId = branchId,
                BranchName = branchId.HasValue && branchNames.TryGetValue(branchId.Value, out var name)
                    ? name
                    : null,
                TotalExpected = totalExpected,
                TotalPaid = totalPaid,
                RemainingBalance = remaining,
                PaymentStatus = remaining <= 0m ? "Paid" : totalPaid > 0m ? "Partial" : "Unpaid",
                CurrentMonthOutstanding = months
                    .Where(m => m.IsCurrentMonth)
                    .Select(m => m.Balance)
                    .FirstOrDefault(),
                MissingMonths = months
                    .Where(m => m.Balance > 0m && (m.Status == "Missing" || m.Status == "Partial"))
                    .ToList(),
                Months = months
            };
        }

        // (sequence/due-month number, expected amount) pairs, ascending.
        private static List<(int Sequence, decimal Expected)> BuildSchedule(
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
                    .Select(g => (Sequence: g.Key, Expected: Money(g.Sum(i => i.Amount))))
                    .ToList();

                if (grouped.Count > 0)
                {
                    // Adjust so the schedule sums to what this enrollment
                    // actually owes (discounts, certificate fee, ...);
                    // the whole difference lands on the last month.
                    decimal difference = Money(totalExpected - grouped.Sum(g => g.Expected));
                    var last = grouped[grouped.Count - 1];
                    decimal adjusted = Money(last.Expected + difference);
                    if (adjusted >= 0m)
                    {
                        grouped[grouped.Count - 1] = (last.Sequence, adjusted);
                    }
                    else
                    {
                        // Pathological discount bigger than the last month:
                        // keep every month non-negative, walking backwards,
                        // while preserving the exact total.
                        grouped[grouped.Count - 1] = (last.Sequence, 0m);
                        decimal excess = -adjusted;
                        for (int i = grouped.Count - 2; i >= 0 && excess > 0m; i--)
                        {
                            decimal cut = Math.Min(grouped[i].Expected, excess);
                            grouped[i] = (grouped[i].Sequence, Money(grouped[i].Expected - cut));
                            excess = Money(excess - cut);
                        }
                    }
                    return grouped;
                }
            }

            int duration = Math.Max(1, enrollment.Course?.DurationMonths ?? 1);
            var split = new List<(int, decimal)>();
            decimal each = duration > 0
                ? Math.Floor(totalExpected * 100m / duration) / 100m
                : totalExpected;
            decimal allocated = 0m;
            for (int i = 1; i <= duration; i++)
            {
                decimal amount = i == duration ? Money(totalExpected - allocated) : each;
                allocated = Money(allocated + amount);
                split.Add((i, amount));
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
