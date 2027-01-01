using System;
using System.Collections;
using System.Collections.Generic;
using System.IdentityModel.Tokens.Jwt;
using System.IO;
using System.Linq;
using System.Security.Claims;
using System.Text.Json;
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
    // Diploma in ICT stage fees ($15 x 9 teaching months + $65 certificate)
    // and find-or-create class sections by time slot + component.
    public class StageScheduleTests : IDisposable
    {
        private readonly TanaadDbContext _db;
        private readonly string _dbPath;

        public StageScheduleTests()
        {
            Environment.SetEnvironmentVariable("TANAAD_MANAGER_PASSWORD", "TestManagerPassword123!");
            Environment.SetEnvironmentVariable("TANAAD_CASHIER_PASSWORD", "TestCashierPassword123!");
            _dbPath = Path.Combine(Path.GetTempPath(), "TanaadStages_" + Guid.NewGuid().ToString("N") + ".db");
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
            var user = await _db.Users.Include(u => u.Role).FirstAsync(u => u.Username == username);
            var identity = new ClaimsIdentity(new[]
            {
                new Claim(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
                new Claim(ClaimTypes.Role, user.Role!.Name)
            }, "test");
            return new ControllerContext
            {
                HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(identity) }
            };
        }

        private async Task<EnrollmentsController> EnrollmentsAsync(string username = "manager") =>
            new EnrollmentsController(_db, new SchedulingConflictService(_db),
                new BranchScopeService(_db), new MonthlyLedgerService(_db))
            { ControllerContext = await ContextForAsync(username) };

        private async Task<Student> SeedStudentAsync(int? branchId = null)
        {
            branchId ??= (await _db.Branches.OrderBy(b => b.Id).FirstAsync()).Id;
            var student = new Student
            {
                StudentId = "TC-STG-" + Guid.NewGuid().ToString("N")[..6],
                FullName = "Stage Test", Gender = "Female", Phone = "0634000000",
                Status = "Active", BranchId = branchId, OriginalBranchId = branchId
            };
            _db.Students.Add(student);
            await _db.SaveChangesAsync();
            return student;
        }

        private async Task<Course> DiplomaAsync() =>
            await _db.Courses.FirstAsync(c => c.Code == "DIP-ICT");

        private async Task<Intake> IntakeAsync() =>
            await _db.Intakes.Where(i => i.RegistrationOpen)
                .OrderBy(i => i.StartDate).FirstAsync();

        [Fact]
        public async Task Diploma_Stage_Schedule_Seeded_DefaultFee_15_Certificate_Preserved()
        {
            var diploma = await DiplomaAsync();
            Assert.Equal(15m, diploma.DefaultFee);

            var structure = await _db.FeeStructures.Include(f => f.Items)
                .FirstAsync(f => f.CourseId == diploma.Id
                                 && f.Name == "Diploma in ICT Fee Schedule");
            var items = structure.Items.OrderBy(i => i.SequenceOrder).ToList();
            Assert.Equal(new[]
            {
                "A+", "A+2", "Multimedia", "Web Design",
                "Web Development (JavaScript)", "Networking", "Database",
                "Programming (C#) Month 1", "Programming (C#) Month 2", "Certificate Fee"
            }, items.Select(i => i.ItemName).ToArray());
            Assert.Equal(new[] { 15m, 15m, 15m, 15m, 15m, 15m, 15m, 15m, 15m, 65m },
                items.Select(i => i.Amount).ToArray());
            Assert.Equal(Enumerable.Range(1, 10).ToArray(),
                items.Select(i => i.DueMonth).ToArray());
            Assert.Equal(Enumerable.Range(1, 10).ToArray(),
                items.Select(i => i.SequenceOrder).ToArray());

            // Admin edits the certificate amount and the course fee is
            // back at the legacy $180: restart reconciles $180 -> $15
            // but preserves the edited certificate amount.
            var firstModule = await _db.CurriculumModules.SingleAsync(m => m.CourseId == diploma.Id && m.Name == "A+");
            var secondModule = await _db.CurriculumModules.SingleAsync(m => m.CourseId == diploma.Id && m.Name == "A+2");
            firstModule.Name = items[0].ItemName = "A+ Month 1";
            secondModule.Name = items[1].ItemName = "A+ Month 2";
            structure.Name = "Diploma in ICT Stage Schedule";
            items[^1].Amount = 75m;
            diploma.DefaultFee = 180m;
            await _db.SaveChangesAsync();
            DbInitializer.Initialize(_db);

            var reloaded = await _db.Courses.AsNoTracking()
                .FirstAsync(c => c.Code == "DIP-ICT");
            Assert.Equal(15m, reloaded.DefaultFee);
            Assert.Equal("Diploma in ICT Fee Schedule",
                (await _db.FeeStructures.AsNoTracking().SingleAsync(f => f.Id == structure.Id)).Name);
            Assert.Equal("A+", (await _db.CurriculumModules.AsNoTracking().SingleAsync(m => m.Id == firstModule.Id)).Name);
            Assert.Equal("A+2", (await _db.CurriculumModules.AsNoTracking().SingleAsync(m => m.Id == secondModule.Id)).Name);
            Assert.Equal("A+", (await _db.FeeStructureItems.AsNoTracking().SingleAsync(i => i.Id == items[0].Id)).ItemName);
            Assert.Equal("A+2", (await _db.FeeStructureItems.AsNoTracking().SingleAsync(i => i.Id == items[1].Id)).ItemName);
            var certificate = await _db.FeeStructureItems.AsNoTracking()
                .FirstAsync(i => i.ItemName == "Certificate Fee"
                                 && i.FeeStructure!.CourseId == diploma.Id);
            Assert.Equal(75m, certificate.Amount);
        }

        [Fact]
        public async Task Diploma_Batch_Fee_Labels_Rename_In_Place()
        {
            var diploma = await DiplomaAsync();
            var intake = await IntakeAsync();
            var student = await SeedStudentAsync();
            var first = new FeeStructureItem { ItemName = "A+ Month 1", Amount = 12m, SequenceOrder = 1, DueMonth = 1 };
            var second = new FeeStructureItem { ItemName = " a+ month 2 (stage 2) ", Amount = 14m, SequenceOrder = 2, DueMonth = 2 };
            var custom = new FeeStructureItem { ItemName = "Lab fee", Amount = 5m, SequenceOrder = 3, DueMonth = 3 };
            var structure = new FeeStructure
            {
                CourseId = diploma.Id, IntakeId = intake.Id, Name = "Batch fee override",
                Items = { first, second, custom }
            };
            var enrollment = new Enrollment
            {
                CourseId = diploma.Id, IntakeId = intake.Id, StudentId = student.Id,
                StartDate = intake.StartDate, ExpectedEndDate = intake.StartDate.AddMonths(9),
                TuitionFee = 31m, TotalExpectedAmount = 31m, UsesNineMonthDiplomaPlan = true
            };
            _db.AddRange(structure, enrollment);
            await _db.SaveChangesAsync();

            DbInitializer.Initialize(_db);

            var items = await _db.FeeStructureItems.AsNoTracking()
                .Where(i => i.FeeStructureId == structure.Id).OrderBy(i => i.SequenceOrder).ToListAsync();
            Assert.Equal(new[] { first.Id, second.Id, custom.Id }, items.Select(i => i.Id));
            Assert.Equal(new[] { "A+", "A+2", "Lab fee" }, items.Select(i => i.ItemName));
            Assert.Equal(new[] { 12m, 14m, 5m }, items.Select(i => i.Amount));
            Assert.Equal(new[] { 1, 2, 3 }, items.Select(i => i.DueMonth));

            var settings = new SettingsController(_db, new BranchScopeService(_db))
                { ControllerContext = await ContextForAsync("manager") };
            var response = Assert.IsType<OkObjectResult>(await settings.GetFeeStructure(structure.Id));
            var json = JsonSerializer.SerializeToElement(response.Value);
            Assert.Equal(new[] { "A+", "A+2", "Lab fee" },
                json.GetProperty("Items").EnumerateArray().Select(i => i.GetProperty("ItemName").GetString()));

            var ledger = await new MonthlyLedgerService(_db).BuildAsync(enrollment.Id);
            Assert.NotNull(ledger);
            Assert.Equal(new[] { "A+", "A+2", "Lab fee" }, ledger.Months.Select(m => m.Label));
            Assert.Equal(new[] { 12m, 14m, 5m }, ledger.Months.Select(m => m.Expected));
        }

        [Fact]
        public async Task Diploma_Enrollment_Defaults_To_Stage_Fees_And_Ledger_Allocates()
        {
            var diploma = await DiplomaAsync();
            var intake = await IntakeAsync();
            var module = await _db.CurriculumModules
                .FirstAsync(m => m.CourseId == diploma.Id && m.Name == "A+");
            var slot8 = await _db.TimeSlots
                .FirstAsync(t => t.StartTime == new TimeSpan(8, 0, 0));
            var student = await SeedStudentAsync();

            var controller = await EnrollmentsAsync();
            var result = await controller.CreateEnrollment(new CreateEnrollmentRequest
            {
                StudentId = student.Id,
                CourseId = diploma.Id,
                IntakeId = intake.Id,
                ModuleId = module.Id,
                TimeSlotId = slot8.Id,
                ScheduleType = "Normal"
                // TuitionFee / CertificateFee deliberately not supplied.
            });
            Assert.IsType<OkObjectResult>(result);

            var enrollment = await _db.Enrollments.AsNoTracking()
                .FirstAsync(e => e.StudentId == student.Id);
            Assert.Equal(135m, enrollment.TuitionFee);
            Assert.Equal(65m, enrollment.CertificateFee);
            Assert.Equal(200m, enrollment.TotalExpectedAmount);
            Assert.NotNull(enrollment.PrimarySectionId);

            var section = await _db.ClassSections.AsNoTracking()
                .Include(cs => cs.Schedules)
                .FirstAsync(cs => cs.Id == enrollment.PrimarySectionId);
            Assert.Equal("A+ · 8:00 AM", section.SectionName);
            Assert.Equal(module.Id, section.ModuleId);
            Assert.Equal(
                new[] { "Monday", "Saturday", "Sunday", "Tuesday", "Wednesday" },
                section.Schedules.Select(s => s.DayOfWeek).OrderBy(d => d).ToArray());
            Assert.All(section.Schedules, s => Assert.Equal(slot8.Id, s.TimeSlotId));

            var ledger = await new MonthlyLedgerService(_db).BuildAsync(enrollment.Id);
            Assert.NotNull(ledger);
            Assert.Equal(10, ledger!.Months.Count);
            Assert.Equal(new[] { 15m, 15m, 15m, 15m, 15m, 15m, 15m, 15m, 15m, 65m },
                ledger.Months.Select(m => m.Expected).ToArray());
            Assert.Equal("A+", ledger.Months[0].Label);
            Assert.Equal("Programming (C#) Month 1", ledger.Months[7].Label);
            Assert.Equal("Programming (C#) Month 2", ledger.Months[8].Label);
            Assert.Equal("Certificate Fee", ledger.Months[9].Label);
            Assert.True(ledger.Months[9].IsCertificate);
            Assert.All(ledger.Months.Take(9), m => Assert.False(m.IsCertificate));
            Assert.Equal(10, ledger.TotalStages);
            Assert.Equal(0, ledger.PaidStages);
            Assert.Equal("A+", ledger.CurrentStageLabel);
            Assert.Equal(15m, ledger.CurrentStageDue);

            // $30 pays stages 1-2 exactly; next stage is Multimedia.
            var fees = new FeeLedgerService(_db);
            await fees.RecordPaymentAsync(student.Id, enrollment.Id, 30m, "Cash", "Manager", "");
            ledger = await new MonthlyLedgerService(_db).BuildAsync(enrollment.Id);
            Assert.Equal("Paid", ledger!.Months[0].Status);
            Assert.Equal("Paid", ledger.Months[1].Status);
            Assert.Equal(2, ledger.PaidStages);
            Assert.Equal("Multimedia", ledger.CurrentStageLabel);
            Assert.Equal(15m, ledger.CurrentStageDue);
            Assert.Equal(0m, ledger.DueNowAmount); // future stages are not due
            Assert.True(ledger.UpToDate);

            // Paying the remaining $105 of tuition leaves only the
            // $65 certificate stage.
            await fees.RecordPaymentAsync(student.Id, enrollment.Id, 105m, "Cash", "Manager", "");
            ledger = await new MonthlyLedgerService(_db).BuildAsync(enrollment.Id);
            Assert.Equal(9, ledger!.PaidStages);
            Assert.Equal("Certificate Fee", ledger.CurrentStageLabel);
            Assert.Equal(65m, ledger.CurrentStageDue);
            Assert.Equal(0m, ledger.DueNowAmount); // certificate stage not due yet
        }

        [Fact]
        public async Task Legacy_Diploma_Total_Difference_Lands_On_Certificate_Only()
        {
            var diploma = await DiplomaAsync();
            var intake = await IntakeAsync();
            var branch = await _db.Branches.OrderBy(b => b.Id).FirstAsync();

            async Task<MonthlyLedgerDto> LedgerForTotalAsync(decimal total)
            {
                var student = await SeedStudentAsync(branch.Id);
                var enrollment = new Enrollment
                {
                    StudentId = student.Id, CourseId = diploma.Id, IntakeId = intake.Id,
                    BranchId = branch.Id, ScheduleType = "Normal",
                    StartDate = DateTime.UtcNow, ExpectedEndDate = DateTime.UtcNow.AddMonths(9),
                    TuitionFee = total, TotalExpectedAmount = total, Status = "Active"
                };
                _db.Enrollments.Add(enrollment);
                await _db.SaveChangesAsync();
                return (await new MonthlyLedgerService(_db).BuildAsync(enrollment.Id))!;
            }

            // Legacy $177 total: $15 stages untouched, certificate $57.
            var legacy = await LedgerForTotalAsync(177m);
            Assert.Equal(new[] { 15m, 15m, 15m, 15m, 15m, 15m, 15m, 15m, 57m },
                legacy.Months.Select(m => m.Expected).ToArray());

            // $15 discount (total $165): certificate absorbs it.
            var discounted = await LedgerForTotalAsync(165m);
            Assert.Equal(new[] { 15m, 15m, 15m, 15m, 15m, 15m, 15m, 15m, 45m },
                discounted.Months.Select(m => m.Expected).ToArray());
        }

        [Fact]
        public async Task FindOrCreate_Two_Times_Same_Batch_Component_Coexist_And_Reuse()
        {
            var diploma = await DiplomaAsync();
            var intake = await IntakeAsync();
            var module = await _db.CurriculumModules
                .FirstAsync(m => m.CourseId == diploma.Id && m.Name == "A+");
            var slot8 = await _db.TimeSlots
                .FirstAsync(t => t.StartTime == new TimeSpan(8, 0, 0));
            var slot9 = await _db.TimeSlots
                .FirstAsync(t => t.StartTime == new TimeSpan(9, 0, 0));
            var controller = await EnrollmentsAsync();

            async Task<Enrollment> EnrollAtAsync(TimeSlot slot)
            {
                var student = await SeedStudentAsync();
                var result = await controller.CreateEnrollment(new CreateEnrollmentRequest
                {
                    StudentId = student.Id,
                    CourseId = diploma.Id,
                    IntakeId = intake.Id,
                    ModuleId = module.Id,
                    TimeSlotId = slot.Id,
                    ScheduleType = "Normal"
                });
                Assert.IsType<OkObjectResult>(result);
                return await _db.Enrollments.AsNoTracking()
                    .FirstAsync(e => e.StudentId == student.Id);
            }

            var at8 = await EnrollAtAsync(slot8);
            var at9 = await EnrollAtAsync(slot9);
            var alsoAt8 = await EnrollAtAsync(slot8);

            Assert.NotNull(at8.PrimarySectionId);
            Assert.NotNull(at9.PrimarySectionId);
            Assert.NotEqual(at8.PrimarySectionId, at9.PrimarySectionId);
            Assert.Equal(at8.PrimarySectionId, alsoAt8.PrimarySectionId);
            Assert.Equal(2, await _db.ClassSections.CountAsync(cs =>
                cs.CourseId == diploma.Id && cs.ModuleId == module.Id
                && cs.IntakeId == intake.Id));

            var names = await _db.ClassSections.AsNoTracking()
                .Where(cs => cs.CourseId == diploma.Id && cs.ModuleId == module.Id)
                .OrderBy(cs => cs.Id)
                .Select(cs => cs.SectionName)
                .ToListAsync();
            Assert.Equal(new[] { "A+ · 8:00 AM", "A+ · 9:00 AM" }, names);

            // Enrollment DTO carries the contract labels.
            var list = Assert.IsType<OkObjectResult>(
                await controller.GetEnrollments(null, diploma.Id, intake.Id, null, null));
            var rows = ((IEnumerable)list.Value!).Cast<object>().ToList();
            var row8 = rows.First(r =>
                (int)r.GetType().GetProperty("Id")!.GetValue(r)! == at8.Id);
            Assert.Equal("A+ · 8:00 AM",
                row8.GetType().GetProperty("PrimarySectionLabel")!.GetValue(row8));
            Assert.Equal("8:00 AM–9:00 AM",
                row8.GetType().GetProperty("ClassTimeLabel")!.GetValue(row8));
            Assert.Equal("A+",
                row8.GetType().GetProperty("ModuleName")!.GetValue(row8));
        }

        [Fact]
        public async Task Branch_Locked_User_Cannot_Create_Section_In_Other_Branch()
        {
            var diploma = await DiplomaAsync();
            var intake = await IntakeAsync();
            var module = await _db.CurriculumModules
                .FirstAsync(m => m.CourseId == diploma.Id && m.Name == "A+");
            var slot8 = await _db.TimeSlots
                .FirstAsync(t => t.StartTime == new TimeSpan(8, 0, 0));
            var branches = await _db.Branches.OrderBy(b => b.Id).ToListAsync();
            // Cashier belongs to the first branch; the student to the second.
            var student = await SeedStudentAsync(branches[1].Id);

            var controller = await EnrollmentsAsync("cashier");
            var result = await controller.CreateEnrollment(new CreateEnrollmentRequest
            {
                StudentId = student.Id,
                CourseId = diploma.Id,
                IntakeId = intake.Id,
                ModuleId = module.Id,
                TimeSlotId = slot8.Id,
                ScheduleType = "Normal"
            });
            Assert.IsType<NotFoundObjectResult>(result);
            Assert.Equal(0, await _db.ClassSections.CountAsync(
                cs => cs.BranchId == branches[1].Id));
            Assert.Equal(0, await _db.Enrollments.CountAsync(
                e => e.StudentId == student.Id));
        }

        private async Task<Enrollment> EnrollWithoutTimeAsync(
            EnrollmentsController controller, Course diploma, Intake intake)
        {
            var student = await SeedStudentAsync();
            var result = await controller.CreateEnrollment(new CreateEnrollmentRequest
            {
                StudentId = student.Id, CourseId = diploma.Id, IntakeId = intake.Id,
                ScheduleType = "Normal"
            });
            Assert.IsType<OkObjectResult>(result);
            return await _db.Enrollments.AsNoTracking()
                .FirstAsync(e => e.StudentId == student.Id);
        }

        [Fact]
        public async Task AssignTime_Existing_Enrollment_Preserves_Payments()
        {
            var diploma = await DiplomaAsync();
            var intake = await IntakeAsync();
            var module = await _db.CurriculumModules
                .FirstAsync(m => m.CourseId == diploma.Id && m.Name == "A+");
            var slot8 = await _db.TimeSlots
                .FirstAsync(t => t.StartTime == new TimeSpan(8, 0, 0));
            var controller = await EnrollmentsAsync();

            var enrollment = await EnrollWithoutTimeAsync(controller, diploma, intake);
            Assert.Null(enrollment.PrimarySectionId);
            await new FeeLedgerService(_db).RecordPaymentAsync(
                enrollment.StudentId, enrollment.Id, 15m, "Cash", "Manager", "");

            var result = await controller.AssignTime(enrollment.Id,
                new AssignTimeRequest { TimeSlotId = slot8.Id, ModuleId = module.Id });
            Assert.IsType<OkObjectResult>(result);

            var updated = await _db.Enrollments.AsNoTracking()
                .FirstAsync(e => e.Id == enrollment.Id);
            Assert.NotNull(updated.PrimarySectionId);
            Assert.Equal(200m, updated.TotalExpectedAmount);
            Assert.Equal(1, await _db.Payments.CountAsync(
                p => p.EnrollmentId == enrollment.Id && !p.IsVoided));
            Assert.Equal(1, await _db.EnrollmentSections.CountAsync(
                es => es.EnrollmentId == enrollment.Id
                      && es.ClassSectionId == updated.PrimarySectionId));
            var ledger = await new MonthlyLedgerService(_db).BuildAsync(enrollment.Id);
            Assert.Equal(0m, ledger!.DueNowAmount);
            Assert.Equal(1, ledger.PaidStages);

            // Section DTO carries classTimeLabel + clear label.
            var sectionsController = new ClassSectionsController(_db,
                new SchedulingConflictService(_db), new BranchScopeService(_db))
            { ControllerContext = await ContextForAsync("manager") };
            var list = Assert.IsType<OkObjectResult>(
                await sectionsController.GetSections(diploma.Id, intake.Id));
            var row = ((IEnumerable)list.Value!).Cast<object>().First(r =>
                (int)r.GetType().GetProperty("Id")!.GetValue(r)!
                == updated.PrimarySectionId!.Value);
            Assert.Equal("8:00 AM–9:00 AM",
                row.GetType().GetProperty("ClassTimeLabel")!.GetValue(row));
            var label = (string)row.GetType().GetProperty("Label")!.GetValue(row)!;
            Assert.StartsWith("8:00 AM–9:00 AM · A+ · ", label);
            Assert.Contains(intake.Name, label);
        }

        [Fact]
        public async Task CreateSection_WithEveningSlot_SavesScheduleAndRejectsConflictingRoom()
        {
            var diploma = await DiplomaAsync();
            var intake = await IntakeAsync();
            var slot = await _db.TimeSlots.FirstAsync(t =>
                t.StartTime == new TimeSpan(18, 30, 0) && t.EndTime == new TimeSpan(19, 30, 0));
            var room = await _db.Rooms.FirstAsync(r => r.Status == "Available");
            var controller = new ClassSectionsController(_db,
                new SchedulingConflictService(_db), new BranchScopeService(_db))
            { ControllerContext = await ContextForAsync("manager") };

            var request = new CreateClassSectionRequest
            {
                SectionName = "Diploma Evening A",
                CourseId = diploma.Id,
                IntakeId = intake.Id,
                RoomId = room.Id,
                MaxCapacity = room.Capacity,
                InitialTimeSlotId = slot.Id,
                InitialScheduleDay = "Saturday"
            };
            var created = Assert.IsType<CreatedAtActionResult>(await controller.CreateSection(request));
            Assert.Equal("6:30 PM–7:30 PM",
                created.Value!.GetType().GetProperty("ClassTimeLabel")!.GetValue(created.Value));
            var sectionId = Assert.IsType<int>(created.RouteValues!["id"]);
            var schedule = await _db.ClassSchedules.SingleAsync(s => s.ClassSectionId == sectionId);
            Assert.Equal(slot.Id, schedule.TimeSlotId);
            Assert.Equal("Saturday", schedule.DayOfWeek);

            request.SectionName = "Diploma Evening B";
            Assert.IsType<ConflictObjectResult>(await controller.CreateSection(request));
            Assert.False(await _db.ClassSections.AnyAsync(s => s.SectionName == request.SectionName));
        }

        [Fact]
        public async Task DashboardCollections_BucketsSomaliaDaysAndExcludesVoidsAndOtherBranches()
        {
            var diploma = await DiplomaAsync();
            var intake = await IntakeAsync();
            var branches = await _db.Branches.OrderBy(branch => branch.Id).ToListAsync();
            var localDay = DateTime.UtcNow.AddHours(3).Date.AddDays(-1);
            var dayStartUtc = localDay.AddHours(-3);

            async Task AddPaymentAsync(int branchId, string receipt, DateTime date, decimal amount, bool voided = false)
            {
                var student = await SeedStudentAsync(branchId);
                var enrollment = new Enrollment
                {
                    StudentId = student.Id, CourseId = diploma.Id, IntakeId = intake.Id,
                    BranchId = branchId, StartDate = localDay, ExpectedEndDate = localDay.AddMonths(9),
                    TuitionFee = 185m, TotalExpectedAmount = 185m, Status = "Active"
                };
                _db.Payments.Add(new Payment
                {
                    StudentId = student.Id, Enrollment = enrollment, BranchId = branchId,
                    ReceiptNumber = receipt, PaymentDate = date, Amount = amount, IsVoided = voided
                });
                await _db.SaveChangesAsync();
            }

            await AddPaymentAsync(branches[0].Id, "DASH-01", dayStartUtc, 15m);
            await AddPaymentAsync(branches[0].Id, "DASH-02", dayStartUtc.AddMinutes(-1), 20m);
            await AddPaymentAsync(branches[0].Id, "DASH-03", dayStartUtc, 50m, voided: true);
            await AddPaymentAsync(branches[1].Id, "DASH-04", dayStartUtc, 40m);
            await AddPaymentAsync(branches[0].Id, "DASH-05", dayStartUtc.AddDays(-30), 60m);

            async Task<JsonElement[]> GetHistoryAsync(string user)
            {
                var controller = new DashboardController(_db, new BranchScopeService(_db))
                { ControllerContext = await ContextForAsync(user) };
                var response = Assert.IsType<OkObjectResult>(await controller.GetDashboard());
                return JsonSerializer.SerializeToElement(response.Value)
                    .GetProperty("CollectionsHistory").EnumerateArray().ToArray();
            }

            var cashier = await GetHistoryAsync("cashier");
            Assert.Equal(30, cashier.Length);
            Assert.Equal(35m, cashier.Sum(day => day.GetProperty("Amount").GetDecimal()));
            Assert.Equal(localDay.ToString("yyyy-MM-dd"), cashier[^2].GetProperty("Date").GetString());
            Assert.Equal(15m, cashier[^2].GetProperty("Amount").GetDecimal());
            Assert.Equal(20m, cashier[^3].GetProperty("Amount").GetDecimal());

            var manager = await GetHistoryAsync("manager");
            Assert.Equal(75m, manager.Sum(day => day.GetProperty("Amount").GetDecimal()));
            Assert.Equal(55m, manager[^2].GetProperty("Amount").GetDecimal());
        }

        [Fact]
        public async Task BulkAssignTime_Shares_Section_And_Attendance_Grid_Range()
        {
            var diploma = await DiplomaAsync();
            var intake = await IntakeAsync();
            var module = await _db.CurriculumModules
                .FirstAsync(m => m.CourseId == diploma.Id && m.Name == "A+");
            var slot9 = await _db.TimeSlots
                .FirstAsync(t => t.StartTime == new TimeSpan(9, 0, 0));
            var controller = await EnrollmentsAsync();

            var first = await EnrollWithoutTimeAsync(controller, diploma, intake);
            var second = await EnrollWithoutTimeAsync(controller, diploma, intake);

            var result = await controller.BulkAssignTime(new BulkAssignTimeRequest
            {
                EnrollmentIds = new List<int> { first.Id, second.Id },
                TimeSlotId = slot9.Id,
                ModuleId = module.Id
            });
            Assert.IsType<OkObjectResult>(result);

            var assigned = await _db.Enrollments.AsNoTracking()
                .Where(e => e.Id == first.Id || e.Id == second.Id)
                .ToListAsync();
            Assert.All(assigned, e => Assert.NotNull(e.PrimarySectionId));
            Assert.Equal(assigned[0].PrimarySectionId, assigned[1].PrimarySectionId);
            var sectionId = assigned[0].PrimarySectionId!.Value;

            // Mark two days, then read the range grid.
            var attendance = new AttendanceController(_db, new BranchScopeService(_db))
            { ControllerContext = await ContextForAsync("manager") };
            var day1 = new DateTime(2026, 12, 14, 0, 0, 0, DateTimeKind.Utc);
            var day2 = day1.AddDays(2);
            foreach (var (day, status) in new[] { (day1, "Absent"), (day2, "Late") })
            {
                var marked = await attendance.Mark(new AttendanceMarkRequest
                {
                    ClassSectionId = sectionId,
                    Date = day,
                    Marks = new List<AttendanceMarkItem>
                    {
                        new() { StudentId = first.StudentId, EnrollmentId = first.Id, Status = status }
                    }
                });
                Assert.IsType<OkObjectResult>(marked);
            }

            var grid = Assert.IsType<OkObjectResult>(await attendance.GetGrid(
                sectionId, null, "2026-12-14", "2026-12-16"));
            var value = grid.Value!;
            Assert.Equal("2026-12-14",
                value.GetType().GetProperty("From")!.GetValue(value));
            Assert.Equal("2026-12-16",
                value.GetType().GetProperty("To")!.GetValue(value));
            var dates = ((IEnumerable)value.GetType().GetProperty("Dates")!
                .GetValue(value)!).Cast<string>().ToList();
            Assert.Equal(new[] { "2026-12-14", "2026-12-15", "2026-12-16" }, dates);

            var students = ((IEnumerable)value.GetType().GetProperty("Students")!
                .GetValue(value)!).Cast<object>().ToList();
            Assert.Equal(2, students.Count);
            var row = students.First(r =>
                (int)r.GetType().GetProperty("EnrollmentId")!.GetValue(r)! == first.Id);
            var records = (Dictionary<string, string>)row.GetType()
                .GetProperty("Records")!.GetValue(row)!;
            Assert.Equal("Absent", records["2026-12-14"]);
            Assert.Equal("Late", records["2026-12-16"]);
            Assert.False(records.ContainsKey("2026-12-15"));
        }

        [Theory]
        [InlineData("Saturday to Wednesday",
            new[] { "Saturday", "Sunday", "Monday", "Tuesday", "Wednesday" })]
        [InlineData("Sat-Wed",
            new[] { "Saturday", "Sunday", "Monday", "Tuesday", "Wednesday" })]
        [InlineData("Thu-Fri", new[] { "Thursday", "Friday" })]
        [InlineData("Thursday and Friday", new[] { "Thursday", "Friday" })]
        [InlineData("",
            new[] { "Saturday", "Sunday", "Monday", "Tuesday", "Wednesday" })]
        [InlineData("whenever",
            new[] { "Saturday", "Sunday", "Monday", "Tuesday", "Wednesday" })]
        public void ParseDefaultDays_Handles_Ranges_Lists_And_Fallback(
            string input, string[] expected)
        {
            Assert.Equal(expected, SectionLabels.ParseDefaultDays(input).ToArray());
        }
    }
}
