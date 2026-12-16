using Microsoft.AspNetCore.Authorization;
using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TanaadCollege.Api.Data;
using TanaadCollege.Api.Services;

namespace TanaadCollege.Api.Controllers
{
    [Authorize]
    [ApiController]
    [Route("api/[controller]")]
    public class TimetableController : ControllerBase
    {
        private readonly TanaadDbContext _db;
        private readonly IBranchScopeService _branchScope;

        public TimetableController(TanaadDbContext db, IBranchScopeService branchScope)
        {
            _db = db;
            _branchScope = branchScope;
        }

        [HttpGet]
        public async Task<IActionResult> GetTimetable(
            [FromQuery] string? dayOfWeek,
            [FromQuery] int? roomId,
            [FromQuery] int? instructorId,
            [FromQuery] int? courseId,
            [FromQuery] int? intakeId)
        {
            string? canonicalDay = null;
            if (!string.IsNullOrWhiteSpace(dayOfWeek))
            {
                canonicalDay = SchedulingConflictService.CanonicalizeDay(dayOfWeek);
                if (canonicalDay == null)
                {
                    return BadRequest(new
                    {
                        message = "Invalid day of week. Use a full day name: Saturday, Sunday, Monday, Tuesday, Wednesday, Thursday, or Friday."
                    });
                }
            }

            var query = _db.ClassSchedules
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs!.Course)
                        .ThenInclude(c => c!.Category)
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs!.Module)
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs!.Intake)
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs!.Room)
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs!.Instructor)
                .Include(s => s.TimeSlot)
                .Include(s => s.Room)
                .Include(s => s.Instructor)
                .AsQueryable();

            if (canonicalDay != null)
            {
                var dayLower = canonicalDay.ToLower();
                query = query.Where(s => s.DayOfWeek.Trim().ToLower() == dayLower);
            }

            if (roomId.HasValue)
                query = query.Where(s => (s.RoomId ?? s.ClassSection!.RoomId) == roomId.Value);

            if (instructorId.HasValue)
                query = query.Where(s => (s.InstructorId ?? s.ClassSection!.InstructorId) == instructorId.Value);

            if (courseId.HasValue)
                query = query.Where(s => s.ClassSection!.CourseId == courseId.Value);

            if (intakeId.HasValue)
                query = query.Where(s => s.ClassSection!.IntakeId == intakeId.Value);

            var scope = await _branchScope.GetAsync(User);
            if (!scope.IsSuperAdmin)
            {
                var ownBranchId = scope.BranchId;
                query = query.Where(s => s.ClassSection == null ||
                    s.ClassSection.BranchId == null || s.ClassSection.BranchId == ownBranchId);
            }
            var branchNames = await _branchScope.BranchNamesAsync();

            var schedules = await query.ToListAsync();

            // Sorted by teaching-week day order, then start time.
            var ordered = schedules
                .OrderBy(s => SchedulingConflictService.DayIndex(s.DayOfWeek))
                .ThenBy(s => s.TimeSlot?.StartTime ?? TimeSpan.MaxValue)
                .ThenBy(s => s.TimeSlot?.EndTime ?? TimeSpan.MaxValue)
                .ThenBy(s => s.ClassSection?.SectionName ?? string.Empty, StringComparer.OrdinalIgnoreCase)
                .ThenBy(s => s.Id)
                .ToList();

            var flatList = ordered.Select(s =>
            {
                // Effective room/instructor: schedule override, else the
                // section default.
                var effectiveRoom = s.Room ?? s.ClassSection?.Room;
                var effectiveInstructor = s.Instructor ?? s.ClassSection?.Instructor;

                return new
                {
                    ScheduleId = s.Id,
                    DayOfWeek = SchedulingConflictService.CanonicalizeDay(s.DayOfWeek) ?? s.DayOfWeek,
                    TimeSlotId = s.TimeSlotId,
                    TimeSlotName = s.TimeSlot?.Name ?? "",
                    StartTime = s.TimeSlot?.StartTime.ToString(@"hh\:mm") ?? "",
                    EndTime = s.TimeSlot?.EndTime.ToString(@"hh\:mm") ?? "",
                    SessionType = s.TimeSlot?.SessionType ?? "",
                    SectionId = s.ClassSectionId,
                    SectionName = s.ClassSection?.SectionName ?? "",
                    CourseId = s.ClassSection?.CourseId ?? 0,
                    CourseName = s.ClassSection?.Course?.Name ?? "",
                    CourseCode = s.ClassSection?.Course?.Code ?? "",
                    CategoryName = s.ClassSection?.Course?.Category?.Name ?? "",
                    ModuleName = s.ClassSection?.Module?.Name ?? "",
                    IntakeId = s.ClassSection?.IntakeId ?? 0,
                    IntakeName = s.ClassSection?.Intake?.Name ?? "",
                    RoomId = effectiveRoom?.Id ?? 0,
                    RoomName = effectiveRoom?.Name ?? "Unassigned",
                    RoomCapacity = effectiveRoom?.Capacity ?? 0,
                    InstructorId = effectiveInstructor?.Id ?? 0,
                    InstructorName = effectiveInstructor?.Name ?? "Unassigned",
                    BranchId = s.ClassSection?.BranchId,
                    BranchName = s.ClassSection?.BranchId != null &&
                                 branchNames.TryGetValue(s.ClassSection.BranchId.Value, out var branchName)
                        ? branchName
                        : null
                };
            }).ToList();

            // Group by day and time slot to easily identify parallel classes.
            var groupedByDay = SchedulingConflictService.DayOrder.Select(day =>
            {
                var daySchedules = flatList
                    .Where(s => s.DayOfWeek.Equals(day, StringComparison.OrdinalIgnoreCase))
                    .ToList();

                var slotsGroup = daySchedules
                    .GroupBy(s => s.TimeSlotId)
                    .Select(g => new
                    {
                        TimeSlotId = g.Key,
                        TimeSlotName = g.First().TimeSlotName,
                        StartTime = g.First().StartTime,
                        EndTime = g.First().EndTime,
                        SessionType = g.First().SessionType,
                        HasParallelClasses = g.Count() > 1,
                        ParallelCount = g.Count(),
                        Classes = g.ToList()
                    })
                    .OrderBy(slot => slot.StartTime, StringComparer.Ordinal)
                    .ThenBy(slot => slot.EndTime, StringComparer.Ordinal)
                    .ThenBy(slot => slot.TimeSlotId)
                    .ToList();

                return new
                {
                    Day = day,
                    TotalClasses = daySchedules.Count,
                    TimeSlots = slotsGroup
                };
            }).ToList();

            return Ok(new
            {
                TotalSchedules = flatList.Count,
                Days = groupedByDay,
                AllSchedules = flatList
            });
        }

        [HttpGet("slots")]
        public async Task<IActionResult> GetTimeSlots()
        {
            // All slots, including inactive ones: scheduling screens filter
            // to isActive, management screens need the full list.
            var slots = await _db.TimeSlots
                .OrderBy(t => t.StartTime)
                .ThenBy(t => t.EndTime)
                .ThenBy(t => t.Id)
                .Select(t => new
                {
                    t.Id,
                    t.Name,
                    StartTime = t.StartTime.ToString(@"hh\:mm"),
                    EndTime = t.EndTime.ToString(@"hh\:mm"),
                    t.SessionType,
                    t.IsActive
                })
                .ToListAsync();

            return Ok(slots);
        }
    }
}
