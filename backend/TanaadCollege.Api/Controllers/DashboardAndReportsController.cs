using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TanaadCollege.Api.Data;
using TanaadCollege.Api.Models;
using TanaadCollege.Api.Services;

namespace TanaadCollege.Api.Controllers
{
    [Authorize]
    [ApiController]
    [Route("api/[controller]")]
    public class DashboardController : ControllerBase
    {
        private readonly TanaadDbContext _db;
        private readonly IBranchScopeService _branchScope;

        public DashboardController(TanaadDbContext db, IBranchScopeService branchScope)
        {
            _db = db;
            _branchScope = branchScope;
        }

        [HttpGet]
        public async Task<IActionResult> GetDashboard()
        {
            // The college runs on Somalia time (UTC+3, no DST). "Today" and
            // "this month" are Somalia calendar periods, converted to UTC
            // ranges for querying the UTC-stored timestamps. No try/catch
            // fallback: real errors must surface as 500s, not fake zeros.
            var nowUtc = DateTime.UtcNow;
            var somaliaNow = nowUtc.AddHours(3);
            var todayStartUtc = DateTime.SpecifyKind(somaliaNow.Date.AddHours(-3), DateTimeKind.Utc);
            var tomorrowStartUtc = todayStartUtc.AddDays(1);
            var monthStartUtc = DateTime.SpecifyKind(
                new DateTime(somaliaNow.Year, somaliaNow.Month, 1).AddHours(-3), DateTimeKind.Utc);
            var nextMonthStartUtc = monthStartUtc.AddMonths(1);

            var scope = await _branchScope.GetAsync(User);
            var studentsQuery = _db.Students.AsQueryable();
            var enrollmentsQuery = _db.Enrollments.AsQueryable();
            var paymentsQuery = _db.Payments.AsQueryable();
            if (!scope.IsManager)
            {
                var ownBranchId = scope.BranchId;
                var includeLegacy = scope.IncludesLegacyNullBranch;
                studentsQuery = studentsQuery.Where(s => s.BranchId == ownBranchId
                    || (includeLegacy && s.BranchId == null));
                enrollmentsQuery = enrollmentsQuery.Where(e =>
                    (e.BranchId ?? (e.Student != null ? e.Student.BranchId : null)) == ownBranchId
                    || (includeLegacy && e.BranchId == null
                        && (e.Student == null || e.Student.BranchId == null)));
                paymentsQuery = paymentsQuery.Where(p =>
                    (p.BranchId ?? (p.Student != null ? p.Student.BranchId : null)) == ownBranchId
                    || (includeLegacy && p.BranchId == null
                        && (p.Student == null || p.Student.BranchId == null)));
            }

            int totalStudents = await studentsQuery.CountAsync();
            int activeStudents = await studentsQuery.CountAsync(s => s.Status == "Active");
            int activeEnrollments = await enrollmentsQuery.CountAsync(e => e.Status == "Active");

            // Current intake: the registration-open intake covering now,
            // otherwise the nearest upcoming one starting within a month.
            var intakesQuery = _db.Intakes.AsQueryable();
            if (!scope.IsManager)
            {
                var ownBranchId = scope.BranchId;
                intakesQuery = intakesQuery.Where(i => i.BranchId == null || i.BranchId == ownBranchId);
            }
            var currentIntake = await intakesQuery
                .Where(i => i.RegistrationOpen && i.StartDate <= nowUtc && i.EndDate >= nowUtc)
                .OrderByDescending(i => i.StartDate)
                .Select(i => new { i.Id, i.Code, i.Name, i.StartDate, i.EndDate })
                .FirstOrDefaultAsync()
                ?? await intakesQuery
                    .Where(i => i.RegistrationOpen
                                && i.StartDate > nowUtc
                                && i.StartDate <= nowUtc.AddMonths(1))
                    .OrderBy(i => i.StartDate)
                    .Select(i => new { i.Id, i.Code, i.Name, i.StartDate, i.EndDate })
                    .FirstOrDefaultAsync();

            int newRegistrationsThisMonth = await studentsQuery
                .CountAsync(s => s.RegistrationDate >= monthStartUtc
                                 && s.RegistrationDate < nextMonthStartUtc);

            // Voided payments never count toward revenue.
            decimal todaysPayments = await paymentsQuery
                .Where(p => !p.IsVoided
                            && p.PaymentDate >= todayStartUtc
                            && p.PaymentDate < tomorrowStartUtc)
                .SumAsync(p => (decimal?)p.Amount) ?? 0m;

            decimal monthlyRevenue = await paymentsQuery
                .Where(p => !p.IsVoided
                            && p.PaymentDate >= monthStartUtc
                            && p.PaymentDate < nextMonthStartUtc)
                .SumAsync(p => (decimal?)p.Amount) ?? 0m;

            decimal totalAllTimePayments = await paymentsQuery
                .Where(p => !p.IsVoided)
                .SumAsync(p => (decimal?)p.Amount) ?? 0m;

            // Use the same branch scope and Somalia calendar day as the revenue totals.
            var collectionsStartUtc = todayStartUtc.AddDays(-29);
            var recentCollections = await paymentsQuery
                .Where(p => !p.IsVoided
                            && p.PaymentDate >= collectionsStartUtc
                            && p.PaymentDate < tomorrowStartUtc)
                .Select(p => new { p.PaymentDate, p.Amount })
                .ToListAsync();
            var collectionsByDay = recentCollections
                .GroupBy(p => p.PaymentDate.AddHours(3).Date)
                .ToDictionary(group => group.Key, group => group.Sum(p => p.Amount));
            var collectionsHistory = Enumerable.Range(0, 30).Select(offset =>
            {
                var date = somaliaNow.Date.AddDays(offset - 29);
                return new { Date = date.ToString("yyyy-MM-dd"), Amount = collectionsByDay.GetValueOrDefault(date) };
            }).ToList();

            // Due now = unpaid stages/months already due across
            // enrollments. Future stages are never counted, and there
            // is no expected grand total anywhere on the dashboard.
            var dashboardEnrollmentIds = await enrollmentsQuery
                .Select(e => e.Id).ToListAsync();
            var dashboardLedgers = await new MonthlyLedgerService(_db)
                .BuildManyAsync(dashboardEnrollmentIds);
            decimal dueNowAmount = dashboardLedgers.Sum(l => l.DueNowAmount);

            int activeCourses = scope.IsManager
                ? await _db.Courses.CountAsync(c => c.IsActive)
                : await _db.Courses.CountAsync(c => c.IsActive &&
                    (c.BranchId == null || c.BranchId == scope.BranchId));
            int upcomingExams = scope.IsManager
                ? await _db.Exams.CountAsync(e => e.ExamDate >= todayStartUtc)
                : await _db.Exams.CountAsync(e => e.ExamDate >= todayStartUtc &&
                    e.Course != null && (e.Course.BranchId == null || e.Course.BranchId == scope.BranchId));

            string dayOfWeek = somaliaNow.DayOfWeek.ToString();
            var schedules = await _db.ClassSchedules
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs!.Course)
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs!.Module)
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs!.Room)
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs!.Instructor)
                .Include(s => s.TimeSlot)
                .Include(s => s.Room)
                .Include(s => s.Instructor)
                .ToListAsync();

            var todaysClasses = schedules
                .Where(s => scope.CanAccess(s.ClassSection?.BranchId, allowShared: true))
                .Where(s => string.Equals((s.DayOfWeek ?? string.Empty).Trim(), dayOfWeek,
                    StringComparison.OrdinalIgnoreCase))
                .OrderBy(s => s.TimeSlot != null ? s.TimeSlot.StartTime : TimeSpan.Zero)
                .Select(s => new
                {
                    s.Id,
                    s.ClassSectionId,
                    CourseId = s.ClassSection?.CourseId ?? 0,
                    CourseName = s.ClassSection?.Course?.Name ?? string.Empty,
                    ModuleName = s.ClassSection?.Module?.Name ?? string.Empty,
                    SectionName = s.ClassSection?.SectionName ?? string.Empty,
                    DayOfWeek = s.DayOfWeek,
                    TimeSlot = s.TimeSlot?.Name ?? string.Empty,
                    StartTime = s.TimeSlot != null ? s.TimeSlot.StartTime.ToString(@"hh\:mm") : string.Empty,
                    EndTime = s.TimeSlot != null ? s.TimeSlot.EndTime.ToString(@"hh\:mm") : string.Empty,
                    // Effective room/instructor: schedule override wins,
                    // otherwise the section's assignment.
                    RoomId = s.RoomId ?? s.ClassSection?.RoomId,
                    Room = s.Room?.Name ?? s.ClassSection?.Room?.Name ?? string.Empty,
                    InstructorId = s.InstructorId ?? s.ClassSection?.InstructorId,
                    Instructor = s.Instructor?.Name ?? s.ClassSection?.Instructor?.Name ?? string.Empty
                })
                .ToList();

            var recentPayments = await paymentsQuery
                .Include(p => p.Student)
                .Include(p => p.Enrollment)
                    .ThenInclude(e => e!.Course)
                .Where(p => !p.IsVoided)
                .OrderByDescending(p => p.PaymentDate)
                .ThenByDescending(p => p.Id)
                .Take(5)
                .Select(p => new
                {
                    p.Id,
                    p.ReceiptNumber,
                    p.StudentId,
                    StudentCode = p.Student != null ? p.Student.StudentId : string.Empty,
                    StudentName = p.Student != null ? p.Student.FullName : string.Empty,
                    p.EnrollmentId,
                    CourseName = p.Enrollment != null && p.Enrollment.Course != null
                        ? p.Enrollment.Course.Name : string.Empty,
                    p.Amount,
                    p.PaymentDate,
                    p.PaymentMethod
                })
                .ToListAsync();

            var recentRegistrations = await studentsQuery
                .OrderByDescending(s => s.RegistrationDate)
                .ThenByDescending(s => s.Id)
                .Take(5)
                .Select(s => new
                {
                    s.Id,
                    s.StudentId,
                    StudentCode = s.StudentId,
                    s.FullName,
                    s.Phone,
                    s.RegistrationDate,
                    s.Status
                })
                .ToListAsync();

            var stats = new
            {
                TotalStudents = totalStudents,
                ActiveStudents = activeStudents,
                ActiveEnrollments = activeEnrollments,
                NewRegistrationsThisMonth = newRegistrationsThisMonth,
                TodaysPayments = todaysPayments,
                MonthlyRevenue = monthlyRevenue,
                TotalAllTimePayments = totalAllTimePayments,
                DueNowAmount = dueNowAmount,
                ActiveCourses = activeCourses,
                UpcomingExams = upcomingExams,
                CurrentIntake = currentIntake
            };

            return Ok(new
            {
                TotalStudents = totalStudents,
                ActiveStudents = activeStudents,
                ActiveEnrollments = activeEnrollments,
                MonthlyRevenue = monthlyRevenue,
                DueNowAmount = dueNowAmount,
                CurrentIntake = currentIntake,
                Stats = stats,
                TodaysClasses = todaysClasses,
                CollectionsHistory = collectionsHistory,
                RecentPayments = recentPayments,
                RecentRegistrations = recentRegistrations
            });
        }
    }

    [Authorize]
    [ApiController]
    [Route("api/[controller]")]
    public class ReportsController : ControllerBase
    {
        private readonly TanaadDbContext _db;
        private readonly IBranchScopeService _branchScope;

        public ReportsController(TanaadDbContext db, IBranchScopeService branchScope)
        {
            _db = db;
            _branchScope = branchScope;
        }

        private bool EnrollmentInScope(BranchScope scope, Enrollment e) =>
            scope.CanAccess(e.BranchId ?? e.Student?.BranchId);

        [HttpGet("revenue-by-intake")]
        public async Task<IActionResult> GetRevenueByIntake()
        {
            var scope = await _branchScope.GetAsync(User);
            var intakesQuery = _db.Intakes.AsQueryable();
            if (!scope.IsManager)
            {
                var ownBranchId = scope.BranchId;
                intakesQuery = intakesQuery.Where(i => i.BranchId == null || i.BranchId == ownBranchId);
            }
            var intakes = await intakesQuery
                .Include(i => i.Enrollments)
                    .ThenInclude(e => e.Payments)
                .Include(i => i.Enrollments)
                    .ThenInclude(e => e.Student)
                .OrderBy(i => i.StartDate)
                .ToListAsync();

            var ledgers = await LedgersByEnrollmentAsync(
                intakes.SelectMany(i => i.Enrollments).Select(e => e.Id));
            var report = intakes.Select(i =>
            {
                var enrollments = i.Enrollments.Where(e => EnrollmentInScope(scope, e)).ToList();
                return new
                {
                    i.Id,
                    i.Code,
                    i.Name,
                    BranchId = i.BranchId,
                    StudentsCount = enrollments.Select(e => e.StudentId).Distinct().Count(),
                    EnrollmentsCount = enrollments.Count,
                    TotalCollected = Collected(enrollments),
                    DueNowAmount = DueNow(enrollments, ledgers)
                };
            });

            return Ok(report);
        }

        [HttpGet("revenue-by-course")]
        public async Task<IActionResult> GetRevenueByCourse()
        {
            var scope = await _branchScope.GetAsync(User);
            var coursesQuery = _db.Courses.AsQueryable();
            if (!scope.IsManager)
            {
                var ownBranchId = scope.BranchId;
                coursesQuery = coursesQuery.Where(c => c.BranchId == null || c.BranchId == ownBranchId);
            }
            var courses = await coursesQuery
                .Include(c => c.Category)
                .Include(c => c.Enrollments)
                    .ThenInclude(e => e.Payments)
                .Include(c => c.Enrollments)
                    .ThenInclude(e => e.Student)
                .OrderBy(c => c.Name)
                .ToListAsync();

            var ledgers = await LedgersByEnrollmentAsync(
                courses.SelectMany(c => c.Enrollments).Select(e => e.Id));
            var report = courses.Select(c =>
            {
                var enrollments = c.Enrollments.Where(e => EnrollmentInScope(scope, e)).ToList();
                return new
                {
                    c.Id,
                    c.Name,
                    Category = c.Category?.Name ?? string.Empty,
                    BranchId = c.BranchId,
                    StudentsCount = enrollments.Select(e => e.StudentId).Distinct().Count(),
                    EnrollmentsCount = enrollments.Count,
                    TotalCollected = Collected(enrollments),
                    DueNowAmount = DueNow(enrollments, ledgers)
                };
            });

            return Ok(report);
        }

        [HttpGet("student-balances")]
        public async Task<IActionResult> GetStudentBalances(
            [FromQuery] int? intakeId,
            [FromQuery] int? courseId)
        {
            var scope = await _branchScope.GetAsync(User);
            var query = _db.Enrollments
                .Include(e => e.Student)
                .Include(e => e.Course)
                .Include(e => e.Intake)
                .Include(e => e.Payments)
                .AsQueryable();

            if (!scope.IsManager)
            {
                var ownBranchId = scope.BranchId;
                var includeLegacy = scope.IncludesLegacyNullBranch;
                query = query.Where(e =>
                    (e.BranchId ?? (e.Student != null ? e.Student.BranchId : null)) == ownBranchId
                    || (includeLegacy && e.BranchId == null
                        && (e.Student == null || e.Student.BranchId == null)));
            }
            if (intakeId.HasValue) query = query.Where(e => e.IntakeId == intakeId.Value);
            if (courseId.HasValue) query = query.Where(e => e.CourseId == courseId.Value);

            var enrollments = await query.ToListAsync();
            var ledgers = await LedgersByEnrollmentAsync(enrollments.Select(e => e.Id));

            var report = enrollments
                .Select(e =>
                {
                    decimal paid = e.Payments.Where(p => !p.IsVoided).Sum(p => p.Amount);
                    ledgers.TryGetValue(e.Id, out var ledger);
                    decimal dueNow = ledger?.DueNowAmount ?? 0m;
                    return new
                    {
                        EnrollmentId = e.Id,
                        e.StudentId,
                        StudentCode = e.Student?.StudentId ?? string.Empty,
                        StudentName = e.Student?.FullName ?? string.Empty,
                        StudentPhone = e.Student?.Phone ?? string.Empty,
                        BranchId = e.BranchId ?? e.Student?.BranchId,
                        e.CourseId,
                        CourseName = e.Course?.Name ?? string.Empty,
                        e.IntakeId,
                        IntakeName = e.Intake?.Name ?? string.Empty,
                        TotalPaid = paid,
                        PaidSoFar = paid,
                        DueNowAmount = dueNow,
                        MissingMonthsDue = dueNow,
                        CurrentStageLabel = ledger?.CurrentStageLabel ?? string.Empty,
                        CurrentStageDue = ledger?.CurrentStageDue ?? 0m,
                        PaidStages = ledger?.PaidStages ?? 0,
                        TotalStages = ledger?.TotalStages ?? 0,
                        Status = e.Status,
                        PaymentStatus = ledger?.PaymentStatus ?? "Unpaid"
                    };
                })
                .Where(r => r.DueNowAmount > 0)
                .OrderByDescending(r => r.DueNowAmount)
                .ThenBy(r => r.StudentName)
                .ToList();

            return Ok(report);
        }

        [HttpGet("exam-performance")]
        public async Task<IActionResult> GetExamPerformance(
            [FromQuery] int? courseId,
            [FromQuery] int? intakeId)
        {
            var scope = await _branchScope.GetAsync(User);
            var query = _db.Exams
                .Include(e => e.Course)
                .Include(e => e.Module)
                .Include(e => e.Intake)
                .Include(e => e.Results)
                    .ThenInclude(r => r.Student)
                .AsQueryable();

            if (!scope.IsManager)
            {
                var ownBranchId = scope.BranchId;
                query = query.Where(e => e.Course == null || e.Course.BranchId == null
                                         || e.Course.BranchId == ownBranchId);
            }

            if (courseId.HasValue) query = query.Where(e => e.CourseId == courseId.Value);
            if (intakeId.HasValue) query = query.Where(e => e.IntakeId == intakeId.Value);

            var exams = await query
                .OrderByDescending(e => e.ExamDate)
                .ThenByDescending(e => e.Id)
                .ToListAsync();

            var report = exams.Select(e =>
            {
                var results = e.Results
                    .Where(r => scope.CanAccess(r.Student?.BranchId))
                    .ToList();
                int candidates = results.Count;
                int passed = results.Count(r => r.IsPass);
                return new
                {
                    ExamId = e.Id,
                    e.Title,
                    e.CourseId,
                    CourseName = e.Course?.Name ?? string.Empty,
                    e.ModuleId,
                    ModuleName = e.Module?.Name ?? string.Empty,
                    e.IntakeId,
                    IntakeName = e.Intake?.Name ?? string.Empty,
                    e.ExamDate,
                    e.MaxMarks,
                    e.PassMarks,
                    Candidates = candidates,
                    Passed = passed,
                    Failed = candidates - passed,
                    AverageMarks = candidates > 0
                        ? Math.Round(results.Average(r => r.MarksObtained), 2, MidpointRounding.AwayFromZero)
                        : 0m,
                    AveragePercentage = candidates > 0
                        ? Math.Round(results.Average(r => r.Percentage), 2, MidpointRounding.AwayFromZero)
                        : 0m,
                    PassRate = candidates > 0
                        ? Math.Round((decimal)passed / candidates * 100m, 2, MidpointRounding.AwayFromZero)
                        : 0m
                };
            });

            return Ok(report);
        }

        [HttpGet("room-utilization")]
        public async Task<IActionResult> GetRoomUtilization()
        {
            var scope = await _branchScope.GetAsync(User);
            var rooms = await _db.Rooms.OrderBy(r => r.Name).ToListAsync();
            var schedules = (await LoadSchedulesAsync())
                .Where(sch => scope.CanAccess(sch.ClassSection?.BranchId, allowShared: true))
                .ToList();

            // Effective room: schedule override wins over the section's room.
            var byRoom = schedules
                .Where(s => EffectiveRoomId(s).HasValue)
                .GroupBy(s => EffectiveRoomId(s)!.Value)
                .ToDictionary(g => g.Key, g => g.ToList());

            var report = rooms.Select(r =>
            {
                var roomSchedules = byRoom.TryGetValue(r.Id, out var found)
                    ? found
                    : new List<ClassSchedule>();
                return new
                {
                    r.Id,
                    r.Name,
                    r.Capacity,
                    r.Status,
                    WeeklyHours = Math.Round(roomSchedules.Sum(DurationHours), 2, MidpointRounding.AwayFromZero),
                    ScheduledClassesCount = roomSchedules.Count,
                    ScheduledClasses = roomSchedules
                        .OrderBy(s => DayOrder(s.DayOfWeek))
                        .ThenBy(s => s.TimeSlot != null ? s.TimeSlot.StartTime : TimeSpan.Zero)
                        .Select(s => new
                        {
                            s.Id,
                            s.ClassSectionId,
                            s.DayOfWeek,
                            Time = s.TimeSlot?.Name ?? string.Empty,
                            StartTime = s.TimeSlot != null ? s.TimeSlot.StartTime.ToString(@"hh\:mm") : string.Empty,
                            EndTime = s.TimeSlot != null ? s.TimeSlot.EndTime.ToString(@"hh\:mm") : string.Empty,
                            CourseName = s.ClassSection?.Course?.Name ?? string.Empty,
                            SectionName = s.ClassSection?.SectionName ?? string.Empty,
                            InstructorName = EffectiveInstructorName(s)
                        })
                        .ToList()
                };
            });

            return Ok(report);
        }

        [HttpGet("instructor-schedules")]
        public async Task<IActionResult> GetInstructorSchedules()
        {
            var scope = await _branchScope.GetAsync(User);
            var instructors = await _db.Instructors.OrderBy(i => i.Name).ToListAsync();
            var schedules = (await LoadSchedulesAsync())
                .Where(sch => scope.CanAccess(sch.ClassSection?.BranchId, allowShared: true))
                .ToList();

            // Effective instructor: schedule override wins over the section's.
            var byInstructor = schedules
                .Where(s => EffectiveInstructorId(s).HasValue)
                .GroupBy(s => EffectiveInstructorId(s)!.Value)
                .ToDictionary(g => g.Key, g => g.ToList());

            var report = instructors.Select(i =>
            {
                var classes = byInstructor.TryGetValue(i.Id, out var found)
                    ? found
                    : new List<ClassSchedule>();
                return new
                {
                    i.Id,
                    i.Name,
                    i.Specialization,
                    i.Status,
                    WeeklyTeachingHours = Math.Round(classes.Sum(DurationHours), 2, MidpointRounding.AwayFromZero),
                    ClassesCount = classes.Count,
                    Classes = classes
                        .OrderBy(s => DayOrder(s.DayOfWeek))
                        .ThenBy(s => s.TimeSlot != null ? s.TimeSlot.StartTime : TimeSpan.Zero)
                        .Select(s => new
                        {
                            s.Id,
                            s.ClassSectionId,
                            s.DayOfWeek,
                            Time = s.TimeSlot?.Name ?? string.Empty,
                            StartTime = s.TimeSlot != null ? s.TimeSlot.StartTime.ToString(@"hh\:mm") : string.Empty,
                            EndTime = s.TimeSlot != null ? s.TimeSlot.EndTime.ToString(@"hh\:mm") : string.Empty,
                            Course = s.ClassSection?.Course?.Name ?? string.Empty,
                            CourseName = s.ClassSection?.Course?.Name ?? string.Empty,
                            Section = s.ClassSection?.SectionName ?? string.Empty,
                            SectionName = s.ClassSection?.SectionName ?? string.Empty,
                            Room = EffectiveRoomName(s),
                            RoomName = EffectiveRoomName(s)
                        })
                        .ToList()
                };
            });

            return Ok(report);
        }

        // ------------------------------------------------------------------
        // Internals
        // ------------------------------------------------------------------

        private async Task<List<ClassSchedule>> LoadSchedulesAsync()
        {
            return await _db.ClassSchedules
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs!.Course)
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs!.Room)
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs!.Instructor)
                .Include(s => s.TimeSlot)
                .Include(s => s.Room)
                .Include(s => s.Instructor)
                .ToListAsync();
        }

        private static decimal Collected(IEnumerable<Enrollment> enrollments)
            => enrollments.SelectMany(e => e.Payments)
                          .Where(p => !p.IsVoided)
                          .Sum(p => p.Amount);

        private async Task<Dictionary<int, MonthlyLedgerDto>> LedgersByEnrollmentAsync(
            IEnumerable<int> enrollmentIds)
            => (await new MonthlyLedgerService(_db)
                    .BuildManyAsync(enrollmentIds.Distinct().ToList()))
                .ToDictionary(l => l.EnrollmentId);

        // Due now only: unpaid already-due stages. Future stages and
        // grand totals never enter a report figure.
        private static decimal DueNow(
            IEnumerable<Enrollment> enrollments,
            IReadOnlyDictionary<int, MonthlyLedgerDto> ledgers)
            => enrollments.Sum(e => ledgers.TryGetValue(e.Id, out var ledger)
                ? ledger.DueNowAmount : 0m);

        private static int? EffectiveRoomId(ClassSchedule s)
            => s.RoomId ?? s.ClassSection?.RoomId;

        private static int? EffectiveInstructorId(ClassSchedule s)
            => s.InstructorId ?? s.ClassSection?.InstructorId;

        private static string EffectiveRoomName(ClassSchedule s)
            => s.Room?.Name ?? s.ClassSection?.Room?.Name ?? string.Empty;

        private static string EffectiveInstructorName(ClassSchedule s)
            => s.Instructor?.Name ?? s.ClassSection?.Instructor?.Name ?? string.Empty;

        private static decimal DurationHours(ClassSchedule s)
        {
            if (s.TimeSlot == null) return 0m;
            var duration = s.TimeSlot.EndTime - s.TimeSlot.StartTime;
            return duration > TimeSpan.Zero ? (decimal)duration.TotalHours : 0m;
        }

        // College week runs Saturday..Friday.
        private static int DayOrder(string? day) => (day ?? string.Empty).Trim().ToLowerInvariant() switch
        {
            "saturday" => 0,
            "sunday" => 1,
            "monday" => 2,
            "tuesday" => 3,
            "wednesday" => 4,
            "thursday" => 5,
            "friday" => 6,
            _ => 7
        };
    }
}
