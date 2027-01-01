using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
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
    // 2026-12-19: server-side pagination + search for Students and
    // Payments. Envelope { data, total, page, totalPages, limit }
    // (payments add summary aggregates); totalPages = 0 when total = 0.
    public class PaginationTests : IDisposable
    {
        private readonly TanaadDbContext _db;
        private readonly string _dbPath;

        public PaginationTests()
        {
            Environment.SetEnvironmentVariable("TANAAD_MANAGER_PASSWORD", "TestManagerPassword123!");
            Environment.SetEnvironmentVariable("TANAAD_CASHIER_PASSWORD", "TestCashierPassword123!");
            _dbPath = Path.Combine(Path.GetTempPath(),
                "TanaadPagination_" + Guid.NewGuid().ToString("N") + ".db");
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

        private async Task<ControllerContext> ContextForAsync(string username)
        {
            var user = await _db.Users.Include(u => u.Role)
                .FirstAsync(u => u.Username == username);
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

        private async Task<StudentsController> StudentsAsAsync(string username) =>
            new StudentsController(_db, new BranchScopeService(_db),
                new MonthlyLedgerService(_db), new SchedulingConflictService(_db))
            { ControllerContext = await ContextForAsync(username) };

        private async Task<PaymentsController> PaymentsAsAsync(string username) =>
            new PaymentsController(_db, new FeeLedgerService(_db),
                new BranchScopeService(_db), new MonthlyLedgerService(_db))
            { ControllerContext = await ContextForAsync(username) };

        private static object? Prop(object obj, string name) =>
            obj.GetType().GetProperty(name)?.GetValue(obj);

        private static (List<object> Data, int Total, int Page, int TotalPages, int Limit)
            Envelope(IActionResult result)
        {
            var ok = Assert.IsType<OkObjectResult>(result);
            var value = ok.Value!;
            var data = ((IEnumerable)Prop(value, "data")!).Cast<object>().ToList();
            return (data,
                (int)Prop(value, "total")!,
                (int)Prop(value, "page")!,
                (int)Prop(value, "totalPages")!,
                (int)Prop(value, "limit")!);
        }

        private async Task<List<Student>> SeedStudentsAsync(
            int count, int? branchId, string namePrefix = "Paged Student")
        {
            var students = new List<Student>();
            for (var i = 1; i <= count; i++)
            {
                var student = new Student
                {
                    StudentId = $"TC-PAGE-{namePrefix.GetHashCode() & 0xffff}-{i:D3}",
                    FullName = $"{namePrefix} {i:D2}",
                    Gender = "Male",
                    Phone = $"0634000{i:D3}",
                    City = "Hargeisa",
                    Status = "Active",
                    RegistrationDate = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc).AddDays(i),
                    CreatedAt = DateTime.UtcNow,
                    BranchId = branchId,
                    OriginalBranchId = branchId
                };
                _db.Students.Add(student);
                students.Add(student);
            }
            await _db.SaveChangesAsync();
            return students;
        }

        [Fact]
        public async Task Students_Pages_Are_Disjoint_With_Accurate_Totals()
        {
            var branch = await _db.Branches.OrderBy(b => b.Id).FirstAsync();
            await SeedStudentsAsync(30, branch.Id);
            var controller = await StudentsAsAsync("manager");

            var page1 = Envelope(await controller.GetStudents(
                null, null, null, null, page: 1, limit: 25));
            Assert.Equal(30, page1.Total);
            Assert.Equal(2, page1.TotalPages);
            Assert.Equal(1, page1.Page);
            Assert.Equal(25, page1.Limit);
            Assert.Equal(25, page1.Data.Count);

            var page2 = Envelope(await controller.GetStudents(
                null, null, null, null, page: 2, limit: 25));
            Assert.Equal(30, page2.Total);
            Assert.Equal(5, page2.Data.Count);

            var ids1 = page1.Data.Select(r => (int)Prop(r, "Id")!).ToHashSet();
            var ids2 = page2.Data.Select(r => (int)Prop(r, "Id")!).ToHashSet();
            Assert.Empty(ids1.Intersect(ids2));

            // Page beyond the end: empty data, correct totals.
            var page3 = Envelope(await controller.GetStudents(
                null, null, null, null, page: 3, limit: 25));
            Assert.Equal(30, page3.Total);
            Assert.Equal(2, page3.TotalPages);
            Assert.Empty(page3.Data);
        }

        [Fact]
        public async Task Students_Search_And_Limit_Clamp()
        {
            var branch = await _db.Branches.OrderBy(b => b.Id).FirstAsync();
            await SeedStudentsAsync(12, branch.Id, "Amina Search");
            await SeedStudentsAsync(3, branch.Id, "Bilal Other");
            var controller = await StudentsAsAsync("manager");

            var searched = Envelope(await controller.GetStudents(
                "amina", null, null, null, page: 1, limit: 5));
            Assert.Equal(12, searched.Total);
            Assert.Equal(3, searched.TotalPages);
            Assert.Equal(5, searched.Data.Count);
            Assert.All(searched.Data, row =>
                Assert.Contains("Amina", (string)Prop(row, "FullName")!));

            // limit clamps to 100; page clamps to >= 1.
            var clamped = Envelope(await controller.GetStudents(
                null, null, null, null, page: 0, limit: 500));
            Assert.Equal(100, clamped.Limit);
            Assert.Equal(1, clamped.Page);
            Assert.Equal(15, clamped.Data.Count);

            var none = Envelope(await controller.GetStudents(
                "no-such-person", null, null, null));
            Assert.Equal(0, none.Total);
            Assert.Equal(0, none.TotalPages);
            Assert.Empty(none.Data);
        }

        [Fact]
        public async Task Students_Branch_Scope_Still_Applies()
        {
            var branches = await _db.Branches.OrderBy(b => b.Id).ToListAsync();
            var cashier = await _db.Users.FirstAsync(u => u.Username == "cashier");
            var ownBranchId = cashier.BranchId ?? branches[0].Id;
            var otherBranchId = branches.First(b => b.Id != ownBranchId).Id;
            await SeedStudentsAsync(3, ownBranchId, "Own Branch");
            await SeedStudentsAsync(2, otherBranchId, "Other Branch");

            var asCashier = Envelope(await (await StudentsAsAsync("cashier"))
                .GetStudents(null, null, null, null));
            Assert.Equal(3, asCashier.Total);

            var asManager = Envelope(await (await StudentsAsAsync("manager"))
                .GetStudents(null, null, null, null));
            Assert.Equal(5, asManager.Total);
        }

        [Fact]
        public async Task Students_Derived_Payment_And_Month_Filters()
        {
            var branch = await _db.Branches.OrderBy(b => b.Id).FirstAsync();
            var course = await _db.Courses.FirstAsync(c => c.Code == "BCA-01");
            var intake = await _db.Intakes.OrderBy(i => i.StartDate).FirstAsync();
            var somaliaNow = DateTime.UtcNow.AddHours(3);
            var month = somaliaNow.ToString("yyyy-MM", CultureInfo.InvariantCulture);
            var monthStart = new DateTime(somaliaNow.Year, somaliaNow.Month, 1,
                0, 0, 0, DateTimeKind.Utc);

            async Task<Student> EnrolledAsync(string code, string name, decimal paymentAmount)
            {
                var student = new Student
                {
                    StudentId = code, FullName = name, Gender = "Female",
                    Phone = "0634999000", City = "Hargeisa", Status = "Active",
                    RegistrationDate = monthStart, CreatedAt = DateTime.UtcNow,
                    BranchId = branch.Id, OriginalBranchId = branch.Id
                };
                _db.Students.Add(student);
                await _db.SaveChangesAsync();
                var enrollment = new Enrollment
                {
                    StudentId = student.Id, CourseId = course.Id, IntakeId = intake.Id,
                    ScheduleType = "Normal", StartDate = monthStart,
                    ExpectedEndDate = monthStart.AddMonths(3),
                    TuitionFee = 17m, CertificateFee = 25m,
                    TotalExpectedAmount = 42m, Status = "Active", BranchId = branch.Id
                };
                _db.Enrollments.Add(enrollment);
                await _db.SaveChangesAsync();
                if (paymentAmount > 0m)
                {
                    _db.Payments.Add(new Payment
                    {
                        ReceiptNumber = "REC-DERIVED-" + code,
                        StudentId = student.Id, EnrollmentId = enrollment.Id,
                        Amount = paymentAmount, PaymentDate = DateTime.UtcNow,
                        PaymentMethod = "Cash", RecordedBy = "Manager",
                        FeeMonth = month, BranchId = branch.Id,
                        CreatedAt = DateTime.UtcNow
                    });
                    await _db.SaveChangesAsync();
                }
                return student;
            }

            await EnrolledAsync("TC-DER-UNPAID", "Derived Unpaid", paymentAmount: 0m);
            await EnrolledAsync("TC-DER-PAID", "Derived Paid", paymentAmount: 17m);
            await EnrolledAsync("TC-DER-PART", "Derived Part Paid", paymentAmount: 5m);
            await SeedStudentsAsync(1, branch.Id, "Derived NoEnrollment");

            var controller = await StudentsAsAsync("manager");

            var unpaid = Envelope(await controller.GetStudents(
                null, null, null, null, paymentStatus: "Unpaid"));
            Assert.Equal(1, unpaid.Total);
            Assert.Equal("Derived Unpaid", (string)Prop(unpaid.Data[0], "FullName")!);

            var paidThatMonth = Envelope(await controller.GetStudents(
                null, null, null, null, month: month, monthStatus: "paid"));
            Assert.Equal(1, paidThatMonth.Total);
            Assert.Equal("Derived Paid", (string)Prop(paidThatMonth.Data[0], "FullName")!);

            var missingThatMonth = Envelope(await controller.GetStudents(
                null, null, null, null, month: month, monthStatus: "missing"));
            Assert.Equal(2, missingThatMonth.Total);
            Assert.Contains(missingThatMonth.Data, row => (string)Prop(row, "FullName")! == "Derived Part Paid");
            Assert.Contains(missingThatMonth.Data, row => (string)Prop(row, "FullName")! == "Derived Unpaid");

            // The first-month payment covers two fees. The second month
            // counts as paid even though it has no receipt tagged to it.
            var nextMonth = monthStart.AddMonths(1).ToString("yyyy-MM", CultureInfo.InvariantCulture);
            var paidAhead = Envelope(await controller.GetStudents(
                null, null, null, null, month: nextMonth, monthStatus: "paid"));
            Assert.Equal(1, paidAhead.Total);
            Assert.Equal("Derived Paid", (string)Prop(paidAhead.Data[0], "FullName")!);

            // Month alone shows everyone scheduled for a fee in that month.
            var monthOnly = Envelope(await controller.GetStudents(
                null, null, null, null, month: month));
            Assert.Equal(3, monthOnly.Total);
        }

        private async Task<(Student Student, Enrollment Enrollment)> SeedEnrollmentAsync(
            int branchId, string code = "TC-PAY-1")
        {
            var course = await _db.Courses.FirstAsync(c => c.Code == "BCA-01");
            var intake = await _db.Intakes.OrderBy(i => i.StartDate).FirstAsync();
            var student = new Student
            {
                StudentId = code, FullName = "Payment Pager", Gender = "Male",
                Phone = "0634888000", City = "Hargeisa", Status = "Active",
                RegistrationDate = DateTime.UtcNow, CreatedAt = DateTime.UtcNow,
                BranchId = branchId, OriginalBranchId = branchId
            };
            _db.Students.Add(student);
            await _db.SaveChangesAsync();
            var enrollment = new Enrollment
            {
                StudentId = student.Id, CourseId = course.Id, IntakeId = intake.Id,
                ScheduleType = "Normal", StartDate = DateTime.UtcNow,
                ExpectedEndDate = DateTime.UtcNow.AddMonths(3),
                TuitionFee = 17m, CertificateFee = 25m,
                TotalExpectedAmount = 42m, Status = "Active", BranchId = branchId
            };
            _db.Enrollments.Add(enrollment);
            await _db.SaveChangesAsync();
            return (student, enrollment);
        }

        [Fact]
        public async Task Directed_Fee_Payment_Leaves_Older_Fee_Unpaid_And_Void_Restores_Selected_Month()
        {
            var branch = await _db.Branches.OrderBy(b => b.Id).FirstAsync();
            var (student, enrollment) = await SeedEnrollmentAsync(branch.Id);
            var localNow = DateTime.UtcNow.AddHours(3);
            var currentMonth = new DateTime(localNow.Year, localNow.Month, 1, 0, 0, 0, DateTimeKind.Utc);
            enrollment.StartDate = currentMonth.AddMonths(-1);
            await _db.SaveChangesAsync();
            string month = currentMonth.ToString("yyyy-MM", CultureInfo.InvariantCulture);
            var controller = await PaymentsAsAsync("manager");
            var request = new RecordPaymentRequest
            {
                StudentId = student.Id, EnrollmentId = enrollment.Id, Amount = 8m,
                PaymentMethod = "Cash", FeeMonth = month, ApplyToFeeMonth = true,
                Notes = "Voucher 042", IdempotencyKey = "direct-month-test"
            };

            Assert.IsType<BadRequestObjectResult>(await controller.RecordPayment(request));
            Assert.False(await _db.Payments.AnyAsync());
            request.Amount = 7m;
            var created = Assert.IsType<CreatedAtActionResult>(await controller.RecordPayment(request));
            var receipt = Assert.IsType<PaymentReceiptDto>(Prop(created.Value!, "receipt"));
            Assert.True(receipt.ApplyToFeeMonth);
            Assert.Equal(month, receipt.FeeMonth);
            Assert.Equal("Voucher 042", receipt.Notes);
            Assert.Equal(10m, receipt.DueNowAmount);
            Assert.IsType<CreatedAtActionResult>(await controller.RecordPayment(request));
            Assert.Equal(1, await _db.Payments.CountAsync());
            request.ApplyToFeeMonth = false;
            Assert.IsType<BadRequestObjectResult>(await controller.RecordPayment(request));

            var ledgerService = new MonthlyLedgerService(_db);
            var ledger = (await ledgerService.BuildAsync(enrollment.Id))!;
            Assert.Equal("Missing", ledger.Months[0].Status);
            Assert.Equal("Paid", ledger.Months[1].Status);

            await new FeeLedgerService(_db).RecordPaymentAsync(student.Id, enrollment.Id,
                10m, "Cash", "Manager", "", null, month);
            ledger = (await ledgerService.BuildAsync(enrollment.Id))!;
            Assert.Equal(0m, ledger.DueNowAmount);
            Assert.IsType<OkObjectResult>(await controller.VoidPayment(receipt.PaymentId,
                new VoidPaymentRequest { Reason = "Voucher cancelled" }));
            ledger = (await ledgerService.BuildAsync(enrollment.Id))!;
            Assert.Equal("Paid", ledger.Months[0].Status);
            Assert.Equal("Missing", ledger.Months[1].Status);
            Assert.Equal(7m, ledger.DueNowAmount);
        }

        [Fact]
        public async Task Payments_Pages_Search_Clamp_And_Summary()
        {
            var branch = await _db.Branches.OrderBy(b => b.Id).FirstAsync();
            var (student, enrollment) = await SeedEnrollmentAsync(branch.Id);
            var feeMonth = DateTime.UtcNow.ToString("yyyy-MM", CultureInfo.InvariantCulture);
            for (var i = 1; i <= 30; i++)
            {
                _db.Payments.Add(new Payment
                {
                    ReceiptNumber = $"REC-PAGE-{i:D3}",
                    StudentId = student.Id, EnrollmentId = enrollment.Id,
                    Amount = 10m,
                    PaymentDate = DateTime.UtcNow,
                    PaymentMethod = i % 2 == 0 ? "Zaad" : "Cash",
                    RecordedBy = "Manager",
                    IsVoided = i == 30,
                    FeeMonth = feeMonth, BranchId = branch.Id,
                    CreatedAt = DateTime.UtcNow
                });
            }
            await _db.SaveChangesAsync();
            var controller = await PaymentsAsAsync("manager");

            var result = await controller.GetPayments(
                null, null, null, null, null, null, null, null, null,
                page: 1, limit: 25);
            var page1 = Envelope(result);
            Assert.Equal(30, page1.Total);
            Assert.Equal(2, page1.TotalPages);
            Assert.Equal(25, page1.Data.Count);

            var summary = Prop(Assert.IsType<OkObjectResult>(result).Value!, "summary")!;
            Assert.Equal(290m, (decimal)Prop(summary, "collectedThisMonth")!);
            Assert.Equal(30, (int)Prop(summary, "totalPayments")!);
            Assert.Equal(1, (int)Prop(summary, "voidedCount")!);
            Assert.Equal(290m, (decimal)Prop(summary, "filteredCollected")!);

            var page2 = Envelope(await controller.GetPayments(
                null, null, null, null, null, null, null, null, null,
                page: 2, limit: 25));
            Assert.Equal(5, page2.Data.Count);
            var ids1 = page1.Data.Select(r => (int)Prop(r, "Id")!).ToHashSet();
            var ids2 = page2.Data.Select(r => (int)Prop(r, "Id")!).ToHashSet();
            Assert.Empty(ids1.Intersect(ids2));

            // Search narrows total; summary stays unfiltered,
            // filteredCollected follows the filter.
            var searchedResult = await controller.GetPayments(
                null, null, null, null, null, "REC-PAGE-01", null, null, null);
            var searched = Envelope(searchedResult);
            Assert.Equal(10, searched.Total); // REC-PAGE-010 .. REC-PAGE-019
            var searchedSummary = Prop(
                Assert.IsType<OkObjectResult>(searchedResult).Value!, "summary")!;
            Assert.Equal(30, (int)Prop(searchedSummary, "totalPayments")!);
            Assert.Equal(100m, (decimal)Prop(searchedSummary, "filteredCollected")!);

            var clamped = Envelope(await controller.GetPayments(
                null, null, null, null, null, null, null, null, null,
                page: 0, limit: 500));
            Assert.Equal(100, clamped.Limit);
            Assert.Equal(1, clamped.Page);
            Assert.Equal(30, clamped.Data.Count);
        }

        [Fact]
        public async Task Payments_Branch_Scope_Still_Applies()
        {
            var branches = await _db.Branches.OrderBy(b => b.Id).ToListAsync();
            var cashier = await _db.Users.FirstAsync(u => u.Username == "cashier");
            var ownBranchId = cashier.BranchId ?? branches[0].Id;
            var otherBranchId = branches.First(b => b.Id != ownBranchId).Id;

            foreach (var (branchId, code, count) in new[]
                     { (ownBranchId, "TC-PAY-OWN", 2), (otherBranchId, "TC-PAY-OTHER", 3) })
            {
                var (student, enrollment) = await SeedEnrollmentAsync(branchId, code);
                for (var i = 1; i <= count; i++)
                {
                    _db.Payments.Add(new Payment
                    {
                        ReceiptNumber = $"REC-{code}-{i}",
                        StudentId = student.Id, EnrollmentId = enrollment.Id,
                        Amount = 10m, PaymentDate = DateTime.UtcNow,
                        PaymentMethod = "Cash", RecordedBy = "Manager",
                        FeeMonth = "", BranchId = branchId,
                        CreatedAt = DateTime.UtcNow
                    });
                }
                await _db.SaveChangesAsync();
            }

            var asCashier = Envelope(await (await PaymentsAsAsync("cashier"))
                .GetPayments(null, null, null, null, null, null, null, null, null));
            Assert.Equal(2, asCashier.Total);

            var asManager = Envelope(await (await PaymentsAsAsync("manager"))
                .GetPayments(null, null, null, null, null, null, null, null, null));
            Assert.Equal(5, asManager.Total);
        }
    }
}
