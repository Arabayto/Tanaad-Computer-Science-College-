using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using TanaadCollege.Api.Data;
using TanaadCollege.Api.Models;

namespace TanaadCollege.Api.Services
{
    public class ConflictResult
    {
        public bool HasConflict { get; set; }
        public string ConflictType { get; set; } = string.Empty; // "Room", "Instructor", "Student", "Section", "Invalid", "None"
        public string Message { get; set; } = string.Empty;
    }

    public interface ISchedulingConflictService
    {
        Task<ConflictResult> CheckScheduleConflictsAsync(int classSectionId, string dayOfWeek, int timeSlotId, int? roomId, int? instructorId, int? excludeScheduleId = null);
        Task<ConflictResult> CheckScheduleConflictsAsync(ClassSection section, string dayOfWeek, int timeSlotId, int? roomId, int? instructorId, int? excludeScheduleId = null);
        Task<ConflictResult> CheckStudentEnrollmentConflictAsync(int studentId, int classSectionId);
    }

    public class SchedulingConflictService : ISchedulingConflictService
    {
        private readonly TanaadDbContext _db;

        // Canonical teaching-week order used for deterministic ordering.
        public static readonly string[] DayOrder =
            { "Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday" };

        public SchedulingConflictService(TanaadDbContext db)
        {
            _db = db;
        }

        /// <summary>
        /// Returns the canonical full English day name ("Saturday".."Friday")
        /// for case-insensitive full-name input, or null when the value is
        /// null, empty, abbreviated, or otherwise not a valid day.
        /// </summary>
        public static string? CanonicalizeDay(string? dayOfWeek)
        {
            if (string.IsNullOrWhiteSpace(dayOfWeek)) return null;
            var trimmed = dayOfWeek.Trim();
            foreach (var day in DayOrder)
            {
                if (string.Equals(day, trimmed, StringComparison.OrdinalIgnoreCase))
                    return day;
            }
            return null;
        }

        public static int DayIndex(string? dayOfWeek)
        {
            var canonical = CanonicalizeDay(dayOfWeek);
            if (canonical == null) return int.MaxValue;
            return Array.IndexOf(DayOrder, canonical);
        }

        private static ConflictResult Invalid(string message) =>
            new ConflictResult { HasConflict = true, ConflictType = "Invalid", Message = message };

        private static ConflictResult None(string message) =>
            new ConflictResult { HasConflict = false, ConflictType = "None", Message = message };

        private static bool StatusIs(string? status, string expected) =>
            string.Equals((status ?? string.Empty).Trim(), expected, StringComparison.OrdinalIgnoreCase);

        private static bool IntakesOverlap(Intake? a, Intake? b)
        {
            if (a == null || b == null) return false;
            // Inclusive date-range overlap.
            return a.StartDate <= b.EndDate && b.StartDate <= a.EndDate;
        }

        private static bool TimesOverlap(TimeSlot a, TimeSlot b) =>
            a.StartTime < b.EndTime && b.StartTime < a.EndTime;

        public async Task<ConflictResult> CheckScheduleConflictsAsync(
            int classSectionId,
            string dayOfWeek,
            int timeSlotId,
            int? roomId,
            int? instructorId,
            int? excludeScheduleId = null)
        {
            if (classSectionId <= 0)
                return Invalid("A valid class section is required.");

            var section = await _db.ClassSections
                .Include(s => s.Course)
                .Include(s => s.Intake)
                .Include(s => s.Room)
                .Include(s => s.Instructor)
                .FirstOrDefaultAsync(s => s.Id == classSectionId);

            if (section == null)
                return Invalid("Class section does not exist.");

            return await CheckScheduleConflictsAsync(section, dayOfWeek, timeSlotId, roomId, instructorId, excludeScheduleId);
        }

