using Microsoft.AspNetCore.Authorization;
using System;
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
    public class DashboardController : ControllerBase
    {
        private readonly TanaadDbContext _db;

        public DashboardController(TanaadDbContext db)
        {
            _db = db;
        }

        [HttpGet]
        public async Task<IActionResult> GetDashboard()
        {
            var now = DateTime.UtcNow;
            var today = DateTime.UtcNow.Date;
            var startOfMonth = new DateTime(now.Year, now.Month, 1);

            int totalStudents = await _db.Students.CountAsync();
            int activeStudents = await _db.Students.CountAsync(s => s.Status == "Active");
            int activeEnrollments = await _db.Enrollments.CountAsync(e => e.Status == "Active");

            var currentIntake = await _db.Intakes
                .Where(i => i.RegistrationOpen)
                .OrderByDescending(i => i.StartDate)
                .Select(i => new { i.Id, i.Code, i.Name, i.StartDate, i.EndDate })
                .FirstOrDefaultAsync();

            int newRegistrationsThisMonth = await _db.Students
                .CountAsync(s => s.RegistrationDate >= startOfMonth);

            decimal todaysPayments = await _db.Payments
                .Where(p => p.PaymentDate >= today)
                .SumAsync(p => (decimal?)p.Amount) ?? 0;

            decimal monthlyRevenue = await _db.Payments
                .Where(p => p.PaymentDate >= startOfMonth)
                .SumAsync(p => (decimal?)p.Amount) ?? 0;

            decimal totalFeesExpected = await _db.Enrollments
                .SumAsync(e => (decimal?)e.TotalExpectedAmount) ?? 0;

            decimal totalAllTimePayments = await _db.Payments
                .SumAsync(p => (decimal?)p.Amount) ?? 0;

            decimal outstandingBalance = Math.Max(0, totalFeesExpected - totalAllTimePayments);

            int activeCourses = await _db.Courses.CountAsync(c => c.IsActive);
            int upcomingExams = await _db.Exams.CountAsync(e => e.ExamDate >= today);

            // Today's classes
            string dayOfWeek = now.DayOfWeek.ToString(); // e.g. Saturday, Sunday...
            var todaysClasses = await _db.ClassSchedules
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs!.Course)
                .Include(s => s.ClassSection)
                    .ThenInclude(cs => cs!.Module)
                .Include(s => s.TimeSlot)
                .Include(s => s.Room)
                .Include(s => s.Instructor)
                .Where(s => s.DayOfWeek.ToLower() == dayOfWeek.ToLower())
                .OrderBy(s => s.TimeSlot!.StartTime)
                .Select(s => new
                {
                    s.Id,
                    CourseName = s.ClassSection != null && s.ClassSection.Course != null ? s.ClassSection.Course.Name : "",
                    ModuleName = s.ClassSection != null && s.ClassSection.Module != null ? s.ClassSection.Module.Name : "",
                    SectionName = s.ClassSection != null ? s.ClassSection.SectionName : "",
                    TimeSlot = s.TimeSlot != null ? s.TimeSlot.Name : "",
                    Room = s.Room != null ? s.Room.Name : (s.ClassSection != null && s.ClassSection.Room != null ? s.ClassSection.Room.Name : "Room"),
                    Instructor = s.Instructor != null ? s.Instructor.Name : (s.ClassSection != null && s.ClassSection.Instructor != null ? s.ClassSection.Instructor.Name : "Instructor")
                })
                .ToListAsync();

            var recentPayments = await _db.Payments
                .Include(p => p.Student)
                .Include(p => p.Enrollment)
                    .ThenInclude(e => e!.Course)
                .OrderByDescending(p => p.PaymentDate)
                .Take(5)
                .Select(p => new
                {
                    p.ReceiptNumber,
                    StudentName = p.Student != null ? p.Student.FullName : "",
                    CourseName = p.Enrollment != null && p.Enrollment.Course != null ? p.Enrollment.Course.Name : "",
                    p.Amount,
                    p.PaymentDate,
                    p.PaymentMethod
                })
                .ToListAsync();

            var recentRegistrations = await _db.Students
                .OrderByDescending(s => s.RegistrationDate)
                .Take(5)
                .Select(s => new
                {
                    s.StudentId,
                    s.FullName,
                    s.Phone,
                    s.RegistrationDate,
                    s.Status
                })
                .ToListAsync();

            return Ok(new
            {
                TotalStudents = totalStudents,
                ActiveStudents = activeStudents,
                ActiveEnrollments = activeEnrollments,
                CurrentIntake = currentIntake,
                NewRegistrationsThisMonth = newRegistrationsThisMonth,
                TodaysPayments = todaysPayments,
                MonthlyRevenue = monthlyRevenue,
                TotalAllTimeRevenue = totalAllTimePayments,
                TotalOutstandingBalance = outstandingBalance,
                ActiveCoursesCount = activeCourses,
                UpcomingExamsCount = upcomingExams,
                TodayDayName = dayOfWeek,
                TodaysClasses = todaysClasses,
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

        public ReportsController(TanaadDbContext db)
        {
            _db = db;
        }

        [HttpGet("revenue-by-intake")]
        public async Task<IActionResult> GetRevenueByIntake()
        {
            var intakes = await _db.Intakes
                .Include(i => i.Enrollments)
                    .ThenInclude(e => e.Payments)
                .OrderBy(i => i.StartDate)
                .ToListAsync();

            var report = intakes.Select(i => new
            {
                i.Id,
                i.Code,
                i.Name,
                StudentsCount = i.Enrollments.Count,
                TotalExpected = i.Enrollments.Sum(e => e.TotalExpectedAmount),
                TotalCollected = i.Enrollments.SelectMany(e => e.Payments).Sum(p => p.Amount),
                Outstanding = i.Enrollments.Sum(e => e.TotalExpectedAmount) - i.Enrollments.SelectMany(e => e.Payments).Sum(p => p.Amount)
            });

            return Ok(report);
        }

        [HttpGet("revenue-by-course")]
        public async Task<IActionResult> GetRevenueByCourse()
        {
            var courses = await _db.Courses
                .Include(c => c.Category)
                .Include(c => c.Enrollments)
                    .ThenInclude(e => e.Payments)
                .ToListAsync();

            var report = courses.Select(c => new
            {
                c.Id,
                c.Name,
                Category = c.Category?.Name ?? "",
                EnrollmentsCount = c.Enrollments.Count,
                TotalExpected = c.Enrollments.Sum(e => e.TotalExpectedAmount),
                TotalCollected = c.Enrollments.SelectMany(e => e.Payments).Sum(p => p.Amount),
                Outstanding = c.Enrollments.Sum(e => e.TotalExpectedAmount) - c.Enrollments.SelectMany(e => e.Payments).Sum(p => p.Amount)
            });

            return Ok(report);
        }

        [HttpGet("room-utilization")]
        public async Task<IActionResult> GetRoomUtilization()
        {
            var rooms = await _db.Rooms
                .Include(r => r.ClassSchedules)
                    .ThenInclude(s => s.TimeSlot)
                .ToListAsync();

            var report = rooms.Select(r => new
            {
                r.Id,
                r.Name,
                r.Capacity,
                r.Status,
                WeeklyHours = r.ClassSchedules.Count, // Each session is 1 hour
                ScheduledClasses = r.ClassSchedules.Select(s => new
                {
                    s.DayOfWeek,
                    Time = s.TimeSlot?.Name ?? ""
                }).ToList()
            });

            return Ok(report);
        }

        [HttpGet("instructor-schedules")]
        public async Task<IActionResult> GetInstructorSchedules()
        {
            var instructors = await _db.Instructors
                .Include(i => i.ClassSchedules)
                    .ThenInclude(s => s.ClassSection)
                        .ThenInclude(cs => cs!.Course)
                .Include(i => i.ClassSchedules)
                    .ThenInclude(s => s.TimeSlot)
                .Include(i => i.ClassSchedules)
                    .ThenInclude(s => s.Room)
                .ToListAsync();

            var report = instructors.Select(i => new
            {
                i.Id,
                i.Name,
                i.Specialization,
                WeeklyTeachingHours = i.ClassSchedules.Count,
                Classes = i.ClassSchedules.Select(s => new
                {
                    s.DayOfWeek,
                    Time = s.TimeSlot?.Name ?? "",
                    Course = s.ClassSection?.Course?.Name ?? "",
                    Section = s.ClassSection?.SectionName ?? "",
                    Room = s.Room?.Name ?? ""
                }).ToList()
            });

            return Ok(report);
        }
    }
}

