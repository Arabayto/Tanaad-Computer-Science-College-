using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using TanaadCollege.Api.Data;
using TanaadCollege.Api.Models;

namespace TanaadCollege.Api.Services
{
    /// <summary>
    /// One naming rule for intake batches (Mubarik, 2026-12-16: keep the
    /// "Batches" naming): codes are always BATCH-yyyy-MM, generated from
    /// the start date, and an intake named after a month ("February 2027"
    /// / "February 2027 Batch") always starts in that month.
    ///
    /// The manual intake form used to default the dates to the current
    /// month, so typing a future month name created e.g. "February 2027"
    /// with Nov-Dec 2026 dates; manual code generation also produced
    /// INTAKE-yyyy-MM while the seeder produced BATCH-yyyy-MM.
    /// <see cref="Reconcile"/> repairs existing rows on startup: it only
    /// ever rewrites the code string and, for the narrow month-name
    /// mismatch below, shifts the dates. Records are never deleted, and
    /// a code rename that would collide with another intake is left
    /// alone and reported instead of overwriting.
    /// </summary>
    public static class IntakeNaming
    {
        private static readonly string[] MonthNames =
        {
            "January", "February", "March", "April", "May", "June",
            "July", "August", "September", "October", "November", "December"
        };

        // Exactly "February 2027" or "February 2027 Batch" (any case,
        // extra spaces tolerated). Anything else is a free-form name and
        // its dates are never second-guessed.
        private static readonly Regex MonthYearName = new(
            @"^\s*(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})(\s+Batch)?\s*$",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        // Legacy manual codes: INTAKE-yyyy-MM with optional -2/-3 suffix.
        private static readonly Regex LegacyIntakeCode = new(
            @"^INTAKE-(\d{4})-(\d{2})(-\d+)?$",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        // A generated BATCH/INTAKE code for a specific month; used to
        // decide whether a code still describes the (old) start month
        // and may follow a date correction.
        private static readonly Regex GeneratedCode = new(
            @"^(BATCH|INTAKE)-(\d{4})-(\d{2})(-\d+)?$",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        /// <summary>Canonical batch code for a start date.</summary>
        public static string CodeFor(DateTime startDate) =>
            $"BATCH-{startDate.Year}-{startDate.Month:D2}";

        /// <summary>
        /// Parses a month-named intake ("February 2027 Batch"). Returns
        /// false for every free-form name.
        /// </summary>
        public static bool TryParseMonthYearName(string? name, out int year, out int month)
        {
            year = 0;
            month = 0;
            if (string.IsNullOrWhiteSpace(name)) return false;
            var match = MonthYearName.Match(name);
            if (!match.Success) return false;
            month = Array.FindIndex(MonthNames, m =>
                string.Equals(m, match.Groups[1].Value, StringComparison.OrdinalIgnoreCase)) + 1;
            year = int.Parse(match.Groups[2].Value);
            return month >= 1 && year >= 2000 && year <= 2100;
        }

        /// <summary>
        /// When the name is a month name that disagrees with the start
        /// month, shifts start and end by the same whole months so the
        /// intake starts in its named month (day-of-month preserved,
        /// clamped by AddMonths, duration preserved). Otherwise returns
        /// the dates unchanged. Used on create/update so a mismatched
        /// intake can no longer be saved.
        /// </summary>
        public static (DateTime Start, DateTime End, bool Changed) AlignDatesToName(
            string? name, DateTime start, DateTime end)
        {
            if (!TryParseMonthYearName(name, out var year, out var month))
                return (start, end, false);
            var deltaMonths = (year - start.Year) * 12 + (month - start.Month);
            if (deltaMonths == 0)
                return (start, end, false);
            return (start.AddMonths(deltaMonths), end.AddMonths(deltaMonths), true);
        }

        /// <summary>
        /// Startup repair of existing intakes. Narrow guards, in order:
        /// 1. Month-name date fix: name is exactly "Month YYYY" or
        ///    "Month YYYY Batch", the start month/year differs from the
        ///    name, and the intake spans at most 92 days (a monthly
        ///    batch with a registration window; long intakes are never
        ///    moved). Start/end shift by whole months; a generated code
        ///    that described the old start month follows to the new
        ///    month when that code is free.
        /// 2. Legacy code rename: INTAKE-yyyy-MM(-n) becomes
        ///    BATCH-yyyy-MM(-n), code string only. If the BATCH code is
        ///    already taken by another intake, the row is left as-is.
        /// Returns one line per change/skip for logging and tests.
        /// The caller saves changes.
        /// </summary>
        public static List<string> Reconcile(TanaadDbContext context)
        {
            var report = new List<string>();
            var intakes = context.Intakes.OrderBy(i => i.Id).ToList();
            if (intakes.Count == 0) return report;

            bool CodeTaken(string code, int excludeId) => intakes.Any(i =>
                i.Id != excludeId &&
                string.Equals(i.Code.Trim(), code, StringComparison.OrdinalIgnoreCase));

            foreach (var intake in intakes)
            {
                // 1. Month-name vs start-date mismatch.
                if (TryParseMonthYearName(intake.Name, out var year, out var month)
                    && (intake.StartDate.Year != year || intake.StartDate.Month != month)
                    && (intake.EndDate.Date - intake.StartDate.Date).TotalDays <= 92
                    && intake.EndDate.Date >= intake.StartDate.Date)
                {
                    var oldStart = intake.StartDate;
                    var oldEnd = intake.EndDate;
                    var (start, end, _) = AlignDatesToName(
                        intake.Name, intake.StartDate, intake.EndDate);
                    intake.StartDate = start;
                    intake.EndDate = end;
                    report.Add(
                        $"Intake '{intake.Name}' dates moved {oldStart:yyyy-MM-dd}..{oldEnd:yyyy-MM-dd} " +
                        $"-> {start:yyyy-MM-dd}..{end:yyyy-MM-dd} to match its name.");

                    // A generated code naming the old start month follows
                    // the intake to its named month, when free.
                    var generated = GeneratedCode.Match((intake.Code ?? "").Trim());
                    if (generated.Success
                        && int.Parse(generated.Groups[2].Value) == oldStart.Year
                        && int.Parse(generated.Groups[3].Value) == oldStart.Month)
                    {
                        var target = CodeFor(start) + generated.Groups[4].Value;
                        if (!CodeTaken(target, intake.Id))
                        {
                            report.Add(
                                $"Intake '{intake.Name}' code {intake.Code} -> {target}.");
                            intake.Code = target;
                        }
                        else
                        {
                            report.Add(
                                $"Intake '{intake.Name}' code {intake.Code} left unchanged: " +
                                $"{target} already exists.");
                        }
                    }
                }

                // 2. Legacy INTAKE- code rename (string only).
                var legacy = LegacyIntakeCode.Match((intake.Code ?? "").Trim());
                if (legacy.Success)
                {
                    var target = $"BATCH-{legacy.Groups[1].Value}-{legacy.Groups[2].Value}" +
                                 legacy.Groups[3].Value;
                    if (!CodeTaken(target, intake.Id))
                    {
                        report.Add(
                            $"Intake '{intake.Name}' code {intake.Code} -> {target}.");
                        intake.Code = target;
                    }
                    else
                    {
                        report.Add(
                            $"Intake '{intake.Name}' code {intake.Code} left unchanged: " +
                            $"{target} already exists.");
                    }
                }
            }

            return report;
        }
    }
}
