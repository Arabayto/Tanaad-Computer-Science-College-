using System;
using System.Collections;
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
    // 2026-12-16 night: Mubarik — no total of all months anywhere.
    // Money is stage truth: due now, missing months, stages paid,
    // paid so far. Register/bulk/backend stage schedules agree.
    public class NoGrandTotalTests : IDisposable
    {
        private readonly TanaadDbContext _db;
        private readonly string _dbPath;

        public NoGrandTotalTests()
        {
            Environment.SetEnvironmentVariable("TANAAD_MANAGER_PASSWORD", "TestManagerPassword123!");
            Environment.SetEnvironmentVariable("TANAAD_CASHIER_PASSWORD", "TestCashierPassword123!");
            _dbPath = Path.Combine(Path.GetTempPath(),
                "TanaadNoTotal_" + Guid.NewGuid().ToString("N") + ".db");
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
            var user = await _db.Users.Include(u => u.Role)
                .FirstAsync(u => u.Username == "manager");
            var identity = new ClaimsIdentity(new[]
            {
                new Claim(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
                new Claim(ClaimTypes.Role, user.Role!.Name),
                new Claim(ClaimTypes.GivenName, user.FullName)
            }, "test");
            return new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = new ClaimsPrincipal(identity)
                }
            };
        }

        private async Task<Student> SeedStudentAsync(string phone)
        {
            var branch = await _db.Branches.OrderBy(b => b.Id).FirstAsync();
            var student = new Student
            {
                StudentId = "TC-NT-" + Guid.NewGuid().ToString("N")[..6],
                FullName = "No Total Test", Gender = "Male", Phone = phone,
                Status = "Active", BranchId = branch.Id, OriginalBranchId = branch.Id
            };
            _db.Students.Add(student);
            await _db.SaveChangesAsync();
            return student;
        }

        private async Task<Enrollment> SeedEnrollmentAsync(
            string courseCode, DateTime start, decimal tuition,
            decimal certificate, decimal discount = 0m)
        {
            var branch = await _db.Branches.OrderBy(b => b.Id).FirstAsync();
            var course = await _db.Courses.Include(c => c.Category)
                .FirstAsync(c => c.Code == courseCode);
            var intake = await _db.Intakes.OrderBy(i => i.StartDate).FirstAsync();
            var student = await SeedStudentAsync("0634999" + Random.Shared.Next(100, 999));
            var enrollment = new Enrollment
            {
                StudentId = student.Id, CourseId = course.Id, IntakeId = intake.Id,
                BranchId = branch.Id, ScheduleType = "Normal", StartDate = start,
                ExpectedEndDate = start.AddMonths(9), TuitionFee = tuition,
                CertificateFee = certificate, Discount = discount,
                TotalExpectedAmount = tuition + certificate - discount,
                Status = "Active"
            };
            _db.Enrollments.Add(enrollment);
            await _db.SaveChangesAsync();
            return enrollment;
        }

        private static DateTime MonthStart(int monthsAgo) =>
            new DateTime(DateTime.UtcNow.Year, DateTime.UtcNow.Month, 1,
                0, 0, 0, DateTimeKind.Utc).AddMonths(-monthsAgo);

        [Fact]
        public async Task Register_And_Bulk_Diploma_Stage_Schedules_Agree()
        {
            var diploma = await _db.Courses.FirstAsync(c => c.Code == "DIP-ICT");
            var intake = await _db.Intakes
                .Where(i => i.RegistrationOpen).OrderBy(i => i.StartDate).FirstAsync();
            var student = await SeedStudentAsync("0634888001");

            // Register path, even with the old buggy client values
            // (tuition $15, certificate $0) still sent: ignored.
            var enrollments = new EnrollmentsController(_db,
                new SchedulingConflictService(_db), new BranchScopeService(_db),
                new MonthlyLedgerService(_db))
            { ControllerContext = await AdminContextAsync() };
            var created = await enrollments.CreateEnrollment(new CreateEnrollmentRequest
            {
                StudentId = student.Id, CourseId = diploma.Id, IntakeId = intake.Id,
                ScheduleType = "Normal", StartDate = DateTime.UtcNow,
                TuitionFee = 15m, CertificateFee = 0m, Discount = 0m
            });
            Assert.IsType<OkObjectResult>(created);
            var registerEnrollment = await _db.Enrollments.AsNoTracking()
                .FirstAsync(e => e.StudentId == student.Id);
            Assert.Equal(135m, registerEnrollment.TuitionFee);
            Assert.Equal(65m, registerEnrollment.CertificateFee);

            // Bulk path for the same course.
            var branch = await _db.Branches.OrderBy(b => b.Id).FirstAsync();
            var module = await _db.CurriculumModules
                .Where(m => m.CourseId == diploma.Id && m.IsActive)
                .OrderBy(m => m.SequenceOrder).FirstAsync();
            var slot = await _db.TimeSlots.Where(t => t.IsActive)
                .OrderBy(t => t.Id).FirstAsync();
            var students = new StudentsController(_db, new BranchScopeService(_db),
                new MonthlyLedgerService(_db), new SchedulingConflictService(_db))
            { ControllerContext = await AdminContextAsync() };
            var bulk = await students.BulkImportStudents(new BulkImportStudentsRequest
            {
                ImportId = "no-total-1", BranchId = branch.Id,
                CourseId = diploma.Id, ModuleId = module.Id,
                IntakeId = intake.Id, TimeSlotId = slot.Id,
                Rows = new List<BulkImportStudentRow>
                {
                    new BulkImportStudentRow
                    {
                        RowIndex = 1, FullName = "Bulk Diploma",
                        Phone = "0634888002", Gender = "Female",
                        FirstPayment = 15m, PaymentMethod = "Cash"
                    }
                }
            });
            Assert.IsType<OkObjectResult>(bulk);
            var bulkStudent = await _db.Students.FirstAsync(s => s.Phone == "0634888002");
            var bulkEnrollment = await _db.Enrollments.AsNoTracking()
                .FirstAsync(e => e.StudentId == bulkStudent.Id);
            Assert.Equal(registerEnrollment.TuitionFee, bulkEnrollment.TuitionFee);
            Assert.Equal(registerEnrollment.CertificateFee, bulkEnrollment.CertificateFee);
            Assert.Equal(registerEnrollment.TotalExpectedAmount,
                bulkEnrollment.TotalExpectedAmount); // internal stage math only
        }

        [Fact]
        public async Task Diploma_Mid_Course_Due_Now_Is_Missing_Stages_Only()
        {
            // Started 3 months ago: stages 1-4 due. Paid stages 1-2
            // ($30). Due now = stages 3+4 = $30, never future stages.
            var enrollment = await SeedEnrollmentAsync("DIP-ICT", MonthStart(3), 120m, 65m);
            var fees = new FeeLedgerService(_db);
            await fees.RecordPaymentAsync(enrollment.StudentId, enrollment.Id,
                30m, "Cash", "Manager", "");

            var ledger = await new MonthlyLedgerService(_db).BuildAsync(enrollment.Id);
            Assert.NotNull(ledger);
            Assert.Equal(30m, ledger!.DueNowAmount);
            Assert.Equal(30m, ledger.MissingMonthsDue);
            Assert.Equal(2, ledger.MissingMonths.Count);
            Assert.Equal(2, ledger.PaidStages);
            Assert.Equal(9, ledger.TotalStages);
            Assert.False(ledger.UpToDate);
            Assert.Equal("Partial", ledger.PaymentStatus);
            Assert.Equal(30m, ledger.PaidSoFar);
        }

        [Fact]
        public async Task Basic_Month2_Due_Now_And_Up_To_Date_Status()
        {
            // Month 1 paid, now in Month 2: due now is Month 2's $7.
            var enrollment = await SeedEnrollmentAsync("BCA-01", MonthStart(1), 17m, 25m);
            var fees = new FeeLedgerService(_db);
            await fees.RecordPaymentAsync(enrollment.StudentId, enrollment.Id,
                10m, "Zaad", "Manager", "");
            var ledger = await new MonthlyLedgerService(_db).BuildAsync(enrollment.Id);
            Assert.Equal(7m, ledger!.DueNowAmount);
            Assert.Equal("Partial", ledger.PaymentStatus);

            // Pay Month 2: up to date even though Month 3 ($25) is ahead.
            await fees.RecordPaymentAsync(enrollment.StudentId, enrollment.Id,
                7m, "Zaad", "Manager", "");
            ledger = await new MonthlyLedgerService(_db).BuildAsync(enrollment.Id);
            Assert.Equal(0m, ledger!.DueNowAmount);
            Assert.True(ledger.UpToDate);
            Assert.False(ledger.AllStagesPaid);
            Assert.Equal("Paid", ledger.PaymentStatus); // due-to-date
            Assert.Equal(2, ledger.PaidStages);
            Assert.Equal(3, ledger.TotalStages);
        }

        [Fact]
        public async Task Intake_Collected_Has_No_Total_Denominator()
        {
            var controller = new IntakesController(_db, new BranchScopeService(_db),
                new MonthlyLedgerService(_db))
            { ControllerContext = await AdminContextAsync() };
            var ok = Assert.IsType<OkObjectResult>(await controller.GetIntakes());
            var rows = ((IEnumerable)ok.Value!).Cast<object>().ToList();
            Assert.NotEmpty(rows);
            foreach (var row in rows)
            {
                var props = row.GetType().GetProperties().Select(p => p.Name).ToList();
                Assert.DoesNotContain("TotalFeesExpected", props);
                Assert.DoesNotContain("RemainingBalance", props);
                Assert.DoesNotContain("TotalRevenueExpected", props);
                Assert.Contains("TotalFeesCollected", props);
                Assert.Contains("DueNowAmount", props);
            }
        }

        [Fact]
        public async Task Discount_And_Overpayment_Messages_Print_No_Grand_Total()
        {
            var diploma = await _db.Courses.FirstAsync(c => c.Code == "DIP-ICT");
            var intake = await _db.Intakes
                .Where(i => i.RegistrationOpen).OrderBy(i => i.StartDate).FirstAsync();
            var student = await SeedStudentAsync("0634888003");
            var enrollments = new EnrollmentsController(_db,
                new SchedulingConflictService(_db), new BranchScopeService(_db),
                new MonthlyLedgerService(_db))
            { ControllerContext = await AdminContextAsync() };
            var bad = await enrollments.CreateEnrollment(new CreateEnrollmentRequest
            {
                StudentId = student.Id, CourseId = diploma.Id, IntakeId = intake.Id,
                ScheduleType = "Normal", StartDate = DateTime.UtcNow,
                Discount = 9999m
            });
            var badRequest = Assert.IsType<BadRequestObjectResult>(bad);
            var message = badRequest.Value!.GetType()
                .GetProperty("message")!.GetValue(badRequest.Value)!.ToString()!;
            Assert.DoesNotContain("185", message);
            Assert.DoesNotContain("9999", message);

            var enrollment = await SeedEnrollmentAsync("DIP-ICT", MonthStart(0), 120m, 65m);
            var fees = new FeeLedgerService(_db);
            var ex = await Assert.ThrowsAsync<InvalidOperationException>(() =>
                fees.RecordPaymentAsync(enrollment.StudentId, enrollment.Id,
                    9999m, "Cash", "Manager", ""));
            Assert.DoesNotContain("185", ex.Message);
            Assert.DoesNotContain("9999", ex.Message);
            Assert.Contains("outstanding fees", ex.Message);
        }

        [Fact]
        public async Task Reconcile_One_Stage_Totals_Repairs_Register_Bug_Only()
        {
            // The bug shape: Diploma tuition $15, certificate $0.
            var broken = await SeedEnrollmentAsync("DIP-ICT", MonthStart(1), 15m, 0m);
            var fees = new FeeLedgerService(_db);
            await fees.RecordPaymentAsync(broken.StudentId, broken.Id,
                15m, "Cash", "Manager", "");
            // A correct enrollment must be left alone.
            var correct = await SeedEnrollmentAsync("DIP-ICT", MonthStart(1), 120m, 65m);
            // Basic old whole-course split normalizes too.
            var basic = await SeedEnrollmentAsync("BCA-01", MonthStart(0), 42m, 0m);

            var lines = StageFeeSchedule.ReconcileOneStageTotals(_db);
            Assert.Contains(lines, l => l.Contains($"#{broken.Id}"));

            var repaired = await _db.Enrollments.AsNoTracking()
                .FirstAsync(e => e.Id == broken.Id);
            Assert.Equal(120m, repaired.TuitionFee);
            Assert.Equal(65m, repaired.CertificateFee);
            Assert.Equal(1, await _db.Payments.CountAsync(
                p => p.EnrollmentId == broken.Id && !p.IsVoided)); // history untouched

            var untouched = await _db.Enrollments.AsNoTracking()
                .FirstAsync(e => e.Id == correct.Id);
            Assert.Equal(120m, untouched.TuitionFee);
            Assert.Equal(65m, untouched.CertificateFee);

            var basicFixed = await _db.Enrollments.AsNoTracking()
                .FirstAsync(e => e.Id == basic.Id);
            Assert.Equal(17m, basicFixed.TuitionFee);
            Assert.Equal(25m, basicFixed.CertificateFee);

            // Idempotent.
            Assert.Empty(StageFeeSchedule.ReconcileOneStageTotals(_db));
        }

        [Fact]
        public void Dtos_Carry_No_Grand_Total_Fields()
        {
            foreach (var type in new[]
            {
                typeof(MonthlyLedgerDto), typeof(PaymentReceiptDto),
                typeof(EnrollmentBalanceDto)
            })
            {
                var props = type.GetProperties().Select(p => p.Name).ToList();
                Assert.DoesNotContain("TotalExpected", props);
                Assert.DoesNotContain("TotalExpectedAmount", props);
                Assert.DoesNotContain("RemainingBalance", props);
                Assert.DoesNotContain("PreviousBalance", props);
            }
        }
    }
}
