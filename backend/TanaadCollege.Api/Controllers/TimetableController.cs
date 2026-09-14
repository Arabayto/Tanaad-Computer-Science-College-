using Microsoft.AspNetCore.Authorization;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TanaadCollege.Api.Data;

namespace TanaadCollege.Api.Controllers
{
    [Authorize]
    [ApiController]
    [Route("api/[controller]")]
    public class TimetableController : ControllerBase
    {
        private readonly TanaadDbContext _db;

        public TimetableController(TanaadDbContext db)
        {
            _db = db;
        }

        [HttpGet]
        public async Task<IActionResult> GetTimetable(
            [FromQuery] string? dayOfWeek,
            [FromQuery] int? roomId,
            [FromQuery] int? instructorId,
            [FromQuery] int? courseId,
            [FromQuery] int? intakeId)
        {
            var query = _db.ClassSchedules
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs!.Course)
                        .ThenInclude(c => c!.Category)
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs!.Module)
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs!.Intake)
                .Include(s => s.TimeSlot)
                .Include(s => s.Room)
                .Include(s => s.Instructor)
                .AsQueryable();

            if (!string.IsNullOrWhiteSpace(dayOfWeek))
                query = query.Where(s => s.DayOfWeek.ToLower() == dayOfWeek.Trim().ToLower());

            if (roomId.HasValue)
                query = query.Where(s => (s.RoomId ?? s.ClassSection!.RoomId) == roomId.Value);

            if (instructorId.HasValue)
                query = query.Where(s => (s.InstructorId ?? s.ClassSection!.InstructorId) == instructorId.Value);

            if (courseId.HasValue)
                query = query.Where(s => s.ClassSection!.CourseId == courseId.Value);

            if (intakeId.HasValue)
                query = query.Where(s => s.ClassSection!.IntakeId == intakeId.Value);

            var schedules = await query.ToListAsync();

            var flatList = schedules.Select(s =>
            {
                var effectiveRoom = s.Room ?? s.ClassSection?.Room;
                var effectiveInstructor = s.Instructor ?? s.ClassSection?.Instructor;

                return new
                {
                    ScheduleId = s.Id,
                    s.DayOfWeek,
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
                    InstructorName = effectiveInstructor?.Name ?? "Unassigned"
                };
            }).ToList();

            // Group by Day and TimeSlot to easily identify parallel classes
            var daysOrder = new[] { "Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday" };

            var groupedByDay = daysOrder.Select(day =>
            {
                var daySchedules = flatList.Where(s => s.DayOfWeek.Equals(day, StringComparison.OrdinalIgnoreCase)).ToList();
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
                    .OrderBy(slot => slot.StartTime)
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
            var slots = await _db.TimeSlots
                .Where(t => t.IsActive)
                .OrderBy(t => t.StartTime)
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

