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
    public class StudentsController : ControllerBase
    {
        private static readonly string[] AllowedGenders = { "Male", "Female" };
        private static readonly string[] AllowedStatuses = { "Active", "Inactive", "Suspended", "Completed" };
        private static readonly string[] DayOrder =
            { "Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday" };

        private readonly TanaadDbContext _db;
        private readonly IBranchScopeService _branchScope;
        private readonly IMonthlyLedgerService _monthlyLedger;
        private readonly ISchedulingConflictService _conflictService;

        public StudentsController(TanaadDbContext db, IBranchScopeService branchScope,
            IMonthlyLedgerService monthlyLedger,
            ISchedulingConflictService conflictService)
        {
            _db = db;
            _branchScope = branchScope;
            _monthlyLedger = monthlyLedger;
            _conflictService = conflictService;
        }

        // Server-side paged student list. Simple filters page in SQL
        // (COUNT + LIMIT/OFFSET via Skip/Take); the derived filters
        // (paymentStatus / fee month) first resolve the matching student IDs
        // with a batched ledger build,
        // then page those IDs. Response envelope:
        // { data, total, page, totalPages, limit } with totalPages = 0
        // when total = 0. A page beyond the end returns empty data with
        // the correct total/totalPages so the client can step back.
        [HttpGet]
        public async Task<IActionResult> GetStudents(
            [FromQuery] string? search,
            [FromQuery] string? status,
            [FromQuery] int? intakeId,
            [FromQuery] int? courseId,
            [FromQuery] int? branchId = null,
            [FromQuery] int? moduleId = null,
            [FromQuery] string? paymentStatus = null,
            [FromQuery] string? month = null,
            [FromQuery] string? monthStatus = null,
            [FromQuery] int page = 1,
            [FromQuery] int limit = 25)
        {
            page = Math.Max(1, page);
            limit = Math.Clamp(limit, 1, 100);

            if (!string.IsNullOrWhiteSpace(month) && !MonthlyLedgerService.IsValidFeeMonth(month))
                return BadRequest(new { message = "Month must be in yyyy-MM format." });

            var wantedPaymentStatus = string.IsNullOrWhiteSpace(paymentStatus)
                ? null
                : Canonical(paymentStatus.Trim(), new[] { "Paid", "Partial", "Unpaid", "Overdue" });
            if (!string.IsNullOrWhiteSpace(paymentStatus) && wantedPaymentStatus == null)
                return BadRequest(new { message = "Payment status must be Paid, Partial, Unpaid or Overdue." });

            var wantedMonthStatus = string.IsNullOrWhiteSpace(monthStatus)
                ? null
                : monthStatus.Trim().ToLowerInvariant();
            if (wantedMonthStatus != null && wantedMonthStatus != "paid" && wantedMonthStatus != "missing")
                return BadRequest(new { message = "Month status must be paid or missing." });

            var scope = await _branchScope.GetAsync(User);
            var query = _db.Students.AsNoTracking().AsQueryable();

            if (!scope.IsManager)
            {
                var ownBranchId = scope.BranchId;
                var includeLegacy = scope.IncludesLegacyNullBranch;
                query = query.Where(s => s.BranchId == ownBranchId
                                         || (includeLegacy && s.BranchId == null));
            }
            else if (branchId.HasValue)
            {
                query = query.Where(s => s.BranchId == branchId.Value);
            }

            if (!string.IsNullOrWhiteSpace(search))
            {
                var term = search.Trim().ToLower();
                query = query.Where(s =>
                    s.StudentId.ToLower().Contains(term) ||
                    s.FullName.ToLower().Contains(term) ||
                    s.Phone.ToLower().Contains(term));
            }

            if (!string.IsNullOrWhiteSpace(status))
            {
                var normalizedStatus = status.Trim().ToLower();
                query = query.Where(s => s.Status.ToLower() == normalizedStatus);
            }

            if (intakeId.HasValue)
            {
                query = query.Where(s => s.Enrollments.Any(e => e.IntakeId == intakeId.Value));
            }

            if (courseId.HasValue)
            {
                query = query.Where(s => s.Enrollments.Any(e => e.CourseId == courseId.Value));
            }

            if (moduleId.HasValue)
            {
                query = query.Where(s => s.Enrollments.Any(e =>
                    e.PrimarySection != null && e.PrimarySection.ModuleId == moduleId.Value));
            }

            var ordered = query
                .OrderByDescending(s => s.RegistrationDate)
                .ThenByDescending(s => s.Id);

            int total;
            List<StudentSummaryRow> rows;
            var hasDerivedFilter = wantedPaymentStatus != null
                                   || !string.IsNullOrWhiteSpace(month)
                                   || wantedMonthStatus != null;
            if (!hasDerivedFilter)
            {
                total = await query.CountAsync();
                rows = await ProjectStudentSummaries(ordered
                        .Skip((page - 1) * limit)
                        .Take(limit))
                    .ToListAsync();
            }
            else
            {
                var candidateIds = await ordered.Select(s => s.Id).ToListAsync();
                var matchingIds = await FilterStudentIdsByDerivedAsync(
                    candidateIds, wantedPaymentStatus,
                    string.IsNullOrWhiteSpace(month) ? null : month.Trim(),
                    wantedMonthStatus, courseId, intakeId, moduleId);
                total = matchingIds.Count;
                var pageIds = matchingIds.Skip((page - 1) * limit).Take(limit).ToList();
                rows = pageIds.Count == 0
                    ? new List<StudentSummaryRow>()
                    : await ProjectStudentSummaries(_db.Students.AsNoTracking()
                            .Where(s => pageIds.Contains(s.Id)))
                        .ToListAsync();
                var orderById = pageIds
                    .Select((id, index) => (id, index))
                    .ToDictionary(x => x.id, x => x.index);
                rows = rows.OrderBy(r => orderById[r.Id]).ToList();
            }

            await ApplyLatestSectionLabelsAsync(rows);
            var branchNames = await _branchScope.BranchNamesAsync();
            return Ok(new
            {
                data = rows.Select(row => MapStudentSummary(row, branchNames)).ToList(),
                total,
                page,
                totalPages = total == 0 ? 0 : (int)Math.Ceiling(total / (double)limit),
                limit
            });
        }

        // Month filters use the allocated fee balances shown in Monthly Tracking.
        // A receipt's fee month is a tag and may cover more than one month.
        private async Task<List<int>> FilterStudentIdsByDerivedAsync(
            List<int> candidateIds,
            string? wantedPaymentStatus,
            string? month,
            string? wantedMonthStatus,
            int? courseId,
            int? intakeId,
            int? moduleId)
        {
            if (candidateIds.Count == 0) return new List<int>();

            var enrollmentRows = await _db.Enrollments.AsNoTracking()
                .Where(e => candidateIds.Contains(e.StudentId))
                .Select(e => new { e.Id, e.StudentId })
                .ToListAsync();
            var ledgers = await _monthlyLedger.BuildManyAsync(
                enrollmentRows.Select(e => e.Id).ToList());

            var dueByStudent = ledgers
                .GroupBy(l => l.StudentId)
                .ToDictionary(g => g.Key, g => g.Sum(l => l.DueNowAmount));
            var paidByStudent = ledgers
                .GroupBy(l => l.StudentId)
                .ToDictionary(g => g.Key, g => g.Sum(l => l.TotalPaid));

            var effectiveMonth = month ?? (wantedMonthStatus != null
                ? DateTime.UtcNow.AddHours(3).ToString("yyyy-MM", System.Globalization.CultureInfo.InvariantCulture)
                : null);
            var monthsByStudent = ledgers
                .Where(l => (!courseId.HasValue || l.CourseId == courseId.Value)
                            && (!intakeId.HasValue || l.IntakeId == intakeId.Value)
                            && (!moduleId.HasValue || l.ModuleId == moduleId.Value))
                .SelectMany(l => l.Months.Where(m => m.Month == effectiveMonth)
                    .Select(m => new { l.StudentId, m.Status }))
                .GroupBy(m => m.StudentId)
                .ToDictionary(group => group.Key, group =>
                    group.All(m => m.Status == "Paid") ? "paid" :
                    group.Any(m => m.Status == "Missing" || m.Status == "Partial") ? "missing" : "upcoming");

            return candidateIds.Where(id =>
            {
                if (wantedPaymentStatus != null)
                {
                    var due = dueByStudent.TryGetValue(id, out var d) ? d : 0m;
                    var paid = paidByStudent.TryGetValue(id, out var p) ? p : 0m;
                    // "Overdue" is listed in the UI but never derived,
                    // matching the old client filter: it matches nobody.
                    if (PaymentStatus(due, paid) != wantedPaymentStatus)
                        return false;
                }
                if (effectiveMonth != null)
                {
                    if (!monthsByStudent.TryGetValue(id, out var monthState)
                        || (wantedMonthStatus != null && monthState != wantedMonthStatus))
                        return false;
                }
                return true;
            }).ToList();
        }

        private static IQueryable<StudentSummaryRow> ProjectStudentSummaries(
            IQueryable<Student> query) =>
            query.Select(s => new StudentSummaryRow
            {
                Id = s.Id,
                StudentId = s.StudentId,
                FullName = s.FullName,
                Gender = s.Gender,
                Phone = s.Phone,
                City = s.City,
                RegistrationDate = s.RegistrationDate,
                Status = s.Status,
                PhotoUrl = s.PhotoUrl,
                CreatedAt = s.CreatedAt,
                BranchId = s.BranchId,
                OriginalBranchId = s.OriginalBranchId,
                ActiveEnrollmentsCount = s.Enrollments.Count(e => e.Status == "Active"),
                TotalEnrollmentsCount = s.Enrollments.Count,
                TotalFeesPaid = s.Enrollments
                    .SelectMany(e => e.Payments)
                    .Where(p => !p.IsVoided)
                    .Sum(p => p.Amount),
                LatestCourse = s.Enrollments
                    .OrderByDescending(e => e.StartDate)
                    .ThenByDescending(e => e.Id)
                    .Select(e => e.Course != null ? e.Course.Name : "")
                    .FirstOrDefault(),
                LatestIntake = s.Enrollments
                    .OrderByDescending(e => e.StartDate)
                    .ThenByDescending(e => e.Id)
                    .Select(e => e.Intake != null ? e.Intake.Name : "")
                    .FirstOrDefault()
            });

        [HttpGet("{id}")]
        public async Task<IActionResult> GetStudentById(int id)
        {
            var scope = await _branchScope.GetAsync(User);
            var student = await BuildStudentDtoAsync(id, scope);
            if (student == null)
                return NotFound(new { message = $"Student with ID #{id} not found." });

            return Ok(student);
        }

        [HttpGet("{id}/profile")]
        public async Task<IActionResult> GetStudentProfile(int id)
        {
            var student = await _db.Students
                .AsNoTrackingWithIdentityResolution()
                .AsSplitQuery()
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.Course)
                        .ThenInclude(c => c!.Category)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.Intake)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.PrimarySection)
                        .ThenInclude(sec => sec!.Room)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.PrimarySection)
                        .ThenInclude(sec => sec!.Instructor)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.PrimarySection)
                        .ThenInclude(sec => sec!.Module)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.PrimarySection)
                        .ThenInclude(sec => sec!.Schedules)
                            .ThenInclude(sch => sch.TimeSlot)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.PrimarySection)
                        .ThenInclude(sec => sec!.Schedules)
                            .ThenInclude(sch => sch.Room)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.PrimarySection)
                        .ThenInclude(sec => sec!.Schedules)
                            .ThenInclude(sch => sch.Instructor)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.EnrollmentSections)
                        .ThenInclude(es => es.ClassSection)
                            .ThenInclude(cs => cs!.Room)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.EnrollmentSections)
                        .ThenInclude(es => es.ClassSection)
                            .ThenInclude(cs => cs!.Instructor)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.EnrollmentSections)
                        .ThenInclude(es => es.ClassSection)
                            .ThenInclude(cs => cs!.Schedules)
                                .ThenInclude(sch => sch.TimeSlot)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.EnrollmentSections)
                        .ThenInclude(es => es.ClassSection)
                            .ThenInclude(cs => cs!.Schedules)
                                .ThenInclude(sch => sch.Room)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.EnrollmentSections)
                        .ThenInclude(es => es.ClassSection)
                            .ThenInclude(cs => cs!.Schedules)
                                .ThenInclude(sch => sch.Instructor)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.Payments)
                .Include(s => s.ExamResults)
                    .ThenInclude(r => r.Exam)
                        .ThenInclude(ex => ex!.Module)
                .Include(s => s.ExamResults)
                    .ThenInclude(r => r.Exam)
                        .ThenInclude(ex => ex!.Course)
                .Include(s => s.Certificates)
                    .ThenInclude(c => c.Course)
                .FirstOrDefaultAsync(s => s.Id == id);

            var scope = await _branchScope.GetAsync(User);
            if (student == null || !scope.CanAccess(student.BranchId))
                return NotFound(new { message = $"Student #{id} not found." });

            var branchNames = await _branchScope.BranchNamesAsync();
            string? BranchNameOf(int? branchId) =>
                branchId.HasValue && branchNames.TryGetValue(branchId.Value, out var n) ? n : null;
            var ledgers = (await _monthlyLedger.BuildManyAsync(
                    student.Enrollments.Select(e => e.Id).ToList()))
                .ToDictionary(l => l.EnrollmentId);
            var courseNameByEnrollment = student.Enrollments
                .ToDictionary(e => e.Id, e => e.Course?.Name ?? "");

            var lifetimeEnrollments = student.Enrollments
                .OrderByDescending(e => e.StartDate)
                .ThenByDescending(e => e.Id)
                .Select(e =>
                {
                    var totalPaid = e.Payments.Where(p => !p.IsVoided).Sum(p => p.Amount);
                    ledgers.TryGetValue(e.Id, out var enrollmentLedger);

                    var scheduleRows = new List<(ClassSection Section, ClassSchedule Schedule)>();
                    if (e.PrimarySection != null)
                    {
                        foreach (var schedule in e.PrimarySection.Schedules)
                            scheduleRows.Add((e.PrimarySection, schedule));
                    }

                    foreach (var enrollmentSection in e.EnrollmentSections)
                    {
                        if (enrollmentSection.ClassSection == null) continue;
                        foreach (var schedule in enrollmentSection.ClassSection.Schedules)
                            scheduleRows.Add((enrollmentSection.ClassSection, schedule));
                    }

                    var schedules = scheduleRows
                        .GroupBy(x => new { SectionId = x.Section.Id, x.Schedule.DayOfWeek, x.Schedule.TimeSlotId })
                        .Select(g => g.First())
                        .OrderBy(x =>
                        {
                            var dayIndex = Array.IndexOf(DayOrder, x.Schedule.DayOfWeek);
                            return dayIndex < 0 ? DayOrder.Length : dayIndex;
                        })
                        .ThenBy(x => x.Schedule.TimeSlot != null ? x.Schedule.TimeSlot.StartTime : TimeSpan.Zero)
                        .Select(x => new
                        {
                            SectionId = x.Section.Id,
                            x.Schedule.DayOfWeek,
                            x.Schedule.TimeSlotId,
                            TimeSlot = x.Schedule.TimeSlot?.Name ?? "",
                            StartTime = x.Schedule.TimeSlot != null
                                ? x.Schedule.TimeSlot.StartTime.ToString(@"hh\:mm")
                                : "",
                            EndTime = x.Schedule.TimeSlot != null
                                ? x.Schedule.TimeSlot.EndTime.ToString(@"hh\:mm")
                                : "",
                            RoomId = x.Schedule.RoomId ?? x.Section.RoomId,
                            Room = x.Schedule.Room?.Name ?? x.Section.Room?.Name ?? "",
                            InstructorId = x.Schedule.InstructorId ?? x.Section.InstructorId,
                            Instructor = x.Schedule.Instructor?.Name ?? x.Section.Instructor?.Name ?? "",
                            Section = x.Section.SectionName
                        })
                        .ToList();

                    return new
                    {
                        e.Id,
                        e.CourseId,
                        CourseName = e.Course?.Name ?? "",
                        CategoryName = e.Course?.Category?.Name ?? "",
                        e.IntakeId,
                        IntakeName = e.Intake?.Name ?? "",
                        e.PrimarySectionId,
                        PrimarySectionName = e.PrimarySection?.SectionName ?? "Unassigned",
                        PrimarySectionLabel = SectionLabels.PrimarySectionLabel(e.PrimarySection),
                        ClassTimeLabel = SectionLabels.ClassTimeLabel(e.PrimarySection),
                        ModuleId = e.PrimarySection?.ModuleId,
                        ModuleName = SectionLabels.ModuleName(e.PrimarySection),
                        e.ScheduleType,
                        e.StartDate,
                        e.ExpectedEndDate,
                        e.CompletedAt,
                        e.Discount,
                        TotalPaid = totalPaid,
                        PaidSoFar = totalPaid,
                        DueNowAmount = enrollmentLedger?.DueNowAmount ?? 0m,
                        MissingMonthsDue = enrollmentLedger?.MissingMonthsDue ?? 0m,
                        UpToDate = enrollmentLedger?.UpToDate ?? true,
                        AllStagesPaid = enrollmentLedger?.AllStagesPaid ?? false,
                        CurrentStageLabel = enrollmentLedger?.CurrentStageLabel ?? "",
                        CurrentStageDue = enrollmentLedger?.CurrentStageDue ?? 0m,
                        PaidStages = enrollmentLedger?.PaidStages ?? 0,
                        TotalStages = enrollmentLedger?.TotalStages ?? 0,
                        PaymentStatus = enrollmentLedger?.PaymentStatus ?? "Unpaid",
                        e.Status,
                        BranchId = e.BranchId ?? student.BranchId,
                        BranchName = BranchNameOf(e.BranchId ?? student.BranchId),
                        MonthlyLedger = ledgers.TryGetValue(e.Id, out var ledger) ? ledger : null,
                        Schedules = schedules,
                        Payments = e.Payments
                            .OrderByDescending(p => p.PaymentDate)
                            .ThenByDescending(p => p.Id)
                            .Select(p => new
                            {
                                p.Id,
                                p.ReceiptNumber,
                                p.Amount,
                                p.PaymentDate,
                                p.PaymentMethod,
                                p.RecordedBy,
                                p.Notes,
                                p.IsVoided,
                                p.VoidReason,
                                p.VoidedAt,
                                p.VoidedBy,
                                CourseName = courseNameByEnrollment.TryGetValue(e.Id, out var cn) ? cn : "",
                                FeeMonth = p.FeeMonth ?? "",
                                p.ApplyToFeeMonth,
                                BranchId = p.BranchId ?? student.BranchId,
                                BranchName = BranchNameOf(p.BranchId ?? student.BranchId)
                            })
                            .ToList()
                    };
                })
                .ToList();

            var examHistory = student.ExamResults
                .OrderByDescending(r => r.GradedAt)
                .ThenByDescending(r => r.Id)
                .Select(r => new
                {
                    r.Id,
                    r.ExamId,
                    r.EnrollmentId,
                    ExamTitle = r.Exam?.Title ?? "",
                    CourseId = r.Exam?.CourseId,
                    CourseName = r.Exam?.Course?.Name ?? "",
                    ModuleId = r.Exam?.ModuleId,
                    ModuleName = !string.IsNullOrWhiteSpace(r.Exam?.ComponentName) ? r.Exam.ComponentName : (r.Exam?.Module?.Name ?? ""),
                    r.MarksObtained,
                    r.MaxMarks,
                    r.Percentage,
                    r.Grade,
                    r.IsPass,
                    r.IsAbsent,
                    r.Remarks,
                    r.GradedAt
                })
                .ToList();

            var certificates = student.Certificates
                .OrderByDescending(c => c.IssueDate)
                .ThenByDescending(c => c.Id)
                .Select(c => new
                {
                    c.Id,
                    c.CertificateNumber,
                    c.EnrollmentId,
                    c.CourseId,
                    CourseName = c.Course?.Name ?? "",
                    c.IntakeId,
                    c.IssueDate,
                    c.Classification,
                    c.CertificateFeePaid,
                    c.IsRevoked,
                    c.RevokedAt,
                    c.RevokeReason,
                    c.Notes
                })
                .ToList();

            var totalPaidSoFar = student.Enrollments
                .SelectMany(e => e.Payments)
                .Where(p => !p.IsVoided)
                .Sum(p => p.Amount);
            var dueNowTotal = ledgers.Values.Sum(l => l.DueNowAmount);
            var profilePaymentStatus = dueNowTotal <= 0m ? "Paid"
                : totalPaidSoFar > 0m ? "Partial" : "Unpaid";
            return Ok(new
            {
                BranchId = student.BranchId,
                BranchName = BranchNameOf(student.BranchId),
                OriginalBranchId = student.OriginalBranchId,
                OriginalBranchName = BranchNameOf(student.OriginalBranchId),
                PaymentStatus = profilePaymentStatus,
                Student = new
                {
                    student.Id,
                    student.StudentId,
                    student.FullName,
                    student.Gender,
                    student.Phone,
                    student.City,
                    student.RegistrationDate,
                    student.Status,
                    PaymentStatus = profilePaymentStatus,
                    student.PhotoUrl,
                    student.CreatedAt,
                    student.BranchId,
                    BranchName = BranchNameOf(student.BranchId),
                    student.OriginalBranchId,
                    OriginalBranchName = BranchNameOf(student.OriginalBranchId)
                },
                FinancialSummary = new
                {
                    TotalPaid = totalPaidSoFar,
                    PaidSoFar = totalPaidSoFar,
                    DueNowAmount = dueNowTotal,
                    MissingMonthsDue = dueNowTotal,
                    UpToDate = dueNowTotal <= 0m,
                    Status = profilePaymentStatus,
                    PaymentStatus = profilePaymentStatus
                },
                Enrollments = lifetimeEnrollments,
                ExamResults = examHistory,
                Certificates = certificates
            });
        }

        [Authorize(Roles = "Manager,Cashier")]
        [HttpPost]
        public async Task<IActionResult> CreateStudent([FromBody] CreateStudentRequest request)
        {
            if (request == null)
                return BadRequest(new { message = "Student details are required." });

            var (input, error) = ValidateStudent(request);
            if (error != null || input == null)
                return BadRequest(new { message = error ?? "Invalid student details." });

            // Branch is required at registration: branch users always
            // register into their own branch; the Manager uses the
            // supplied branch, defaulting to the first branch.
            var scope = await _branchScope.GetAsync(User);
            int? branchId;
            if (!scope.IsManager)
            {
                branchId = scope.BranchId;
            }
            else if (request.BranchId.HasValue)
            {
                if (!await _branchScope.BranchExistsAsync(request.BranchId.Value))
                    return BadRequest(new { message = "Branch does not exist." });
                branchId = request.BranchId;
            }
            else
            {
                branchId = await _branchScope.FirstBranchIdAsync();
            }
            input = input with { BranchId = branchId };

            if (!string.IsNullOrWhiteSpace(input.StudentCode))
            {
                var code = input.StudentCode;
                if (await StudentCodeExistsAsync(code, null))
                    return Conflict(new { message = $"Student ID '{code}' already exists." });

                var explicitStudent = BuildStudent(input, code);
                _db.Students.Add(explicitStudent);
                try
                {
                    await _db.SaveChangesAsync();
                }
                catch (DbUpdateException)
                {
                    _db.ChangeTracker.Clear();
                    if (await StudentCodeExistsAsync(code, null))
                        return Conflict(new { message = $"Student ID '{code}' already exists." });
                    throw;
                }

                var created = await BuildStudentDtoAsync(explicitStudent.Id);
                return CreatedAtAction(nameof(GetStudentById), new { id = explicitStudent.Id }, created);
            }

            // Auto-generated codes: insert under a unique placeholder inside a
            // transaction, then derive the permanent code from the database ID.
            // Concurrent creates therefore cannot pick the same code.
            for (var attempt = 0; attempt < 5; attempt++)
            {
                var placeholder = "TMP-" + Guid.NewGuid().ToString("N").Substring(0, 26);
                var student = BuildStudent(input, placeholder);

                await using var transaction = await _db.Database.BeginTransactionAsync();
                try
                {
                    _db.Students.Add(student);
                    await _db.SaveChangesAsync();

                    var baseCode = $"TC-{student.Id + 100:D6}";
                    var candidate = baseCode;
                    var suffix = 2;
                    while (await StudentCodeExistsAsync(candidate, student.Id))
                    {
                        candidate = $"{baseCode}-{suffix}";
                        suffix++;
                    }

                    student.StudentId = candidate;
                    await _db.SaveChangesAsync();
                    await transaction.CommitAsync();

                    var created = await BuildStudentDtoAsync(student.Id);
                    return CreatedAtAction(nameof(GetStudentById), new { id = student.Id }, created);
                }
                catch (DbUpdateException)
                {
                    await transaction.RollbackAsync();
                    _db.ChangeTracker.Clear();
                    if (attempt == 4)
                    {
                        return Conflict(new
                        {
                            message = "Could not generate a unique student ID. Please try again."
                        });
                    }
                }
            }

            return Conflict(new { message = "Could not generate a unique student ID. Please try again." });
        }

        [Authorize(Roles = "Manager,Cashier")]
        [HttpPut("{id}")]
        public async Task<IActionResult> UpdateStudent(int id, [FromBody] CreateStudentRequest request)
        {
            if (request == null)
                return BadRequest(new { message = "Student details are required." });

            var student = await _db.Students.FirstOrDefaultAsync(s => s.Id == id);
            var scope = await _branchScope.GetAsync(User);
            if (student == null || !scope.CanAccess(student.BranchId))
                return NotFound(new { message = $"Student #{id} not found." });

            var (input, error) = ValidateStudent(request);
            if (error != null || input == null)
                return BadRequest(new { message = error ?? "Invalid student details." });

            // A blank code on update keeps the existing permanent code; a
            // supplied code is a deliberate change and must stay unique.
            var newCode = string.IsNullOrWhiteSpace(input.StudentCode)
                ? student.StudentId
                : input.StudentCode;
            if (await StudentCodeExistsAsync(newCode, id))
                return Conflict(new { message = $"Student ID '{newCode}' already exists." });

            student.StudentId = newCode;
            student.FullName = input.FullName;
            student.Gender = input.Gender;
            student.Phone = input.Phone;
            student.City = input.City;
            student.PhotoUrl = input.PhotoUrl;
            student.Status = input.Status;
            // Branch changes go through transfer-branch so history is
            // recorded; only fill a missing branch here.
            if (!student.BranchId.HasValue)
            {
                student.BranchId = scope.IsManager
                    ? request.BranchId ?? await _branchScope.FirstBranchIdAsync()
                    : scope.BranchId;
                student.OriginalBranchId ??= student.BranchId;
            }

            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                _db.ChangeTracker.Clear();
                if (await StudentCodeExistsAsync(newCode, id))
                    return Conflict(new { message = $"Student ID '{newCode}' already exists." });
                throw;
            }

            return Ok(await BuildStudentDtoAsync(id));
        }


        // ------------------------------------------------------------------
        // One class per chunk. Preload matches once and return a result
        // for every row. Spreadsheet uploads match names within the
        // selected branch; existing API callers can still match phones.
        [Authorize(Roles = "Manager,Cashier")]
        [HttpPost("bulk-import")]
        public async Task<IActionResult> BulkImportStudents(
            [FromBody] BulkImportStudentsRequest request)
        {
            if (request == null || request.Rows == null || request.Rows.Count == 0)
                return BadRequest(new { message = "No student rows were sent." });
            if (request.Rows.Count > 1000)
                return BadRequest(new { message = "Send at most 1000 rows per request." });

            var scope = await _branchScope.GetAsync(User);

            // Branch: branch users import into their own branch only;
            // the Manager uses the chosen branch.
            int branchId;
            if (!scope.IsManager)
            {
                if (!scope.BranchId.HasValue)
                    return BadRequest(new { message = "Your account has no branch assigned." });
                if (request.BranchId != scope.BranchId.Value)
                    return NotFound(new { message = "Branch not found." });
                branchId = scope.BranchId.Value;
            }
            else
            {
                if (!await _branchScope.BranchExistsAsync(request.BranchId))
                    return BadRequest(new { message = "Branch does not exist." });
                branchId = request.BranchId;
            }

            var course = await _db.Courses
                .Include(c => c.Category)
                .FirstOrDefaultAsync(c => c.Id == request.CourseId);
            if (course == null || !scope.CanAccess(course.BranchId, allowShared: true))
                return BadRequest(new { message = "Course does not exist." });
            if (!course.IsActive)
                return BadRequest(new { message = $"Course '{course.Name}' is inactive and cannot take enrollments." });
            if (course.BranchId.HasValue && course.BranchId.Value != branchId)
                return BadRequest(new { message = $"Course '{course.Name}' belongs to a different branch." });

            var intake = await _db.Intakes.FirstOrDefaultAsync(i => i.Id == request.IntakeId);
            if (intake == null || !scope.CanAccess(intake.BranchId, allowShared: true))
                return BadRequest(new { message = "Batch does not exist." });
            if (intake.BranchId.HasValue && intake.BranchId.Value != branchId)
                return BadRequest(new { message = $"Batch '{intake.Name}' belongs to a different branch." });
            if (!intake.RegistrationOpen)
                return BadRequest(new { message = $"Registration is closed for batch '{intake.Name}'. Open registration or choose another batch." });

            CurriculumModule? module = null;
            if (request.ModuleId.HasValue)
            {
                module = await _db.CurriculumModules
                    .FirstOrDefaultAsync(m => m.Id == request.ModuleId.Value);
                if (module == null)
                    return BadRequest(new { message = "Component does not exist." });
                if (module.CourseId != course.Id)
                    return BadRequest(new { message = $"Component '{module.Name}' belongs to a different course." });
                if (!module.IsActive)
                    return BadRequest(new { message = $"Component '{module.Name}' is inactive and cannot take enrollments." });
            }
            else if (await _db.CurriculumModules.AnyAsync(m => m.CourseId == course.Id && m.IsActive))
            {
                return BadRequest(new { message = "Choose a component for this course." });
            }

            var timeSlot = await _db.TimeSlots.FirstOrDefaultAsync(t => t.Id == request.TimeSlotId);
            if (timeSlot == null)
                return BadRequest(new { message = "Class time does not exist." });
            if (!timeSlot.IsActive)
                return BadRequest(new { message = $"Class time '{timeSlot.Name}' is inactive and cannot take enrollments." });

            // Fees exactly as enrollment creation: derived server-side
            // from the stage schedule (Diploma $15 stages + certificate
            // stage; Basic $10/$7 months + $25 certificate month).
            var (tuition, certificateFee) = await StageFeeSchedule.ResolveAsync(
                _db, course, intake.Id);

            var scheduleType = string.Equals(
                (course.DefaultScheduleType ?? "").Trim(), "Weekend",
                StringComparison.OrdinalIgnoreCase) ? "Weekend" : "Normal";
            var startDate = DateTime.SpecifyKind((request.StartDate ?? DateTime.UtcNow).Date, DateTimeKind.Utc);
            var expectedEndDate = startDate.AddMonths(Math.Max(1, course.DurationMonths));
            var recordedBy = CurrentUserName();
            if (string.IsNullOrWhiteSpace(recordedBy)) recordedBy = "Bulk import";
            var importId = (request.ImportId ?? "").Trim();
            if (importId.Length > 64) importId = importId.Substring(0, 64);

            await using var transaction = _db.Database.IsRelational()
                ? await _db.Database.BeginTransactionAsync()
                : null;
            // Imports into one branch must finish matching and saving before the next
            // import in that branch can check for the same student or section.
            if (_db.Database.IsNpgsql())
                await _db.Database.ExecuteSqlInterpolatedAsync(
                    $"SELECT 1 FROM \"Branches\" WHERE \"Id\" = {branchId} FOR UPDATE");

            string Identity(string? name, string? phone) => request.MatchByName
                ? BulkImportRules.NormalizeName(name)
                : BulkImportRules.NormalizePhone(phone);
            var identityLabel = request.MatchByName ? "Name" : "Phone";
            var conflictingNames = request.MatchByName
                ? request.Rows.GroupBy(row => BulkImportRules.NormalizeName(row.FullName))
                    .Where(group => group.Select(row => BulkImportRules.NormalizePhone(row.Phone))
                        .Where(phone => phone.Length >= 6).Distinct().Skip(1).Any())
                    .Select(group => group.Key).ToHashSet()
                : new HashSet<string>();

            // ---- Preload once per chunk (no per-row queries) ----
            var existingStudents = await _db.Students.AsNoTracking()
                .Where(s => request.MatchByName
                    ? s.BranchId == branchId || s.BranchId == null
                    : s.Phone != "")
                .Select(s => new ExistingStudentRow
                {
                    Id = s.Id, FullName = s.FullName, Phone = s.Phone,
                    Status = s.Status, BranchId = s.BranchId
                })
                .ToListAsync();
            var studentsByIdentity = existingStudents
                .GroupBy(s => Identity(s.FullName, s.Phone))
                .Where(g => g.Key.Length > 0)
                .ToDictionary(g => g.Key, g => g.ToList());

            var enrolledRows = await _db.Enrollments.AsNoTracking()
                .Where(e => e.CourseId == course.Id && e.IntakeId == intake.Id
                            && (e.Status == "Active" || e.Status == "Suspended"))
                .Select(e => new
                {
                    e.StudentId,
                    Phone = e.Student != null ? e.Student.Phone : ""
                })
                .ToListAsync();
            var enrolledStudentIds = enrolledRows.Select(e => e.StudentId).ToHashSet();
            var enrolledPhones = enrolledRows
                .Select(e => BulkImportRules.NormalizePhone(e.Phone))
                .Where(p => p.Length > 0)
                .ToHashSet();

            var takenStudentCodes = (await _db.Students.AsNoTracking()
                    .Select(s => s.StudentId).ToListAsync())
                .Select(c => c.Trim().ToLowerInvariant()).ToHashSet();

            var idempotencyKeys = importId.Length == 0
                ? new HashSet<string>()
                : (await _db.Payments.AsNoTracking()
                    .Where(p => p.IdempotencyKey != null
                                && p.IdempotencyKey.StartsWith("bulk:" + importId + ":"))
                    .Select(p => p.IdempotencyKey!)
                    .ToListAsync()).ToHashSet();

            // Sections for course + component + batch + branch at this
            // time, earliest first, with live active counts.
            var sections = await _db.ClassSections
                .Where(cs => cs.CourseId == course.Id
                             && cs.ModuleId == (module != null ? module.Id : (int?)null)
                             && cs.IntakeId == intake.Id
                             && cs.BranchId == branchId
                             && cs.Schedules.Any(sch => sch.TimeSlotId == timeSlot.Id))
                .OrderBy(cs => cs.Id)
                .ToListAsync();
            var dbSectionCounts = await ActiveSectionCountsAsync(
                sections.Select(s => s.Id).ToList());
            // Counted by object, not Id: sections created during this
            // chunk all carry temporary Id 0 until saved, and keying by
            // Id would merge their counts and overfill them.
            var sectionCounts = sections.ToDictionary(
                s => s, s => dbSectionCounts.TryGetValue(s.Id, out var c) ? c : 0);
            var takenSectionNames = (await _db.ClassSections.AsNoTracking()
                    .Where(cs => cs.CourseId == course.Id
                                 && cs.ModuleId == (module != null ? module.Id : (int?)null)
                                 && cs.IntakeId == intake.Id
                                 && cs.BranchId == branchId)
                    .Select(cs => cs.SectionName).ToListAsync())
                .Select(n => n.Trim().ToLowerInvariant()).ToHashSet();

            var results = new List<BulkRowResult>();
            var planned = new List<PlannedBulkRow>();
            var seenIdentities = new Dictionary<string, int>();
            var newSections = new List<ClassSection>();

            ClassSection AssignSection()
            {
                foreach (var candidate in sections)
                {
                    if (!string.Equals((candidate.Status ?? "").Trim(), "Active",
                            StringComparison.OrdinalIgnoreCase))
                        continue;
                    var count = sectionCounts.TryGetValue(candidate, out var c) ? c : 0;
                    if (count < candidate.MaxCapacity)
                    {
                        sectionCounts[candidate] = count + 1;
                        return candidate;
                    }
                }
                // Every matching section is full (or none exists): a new
                // section at the same time, capacity 30 like Register.
                var baseName = $"{module?.Name ?? course.Name} · {SectionLabels.FormatTime(timeSlot.StartTime)}";
                var name = baseName;
                for (var i = 2; takenSectionNames.Contains(name.Trim().ToLowerInvariant()); i++)
                    name = $"{baseName} ({i})";
                if (name.Length > 80) name = name.Substring(0, 80).TrimEnd();
                takenSectionNames.Add(name.Trim().ToLowerInvariant());
                var section = new ClassSection
                {
                    SectionName = name,
                    CourseId = course.Id,
                    ModuleId = module?.Id,
                    IntakeId = intake.Id,
                    MaxCapacity = 30,
                    Status = "Active",
                    CreatedAt = DateTime.UtcNow,
                    BranchId = branchId
                };
                var days = scheduleType == "Weekend"
                    ? new List<string> { "Thursday", "Friday" }
                    : SectionLabels.ParseDefaultDays(course.Category?.DefaultDays);
                foreach (var day in days)
                {
                    section.Schedules.Add(new ClassSchedule
                    {
                        DayOfWeek = day,
                        TimeSlotId = timeSlot.Id
                    });
                }
                _db.ClassSections.Add(section);
                sections.Add(section);
                newSections.Add(section);
                sectionCounts[section] = 1;
                return section;
            }

            // ---- Validate + plan every row ----
            foreach (var row in request.Rows)
            {
                var result = new BulkRowResult
                {
                    RowIndex = row.RowIndex,
                    FullName = (row.FullName ?? "").Trim(),
                    Phone = (row.Phone ?? "").Trim()
                };
                results.Add(result);

                string? Fail(string reason) { result.Status = "failed"; result.Reason = reason; return reason; }
                string? Skip(string reason) { result.Status = "skipped"; result.Reason = reason; return reason; }

                var name = result.FullName;
                if (name.Length == 0) { Fail("Full name is missing."); continue; }
                if (name.Length > 120) { Fail("Full name must be 120 characters or fewer."); continue; }
                if (result.Phone.Length == 0) { Fail("Phone is missing."); continue; }
                if (result.Phone.Length > 30) { Fail("Phone must be 30 characters or fewer."); continue; }
                var normalizedPhone = BulkImportRules.NormalizePhone(result.Phone);
                if (normalizedPhone.Length < 6) { Fail("Phone number looks too short."); continue; }

                var gender = BulkImportRules.CanonicalGender(row.Gender);
                if (gender == null) { Fail("Gender must be Male or Female when provided."); continue; }

                var discount = Money(row.Discount ?? 0m);
                var firstPayment = Money(row.FirstPayment ?? 0m);
                if ((row.Discount ?? 0m) < 0 || (row.FirstPayment ?? 0m) < 0)
                { Fail("First payment and discount cannot be negative."); continue; }
                if (!BulkImportRules.HasAtMostTwoDecimals(row.Discount ?? 0m) ||
                    !BulkImportRules.HasAtMostTwoDecimals(row.FirstPayment ?? 0m))
                { Fail("Amounts must have at most two decimal places."); continue; }
                if (discount > tuition + certificateFee)
                { Fail("Discount cannot exceed the stage fees for this course."); continue; }
                var totalExpected = Money(tuition + certificateFee - discount);
                if (firstPayment > totalExpected)
                { Fail("First payment is more than the unpaid stages. Overpayments are not accepted."); continue; }
                var method = BulkImportRules.CanonicalMethod(row.PaymentMethod);
                if (method == null)
                { Fail($"Payment method '{(row.PaymentMethod ?? "").Trim()}' is not known. Use Cash, Zaad, E-Dahab, Bank Transfer, Card or Other."); continue; }

                var idempotencyKey = importId.Length == 0
                    ? null
                    : $"bulk:{importId}:{row.RowIndex}";
                if (idempotencyKey != null && idempotencyKeys.Contains(idempotencyKey))
                { Skip("Already imported from this file."); continue; }

                var identity = Identity(name, result.Phone);
                if (conflictingNames.Contains(identity))
                { Fail("This name appears with different phone numbers. Review these rows."); continue; }
                if (seenIdentities.TryGetValue(identity, out var firstRow))
                { Skip($"Duplicate {identityLabel.ToLowerInvariant()} in file (first on row {firstRow})."); continue; }
                seenIdentities[identity] = row.RowIndex;

                if (!request.MatchByName && enrolledPhones.Contains(normalizedPhone))
                { Skip($"Phone already enrolled in {course.Name} for {intake.Name}."); continue; }

                ExistingStudentRow? existing = null;
                if (studentsByIdentity.TryGetValue(identity, out var matches))
                {
                    if (request.MatchByName)
                    {
                        if (matches.Count != 1)
                        { Fail("This name matches multiple students in this branch. Review the student records."); continue; }
                        existing = matches[0];
                        var savedPhone = BulkImportRules.NormalizePhone(existing.Phone);
                        if (savedPhone.Length > 0 && savedPhone != normalizedPhone)
                        { Fail("This name already exists with a different phone. Review the student record."); continue; }
                    }
                    else
                    {
                        existing = matches.FirstOrDefault(m =>
                            string.Equals(m.FullName.Trim(), name, StringComparison.OrdinalIgnoreCase))
                            ?? (matches.Count == 1 ? matches[0] : null);
                        if (existing == null)
                        { Fail($"Phone matches {matches.Count} existing students. Register this student manually."); continue; }
                    }
                    if (enrolledStudentIds.Contains(existing.Id))
                    { Skip($"Already enrolled in {course.Name} for {intake.Name}."); continue; }
                    if (existing.BranchId.HasValue && existing.BranchId.Value != branchId)
                    { Fail("Phone belongs to a student in another branch. Ask the Manager to transfer or register manually."); continue; }
                    if (!string.Equals((existing.Status ?? "").Trim(), "Active",
                            StringComparison.OrdinalIgnoreCase))
                    { Fail($"Existing student is not active (status: {existing.Status}) and cannot be enrolled."); continue; }
                }

                planned.Add(new PlannedBulkRow
                {
                    Result = result,
                    FullName = name,
                    Phone = result.Phone,
                    Gender = gender,
                    Discount = discount,
                    FirstPayment = firstPayment,
                    PaymentDate = row.PaymentDate,
                    Method = method,
                    InternalStageTotal = totalExpected,
                    IdempotencyKey = idempotencyKey,
                    ExistingStudentId = existing?.Id,
                    Section = AssignSection()
                });
            }

            // ---- Persist: sections, conflict checks, batched inserts ----
            try
            {
                if (newSections.Count > 0)
                    await _db.SaveChangesAsync();

                // Timetable conflicts only possible for reused students.
                foreach (var plan in planned.Where(p => p.ExistingStudentId.HasValue).ToList())
                {
                    var conflict = await _conflictService
                        .CheckStudentEnrollmentConflictAsync(
                            plan.ExistingStudentId!.Value, plan.Section.Id);
                    if (conflict.HasConflict)
                    {
                        plan.Result.Status = "failed";
                        plan.Result.Reason = conflict.Message;
                        planned.Remove(plan);
                    }
                }

                var now = DateTime.UtcNow;
                foreach (var plan in planned.Where(p => !p.ExistingStudentId.HasValue))
                {
                    plan.NewStudent = new Student
                    {
                        // Unique placeholder; permanent TC code derives
                        // from the database Id after insert (as Register).
                        StudentId = "TMP-" + Guid.NewGuid().ToString("N").Substring(0, 26),
                        FullName = plan.FullName,
                        Gender = plan.Gender,
                        Phone = plan.Phone,
                        City = "Hargeisa",
                        PhotoUrl = "",
                        Status = "Active",
                        RegistrationDate = now,
                        CreatedAt = now,
                        BranchId = branchId,
                        OriginalBranchId = branchId
                    };
                    _db.Students.Add(plan.NewStudent);
                }
                if (planned.Any(p => p.NewStudent != null))
                    await _db.SaveChangesAsync();

                foreach (var plan in planned.Where(p => p.NewStudent != null))
                {
                    var baseCode = $"TC-{plan.NewStudent!.Id + 100:D6}";
                    var candidate = baseCode;
                    for (var suffix = 2;
                         takenStudentCodes.Contains(candidate.ToLowerInvariant()); suffix++)
                        candidate = $"{baseCode}-{suffix}";
                    plan.NewStudent.StudentId = candidate;
                    takenStudentCodes.Add(candidate.ToLowerInvariant());
                    plan.Result.StudentCode = candidate;
                }
                if (planned.Any(p => p.NewStudent != null))
                    await _db.SaveChangesAsync();

                foreach (var plan in planned)
                {
                    var studentId = plan.ExistingStudentId ?? plan.NewStudent!.Id;
                    plan.Enrollment = new Enrollment
                    {
                        StudentId = studentId,
                        CourseId = course.Id,
                        IntakeId = intake.Id,
                        PrimarySectionId = plan.Section.Id,
                        ScheduleType = scheduleType,
                        StartDate = startDate,
                        ExpectedEndDate = expectedEndDate,
                        UsesNineMonthDiplomaPlan = StageFeeSchedule.IsDiploma(course),
                        TuitionFee = tuition,
                        Discount = plan.Discount,
                        CertificateFee = certificateFee,
                        TotalExpectedAmount = plan.InternalStageTotal,
                        Status = "Active",
                        CompletedAt = null,
                        CreatedAt = now,
                        BranchId = branchId
                    };
                    _db.Enrollments.Add(plan.Enrollment);
                }
                if (planned.Count > 0)
                    await _db.SaveChangesAsync();

                foreach (var plan in planned)
                {
                    _db.EnrollmentSections.Add(new EnrollmentSection
                    {
                        EnrollmentId = plan.Enrollment!.Id,
                        ClassSectionId = plan.Section.Id,
                        EnrolledAt = now
                    });
                    if (plan.FirstPayment > 0)
                    {
                        plan.Payment = new Payment
                        {
                            ReceiptNumber = "TMP-" + Guid.NewGuid().ToString("N"),
                            StudentId = plan.Enrollment.StudentId,
                            EnrollmentId = plan.Enrollment.Id,
                            Amount = plan.FirstPayment,
                            PaymentDate = plan.PaymentDate?.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc) ?? now,
                            PaymentMethod = plan.Method,
                            RecordedBy = recordedBy,
                            Notes = "Bulk upload first payment",
                            PreviousBalance = plan.InternalStageTotal,
                            RemainingBalance = plan.InternalStageTotal - plan.FirstPayment,
                            IdempotencyKey = plan.IdempotencyKey,
                            BranchId = branchId,
                            // First fee stage month, as the ledger resolves.
                            FeeMonth = startDate.ToString("yyyy-MM",
                                System.Globalization.CultureInfo.InvariantCulture),
                            CreatedAt = now
                        };
                        _db.Payments.Add(plan.Payment);
                    }
                    plan.Result.Status = "created";
                    plan.Result.Reason = plan.ExistingStudentId.HasValue
                        ? "Existing student enrolled."
                        : "Student created and enrolled.";
                }
                if (planned.Count > 0)
                    await _db.SaveChangesAsync();

                var payments = planned.Where(p => p.Payment != null)
                    .Select(p => p.Payment!).ToList();
                if (payments.Count > 0)
                {
                    var candidates = payments
                        .Select(p => $"REC-{now.Year}-{p.Id:D5}").ToList();
                    var takenReceipts = (await _db.Payments.AsNoTracking()
                            .Where(p => candidates.Contains(p.ReceiptNumber))
                            .Select(p => p.ReceiptNumber).ToListAsync())
                        .Select(r => r.ToLowerInvariant()).ToHashSet();
                    foreach (var payment in payments)
                    {
                        var baseReceipt = $"REC-{now.Year}-{payment.Id:D5}";
                        var candidate = baseReceipt;
                        for (var suffix = 2;
                             takenReceipts.Contains(candidate.ToLowerInvariant()); suffix++)
                            candidate = $"{baseReceipt}-{suffix}";
                        payment.ReceiptNumber = candidate;
                        takenReceipts.Add(candidate.ToLowerInvariant());
                    }
                    await _db.SaveChangesAsync();
                }

                if (transaction != null) await transaction.CommitAsync();
            }
            catch
            {
                if (transaction != null) await transaction.RollbackAsync();
                _db.ChangeTracker.Clear();
                throw;
            }

            return Ok(new
            {
                created = results.Count(r => r.Status == "created"),
                skipped = results.Count(r => r.Status == "skipped"),
                failed = results.Count(r => r.Status == "failed"),
                sectionsUsed = planned.Select(p => p.Section.Id).Distinct().ToList(),
                results = results.Select(r => new
                {
                    r.RowIndex,
                    r.Status,
                    r.Reason,
                    r.StudentCode,
                    r.FullName,
                    r.Phone
                }).ToList()
            });
        }

        private static decimal Money(decimal value) =>
            Math.Round(value, 2, MidpointRounding.AwayFromZero);

        private async Task<Dictionary<int, int>> ActiveSectionCountsAsync(
            List<int> sectionIds)
        {
            var counts = sectionIds.ToDictionary(id => id, _ => new HashSet<int>());
            if (sectionIds.Count == 0)
                return counts.ToDictionary(kv => kv.Key, kv => 0);
            var linked = await _db.EnrollmentSections.AsNoTracking()
                .Where(es => sectionIds.Contains(es.ClassSectionId)
                             && es.Enrollment != null && es.Enrollment.Status == "Active")
                .Select(es => new { es.ClassSectionId, es.EnrollmentId })
                .ToListAsync();
            foreach (var row in linked) counts[row.ClassSectionId].Add(row.EnrollmentId);
            var primary = await _db.Enrollments.AsNoTracking()
                .Where(e => e.PrimarySectionId.HasValue
                            && sectionIds.Contains(e.PrimarySectionId.Value)
                            && e.Status == "Active")
                .Select(e => new { SectionId = e.PrimarySectionId!.Value, e.Id })
                .ToListAsync();
            foreach (var row in primary) counts[row.SectionId].Add(row.Id);
            return counts.ToDictionary(kv => kv.Key, kv => kv.Value.Count);
        }

        private sealed class ExistingStudentRow
        {
            public int Id { get; set; }
            public string FullName { get; set; } = "";
            public string Phone { get; set; } = "";
            public string Status { get; set; } = "";
            public int? BranchId { get; set; }
        }

        private sealed class BulkRowResult
        {
            public int RowIndex { get; set; }
            public string Status { get; set; } = "failed";
            public string Reason { get; set; } = "";
            public string StudentCode { get; set; } = "";
            public string FullName { get; set; } = "";
            public string Phone { get; set; } = "";
        }

        private sealed class PlannedBulkRow
        {
            public BulkRowResult Result { get; set; } = new BulkRowResult();
            public string FullName { get; set; } = "";
            public string Phone { get; set; } = "";
            public string Gender { get; set; } = "";
            public decimal Discount { get; set; }
            public decimal FirstPayment { get; set; }
            public DateOnly? PaymentDate { get; set; }
            public string Method { get; set; } = "Cash";
            public decimal InternalStageTotal { get; set; } // internal stage math only, never returned
            public string? IdempotencyKey { get; set; }
            public int? ExistingStudentId { get; set; }
            public ClassSection Section { get; set; } = null!;
            public Student? NewStudent { get; set; }
            public Enrollment? Enrollment { get; set; }
            public Payment? Payment { get; set; }
        }

        [Authorize(Roles = "Manager,Cashier")]
        [HttpPost("{id}/transfer-branch")]
        public async Task<IActionResult> TransferBranch(int id, [FromBody] TransferBranchRequest request)
        {
            if (request == null || request.ToBranchId <= 0)
                return BadRequest(new { message = "A destination branch is required." });

            var student = await _db.Students.FirstOrDefaultAsync(s => s.Id == id);
            var scope = await _branchScope.GetAsync(User);
            // Cashier may only transfer students out of their own branch;
            // the Manager may transfer from any branch.
            if (student == null || !scope.CanAccess(student.BranchId))
                return NotFound(new { message = $"Student #{id} not found." });

            var targetBranch = await _db.Branches.FirstOrDefaultAsync(b => b.Id == request.ToBranchId);
            if (targetBranch == null)
                return BadRequest(new { message = "Destination branch does not exist." });

            if (student.BranchId == request.ToBranchId)
                return Ok(await BuildStudentDtoAsync(id));

            var fromBranchId = student.BranchId;
            student.OriginalBranchId ??= fromBranchId;
            student.BranchId = request.ToBranchId;

            // Current enrollments move with the student; payments, exams
            // and balances are preserved exactly as they are.
            var enrollments = await _db.Enrollments
                .Include(e => e.PrimarySection)
                .Include(e => e.EnrollmentSections)
                    .ThenInclude(es => es.ClassSection)
                .Where(e => e.StudentId == id &&
                            (e.Status == "Active" || e.Status == "Suspended"))
                .ToListAsync();
            foreach (var enrollment in enrollments)
            {
                enrollment.BranchId = request.ToBranchId;
                // Drop section seats that belong to another branch
                // (shared sections with no branch are kept).
                if (enrollment.PrimarySection != null &&
                    enrollment.PrimarySection.BranchId.HasValue &&
                    enrollment.PrimarySection.BranchId.Value != request.ToBranchId)
                {
                    enrollment.PrimarySectionId = null;
                }
                var staleLinks = enrollment.EnrollmentSections
                    .Where(es => es.ClassSection != null &&
                                 es.ClassSection.BranchId.HasValue &&
                                 es.ClassSection.BranchId.Value != request.ToBranchId)
                    .ToList();
                foreach (var link in staleLinks)
                {
                    enrollment.EnrollmentSections.Remove(link);
                    _db.EnrollmentSections.Remove(link);
                }
            }

            _db.BranchTransfers.Add(new BranchTransfer
            {
                StudentId = id,
                FromBranchId = fromBranchId,
                ToBranchId = request.ToBranchId,
                TransferredBy = CurrentUserName(),
                Notes = (request.Notes ?? string.Empty).Trim(),
                CreatedAt = DateTime.UtcNow
            });

            await _db.SaveChangesAsync();
            return Ok(await BuildStudentDtoAsync(id));
        }

        [Authorize(Roles = "Manager")]
        [HttpDelete("{id}")]
        public async Task<IActionResult> DeleteStudent(int id)
        {
            var student = await _db.Students.AsNoTracking().FirstOrDefaultAsync(s => s.Id == id);
            if (student == null)
                return NotFound(new { message = $"Student #{id} not found." });

            var hasHistory =
                await _db.Enrollments.AnyAsync(e => e.StudentId == id) ||
                await _db.Payments.AnyAsync(p => p.StudentId == id) ||
                await _db.ExamResults.AnyAsync(r => r.StudentId == id) ||
                await _db.Certificates.AnyAsync(c => c.StudentId == id);

            if (hasHistory)
            {
                return Conflict(new
                {
                    message = $"Student '{student.FullName}' ({student.StudentId}) has enrollment, payment, exam, or certificate history and cannot be deleted. Set the student status to Inactive instead."
                });
            }

            var tracked = await _db.Students.FirstOrDefaultAsync(s => s.Id == id);
            if (tracked == null)
                return NotFound(new { message = $"Student #{id} not found." });

            _db.Students.Remove(tracked);
            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                _db.ChangeTracker.Clear();
                return Conflict(new
                {
                    message = $"Student '{student.FullName}' ({student.StudentId}) could not be deleted because related records exist. Set the student status to Inactive instead."
                });
            }

            return Ok(new
            {
                message = $"Student '{student.FullName}' ({student.StudentId}) was deleted successfully."
            });
        }

        private string CurrentUserName()
        {
            return User.FindFirst(System.Security.Claims.ClaimTypes.GivenName)?.Value
                ?? User.FindFirst("given_name")?.Value
                ?? User.FindFirst(System.Security.Claims.ClaimTypes.Name)?.Value
                ?? User.Identity?.Name
                ?? string.Empty;
        }

        private async Task<object?> BuildStudentDtoAsync(int id, BranchScope? scope = null)
        {
            var row = await ProjectStudentSummaries(_db.Students
                    .AsNoTracking()
                    .Where(s => s.Id == id))
                .FirstOrDefaultAsync();

            if (row == null) return null;
            if (scope != null && !scope.CanAccess(row.BranchId)) return null;
            await ApplyLatestSectionLabelsAsync(new List<StudentSummaryRow> { row });
            var branchNames = await _branchScope.BranchNamesAsync();
            return MapStudentSummary(row, branchNames);
        }

        private async Task<bool> StudentCodeExistsAsync(string code, int? excludeStudentId)
        {
            var normalized = code.Trim().ToLower();
            return await _db.Students.AsNoTracking().AnyAsync(s =>
                (!excludeStudentId.HasValue || s.Id != excludeStudentId.Value) &&
                s.StudentId.ToLower() == normalized);
        }

        private static Student BuildStudent(ValidatedStudentInput input, string studentCode)
        {
            var now = DateTime.UtcNow;
            return new Student
            {
                StudentId = studentCode,
                FullName = input.FullName,
                Gender = input.Gender,
                Phone = input.Phone,
                City = input.City,
                PhotoUrl = input.PhotoUrl,
                Status = input.Status,
                RegistrationDate = now,
                CreatedAt = now,
                BranchId = input.BranchId,
                OriginalBranchId = input.BranchId
            };
        }

        private static (ValidatedStudentInput? Input, string? Error) ValidateStudent(
            CreateStudentRequest request)
        {
            var fullName = (request.FullName ?? "").Trim();
            if (fullName.Length == 0)
                return (null, "Full name is required.");
            if (fullName.Length > 120)
                return (null, "Full name must be 120 characters or fewer.");

            var gender = Canonical((request.Gender ?? "").Trim(), AllowedGenders);
            if (gender == null)
                return (null, "Gender must be Male or Female.");

            var statusText = (request.Status ?? "").Trim();
            var status = statusText.Length == 0
                ? "Active"
                : Canonical(statusText, AllowedStatuses);
            if (status == null)
                return (null, "Status must be Active, Inactive, Suspended, or Completed.");

            var studentCode = (request.StudentId ?? "").Trim();
            if (studentCode.Length > 30)
                return (null, "Student ID must be 30 characters or fewer.");

            var phone = (request.Phone ?? "").Trim();
            if (phone.Length > 30)
                return (null, "Phone must be 30 characters or fewer.");

            var city = (request.City ?? "").Trim();
            if (city.Length > 100)
                return (null, "City must be 100 characters or fewer.");
            if (city.Length == 0)
                city = "Hargeisa";

            var photoUrl = (request.PhotoUrl ?? "").Trim();
            if (photoUrl.Length > 500)
                return (null, "Photo URL must be 500 characters or fewer.");

            return (new ValidatedStudentInput(
                studentCode,
                fullName,
                gender,
                phone,
                city,
                photoUrl,
                status,
                request.BranchId), null);
        }

        private static string? Canonical(string value, IEnumerable<string> allowed)
        {
            foreach (var candidate in allowed)
            {
                if (string.Equals(candidate, value, StringComparison.OrdinalIgnoreCase))
                    return candidate;
            }

            return null;
        }

        // Due-to-date status: Paid = nothing already due is unpaid.
        private static string PaymentStatus(decimal dueNow, decimal paidSoFar)
        {
            if (dueNow <= 0m) return "Paid";
            return paidSoFar > 0m ? "Partial" : "Unpaid";
        }

        private static object MapStudentSummary(
            StudentSummaryRow row, IReadOnlyDictionary<int, string>? branchNames = null)
        {
            string? NameOf(int? branchId) =>
                branchId.HasValue && branchNames != null &&
                branchNames.TryGetValue(branchId.Value, out var n) ? n : null;
            return new
            {
                row.Id,
                row.StudentId,
                row.FullName,
                row.Gender,
                row.Phone,
                row.City,
                row.RegistrationDate,
                row.Status,
                row.PhotoUrl,
                row.CreatedAt,
                row.ActiveEnrollmentsCount,
                row.TotalEnrollmentsCount,
                row.TotalFeesPaid,
                PaidSoFar = row.TotalFeesPaid,
                DueNowAmount = row.DueNowAmount,
                MissingMonthsDue = row.DueNowAmount,
                UpToDate = row.DueNowAmount <= 0m,
                PaymentStatus = PaymentStatus(row.DueNowAmount, row.TotalFeesPaid),
                LatestCourse = row.LatestCourse ?? "",
                LatestIntake = row.LatestIntake ?? "",
                row.PrimarySectionId,
                PrimarySectionLabel = row.PrimarySectionLabel ?? "",
                ClassTimeLabel = row.ClassTimeLabel ?? "",
                row.ModuleId,
                ModuleName = row.ModuleName ?? "",
                row.BranchId,
                BranchName = NameOf(row.BranchId),
                row.OriginalBranchId,
                OriginalBranchName = NameOf(row.OriginalBranchId)
            };
        }

        private sealed record ValidatedStudentInput(
            string StudentCode,
            string FullName,
            string Gender,
            string Phone,
            string City,
            string PhotoUrl,
            string Status,
            int? BranchId);

        private sealed class StudentSummaryRow
        {
            public int Id { get; set; }
            public string StudentId { get; set; } = "";
            public string FullName { get; set; } = "";
            public string Gender { get; set; } = "";
            public string Phone { get; set; } = "";
            public string City { get; set; } = "";
            public DateTime RegistrationDate { get; set; }
            public string Status { get; set; } = "";
            public string PhotoUrl { get; set; } = "";
            public DateTime CreatedAt { get; set; }
            public int ActiveEnrollmentsCount { get; set; }
            public int TotalEnrollmentsCount { get; set; }
            public decimal DueNowAmount { get; set; }
            public decimal TotalFeesPaid { get; set; }
            public string? LatestCourse { get; set; }
            public string? LatestIntake { get; set; }
            // Section labels of the latest enrollment (same enrollment
            // LatestCourse/LatestIntake come from); empty when the
            // student has no enrollment or no section.
            public int? PrimarySectionId { get; set; }
            public string? PrimarySectionLabel { get; set; }
            public string? ClassTimeLabel { get; set; }
            public int? ModuleId { get; set; }
            public string? ModuleName { get; set; }
            public int? BranchId { get; set; }
            public int? OriginalBranchId { get; set; }
        }

        /// <summary>
        /// Fills each row's section labels from the student's latest
        /// enrollment (StartDate, then Id, descending — matching
        /// LatestCourse). One extra query for the whole list.
        /// </summary>
        private async Task ApplyLatestSectionLabelsAsync(List<StudentSummaryRow> rows)
        {
            if (rows.Count == 0) return;
            var studentIds = rows.Select(r => r.Id).ToList();
            var enrollments = await _db.Enrollments
                .AsNoTracking()
                .Include(e => e.PrimarySection)
                    .ThenInclude(sec => sec!.Module)
                .Include(e => e.PrimarySection)
                    .ThenInclude(sec => sec!.Schedules)
                        .ThenInclude(sch => sch.TimeSlot)
                .Where(e => studentIds.Contains(e.StudentId))
                .OrderByDescending(e => e.StartDate)
                .ThenByDescending(e => e.Id)
                .ToListAsync();

            var latestByStudent = new Dictionary<int, Enrollment>();
            foreach (var enrollment in enrollments)
            {
                if (!latestByStudent.ContainsKey(enrollment.StudentId))
                    latestByStudent[enrollment.StudentId] = enrollment;
            }

            // Due now per student = unpaid already-due stages across
            // their enrollments (future stages never counted).
            var ledgers = await _monthlyLedger.BuildManyAsync(
                enrollments.Select(e => e.Id).ToList());
            var dueByStudent = ledgers
                .GroupBy(l => l.StudentId)
                .ToDictionary(g => g.Key, g => g.Sum(l => l.DueNowAmount));
            foreach (var row in rows)
                row.DueNowAmount = dueByStudent.TryGetValue(row.Id, out var due) ? due : 0m;

            foreach (var row in rows)
            {
                if (!latestByStudent.TryGetValue(row.Id, out var latest)
                    || latest.PrimarySection == null)
                    continue;
                row.PrimarySectionId = latest.PrimarySectionId;
                row.PrimarySectionLabel = SectionLabels.PrimarySectionLabel(latest.PrimarySection);
                row.ClassTimeLabel = SectionLabels.ClassTimeLabel(latest.PrimarySection);
                row.ModuleId = latest.PrimarySection.ModuleId;
                row.ModuleName = SectionLabels.ModuleName(latest.PrimarySection);
            }
        }
    }
}
