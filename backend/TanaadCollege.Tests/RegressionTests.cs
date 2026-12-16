using System;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TanaadCollege.Api.Data;
using TanaadCollege.Api.Models;
using TanaadCollege.Api.Services;
using Xunit;

namespace TanaadCollege.Tests
{
    public class RegressionTests : IDisposable
    {
        private readonly TanaadDbContext _db;
        private readonly string _dbPath;

        public RegressionTests()
        {
            Environment.SetEnvironmentVariable("TANAAD_MANAGER_PASSWORD", "TestManagerPassword123!");
            Environment.SetEnvironmentVariable("TANAAD_CASHIER_PASSWORD", "TestCashierPassword123!");
            _dbPath = Path.Combine(Path.GetTempPath(), "TanaadRegression_" + Guid.NewGuid().ToString("N") + ".db");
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

        [Fact]
        public void Initializer_Is_Idempotent()
        {
            DbInitializer.Initialize(_db);
            DbInitializer.Initialize(_db);
            Assert.Equal(3, _db.Roles.Count()); // Manager, Cashier, Teacher
            Assert.Equal(2, _db.Users.Count());
            Assert.Equal(8, _db.TimeSlots.Count());
            Assert.Equal(6, _db.GradeScales.Count());
            Assert.True(_db.Intakes.Any(i => i.RegistrationOpen));
        }

        [Fact]
        public void PasswordHasher_Roundtrip_And_Malformed_Hashes()
        {
            var hash = PasswordHasher.Hash("Correct Horse Battery Staple 123");
            Assert.True(PasswordHasher.Verify("Correct Horse Battery Staple 123", hash, out var rehash));
            Assert.False(rehash);
            Assert.False(PasswordHasher.Verify("wrong password", hash, out _));
            Assert.NotEqual(hash, PasswordHasher.Hash("Correct Horse Battery Staple 123"));

            // Malformed stored hashes must fail closed, never throw or hang.
            Assert.False(PasswordHasher.Verify("x", "pbkdf2-sha256$999999999$AAAA$AAAA", out _));
            Assert.False(PasswordHasher.Verify("x", "pbkdf2-sha256$600000$$", out _));
            Assert.False(PasswordHasher.Verify("x", "pbkdf2-sha256$600000$not-base64!$not-base64!", out _));
            Assert.False(PasswordHasher.Verify("x", "", out _));
            Assert.False(PasswordHasher.Verify("x", null!, out _));
        }

        private async Task<(Student student, Enrollment enrollment, Course course, Intake intake)> SeedEnrollmentAsync(decimal total = 52m)
        {
            var course = await _db.Courses.FirstAsync(c => c.Code == "BCA-01");
            var intake = await _db.Intakes.OrderBy(i => i.StartDate).FirstAsync();
            var student = new Student
            {
                StudentId = "TC-TEST-" + Guid.NewGuid().ToString("N")[..6],
                FullName = "Test Student", Gender = "Female", Status = "Active"
            };
            _db.Students.Add(student);
            await _db.SaveChangesAsync();
            var enrollment = new Enrollment
            {
                StudentId = student.Id, CourseId = course.Id, IntakeId = intake.Id,
                ScheduleType = "Normal", StartDate = DateTime.UtcNow,
                ExpectedEndDate = DateTime.UtcNow.AddMonths(3),
                TuitionFee = total, Discount = 0, CertificateFee = 0,
                TotalExpectedAmount = total, Status = "Active"
            };
            _db.Enrollments.Add(enrollment);
            await _db.SaveChangesAsync();
            return (student, enrollment, course, intake);
        }

        [Fact]
        public async Task Payments_Reject_Overpayment_And_Are_Idempotent()
        {
            var (student, enrollment, _, _) = await SeedEnrollmentAsync(52m);
            var fees = new FeeLedgerService(_db);

            var first = await fees.RecordPaymentAsync(student.Id, enrollment.Id, 20m, "Cash", "Manager", "", "key-1");
            Assert.Equal(20m, first.PaidSoFar);

            // Same idempotency key replays the original receipt, no double charge.
            var replay = await fees.RecordPaymentAsync(student.Id, enrollment.Id, 20m, "Cash", "Manager", "", "key-1");
            Assert.Equal(first.ReceiptNumber, replay.ReceiptNumber);
            Assert.Equal(1, await _db.Payments.CountAsync());

            await Assert.ThrowsAsync<InvalidOperationException>(() =>
                fees.RecordPaymentAsync(student.Id, enrollment.Id, 33m, "Cash", "Manager", ""));
            await Assert.ThrowsAsync<InvalidOperationException>(() =>
                fees.RecordPaymentAsync(student.Id, enrollment.Id, 10.005m, "Cash", "Manager", ""));
            await Assert.ThrowsAsync<InvalidOperationException>(() =>
                fees.RecordPaymentAsync(student.Id, enrollment.Id, 0m, "Cash", "Manager", ""));

            var settled = await fees.RecordPaymentAsync(student.Id, enrollment.Id, 32m, "Zaad", "Manager", "");
            Assert.Equal(52m, settled.PaidSoFar);
            Assert.Equal(0m, settled.DueNowAmount);
            Assert.True(settled.UpToDate);
            await Assert.ThrowsAsync<InvalidOperationException>(() =>
                fees.RecordPaymentAsync(student.Id, enrollment.Id, 1m, "Cash", "Manager", ""));

            var history = await fees.GetStudentPaymentHistoryAsync(student.Id);
            Assert.Equal(2, history.Count);
            Assert.Equal(20m, history[0].PaidSoFar);
            Assert.Equal(52m, history[1].PaidSoFar);
        }

        [Fact]
        public async Task Voided_Payments_Do_Not_Count_Toward_Balance()
        {
            var (student, enrollment, _, _) = await SeedEnrollmentAsync(50m);
            var fees = new FeeLedgerService(_db);
            var receipt = await fees.RecordPaymentAsync(student.Id, enrollment.Id, 50m, "Cash", "Manager", "");

            var payment = await _db.Payments.FirstAsync(p => p.ReceiptNumber == receipt.ReceiptNumber);
            payment.IsVoided = true;
            payment.VoidReason = "Entered in error";
            await _db.SaveChangesAsync();

            var balance = await fees.GetEnrollmentBalanceAsync(enrollment.Id);
            Assert.Equal(0m, balance.TotalPaid);
            Assert.True(balance.DueNowAmount > 0m); // first stage due again after void
            Assert.Equal("Unpaid", balance.PaymentStatus);
        }

        [Fact]
        public async Task Exams_Validate_Match_And_Pass_Marks()
        {
            var (student, enrollment, course, intake) = await SeedEnrollmentAsync();
            var exams = new ExamGradingService(_db);

            await Assert.ThrowsAsync<InvalidOperationException>(() =>
                exams.CreateExamAsync(course.Id, null, intake.Id, "Bad pass mark", DateTime.UtcNow, 30m, 50m, ""));

            var advanced = await _db.Courses.FirstAsync(c => c.Code == "ADV-GD");
            await Assert.ThrowsAsync<InvalidOperationException>(() =>
                exams.CreateExamAsync(advanced.Id, null, intake.Id, "Advanced exam", DateTime.UtcNow, 100m, 50m, ""));

            var exam = await exams.CreateExamAsync(course.Id, null, intake.Id, "Final", DateTime.UtcNow, 100m, 50m, "");
            var result = await exams.RecordStudentResultAsync(exam.Id, student.Id, enrollment.Id, 90m, "");
            Assert.Equal("A+", result.Grade);
            Assert.True(result.IsPass);

            // A different course's exam must reject this enrollment.
            var diploma = await _db.Courses.FirstAsync(c => c.Code == "DIP-ICT");
            var otherExam = await exams.CreateExamAsync(diploma.Id, null, intake.Id, "Diploma final", DateTime.UtcNow, 100m, 50m, "");
            await Assert.ThrowsAsync<InvalidOperationException>(() =>
                exams.RecordStudentResultAsync(otherExam.Id, student.Id, enrollment.Id, 80m, ""));

            await Assert.ThrowsAsync<InvalidOperationException>(() =>
                exams.RecordStudentResultAsync(exam.Id, student.Id, enrollment.Id, 101m, ""));
        }

        [Fact]
        public async Task Scheduling_Rejects_Invalid_Day_And_Allows_Adjacent_Slots()
        {
            var course = await _db.Courses.FirstAsync(c => c.Code == "BCA-01");
            var intake = await _db.Intakes.OrderBy(i => i.StartDate).FirstAsync();
            var room = await _db.Rooms.FirstAsync(r => r.Name == "Room 1");
            var instructor = await _db.Instructors.FirstAsync();
            var slots = await _db.TimeSlots.OrderBy(t => t.StartTime).Take(2).ToListAsync();
            var section = new ClassSection
            {
                SectionName = "Section T", CourseId = course.Id, IntakeId = intake.Id,
                RoomId = room.Id, InstructorId = instructor.Id, MaxCapacity = 20, Status = "Active"
            };
            _db.ClassSections.Add(section);
            await _db.SaveChangesAsync();
            _db.ClassSchedules.Add(new ClassSchedule
            {
                ClassSectionId = section.Id, DayOfWeek = "Saturday",
                TimeSlotId = slots[0].Id, RoomId = room.Id, InstructorId = instructor.Id
            });
            await _db.SaveChangesAsync();

            var conflicts = new SchedulingConflictService(_db);
            var invalid = await conflicts.CheckScheduleConflictsAsync(section.Id, "Funday", slots[1].Id, room.Id, instructor.Id);
            Assert.True(invalid.HasConflict);
            Assert.Equal("Invalid", invalid.ConflictType);

            var sameSlot = await conflicts.CheckScheduleConflictsAsync(section.Id, "saturday", slots[0].Id, room.Id, instructor.Id);
            Assert.True(sameSlot.HasConflict);

            var adjacent = await conflicts.CheckScheduleConflictsAsync(section.Id, "Saturday", slots[1].Id, room.Id, instructor.Id);
            Assert.False(adjacent.HasConflict);

            var otherDay = await conflicts.CheckScheduleConflictsAsync(section.Id, "Sunday", slots[0].Id, room.Id, instructor.Id);
            Assert.False(otherDay.HasConflict);
        }
    }
}