        public async Task<ConflictResult> CheckScheduleConflictsAsync(
            ClassSection section,
            string dayOfWeek,
            int timeSlotId,
            int? roomId,
            int? instructorId,
            int? excludeScheduleId = null)
        {
            var canonicalDay = CanonicalizeDay(dayOfWeek);
            if (canonicalDay == null)
            {
                return Invalid("Invalid day of week. Use a full day name: Saturday, Sunday, Monday, Tuesday, Wednesday, Thursday, or Friday.");
            }

            if (!StatusIs(section.Status, "Active"))
                return Invalid($"Class section '{section.SectionName}' is not active (status: {section.Status}), so it cannot be scheduled.");

            var intake = section.Intake ?? await _db.Intakes.FindAsync(section.IntakeId);
            if (intake == null)
                return Invalid("Class section has no intake, so schedule conflicts cannot be checked.");

            if (timeSlotId <= 0)
                return Invalid("A valid time slot is required.");

            var targetSlot = await _db.TimeSlots.FirstOrDefaultAsync(t => t.Id == timeSlotId);
            if (targetSlot == null)
                return Invalid("Specified time slot does not exist.");

            if (!targetSlot.IsActive)
                return Invalid($"Time slot '{targetSlot.Name}' is inactive and cannot be scheduled.");

            if (targetSlot.EndTime <= targetSlot.StartTime)
                return Invalid($"Time slot '{targetSlot.Name}' has an invalid time range.");

            // Effective room/instructor: explicit override, else section default.
            var effectiveRoomId = roomId ?? section.RoomId;
            Room? effectiveRoom = null;
            if (effectiveRoomId.HasValue)
            {
                if (effectiveRoomId.Value <= 0)
                    return Invalid("Specified room does not exist.");

                effectiveRoom = roomId.HasValue
                    ? await _db.Rooms.FirstOrDefaultAsync(r => r.Id == effectiveRoomId.Value)
                    : section.Room ?? await _db.Rooms.FirstOrDefaultAsync(r => r.Id == effectiveRoomId.Value);

                if (effectiveRoom == null)
                    return Invalid("Specified room does not exist.");

                if (!StatusIs(effectiveRoom.Status, "Available"))
                    return Invalid($"Room '{effectiveRoom.Name}' is not available (status: {effectiveRoom.Status}).");

                if (effectiveRoom.Capacity < section.MaxCapacity)
                {
                    return Invalid(
                        $"Room '{effectiveRoom.Name}' holds {effectiveRoom.Capacity} students, which is less than this section's capacity of {section.MaxCapacity}.");
                }
            }

            var effectiveInstructorId = instructorId ?? section.InstructorId;
            Instructor? effectiveInstructor = null;
            if (effectiveInstructorId.HasValue)
            {
                if (effectiveInstructorId.Value <= 0)
                    return Invalid("Specified instructor does not exist.");

                effectiveInstructor = instructorId.HasValue
                    ? await _db.Instructors.FirstOrDefaultAsync(i => i.Id == effectiveInstructorId.Value)
                    : section.Instructor ?? await _db.Instructors.FirstOrDefaultAsync(i => i.Id == effectiveInstructorId.Value);

                if (effectiveInstructor == null)
                    return Invalid("Specified instructor does not exist.");

                if (!StatusIs(effectiveInstructor.Status, "Active"))
                    return Invalid($"Instructor '{effectiveInstructor.Name}' is not active (status: {effectiveInstructor.Status}).");
            }

            var dayLower = canonicalDay.ToLower();
            var existingSchedules = await _db.ClassSchedules
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs!.Course)
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs!.Intake)
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs!.Room)
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs!.Instructor)
                .Include(s => s.TimeSlot)
                .Include(s => s.Room)
                .Include(s => s.Instructor)
                .Where(s => s.DayOfWeek.Trim().ToLower() == dayLower)
                .Where(s => excludeScheduleId == null || s.Id != excludeScheduleId.Value)
                .ToListAsync();

            // Only schedules that can actually collide: same canonical day,
            // overlapping time, and an intake date range overlapping this
            // section's intake. Deterministic order: start time, then id.
            var candidates = existingSchedules
                .Where(s => s.TimeSlot != null)
                .Where(s => CanonicalizeDay(s.DayOfWeek) == canonicalDay)
                .Where(s => TimesOverlap(targetSlot, s.TimeSlot!))
                .Where(s => IntakesOverlap(intake, s.ClassSection?.Intake))
                .OrderBy(s => s.TimeSlot!.StartTime)
                .ThenBy(s => s.TimeSlot!.EndTime)
                .ThenBy(s => s.Id)
                .ToList();

            // 1. The same section cannot have two overlapping sessions,
            //    regardless of room or instructor.
            foreach (var schedule in candidates)
            {
                if (schedule.ClassSectionId != section.Id) continue;
                return new ConflictResult
                {
                    HasConflict = true,
                    ConflictType = "Section",
                    Message = $"Section conflict: '{section.Course?.Name ?? "Class"} - {section.SectionName}' already has a session on {canonicalDay} at {schedule.TimeSlot!.Name} overlapping {targetSlot.Name}."
                };
            }

            // 2. Room overlap (effective room on both sides).
            if (effectiveRoomId.HasValue)
            {
                foreach (var schedule in candidates)
                {
                    var schedRoomId = schedule.RoomId ?? schedule.ClassSection?.RoomId;
                    if (!schedRoomId.HasValue || schedRoomId.Value != effectiveRoomId.Value) continue;

                    var roomName = schedule.Room?.Name ?? schedule.ClassSection?.Room?.Name ?? effectiveRoom?.Name ?? "Room";
                    var conflictingSection = schedule.ClassSection?.SectionName ?? "Section";
                    var conflictingCourse = schedule.ClassSection?.Course?.Name ?? "Class";

                    return new ConflictResult
                    {
                        HasConflict = true,
                        ConflictType = "Room",
                        Message = $"Room conflict: '{roomName}' is already booked for '{conflictingCourse} - {conflictingSection}' on {canonicalDay} at {schedule.TimeSlot!.Name}."
                    };
                }
            }

            // 3. Instructor overlap (effective instructor on both sides).
            if (effectiveInstructorId.HasValue)
            {
                foreach (var schedule in candidates)
                {
                    var schedInstId = schedule.InstructorId ?? schedule.ClassSection?.InstructorId;
                    if (!schedInstId.HasValue || schedInstId.Value != effectiveInstructorId.Value) continue;

                    var instName = schedule.Instructor?.Name ?? schedule.ClassSection?.Instructor?.Name ?? effectiveInstructor?.Name ?? "Instructor";
                    var conflictingSection = schedule.ClassSection?.SectionName ?? "Section";
                    var conflictingCourse = schedule.ClassSection?.Course?.Name ?? "Class";

                    return new ConflictResult
                    {
                        HasConflict = true,
                        ConflictType = "Instructor",
                        Message = $"Instructor conflict: '{instName}' is already assigned to teach '{conflictingCourse} - {conflictingSection}' on {canonicalDay} at {schedule.TimeSlot!.Name}."
                    };
                }
            }

            return None("No schedule conflicts detected.");
        }

        public async Task<ConflictResult> CheckStudentEnrollmentConflictAsync(int studentId, int classSectionId)
        {
            if (studentId <= 0)
                return Invalid("A valid student is required.");

            if (classSectionId <= 0)
                return Invalid("A valid class section is required.");

            var student = await _db.Students.FirstOrDefaultAsync(s => s.Id == studentId);
            if (student == null)
                return Invalid("Student does not exist.");

            var targetSection = await _db.ClassSections
                .Include(s => s.Course)
                .Include(s => s.Intake)
                .FirstOrDefaultAsync(s => s.Id == classSectionId);

            if (targetSection == null)
                return Invalid("Class section does not exist.");

            if (targetSection.Intake == null)
                return Invalid("Class section has no intake, so student conflicts cannot be checked.");

            var targetSchedules = await _db.ClassSchedules
                .Include(s => s.TimeSlot)
                .Where(s => s.ClassSectionId == classSectionId)
                .ToListAsync();

            var orderedTarget = targetSchedules
                .Where(s => s.TimeSlot != null)
                .OrderBy(s => DayIndex(s.DayOfWeek))
                .ThenBy(s => s.TimeSlot!.StartTime)
                .ThenBy(s => s.Id)
                .ToList();

            foreach (var target in orderedTarget)
            {
                if (CanonicalizeDay(target.DayOfWeek) == null)
                {
                    return Invalid(
                        $"Section '{targetSection.SectionName}' has a schedule with an invalid day ('{target.DayOfWeek}'). Fix the timetable before enrolling students.");
                }
            }

            if (orderedTarget.Count == 0)
                return None("Student has no conflicting class sessions.");

            // Sections the student already attends through other Active
            // enrollments: primary section plus EnrollmentSection links.
            // The target section itself is excluded: already being enrolled
            // in it is a duplicate-enrollment concern for the controller,
            // not a timetable conflict with oneself.
            var linkedSectionIds = await _db.EnrollmentSections
                .Where(es => es.Enrollment != null
                             && es.Enrollment.StudentId == studentId
                             && es.Enrollment.Status == "Active")
                .Select(es => es.ClassSectionId)
                .Distinct()
                .ToListAsync();

            var primarySectionIds = await _db.Enrollments
                .Where(e => e.StudentId == studentId
                            && e.Status == "Active"
                            && e.PrimarySectionId.HasValue)
                .Select(e => e.PrimarySectionId!.Value)
                .Distinct()
                .ToListAsync();

            var otherSectionIds = linkedSectionIds
                .Union(primarySectionIds)
                .Where(id => id != classSectionId)
                .ToList();

            if (otherSectionIds.Count == 0)
                return None("Student has no conflicting class sessions.");

            var existingSchedules = await _db.ClassSchedules
                .Include(s => s.TimeSlot)
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs!.Course)
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs!.Intake)
                .Where(s => otherSectionIds.Contains(s.ClassSectionId))
                .ToListAsync();

            var orderedExisting = existingSchedules
                .Where(s => s.TimeSlot != null)
                .Where(s => CanonicalizeDay(s.DayOfWeek) != null)
                .Where(s => IntakesOverlap(targetSection.Intake, s.ClassSection?.Intake))
                .OrderBy(s => DayIndex(s.DayOfWeek))
                .ThenBy(s => s.TimeSlot!.StartTime)
                .ThenBy(s => s.Id)
                .ToList();

            foreach (var target in orderedTarget)
            {
                var targetDay = CanonicalizeDay(target.DayOfWeek);
                foreach (var existing in orderedExisting)
                {
                    if (CanonicalizeDay(existing.DayOfWeek) != targetDay) continue;
                    if (!TimesOverlap(target.TimeSlot!, existing.TimeSlot!)) continue;

                    var existCourse = existing.ClassSection?.Course?.Name ?? "Enrolled Course";
                    var existSec = existing.ClassSection?.SectionName ?? "Section";

                    return new ConflictResult
                    {
                        HasConflict = true,
                        ConflictType = "Student",
                        Message = $"Student conflict: {student.FullName} is already enrolled in '{existCourse} - {existSec}' on {targetDay} at {existing.TimeSlot!.Name}, which overlaps '{targetSection.Course?.Name ?? "Class"} - {targetSection.SectionName}' at {target.TimeSlot!.Name}."
                    };
                }
            }

            return None("Student has no conflicting class sessions.");
        }
    }
}
