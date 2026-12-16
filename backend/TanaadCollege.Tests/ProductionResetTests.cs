using System;
using System.IO;
using System.Linq;
using System.Security.Claims;
using System.IdentityModel.Tokens.Jwt;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using TanaadCollege.Api.Controllers;
using TanaadCollege.Api.Data;
using TanaadCollege.Api.DTOs;
using TanaadCollege.Api.Models;
using TanaadCollege.Api.Services;
using Xunit;

namespace TanaadCollege.Tests
{
    // 2026-12-17: Mubarik — production fresh start. Wipe every test
    // record, keep college structure, exactly two normal login users,
    // and restarts must never resurrect test batches/students/users.
    public class ProductionResetTests : IDisposable
    {
        private const string OldManagerPassword = "OldManagerPassword123!";
        private const string OldCashierPassword = "OldCashierPassword123!";
        private const string NewManagerPassword = "NewManagerPass2026!";
        private const string NewCashierPassword = "NewCashierPass2026!";
        private const string Token = "production-reset-test-token-v1";

        private readonly string _dbPath;

        public ProductionResetTests()
        {
            Environment.SetEnvironmentVariable(ProductionReset.TokenEnvVar, null);
            Environment.SetEnvironmentVariable("TANAAD_MANAGER_PASSWORD", OldManagerPassword);
            Environment.SetEnvironmentVariable("TANAAD_CASHIER_PASSWORD", OldCashierPassword);
            Environment.SetEnvironmentVariable("JWT_SECRET",
                "test-jwt-secret-at-least-32-characters-long!!");
            _dbPath = Path.Combine(Path.GetTempPath(),
                "TanaadProdReset_" + Guid.NewGuid().ToString("N") + ".db");
            using var db = NewContext();
            DbInitializer.Initialize(db);
        }

        public void Dispose()
        {
            // Never leak the reset token into other test classes:
            // their fresh databases must seed normally.
            Environment.SetEnvironmentVariable(ProductionReset.TokenEnvVar, null);
            SqliteConnection.ClearAllPools();
            try { File.Delete(_dbPath); } catch { }
        }

        private TanaadDbContext NewContext()
        {
            var options = new DbContextOptionsBuilder<TanaadDbContext>()
                .UseSqlite($"Data Source={_dbPath}")
                .Options;
            return new TanaadDbContext(options);
        }

        private void Restart()
        {
            using var db = NewContext();
            DbInitializer.Initialize(db);
        }

