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
    public class ExamsController : ControllerBase
    {
        private readonly TanaadDbContext _db;
        private readonly IExamGradingService _examService;

        public ExamsController(TanaadDbContext db, IExamGradingService examService)
        {
            _db = db;
            _examService = examService;
        }

        [HttpGet]
        public async Task<IActionResult> GetExams([FromQuery] int? courseId, [FromQuery] int? intakeId)
        {
            var query = _db.Exams
                .Include(e => e.Course)
                .Include(e => e.Module)
                .Include(e => e.Intake)
                .Include(e => e.Results)
                .AsQueryable();

            if (courseId.HasValue) query = query.Where(e => e.CourseId == courseId.Value);
            if (intakeId.HasValue) query = query.Where(e => e.IntakeId == intakeId.Value);

            var list = await query.OrderByDescending(e => e.ExamDate).ToListAsync();

            var result = list.Select(e => new
            {
                e.Id,
                e.Title,
                e.CourseId,
                CourseName = e.Course?.Name ?? "",
                e.ModuleId,
                ModuleName = e.Module?.Name ?? "",
                e.IntakeId,
                IntakeName = e.Intake?.Name ?? "",
                e.ExamDate,
                e.MaxMarks,
                e.PassMarks,
                e.Remarks,
                TotalCandidatesGraded = e.Results.Count,
                PassedCount = e.Results.Count(r => r.IsPass),
                FailedCount = e.Results.Count(r => !r.IsPass),
                AverageMarks = e.Results.Any() ? Math.Round(e.Results.Average(r => r.MarksObtained), 2) : 0
            });

            return Ok(result);
        }

        [HttpPost]
        public async Task<IActionResult> CreateExam([FromBody] CreateExamRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Title))
                return BadRequest(new { message = "Exam title is required." });

            try
            {
                var exam = await _examService.CreateExamAsync(
                    request.CourseId,
                    request.ModuleId,
                    request.IntakeId,
                    request.Title.Trim(),
                    request.ExamDate == default ? DateTime.UtcNow : request.ExamDate,
                    request.MaxMarks,
                    request.PassMarks,
                    request.Remarks);

                return Ok(new
                {
                    message = "Exam created successfully.",
                    examId = exam.Id,
                    exam
                });
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [HttpGet("{id}/results")]
        public async Task<IActionResult> GetExamResults(int id)
        {
            try
            {
                var results = await _examService.GetExamResultsSheetAsync(id);
                return Ok(results);
            }
            catch (System.Exception ex)
            {
                return NotFound(new { message = ex.Message });
            }
        }

        [HttpPost("{id}/record-marks")]
        public async Task<IActionResult> RecordMarks(int id, [FromBody] RecordMarksRequest request)
        {
            try
            {
                var result = await _examService.RecordStudentResultAsync(
                    id,
                    request.StudentId,
                    request.EnrollmentId,
                    request.MarksObtained,
                    request.Remarks);

                return Ok(new
                {
                    message = "Marks recorded and graded successfully.",
                    result
                });
            }
            catch (System.Exception ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }
    }

    [Authorize]
    [ApiController]
    [Route("api/[controller]")]
    public class CertificatesController : ControllerBase
    {
        private readonly TanaadDbContext _db;

        public CertificatesController(TanaadDbContext db)
        {
            _db = db;
        }

        [HttpGet]
        public async Task<IActionResult> GetCertificates([FromQuery] int? studentId, [FromQuery] int? courseId)
        {
            var query = _db.Certificates
                .Include(c => c.Student)
                .Include(c => c.Course)
                .Include(c => c.Intake)
                .AsQueryable();

            if (studentId.HasValue) query = query.Where(c => c.StudentId == studentId.Value);
            if (courseId.HasValue) query = query.Where(c => c.CourseId == courseId.Value);

            var list = await query.OrderByDescending(c => c.IssueDate).ToListAsync();

            var result = list.Select(c => new
            {
                c.Id,
                c.CertificateNumber,
                c.StudentId,
                StudentCode = c.Student?.StudentId ?? "",
                StudentName = c.Student?.FullName ?? "",
                c.CourseId,
                CourseName = c.Course?.Name ?? "",
                c.IntakeId,
                IntakeName = c.Intake?.Name ?? "",
                c.IssueDate,
                c.Classification,
                c.CertificateFeePaid,
                c.Notes
            });

            return Ok(result);
        }

        [HttpPost]
        public async Task<IActionResult> IssueCertificate([FromBody] IssueCertificateRequest request)
        {
            var student = await _db.Students.FindAsync(request.StudentId);
            if (student == null) return NotFound(new { message = "Student not found." });

            var course = await _db.Courses.FindAsync(request.CourseId);
            if (course == null) return NotFound(new { message = "Course not found." });

            int count = await _db.Certificates.CountAsync(c => c.IssueDate.Year == DateTime.UtcNow.Year);
            string certNumber = $"TC-CERT-{DateTime.UtcNow.Year}-{(count + 1):D5}";

            var certificate = new Certificate
            {
                CertificateNumber = certNumber,
                StudentId = request.StudentId,
                EnrollmentId = request.EnrollmentId,
                CourseId = request.CourseId,
                IntakeId = request.IntakeId,
                IssueDate = DateTime.UtcNow,
                Classification = string.IsNullOrWhiteSpace(request.Classification) ? "Pass" : request.Classification,
                CertificateFeePaid = request.CertificateFeePaid,
                Notes = request.Notes ?? "",
                CreatedAt = DateTime.UtcNow
            };

            _db.Certificates.Add(certificate);
            await _db.SaveChangesAsync();

            return Ok(new
            {
                message = "Certificate issued successfully.",
                certificate
            });
        }
    }
}

