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
    public class EnrollmentsController : ControllerBase
    {
        private readonly TanaadDbContext _db;
        private readonly ISchedulingConflictService _conflictService;
        private readonly IBranchScopeService _branchScope;
        private readonly IMonthlyLedgerService _monthlyLedger;

        public EnrollmentsController(TanaadDbContext db, ISchedulingConflictService conflictService,
            IBranchScopeService branchScope, IMonthlyLedgerService monthlyLedger)
        {
            _db = db;
            _conflictService = conflictService;
            _branchScope = branchScope;
            _monthlyLedger = monthlyLedger;
        }

        private static int? EffectiveBranchId(Enrollment e) =>
            e.BranchId ?? e.Student?.BranchId;

        // ------------------------------------------------------------------
        // Helpers
        // ------------------------------------------------------------------

        private static bool StatusIs(string? status, string expected) =>
            string.Equals((status ?? string.Empty).Trim(), expected, StringComparison.OrdinalIgnoreCase);

        private static string? CanonicalEnrollmentStatus(string? status)
        {
            if (string.IsNullOrWhiteSpace(status)) return null;
            foreach (var candidate in new[] { "Active", "Suspended", "Completed", "Dropped" })
            {
                if (string.Equals(candidate, status.Trim(), StringComparison.OrdinalIgnoreCase))
                    return candidate;
            }
            return null;
        }

        private static decimal Money(decimal value) =>
            Math.Round(value, 2, MidpointRounding.AwayFromZero);

        private static DateTime AsUtc(DateTime value)
        {
            if (value.Kind == DateTimeKind.Local) return value.ToUniversalTime();
            return DateTime.SpecifyKind(value, DateTimeKind.Utc);
        }

        /// <summary>
        /// Resolves the enrollment schedule type. Returns null (and sets
        /// <paramref name="error"/>) when the caller must choose explicitly.
        /// Weekend-default courses are weekend-only tracks, so the DTO's
        /// default "Normal" (also what older clients hard-code) resolves to
        /// Weekend for them.
        /// </summary>
        private static string? ResolveScheduleType(string? requested, Course course, out string? error)
        {
            error = null;
            var courseDefault = (course.DefaultScheduleType ?? string.Empty).Trim();

            if (string.IsNullOrWhiteSpace(requested))
            {
                if (StatusIs(courseDefault, "Weekend")) return "Weekend";
                if (StatusIs(courseDefault, "Normal")) return "Normal";
                error = $"Course '{course.Name}' runs both Normal and Weekend tracks. Choose Normal or Weekend.";
                return null;
            }

            var trimmed = requested.Trim();
            if (StatusIs(trimmed, "Both"))
            {
                error = "Schedule type cannot be Both. Choose Normal or Weekend.";
                return null;
            }

            if (StatusIs(trimmed, "Weekend")) return "Weekend";

            if (StatusIs(trimmed, "Normal"))
            {
                return StatusIs(courseDefault, "Weekend") ? "Weekend" : "Normal";
            }

            error = "Schedule type must be Normal or Weekend.";
            return null;
        }

        private sealed class FeeValidation
        {
            public IActionResult? Error { get; set; }
            public decimal Tuition { get; set; }
            public decimal Discount { get; set; }
            public decimal CertificateFee { get; set; }
            public decimal InternalStageTotal { get; set; } // internal stage math only
        }

        private FeeValidation ValidateFees(decimal tuition, decimal discount, decimal certificateFee)
        {
            var result = new FeeValidation
            {
                Tuition = Money(tuition),
                Discount = Money(discount),
                CertificateFee = Money(certificateFee)
            };

            if (result.Tuition < 0 || result.Discount < 0 || result.CertificateFee < 0)
            {
                result.Error = BadRequest(new { message = "Tuition fee, discount, and certificate fee cannot be negative." });
                return result;
            }

            if (result.Discount > result.Tuition + result.CertificateFee)
            {
                result.Error = BadRequest(new
                {
                    message = "Discount cannot exceed the stage fees for this course."
                });
                return result;
            }

            result.InternalStageTotal = Money(result.Tuition + result.CertificateFee - result.Discount);
            return result;
        }

        /// <summary>
        /// Active students occupying a section, counting both
        /// EnrollmentSection links and legacy PrimarySectionId-only rows.
        /// </summary>
        private async Task<int> ActiveSectionCountAsync(int sectionId, int? excludeEnrollmentId = null)
        {
            var linkedIds = await _db.EnrollmentSections
                .Where(es => es.ClassSectionId == sectionId
                             && es.Enrollment != null
                             && es.Enrollment.Status == "Active")
                .Select(es => es.EnrollmentId)
                .ToListAsync();

            var primaryIds = await _db.Enrollments
                .Where(e => e.PrimarySectionId == sectionId && e.Status == "Active")
                .Select(e => e.Id)
                .ToListAsync();

            var ids = new HashSet<int>(linkedIds.Concat(primaryIds));
            if (excludeEnrollmentId.HasValue) ids.Remove(excludeEnrollmentId.Value);
            return ids.Count;
        }

        private async Task<IActionResult?> ValidateSectionForEnrollmentAsync(
            int studentId, int courseId, int intakeId, int sectionId, int? excludeEnrollmentId,
            BranchScope? scope = null)
        {
            var section = await _db.ClassSections.FirstOrDefaultAsync(s => s.Id == sectionId);
            if (section == null)
                return BadRequest(new { message = "Class section does not exist." });

            if (scope != null && !scope.CanAccess(section.BranchId, allowShared: true))
                return NotFound(new { message = "Class section not found." });

            if (section.BranchId.HasValue)
            {
                var studentBranchId = await _db.Students.AsNoTracking()
                    .Where(st => st.Id == studentId)
                    .Select(st => st.BranchId)
                    .FirstOrDefaultAsync();
                if (studentBranchId.HasValue && studentBranchId.Value != section.BranchId.Value)
                    return BadRequest(new { message = $"Section '{section.SectionName}' belongs to a different branch than this student." });
            }

            if (section.CourseId != courseId || section.IntakeId != intakeId)
            {
                return BadRequest(new
                {
                    message = $"Section '{section.SectionName}' belongs to a different course or intake than this enrollment."
                });
            }

            if (!StatusIs(section.Status, "Active"))
            {
                return BadRequest(new
                {
                    message = $"Section '{section.SectionName}' is not active (status: {section.Status}) and cannot take students."
                });
            }

            var activeCount = await ActiveSectionCountAsync(sectionId, excludeEnrollmentId);
            if (activeCount >= section.MaxCapacity)
            {
                return Conflict(new
                {
                    message = $"Section '{section.SectionName}' is full ({activeCount}/{section.MaxCapacity} active students)."
                });
            }

            var conflict = await _conflictService.CheckStudentEnrollmentConflictAsync(studentId, sectionId);
            if (conflict.HasConflict)
            {
                if (string.Equals(conflict.ConflictType, "Invalid", StringComparison.OrdinalIgnoreCase))
                    return BadRequest(new { conflictType = conflict.ConflictType, message = conflict.Message });

                return Conflict(new { conflictType = conflict.ConflictType, message = conflict.Message });
            }

            return null;
        }

        /// <summary>
        /// Existing Active section for course + module (null ok) +
        /// intake + branch running at the requested time slot with a
        /// free seat, earliest first. Null when a new section must be
        /// created (including when every matching section is full, so
        /// a second section at the same time can coexist).
        /// </summary>
        private async Task<ClassSection?> FindSectionForSlotAsync(
            int courseId, int? moduleId, int intakeId, int? branchId, int timeSlotId,
            int? excludeEnrollmentId = null)
        {
            var candidates = await _db.ClassSections
                .Where(cs => cs.CourseId == courseId
                             && cs.ModuleId == moduleId
                             && cs.IntakeId == intakeId
                             && cs.BranchId == branchId
                             && cs.Schedules.Any(sch => sch.TimeSlotId == timeSlotId))
                .OrderBy(cs => cs.Id)
                .ToListAsync();
            foreach (var candidate in candidates)
            {
                if (!StatusIs(candidate.Status, "Active")) continue;
                if (await ActiveSectionCountAsync(candidate.Id, excludeEnrollmentId)
                    < candidate.MaxCapacity)
                    return candidate;
            }
            return null;
        }

        private async Task<(CurriculumModule? Module, IActionResult? Error)>
            ValidateModuleAsync(int? moduleId, int courseId)
        {
            if (!moduleId.HasValue) return (null, null);
            if (moduleId.Value <= 0)
                return (null, BadRequest(new { message = "Module does not exist." }));
            var module = await _db.CurriculumModules
                .FirstOrDefaultAsync(m => m.Id == moduleId.Value);
            if (module == null)
                return (null, BadRequest(new { message = "Module does not exist." }));
            if (module.CourseId != courseId)
                return (null, BadRequest(new { message = $"Module '{module.Name}' belongs to a different course than this enrollment." }));
            if (!module.IsActive)
                return (null, BadRequest(new { message = $"Module '{module.Name}' is inactive and cannot take enrollments." }));
            return (module, null);
        }

        private async Task<(TimeSlot? Slot, IActionResult? Error)>
            ValidateTimeSlotAsync(int? timeSlotId)
        {
            if (!timeSlotId.HasValue) return (null, null);
            if (timeSlotId.Value <= 0)
                return (null, BadRequest(new { message = "Time slot does not exist." }));
            var slot = await _db.TimeSlots
                .FirstOrDefaultAsync(t => t.Id == timeSlotId.Value);
            if (slot == null)
                return (null, BadRequest(new { message = "Time slot does not exist." }));
            if (!slot.IsActive)
                return (null, BadRequest(new { message = $"Time slot '{slot.Name}' is inactive and cannot take enrollments." }));
            return (slot, null);
        }

        /// <summary>
        /// Find-or-create the section for course + module (null ok) +
        /// intake + branch at the time slot, with capacity, branch
        /// scope and student timetable-conflict checks. The caller
        /// must run this inside a transaction and roll back (clearing
        /// the change tracker) when an error is returned, so a section
        /// created for a conflicting student does not survive.
        /// </summary>
        private async Task<(IActionResult? Error, int? SectionId)>
            ResolveOrCreateSectionAsync(
                int studentId, Course course, CurriculumModule? module, int intakeId,
                int? branchId, TimeSlot timeSlot, string scheduleType,
                BranchScope scope, int? excludeEnrollmentId)
        {
            var existing = await FindSectionForSlotAsync(
                course.Id, module?.Id, intakeId, branchId, timeSlot.Id,
                excludeEnrollmentId);
            if (existing != null)
            {
                var sectionError = await ValidateSectionForEnrollmentAsync(
                    studentId, course.Id, intakeId, existing.Id,
                    excludeEnrollmentId, scope);
                return (sectionError, sectionError == null ? existing.Id : null);
            }

            var section = new ClassSection
            {
                SectionName = await NewSectionNameAsync(
                    course, module, intakeId, branchId, timeSlot),
                CourseId = course.Id,
                ModuleId = module?.Id,
                IntakeId = intakeId,
                MaxCapacity = 30,
                Status = "Active",
                CreatedAt = DateTime.UtcNow,
                BranchId = branchId
            };
            _db.ClassSections.Add(section);
            await _db.SaveChangesAsync();

            // Weekend track runs Thursday-Friday; otherwise the
            // category's DefaultDays (Saturday-Wednesday default).
            var days = StatusIs(scheduleType, "Weekend")
                ? new List<string> { "Thursday", "Friday" }
                : SectionLabels.ParseDefaultDays(course.Category?.DefaultDays);
            foreach (var day in days)
            {
                _db.ClassSchedules.Add(new ClassSchedule
                {
                    ClassSectionId = section.Id,
                    DayOfWeek = day,
                    TimeSlotId = timeSlot.Id
                });
            }
            await _db.SaveChangesAsync();

            var conflict = await _conflictService
                .CheckStudentEnrollmentConflictAsync(studentId, section.Id);
            if (conflict.HasConflict)
            {
                IActionResult error = string.Equals(
                        conflict.ConflictType, "Invalid", StringComparison.OrdinalIgnoreCase)
                    ? BadRequest(new { conflictType = conflict.ConflictType, message = conflict.Message })
                    : Conflict(new { conflictType = conflict.ConflictType, message = conflict.Message });
                return (error, null);
            }

            return (null, section.Id);
        }

        /// <summary>
        /// "A+ Month 1 · 8:00 AM" (component or course + slot start),
        /// suffixed " (2)", " (3)", ... when that name is already taken
        /// in the same course/intake/module/branch, capped at 80 chars.
        /// </summary>
        private async Task<string> NewSectionNameAsync(
            Course course, CurriculumModule? module, int intakeId, int? branchId, TimeSlot slot)
        {
            var baseName = $"{module?.Name ?? course.Name} · {SectionLabels.FormatTime(slot.StartTime)}";
            int? moduleId = module?.Id;
            var taken = await _db.ClassSections
                .Where(cs => cs.CourseId == course.Id
                             && cs.ModuleId == moduleId
                             && cs.IntakeId == intakeId
                             && cs.BranchId == branchId)
                .Select(cs => cs.SectionName)
                .ToListAsync();
            string Candidate(string suffix)
            {
                var name = baseName + suffix;
                return name.Length <= 80 ? name : name.Substring(0, 80).TrimEnd();
            }
            if (!taken.Any(n => string.Equals(n, Candidate(""), StringComparison.OrdinalIgnoreCase)))
                return Candidate("");
            for (int i = 2; ; i++)
            {
                var name = Candidate($" ({i})");
                if (!taken.Any(n => string.Equals(n, name, StringComparison.OrdinalIgnoreCase)))
                    return name;
            }
        }

        private IQueryable<Enrollment> EnrollmentQuery()
        {
            return _db.Enrollments
                .Include(e => e.Branch)
                .Include(e => e.Student)
                .Include(e => e.Student)
                    .ThenInclude(st => st!.Branch)
                .Include(e => e.Course)
                    .ThenInclude(c => c!.Category)
                .Include(e => e.Intake)
                .Include(e => e.PrimarySection)
                    .ThenInclude(sec => sec!.Room)
                .Include(e => e.PrimarySection)
                    .ThenInclude(sec => sec!.Instructor)
                .Include(e => e.PrimarySection)
                    .ThenInclude(sec => sec!.Module)
                .Include(e => e.PrimarySection)
                    .ThenInclude(sec => sec!.Schedules)
                        .ThenInclude(sch => sch.TimeSlot)
                .Include(e => e.Payments);
        }

        private static object BuildEnrollmentDto(Enrollment e, MonthlyLedgerDto? ledger = null)
        {
            // Voided payments never count. Money shown is stage truth:
            // paid so far, due now (unpaid already-due stages), current
            // stage and stage counts. No grand total leaves the API.
            var totalPaid = Money(e.Payments.Where(p => !p.IsVoided).Sum(p => p.Amount));
            string paymentStatus = ledger?.PaymentStatus
                ?? (totalPaid > 0 ? "Partial" : "Unpaid");

            return new
            {
                e.Id,
                e.StudentId,
                StudentCode = e.Student?.StudentId ?? "",
                StudentName = e.Student?.FullName ?? "",
                StudentPhone = e.Student?.Phone ?? "",
                BranchId = EffectiveBranchId(e),
                BranchName = e.Branch?.Name ?? e.Student?.Branch?.Name,
                e.CourseId,
                CourseName = e.Course?.Name ?? "",
                CategoryName = e.Course?.Category?.Name ?? "",
                e.IntakeId,
                IntakeName = e.Intake?.Name ?? "",
                PrimarySectionId = e.PrimarySectionId,
                SectionName = e.PrimarySection?.SectionName ?? "Unassigned",
                PrimarySectionLabel = SectionLabels.PrimarySectionLabel(e.PrimarySection),
                ClassTimeLabel = SectionLabels.ClassTimeLabel(e.PrimarySection),
                SectionLabel = SectionLabels.ClearLabel(e.PrimarySection,
                    e.Branch?.Name ?? e.Student?.Branch?.Name, e.Intake?.Name),
                ModuleId = e.PrimarySection?.ModuleId,
                ModuleName = SectionLabels.ModuleName(e.PrimarySection),
                RoomName = e.PrimarySection?.Room?.Name ?? "",
                InstructorName = e.PrimarySection?.Instructor?.Name ?? "",
                e.ScheduleType,
                e.StartDate,
                e.ExpectedEndDate,
                e.Discount,
                TotalPaid = totalPaid,
                PaidSoFar = totalPaid,
                DueNowAmount = ledger?.DueNowAmount ?? 0m,
                MissingMonthsDue = ledger?.MissingMonthsDue ?? 0m,
                UpToDate = ledger?.UpToDate ?? true,
                AllStagesPaid = ledger?.AllStagesPaid ?? false,
                UnpaidStagesCount = ledger?.UnpaidStagesCount ?? 0,
                CurrentStageLabel = ledger?.CurrentStageLabel ?? "",
                CurrentStageDue = ledger?.CurrentStageDue ?? 0m,
                CurrentStageSequence = ledger?.CurrentStageSequence,
                PaidStages = ledger?.PaidStages ?? 0,
                TotalStages = ledger?.TotalStages ?? 0,
                MissingMonths = ledger?.MissingMonths,
                PaymentStatus = paymentStatus,
                e.Status,
                e.CompletedAt,
                e.CreatedAt
            };
        }

        private async Task<object?> LoadEnrollmentDtoAsync(int id, BranchScope? scope = null)
        {
            var enrollment = await EnrollmentQuery().FirstOrDefaultAsync(e => e.Id == id);
            if (enrollment == null) return null;
            if (scope != null && !scope.CanAccess(EffectiveBranchId(enrollment))) return null;
            var ledger = await _monthlyLedger.BuildAsync(id);
            return BuildEnrollmentDto(enrollment, ledger);
        }

        // ------------------------------------------------------------------
        // Reads (any authenticated user)
        // ------------------------------------------------------------------

        [HttpGet]
        public async Task<IActionResult> GetEnrollments(
            [FromQuery] int? studentId,
            [FromQuery] int? courseId,
            [FromQuery] int? intakeId,
            [FromQuery] string? status,
            [FromQuery] string? search)
        {
            var scope = await _branchScope.GetAsync(User);
            var query = EnrollmentQuery();

            if (!scope.IsManager)
            {
                var ownBranchId = scope.BranchId;
                var includeLegacy = scope.IncludesLegacyNullBranch;
                query = query.Where(e =>
                    (e.BranchId ?? (e.Student != null ? e.Student.BranchId : null)) == ownBranchId
                    || (includeLegacy && e.BranchId == null
                        && (e.Student == null || e.Student.BranchId == null)));
            }

            if (studentId.HasValue) query = query.Where(e => e.StudentId == studentId.Value);
            if (courseId.HasValue) query = query.Where(e => e.CourseId == courseId.Value);
            if (intakeId.HasValue) query = query.Where(e => e.IntakeId == intakeId.Value);

            if (!string.IsNullOrWhiteSpace(status))
            {
                var statusLower = status.Trim().ToLower();
                query = query.Where(e => e.Status.Trim().ToLower() == statusLower);
            }

            if (!string.IsNullOrWhiteSpace(search))
            {
                var term = search.Trim().ToLower();
                query = query.Where(e =>
                    (e.Student != null && (e.Student.FullName.ToLower().Contains(term)
                                           || e.Student.StudentId.ToLower().Contains(term)
                                           || e.Student.Phone.ToLower().Contains(term)))
                    || (e.Course != null && e.Course.Name.ToLower().Contains(term)));
            }

            var list = await query
                .OrderByDescending(e => e.CreatedAt)
                .ThenByDescending(e => e.Id)
                .ToListAsync();

            var ledgers = (await _monthlyLedger.BuildManyAsync(list.Select(e => e.Id).ToList()))
                .ToDictionary(l => l.EnrollmentId);
            return Ok(list.Select(e => BuildEnrollmentDto(e,
                ledgers.TryGetValue(e.Id, out var ledger) ? ledger : null)).ToList());
        }

        [HttpGet("{id:int}")]
        public async Task<IActionResult> GetEnrollmentById(int id)
        {
            var scope = await _branchScope.GetAsync(User);
            var dto = await LoadEnrollmentDtoAsync(id, scope);
            if (dto == null) return NotFound(new { message = $"Enrollment #{id} not found." });
            return Ok(dto);
        }

        // ------------------------------------------------------------------
        // Create
        // ------------------------------------------------------------------

        [Authorize(Roles = "Manager,Cashier")]
        [HttpPost]
        public async Task<IActionResult> CreateEnrollment([FromBody] CreateEnrollmentRequest? request)
        {
            if (request == null)
                return BadRequest(new { message = "Enrollment details are required." });

            if (request.StudentId <= 0 || request.CourseId <= 0 || request.IntakeId <= 0)
                return BadRequest(new { message = "Student, course, and intake are required." });

            var scope = await _branchScope.GetAsync(User);
            var student = await _db.Students.FirstOrDefaultAsync(s => s.Id == request.StudentId);
            if (student == null)
                return BadRequest(new { message = "Student does not exist." });
            if (!scope.CanAccess(student.BranchId))
                return NotFound(new { message = "Student not found." });

            if (!StatusIs(student.Status, "Active"))
            {
                return BadRequest(new
                {
                    message = $"Student '{student.FullName}' is not active (status: {student.Status}) and cannot be enrolled."
                });
            }

            var course = await _db.Courses
                .Include(c => c.Category)
                .FirstOrDefaultAsync(c => c.Id == request.CourseId);
            if (course == null)
                return BadRequest(new { message = "Course does not exist." });
            if (!scope.CanAccess(course.BranchId, allowShared: true))
                return NotFound(new { message = "Course not found." });

            if (!course.IsActive)
                return BadRequest(new { message = $"Course '{course.Name}' is inactive and cannot take enrollments." });

            var intake = await _db.Intakes.FirstOrDefaultAsync(i => i.Id == request.IntakeId);
            if (intake == null)
                return BadRequest(new { message = "Intake does not exist." });
            if (!scope.CanAccess(intake.BranchId, allowShared: true))
                return NotFound(new { message = "Intake not found." });
            if (course.BranchId.HasValue && student.BranchId.HasValue &&
                course.BranchId.Value != student.BranchId.Value)
                return BadRequest(new { message = $"Course '{course.Name}' belongs to a different branch than this student." });
            if (intake.BranchId.HasValue && student.BranchId.HasValue &&
                intake.BranchId.Value != student.BranchId.Value)
                return BadRequest(new { message = $"Intake '{intake.Name}' belongs to a different branch than this student." });

            if (!intake.RegistrationOpen)
            {
                return BadRequest(new
                {
                    message = $"Registration is closed for intake '{intake.Name}'. Open registration or choose another intake."
                });
            }

            var duplicate = await _db.Enrollments.AnyAsync(e =>
                e.StudentId == request.StudentId
                && e.CourseId == request.CourseId
                && e.IntakeId == request.IntakeId
                && (e.Status == "Active" || e.Status == "Suspended"));

            if (duplicate)
            {
                return Conflict(new
                {
                    message = $"{student.FullName} already has an active or suspended enrollment in '{course.Name}' for intake '{intake.Name}'."
                });
            }

            // Optional component (module) and class time. With no
            // explicit section but a time slot, the section for
            // course + module + intake + branch at that time is
            // find-or-created below, so the same component can run at
            // several times in the same batch.
            var (module, moduleError) = await ValidateModuleAsync(request.ModuleId, request.CourseId);
            if (moduleError != null) return moduleError;
            var (timeSlot, timeSlotError) = await ValidateTimeSlotAsync(request.TimeSlotId);
            if (timeSlotError != null) return timeSlotError;

            int? enrollmentBranchId = student.BranchId ?? scope.BranchId
                                      ?? await _branchScope.FirstBranchIdAsync();
            // A branch-locked user can never create (or join) a section
            // in another branch.
            if (!scope.IsManager && enrollmentBranchId.HasValue
                && scope.BranchId.HasValue
                && enrollmentBranchId.Value != scope.BranchId.Value)
                return NotFound(new { message = "Student not found." });

            int? primarySectionId = request.PrimarySectionId;
            bool resolveSection = false;
            if (primarySectionId.HasValue)
            {
                if (primarySectionId.Value <= 0)
                    return BadRequest(new { message = "Class section does not exist." });

                var sectionError = await ValidateSectionForEnrollmentAsync(
                    request.StudentId, request.CourseId, request.IntakeId,
                    primarySectionId.Value, excludeEnrollmentId: null, scope);
                if (sectionError != null) return sectionError;

                if (module != null)
                {
                    var sectionModuleId = await _db.ClassSections
                        .Where(cs => cs.Id == primarySectionId.Value)
                        .Select(cs => cs.ModuleId)
                        .FirstOrDefaultAsync();
                    if (sectionModuleId.HasValue && sectionModuleId.Value != module.Id)
                        return BadRequest(new { message = $"The selected section is for a different component than '{module.Name}'." });
                }
            }
            else if (timeSlot != null)
            {
                // Resolved inside the transaction below, once the
                // schedule type (Normal/Weekend days) is known.
                resolveSection = true;
            }

            var scheduleType = ResolveScheduleType(request.ScheduleType, course, out var scheduleError);
            if (scheduleType == null)
                return BadRequest(new { message = scheduleError ?? "Schedule type must be Normal or Weekend." });

            // Fees are derived server-side from the stage schedule.
            // Any tuition/certificate values a client sends are ignored:
            // Register used to send the first stage ($15 Diploma) as
            // tuition, storing a one-stage total that disagreed with
            // bulk import. Discount is the only client money input.
            var (tuition, certificateFee) = await StageFeeSchedule.ResolveAsync(
                _db, course, request.IntakeId);
            var fees = ValidateFees(tuition, request.Discount, certificateFee);
            if (fees.Error != null) return fees.Error;

            var startDate = request.StartDate == default
                ? DateTime.UtcNow.Date
                : AsUtc(request.StartDate);

            DateTime expectedEndDate;
            if (request.ExpectedEndDate == default || AsUtc(request.ExpectedEndDate) == startDate)
            {
                expectedEndDate = startDate.AddMonths(Math.Max(1, course.DurationMonths));
            }
            else
            {
                expectedEndDate = AsUtc(request.ExpectedEndDate);
                if (expectedEndDate <= startDate)
                    return BadRequest(new { message = "Expected end date must be after the start date." });
            }

            var enrollment = new Enrollment
            {
                StudentId = request.StudentId,
                CourseId = request.CourseId,
                IntakeId = request.IntakeId,
                PrimarySectionId = primarySectionId,
                ScheduleType = scheduleType,
                StartDate = startDate,
                ExpectedEndDate = expectedEndDate,
                UsesNineMonthDiplomaPlan = StageFeeSchedule.IsDiploma(course),
                TuitionFee = fees.Tuition,
                Discount = fees.Discount,
                CertificateFee = fees.CertificateFee,
                TotalExpectedAmount = fees.InternalStageTotal,
                Status = "Active",
                CompletedAt = null,
                CreatedAt = DateTime.UtcNow,
                BranchId = enrollmentBranchId
            };

            // Section (when created), enrollment and its section link
            // are created atomically: a timetable conflict for this
            // student rolls the new section back too.
            await using var transaction = await _db.Database.BeginTransactionAsync();

            if (resolveSection)
            {
                var (resolveError, resolvedSectionId) = await ResolveOrCreateSectionAsync(
                    request.StudentId, course, module, request.IntakeId,
                    enrollmentBranchId, timeSlot!, scheduleType, scope,
                    excludeEnrollmentId: null);
                if (resolveError != null)
                {
                    await transaction.RollbackAsync();
                    _db.ChangeTracker.Clear();
                    return resolveError;
                }
                primarySectionId = resolvedSectionId;
                enrollment.PrimarySectionId = resolvedSectionId;
            }

            _db.Enrollments.Add(enrollment);
            await _db.SaveChangesAsync();

            if (primarySectionId.HasValue)
            {
                _db.EnrollmentSections.Add(new EnrollmentSection
                {
                    EnrollmentId = enrollment.Id,
                    ClassSectionId = primarySectionId.Value,
                    EnrolledAt = DateTime.UtcNow
                });
                await _db.SaveChangesAsync();
            }

            await transaction.CommitAsync();

            var dto = await LoadEnrollmentDtoAsync(enrollment.Id);
            return Ok(new
            {
                message = "Student enrolled successfully.",
                enrollmentId = enrollment.Id,
                enrollment = dto
            });
        }

        // ------------------------------------------------------------------
        // Update
        // ------------------------------------------------------------------

        [Authorize(Roles = "Manager,Cashier")]
        [HttpPut("{id:int}")]
        public async Task<IActionResult> UpdateEnrollment(int id, [FromBody] CreateEnrollmentRequest? request)
        {
            var scope = await _branchScope.GetAsync(User);
            var enrollment = await _db.Enrollments
                .Include(e => e.Course)
                .Include(e => e.Student)
                .FirstOrDefaultAsync(e => e.Id == id);
            if (enrollment == null || !scope.CanAccess(EffectiveBranchId(enrollment)))
                return NotFound(new { message = $"Enrollment #{id} not found." });

            if (request == null)
                return BadRequest(new { message = "Enrollment details are required." });

            var course = enrollment.Course
                         ?? await _db.Courses.FirstOrDefaultAsync(c => c.Id == enrollment.CourseId);
            if (course == null)
                return BadRequest(new { message = "Course does not exist." });

            // Schedule type (empty keeps the current value).
            var scheduleType = enrollment.ScheduleType;
            if (!string.IsNullOrWhiteSpace(request.ScheduleType))
            {
                var resolved = ResolveScheduleType(request.ScheduleType, course, out var scheduleError);
                if (resolved == null)
                    return BadRequest(new { message = scheduleError ?? "Schedule type must be Normal or Weekend." });
                scheduleType = resolved;
            }

            // Fees re-derive from the stage schedule (client tuition /
            // certificate values are ignored, so editing study details
            // also repairs a one-stage stored schedule). The internal
            // total can never drop below what has already been paid.
            var (stageTuition, stageCertificate) = await StageFeeSchedule.ResolveAsync(
                _db, course, enrollment.IntakeId, enrollment.UsesNineMonthDiplomaPlan);
            var fees = ValidateFees(stageTuition, request.Discount, stageCertificate);
            if (fees.Error != null) return fees.Error;

            var totalPaid = Money(await _db.Payments
                .Where(p => p.EnrollmentId == id && !p.IsVoided)
                .SumAsync(p => (decimal?)p.Amount) ?? 0m);

            if (fees.InternalStageTotal < totalPaid)
            {
                return BadRequest(new
                {
                    message = "Stage fees cannot be less than the amount already paid. Void a payment first if the fees were wrong."
                });
            }

            // Dates (omitted values keep the current ones; an end date equal
            // to the start date means "course duration from start").
            var startDate = request.StartDate == default
                ? enrollment.StartDate
                : AsUtc(request.StartDate);

            DateTime expectedEndDate;
            if (request.ExpectedEndDate == default)
            {
                expectedEndDate = enrollment.ExpectedEndDate;
            }
            else if (AsUtc(request.ExpectedEndDate) == startDate)
            {
                expectedEndDate = startDate.AddMonths(Math.Max(1, course.DurationMonths));
            }
            else
            {
                expectedEndDate = AsUtc(request.ExpectedEndDate);
            }

            if (expectedEndDate <= startDate)
                return BadRequest(new { message = "Expected end date must be after the start date." });

            // Status transition (empty keeps the current status).
            var status = CanonicalEnrollmentStatus(enrollment.Status) ?? enrollment.Status;
            if (!string.IsNullOrWhiteSpace(request.Status))
            {
                var canonical = CanonicalEnrollmentStatus(request.Status);
                if (canonical == null)
                {
                    return BadRequest(new
                    {
                        message = "Enrollment status must be Active, Suspended, Completed, or Dropped."
                    });
                }
                status = canonical;
            }

            // Reactivating an enrollment that holds a section seat must
            // re-check capacity and timetable conflicts.
            if (StatusIs(status, "Active")
                && !StatusIs(enrollment.Status, "Active")
                && enrollment.PrimarySectionId.HasValue)
            {
                var sectionError = await ValidateSectionForEnrollmentAsync(
                    enrollment.StudentId, enrollment.CourseId, enrollment.IntakeId,
                    enrollment.PrimarySectionId.Value, excludeEnrollmentId: id, scope);
                if (sectionError != null) return sectionError;
            }

            enrollment.ScheduleType = scheduleType;
            enrollment.StartDate = startDate;
            enrollment.ExpectedEndDate = expectedEndDate;
            enrollment.TuitionFee = fees.Tuition;
            enrollment.Discount = fees.Discount;
            enrollment.CertificateFee = fees.CertificateFee;
            enrollment.TotalExpectedAmount = fees.InternalStageTotal;

            if (StatusIs(status, "Completed"))
            {
                if (!StatusIs(enrollment.Status, "Completed") || enrollment.CompletedAt == null)
                    enrollment.CompletedAt = DateTime.UtcNow;
            }
            else
            {
                enrollment.CompletedAt = null;
            }
            enrollment.Status = status;

            await _db.SaveChangesAsync();

            var dto = await LoadEnrollmentDtoAsync(id);
            return Ok(new
            {
                message = "Enrollment updated successfully.",
                enrollmentId = id,
                enrollment = dto
            });
        }

        // ------------------------------------------------------------------
        // Assign / unassign section
        // ------------------------------------------------------------------

        [Authorize(Roles = "Manager,Cashier")]
        [HttpPost("{id:int}/assign-section")]
        public async Task<IActionResult> AssignSection(int id, [FromBody] AssignSectionRequest? request)
        {
            var scope = await _branchScope.GetAsync(User);
            var enrollment = await _db.Enrollments
                .Include(e => e.Student)
                .FirstOrDefaultAsync(e => e.Id == id);
            if (enrollment == null || !scope.CanAccess(EffectiveBranchId(enrollment)))
                return NotFound(new { message = $"Enrollment #{id} not found." });

            var targetSectionId = request?.ClassSectionId;

            if (targetSectionId.HasValue)
            {
                if (targetSectionId.Value <= 0)
                    return BadRequest(new { message = "Class section does not exist." });

                if (StatusIs(enrollment.Status, "Completed") || StatusIs(enrollment.Status, "Dropped"))
                {
                    return Conflict(new
                    {
                        message = $"A {enrollment.Status.ToLower()} enrollment cannot be assigned to a section."
                    });
                }

                var sectionExists = await _db.ClassSections.AnyAsync(s => s.Id == targetSectionId.Value);
                if (!sectionExists)
                    return NotFound(new { message = "Class section not found." });

                var sectionError = await ValidateSectionForEnrollmentAsync(
                    enrollment.StudentId, enrollment.CourseId, enrollment.IntakeId,
                    targetSectionId.Value, excludeEnrollmentId: id, scope);
                if (sectionError != null) return sectionError;
            }

            // EnrollmentSection is the primary membership: replace all of
            // this enrollment's links with the new one (or none) atomically.
            await using var transaction = await _db.Database.BeginTransactionAsync();

            var oldLinks = await _db.EnrollmentSections
                .Where(es => es.EnrollmentId == id)
                .ToListAsync();
            _db.EnrollmentSections.RemoveRange(oldLinks);

            enrollment.PrimarySectionId = targetSectionId;

            if (targetSectionId.HasValue)
            {
                _db.EnrollmentSections.Add(new EnrollmentSection
                {
                    EnrollmentId = id,
                    ClassSectionId = targetSectionId.Value,
                    EnrolledAt = DateTime.UtcNow
                });
            }

            await _db.SaveChangesAsync();
            await transaction.CommitAsync();

            var dto = await LoadEnrollmentDtoAsync(id);
            return Ok(new
            {
                message = targetSectionId.HasValue
                    ? "Section assigned successfully without conflicts."
                    : "Section unassigned successfully.",
                enrollmentId = id,
                primarySectionId = targetSectionId,
                enrollment = dto
            });
        }


        // ------------------------------------------------------------------
        // Assign class time to existing enrollment(s)
        // ------------------------------------------------------------------

        /// <summary>
        /// POST /api/enrollments/{id}/assign-time { timeSlotId, moduleId? }
        /// Find-or-creates the section for the enrollment's course +
        /// component + batch + branch at that time and moves the
        /// enrollment into it. Payments, balances and history are
        /// untouched; only PrimarySectionId and the section link change.
        /// </summary>
        [Authorize(Roles = "Manager,Cashier")]
        [HttpPost("{id:int}/assign-time")]
        public async Task<IActionResult> AssignTime(int id, [FromBody] AssignTimeRequest? request)
        {
            if (request == null || request.TimeSlotId <= 0)
                return BadRequest(new { message = "A time slot is required." });

            var scope = await _branchScope.GetAsync(User);
            var enrollment = await LoadForAssignTimeAsync(id);
            if (enrollment == null || !scope.CanAccess(EffectiveBranchId(enrollment)))
                return NotFound(new { message = $"Enrollment #{id} not found." });

            var (timeSlot, timeSlotError) = await ValidateTimeSlotAsync(request.TimeSlotId);
            if (timeSlotError != null) return timeSlotError;

            await using var transaction = await _db.Database.BeginTransactionAsync();
            var (error, sectionId) = await AssignTimeCoreAsync(
                enrollment, timeSlot!, request.ModuleId, scope);
            if (error != null)
            {
                await transaction.RollbackAsync();
                _db.ChangeTracker.Clear();
                return error;
            }
            await transaction.CommitAsync();

            var dto = await LoadEnrollmentDtoAsync(id);
            return Ok(new
            {
                message = "Class time assigned successfully.",
                enrollmentId = id,
                primarySectionId = sectionId,
                enrollment = dto
            });
        }

        /// <summary>
        /// POST /api/enrollments/bulk-assign-time
        /// { enrollmentIds, timeSlotId, moduleId? } — atomic: either
        /// every enrollment gets the time or none does. Enrollments in
        /// the same course/component/batch/branch share the found or
        /// created section (capacity permitting).
        /// </summary>
        [Authorize(Roles = "Manager,Cashier")]
        [HttpPost("bulk-assign-time")]
        public async Task<IActionResult> BulkAssignTime([FromBody] BulkAssignTimeRequest? request)
        {
            if (request == null || request.EnrollmentIds == null
                || request.EnrollmentIds.Count == 0)
                return BadRequest(new { message = "Select at least one enrollment." });
            if (request.TimeSlotId <= 0)
                return BadRequest(new { message = "A time slot is required." });

            var scope = await _branchScope.GetAsync(User);
            var (timeSlot, timeSlotError) = await ValidateTimeSlotAsync(request.TimeSlotId);
            if (timeSlotError != null) return timeSlotError;

            var enrollmentIds = request.EnrollmentIds.Distinct().ToList();
            var enrollments = new List<Enrollment>();
            foreach (var enrollmentId in enrollmentIds)
            {
                var enrollment = await LoadForAssignTimeAsync(enrollmentId);
                if (enrollment == null || !scope.CanAccess(EffectiveBranchId(enrollment)))
                    return NotFound(new { message = $"Enrollment #{enrollmentId} not found." });
                enrollments.Add(enrollment);
            }

            await using var transaction = await _db.Database.BeginTransactionAsync();
            foreach (var enrollment in enrollments)
            {
                var (error, _) = await AssignTimeCoreAsync(
                    enrollment, timeSlot!, request.ModuleId, scope);
                if (error != null)
                {
                    await transaction.RollbackAsync();
                    _db.ChangeTracker.Clear();
                    return error;
                }
            }
            await transaction.CommitAsync();

            var dtos = new List<object?>();
            foreach (var enrollmentId in enrollmentIds)
                dtos.Add(await LoadEnrollmentDtoAsync(enrollmentId));
            return Ok(new
            {
                message = $"Class time assigned to {enrollmentIds.Count} enrollment(s).",
                assignedCount = enrollmentIds.Count,
                enrollments = dtos
            });
        }

        private async Task<Enrollment?> LoadForAssignTimeAsync(int id)
        {
            return await _db.Enrollments
                .Include(e => e.Student)
                .Include(e => e.Course)
                    .ThenInclude(c => c!.Category)
                .Include(e => e.PrimarySection)
                .FirstOrDefaultAsync(e => e.Id == id);
        }

        /// <summary>
        /// Shared assign-time core. Caller owns the transaction and
        /// rolls back + clears the tracker on error. Module defaults
        /// to the current section's component when not supplied.
        /// </summary>
        private async Task<(IActionResult? Error, int? SectionId)> AssignTimeCoreAsync(
            Enrollment enrollment, TimeSlot timeSlot, int? moduleId, BranchScope scope)
        {
            if (StatusIs(enrollment.Status, "Completed")
                || StatusIs(enrollment.Status, "Dropped"))
            {
                return (Conflict(new
                {
                    message = $"A {enrollment.Status.ToLower()} enrollment cannot be assigned a class time."
                }), null);
            }

            var course = enrollment.Course
                         ?? await _db.Courses.Include(c => c.Category)
                             .FirstOrDefaultAsync(c => c.Id == enrollment.CourseId);
            if (course == null)
                return (BadRequest(new { message = "Course does not exist." }), null);

            var effectiveModuleId = moduleId ?? enrollment.PrimarySection?.ModuleId;
            var (module, moduleError) = await ValidateModuleAsync(effectiveModuleId, course.Id);
            if (moduleError != null) return (moduleError, null);

            int? branchId = EffectiveBranchId(enrollment) ?? scope.BranchId
                            ?? await _branchScope.FirstBranchIdAsync();
            if (!scope.IsManager && branchId.HasValue && scope.BranchId.HasValue
                && branchId.Value != scope.BranchId.Value)
                return (NotFound(new { message = $"Enrollment #{enrollment.Id} not found." }), null);

            var (resolveError, sectionId) = await ResolveOrCreateSectionAsync(
                enrollment.StudentId, course, module, enrollment.IntakeId,
                branchId, timeSlot, enrollment.ScheduleType, scope,
                excludeEnrollmentId: enrollment.Id);
            if (resolveError != null || !sectionId.HasValue)
                return (resolveError, null);

            // Replace section membership only; payments/history stay.
            var oldLinks = await _db.EnrollmentSections
                .Where(es => es.EnrollmentId == enrollment.Id)
                .ToListAsync();
            _db.EnrollmentSections.RemoveRange(oldLinks);
            enrollment.PrimarySectionId = sectionId.Value;
            _db.EnrollmentSections.Add(new EnrollmentSection
            {
                EnrollmentId = enrollment.Id,
                ClassSectionId = sectionId.Value,
                EnrolledAt = DateTime.UtcNow
            });
            await _db.SaveChangesAsync();
            return (null, sectionId.Value);
        }

        // ------------------------------------------------------------------
        // Bulk move between batches (intakes)
        // ------------------------------------------------------------------

        [Authorize(Roles = "Manager,Cashier")]
        [HttpPost("bulk-move-batch")]
        public async Task<IActionResult> BulkMoveBatch([FromBody] BulkMoveBatchRequest request)
        {
            if (request == null || request.EnrollmentIds == null || request.EnrollmentIds.Count == 0)
                return BadRequest(new { message = "Select at least one enrollment to move." });
            if (request.TargetIntakeId <= 0)
                return BadRequest(new { message = "A target batch (intake) is required." });

            var scope = await _branchScope.GetAsync(User);
            var enrollmentIds = request.EnrollmentIds.Distinct().ToList();

            var targetIntake = await _db.Intakes.FirstOrDefaultAsync(i => i.Id == request.TargetIntakeId);
            if (targetIntake == null)
                return BadRequest(new { message = "Target intake does not exist." });
            if (!scope.CanAccess(targetIntake.BranchId, allowShared: true))
                return NotFound(new { message = "Target intake not found." });

            var enrollments = await _db.Enrollments
                .Include(e => e.Student)
                .Include(e => e.PrimarySection)
                .Include(e => e.EnrollmentSections)
                    .ThenInclude(es => es.ClassSection)
                .Where(e => enrollmentIds.Contains(e.Id))
                .ToListAsync();
            if (enrollments.Count != enrollmentIds.Count)
                return NotFound(new { message = "One or more enrollments were not found." });
            if (enrollments.Any(e => !scope.CanAccess(EffectiveBranchId(e))))
                return NotFound(new { message = "One or more enrollments were not found." });

            // A student must not end up with two active/suspended
            // enrollments in the same course and target batch.
            var movingIds = enrollments.Select(e => e.Id).ToHashSet();
            foreach (var enrollment in enrollments)
            {
                var duplicate = await _db.Enrollments.AnyAsync(e =>
                    e.Id != enrollment.Id
                    && !movingIds.Contains(e.Id)
                    && e.StudentId == enrollment.StudentId
                    && e.CourseId == enrollment.CourseId
                    && e.IntakeId == request.TargetIntakeId
                    && (e.Status == "Active" || e.Status == "Suspended"));
                if (duplicate)
                {
                    return Conflict(new
                    {
                        message = $"{enrollment.Student?.FullName ?? "A student"} already has an enrollment in this course for batch '{targetIntake.Name}'."
                    });
                }
            }

            ClassSection? targetSection = null;
            if (request.TargetSectionId.HasValue)
            {
                if (request.TargetSectionId.Value <= 0)
                    return BadRequest(new { message = "Target class section does not exist." });
                targetSection = await _db.ClassSections
                    .FirstOrDefaultAsync(cs => cs.Id == request.TargetSectionId.Value);
                if (targetSection == null)
                    return BadRequest(new { message = "Target class section does not exist." });
                if (!scope.CanAccess(targetSection.BranchId, allowShared: true))
                    return NotFound(new { message = "Target class section not found." });
                if (targetSection.IntakeId != request.TargetIntakeId)
                    return BadRequest(new { message = $"Section '{targetSection.SectionName}' does not belong to batch '{targetIntake.Name}'." });
                if (enrollments.Any(e => e.CourseId != targetSection.CourseId))
                    return BadRequest(new { message = $"Section '{targetSection.SectionName}' belongs to a different course than one or more selected enrollments." });
                if (targetSection.BranchId.HasValue &&
                    enrollments.Any(e => EffectiveBranchId(e).HasValue &&
                                         EffectiveBranchId(e)!.Value != targetSection.BranchId.Value))
                    return BadRequest(new { message = $"Section '{targetSection.SectionName}' belongs to a different branch than one or more selected students." });
                if (!StatusIs(targetSection.Status, "Active"))
                    return BadRequest(new { message = $"Section '{targetSection.SectionName}' is not active (status: {targetSection.Status}) and cannot take students." });

                var currentCount = await ActiveSectionCountAsync(targetSection.Id);
                var alreadyThere = enrollments.Count(e =>
                    StatusIs(e.Status, "Active") &&
                    (e.PrimarySectionId == targetSection.Id ||
                     e.EnrollmentSections.Any(es => es.ClassSectionId == targetSection.Id)));
                var incomingActive = enrollments.Count(e => StatusIs(e.Status, "Active")) - alreadyThere;
                if (currentCount + incomingActive > targetSection.MaxCapacity)
                {
                    return Conflict(new
                    {
                        message = $"Section '{targetSection.SectionName}' does not have room for {incomingActive} more active student(s) ({currentCount}/{targetSection.MaxCapacity} already enrolled)."
                    });
                }
            }

            await using var transaction = await _db.Database.BeginTransactionAsync();
            foreach (var enrollment in enrollments)
            {
                enrollment.IntakeId = request.TargetIntakeId;

                // Clear seats from the old batch; payment history,
                // balances and unpaid months are preserved untouched.
                var staleLinks = enrollment.EnrollmentSections
                    .Where(es => es.ClassSection == null ||
                                 es.ClassSection.IntakeId != request.TargetIntakeId ||
                                 (targetSection != null && es.ClassSectionId != targetSection.Id))
                    .ToList();
                foreach (var link in staleLinks)
                {
                    enrollment.EnrollmentSections.Remove(link);
                    _db.EnrollmentSections.Remove(link);
                }
                if (enrollment.PrimarySection != null &&
                    enrollment.PrimarySection.IntakeId != request.TargetIntakeId)
                {
                    enrollment.PrimarySectionId = null;
                }

                if (targetSection != null)
                {
                    enrollment.PrimarySectionId = targetSection.Id;
                    if (!enrollment.EnrollmentSections.Any(es => es.ClassSectionId == targetSection.Id))
                    {
                        var link = new EnrollmentSection
                        {
                            EnrollmentId = enrollment.Id,
                            ClassSectionId = targetSection.Id,
                            EnrolledAt = DateTime.UtcNow
                        };
                        enrollment.EnrollmentSections.Add(link);
                        _db.EnrollmentSections.Add(link);
                    }
                }
            }
            await _db.SaveChangesAsync();
            await transaction.CommitAsync();

            var moved = await _monthlyLedger.BuildManyAsync(enrollmentIds);
            return Ok(new
            {
                moved,
                message = $"{moved.Count} enrollment(s) moved to batch '{targetIntake.Name}'. Payment history and balances were preserved."
            });
        }

        // ------------------------------------------------------------------
        // Delete (Manager only)
        // ------------------------------------------------------------------

        [Authorize(Roles = "Manager")]
        [HttpDelete("{id:int}")]
        public async Task<IActionResult> DeleteEnrollment(int id)
        {
            var enrollment = await _db.Enrollments.FirstOrDefaultAsync(e => e.Id == id);
            if (enrollment == null) return NotFound(new { message = $"Enrollment #{id} not found." });

            var paymentCount = await _db.Payments.CountAsync(p => p.EnrollmentId == id);
            var resultCount = await _db.ExamResults.CountAsync(r => r.EnrollmentId == id);
            var certificateCount = await _db.Certificates.CountAsync(c => c.EnrollmentId == id);

            if (paymentCount > 0 || resultCount > 0 || certificateCount > 0)
            {
                return Conflict(new
                {
                    message = $"Enrollment cannot be deleted because it has {paymentCount} payment(s), {resultCount} exam result(s), and {certificateCount} certificate(s). Mark it Dropped instead to keep the history."
                });
            }

            var links = await _db.EnrollmentSections
                .Where(es => es.EnrollmentId == id)
                .ToListAsync();

            await using var transaction = await _db.Database.BeginTransactionAsync();
            _db.EnrollmentSections.RemoveRange(links);
            _db.Enrollments.Remove(enrollment);
            await _db.SaveChangesAsync();
            await transaction.CommitAsync();

            return Ok(new { message = "Enrollment deleted successfully." });
        }
    }
}