        // Dirty test data across every transactional table.
        private async Task SeedDirtyDataAsync()
        {
            using var db = NewContext();
            var branch = await db.Branches.OrderBy(b => b.Id).FirstAsync();
            var course = await db.Courses.FirstAsync(c => c.Code == "DIP-ICT");
            var module = await db.CurriculumModules
                .Where(m => m.CourseId == course.Id)
                .OrderBy(m => m.SequenceOrder).FirstAsync();
            var intake = await db.Intakes.OrderBy(i => i.StartDate).FirstAsync();
            var room = await db.Rooms.OrderBy(r => r.Id).FirstAsync();
            var instructor = await db.Instructors.OrderBy(i => i.Id).FirstAsync();
            var slot = await db.TimeSlots.OrderBy(t => t.Id).FirstAsync();
            var cashier = await db.Roles.FirstAsync(r => r.Name == "Cashier");

                        // Legacy test-period logins that must not survive:
            // admin + staff users on Admin/Staff roles.
            var legacyAdminRole = new Role { Name = "Admin", Description = "legacy" };
            var legacyStaffRole = new Role { Name = "Staff", Description = "legacy" };
            db.Roles.AddRange(legacyAdminRole, legacyStaffRole);
            await db.SaveChangesAsync();
            db.Users.Add(new User
            {
                Username = "admin", Email = "admin@test.local",
                FullName = "Legacy Admin",
                PasswordHash = PasswordHasher.Hash(OldManagerPassword),
                RoleId = legacyAdminRole.Id, IsActive = true
            });
            db.Users.Add(new User
            {
                Username = "staff", Email = "staff@test.local",
                FullName = "Legacy Staff",
                PasswordHash = PasswordHasher.Hash(OldCashierPassword),
                RoleId = legacyStaffRole.Id, BranchId = branch.Id,
                IsActive = true
            });
            db.Users.Add(new User
            {
                Username = "testcashier", Email = "cashier@test.local",
                FullName = "Test Cashier",
                PasswordHash = PasswordHasher.Hash("CashierPassword123!"),
                RoleId = cashier.Id, BranchId = branch.Id, IsActive = true
            });
            var student = new Student
            {
                StudentId = "TC-TEST-1", FullName = "Test Student Delete Me",
                Gender = "Male", Phone = "0634000001", Status = "Active",
                BranchId = branch.Id, OriginalBranchId = branch.Id
            };
            db.Students.Add(student);
            await db.SaveChangesAsync();

            var section = new ClassSection
            {
                SectionName = "Test Section", CourseId = course.Id,
                ModuleId = module.Id, IntakeId = intake.Id,
                InstructorId = instructor.Id, RoomId = room.Id,
                MaxCapacity = 30, Status = "Active", BranchId = branch.Id
            };
            db.ClassSections.Add(section);
            await db.SaveChangesAsync();
            db.ClassSchedules.Add(new ClassSchedule
            {
                ClassSectionId = section.Id, DayOfWeek = "Saturday",
                TimeSlotId = slot.Id, RoomId = room.Id,
                InstructorId = instructor.Id
            });

            var enrollment = new Enrollment
            {
                StudentId = student.Id, CourseId = course.Id,
                IntakeId = intake.Id, PrimarySectionId = section.Id,
                ScheduleType = "Normal", StartDate = DateTime.UtcNow,
                ExpectedEndDate = DateTime.UtcNow.AddMonths(9),
                TuitionFee = 120m, CertificateFee = 65m,
                TotalExpectedAmount = 185m, Status = "Active",
                BranchId = branch.Id
            };
            db.Enrollments.Add(enrollment);
            await db.SaveChangesAsync();
            db.EnrollmentSections.Add(new EnrollmentSection
            {
                EnrollmentId = enrollment.Id, ClassSectionId = section.Id
            });
            db.Payments.Add(new Payment
            {
                ReceiptNumber = "REC-TEST-00001", StudentId = student.Id,
                EnrollmentId = enrollment.Id, Amount = 15m,
                PaymentMethod = "Zaad", RecordedBy = "manager",
                BranchId = branch.Id, FeeMonth = "2026-12",
                IdempotencyKey = "bulk-test-row-1"
            });
            var exam = new Exam
            {
                Title = "Test Exam", CourseId = course.Id,
                ModuleId = module.Id, IntakeId = intake.Id,
                ExamDate = DateTime.UtcNow, MaxMarks = 100, PassMarks = 50
            };
            db.Exams.Add(exam);
            await db.SaveChangesAsync();
            db.ExamResults.Add(new ExamResult
            {
                ExamId = exam.Id, StudentId = student.Id,
                EnrollmentId = enrollment.Id, MarksObtained = 85,
                MaxMarks = 100, Percentage = 85, Grade = "A", IsPass = true
            });
            db.Certificates.Add(new Certificate
            {
                CertificateNumber = "TC-CERT-TEST-1", StudentId = student.Id,
                EnrollmentId = enrollment.Id, CourseId = course.Id,
                IntakeId = intake.Id, Classification = "Merit"
            });
            db.AttendanceRecords.Add(new AttendanceRecord
            {
                ClassSectionId = section.Id, StudentId = student.Id,
                EnrollmentId = enrollment.Id, Date = DateTime.UtcNow.Date,
                Status = "Present", MarkedBy = "manager"
            });
            db.BranchTransfers.Add(new BranchTransfer
            {
                StudentId = student.Id, FromBranchId = branch.Id,
                ToBranchId = branch.Id, TransferredBy = "manager"
            });
            // Batch-tied fee structure must go with the batch.
            var batchFees = new FeeStructure
            {
                CourseId = course.Id, IntakeId = intake.Id,
                Name = "Test Batch Fees"
            };
            batchFees.Items.Add(new FeeStructureItem
            {
                ItemName = "Test Item", Amount = 15m,
                SequenceOrder = 1, DueMonth = 1
            });
            db.FeeStructures.Add(batchFees);
            await db.SaveChangesAsync();
        }

