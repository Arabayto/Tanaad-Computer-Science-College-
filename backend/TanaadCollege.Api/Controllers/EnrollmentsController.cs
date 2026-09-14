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
    public class EnrollmentsController : ControllerBase
    {
        private readonly TanaadDbContext _db;
        private readonly ISchedulingConflictService _conflictService;

        public EnrollmentsController(TanaadDbContext db, ISchedulingConflictService conflictService)
        {
            _db = db;
            _conflictService = conflictService;
        }

        [HttpGet]
        public async Task<IActionResult> GetEnrollments(
            [FromQuery] int? studentId,
            [FromQuery] int? courseId,
            [FromQuery] int? intakeId,
            [FromQuery] string? status)
        {
            var query = _db.Enrollments
                .Include(e => e.Student)
                .Include(e => e.Course)
                    .ThenInclude(c => c!.Category)
                .Include(e => e.Intake)
                .Include(e => e.PrimarySection)
                    .ThenInclude(sec => sec!.Room)
                .Include(e => e.PrimarySection)
                    .ThenInclude(sec => sec!.Instructor)
                .Include(e => e.Payments)
                .AsQueryable();

            if (studentId.HasValue) query = query.Where(e => e.StudentId == studentId.Value);
            if (courseId.HasValue) query = query.Where(e => e.CourseId == courseId.Value);
            if (intakeId.HasValue) query = query.Where(e => e.IntakeId == intakeId.Value);
            if (!string.IsNullOrWhiteSpace(status)) query = query.Where(e => e.Status.ToLower() == status.Trim().ToLower());

            var list = await query.OrderByDescending(e => e.CreatedAt).ToListAsync();

            var result = list.Select(e =>
            {
                decimal totalPaid = e.Payments.Sum(p => p.Amount);
                decimal remaining = Math.Max(0, e.TotalExpectedAmount - totalPaid);

                return new
                {
                    e.Id,
                    e.StudentId,
                    StudentCode = e.Student?.StudentId ?? "",
                    StudentName = e.Student?.FullName ?? "",
                    StudentPhone = e.Student?.Phone ?? "",
                    e.CourseId,
                    CourseName = e.Course?.Name ?? "",
                    CategoryName = e.Course?.Category?.Name ?? "",
                    e.IntakeId,
                    IntakeName = e.Intake?.Name ?? "",
                    PrimarySectionId = e.PrimarySectionId,
                    SectionName = e.PrimarySection?.SectionName ?? "Unassigned",
                    RoomName = e.PrimarySection?.Room?.Name ?? "",
                    InstructorName = e.PrimarySection?.Instructor?.Name ?? "",
                    e.ScheduleType,
                    e.StartDate,
                    e.ExpectedEndDate,
                    e.TuitionFee,
                    e.Discount,
                    e.CertificateFee,
                    e.TotalExpectedAmount,
                    TotalPaid = totalPaid,
                    RemainingBalance = remaining,
                    PaymentStatus = totalPaid >= e.TotalExpectedAmount ? "Paid" : (totalPaid > 0 ? "Partial" : "Unpaid"),
                    e.Status,
                    e.CreatedAt
                };
            });

            return Ok(result);
        }

        [HttpPost]
        public async Task<IActionResult> CreateEnrollment([FromBody] CreateEnrollmentRequest request)
        {
            var student = await _db.Students.FindAsync(request.StudentId);
            if (student == null) return BadRequest(new { message = "Student does not exist." });

            var course = await _db.Courses.Include(c => c.Category).FirstOrDefaultAsync(c => c.Id == request.CourseId);
            if (course == null) return BadRequest(new { message = "Course does not exist." });

            var intake = await _db.Intakes.FindAsync(request.IntakeId);
            if (intake == null) return BadRequest(new { message = "Intake does not exist." });

            // If section assigned, check Student Scheduling Conflict!
            if (request.PrimarySectionId.HasValue)
            {
                var conflict = await _conflictService.CheckStudentEnrollmentConflictAsync(request.StudentId, request.PrimarySectionId.Value);
                if (conflict.HasConflict)
                {
                    return Conflict(new
                    {
                        conflictType = "Student",
                        message = conflict.Message
                    });
                }
            }

            decimal tuition = request.TuitionFee ?? course.DefaultFee;
            decimal totalExpected = Math.Max(0, tuition + request.CertificateFee - request.Discount);

            var enrollment = new Enrollment
            {
                StudentId = request.StudentId,
                CourseId = request.CourseId,
                IntakeId = request.IntakeId,
                PrimarySectionId = request.PrimarySectionId,
                ScheduleType = string.IsNullOrWhiteSpace(request.ScheduleType) ? course.DefaultScheduleType : request.ScheduleType,
                StartDate = request.StartDate == default ? DateTime.UtcNow : request.StartDate,
                ExpectedEndDate = request.ExpectedEndDate == default ? DateTime.UtcNow.AddMonths(course.DurationMonths) : request.ExpectedEndDate,
                TuitionFee = tuition,
                Discount = request.Discount,
                CertificateFee = request.CertificateFee,
                TotalExpectedAmount = totalExpected,
                Status = "Active",
                CreatedAt = DateTime.UtcNow
            };

            _db.Enrollments.Add(enrollment);
            await _db.SaveChangesAsync();

            // If primary section assigned, also record into EnrollmentSection
            if (request.PrimarySectionId.HasValue)
            {
                _db.EnrollmentSections.Add(new EnrollmentSection
                {
                    EnrollmentId = enrollment.Id,
                    ClassSectionId = request.PrimarySectionId.Value,
                    EnrolledAt = DateTime.UtcNow
                });
                await _db.SaveChangesAsync();
            }

            return Ok(new
            {
                message = "Student enrolled successfully.",
                enrollmentId = enrollment.Id,
                enrollment
            });
        }

        [HttpPost("{id}/assign-section")]
        public async Task<IActionResult> AssignSection(int id, [FromBody] int classSectionId)
        {
            var enrollment = await _db.Enrollments.FindAsync(id);
            if (enrollment == null) return NotFound(new { message = "Enrollment not found." });

            var section = await _db.ClassSections.FindAsync(classSectionId);
            if (section == null) return NotFound(new { message = "Class section not found." });

            // Conflict check
            var conflict = await _conflictService.CheckStudentEnrollmentConflictAsync(enrollment.StudentId, classSectionId);
            if (conflict.HasConflict)
            {
                return Conflict(new { conflictType = "Student", message = conflict.Message });
            }

            enrollment.PrimarySectionId = classSectionId;

            bool alreadyInSec = await _db.EnrollmentSections
                .AnyAsync(es => es.EnrollmentId == id && es.ClassSectionId == classSectionId);

            if (!alreadyInSec)
            {
                _db.EnrollmentSections.Add(new EnrollmentSection
                {
                    EnrollmentId = id,
                    ClassSectionId = classSectionId,
                    EnrolledAt = DateTime.UtcNow
                });
            }

            await _db.SaveChangesAsync();
            return Ok(new { message = "Section assigned successfully without conflicts." });
        }
    }
}

