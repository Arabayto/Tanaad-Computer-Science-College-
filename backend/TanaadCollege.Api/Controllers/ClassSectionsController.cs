using Microsoft.AspNetCore.Authorization;
using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TanaadCollege.Api.Data;
using TanaadCollege.Api.DTOs;
using TanaadCollege.Api.Models;
using TanaadCollege.Api.Services;

namespace TanaadCollege.Api.Controllers
{
    [Authorize]
    [ApiController]
    [Route("api/[controller]")]
    public class ClassSectionsController : ControllerBase
    {
        private readonly TanaadDbContext _db;
        private readonly ISchedulingConflictService _conflictService;

        public ClassSectionsController(TanaadDbContext db, ISchedulingConflictService conflictService)
        {
            _db = db;
            _conflictService = conflictService;
        }

        [HttpGet]
        public async Task<IActionResult> GetSections([FromQuery] int? courseId, [FromQuery] int? intakeId)
        {
            var query = _db.ClassSections
                .Include(cs => cs.Course)
                .Include(cs => cs.Module)
                .Include(cs => cs.Intake)
                .Include(cs => cs.Room)
                .Include(cs => cs.Instructor)
                .Include(cs => cs.Schedules)
                    .ThenInclude(s => s.TimeSlot)
                .Include(cs => cs.Schedules)
                    .ThenInclude(s => s.Room)
                .Include(cs => cs.Schedules)
                    .ThenInclude(s => s.Instructor)
                .Include(cs => cs.EnrollmentSections)
                .AsQueryable();

            if (courseId.HasValue) query = query.Where(cs => cs.CourseId == courseId.Value);
            if (intakeId.HasValue) query = query.Where(cs => cs.IntakeId == intakeId.Value);

            var sections = await query.ToListAsync();
            var result = sections.Select(cs => new
            {
                cs.Id,
                cs.SectionName,
                cs.CourseId,
                CourseName = cs.Course?.Name ?? "",
                cs.ModuleId,
                ModuleName = cs.Module?.Name ?? "",
                cs.IntakeId,
                IntakeName = cs.Intake?.Name ?? "",
                cs.RoomId,
                RoomName = cs.Room?.Name ?? "",
                cs.InstructorId,
                InstructorName = cs.Instructor?.Name ?? "",
                cs.MaxCapacity,
                EnrolledCount = cs.EnrollmentSections.Count,
                AvailableSeats = Math.Max(0, cs.MaxCapacity - cs.EnrollmentSections.Count),
                cs.Status,
                Schedules = cs.Schedules.Select(s => new
                {
                    s.Id,
                    s.DayOfWeek,
                    s.TimeSlotId,
                    TimeSlot = s.TimeSlot?.Name ?? "",
                    StartTime = s.TimeSlot?.StartTime.ToString(@"hh\:mm"),
                    EndTime = s.TimeSlot?.EndTime.ToString(@"hh\:mm"),
                    RoomId = s.RoomId ?? cs.RoomId,
                    RoomName = s.Room?.Name ?? cs.Room?.Name ?? "",
                    InstructorId = s.InstructorId ?? cs.InstructorId,
                    InstructorName = s.Instructor?.Name ?? cs.Instructor?.Name ?? ""
                }).ToList()
            });

            return Ok(result);
        }