        private async Task<IActionResult> LoginAsync(string username, string password)
        {
            var db = NewContext();
            var config = new ConfigurationBuilder().Build();
            var controller = new AuthController(db, config, new BranchScopeService(db));
            return await controller.Login(new LoginRequest
            {
                Username = username, Password = password
            });
        }

        private void ArmReset(string token = Token)
        {
            Environment.SetEnvironmentVariable("TANAAD_MANAGER_PASSWORD", NewManagerPassword);
            Environment.SetEnvironmentVariable("TANAAD_CASHIER_PASSWORD", NewCashierPassword);
            Environment.SetEnvironmentVariable(ProductionReset.TokenEnvVar, token);
        }

        [Fact]
        public async Task Reset_Wipes_Test_Data_Keeps_Structure_Two_Users()
        {
            await SeedDirtyDataAsync();
            ArmReset();
            Restart();

            using var db = NewContext();
            // Transactional/test data: all gone.
            Assert.Equal(0, await db.Students.CountAsync());
            Assert.Equal(0, await db.Enrollments.CountAsync());
            Assert.Equal(0, await db.Payments.CountAsync());
            Assert.Equal(0, await db.Intakes.CountAsync());
            Assert.Equal(0, await db.ClassSections.CountAsync());
            Assert.Equal(0, await db.ClassSchedules.CountAsync());
            Assert.Equal(0, await db.EnrollmentSections.CountAsync());
            Assert.Equal(0, await db.Exams.CountAsync());
            Assert.Equal(0, await db.ExamResults.CountAsync());
            Assert.Equal(0, await db.Certificates.CountAsync());
            Assert.Equal(0, await db.AttendanceRecords.CountAsync());
            Assert.Equal(0, await db.BranchTransfers.CountAsync());
            Assert.Equal(0, await db.FeeStructures.CountAsync(f => f.IntakeId != null));

            // College structure kept.
            Assert.Equal(2, await db.Branches.CountAsync());
            Assert.Equal(3, await db.Roles.CountAsync()); // Manager, Cashier, Teacher
            Assert.False(await db.Roles.AnyAsync(r => r.Name == "Admin" || r.Name == "Staff"));
            Assert.Equal(3, await db.CourseCategories.CountAsync());
            Assert.True(await db.Courses.CountAsync() >= 6);
            var diploma = await db.Courses.FirstAsync(c => c.Code == "DIP-ICT");
            Assert.Equal(8, await db.CurriculumModules
                .CountAsync(m => m.CourseId == diploma.Id));
            Assert.True(await db.FeeStructures.CountAsync(f => f.IntakeId == null) >= 2);
            Assert.Equal(6, await db.GradeScales.CountAsync());
            Assert.True(await db.Rooms.CountAsync() > 0);
            Assert.True(await db.Instructors.CountAsync() > 0);
            Assert.True(await db.TimeSlots.CountAsync() > 0);

            // Exactly two users with the right roles/branches.
            var users = await db.Users.Include(u => u.Role)
                .OrderBy(u => u.Username).ToListAsync();
            Assert.Equal(2, users.Count);
            // Ordered by username: cashier, manager.
            Assert.Equal("cashier", users[0].Username);
            Assert.Equal("Cashier", users[0].FullName);
            Assert.Equal("Cashier", users[0].Role!.Name);
            Assert.NotNull(users[0].BranchId); // Campus One
            Assert.Equal("manager", users[1].Username);
            Assert.Equal("Manager", users[1].FullName);
            Assert.Equal("Manager", users[1].Role!.Name);
            Assert.Null(users[1].BranchId); // all branches

            // New credentials work; old ones and mismatched pairs fail.
            Assert.IsType<OkObjectResult>(await LoginAsync("manager", NewManagerPassword));
            Assert.IsType<OkObjectResult>(await LoginAsync("cashier", NewCashierPassword));
            Assert.IsType<UnauthorizedObjectResult>(await LoginAsync("manager", OldManagerPassword));
            Assert.IsType<UnauthorizedObjectResult>(await LoginAsync("cashier", OldCashierPassword));
            // No admin or staff login survives the wipe.
            Assert.IsType<UnauthorizedObjectResult>(await LoginAsync("admin", NewManagerPassword));
            Assert.IsType<UnauthorizedObjectResult>(await LoginAsync("staff", NewCashierPassword));
            // The exact failure in Mubarik's photo: one username with
            // the other account's password is a mismatched pair.
            Assert.IsType<UnauthorizedObjectResult>(await LoginAsync("manager", NewCashierPassword));
            // Username trim + case-insensitive match already work.
            Assert.IsType<OkObjectResult>(await LoginAsync("  Manager ", NewManagerPassword));
        }

