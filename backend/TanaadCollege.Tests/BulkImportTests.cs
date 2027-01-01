using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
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
using Xunit.Abstractions;

namespace TanaadCollege.Tests
{
    // 2026-12-16 evening: intake code/date reconciliation, intake stats
    // derivation, Room/Instructor status, student bulk upload.
    public class BulkImportTests : IDisposable
    {
        private readonly TanaadDbContext _db;
        private readonly string _dbPath;
        private readonly ITestOutputHelper _output;

        public BulkImportTests(ITestOutputHelper output)
        {
            _output = output;
            Environment.SetEnvironmentVariable("TANAAD_MANAGER_PASSWORD", "TestManagerPassword123!");
            Environment.SetEnvironmentVariable("TANAAD_CASHIER_PASSWORD", "TestCashierPassword123!");
            _dbPath = Path.Combine(Path.GetTempPath(),
                "TanaadBulk_" + Guid.NewGuid().ToString("N") + ".db");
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

        private static object? Prop(object obj, string name) =>
            obj.GetType().GetProperty(name)?.GetValue(obj);

        private static List<object> Rows(IActionResult result)
        {
            var ok = Assert.IsType<OkObjectResult>(result);
            return ((IEnumerable)ok.Value!).Cast<object>().ToList();
        }

        // ---------------- Intake naming / reconciliation ----------------

        [Fact]
        public void AlignDatesToName_Only_Month_Names()
        {
            var (start, end, changed) = IntakeNaming.AlignDatesToName(
                "February 2027 Batch",
                new DateTime(2026, 11, 15), new DateTime(2026, 12, 15));
            Assert.True(changed);
            Assert.Equal(new DateTime(2027, 2, 15), start);
            Assert.Equal(new DateTime(2027, 3, 15), end);

            var (_, _, freeChanged) = IntakeNaming.AlignDatesToName(
                "Spring intake 2027",
                new DateTime(2026, 11, 15), new DateTime(2026, 12, 15));
            Assert.False(freeChanged);

            var (_, _, sameChanged) = IntakeNaming.AlignDatesToName(
                "December 2026 Batch",
                new DateTime(2026, 12, 1), new DateTime(2026, 12, 31));
            Assert.False(sameChanged);
        }

        [Fact]
        public async Task Reconcile_Renames_Intake_Codes_And_Fixes_February_2027()
        {
            // Legacy manual code, correct month.
            _db.Intakes.Add(new Intake
            {
                Code = "INTAKE-2026-10", Name = "October 2026 Batch",
                StartDate = new DateTime(2026, 10, 1, 0, 0, 0, DateTimeKind.Utc),
                EndDate = new DateTime(2026, 10, 31, 0, 0, 0, DateTimeKind.Utc),
                RegistrationOpen = false
            });
            // The reported bug: February 2027 name, Nov-Dec 2026 dates.
            // (Seeded BATCH-2027-02 already exists, so its code cannot
            // follow the dates; the legacy rename still applies.)
            _db.Intakes.Add(new Intake
            {
                Code = "INTAKE-2026-11", Name = "February 2027",
                StartDate = new DateTime(2026, 11, 15, 0, 0, 0, DateTimeKind.Utc),
                EndDate = new DateTime(2026, 12, 15, 0, 0, 0, DateTimeKind.Utc),
                RegistrationOpen = true
            });
            // Collision: BATCH-2026-09 exists, INTAKE-2026-09 must stay.
            _db.Intakes.Add(new Intake
            {
                Code = "BATCH-2026-09", Name = "September 2026 Batch",
                StartDate = new DateTime(2026, 9, 1, 0, 0, 0, DateTimeKind.Utc),
                EndDate = new DateTime(2026, 9, 30, 0, 0, 0, DateTimeKind.Utc)
            });
            _db.Intakes.Add(new Intake
            {
                Code = "INTAKE-2026-09", Name = "September 2026 intake",
                StartDate = new DateTime(2026, 9, 1, 0, 0, 0, DateTimeKind.Utc),
                EndDate = new DateTime(2026, 9, 30, 0, 0, 0, DateTimeKind.Utc)
            });
            // Long intake with a month name: never moved (>92 days).
            _db.Intakes.Add(new Intake
            {
                Code = "LONG-1", Name = "March 2027 Batch",
                StartDate = new DateTime(2026, 12, 1, 0, 0, 0, DateTimeKind.Utc),
                EndDate = new DateTime(2027, 6, 30, 0, 0, 0, DateTimeKind.Utc)
            });
            await _db.SaveChangesAsync();
            var countBefore = await _db.Intakes.CountAsync();

            var report = IntakeNaming.Reconcile(_db);
            await _db.SaveChangesAsync();
            _output.WriteLine(string.Join("\n", report));

            Assert.Equal(countBefore, await _db.Intakes.CountAsync());
            var october = await _db.Intakes.FirstAsync(i => i.Name == "October 2026 Batch");
            Assert.Equal("BATCH-2026-10", october.Code);

            var february = await _db.Intakes.FirstAsync(i => i.Name == "February 2027");
            Assert.Equal(new DateTime(2027, 2, 15), february.StartDate.Date);
            Assert.Equal(new DateTime(2027, 3, 15), february.EndDate.Date);
            Assert.Equal("BATCH-2026-11", february.Code); // collision-safe rename
            Assert.Contains(report, line => line.Contains("left unchanged"));

            var collision = await _db.Intakes.FirstAsync(i => i.Name == "September 2026 intake");
            Assert.Equal("INTAKE-2026-09", collision.Code);

            var longIntake = await _db.Intakes.FirstAsync(i => i.Code == "LONG-1");
            Assert.Equal(new DateTime(2026, 12, 1), longIntake.StartDate.Date);

            // Idempotent: a second run changes nothing new for these rows.
            var second = IntakeNaming.Reconcile(_db);
            Assert.DoesNotContain(second, line => line.Contains("dates moved"));
        }

        [Fact]
        public async Task CreateIntake_Generates_Batch_Code_And_Aligns_Dates()
        {
            var controller = new IntakesController(_db, new BranchScopeService(_db), new MonthlyLedgerService(_db))
            {
                ControllerContext = await ContextForAsync("manager")
            };
            var result = await controller.CreateIntake(new CreateIntakeRequest
            {
                Name = "February 2028 Batch",
                Code = "",
                StartDate = new DateTime(2026, 12, 1, 0, 0, 0, DateTimeKind.Utc),
                EndDate = new DateTime(2026, 12, 31, 0, 0, 0, DateTimeKind.Utc),
                RegistrationOpen = true
            });
            Assert.IsType<CreatedAtActionResult>(result);
            var intake = await _db.Intakes.FirstAsync(i => i.Name == "February 2028 Batch");
            Assert.Equal("BATCH-2028-02", intake.Code);
            Assert.Equal(new DateTime(2028, 2, 1), intake.StartDate.Date);
            Assert.Equal(new DateTime(2028, 2, 29), intake.EndDate.Date);
        }

        // ---------------- Intake stats derivation ----------------

        [Fact]
        public async Task Intake_Stats_Count_Only_That_Intakes_Enrollments_And_Payments()
        {
            var branches = await _db.Branches.OrderBy(b => b.Id).ToListAsync();
            var course = await _db.Courses.FirstAsync(c => c.Code == "BCA-01");
            var intakeA = new Intake
            {
                Code = "BATCH-2026-08", Name = "August 2026 Batch",
                StartDate = new DateTime(2026, 8, 1, 0, 0, 0, DateTimeKind.Utc),
                EndDate = new DateTime(2026, 8, 31, 0, 0, 0, DateTimeKind.Utc)
            };
            var intakeB = new Intake
            {
                Code = "BATCH-2026-07", Name = "July 2026 Batch",
                StartDate = new DateTime(2026, 7, 1, 0, 0, 0, DateTimeKind.Utc),
                EndDate = new DateTime(2026, 7, 31, 0, 0, 0, DateTimeKind.Utc)
            };
            _db.Intakes.AddRange(intakeA, intakeB);
            var student = new Student
            {
                StudentId = "TC-STATS-1", FullName = "Stats Student",
                Gender = "Female", Phone = "0634111111", Status = "Active",
                BranchId = branches[1].Id, OriginalBranchId = branches[1].Id
            };
            _db.Students.Add(student);
            await _db.SaveChangesAsync();
            var enrollment = new Enrollment
            {
                StudentId = student.Id, CourseId = course.Id, IntakeId = intakeA.Id,
                BranchId = branches[1].Id, ScheduleType = "Normal",
                StartDate = intakeA.StartDate, ExpectedEndDate = intakeA.StartDate.AddMonths(3),
                TuitionFee = 42m, TotalExpectedAmount = 42m, Status = "Active"
            };
            _db.Enrollments.Add(enrollment);
            await _db.SaveChangesAsync();
            _db.Payments.AddRange(
                new Payment
                {
                    ReceiptNumber = "REC-STATS-1", StudentId = student.Id,
                    EnrollmentId = enrollment.Id, Amount = 10m,
                    PaymentMethod = "Zaad", RecordedBy = "test",
                    BranchId = branches[1].Id, FeeMonth = "2026-08"
                },
                new Payment
                {
                    ReceiptNumber = "REC-STATS-2", StudentId = student.Id,
                    EnrollmentId = enrollment.Id, Amount = 7m,
                    PaymentMethod = "Cash", RecordedBy = "test",
                    BranchId = branches[1].Id, FeeMonth = "2026-09",
                    IsVoided = true, VoidReason = "test"
                });
            await _db.SaveChangesAsync();

            // Admin (all branches): A shows the student + $10 (voided $7
            // excluded); B is a true zero.
            var admin = new IntakesController(_db, new BranchScopeService(_db), new MonthlyLedgerService(_db))
            {
                ControllerContext = await ContextForAsync("manager")
            };
            var adminRows = Rows(await admin.GetIntakes());
            var a = adminRows.First(r => (int)Prop(r, "Id")! == intakeA.Id);
            var b = adminRows.First(r => (int)Prop(r, "Id")! == intakeB.Id);
            Assert.Equal(1, (int)Prop(a, "TotalStudentsEnrolled")!);
            Assert.Equal(10m, (decimal)Prop(a, "TotalFeesCollected")!);
            Assert.Null(Prop(a, "TotalFeesExpected")); // no grand total in DTO
            Assert.Equal(32m, (decimal)Prop(a, "DueNowAmount")!); // $7 + $25 due, $10 paid
            Assert.False((bool)Prop(a, "BranchScopedStats")!);
            Assert.Equal(0, (int)Prop(b, "TotalStudentsEnrolled")!);
            Assert.Equal(0m, (decimal)Prop(b, "TotalFeesCollected")!);

            // Cashier (Campus One): the Campus 2 enrollment is branch-
            // filtered out, and the flag says the stats are scoped.
            var staff = new IntakesController(_db, new BranchScopeService(_db), new MonthlyLedgerService(_db))
            {
                ControllerContext = await ContextForAsync("cashier")
            };
            var staffRows = Rows(await staff.GetIntakes());
            var staffA = staffRows.First(r => (int)Prop(r, "Id")! == intakeA.Id);
            Assert.Equal(0, (int)Prop(staffA, "TotalStudentsEnrolled")!);
            Assert.True((bool)Prop(staffA, "BranchScopedStats")!);
        }

        // ---------------- Room / Instructor status ----------------

        [Fact]
        public async Task Room_And_Instructor_Status_Persist()
        {
            var rooms = new RoomsController(_db)
            {
                ControllerContext = await ContextForAsync("manager")
            };
            await rooms.CreateRoom(new CreateRoomRequest
            {
                Name = "Lab Status Test", Capacity = 20, Status = "Maintenance"
            });
            var room = await _db.Rooms.FirstAsync(r => r.Name == "Lab Status Test");
            Assert.Equal("Maintenance", room.Status);

            var instructors = new InstructorsController(_db)
            {
                ControllerContext = await ContextForAsync("manager")
            };
            await instructors.CreateInstructor(new CreateInstructorRequest
            {
                Name = "Status Test Instructor", Status = "Inactive"
            });
            var instructor = await _db.Instructors
                .FirstAsync(i => i.Name == "Status Test Instructor");
            Assert.Equal("Inactive", instructor.Status);
        }

        // ---------------- Bulk upload ----------------

        private async Task<StudentsController> StudentsAsAdminAsync() =>
            new StudentsController(_db, new BranchScopeService(_db),
                new MonthlyLedgerService(_db), new SchedulingConflictService(_db))
            {
                ControllerContext = await ContextForAsync("manager")
            };

        private async Task<BulkImportStudentsRequest> BulkRequestAsync(
            string courseCode, List<BulkImportStudentRow> rows, string importId,
            int slotSkip = 0)
        {
            var branch = await _db.Branches.OrderBy(b => b.Id).FirstAsync();
            var course = await _db.Courses.FirstAsync(c => c.Code == courseCode);
            var module = await _db.CurriculumModules
                .Where(m => m.CourseId == course.Id && m.IsActive)
                .OrderBy(m => m.SequenceOrder).FirstOrDefaultAsync();
            var intake = await _db.Intakes
                .Where(i => i.RegistrationOpen)
                .OrderBy(i => i.StartDate).FirstAsync();
            var slot = await _db.TimeSlots.Where(t => t.IsActive)
                .OrderBy(t => t.Id).Skip(slotSkip).FirstAsync();
            return new BulkImportStudentsRequest
            {
                ImportId = importId,
                BranchId = branch.Id,
                CourseId = course.Id,
                ModuleId = module?.Id,
                IntakeId = intake.Id,
                TimeSlotId = slot.Id,
                Rows = rows
            };
        }

        private static BulkImportStudentRow Row(int index, string name, string phone,
            string gender = "Male", decimal? firstPayment = null,
            string method = "", decimal? discount = null) => new BulkImportStudentRow
            {
                RowIndex = index, FullName = name, Phone = phone, Gender = gender,
                FirstPayment = firstPayment, PaymentMethod = method, Discount = discount
            };

        [Fact]
        public async Task Bulk_Import_Basic_Creates_Skips_And_Fails_Per_Row()
        {
            var controller = await StudentsAsAdminAsync();
            var request = await BulkRequestAsync("BCA-01", new List<BulkImportStudentRow>
            {
                Row(1, "Amina Ali", "0634222001", "Female", 10m, "Zaad"),
                Row(2, "Bilal Omar", "+252 63 422 2002", "M", null, "", 2m),
                Row(3, "Amina Again", "634222001", "Female", 10m, "Cash"), // dup phone in file
                Row(4, "Bad Gender", "0634222004", "invalid", 10m, "Cash"),
                Row(5, "No Phone", "", "Male", 10m, "Cash"),
                Row(6, "Over Payer", "0634222006", "Male", 100m, "Cash"),
                Row(7, "Bad Method", "0634222007", "Male", 10m, "Bitcoin"),
            }, "test-import-1");

            var result = Rows2(await controller.BulkImportStudents(request));
            Assert.Equal(2, result.Created);
            Assert.Equal(1, result.Skipped);
            Assert.Equal(4, result.Failed);

            var amina = await _db.Students.FirstAsync(s => s.FullName == "Amina Ali");
            Assert.StartsWith("TC-", amina.StudentId);
            Assert.Equal("Hargeisa", amina.City);
            var enrollment = await _db.Enrollments
                .FirstAsync(e => e.StudentId == amina.Id);
            Assert.Equal(17m, enrollment.TuitionFee); // Month 1 $10 + Month 2 $7
            Assert.Equal(25m, enrollment.CertificateFee); // Month 3 certificate
            Assert.Equal(42m, enrollment.TotalExpectedAmount); // internal only
            Assert.NotNull(enrollment.PrimarySectionId);
            var payment = await _db.Payments.FirstAsync(p => p.StudentId == amina.Id);
            Assert.Equal(10m, payment.Amount);
            Assert.Equal("Zaad", payment.PaymentMethod);
            Assert.StartsWith("REC-", payment.ReceiptNumber);
            Assert.Equal(32m, payment.RemainingBalance);
            Assert.Equal(DateTime.UtcNow.ToString("yyyy-MM"), payment.FeeMonth);

            var bilal = await _db.Students.FirstAsync(s => s.FullName == "Bilal Omar");
            var bilalEnrollment = await _db.Enrollments
                .FirstAsync(e => e.StudentId == bilal.Id);
            Assert.Equal(40m, bilalEnrollment.TotalExpectedAmount); // $42 - $2 discount
            Assert.False(await _db.Payments.AnyAsync(p => p.StudentId == bilal.Id));
            // Same section as Amina (same class), link rows exist.
            Assert.Equal(enrollment.PrimarySectionId, bilalEnrollment.PrimarySectionId);
            Assert.Equal(2, await _db.EnrollmentSections
                .CountAsync(es => es.ClassSectionId == enrollment.PrimarySectionId));
        }

        [Fact]
        public async Task Bulk_Import_Duplicate_Skipped_Other_Course_Reuses_Student()
        {
            var controller = await StudentsAsAdminAsync();
            var rows = new List<BulkImportStudentRow>
            {
                Row(1, "Amina Ali", "0634222001", "Female", 10m, "Zaad")
            };
            var first = Rows2(await controller.BulkImportStudents(
                await BulkRequestAsync("BCA-01", rows, "test-import-2a")));
            Assert.Equal(1, first.Created);

            // Same file again (new import id): phone already enrolled.
            var second = Rows2(await controller.BulkImportStudents(
                await BulkRequestAsync("BCA-01", rows, "test-import-2b")));
            Assert.Equal(0, second.Created);
            Assert.Equal(1, second.Skipped);
            Assert.Equal(1, await _db.Students.CountAsync(s => s.Phone == "0634222001"));

            // Same phone, different course: reuse + Diploma stage fees.
            var diplomaRows = new List<BulkImportStudentRow>
            {
                Row(1, "Amina Ali", "0634222001", "Female", 15m, "Cash")
            };
            var diplomaRequest = await BulkRequestAsync("DIP-ICT", diplomaRows, "test-import-2c", slotSkip: 1);
            diplomaRequest.StartDate = new DateTime(2027, 1, 2);
            var third = Rows2(await controller.BulkImportStudents(diplomaRequest));
            Assert.Equal(1, third.Created);
            Assert.Equal(1, await _db.Students.CountAsync(s => s.Phone == "0634222001"));
            var diploma = await _db.Courses.FirstAsync(c => c.Code == "DIP-ICT");
            var enrollment = await _db.Enrollments
                .FirstAsync(e => e.CourseId == diploma.Id);
            Assert.Equal(new DateTime(2027, 1, 2), enrollment.StartDate);
            Assert.Equal(new DateTime(2027, 10, 2), enrollment.ExpectedEndDate);
            Assert.Equal(135m, enrollment.TuitionFee);       // 9 x $15 months
            Assert.Equal(65m, enrollment.CertificateFee);    // certificate stage
            Assert.Equal(200m, enrollment.TotalExpectedAmount);
        }

        [Fact]
        public async Task Spreadsheet_Import_Matches_Names_And_Keeps_Voucher_Date()
        {
            var controller = await StudentsAsAdminAsync();
            var firstRow = Row(2, "Hassan Test Ali", "0634000010", "", 15m);
            firstRow.PaymentDate = new DateOnly(2027, 1, 1);
            var request = await BulkRequestAsync("DIP-ICT", new List<BulkImportStudentRow>
            {
                firstRow,
                Row(3, "  HASSAN  Test Ali ", "+252 63 4000010", "", 15m),
                Row(4, "Fatima Test Omar", "0634000010", "", 15m),
                Row(5, "Bilal Test Jama", "0634000020", "", 15m),
                Row(6, "Bilal Test Jama", "0634000030", "", 15m)
            }, "spreadsheet-names");
            request.MatchByName = true;
            request.StartDate = new DateTime(2027, 1, 2);
            var result = Rows2(await controller.BulkImportStudents(request));
            Assert.Equal((2, 1, 2), (result.Created, result.Skipped, result.Failed));

            var student = await _db.Students.SingleAsync(s => s.FullName == "Hassan Test Ali");
            Assert.Equal("", student.Gender);
            Assert.Equal(2, await _db.Students.CountAsync(s => s.Phone == "0634000010"));
            var payment = await _db.Payments.SingleAsync(p => p.StudentId == student.Id);
            Assert.Equal(new DateTime(2027, 1, 1), payment.PaymentDate.Date);
            Assert.Equal("2027-01", payment.FeeMonth);

            request.ImportId = "spreadsheet-repeat";
            request.Rows = new List<BulkImportStudentRow> { firstRow };
            var repeated = Rows2(await controller.BulkImportStudents(request));
            Assert.Equal((0, 1, 0), (repeated.Created, repeated.Skipped, repeated.Failed));
            Assert.Equal(1, await _db.Payments.CountAsync(p => p.StudentId == student.Id));
        }

        [Fact]
        public async Task Bulk_Import_2000_Rows_In_Chunks()
        {
            var controller = await StudentsAsAdminAsync();
            var watch = Stopwatch.StartNew();
            var created = 0;
            for (var chunk = 0; chunk < 4; chunk++)
            {
                var rows = Enumerable.Range(1, 500).Select(i =>
                {
                    var n = chunk * 500 + i;
                    return Row(n, $"Bulk Student {n}", $"0635{n:D6}",
                        n % 2 == 0 ? "Female" : "Male", 10m, "Cash");
                }).ToList();
                var result = Rows2(await controller.BulkImportStudents(
                    await BulkRequestAsync("BCA-01", rows, "test-import-2000")));
                created += result.Created;
                Assert.Equal(0, result.Failed);
            }
            watch.Stop();
            _output.WriteLine($"2000 rows imported in {watch.ElapsedMilliseconds} ms");
            Assert.Equal(2000, created);
            Assert.Equal(2000, await _db.Payments.CountAsync());
            // Capacity 30 per section -> ceil(2000/30) = 67 sections.
            var sections = await _db.ClassSections
                .Where(cs => cs.SectionName.Contains("Windows 11")).CountAsync();
            _output.WriteLine($"Sections created: {sections}");
            Assert.Equal(67, sections);
            Assert.True(watch.Elapsed < TimeSpan.FromSeconds(120),
                $"2000-row import took {watch.Elapsed}");
        }

        private sealed class BulkCounts
        {
            public int Created, Skipped, Failed;
        }

        private static BulkCounts Rows2(IActionResult result)
        {
            var ok = Assert.IsType<OkObjectResult>(result);
            return new BulkCounts
            {
                Created = (int)Prop(ok.Value!, "created")!,
                Skipped = (int)Prop(ok.Value!, "skipped")!,
                Failed = (int)Prop(ok.Value!, "failed")!
            };
        }
    }
}
