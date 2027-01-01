using System;
using System.Collections.Generic;
using System.IdentityModel.Tokens.Jwt;
using System.IO;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TanaadCollege.Api.Controllers;
using TanaadCollege.Api.Data;
using TanaadCollege.Api.DTOs;
using TanaadCollege.Api.Models;
using TanaadCollege.Api.Services;
using Xunit;

namespace TanaadCollege.Tests
{
    // 2026-12-16 improvements: branch separation defaults, Diploma ICT
    // components, monthly payment ledger, bulk batch move, attendance.
    public class ImprovementsTests : IDisposable
    {
        private readonly TanaadDbContext _db;
        private readonly string _dbPath;

        public ImprovementsTests()
        {
            Environment.SetEnvironmentVariable("TANAAD_MANAGER_PASSWORD", "TestManagerPassword123!");
            Environment.SetEnvironmentVariable("TANAAD_CASHIER_PASSWORD", "TestCashierPassword123!");
            _dbPath = Path.Combine(Path.GetTempPath(), "TanaadImprovements_" + Guid.NewGuid().ToString("N") + ".db");
            var options = new DbContextOptionsBuilder<TanaadDbContext>()
                .UseSqlite($"Data Source={_dbPath}")
                .Options;
            _db = new TanaadDbContext(options);
            DbInitializer.Initialize(_db);
        }

        public void Dispose()
        {
            _db.Dispose();
            SqliteConnection.ClearAllPools();
            try { File.Delete(_dbPath); } catch { }
        }

        private async Task<ControllerContext> AdminContextAsync()
        {
            var admin = await _db.Users.Include(u => u.Role).FirstAsync(u => u.Username == "manager");
            var identity = new ClaimsIdentity(new[]
            {
                new Claim(JwtRegisteredClaimNames.Sub, admin.Id.ToString()),
                new Claim(ClaimTypes.Role, "Manager")
            }, "test");
            return new ControllerContext
            {
                HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(identity) }
            };
        }

        [Fact]
        public async Task Diploma_Has_Exact_Eight_Components_And_Basic_Cycle_Untouched()
        {
            var diploma = await _db.Courses.Include(c => c.Modules).FirstAsync(c => c.Code == "DIP-ICT");
            var names = diploma.Modules.Where(m => m.IsActive)
                .OrderBy(m => m.SequenceOrder).Select(m => m.Name).ToList();
            Assert.Equal(new[]
            {
                "A+ Month 1", "A+ Month 2", "Multimedia", "Web Design",
                "Web Development (JavaScript)", "Networking", "Database", "Programming (C#)"
            }, names);

            Assert.Equal(9, diploma.DurationMonths);
            var programming = Assert.Single(diploma.Modules, m => m.Name == "Programming (C#)");
            Assert.Equal(2, programming.DurationMonths);
            Assert.Equal(8, programming.StartMonth);
            Assert.Equal(9, programming.EndMonth);

            var basic = await _db.Courses.Include(c => c.Modules).FirstAsync(c => c.Code == "BCA-01");
            Assert.Contains(basic.Modules, m => m.Name == "MS Access & MS PowerPoint");
            Assert.Contains(basic.Modules, m => m.Name == "Computer Ethics & Internet Training");
            var items = await _db.FeeStructureItems
                .Where(i => i.FeeStructure != null && i.FeeStructure.CourseId == basic.Id)
                .OrderBy(i => i.SequenceOrder).ToListAsync();
            Assert.Equal(new[] { 10m, 7m, 25m }, items.Select(i => i.Amount).ToArray());
        }

        [Fact]
        public async Task Branch_Defaults_Manager_All_Cashier_First_Branch()
        {
            var firstBranch = await _db.Branches.OrderBy(b => b.Id).FirstAsync();
            var admin = await _db.Users.FirstAsync(u => u.Username == "manager");
            var staff = await _db.Users.FirstAsync(u => u.Username == "cashier");
            Assert.Null(admin.BranchId); // Manager sees all branches
            Assert.Equal(firstBranch.Id, staff.BranchId);
            Assert.Equal(2, await _db.Branches.CountAsync());
        }