        [Fact]
        public async Task Same_Token_And_Removed_Token_Never_Rewipe_Or_Resurrect()
        {
            await SeedDirtyDataAsync();
            ArmReset();
            Restart();

            // Real production data created after the reset.
            using (var db = NewContext())
            {
                var branch = await db.Branches.OrderBy(b => b.Id).FirstAsync();
                db.Students.Add(new Student
                {
                    StudentId = "TC-PROD-1", FullName = "Real Student",
                    Gender = "Female", Phone = "0634000002",
                    Status = "Active", BranchId = branch.Id,
                    OriginalBranchId = branch.Id
                });
                await db.SaveChangesAsync();
            }

            Restart(); // Same token still in env: no second wipe.
            using (var db = NewContext())
            {
                Assert.Equal(1, await db.Students.CountAsync());
                Assert.Equal(0, await db.Intakes.CountAsync());
                Assert.Equal(2, await db.Users.CountAsync());
            }

            Environment.SetEnvironmentVariable(ProductionReset.TokenEnvVar, null);
            Restart(); // Token removed: marker still blocks resurrection.
            using (var db = NewContext())
            {
                Assert.Equal(1, await db.Students.CountAsync());
                Assert.Equal(0, await db.Intakes.CountAsync());
                Assert.Equal(2, await db.Users.CountAsync());
            }
        }

        [Fact]
        public async Task No_Token_Never_Wipes()
        {
            await SeedDirtyDataAsync();
            Restart();
            using var db = NewContext();
            Assert.Equal(1, await db.Students.CountAsync());
            Assert.True(await db.Intakes.CountAsync() >= 12);
            Assert.Equal(5, await db.Users.CountAsync());
        }

        [Fact]
        public async Task Missing_Env_Passwords_Abort_Safely_Data_Intact()
        {
            await SeedDirtyDataAsync();
            Environment.SetEnvironmentVariable("TANAAD_MANAGER_PASSWORD", null);
            Environment.SetEnvironmentVariable("TANAAD_CASHIER_PASSWORD", null);
            Environment.SetEnvironmentVariable(ProductionReset.TokenEnvVar, Token);
            Assert.Throws<InvalidOperationException>(() => Restart());

            using var db = NewContext();
            Assert.Equal(1, await db.Students.CountAsync());
            Assert.Equal(5, await db.Users.CountAsync());
            Assert.False(await db.SystemSettings.AnyAsync(
                s => s.Key == ProductionReset.MarkerKey));
        }

