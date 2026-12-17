using System;
using System.IO;
using System.Linq;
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
    // 2026-12-17: Mubarik — "change the passwords it's easy to
    // gues". One-time env-gated rotation of the Manager/Cashier
    // passwords. Production data must NOT be wiped or touched.
    public class PasswordRotationTests : IDisposable
    {
        private const string OldManagerPassword = "OldManagerPassword123!";
        private const string OldCashierPassword = "OldCashierPassword123!";
        private const string NewManagerPassword = "RotatedManagerPass!2026";
        private const string NewCashierPassword = "RotatedCashierPass!2026";
        private const string ThirdManagerPassword = "ThirdManagerPass!2026x";
        private const string ThirdCashierPassword = "ThirdCashierPass!2026x";
        private const string Token = "password-rotation-test-v1";

        private readonly string _dbPath;

        public PasswordRotationTests()
        {
            Environment.SetEnvironmentVariable(ProductionReset.TokenEnvVar, null);
            Environment.SetEnvironmentVariable(PasswordRotation.TokenEnvVar, null);
            Environment.SetEnvironmentVariable("TANAAD_MANAGER_PASSWORD", OldManagerPassword);
            Environment.SetEnvironmentVariable("TANAAD_CASHIER_PASSWORD", OldCashierPassword);
            Environment.SetEnvironmentVariable("JWT_SECRET",
                "test-jwt-secret-at-least-32-characters-long!!");
            _dbPath = Path.Combine(Path.GetTempPath(),
                "TanaadPwRotation_" + Guid.NewGuid().ToString("N") + ".db");
            using var db = NewContext();
            DbInitializer.Initialize(db);
        }

        public void Dispose()
        {
            // Never leak the rotation token into other test classes:
            // their fresh databases must seed normally.
            Environment.SetEnvironmentVariable(PasswordRotation.TokenEnvVar, null);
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

        // Real production data that rotation must never touch, plus
        // a third user whose password must stay as it is.
        private async Task SeedProductionDataAsync()
        {
            using var db = NewContext();
            var branch = await db.Branches.OrderBy(b => b.Id).FirstAsync();
            var teacher = await db.Roles.FirstAsync(r => r.Name == "Teacher");
            db.Users.Add(new User
            {
                Username = "teacher1", Email = "teacher1@test.local",
                FullName = "Real Teacher",
                PasswordHash = PasswordHasher.Hash("TeacherPassword123!"),
                RoleId = teacher.Id, BranchId = branch.Id, IsActive = true
            });
            db.Students.Add(new Student
            {
                StudentId = "TC-PROD-1", FullName = "Real Student",
                Gender = "Female", Phone = "0634000002",
                Status = "Active", BranchId = branch.Id,
                OriginalBranchId = branch.Id
            });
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

        private void ArmRotation(string token = Token,
            string managerPassword = NewManagerPassword,
            string cashierPassword = NewCashierPassword)
        {
            Environment.SetEnvironmentVariable("TANAAD_MANAGER_PASSWORD", managerPassword);
            Environment.SetEnvironmentVariable("TANAAD_CASHIER_PASSWORD", cashierPassword);
            Environment.SetEnvironmentVariable(PasswordRotation.TokenEnvVar, token);
        }

        [Fact]
        public async Task Rotation_Changes_Passwords_Data_Untouched()
        {
            await SeedProductionDataAsync();
            int managerVersionBefore, cashierVersionBefore, intakesBefore;
            string teacherHashBefore;
            using (var db = NewContext())
            {
                managerVersionBefore = (await db.Users
                    .FirstAsync(u => u.Username == "manager")).TokenVersion;
                cashierVersionBefore = (await db.Users
                    .FirstAsync(u => u.Username == "cashier")).TokenVersion;
                teacherHashBefore = (await db.Users
                    .FirstAsync(u => u.Username == "teacher1")).PasswordHash;
                intakesBefore = await db.Intakes.CountAsync();
            }

            ArmRotation();
            Restart();

            // New passwords work; old and mismatched pairs fail.
            Assert.IsType<OkObjectResult>(await LoginAsync("manager", NewManagerPassword));
            Assert.IsType<OkObjectResult>(await LoginAsync("cashier", NewCashierPassword));
            Assert.IsType<UnauthorizedObjectResult>(await LoginAsync("manager", OldManagerPassword));
            Assert.IsType<UnauthorizedObjectResult>(await LoginAsync("cashier", OldCashierPassword));
            Assert.IsType<UnauthorizedObjectResult>(await LoginAsync("manager", NewCashierPassword));

            using var db2 = NewContext();
            // Existing tokens revoked via TokenVersion bump.
            Assert.Equal(managerVersionBefore + 1, (await db2.Users
                .FirstAsync(u => u.Username == "manager")).TokenVersion);
            Assert.Equal(cashierVersionBefore + 1, (await db2.Users
                .FirstAsync(u => u.Username == "cashier")).TokenVersion);
            // Other users and college data untouched.
            Assert.Equal(teacherHashBefore, (await db2.Users
                .FirstAsync(u => u.Username == "teacher1")).PasswordHash);
            Assert.Equal(3, await db2.Users.CountAsync());
            Assert.Equal(1, await db2.Students.CountAsync());
            Assert.Equal(intakesBefore, await db2.Intakes.CountAsync());
            Assert.True(await db2.SystemSettings.AnyAsync(
                s => s.Key == PasswordRotation.MarkerKey && s.Value == Token));
        }

        [Fact]
        public async Task Same_Token_Restart_Never_Rerotates()
        {
            await SeedProductionDataAsync();
            ArmRotation();
            Restart();

            // Same token, different env passwords: must be a no-op.
            ArmRotation(Token, ThirdManagerPassword, ThirdCashierPassword);
            Restart();

            Assert.IsType<OkObjectResult>(await LoginAsync("manager", NewManagerPassword));
            Assert.IsType<OkObjectResult>(await LoginAsync("cashier", NewCashierPassword));
            Assert.IsType<UnauthorizedObjectResult>(await LoginAsync("manager", ThirdManagerPassword));
            Assert.IsType<UnauthorizedObjectResult>(await LoginAsync("cashier", ThirdCashierPassword));
            using var db = NewContext();
            Assert.Equal(1, await db.Students.CountAsync());
        }

        [Fact]
        public async Task No_Token_Never_Rotates()
        {
            await SeedProductionDataAsync();
            Environment.SetEnvironmentVariable("TANAAD_MANAGER_PASSWORD", NewManagerPassword);
            Environment.SetEnvironmentVariable("TANAAD_CASHIER_PASSWORD", NewCashierPassword);
            Restart(); // Rotation token not set.

            Assert.IsType<OkObjectResult>(await LoginAsync("manager", OldManagerPassword));
            Assert.IsType<OkObjectResult>(await LoginAsync("cashier", OldCashierPassword));
            Assert.IsType<UnauthorizedObjectResult>(await LoginAsync("manager", NewManagerPassword));
            using var db = NewContext();
            Assert.False(await db.SystemSettings.AnyAsync(
                s => s.Key == PasswordRotation.MarkerKey));
        }

        [Fact]
        public async Task Missing_Env_Passwords_Abort_Hashes_Unchanged()
        {
            await SeedProductionDataAsync();
            string managerHashBefore, cashierHashBefore;
            using (var db = NewContext())
            {
                managerHashBefore = (await db.Users
                    .FirstAsync(u => u.Username == "manager")).PasswordHash;
                cashierHashBefore = (await db.Users
                    .FirstAsync(u => u.Username == "cashier")).PasswordHash;
            }

            Environment.SetEnvironmentVariable("TANAAD_MANAGER_PASSWORD", null);
            Environment.SetEnvironmentVariable("TANAAD_CASHIER_PASSWORD", null);
            Environment.SetEnvironmentVariable(PasswordRotation.TokenEnvVar, Token);
            Assert.Throws<InvalidOperationException>(() => Restart());

            using var db2 = NewContext();
            Assert.Equal(managerHashBefore, (await db2.Users
                .FirstAsync(u => u.Username == "manager")).PasswordHash);
            Assert.Equal(cashierHashBefore, (await db2.Users
                .FirstAsync(u => u.Username == "cashier")).PasswordHash);
            Assert.Equal(1, await db2.Students.CountAsync());
            Assert.False(await db2.SystemSettings.AnyAsync(
                s => s.Key == PasswordRotation.MarkerKey));
            // Old logins still work after the aborted rotation.
            Assert.IsType<OkObjectResult>(await LoginAsync("manager", OldManagerPassword));
        }

        [Fact]
        public async Task Equal_Or_Short_Passwords_Abort_Hashes_Unchanged()
        {
            await SeedProductionDataAsync();
            ArmRotation(Token, NewManagerPassword, NewManagerPassword);
            Assert.Throws<InvalidOperationException>(() => Restart());

            ArmRotation(Token, "short", NewCashierPassword);
            Assert.Throws<InvalidOperationException>(() => Restart());

            Assert.IsType<OkObjectResult>(await LoginAsync("manager", OldManagerPassword));
            Assert.IsType<OkObjectResult>(await LoginAsync("cashier", OldCashierPassword));
            using var db = NewContext();
            Assert.Equal(1, await db.Students.CountAsync());
            Assert.False(await db.SystemSettings.AnyAsync(
                s => s.Key == PasswordRotation.MarkerKey));
        }
    }
}
