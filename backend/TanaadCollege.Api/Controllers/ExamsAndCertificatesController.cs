using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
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
        private readonly IBranchScopeService _branchScope;

        public ExamsController(TanaadDbContext db, IExamGradingService examService,
            IBranchScopeService branchScope)
        {
            _db = db;
            _examService = examService;
            _branchScope = branchScope;
        }

        private async Task<bool> StudentsInScopeAsync(IEnumerable<int> studentIds)
        {
            var scope = await _branchScope.GetAsync(User);
            if (scope.IsManager) return true;
            var ids = studentIds.Distinct().ToList();
            var branches = await _db.Students.AsNoTracking()
                .Where(st => ids.Contains(st.Id))
                .Select(st => st.BranchId)
                .ToListAsync();
            return branches.Count == ids.Count &&
                   branches.All(branchId => scope.CanAccess(branchId));
        }

        [HttpGet]
        public async Task<IActionResult> GetExams(
            [FromQuery] int? courseId,
            [FromQuery] int? intakeId,
            [FromQuery] int? moduleId,
            [FromQuery] string? search)
        {
            var query = _db.Exams
                .Include(e => e.Course)
                .Include(e => e.Module)
                .Include(e => e.Intake)
                .Include(e => e.Results)
                .AsQueryable();

            if (courseId.HasValue) query = query.Where(e => e.CourseId == courseId.Value);
            if (intakeId.HasValue) query = query.Where(e => e.IntakeId == intakeId.Value);
            if (moduleId.HasValue) query = query.Where(e => e.ModuleId == moduleId.Value);
            if (!string.IsNullOrWhiteSpace(search))
            {
                string term = search.Trim().ToLower();
                query = query.Where(e => e.Title.ToLower().Contains(term));
            }

            var scope = await _branchScope.GetAsync(User);
            if (!scope.IsManager)
            {
                var ownBranchId = scope.BranchId;
                query = query.Where(e =>
                    (e.Course == null || e.Course.BranchId == null || e.Course.BranchId == ownBranchId) &&
                    (e.Intake == null || e.Intake.BranchId == null || e.Intake.BranchId == ownBranchId));
            }

            var list = await query
                .OrderByDescending(e => e.ExamDate)
                .ThenByDescending(e => e.Id)
                .ToListAsync();

            if (!scope.IsManager)
            {
                var studentBranches = await _db.Students.AsNoTracking()
                    .ToDictionaryAsync(st => st.Id, st => st.BranchId);
                foreach (var exam in list)
                {
                    exam.Results = exam.Results
                        .Where(r => scope.CanAccess(
                            studentBranches.TryGetValue(r.StudentId, out var branchId) ? branchId : null))
                        .ToList();
                }
            }

            return Ok(list.Select(ExamDto));
        }

        [HttpGet("{id:int}")]
        public async Task<IActionResult> GetExam(int id)
        {
            var exam = await _db.Exams
                .Include(e => e.Course)
                .Include(e => e.Module)
                .Include(e => e.Intake)
                .Include(e => e.Results)
                .FirstOrDefaultAsync(e => e.Id == id);
            var scope = await _branchScope.GetAsync(User);
            if (exam == null ||
                !scope.CanAccess(exam.Course?.BranchId, allowShared: true) ||
                !scope.CanAccess(exam.Intake?.BranchId, allowShared: true))
                return NotFound(new { message = $"Exam #{id} not found." });
            if (!scope.IsManager)
            {
                var studentBranches = await _db.Students.AsNoTracking()
                    .ToDictionaryAsync(st => st.Id, st => st.BranchId);
                exam.Results = exam.Results
                    .Where(r => scope.CanAccess(
                        studentBranches.TryGetValue(r.StudentId, out var branchId) ? branchId : null))
                    .ToList();
            }
            return Ok(ExamDto(exam));
        }

        [Authorize(Roles = "Manager")]
        [HttpPost]
        public async Task<IActionResult> CreateExam([FromBody] CreateExamRequest request)
        {
            try
            {
                var exam = await _examService.CreateExamAsync(
                    request.CourseId,
                    request.ModuleId,
                    request.IntakeId,
                    request.Title,
                    request.ExamDate,
                    request.MaxMarks,
                    request.PassMarks,
                    request.Remarks,
                    request.ComponentModuleIds);

                return CreatedAtAction(nameof(GetExam), new { id = exam.Id }, new
                {
                    message = "Exam created successfully.",
                    examId = exam.Id,
                    exam = ExamDto(exam)
                });
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { message = ex.Message });
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
            catch (ArgumentException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [Authorize(Roles = "Manager")]
        [HttpPut("{id:int}")]
        public async Task<IActionResult> UpdateExam(int id, [FromBody] CreateExamRequest request)
        {
            try
            {
                var exam = await _examService.UpdateExamAsync(
                    id,
                    request.CourseId,
                    request.ModuleId,
                    request.IntakeId,
                    request.Title,
                    request.ExamDate,
                    request.MaxMarks,
                    request.PassMarks,
                    request.Remarks,
                    request.ComponentModuleIds);

                return Ok(new
                {
                    message = "Exam updated successfully. Recorded results were regraded if max/pass marks changed.",
                    examId = exam.Id,
                    exam = ExamDto(exam)
                });
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { message = ex.Message });
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
            catch (ArgumentException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [Authorize(Roles = "Manager")]
        [HttpDelete("{id:int}")]
        public async Task<IActionResult> DeleteExam(int id)
        {
            try
            {
                await _examService.DeleteExamAsync(id);
                return Ok(new { message = "Exam deleted successfully." });
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { message = ex.Message });
            }
            catch (InvalidOperationException ex)
            {
                return Conflict(new { message = ex.Message });
            }
        }

        [HttpGet("{id:int}/results")]
        public async Task<IActionResult> GetExamResults(int id)
        {
            try
            {
                var results = await _examService.GetExamResultsSheetAsync(id);
                var scope = await _branchScope.GetAsync(User);
                if (!scope.IsManager)
                {
                    var studentBranches = await _db.Students.AsNoTracking()
                        .ToDictionaryAsync(st => st.Id, st => st.BranchId);
                    results = results
                        .Where(r => scope.CanAccess(
                            studentBranches.TryGetValue(r.StudentId, out var branchId) ? branchId : null))
                        .ToList();
                }
                return Ok(results);
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { message = ex.Message });
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [HttpGet("student/{studentId:int}/history")]
        public async Task<IActionResult> GetStudentHistory(int studentId)
        {
            if (!await StudentsInScopeAsync(new[] { studentId }))
                return NotFound(new { message = $"Student #{studentId} not found." });
            try
            {
                var history = await _examService.GetStudentExamHistoryAsync(studentId);
                return Ok(history);
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { message = ex.Message });
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        // Student-first transcript data: every result, branch-scoped.
        [HttpGet("student-results")]
        public async Task<IActionResult> GetStudentResults()
        {
            var results = await _examService.GetAllExamResultsAsync();
            var scope = await _branchScope.GetAsync(User);
            if (!scope.IsManager)
            {
                var studentBranches = await _db.Students.AsNoTracking()
                    .ToDictionaryAsync(st => st.Id, st => st.BranchId);
                results = results
                    .Where(r => scope.CanAccess(
                        studentBranches.TryGetValue(r.StudentId, out var branchId) ? branchId : null))
                    .ToList();
            }
            return Ok(results);
        }

        // Student-first mark entry: find-or-create the component exam
        // behind the scenes, then upsert this student's result.
        [Authorize(Roles = "Manager,Cashier")]
        [HttpPost("student-mark")]
        public async Task<IActionResult> RecordStudentMark([FromBody] RecordStudentMarkRequest request)
        {
            var enrollment = await _db.Enrollments.AsNoTracking()
                .FirstOrDefaultAsync(e => e.Id == request.EnrollmentId);
            if (enrollment == null ||
                !await StudentsInScopeAsync(new[] { enrollment.StudentId }))
                return NotFound(new { message = $"Enrollment #{request.EnrollmentId} not found." });
            try
            {
                var result = await _examService.RecordStudentComponentMarkAsync(
                    request.EnrollmentId, request.ComponentModuleIds,
                    request.MarksObtained, request.IsAbsent, request.Remarks);
                return Ok(new { message = "Mark recorded and graded successfully.", result });
            }
            catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
            catch (InvalidOperationException ex) { return BadRequest(new { message = ex.Message }); }
            catch (ArgumentException ex) { return BadRequest(new { message = ex.Message }); }
        }

        [Authorize(Roles = "Manager,Cashier")]
        [HttpPost("{id:int}/record-marks")]
        public async Task<IActionResult> RecordMarks(int id, [FromBody] RecordMarksRequest request)
        {
            if (!await StudentsInScopeAsync(new[] { request.StudentId }))
                return NotFound(new { message = $"Student #{request.StudentId} not found." });
            try
            {
                var result = await _examService.RecordStudentResultAsync(
                    id,
                    request.StudentId,
                    request.EnrollmentId,
                    request.MarksObtained,
                    request.Remarks,
                    request.IsAbsent);

                return Ok(new
                {
                    message = "Marks recorded and graded successfully.",
                    result
                });
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { message = ex.Message });
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
            catch (ArgumentException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [Authorize(Roles = "Manager,Cashier")]
        [HttpPost("{id:int}/record-marks/bulk")]
        public async Task<IActionResult> RecordMarksBulk(int id, [FromBody] BulkRecordMarksRequest request)
        {
            if (request.Results == null || request.Results.Count == 0)
                return BadRequest(new { message = "No results were supplied to record." });
            if (!await StudentsInScopeAsync(request.Results.Select(r => r.StudentId)))
                return NotFound(new { message = "One or more students were not found." });

            try
            {
                var inputs = request.Results.Select(r => new RecordMarksInput
                {
                    StudentId = r.StudentId,
                    EnrollmentId = r.EnrollmentId,
                    MarksObtained = r.MarksObtained,
                    IsAbsent = r.IsAbsent,
                    Remarks = r.Remarks ?? string.Empty
                }).ToList();

                var results = await _examService.RecordBulkResultsAsync(id, inputs);
                return Ok(new
                {
                    message = $"{results.Count} result(s) recorded and graded successfully.",
                    count = results.Count,
                    results
                });
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { message = ex.Message });
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
            catch (ArgumentException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [Authorize(Roles = "Manager")]
        [HttpDelete("{id:int}/results/{resultId:int}")]
        public async Task<IActionResult> DeleteResult(int id, int resultId)
        {
            try
            {
                await _examService.DeleteResultAsync(id, resultId);
                return Ok(new { message = "Exam result deleted successfully." });
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { message = ex.Message });
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        private static object ExamDto(Exam e)
        {
            int candidates = e.Results.Count;
            int passed = e.Results.Count(r => r.IsPass && !r.IsAbsent);
            int absent = e.Results.Count(r => r.IsAbsent);
            var present = e.Results.Where(r => !r.IsAbsent).ToList();
            return new
            {
                e.Id,
                e.Title,
                e.CourseId,
                CourseName = e.Course?.Name ?? string.Empty,
                e.ModuleId,
                ModuleName = !string.IsNullOrWhiteSpace(e.ComponentName) ? e.ComponentName : (e.Module?.Name ?? string.Empty),
                ComponentName = e.ComponentName,
                ComponentModuleIds = (e.ComponentModuleIds ?? string.Empty)
                    .Split(',', StringSplitOptions.RemoveEmptyEntries)
                    .Select(s => int.TryParse(s, out var v) ? v : 0)
                    .Where(v => v > 0).ToList(),
                e.IntakeId,
                IntakeName = e.Intake?.Name ?? string.Empty,
                e.ExamDate,
                e.MaxMarks,
                e.PassMarks,
                e.Remarks,
                TotalCandidatesGraded = candidates,
                CandidateCount = candidates,
                PassedCount = passed,
                FailedCount = present.Count - passed,
                AbsentCount = absent,
                AverageMarks = present.Count > 0
                    ? Math.Round(present.Average(r => r.MarksObtained), 2, MidpointRounding.AwayFromZero)
                    : 0m,
                AveragePercentage = present.Count > 0
                    ? Math.Round(present.Average(r => r.Percentage), 2, MidpointRounding.AwayFromZero)
                    : 0m,
                PassRate = present.Count > 0
                    ? Math.Round((decimal)passed / present.Count * 100m, 2, MidpointRounding.AwayFromZero)
                    : 0m,
                e.CreatedAt
            };
        }
    }

    [Authorize]
    [ApiController]
    [Route("api/[controller]")]
    public class CertificatesController : ControllerBase
    {
        private readonly TanaadDbContext _db;
        private readonly IBranchScopeService _branchScope;

        public CertificatesController(TanaadDbContext db, IBranchScopeService branchScope)
        {
            _db = db;
            _branchScope = branchScope;
        }

        [HttpGet]
        public async Task<IActionResult> GetCertificates(
            [FromQuery] int? studentId,
            [FromQuery] int? courseId,
            [FromQuery] int? intakeId,
            [FromQuery] int? enrollmentId,
            [FromQuery] string? search,
            [FromQuery] bool includeRevoked = true)
        {
            var scope = await _branchScope.GetAsync(User);
            var query = _db.Certificates
                .Include(c => c.Student)
                .Include(c => c.Course)
                .Include(c => c.Intake)
                .AsQueryable();

            if (!scope.IsManager)
            {
                var ownBranchId = scope.BranchId;
                var includeLegacy = scope.IncludesLegacyNullBranch;
                query = query.Where(c => c.Student != null &&
                    (c.Student.BranchId == ownBranchId
                     || (includeLegacy && c.Student.BranchId == null)));
            }

            if (!includeRevoked) query = query.Where(c => !c.IsRevoked);
            if (studentId.HasValue) query = query.Where(c => c.StudentId == studentId.Value);
            if (courseId.HasValue) query = query.Where(c => c.CourseId == courseId.Value);
            if (intakeId.HasValue) query = query.Where(c => c.IntakeId == intakeId.Value);
            if (enrollmentId.HasValue) query = query.Where(c => c.EnrollmentId == enrollmentId.Value);
            if (!string.IsNullOrWhiteSpace(search))
            {
                string term = search.Trim().ToLower();
                query = query.Where(c =>
                    c.CertificateNumber.ToLower().Contains(term) ||
                    (c.Student != null && c.Student.FullName.ToLower().Contains(term)) ||
                    (c.Student != null && c.Student.StudentId.ToLower().Contains(term)));
            }

            var list = await query
                .OrderByDescending(c => c.IssueDate)
                .ThenByDescending(c => c.Id)
                .ToListAsync();

            return Ok(list.Select(CertificateDto));
        }

        [HttpGet("{id:int}")]
        public async Task<IActionResult> GetCertificate(int id)
        {
            var certificate = await LoadCertificateAsync(id);
            var scope = await _branchScope.GetAsync(User);
            if (certificate == null || !scope.CanAccess(certificate.Student?.BranchId))
                return NotFound(new { message = $"Certificate #{id} not found." });
            return Ok(CertificateDto(certificate));
        }

        [HttpGet("verify/{certificateNumber}")]
        public async Task<IActionResult> VerifyCertificate(string certificateNumber)
        {
            var certificate = await _db.Certificates
                .Include(c => c.Student)
                .Include(c => c.Course)
                .Include(c => c.Intake)
                .FirstOrDefaultAsync(c => c.CertificateNumber == certificateNumber.Trim());

            var scope = await _branchScope.GetAsync(User);
            if (certificate == null || !scope.CanAccess(certificate.Student?.BranchId))
            {
                return Ok(new
                {
                    valid = false,
                    message = $"No certificate found with number '{certificateNumber}'."
                });
            }

            bool valid = !certificate.IsRevoked;
            return Ok(new
            {
                valid,
                message = valid
                    ? "This certificate is valid."
                    : $"This certificate was revoked{(certificate.RevokedAt.HasValue ? " on " + certificate.RevokedAt.Value.ToString("yyyy-MM-dd") : string.Empty)}" +
                      (string.IsNullOrWhiteSpace(certificate.RevokeReason) ? "." : $": {certificate.RevokeReason}"),
                certificate = CertificateDto(certificate)
            });
        }

        [Authorize(Roles = "Manager")]
        [HttpPost]
        public async Task<IActionResult> IssueCertificate([FromBody] IssueCertificateRequest request)
        {
            // Course and intake are derived from the enrollment; anything the
            // client sends must agree with it.
            var enrollment = await _db.Enrollments
                .Include(e => e.Student)
                .Include(e => e.Course)
                    .ThenInclude(c => c!.Category)
                .Include(e => e.Intake)
                .FirstOrDefaultAsync(e => e.Id == request.EnrollmentId);
            if (enrollment == null)
                return NotFound(new { message = $"Enrollment #{request.EnrollmentId} not found." });
            if (enrollment.StudentId != request.StudentId)
                return BadRequest(new { message = "The specified student does not match this enrollment." });
            if (request.CourseId > 0 && request.CourseId != enrollment.CourseId)
                return BadRequest(new { message = "The specified course does not match this enrollment's course." });
            if (request.IntakeId > 0 && request.IntakeId != enrollment.IntakeId)
                return BadRequest(new { message = "The specified intake does not match this enrollment's intake." });

            string status = (enrollment.Status ?? string.Empty).Trim();
            if (!status.Equals("Completed", StringComparison.OrdinalIgnoreCase))
                return BadRequest(new
                {
                    message = $"A certificate can only be issued for a Completed enrollment. " +
                              $"This enrollment is currently '{enrollment.Status}'; mark it Completed first."
                });

            decimal totalPaid = await _db.Payments
                .Where(p => p.EnrollmentId == enrollment.Id && !p.IsVoided)
                .SumAsync(p => (decimal?)p.Amount) ?? 0m;
            // Internal all-stages-paid check only; no grand total or
            // remaining-balance figure is ever printed.
            decimal unpaidStages = enrollment.TotalExpectedAmount - totalPaid;
            if (unpaidStages > 0)
                return BadRequest(new
                {
                    message = "Cannot issue a certificate while unpaid stages remain. " +
                              "Settle the unpaid stages first."
                });

            var existing = await _db.Certificates
                .FirstOrDefaultAsync(c => c.EnrollmentId == enrollment.Id && !c.IsRevoked);
            if (existing != null)
                return Conflict(new
                {
                    message = $"A certificate ({existing.CertificateNumber}) has already been issued for this enrollment. " +
                              "Revoke it first if it must be reissued."
                });

            var results = await _db.ExamResults
                .Include(r => r.Exam)
                .Where(r => r.EnrollmentId == enrollment.Id)
                .ToListAsync();

            bool courseHasExams = enrollment.Course?.HasExams ?? false;
            if (courseHasExams)
            {
                if (results.Count == 0)
                    return BadRequest(new
                    {
                        message = "Cannot issue a certificate: this course has exams but no exam results " +
                                  "have been recorded for this enrollment."
                    });
                var failed = results.Where(r => !r.IsPass).ToList();
                if (failed.Any())
                    return BadRequest(new
                    {
                        message = "Cannot issue a certificate: the student has not passed every exam. Failed: " +
                                  string.Join(", ", failed.Select(r =>
                                      $"{r.Exam?.Title ?? "Exam"} ({r.MarksObtained}/{r.MaxMarks})")) + "."
                    });
            }

            // Classification and fee-paid are computed by the system, never
            // taken from the client.
            string classification = "Pass";
            if (results.Count > 0)
            {
                decimal average = results.Average(r => r.Percentage);
                classification = average >= 85m ? "Distinction"
                    : average >= 70m ? "Merit"
                    : "Pass";
            }

            var now = DateTime.UtcNow;
            var certificate = new Certificate
            {
                // Placeholder until the row id exists for the sequential number.
                CertificateNumber = "TMP-" + Guid.NewGuid().ToString("N"),
                StudentId = enrollment.StudentId,
                Student = enrollment.Student,
                EnrollmentId = enrollment.Id,
                CourseId = enrollment.CourseId,
                Course = enrollment.Course,
                IntakeId = enrollment.IntakeId,
                Intake = enrollment.Intake,
                IssueDate = now,
                Classification = classification,
                CertificateFeePaid = true,
                Notes = request.Notes ?? string.Empty,
                CreatedAt = now
            };

            using var transaction = _db.Database.IsRelational()
                ? await _db.Database.BeginTransactionAsync()
                : null;
            try
            {
                _db.Certificates.Add(certificate);
                await _db.SaveChangesAsync();

                certificate.CertificateNumber = $"TC-CERT-{now.Year}-{certificate.Id:D5}";
                await _db.SaveChangesAsync();

                if (transaction != null) await transaction.CommitAsync();
            }
            catch (DbUpdateException)
            {
                if (transaction != null) await transaction.RollbackAsync();
                _db.ChangeTracker.Clear();
                var raced = await _db.Certificates
                    .FirstOrDefaultAsync(c => c.EnrollmentId == enrollment.Id && !c.IsRevoked);
                if (raced == null) throw;
                return Conflict(new
                {
                    message = $"A certificate ({raced.CertificateNumber}) has already been issued for this enrollment."
                });
            }

            return CreatedAtAction(nameof(GetCertificate), new { id = certificate.Id }, new
            {
                message = "Certificate issued successfully.",
                certificate = CertificateDto(certificate)
            });
        }

        [Authorize(Roles = "Manager")]
        [HttpPost("{id:int}/revoke")]
        public async Task<IActionResult> RevokeCertificate(int id, [FromBody] RevokeCertificateRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Reason))
                return BadRequest(new { message = "A reason is required to revoke a certificate." });

            var certificate = await LoadCertificateAsync(id);
            if (certificate == null)
                return NotFound(new { message = $"Certificate #{id} not found." });
            if (certificate.IsRevoked)
                return Conflict(new { message = $"Certificate {certificate.CertificateNumber} has already been revoked." });

            certificate.IsRevoked = true;
            certificate.RevokedAt = DateTime.UtcNow;
            certificate.RevokeReason = request.Reason.Trim();
            await _db.SaveChangesAsync();

            return Ok(new
            {
                message = $"Certificate {certificate.CertificateNumber} revoked. It will now fail verification.",
                certificate = CertificateDto(certificate)
            });
        }

        // Note: there is deliberately no DELETE for certificates; revoke
        // instead so the record and its number stay auditable.

        private async Task<Certificate?> LoadCertificateAsync(int id)
        {
            return await _db.Certificates
                .Include(c => c.Student)
                .Include(c => c.Course)
                .Include(c => c.Intake)
                .FirstOrDefaultAsync(c => c.Id == id);
        }

        private static object CertificateDto(Certificate c) => new
        {
            c.Id,
            c.CertificateNumber,
            c.StudentId,
            StudentCode = c.Student?.StudentId ?? string.Empty,
            StudentName = c.Student?.FullName ?? string.Empty,
            BranchId = c.Student?.BranchId,
            c.EnrollmentId,
            c.CourseId,
            CourseName = c.Course?.Name ?? string.Empty,
            c.IntakeId,
            IntakeName = c.Intake?.Name ?? string.Empty,
            c.IssueDate,
            c.Classification,
            c.CertificateFeePaid,
            c.IsRevoked,
            c.RevokedAt,
            c.RevokeReason,
            c.Notes,
            c.CreatedAt
        };
    }
}