        [Fact]
        public async Task New_Token_Value_Deliberately_Reruns()
        {
            await SeedDirtyDataAsync();
            ArmReset();
            Restart();
            using (var db = NewContext())
            {
                var branch = await db.Branches.OrderBy(b => b.Id).FirstAsync();
                db.Students.Add(new Student
                {
                    StudentId = "TC-PROD-2", FullName = "Real Student",
                    Gender = "Male", Phone = "0634000003",
                    Status = "Active", BranchId = branch.Id,
                    OriginalBranchId = branch.Id
                });
                await db.SaveChangesAsync();
            }
            ArmReset("production-reset-test-token-v2");
            Restart();
            using var db2 = NewContext();
            Assert.Equal(0, await db2.Students.CountAsync());
            Assert.Equal(2, await db2.Users.CountAsync());
        }
        [Fact]
        public async Task Manager_Full_Control_Cashier_Payments_Not_Manager_Only()
        {
            await SeedDirtyDataAsync();
            ArmReset();
            Restart();

            // Manager-only surfaces carry exactly the Manager role;
            // cashier is not on them. Payment recording allows both.
            string RolesOf(Type type, string method) => string.Join(",",
                type.GetCustomAttributes(typeof(AuthorizeAttribute), true)
                    .Cast<AuthorizeAttribute>()
                    .Concat(type.GetMethod(method)!
                        .GetCustomAttributes(typeof(AuthorizeAttribute), true)
                        .Cast<AuthorizeAttribute>())
                    .Select(a => a.Roles).Where(r => !string.IsNullOrEmpty(r)));
            Assert.Equal("Manager", RolesOf(typeof(UsersController), "CreateUser"));
            Assert.Equal("Manager", RolesOf(typeof(PaymentsController), "VoidPayment"));
            Assert.Equal("Manager,Cashier",
                RolesOf(typeof(PaymentsController), "RecordPayment"));

            using var db = NewContext();
            var branch = await db.Branches.OrderBy(b => b.Id).FirstAsync();
            var course = await db.Courses.FirstAsync(c => c.Code == "BCA-01");
            var intake = new Intake
            {
                Code = "BATCH-2027-01", Name = "January 2027 Batch",
                StartDate = new DateTime(2027, 1, 1, 0, 0, 0, DateTimeKind.Utc),
                EndDate = new DateTime(2027, 1, 31, 0, 0, 0, DateTimeKind.Utc),
                RegistrationOpen = true
            };
            db.Intakes.Add(intake);
            var student = new Student
            {
                StudentId = "TC-PROD-9", FullName = "Real Student",
                Gender = "Male", Phone = "0634000009", Status = "Active",
                BranchId = branch.Id, OriginalBranchId = branch.Id
            };
            db.Students.Add(student);
            await db.SaveChangesAsync();
            var enrollment = new Enrollment
            {
                StudentId = student.Id, CourseId = course.Id,
                IntakeId = intake.Id, ScheduleType = "Normal",
                StartDate = DateTime.UtcNow,
                ExpectedEndDate = DateTime.UtcNow.AddMonths(3),
                TuitionFee = 17m, CertificateFee = 25m,
                TotalExpectedAmount = 42m, Status = "Active",
                BranchId = branch.Id
            };
            db.Enrollments.Add(enrollment);
            await db.SaveChangesAsync();

            // Cashier records a payment in their own branch.
            var cashier = await db.Users.Include(u => u.Role)
                .FirstAsync(u => u.Username == "cashier");
            var identity = new ClaimsIdentity(new[]
            {
                new Claim(JwtRegisteredClaimNames.Sub, cashier.Id.ToString()),
                new Claim(ClaimTypes.Role, cashier.Role!.Name),
                new Claim(ClaimTypes.Name, cashier.Username)
            }, "test");
            var payments = new PaymentsController(db,
                new FeeLedgerService(db), new BranchScopeService(db),
                new MonthlyLedgerService(db))
            {
                ControllerContext = new ControllerContext
                {
                    HttpContext = new DefaultHttpContext
                    {
                        User = new ClaimsPrincipal(identity)
                    }
                }
            };
            var result = await payments.RecordPayment(new RecordPaymentRequest
            {
                StudentId = student.Id, EnrollmentId = enrollment.Id,
                Amount = 10m, PaymentMethod = "Cash"
            });
            Assert.IsType<CreatedAtActionResult>(result);
            var payment = await db.Payments.SingleAsync();
            Assert.Equal("cashier", payment.RecordedBy);

            // Manager scope is all-branch; cashier scope is one branch.
            var manager = await db.Users.Include(u => u.Role)
                .FirstAsync(u => u.Username == "manager");
            var scopeService = new BranchScopeService(db);
            ClaimsPrincipal Principal(User u) => new ClaimsPrincipal(
                new ClaimsIdentity(new[]
                {
                    new Claim(JwtRegisteredClaimNames.Sub, u.Id.ToString()),
                    new Claim(ClaimTypes.Role, u.Role!.Name)
                }, "test"));
            var managerScope = await scopeService.GetAsync(Principal(manager));
            var cashierScope = await scopeService.GetAsync(Principal(cashier));
            Assert.True(managerScope.IsManager);
            Assert.True(managerScope.CanAccess(999));
            Assert.False(cashierScope.IsManager);
            Assert.Equal(branch.Id, cashierScope.BranchId);
            Assert.False(cashierScope.CanAccess(999));
        }
    }
}