        private async Task<(Student, Enrollment)> SeedBasicAsync(DateTime start, decimal total = 42m)
        {
            var branch = await _db.Branches.OrderBy(b => b.Id).FirstAsync();
            var course = await _db.Courses.FirstAsync(c => c.Code == "BCA-01");
            var intake = await _db.Intakes.OrderBy(i => i.StartDate).FirstAsync();
            var student = new Student
            {
                StudentId = "TC-TEST-" + Guid.NewGuid().ToString("N")[..6],
                FullName = "Monthly Test", Gender = "Male", Phone = "0634000000",
                Status = "Active", BranchId = branch.Id, OriginalBranchId = branch.Id
            };
            _db.Students.Add(student);
            await _db.SaveChangesAsync();
            var enrollment = new Enrollment
            {
                StudentId = student.Id, CourseId = course.Id, IntakeId = intake.Id,
                BranchId = branch.Id, ScheduleType = "Normal", StartDate = start,
                ExpectedEndDate = start.AddMonths(3), TuitionFee = total,
                TotalExpectedAmount = total, Status = "Active"
            };
            _db.Enrollments.Add(enrollment);
            await _db.SaveChangesAsync();
            return (student, enrollment);
        }

        [Fact]
        public async Task Monthly_Ledger_Shows_Missing_Month_And_Per_Month_Balance()
        {
            // Started two months ago, paid Month 1 ($10) only: Month 2 ($7)
            // is missing, Month 3 ($25 certificate) is current/upcoming.
            var start = new DateTime(DateTime.UtcNow.Year, DateTime.UtcNow.Month, 1, 0, 0, 0, DateTimeKind.Utc)
                .AddMonths(-2);
            var (student, enrollment) = await SeedBasicAsync(start);
            var fees = new FeeLedgerService(_db);
            var receipt = await fees.RecordPaymentAsync(student.Id, enrollment.Id, 10m, "Zaad", "Manager", "");
            Assert.Equal(start.ToString("yyyy-MM"), receipt.FeeMonth);

            var ledger = await new MonthlyLedgerService(_db).BuildAsync(enrollment.Id);
            Assert.NotNull(ledger);
            Assert.Equal(3, ledger!.Months.Count);
            Assert.Equal("Paid", ledger.Months[0].Status);
            Assert.Equal(7m, ledger.Months[1].Balance);
            Assert.Contains(ledger.MissingMonths, m => m.Sequence == 2 && m.Balance == 7m);
            // Due now: Month 2 missing $7 + Month 3 current $25.
            Assert.Equal(32m, ledger.DueNowAmount);
            Assert.Equal(32m, ledger.MissingMonthsDue);
            Assert.Equal("Partial", ledger.PaymentStatus);
            Assert.Equal(student.Phone, ledger.StudentPhone);
        }

        [Fact]
        public async Task Bulk_Move_Batch_Preserves_Payments_And_Balances()
        {
            var (student, enrollment) = await SeedBasicAsync(DateTime.UtcNow);
            var fees = new FeeLedgerService(_db);
            await fees.RecordPaymentAsync(student.Id, enrollment.Id, 10m, "Cash", "Manager", "");
            var target = await _db.Intakes.OrderBy(i => i.StartDate).Skip(2).FirstAsync();

            var controller = new EnrollmentsController(_db, new SchedulingConflictService(_db),
                new BranchScopeService(_db), new MonthlyLedgerService(_db))
            { ControllerContext = await AdminContextAsync() };

            var result = await controller.BulkMoveBatch(new BulkMoveBatchRequest
            {
                EnrollmentIds = new List<int> { enrollment.Id },
                TargetIntakeId = target.Id
            });
            Assert.IsType<OkObjectResult>(result);

            var moved = await _db.Enrollments.AsNoTracking().FirstAsync(e => e.Id == enrollment.Id);
            Assert.Equal(target.Id, moved.IntakeId);
            Assert.Equal(1, await _db.Payments.CountAsync(p => p.EnrollmentId == enrollment.Id && !p.IsVoided));
            var ledger = await new MonthlyLedgerService(_db).BuildAsync(enrollment.Id);
            Assert.Equal(0m, ledger!.DueNowAmount); // Month 1 paid, rest upcoming
            Assert.True(ledger.UpToDate);
        }