        [HttpGet("{id}")]
        public async Task<IActionResult> GetSectionById(int id)
        {
            var cs = await _db.ClassSections
                .Include(s => s.Course)
                .Include(s => s.Module)
                .Include(s => s.Intake)
                .Include(s => s.Room)
                .Include(s => s.Instructor)
                .Include(s => s.Schedules)
                    .ThenInclude(sc => sc.TimeSlot)
                .Include(s => s.EnrollmentSections)
                    .ThenInclude(es => es.Enrollment)
                        .ThenInclude(e => e!.Student)
                .FirstOrDefaultAsync(s => s.Id == id);

            if (cs == null) return NotFound(new { message = $"Section #{id} not found." });

            return Ok(new
            {
                cs.Id,
                cs.SectionName,
                cs.CourseId,
                CourseName = cs.Course?.Name ?? "",
                cs.ModuleId,
                ModuleName = cs.Module?.Name ?? "",
                cs.IntakeId,
                IntakeName = cs.Intake?.Name ?? "",
                cs.RoomId,
                RoomName = cs.Room?.Name ?? "",
                cs.InstructorId,
                InstructorName = cs.Instructor?.Name ?? "",
                cs.MaxCapacity,
                EnrolledCount = cs.EnrollmentSections.Count,
                cs.Status,
                Schedules = cs.Schedules.Select(s => new
                {
                    s.Id,
                    s.DayOfWeek,
                    s.TimeSlotId,
                    TimeSlot = s.TimeSlot?.Name ?? "",
                    StartTime = s.TimeSlot?.StartTime.ToString(@"hh\:mm"),
                    EndTime = s.TimeSlot?.EndTime.ToString(@"hh\:mm"),
                    Room = s.Room?.Name ?? cs.Room?.Name ?? "",
                    Instructor = s.Instructor?.Name ?? cs.Instructor?.Name ?? ""
                }),
                Students = cs.EnrollmentSections.Select(es => new
                {
                    es.Enrollment?.Student?.Id,
                    StudentCode = es.Enrollment?.Student?.StudentId ?? "",
                    FullName = es.Enrollment?.Student?.FullName ?? "",
                    Phone = es.Enrollment?.Student?.Phone ?? "",
                    es.EnrolledAt
                })
            });
        }

        [HttpPost]
        public async Task<IActionResult> CreateSection([FromBody] CreateClassSectionRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.SectionName))
                return BadRequest(new { message = "Section name is required." });

            var course = await _db.Courses.FindAsync(request.CourseId);
            if (course == null) return BadRequest(new { message = "Course does not exist." });

            var intake = await _db.Intakes.FindAsync(request.IntakeId);
            if (intake == null) return BadRequest(new { message = "Intake does not exist." });

            var section = new ClassSection
            {
                SectionName = request.SectionName.Trim(),
                CourseId = request.CourseId,
                ModuleId = request.ModuleId,
                IntakeId = request.IntakeId,
                InstructorId = request.InstructorId,
                RoomId = request.RoomId,
                MaxCapacity = request.MaxCapacity <= 0 ? 30 : request.MaxCapacity,
                Status = "Active",
                CreatedAt = DateTime.UtcNow
            };

            _db.ClassSections.Add(section);
            await _db.SaveChangesAsync();

            return CreatedAtAction(nameof(GetSectionById), new { id = section.Id }, section);
        }

        [HttpPost("schedule")]
        public async Task<IActionResult> AddSchedule([FromBody] CreateScheduleRequest request)
        {
            var section = await _db.ClassSections.FindAsync(request.ClassSectionId);
            if (section == null) return NotFound(new { message = "Class section not found." });

            var slot = await _db.TimeSlots.FindAsync(request.TimeSlotId);
            if (slot == null) return BadRequest(new { message = "Invalid time slot specified." });

            // RUN CONFLICT DETECTION ENGINE
            var conflict = await _conflictService.CheckScheduleConflictsAsync(
                request.ClassSectionId,
                request.DayOfWeek,
                request.TimeSlotId,
                request.RoomId,
                request.InstructorId);

            if (conflict.HasConflict)
            {
                return Conflict(new
                {
                    conflictType = conflict.ConflictType,
                    message = conflict.Message
                });
            }

            var schedule = new ClassSchedule
            {
                ClassSectionId = request.ClassSectionId,
                DayOfWeek = request.DayOfWeek.Trim(),
                TimeSlotId = request.TimeSlotId,
                RoomId = request.RoomId ?? section.RoomId,
                InstructorId = request.InstructorId ?? section.InstructorId
            };

            _db.ClassSchedules.Add(schedule);
            await _db.SaveChangesAsync();

            return Ok(new
            {
                message = "Class schedule added successfully with 0 conflicts.",
                scheduleId = schedule.Id,
                schedule
            });
        }

        [HttpDelete("schedule/{scheduleId}")]
        public async Task<IActionResult> DeleteSchedule(int scheduleId)
        {
            var schedule = await _db.ClassSchedules.FindAsync(scheduleId);
            if (schedule == null) return NotFound();

            _db.ClassSchedules.Remove(schedule);
            await _db.SaveChangesAsync();
            return Ok(new { message = "Schedule deleted successfully." });
        }
    }
}

