using Microsoft.AspNetCore.Authorization;
using System;
using System.Collections.Generic;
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
        private readonly IBranchScopeService _branchScope;

        public ClassSectionsController(TanaadDbContext db, ISchedulingConflictService conflictService,
            IBranchScopeService branchScope)
        {
            _db = db;
            _conflictService = conflictService;
            _branchScope = branchScope;
        }

        // ------------------------------------------------------------------
        // Helpers
        // ------------------------------------------------------------------

        private static string? CanonicalSectionStatus(string? status)
        {
            if (string.IsNullOrWhiteSpace(status)) return "Active";
            foreach (var candidate in new[] { "Active", "Inactive", "Completed", "Cancelled" })
            {
                if (string.Equals(candidate, status.Trim(), StringComparison.OrdinalIgnoreCase))
                    return candidate;
            }
            return null;
        }

        private static bool StatusIs(string? status, string expected) =>
            string.Equals((status ?? string.Empty).Trim(), expected, StringComparison.OrdinalIgnoreCase);

        private sealed class SectionValidation
        {
            public IActionResult? Error { get; set; }
            public string Status { get; set; } = "Active";
            public int? BranchId { get; set; }
        }

        private async Task<SectionValidation> ValidateSectionRequestAsync(
            CreateClassSectionRequest? request, int? excludeSectionId)
        {
            var result = new SectionValidation();

            if (request == null)
            {
                result.Error = BadRequest(new { message = "Section details are required." });
                return result;
            }

            if (string.IsNullOrWhiteSpace(request.SectionName))
            {
                result.Error = BadRequest(new { message = "Section name is required." });
                return result;
            }

            if (request.CourseId <= 0)
            {
                result.Error = BadRequest(new { message = "A valid course is required." });
                return result;
            }

            if (request.IntakeId <= 0)
            {
                result.Error = BadRequest(new { message = "A valid intake is required." });
                return result;
            }

            var course = await _db.Courses.FirstOrDefaultAsync(c => c.Id == request.CourseId);
            if (course == null)
            {
                result.Error = BadRequest(new { message = "Course does not exist." });
                return result;
            }

            if (!course.IsActive)
            {
                result.Error = BadRequest(new { message = $"Course '{course.Name}' is inactive and cannot have new sections." });
                return result;
            }

            var intake = await _db.Intakes.FirstOrDefaultAsync(i => i.Id == request.IntakeId);
            if (intake == null)
            {
                result.Error = BadRequest(new { message = "Intake does not exist." });
                return result;
            }

            // Branch: supplied branch wins; on update a missing branch
            // keeps the section's current branch; on create it defaults
            // to the first branch.
            if (request.BranchId.HasValue)
            {
                if (!await _branchScope.BranchExistsAsync(request.BranchId.Value))
                {
                    result.Error = BadRequest(new { message = "Branch does not exist." });
                    return result;
                }
                result.BranchId = request.BranchId;
            }
            else if (excludeSectionId.HasValue)
            {
                result.BranchId = await _db.ClassSections
                    .Where(cs => cs.Id == excludeSectionId.Value)
                    .Select(cs => cs.BranchId)
                    .FirstOrDefaultAsync();
            }
            else
            {
                result.BranchId = await _branchScope.FirstBranchIdAsync();
            }

            if (course.BranchId.HasValue && result.BranchId.HasValue &&
                course.BranchId.Value != result.BranchId.Value)
            {
                result.Error = BadRequest(new { message = $"Course '{course.Name}' belongs to a different branch than this section." });
                return result;
            }
            if (intake.BranchId.HasValue && result.BranchId.HasValue &&
                intake.BranchId.Value != result.BranchId.Value)
            {
                result.Error = BadRequest(new { message = $"Intake '{intake.Name}' belongs to a different branch than this section." });
                return result;
            }

            if (request.ModuleId.HasValue)
            {
                if (request.ModuleId.Value <= 0)
                {
                    result.Error = BadRequest(new { message = "Specified module does not exist." });
                    return result;
                }

                var module = await _db.CurriculumModules.FirstOrDefaultAsync(m => m.Id == request.ModuleId.Value);
                if (module == null)
                {
                    result.Error = BadRequest(new { message = "Specified module does not exist." });
                    return result;
                }

                if (module.CourseId != request.CourseId)
                {
                    result.Error = BadRequest(new { message = $"Module '{module.Name}' does not belong to course '{course.Name}'." });
                    return result;
                }

                if (!module.IsActive)
                {
                    result.Error = BadRequest(new { message = $"Module '{module.Name}' is inactive." });
                    return result;
                }
            }

            Room? room = null;
            if (request.RoomId.HasValue)
            {
                if (request.RoomId.Value <= 0)
                {
                    result.Error = BadRequest(new { message = "Specified room does not exist." });
                    return result;
                }

                room = await _db.Rooms.FirstOrDefaultAsync(r => r.Id == request.RoomId.Value);
                if (room == null)
                {
                    result.Error = BadRequest(new { message = "Specified room does not exist." });
                    return result;
                }

                if (!StatusIs(room.Status, "Available"))
                {
                    result.Error = BadRequest(new { message = $"Room '{room.Name}' is not available (status: {room.Status})." });
                    return result;
                }
            }

            if (request.InstructorId.HasValue)
            {
                if (request.InstructorId.Value <= 0)
                {
                    result.Error = BadRequest(new { message = "Specified instructor does not exist." });
                    return result;
                }

                var instructor = await _db.Instructors.FirstOrDefaultAsync(i => i.Id == request.InstructorId.Value);
                if (instructor == null)
                {
                    result.Error = BadRequest(new { message = "Specified instructor does not exist." });
                    return result;
                }

                if (!StatusIs(instructor.Status, "Active"))
                {
                    result.Error = BadRequest(new { message = $"Instructor '{instructor.Name}' is not active (status: {instructor.Status})." });
                    return result;
                }
            }

            if (request.MaxCapacity < 1)
            {
                result.Error = BadRequest(new { message = "Section capacity must be at least 1." });
                return result;
            }

            if (room != null && request.MaxCapacity > room.Capacity)
            {
                result.Error = BadRequest(new
                {
                    message = $"Section capacity ({request.MaxCapacity}) cannot exceed room '{room.Name}' capacity ({room.Capacity})."
                });
                return result;
            }

            var status = CanonicalSectionStatus(request.Status);
            if (status == null)
            {
                result.Error = BadRequest(new { message = "Section status must be Active, Inactive, Completed, or Cancelled." });
                return result;
            }
            result.Status = status;

            var nameLower = request.SectionName.Trim().ToLower();
            var duplicateQuery = _db.ClassSections.Where(cs =>
                cs.CourseId == request.CourseId
                && cs.IntakeId == request.IntakeId
                && cs.SectionName.Trim().ToLower() == nameLower
                && (excludeSectionId == null || cs.Id != excludeSectionId.Value));

            duplicateQuery = request.ModuleId == null
                ? duplicateQuery.Where(cs => cs.ModuleId == null)
                : duplicateQuery.Where(cs => cs.ModuleId == request.ModuleId.Value);
            duplicateQuery = duplicateQuery.Where(cs => cs.BranchId == result.BranchId);

            var duplicate = await duplicateQuery.AnyAsync();

            if (duplicate)
            {
                result.Error = Conflict(new
                {
                    message = $"A section named '{request.SectionName.Trim()}' already exists for this course, intake, and module."
                });
                return result;
            }

            return result;
        }

        /// <summary>
        /// Active enrollment ids per section, counting both the
        /// EnrollmentSection links and legacy PrimarySectionId-only rows.
        /// </summary>
        private async Task<Dictionary<int, HashSet<int>>> ActiveEnrollmentIdsBySectionAsync(
            ICollection<int>? sectionIds = null)
        {
            var linkQuery = _db.EnrollmentSections
                .Where(es => es.Enrollment != null && es.Enrollment.Status == "Active");
            if (sectionIds != null)
                linkQuery = linkQuery.Where(es => sectionIds.Contains(es.ClassSectionId));

            var links = await linkQuery
                .Select(es => new { es.ClassSectionId, es.EnrollmentId })
                .ToListAsync();

            var primaryQuery = _db.Enrollments
                .Where(e => e.Status == "Active" && e.PrimarySectionId.HasValue);
            if (sectionIds != null)
                primaryQuery = primaryQuery.Where(e => sectionIds.Contains(e.PrimarySectionId!.Value));

            var primaries = await primaryQuery
                .Select(e => new { ClassSectionId = e.PrimarySectionId!.Value, EnrollmentId = e.Id })
                .ToListAsync();

            var map = new Dictionary<int, HashSet<int>>();
            foreach (var row in links.Concat(primaries))
            {
                if (!map.TryGetValue(row.ClassSectionId, out var set))
                {
                    set = new HashSet<int>();
                    map[row.ClassSectionId] = set;
                }
                set.Add(row.EnrollmentId);
            }
            return map;
        }

        private static object BuildScheduleDto(ClassSchedule s, ClassSection? section)
        {
            return new
            {
                s.Id,
                DayOfWeek = SchedulingConflictService.CanonicalizeDay(s.DayOfWeek) ?? s.DayOfWeek,
                s.TimeSlotId,
                TimeSlot = s.TimeSlot?.Name ?? "",
                StartTime = s.TimeSlot?.StartTime.ToString(@"hh\:mm") ?? "",
                EndTime = s.TimeSlot?.EndTime.ToString(@"hh\:mm") ?? "",
                RoomId = s.RoomId ?? section?.RoomId,
                RoomName = s.Room?.Name ?? section?.Room?.Name ?? "",
                InstructorId = s.InstructorId ?? section?.InstructorId,
                InstructorName = s.Instructor?.Name ?? section?.Instructor?.Name ?? ""
            };
        }

        private static List<object> BuildScheduleDtos(ClassSection cs)
        {
            return cs.Schedules
                .OrderBy(s => SchedulingConflictService.DayIndex(s.DayOfWeek))
                .ThenBy(s => s.TimeSlot?.StartTime ?? TimeSpan.MaxValue)
                .ThenBy(s => s.Id)
                .Select(s => BuildScheduleDto(s, cs))
                .ToList();
        }

        private static object BuildSectionDto(ClassSection cs, int enrolledCount)
        {
            return new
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
                EnrolledCount = enrolledCount,
                AvailableSeats = Math.Max(0, cs.MaxCapacity - enrolledCount),
                cs.Status,
                cs.BranchId,
                BranchName = cs.Branch?.Name,
                ClassTimeLabel = SectionLabels.ClassTimeLabel(cs),
                Label = SectionLabels.ClearLabel(cs),
                SectionLabel = SectionLabels.ClearLabel(cs),
                Schedules = BuildScheduleDtos(cs)
            };
        }

        private IQueryable<ClassSection> SectionQuery()
        {
            return _db.ClassSections
                .Include(cs => cs.Branch)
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
                    .ThenInclude(s => s.Instructor);
        }

        private async Task<object?> LoadSectionDtoAsync(int id)
        {
            var cs = await SectionQuery().FirstOrDefaultAsync(s => s.Id == id);
            if (cs == null) return null;

            var counts = await ActiveEnrollmentIdsBySectionAsync(new List<int> { id });
            var enrolled = counts.TryGetValue(id, out var set) ? set.Count : 0;
            return BuildSectionDto(cs, enrolled);
        }

        private async Task<object?> LoadScheduleDtoAsync(int scheduleId)
        {
            var schedule = await _db.ClassSchedules
                .Include(s => s.TimeSlot)
                .Include(s => s.Room)
                .Include(s => s.Instructor)
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs!.Room)
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs!.Instructor)
                .FirstOrDefaultAsync(s => s.Id == scheduleId);

            if (schedule == null) return null;
            return BuildScheduleDto(schedule, schedule.ClassSection);
        }

        private IActionResult ConflictError(Services.ConflictResult conflict)
        {
            if (string.Equals(conflict.ConflictType, "Invalid", StringComparison.OrdinalIgnoreCase))
            {
                return BadRequest(new { conflictType = conflict.ConflictType, message = conflict.Message });
            }

            return Conflict(new { conflictType = conflict.ConflictType, message = conflict.Message });
        }

        // ------------------------------------------------------------------
        // Sections
        // ------------------------------------------------------------------

        [HttpGet]
        public async Task<IActionResult> GetSections([FromQuery] int? courseId, [FromQuery] int? intakeId)
        {
            var scope = await _branchScope.GetAsync(User);
            var query = SectionQuery();
            if (!scope.IsManager)
            {
                var ownBranchId = scope.BranchId;
                query = query.Where(cs => cs.BranchId == null || cs.BranchId == ownBranchId);
            }

            if (courseId.HasValue) query = query.Where(cs => cs.CourseId == courseId.Value);
            if (intakeId.HasValue) query = query.Where(cs => cs.IntakeId == intakeId.Value);

            var sections = await query
                .OrderBy(cs => cs.IntakeId)
                .ThenBy(cs => cs.CourseId)
                .ThenBy(cs => cs.SectionName)
                .ThenBy(cs => cs.Id)
                .ToListAsync();

            var counts = await ActiveEnrollmentIdsBySectionAsync(
                sections.Select(s => s.Id).ToList());

            var result = sections.Select(cs => BuildSectionDto(
                cs,
                counts.TryGetValue(cs.Id, out var set) ? set.Count : 0)).ToList();

            return Ok(result);
        }

        [HttpGet("{id:int}")]
        public async Task<IActionResult> GetSectionById(int id)
        {
            var cs = await SectionQuery()
                .Include(s => s.EnrollmentSections)
                    .ThenInclude(es => es.Enrollment)
                        .ThenInclude(e => e!.Student)
                .FirstOrDefaultAsync(s => s.Id == id);

            var scope = await _branchScope.GetAsync(User);
            if (cs == null || !scope.CanAccess(cs.BranchId, allowShared: true))
                return NotFound(new { message = $"Section #{id} not found." });

            // Students from links, plus any legacy primary-section-only rows.
            var studentsByEnrollment = new Dictionary<int, (string FullName, object Dto)>();
            var activeEnrollmentIds = new HashSet<int>();

            foreach (var es in cs.EnrollmentSections)
            {
                var enrollment = es.Enrollment;
                if (enrollment == null) continue;
                if (StatusIs(enrollment.Status, "Active")) activeEnrollmentIds.Add(enrollment.Id);
                var fullName = enrollment.Student?.FullName ?? "";
                studentsByEnrollment[enrollment.Id] = (fullName, new
                {
                    EnrollmentId = enrollment.Id,
                    StudentId = enrollment.StudentId,
                    StudentCode = enrollment.Student?.StudentId ?? "",
                    FullName = fullName,
                    Phone = enrollment.Student?.Phone ?? "",
                    enrollment.Status,
                    es.EnrolledAt
                });
            }

            var primaryEnrollments = await _db.Enrollments
                .Include(e => e.Student)
                .Where(e => e.PrimarySectionId == id)
                .ToListAsync();

            foreach (var enrollment in primaryEnrollments)
            {
                if (StatusIs(enrollment.Status, "Active")) activeEnrollmentIds.Add(enrollment.Id);
                if (studentsByEnrollment.ContainsKey(enrollment.Id)) continue;
                var fullName = enrollment.Student?.FullName ?? "";
                studentsByEnrollment[enrollment.Id] = (fullName, new
                {
                    EnrollmentId = enrollment.Id,
                    StudentId = enrollment.StudentId,
                    StudentCode = enrollment.Student?.StudentId ?? "",
                    FullName = fullName,
                    Phone = enrollment.Student?.Phone ?? "",
                    enrollment.Status,
                    EnrolledAt = enrollment.CreatedAt
                });
            }

            if (!scope.IsManager)
            {
                var visibleEnrollmentIds = await _db.Enrollments
                    .AsNoTracking()
                    .Where(e => studentsByEnrollment.Keys.Contains(e.Id) &&
                        ((e.BranchId ?? (e.Student != null ? e.Student.BranchId : null)) == scope.BranchId
                         || (scope.IncludesLegacyNullBranch && e.BranchId == null
                             && (e.Student == null || e.Student.BranchId == null))))
                    .Select(e => e.Id)
                    .ToListAsync();
                var visible = visibleEnrollmentIds.ToHashSet();
                foreach (var key in studentsByEnrollment.Keys.Where(k => !visible.Contains(k)).ToList())
                    studentsByEnrollment.Remove(key);
            }

            var students = studentsByEnrollment
                .OrderBy(kv => kv.Value.FullName, StringComparer.OrdinalIgnoreCase)
                .ThenBy(kv => kv.Key)
                .Select(kv => kv.Value.Dto)
                .ToList();

            var enrolledCount = activeEnrollmentIds.Count;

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
                EnrolledCount = enrolledCount,
                AvailableSeats = Math.Max(0, cs.MaxCapacity - enrolledCount),
                cs.Status,
                cs.BranchId,
                BranchName = cs.Branch?.Name,
                ClassTimeLabel = SectionLabels.ClassTimeLabel(cs),
                Label = SectionLabels.ClearLabel(cs),
                SectionLabel = SectionLabels.ClearLabel(cs),
                Schedules = BuildScheduleDtos(cs),
                Students = students
            });
        }

        [Authorize(Roles = "Manager")]
        [HttpPost]
        public async Task<IActionResult> CreateSection([FromBody] CreateClassSectionRequest? request)
        {
            var validation = await ValidateSectionRequestAsync(request, null);
            if (validation.Error != null) return validation.Error;

            var section = new ClassSection
            {
                SectionName = request!.SectionName.Trim(),
                CourseId = request.CourseId,
                ModuleId = request.ModuleId,
                IntakeId = request.IntakeId,
                InstructorId = request.InstructorId,
                RoomId = request.RoomId,
                MaxCapacity = request.MaxCapacity,
                Status = validation.Status,
                CreatedAt = DateTime.UtcNow,
                BranchId = validation.BranchId
            };

            if (request.InitialTimeSlotId.HasValue || !string.IsNullOrWhiteSpace(request.InitialScheduleDay))
            {
                var day = SchedulingConflictService.CanonicalizeDay(request.InitialScheduleDay);
                if (!request.InitialTimeSlotId.HasValue || day == null)
                    return BadRequest(new { message = "Select both a day and a time slot for the initial schedule." });

                var conflict = await _conflictService.CheckScheduleConflictsAsync(
                    section, day, request.InitialTimeSlotId.Value, roomId: null, instructorId: null);
                if (conflict.HasConflict) return ConflictError(conflict);

                section.Schedules.Add(new ClassSchedule { DayOfWeek = day, TimeSlotId = request.InitialTimeSlotId.Value });
            }

            _db.ClassSections.Add(section);
            await _db.SaveChangesAsync();

            var dto = await LoadSectionDtoAsync(section.Id);
            return CreatedAtAction(nameof(GetSectionById), new { id = section.Id }, dto);
        }

        [Authorize(Roles = "Manager")]
        [HttpPut("{id:int}")]
        public async Task<IActionResult> UpdateSection(int id, [FromBody] CreateClassSectionRequest? request)
        {
            var section = await _db.ClassSections.FirstOrDefaultAsync(s => s.Id == id);
            if (section == null) return NotFound(new { message = $"Section #{id} not found." });

            var validation = await ValidateSectionRequestAsync(request, id);
            if (validation.Error != null) return validation.Error;

            var counts = await ActiveEnrollmentIdsBySectionAsync(new List<int> { id });
            var enrolledCount = counts.TryGetValue(id, out var set) ? set.Count : 0;
            if (request!.MaxCapacity < enrolledCount)
            {
                return Conflict(new
                {
                    message = $"Section already has {enrolledCount} active students, so capacity cannot be reduced to {request.MaxCapacity}."
                });
            }

            section.SectionName = request.SectionName.Trim();
            section.CourseId = request.CourseId;
            section.ModuleId = request.ModuleId;
            section.IntakeId = request.IntakeId;
            section.InstructorId = request.InstructorId;
            section.RoomId = request.RoomId;
            section.MaxCapacity = request.MaxCapacity;
            section.Status = validation.Status;
            section.BranchId = validation.BranchId;

            await _db.SaveChangesAsync();

            var dto = await LoadSectionDtoAsync(id);
            return Ok(dto);
        }

        [Authorize(Roles = "Manager")]
        [HttpDelete("{id:int}")]
        public async Task<IActionResult> DeleteSection(int id)
        {
            var section = await _db.ClassSections.FirstOrDefaultAsync(s => s.Id == id);
            if (section == null) return NotFound(new { message = $"Section #{id} not found." });

            var hasLinks = await _db.EnrollmentSections.AnyAsync(es => es.ClassSectionId == id);
            var hasPrimary = await _db.Enrollments.AnyAsync(e => e.PrimarySectionId == id);
            if (hasLinks || hasPrimary)
            {
                return Conflict(new
                {
                    message = $"Section '{section.SectionName}' still has enrolled students and cannot be deleted. Move or remove those enrollments first."
                });
            }

            var schedules = await _db.ClassSchedules
                .Where(s => s.ClassSectionId == id)
                .ToListAsync();

            await using var transaction = await _db.Database.BeginTransactionAsync();
            _db.ClassSchedules.RemoveRange(schedules);
            _db.ClassSections.Remove(section);
            await _db.SaveChangesAsync();
            await transaction.CommitAsync();

            return Ok(new { message = "Section deleted successfully." });
        }

        // ------------------------------------------------------------------
        // Schedules
        // ------------------------------------------------------------------

        [HttpGet("schedule/{scheduleId:int}")]
        public async Task<IActionResult> GetSchedule(int scheduleId)
        {
            var scope = await _branchScope.GetAsync(User);
            var sectionBranchId = await _db.ClassSchedules.AsNoTracking()
                .Where(sch => sch.Id == scheduleId)
                .Select(sch => sch.ClassSection != null ? sch.ClassSection.BranchId : null)
                .FirstOrDefaultAsync();
            var scheduleExists = await _db.ClassSchedules.AnyAsync(sch => sch.Id == scheduleId);
            if (!scheduleExists || !scope.CanAccess(sectionBranchId, allowShared: true))
                return NotFound(new { message = $"Schedule #{scheduleId} not found." });

            var dto = await LoadScheduleDtoAsync(scheduleId);
            if (dto == null) return NotFound(new { message = $"Schedule #{scheduleId} not found." });
            return Ok(dto);
        }

        [Authorize(Roles = "Manager")]
        [HttpPost("schedule")]
        public async Task<IActionResult> AddSchedule([FromBody] CreateScheduleRequest? request)
        {
            if (request == null)
                return BadRequest(new { message = "Schedule details are required." });

            var canonicalDay = SchedulingConflictService.CanonicalizeDay(request.DayOfWeek);
            if (canonicalDay == null)
            {
                return BadRequest(new
                {
                    conflictType = "Invalid",
                    message = "Invalid day of week. Use a full day name: Saturday, Sunday, Monday, Tuesday, Wednesday, Thursday, or Friday."
                });
            }

            var conflict = await _conflictService.CheckScheduleConflictsAsync(
                request.ClassSectionId,
                canonicalDay,
                request.TimeSlotId,
                request.RoomId,
                request.InstructorId);

            if (conflict.HasConflict) return ConflictError(conflict);

            var schedule = new ClassSchedule
            {
                ClassSectionId = request.ClassSectionId,
                DayOfWeek = canonicalDay,
                TimeSlotId = request.TimeSlotId,
                // Store overrides exactly as given; null means "use the
                // section default" and must not be baked in here.
                RoomId = request.RoomId,
                InstructorId = request.InstructorId
            };

            _db.ClassSchedules.Add(schedule);
            await _db.SaveChangesAsync();

            var dto = await LoadScheduleDtoAsync(schedule.Id);
            return Ok(new
            {
                message = "Class schedule added successfully with 0 conflicts.",
                scheduleId = schedule.Id,
                schedule = dto
            });
        }

        [Authorize(Roles = "Manager")]
        [HttpPut("schedule/{scheduleId:int}")]
        public async Task<IActionResult> UpdateSchedule(int scheduleId, [FromBody] CreateScheduleRequest? request)
        {
            var schedule = await _db.ClassSchedules.FirstOrDefaultAsync(s => s.Id == scheduleId);
            if (schedule == null) return NotFound(new { message = $"Schedule #{scheduleId} not found." });

            if (request == null)
                return BadRequest(new { message = "Schedule details are required." });

            var canonicalDay = SchedulingConflictService.CanonicalizeDay(request.DayOfWeek);
            if (canonicalDay == null)
            {
                return BadRequest(new
                {
                    conflictType = "Invalid",
                    message = "Invalid day of week. Use a full day name: Saturday, Sunday, Monday, Tuesday, Wednesday, Thursday, or Friday."
                });
            }

            var conflict = await _conflictService.CheckScheduleConflictsAsync(
                request.ClassSectionId,
                canonicalDay,
                request.TimeSlotId,
                request.RoomId,
                request.InstructorId,
                excludeScheduleId: scheduleId);

            if (conflict.HasConflict) return ConflictError(conflict);

            schedule.ClassSectionId = request.ClassSectionId;
            schedule.DayOfWeek = canonicalDay;
            schedule.TimeSlotId = request.TimeSlotId;
            schedule.RoomId = request.RoomId;
            schedule.InstructorId = request.InstructorId;

            await _db.SaveChangesAsync();

            var dto = await LoadScheduleDtoAsync(schedule.Id);
            return Ok(new
            {
                message = "Class schedule updated successfully with 0 conflicts.",
                scheduleId = schedule.Id,
                schedule = dto
            });
        }

        [Authorize(Roles = "Manager")]
        [HttpDelete("schedule/{scheduleId:int}")]
        public async Task<IActionResult> DeleteSchedule(int scheduleId)
        {
            var schedule = await _db.ClassSchedules.FirstOrDefaultAsync(s => s.Id == scheduleId);
            if (schedule == null) return NotFound(new { message = $"Schedule #{scheduleId} not found." });

            _db.ClassSchedules.Remove(schedule);
            await _db.SaveChangesAsync();
            return Ok(new { message = "Schedule deleted successfully." });
        }
    }
}