        [Fact]
        public async Task Attendance_Diploma_Only_Basic_Rejected()
        {
            var branch = await _db.Branches.OrderBy(b => b.Id).FirstAsync();
            var intake = await _db.Intakes.OrderBy(i => i.StartDate).FirstAsync();
            var diploma = await _db.Courses.FirstAsync(c => c.Code == "DIP-ICT");
            var basic = await _db.Courses.FirstAsync(c => c.Code == "BCA-01");
            var dipSection = new ClassSection
            {
                SectionName = "ICT A", CourseId = diploma.Id, IntakeId = intake.Id,
                BranchId = branch.Id, Status = "Active", MaxCapacity = 30
            };
            var basicSection = new ClassSection
            {
                SectionName = "Basic A", CourseId = basic.Id, IntakeId = intake.Id,
                BranchId = branch.Id, Status = "Active", MaxCapacity = 30
            };
            _db.ClassSections.AddRange(dipSection, basicSection);
            await _db.SaveChangesAsync();

            var student = new Student
            {
                StudentId = "TC-ATT-1", FullName = "Attendance Test", Gender = "Female",
                Status = "Active", BranchId = branch.Id, OriginalBranchId = branch.Id
            };
            _db.Students.Add(student);
            await _db.SaveChangesAsync();
            var enrollment = new Enrollment
            {
                StudentId = student.Id, CourseId = diploma.Id, IntakeId = intake.Id,
                BranchId = branch.Id, PrimarySectionId = dipSection.Id, ScheduleType = "Normal",
                StartDate = DateTime.UtcNow, ExpectedEndDate = DateTime.UtcNow.AddMonths(8),
                TuitionFee = 180m, TotalExpectedAmount = 180m, Status = "Active"
            };
            _db.Enrollments.Add(enrollment);
            await _db.SaveChangesAsync();
            _db.EnrollmentSections.Add(new EnrollmentSection
            { EnrollmentId = enrollment.Id, ClassSectionId = dipSection.Id });
            await _db.SaveChangesAsync();

            var controller = new AttendanceController(_db, new BranchScopeService(_db))
            { ControllerContext = await AdminContextAsync() };
            var today = DateTime.UtcNow.Date;

            var ok = await controller.Mark(new AttendanceMarkRequest
            {
                ClassSectionId = dipSection.Id,
                Date = today,
                Marks = new List<AttendanceMarkItem>
                {
                    new() { StudentId = student.Id, EnrollmentId = enrollment.Id, Status = "Absent" }
                }
            });
            Assert.IsType<OkObjectResult>(ok);
            Assert.Equal(1, await _db.AttendanceRecords.CountAsync(r => r.Status == "Absent"));

            var rejected = await controller.Mark(new AttendanceMarkRequest
            {
                ClassSectionId = basicSection.Id,
                Date = today,
                Marks = new List<AttendanceMarkItem>
                {
                    new() { StudentId = student.Id, EnrollmentId = enrollment.Id, Status = "Present" }
                }
            });
            Assert.IsType<BadRequestObjectResult>(rejected);
        }

        [Fact]
        public void ClassSection_Status_Defaults_Active()
        {
            var request = new CreateClassSectionRequest { SectionName = "A", CourseId = 1, IntakeId = 1 };
            Assert.True(string.IsNullOrWhiteSpace(request.Status) || request.Status == "Active");
            Assert.Equal("Active", new ClassSection().Status);
        }
    }
}
