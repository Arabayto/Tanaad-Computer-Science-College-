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
    public class IntakesController : ControllerBase
    {
        private readonly TanaadDbContext _db;
        private readonly IBranchScopeService _branchScope;
        private readonly IMonthlyLedgerService _monthlyLedger;

        public IntakesController(TanaadDbContext db, IBranchScopeService branchScope,
            IMonthlyLedgerService monthlyLedger)
        {
            _db = db;
            _branchScope = branchScope;
            _monthlyLedger = monthlyLedger;
        }

        [HttpGet]
        public async Task<IActionResult> GetIntakes()
        {
            // Read-only: listing intakes must never seed or mutate data.
            var scope = await _branchScope.GetAsync(User);
            var intakeQuery = _db.Intakes.AsNoTracking().AsQueryable();
            if (!scope.IsSuperAdmin)
            {
                var ownBranchId = scope.BranchId;
                intakeQuery = intakeQuery.Where(i => i.BranchId == null || i.BranchId == ownBranchId);
            }
            var intakes = await intakeQuery
                .OrderByDescending(i => i.StartDate)
                .ThenByDescending(i => i.Id)
                .Select(i => new IntakeRow
                {
                    Id = i.Id,
                    Code = i.Code,
                    Name = i.Name,
                    StartDate = i.StartDate,
                    EndDate = i.EndDate,
                    RegistrationOpen = i.RegistrationOpen,
                    Notes = i.Notes,
                    CreatedAt = i.CreatedAt,
                    BranchId = i.BranchId,
                    BranchName = i.Branch != null ? i.Branch.Name : null
                })
                .ToListAsync();

            if (intakes.Count == 0)
                return Ok(new List<object>());

            var intakeIds = intakes.Select(i => i.Id).ToList();
            var enrollments = await LoadEnrollmentSummariesAsync(intakeIds, scope);
            var sectionCounts = await LoadSectionCountsAsync(intakeIds, scope);

            var result = intakes.Select(intake => MapIntake(
                intake,
                enrollments.TryGetValue(intake.Id, out var rows)
                    ? rows
                    : new List<EnrollmentSummaryRow>(),
                sectionCounts.TryGetValue(intake.Id, out var count) ? count : 0,
                null,
                branchScopedStats: !scope.IsSuperAdmin)).ToList();

            return Ok(result);
        }

        [HttpGet("{id}")]
        public async Task<IActionResult> GetIntakeById(int id)
        {
            var scope = await _branchScope.GetAsync(User);
            var intake = await BuildIntakeDtoAsync(id, includeStudents: true, scope);
            if (intake == null)
                return NotFound(new { message = $"Intake #{id} not found." });

            return Ok(intake);
        }

        [Authorize(Roles = "Admin")]
        [HttpPost]
        public async Task<IActionResult> CreateIntake([FromBody] CreateIntakeRequest request)
        {
            if (request == null)
                return BadRequest(new { message = "Intake details are required." });

            var (input, error) = ValidateIntake(request, existing: null);
            if (error != null || input == null)
                return BadRequest(new { message = error ?? "Invalid intake details." });

            if (request.BranchId.HasValue && !await _branchScope.BranchExistsAsync(request.BranchId.Value))
                return BadRequest(new { message = "Branch does not exist." });

            var code = input.Code;
            if (code.Length == 0)
            {
                code = await GenerateIntakeCodeAsync(input.StartDate);
            }
            else if (await IntakeCodeExistsAsync(code, null))
            {
                return Conflict(new { message = $"Intake code '{code}' already exists." });
            }

            var intake = new Intake
            {
                Code = code,
                Name = input.Name,
                StartDate = input.StartDate,
                EndDate = input.EndDate,
                RegistrationOpen = input.RegistrationOpen,
                Notes = input.Notes,
                CreatedAt = DateTime.UtcNow,
                BranchId = request.BranchId
            };

            _db.Intakes.Add(intake);
            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                _db.ChangeTracker.Clear();
                if (await IntakeCodeExistsAsync(code, null))
                    return Conflict(new { message = $"Intake code '{code}' already exists." });
                throw;
            }

            var created = await BuildIntakeDtoAsync(intake.Id, includeStudents: true);
            return CreatedAtAction(nameof(GetIntakeById), new { id = intake.Id }, created);
        }

        [Authorize(Roles = "Admin")]
        [HttpPut("{id}")]
        public async Task<IActionResult> UpdateIntake(int id, [FromBody] CreateIntakeRequest request)
        {
            if (request == null)
                return BadRequest(new { message = "Intake details are required." });

            var intake = await _db.Intakes.FirstOrDefaultAsync(i => i.Id == id);
            if (intake == null)
                return NotFound(new { message = $"Intake #{id} not found." });

            var (input, error) = ValidateIntake(request, intake);
            if (error != null || input == null)
                return BadRequest(new { message = error ?? "Invalid intake details." });

            if (request.BranchId.HasValue && !await _branchScope.BranchExistsAsync(request.BranchId.Value))
                return BadRequest(new { message = "Branch does not exist." });

            var code = input.Code.Length == 0 ? intake.Code : input.Code;
            if (await IntakeCodeExistsAsync(code, id))
                return Conflict(new { message = $"Intake code '{code}' already exists." });

            intake.Code = code;
            intake.Name = input.Name;
            intake.StartDate = input.StartDate;
            intake.EndDate = input.EndDate;
            intake.RegistrationOpen = input.RegistrationOpen;
            intake.Notes = input.Notes;
            intake.BranchId = request.BranchId;

            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                _db.ChangeTracker.Clear();
                if (await IntakeCodeExistsAsync(code, id))
                    return Conflict(new { message = $"Intake code '{code}' already exists." });
                throw;
            }

            return Ok(await BuildIntakeDtoAsync(id, includeStudents: true));
        }

        [Authorize(Roles = "Admin")]
        [HttpDelete("{id}")]
        public async Task<IActionResult> DeleteIntake(int id)
        {
            var intake = await _db.Intakes.FirstOrDefaultAsync(i => i.Id == id);
            if (intake == null)
                return NotFound(new { message = $"Intake #{id} not found." });

            var blockers = new List<string>();
            if (await _db.Enrollments.AnyAsync(e => e.IntakeId == id))
                blockers.Add("enrollments");
            if (await _db.ClassSections.AnyAsync(cs => cs.IntakeId == id))
                blockers.Add("class sections");
            if (await _db.Exams.AnyAsync(ex => ex.IntakeId == id))
                blockers.Add("exams");
            if (await _db.Certificates.AnyAsync(c => c.IntakeId == id))
                blockers.Add("certificates");
            if (await _db.FeeStructures.AnyAsync(f => f.IntakeId == id))
                blockers.Add("fee structures");

            if (blockers.Count > 0)
            {
                return Conflict(new
                {
                    message = $"Intake '{intake.Name}' cannot be deleted because it has {string.Join(", ", blockers)}."
                });
            }

            _db.Intakes.Remove(intake);
            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                _db.ChangeTracker.Clear();
                return Conflict(new
                {
                    message = $"Intake '{intake.Name}' cannot be deleted because related records exist."
                });
            }

            return Ok(new { message = $"Intake '{intake.Name}' deleted successfully." });
        }

        private async Task<object?> BuildIntakeDtoAsync(int id, bool includeStudents, BranchScope? scope = null)
        {
            var intake = await _db.Intakes
                .AsNoTracking()
                .Where(i => i.Id == id)
                .Select(i => new IntakeRow
                {
                    Id = i.Id,
                    Code = i.Code,
                    Name = i.Name,
                    StartDate = i.StartDate,
                    EndDate = i.EndDate,
                    RegistrationOpen = i.RegistrationOpen,
                    Notes = i.Notes,
                    CreatedAt = i.CreatedAt,
                    BranchId = i.BranchId,
                    BranchName = i.Branch != null ? i.Branch.Name : null
                })
                .FirstOrDefaultAsync();

            if (intake == null) return null;
            if (scope != null && !scope.CanAccess(intake.BranchId, allowShared: true)) return null;

            var enrollmentsByIntake = await LoadEnrollmentSummariesAsync(new List<int> { id }, scope);
            var sectionCounts = await LoadSectionCountsAsync(new List<int> { id }, scope);
            var enrollments = enrollmentsByIntake.TryGetValue(id, out var rows)
                ? rows
                : new List<EnrollmentSummaryRow>();

            List<object>? students = null;
            if (includeStudents)
            {
                var studentQuery = _db.Enrollments
                    .AsNoTracking()
                    .Where(e => e.IntakeId == id);
                if (scope != null && !scope.IsSuperAdmin)
                {
                    var ownBranchId = scope.BranchId;
                    var includeLegacy = scope.IncludesLegacyNullBranch;
                    studentQuery = studentQuery.Where(e =>
                        (e.BranchId ?? (e.Student != null ? e.Student.BranchId : null)) == ownBranchId
                        || (includeLegacy && e.BranchId == null
                            && (e.Student == null || e.Student.BranchId == null)));
                }
                var studentRows = await studentQuery
                    .OrderBy(e => e.Student != null ? e.Student.FullName : "")
                    .ThenBy(e => e.Id)
                    .Select(e => new IntakeStudentRow
                    {
                        EnrollmentId = e.Id,
                        StudentId = e.StudentId,
                        StudentCode = e.Student != null ? e.Student.StudentId : "",
                        StudentName = e.Student != null ? e.Student.FullName : "",
                        CourseId = e.CourseId,
                        CourseName = e.Course != null ? e.Course.Name : "",
                        PrimarySectionId = e.PrimarySectionId,
                        ScheduleType = e.ScheduleType,
                        TotalPaid = e.Payments
                            .Where(p => !p.IsVoided)
                            .Sum(p => p.Amount),
                        Status = e.Status
                    })
                    .ToListAsync();

                var studentLedgers = (await _monthlyLedger.BuildManyAsync(
                        studentRows.Select(r => r.EnrollmentId).ToList()))
                    .ToDictionary(l => l.EnrollmentId);
                students = studentRows.Select(row =>
                {
                    studentLedgers.TryGetValue(row.EnrollmentId, out var ledger);
                    return (object)new
                    {
                        row.EnrollmentId,
                        row.StudentId,
                        row.StudentCode,
                        row.StudentName,
                        row.CourseId,
                        row.CourseName,
                        row.PrimarySectionId,
                        row.ScheduleType,
                        row.TotalPaid,
                        PaidSoFar = row.TotalPaid,
                        DueNowAmount = ledger?.DueNowAmount ?? 0m,
                        MissingMonthsDue = ledger?.MissingMonthsDue ?? 0m,
                        UpToDate = ledger?.UpToDate ?? true,
                        PaymentStatus = ledger?.PaymentStatus ?? "Unpaid",
                        row.Status
                    };
                }).ToList();
            }

            return MapIntake(
                intake,
                enrollments,
                sectionCounts.TryGetValue(id, out var count) ? count : 0,
                students,
                branchScopedStats: scope != null && !scope.IsSuperAdmin);
        }

        private async Task<Dictionary<int, List<EnrollmentSummaryRow>>>
            LoadEnrollmentSummariesAsync(List<int> intakeIds, BranchScope? scope = null)
        {
            var query = _db.Enrollments
                .AsNoTracking()
                .Where(e => intakeIds.Contains(e.IntakeId));
            if (scope != null && !scope.IsSuperAdmin)
            {
                var ownBranchId = scope.BranchId;
                var includeLegacy = scope.IncludesLegacyNullBranch;
                query = query.Where(e =>
                    (e.BranchId ?? (e.Student != null ? e.Student.BranchId : null)) == ownBranchId
                    || (includeLegacy && e.BranchId == null
                        && (e.Student == null || e.Student.BranchId == null)));
            }
            var rows = await query
                .Select(e => new EnrollmentSummaryRow
                {
                    EnrollmentId = e.Id,
                    IntakeId = e.IntakeId,
                    StudentId = e.StudentId,
                    Status = e.Status,
                    TotalPaid = e.Payments
                        .Where(p => !p.IsVoided)
                        .Sum(p => p.Amount)
                })
                .ToListAsync();

            var ledgers = (await _monthlyLedger.BuildManyAsync(
                    rows.Select(r => r.EnrollmentId).ToList()))
                .ToDictionary(l => l.EnrollmentId);
            foreach (var row in rows)
                row.DueNowAmount = ledgers.TryGetValue(row.EnrollmentId, out var ledger)
                    ? ledger.DueNowAmount : 0m;

            return rows
                .GroupBy(r => r.IntakeId)
                .ToDictionary(g => g.Key, g => g.ToList());
        }

        private async Task<Dictionary<int, int>> LoadSectionCountsAsync(List<int> intakeIds, BranchScope? scope = null)
        {
            var query = _db.ClassSections
                .AsNoTracking()
                .Where(cs => intakeIds.Contains(cs.IntakeId));
            if (scope != null && !scope.IsSuperAdmin)
            {
                var ownBranchId = scope.BranchId;
                query = query.Where(cs => cs.BranchId == null || cs.BranchId == ownBranchId);
            }
            var rows = await query
                .GroupBy(cs => cs.IntakeId)
                .Select(g => new { IntakeId = g.Key, Count = g.Count() })
                .ToListAsync();

            return rows.ToDictionary(r => r.IntakeId, r => r.Count);
        }

        private async Task<bool> IntakeCodeExistsAsync(string code, int? excludeId)
        {
            var normalized = code.Trim().ToLower();
            return await _db.Intakes.AsNoTracking().AnyAsync(i =>
                (!excludeId.HasValue || i.Id != excludeId.Value) &&
                i.Code.ToLower() == normalized);
        }

        private async Task<string> GenerateIntakeCodeAsync(DateTime startDate)
        {
            var baseCode = IntakeNaming.CodeFor(startDate);
            var candidate = baseCode;
            var suffix = 2;
            while (await IntakeCodeExistsAsync(candidate, null))
            {
                candidate = $"{baseCode}-{suffix}";
                suffix++;
            }

            return candidate;
        }

        private static (ValidatedIntakeInput? Input, string? Error) ValidateIntake(
            CreateIntakeRequest request,
            Intake? existing)
        {
            var name = (request.Name ?? "").Trim();
            if (name.Length == 0)
                return (null, "Intake name is required.");
            if (name.Length > 100)
                return (null, "Intake name must be 100 characters or fewer.");

            var code = (request.Code ?? "").Trim();
            if (code.Length > 40)
                return (null, "Intake code must be 40 characters or fewer.");

            var startDate = request.StartDate;
            var endDate = request.EndDate;

            if (existing == null)
            {
                if (startDate == default)
                    startDate = DateTime.UtcNow.Date;
                if (endDate == default)
                    endDate = startDate.AddMonths(3);
            }
            else
            {
                if (startDate == default)
                    startDate = existing.StartDate;
                if (endDate == default)
                    endDate = existing.EndDate;
            }

            // A month-named intake ("February 2027 Batch") always starts
            // in its named month: the form defaults dates to the current
            // month, which used to save February 2027 with 2026 dates.
            (startDate, endDate, _) = IntakeNaming.AlignDatesToName(name, startDate, endDate);

            if (endDate.Date < startDate.Date)
                return (null, "Intake end date cannot be before its start date.");

            return (new ValidatedIntakeInput(
                code,
                name,
                startDate,
                endDate,
                request.RegistrationOpen,
                (request.Notes ?? "").Trim()), null);
        }

        private static object MapIntake(
            IntakeRow intake,
            List<EnrollmentSummaryRow> enrollments,
            int totalSectionsCount,
            List<object>? students,
            bool branchScopedStats = false)
        {
            // Stats derive from enrollments OF THIS INTAKE (payments via
            // their enrollment, voided excluded), branch-filtered for
            // non-admins. A shared intake can therefore legitimately
            // show 0 to a branch user while another branch has students
            // and payments in it; BranchScopedStats lets the UI say so
            // instead of looking like lost data. Admin sees all branches.
            // Collected is a fact; due now is unpaid already-due
            // stages. No collected-of-total denominator exists.
            var totalCollected = enrollments.Sum(e => e.TotalPaid);
            var dueNow = enrollments.Sum(e => e.DueNowAmount);
            var totalStudentsEnrolled = enrollments
                .Select(e => e.StudentId)
                .Distinct()
                .Count();
            var activeStudents = enrollments
                .Where(e => string.Equals(e.Status, "Active", StringComparison.OrdinalIgnoreCase))
                .Select(e => e.StudentId)
                .Distinct()
                .Count();

            if (students == null)
            {
                return new
                {
                    intake.Id,
                    intake.Code,
                    intake.Name,
                    Year = intake.StartDate.Year,
                    Month = intake.StartDate.Month,
                    intake.StartDate,
                    intake.EndDate,
                    intake.RegistrationOpen,
                    intake.Notes,
                    intake.CreatedAt,
                    intake.BranchId,
                    intake.BranchName,
                    TotalStudentsEnrolled = totalStudentsEnrolled,
                    ActiveStudents = activeStudents,
                    TotalSectionsCount = totalSectionsCount,
                    TotalFeesCollected = totalCollected,
                    DueNowAmount = dueNow,
                    MissingMonthsDue = dueNow,
                    BranchScopedStats = branchScopedStats
                };
            }

            return new
            {
                intake.Id,
                intake.Code,
                intake.Name,
                Year = intake.StartDate.Year,
                Month = intake.StartDate.Month,
                intake.StartDate,
                intake.EndDate,
                intake.RegistrationOpen,
                intake.Notes,
                intake.CreatedAt,
                intake.BranchId,
                intake.BranchName,
                TotalStudentsEnrolled = totalStudentsEnrolled,
                ActiveStudents = activeStudents,
                TotalSectionsCount = totalSectionsCount,
                TotalFeesCollected = totalCollected,
                DueNowAmount = dueNow,
                MissingMonthsDue = dueNow,
                BranchScopedStats = branchScopedStats,
                TotalStudents = totalStudentsEnrolled,
                TotalRevenueCollected = totalCollected,
                Students = students
            };
        }

        private sealed record ValidatedIntakeInput(
            string Code,
            string Name,
            DateTime StartDate,
            DateTime EndDate,
            bool RegistrationOpen,
            string Notes);

        private sealed class IntakeRow
        {
            public int Id { get; set; }
            public string Code { get; set; } = "";
            public string Name { get; set; } = "";
            public DateTime StartDate { get; set; }
            public DateTime EndDate { get; set; }
            public bool RegistrationOpen { get; set; }
            public string Notes { get; set; } = "";
            public DateTime CreatedAt { get; set; }
            public int? BranchId { get; set; }
            public string? BranchName { get; set; }
        }

        private sealed class EnrollmentSummaryRow
        {
            public int EnrollmentId { get; set; }
            public int IntakeId { get; set; }
            public int StudentId { get; set; }
            public string Status { get; set; } = "";
            public decimal TotalPaid { get; set; }
            public decimal DueNowAmount { get; set; }
        }

        private sealed class IntakeStudentRow
        {
            public int EnrollmentId { get; set; }
            public int StudentId { get; set; }
            public string StudentCode { get; set; } = "";
            public string StudentName { get; set; } = "";
            public int CourseId { get; set; }
            public string CourseName { get; set; } = "";
            public int? PrimarySectionId { get; set; }
            public string ScheduleType { get; set; } = "";
            public decimal TotalPaid { get; set; }
            public string Status { get; set; } = "";
        }
    }
}
