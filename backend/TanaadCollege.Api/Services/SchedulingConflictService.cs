using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using TanaadCollege.Api.Data;

namespace TanaadCollege.Api.Services
{
    public class ConflictResult
    {
        public bool HasConflict { get; set; }
        public string ConflictType { get; set; } = string.Empty; // "Room", "Instructor", "Student", "None"
        public string Message { get; set; } = string.Empty;
    }

    public interface ISchedulingConflictService
    {
        Task<ConflictResult> CheckScheduleConflictsAsync(int classSectionId, string dayOfWeek, int timeSlotId, int? roomId, int? instructorId, int? excludeScheduleId = null);
        Task<ConflictResult> CheckStudentEnrollmentConflictAsync(int studentId, int classSectionId);
    }

    public class SchedulingConflictService : ISchedulingConflictService
    {
        private readonly TanaadDbContext _db;

        public SchedulingConflictService(TanaadDbContext db)
        {
            _db = db;
        }

        public async Task<ConflictResult> CheckScheduleConflictsAsync(
            int classSectionId, 
            string dayOfWeek, 
            int timeSlotId, 
            int? roomId, 
            int? instructorId, 
            int? excludeScheduleId = null)
        {
            var targetSlot = await _db.TimeSlots.FindAsync(timeSlotId);
            if (targetSlot == null)
            {
                return new ConflictResult { HasConflict = true, ConflictType = "Validation", Message = "Specified time slot does not exist." };
            }

            // Fall back to Section's default Room and Instructor if not explicitly overridden
            var section = await _db.ClassSections
                .Include(s => s.Course)
                .FirstOrDefaultAsync(s => s.Id == classSectionId);

            var effectiveRoomId = roomId ?? section?.RoomId;
            var effectiveInstructorId = instructorId ?? section?.InstructorId;

            // Query all existing schedules on the same Day
            var existingSchedules = await _db.ClassSchedules
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs.Course)
                .Include(s => s.TimeSlot)
                .Include(s => s.Room)
                .Include(s => s.Instructor)
                .Where(s => s.DayOfWeek.ToLower() == dayOfWeek.ToLower())
                .Where(s => excludeScheduleId == null || s.Id != excludeScheduleId)
                .ToListAsync();

            foreach (var schedule in existingSchedules)
            {
                if (schedule.TimeSlot == null) continue;

                // Check time overlap: (StartA < EndB) && (EndA > StartB)
                bool isTimeOverlap = targetSlot.StartTime < schedule.TimeSlot.EndTime && targetSlot.EndTime > schedule.TimeSlot.StartTime;
                if (!isTimeOverlap) continue;

                // 1. Check Room Conflict
                int? schedRoomId = schedule.RoomId ?? schedule.ClassSection?.RoomId;
                if (effectiveRoomId.HasValue && schedRoomId.HasValue && effectiveRoomId.Value == schedRoomId.Value)
                {
                    var roomName = schedule.Room?.Name ?? (await _db.Rooms.FindAsync(effectiveRoomId.Value))?.Name ?? "Room";
                    var conflictingSection = schedule.ClassSection?.SectionName ?? "Section";
                    var conflictingCourse = schedule.ClassSection?.Course?.Name ?? "Class";

                    return new ConflictResult
                    {
                        HasConflict = true,
                        ConflictType = "Room",
                        Message = $"Room conflict: '{roomName}' is already booked for '{conflictingCourse} - {conflictingSection}' on {dayOfWeek} at {schedule.TimeSlot.Name}."
                    };
                }

                // 2. Check Instructor Conflict
                int? schedInstId = schedule.InstructorId ?? schedule.ClassSection?.InstructorId;
                if (effectiveInstructorId.HasValue && schedInstId.HasValue && effectiveInstructorId.Value == schedInstId.Value)
                {
                    var instName = schedule.Instructor?.Name ?? (await _db.Instructors.FindAsync(effectiveInstructorId.Value))?.Name ?? "Instructor";
                    var conflictingSection = schedule.ClassSection?.SectionName ?? "Section";
                    var conflictingCourse = schedule.ClassSection?.Course?.Name ?? "Class";

                    return new ConflictResult
                    {
                        HasConflict = true,
                        ConflictType = "Instructor",
                        Message = $"Instructor conflict: '{instName}' is already assigned to teach '{conflictingCourse} - {conflictingSection}' on {dayOfWeek} at {schedule.TimeSlot.Name}."
                    };
                }
            }

            return new ConflictResult { HasConflict = false, ConflictType = "None", Message = "No schedule conflicts detected." };
        }

        public async Task<ConflictResult> CheckStudentEnrollmentConflictAsync(int studentId, int classSectionId)
        {
            var student = await _db.Students.FindAsync(studentId);
            var studentName = student?.FullName ?? $"Student #{studentId}";

            // New section schedules
            var newSchedules = await _db.ClassSchedules
                .Include(s => s.TimeSlot)
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs.Course)
                .Where(s => s.ClassSectionId == classSectionId)
                .ToListAsync();

            if (!newSchedules.Any())
            {
                return new ConflictResult { HasConflict = false, ConflictType = "None" };
            }

            // Get all sections student is currently actively enrolled in
            var activeSectionIds = await _db.EnrollmentSections
                .Include(es => es.Enrollment)
                .Where(es => es.Enrollment != null && es.Enrollment.StudentId == studentId && es.Enrollment.Status == "Active")
                .Select(es => es.ClassSectionId)
                .Distinct()
                .ToListAsync();

            // Also check PrimarySectionId from active enrollments
            var primarySectionIds = await _db.Enrollments
                .Where(e => e.StudentId == studentId && e.Status == "Active" && e.PrimarySectionId.HasValue)
                .Select(e => e.PrimarySectionId!.Value)
                .Distinct()
                .ToListAsync();

            var allExistingSectionIds = activeSectionIds.Union(primarySectionIds).Where(id => id != classSectionId).ToList();

            var existingSchedules = await _db.ClassSchedules
                .Include(s => s.TimeSlot)
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs.Course)
                .Where(s => allExistingSectionIds.Contains(s.ClassSectionId))
                .ToListAsync();

            foreach (var newSched in newSchedules)
            {
                if (newSched.TimeSlot == null) continue;

                foreach (var existSched in existingSchedules)
                {
                    if (existSched.TimeSlot == null) continue;

                    if (newSched.DayOfWeek.Equals(existSched.DayOfWeek, StringComparison.OrdinalIgnoreCase))
                    {
                        bool isTimeOverlap = newSched.TimeSlot.StartTime < existSched.TimeSlot.EndTime &&
                                             newSched.TimeSlot.EndTime > existSched.TimeSlot.StartTime;

                        if (isTimeOverlap)
                        {
                            var existCourse = existSched.ClassSection?.Course?.Name ?? "Enrolled Course";
                            var existSec = existSched.ClassSection?.SectionName ?? "Section";

                            return new ConflictResult
                            {
                                HasConflict = true,
                                ConflictType = "Student",
                                Message = $"Student conflict: {studentName} is already enrolled in '{existCourse} - {existSec}' on {newSched.DayOfWeek} at {existSched.TimeSlot.Name}."
                            };
                        }
                    }
                }
            }

            return new ConflictResult { HasConflict = false, ConflictType = "None", Message = "Student has no conflicting class sessions." };
        }
    }
}
