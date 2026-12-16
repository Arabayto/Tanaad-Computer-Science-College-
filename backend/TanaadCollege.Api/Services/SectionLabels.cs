using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using TanaadCollege.Api.Models;

namespace TanaadCollege.Api.Services
{
    /// <summary>
    /// Display labels for a class section (name / class time / component)
    /// plus parsing of a category's DefaultDays text into schedule days.
    /// Shared by the enrollment and student DTOs so every screen shows
    /// the same "A+ Month 1 · 8:00 AM" style labels.
    /// </summary>
    public static class SectionLabels
    {
        // The college week starts on Saturday.
        public static readonly string[] WeekOrder =
            { "Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday" };

        private static readonly Dictionary<string, string> DayAliases =
            new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                ["saturday"] = "Saturday", ["sat"] = "Saturday",
                ["sunday"] = "Sunday", ["sun"] = "Sunday",
                ["monday"] = "Monday", ["mon"] = "Monday",
                ["tuesday"] = "Tuesday", ["tue"] = "Tuesday", ["tues"] = "Tuesday",
                ["wednesday"] = "Wednesday", ["wed"] = "Wednesday",
                ["thursday"] = "Thursday", ["thu"] = "Thursday",
                ["thur"] = "Thursday", ["thurs"] = "Thursday",
                ["friday"] = "Friday", ["fri"] = "Friday"
            };

        /// <summary>"8:00 AM" style label for a time of day.</summary>
        public static string FormatTime(TimeSpan time)
        {
            var value = DateTime.Today.Add(time);
            return value.ToString("h:mm tt", CultureInfo.InvariantCulture);
        }

        /// <summary>"8:00 AM–9:00 AM" for one slot.</summary>
        public static string SlotLabel(TimeSlot slot) =>
            $"{FormatTime(slot.StartTime)}–{FormatTime(slot.EndTime)}";

        /// <summary>
        /// Distinct class times of a section, earliest first, e.g.
        /// "8:00 AM–9:00 AM". Empty when the section has no schedules.
        /// </summary>
        public static string ClassTimeLabel(ClassSection? section)
        {
            if (section == null) return string.Empty;
            var slots = section.Schedules
                .Where(s => s.TimeSlot != null)
                .Select(s => s.TimeSlot!)
                .GroupBy(t => new { t.StartTime, t.EndTime })
                .Select(g => g.First())
                .OrderBy(t => t.StartTime)
                .ThenBy(t => t.EndTime)
                .Select(SlotLabel)
                .ToList();
            return string.Join(", ", slots);
        }

        public static string PrimarySectionLabel(ClassSection? section) =>
            section?.SectionName ?? "Unassigned";

        public static string ModuleName(ClassSection? section) =>
            section?.Module?.Name ?? string.Empty;

        /// <summary>
        /// Clear one-line section label:
        /// "8:00 AM–9:00 AM · A+ Month 1 · December 2026 Batch ·
        /// Tanaad Campus One" (time · component · batch · branch).
        /// Empty parts are skipped; component falls back to course name.
        /// </summary>
        public static string ClearLabel(
            ClassSection? section, string? branchName = null, string? intakeName = null)
        {
            if (section == null) return string.Empty;
            var parts = new[]
            {
                ClassTimeLabel(section),
                section.Module?.Name ?? section.Course?.Name ?? string.Empty,
                intakeName ?? section.Intake?.Name ?? string.Empty,
                branchName ?? section.Branch?.Name ?? string.Empty
            };
            return string.Join(" · ", parts.Where(p => !string.IsNullOrWhiteSpace(p)));
        }

        /// <summary>
        /// Parses category DefaultDays text into schedule days.
        /// Ranges: "Saturday to Wednesday", "Sat-Wed", "Thu-Fri" expand
        /// inclusively over the Saturday-first week. Lists:
        /// "Thursday and Friday", "Thu/Fri", "Thursday, Friday" keep the
        /// named days. Anything unrecognised defaults to
        /// Saturday-Wednesday.
        /// </summary>
        public static List<string> ParseDefaultDays(string? defaultDays)
        {
            var fallback = new List<string>
                { "Saturday", "Sunday", "Monday", "Tuesday", "Wednesday" };
            if (string.IsNullOrWhiteSpace(defaultDays)) return fallback;

            var text = defaultDays.Trim().ToLowerInvariant();
            var tokens = text
                .Split(new[] { ' ', ',', '/', '&', '-', '–', '—', '+', ';' },
                    StringSplitOptions.RemoveEmptyEntries)
                .Select(t => t.Trim('.', '(', ')'))
                .ToList();

            var days = new List<string>();
            foreach (var token in tokens)
            {
                if (DayAliases.TryGetValue(token, out var day) && !days.Contains(day))
                    days.Add(day);
            }
            if (days.Count == 0) return fallback;
            if (days.Count == 1) return days;

            bool isRange = tokens.Contains("to")
                           || text.Contains('-') || text.Contains('–') || text.Contains('—');
            if (isRange && days.Count == 2)
            {
                int start = Array.IndexOf(WeekOrder, days[0]);
                int end = Array.IndexOf(WeekOrder, days[1]);
                var range = new List<string>();
                for (int i = start; ; i = (i + 1) % WeekOrder.Length)
                {
                    range.Add(WeekOrder[i]);
                    if (i == end) break;
                }
                return range;
            }

            return days.OrderBy(d => Array.IndexOf(WeekOrder, d)).ToList();
        }
    }
}
