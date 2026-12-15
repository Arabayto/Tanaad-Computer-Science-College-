using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using TanaadCollege.Api.Data;
using TanaadCollege.Api.Models;
using TanaadCollege.Api.Services;
using Xunit;

namespace TanaadCollege.Tests
{
    public class CollegeManagementSystemTests : IDisposable
    {
        private readonly TanaadDbContext _db;
        private readonly SchedulingConflictService _conflictService;
        private readonly FeeLedgerService _feeService;
        private readonly ExamGradingService _examService;
        private readonly string _dbName;

        public CollegeManagementSystemTests()
        {
            Environment.SetEnvironmentVariable("ADMIN_INITIAL_PASSWORD", "TestAdminPassword123!");
            Environment.SetEnvironmentVariable("STAFF_INITIAL_PASSWORD", "TestStaffPassword123!");
            _dbName = System.IO.Path.Combine(System.IO.Path.GetTempPath(),
                "TanaadTestDb_" + Guid.NewGuid().ToString("N") + ".db");
            var options = new DbContextOptionsBuilder<TanaadDbContext>()
                .UseSqlite($"Data Source={_dbName}")
                .Options;

            _db = new TanaadDbContext(options);
            DbInitializer.Initialize(_db);

            _conflictService = new SchedulingConflictService(_db);
            _feeService = new FeeLedgerService(_db);
            _examService = new ExamGradingService(_db);
        }

        public void Dispose()
        {
            _db.Dispose();
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            try { System.IO.File.Delete(_dbName); } catch { }
        }

        [Fact]
        public async Task Run_Full_Tanaad_College_EndToEnd_Specification()
        {
            // =========================================================================
            // 1. Create an intake (January 2027 Intake)
            // =========================================================================
            var intakeJan = new Intake
            {
                Code = "INTAKE-2027-TEST-01",
                Name = "January 2027 Intake",
                StartDate = new DateTime(2027, 1, 1),
                EndDate = new DateTime(2027, 3, 31),
                RegistrationOpen = true,
                Notes = "Primary Q1 Intake"
            };
            _db.Intakes.Add(intakeJan);
            await _db.SaveChangesAsync();

            Assert.True(intakeJan.Id > 0);
            var savedIntake = await _db.Intakes.FindAsync(intakeJan.Id);
            Assert.NotNull(savedIntake);
            Assert.Equal("January 2027 Intake", savedIntake!.Name);

            // =========================================================================
            // 2. Create Diploma ICT
            // =========================================================================
            var catDiploma = await _db.CourseCategories.FirstAsync(c => c.Code == "DIP");
            var diplomaCourse = new Course
            {
                Name = "Diploma in ICT",
                Code = "DIP-ICT-2027",
                CategoryId = catDiploma.Id,
                DurationMonths = 9,
                DefaultFee = 180.00m,
                HasExams = true,
                CertificateRequired = true,
                DefaultScheduleType = "Normal"
            };
            _db.Courses.Add(diplomaCourse);
            await _db.SaveChangesAsync();

            Assert.True(diplomaCourse.Id > 0);

            // =========================================================================
            // 3. Create Hardware A+ (Module)
            // =========================================================================
            var hardwareModule = new CurriculumModule
            {
                CourseId = diplomaCourse.Id,
                Name = "Hardware (A+)",
                Description = "Computer Hardware Architecture & Diagnostics",
                DurationMonths = 2,
                SequenceOrder = 1,
                StartMonth = 1,
                EndMonth = 2,
                ExamRequired = true
            };
            _db.CurriculumModules.Add(hardwareModule);
            await _db.SaveChangesAsync();

            Assert.True(hardwareModule.Id > 0);

            // =========================================================================
            // 4. Create two sections: Hardware A+ Section A and Hardware A+ Section B
            // =========================================================================
            var secA = new ClassSection
            {
                SectionName = "Hardware (A+) - Section A",
                CourseId = diplomaCourse.Id,
                ModuleId = hardwareModule.Id,
                IntakeId = intakeJan.Id,
                MaxCapacity = 30,
                Status = "Active"
            };
            var secB = new ClassSection
            {
                SectionName = "Hardware (A+) - Section B",
                CourseId = diplomaCourse.Id,
                ModuleId = hardwareModule.Id,
                IntakeId = intakeJan.Id,
                MaxCapacity = 30,
                Status = "Active"
            };
            _db.ClassSections.AddRange(secA, secB);
            await _db.SaveChangesAsync();

            // Rooms & Instructors
            var room1 = await _db.Rooms.FirstAsync(r => r.Name == "Room 1");
            var room2 = await _db.Rooms.FirstAsync(r => r.Name == "Room 2");
            var room3 = await _db.Rooms.FirstAsync(r => r.Name == "Room 3");

            var teacherAhmed = await _db.Instructors.FirstAsync(i => i.Name.Contains("Ahmed"));
            var teacherMohamed = await _db.Instructors.FirstAsync(i => i.Name.Contains("Mohamed"));
            var teacherHassan = await _db.Instructors.FirstAsync(i => i.Name.Contains("Hassan"));

            // 08:00 AM - 09:00 AM Slot
            var slot8to9 = await _db.TimeSlots.FirstAsync(t => t.StartTime == new TimeSpan(8, 0, 0));

            // =========================================================================
            // 5 & 6. Schedule both at 08:00 AM - 09:00 AM in DIFFERENT ROOMS
            // =========================================================================
            var conflictSecA = await _conflictService.CheckScheduleConflictsAsync(secA.Id, "Saturday", slot8to9.Id, room1.Id, teacherAhmed.Id);
            Assert.False(conflictSecA.HasConflict);

            var schedA = new ClassSchedule
            {
                ClassSectionId = secA.Id,
                DayOfWeek = "Saturday",
                TimeSlotId = slot8to9.Id,
                RoomId = room1.Id,
                InstructorId = teacherAhmed.Id
            };
            _db.ClassSchedules.Add(schedA);
            await _db.SaveChangesAsync();

            // Check Section B in Room 2 with Teacher Mohamed
            var conflictSecB = await _conflictService.CheckScheduleConflictsAsync(secB.Id, "Saturday", slot8to9.Id, room2.Id, teacherMohamed.Id);
            Assert.False(conflictSecB.HasConflict);

            var schedB = new ClassSchedule
            {
                ClassSectionId = secB.Id,
                DayOfWeek = "Saturday",
                TimeSlotId = slot8to9.Id,
                RoomId = room2.Id,
                InstructorId = teacherMohamed.Id
            };
            _db.ClassSchedules.Add(schedB);
            await _db.SaveChangesAsync();

            // =========================================================================
            // 7. Verify that BOTH parallel classes are accepted without error
            // =========================================================================
            var schedulesAt8 = await _db.ClassSchedules
                .Where(s => s.DayOfWeek == "Saturday" && s.TimeSlotId == slot8to9.Id)
                .ToListAsync();
            Assert.Equal(2, schedulesAt8.Count); // Parallel classes running simultaneously!

            // =========================================================================
            // 8 & 9. Try assigning both sections to the SAME ROOM at the same time -> REJECT CONFLICT!
            // =========================================================================
            var roomConflictCheck = await _conflictService.CheckScheduleConflictsAsync(secB.Id, "Saturday", slot8to9.Id, room1.Id, teacherMohamed.Id);
            Assert.True(roomConflictCheck.HasConflict);
            Assert.Equal("Room", roomConflictCheck.ConflictType);
            Assert.Contains("Room 1", roomConflictCheck.Message);

            // =========================================================================
            // 10 & 11. Create Multimedia at 08:00 AM - 09:00 AM in another room (Room 3) -> ACCEPTED!
            // =========================================================================
            var multimediaModule = new CurriculumModule
            {
                CourseId = diplomaCourse.Id,
                Name = "Multimedia",
                DurationMonths = 1,
                SequenceOrder = 2,
                StartMonth = 3,
                EndMonth = 3,
                ExamRequired = true
            };
            _db.CurriculumModules.Add(multimediaModule);
            await _db.SaveChangesAsync();

            var secMultimedia = new ClassSection
            {
                SectionName = "Multimedia - Section A",
                CourseId = diplomaCourse.Id,
                ModuleId = multimediaModule.Id,
                IntakeId = intakeJan.Id,
                MaxCapacity = 30,
                Status = "Active"
            };
            _db.ClassSections.Add(secMultimedia);
            await _db.SaveChangesAsync();

            var conflictMultimedia = await _conflictService.CheckScheduleConflictsAsync(secMultimedia.Id, "Saturday", slot8to9.Id, room3.Id, teacherHassan.Id);
            Assert.False(conflictMultimedia.HasConflict);

            var schedMulti = new ClassSchedule
            {
                ClassSectionId = secMultimedia.Id,
                DayOfWeek = "Saturday",
                TimeSlotId = slot8to9.Id,
                RoomId = room3.Id,
                InstructorId = teacherHassan.Id
            };
            _db.ClassSchedules.Add(schedMulti);
            await _db.SaveChangesAsync();

            // Total 3 parallel classes running at 08:00 AM on Saturday across Room 1, Room 2, Room 3!
            var parallelCount = await _db.ClassSchedules.CountAsync(s => s.DayOfWeek == "Saturday" && s.TimeSlotId == slot8to9.Id);
            Assert.Equal(3, parallelCount);

            // =========================================================================
            // 12 & 13. Assign the same instructor (Teacher Ahmed) to two classes at 08:00 AM -> REJECT!
            // =========================================================================
            var instructorConflict = await _conflictService.CheckScheduleConflictsAsync(secMultimedia.Id, "Saturday", slot8to9.Id, room3.Id, teacherAhmed.Id, schedMulti.Id);
            Assert.True(instructorConflict.HasConflict);
            Assert.Equal("Instructor", instructorConflict.ConflictType);
            Assert.Contains("Teacher Ahmed Ali", instructorConflict.Message);

            // =========================================================================
            // 18. Register students (TC-000101, TC-000102)
            // =========================================================================
            var student1 = new Student
            {
                StudentId = "TC-000101",
                FullName = "Ahmed Ali Barre",
                Gender = "Male",
                Phone = "+252615111111",
                Email = "ahmed.barre@test.com",
                Status = "Active"
            };
            var student2 = new Student
            {
                StudentId = "TC-000102",
                FullName = "Fatima Omar Hassan",
                Gender = "Female",
                Phone = "+252615222222",
                Email = "fatima.omar@test.com",
                Status = "Active"
            };
            _db.Students.AddRange(student1, student2);
            await _db.SaveChangesAsync();

            // =========================================================================
            // 19. Enroll them into sections
            // =========================================================================
            var enrollment1 = new Enrollment
            {
                StudentId = student1.Id,
                CourseId = diplomaCourse.Id,
                IntakeId = intakeJan.Id,
                PrimarySectionId = secA.Id,
                ScheduleType = "Normal",
                StartDate = DateTime.UtcNow,
                ExpectedEndDate = DateTime.UtcNow.AddMonths(9),
                TuitionFee = 180.00m,
                Discount = 0,
                CertificateFee = 20.00m,
                TotalExpectedAmount = 200.00m,
                Status = "Active"
            };
            _db.Enrollments.Add(enrollment1);
            await _db.SaveChangesAsync();

            _db.EnrollmentSections.Add(new EnrollmentSection
            {
                EnrollmentId = enrollment1.Id,
                ClassSectionId = secA.Id
            });
            await _db.SaveChangesAsync();

            // =========================================================================
            // 14 & 15. Assign the same student to two classes at the same time -> REJECT CONFLICT!
            // =========================================================================
            // Student 1 is in Section A (08:00 - 09:00 on Saturday).
            // Trying to enroll into Section B (also 08:00 - 09:00 on Saturday) must be rejected!
            var studentConflict = await _conflictService.CheckStudentEnrollmentConflictAsync(student1.Id, secB.Id);
            Assert.True(studentConflict.HasConflict);
            Assert.Equal("Student", studentConflict.ConflictType);
            Assert.Contains("Ahmed Ali Barre", studentConflict.Message);

            // =========================================================================
            // 16 & 17. Create Basic Computer class & test remaining time slots
            // =========================================================================
            var courseBasic = await _db.Courses.FirstAsync(c => c.Code == "BCA-01");
            var secBasic = new ClassSection
            {
                SectionName = "Basic Computer - Morning Batch",
                CourseId = courseBasic.Id,
                IntakeId = intakeJan.Id,
                MaxCapacity = 30,
                Status = "Active"
            };
            _db.ClassSections.Add(secBasic);
            await _db.SaveChangesAsync();

            // Test standard college slots:
            // 08:00-09:00, 09:00-10:00, 10:00-11:00, 02:30-03:30, 04:00-05:00, 05:00-06:00, 06:30-07:30, 07:30-08:30
            var slotsList = await _db.TimeSlots.ToListAsync();
            var allTimeSlots = slotsList.OrderBy(t => t.StartTime).ToList();
            Assert.Equal(8, allTimeSlots.Count);

            var expectedStartTimes = new[]
            {
                new TimeSpan(8, 0, 0),
                new TimeSpan(9, 0, 0),
                new TimeSpan(10, 0, 0),
                new TimeSpan(14, 30, 0),
                new TimeSpan(16, 0, 0),
                new TimeSpan(17, 0, 0),
                new TimeSpan(18, 30, 0),
                new TimeSpan(19, 30, 0)
            };

            for (int i = 0; i < expectedStartTimes.Length; i++)
            {
                Assert.Equal(expectedStartTimes[i], allTimeSlots[i].StartTime);
            }

            // =========================================================================
            // 20 & 21. Record partial payments & verify balances
            // Basic Computer fee: Month 1 = $10
            // =========================================================================
            var enrollment2 = new Enrollment
            {
                StudentId = student2.Id,
                CourseId = courseBasic.Id,
                IntakeId = intakeJan.Id,
                PrimarySectionId = secBasic.Id,
                ScheduleType = "Normal",
                StartDate = DateTime.UtcNow,
                ExpectedEndDate = DateTime.UtcNow.AddMonths(3),
                TuitionFee = 42.00m, // $10 + $7 + $25
                Discount = 0,
                CertificateFee = 10.00m,
                TotalExpectedAmount = 52.00m,
                Status = "Active"
            };
            _db.Enrollments.Add(enrollment2);
            await _db.SaveChangesAsync();

            // Record partial payment: $5 on student2's enrollment
            var receipt1 = await _feeService.RecordPaymentAsync(
                student2.Id,
                enrollment2.Id,
                5.00m,
                "Cash",
                "Admin",
                "Partial payment for Month 1");

            Assert.NotNull(receipt1);
            Assert.Equal(5.00m, receipt1.AmountPaid);
            Assert.Equal(52.00m, receipt1.PreviousBalance);
            Assert.Equal(47.00m, receipt1.RemainingBalance); // 52 - 5 = 47

            // Record another $5 payment
            var receipt2 = await _feeService.RecordPaymentAsync(
                student2.Id,
                enrollment2.Id,
                5.00m,
                "Zaad",
                "Admin",
                "Remaining balance for Month 1");

            Assert.Equal(5.00m, receipt2.AmountPaid);
            Assert.Equal(47.00m, receipt2.PreviousBalance);
            Assert.Equal(42.00m, receipt2.RemainingBalance); // 47 - 5 = 42

            // =========================================================================
            // 22. Print receipts (Official Tanaad College Receipt details)
            // =========================================================================
            var fetchedReceipt = await _feeService.GetReceiptByNumberAsync(receipt1.ReceiptNumber);
            Assert.NotNull(fetchedReceipt);
            Assert.Equal("Tanaad College", fetchedReceipt.CollegeName);
            Assert.Equal("Center of Leading IT & Technology", fetchedReceipt.CollegeTagline);
            Assert.Equal("TC-000102", fetchedReceipt.StudentId);
            Assert.Equal("Fatima Omar Hassan", fetchedReceipt.StudentName);
            Assert.Equal(5.00m, fetchedReceipt.AmountPaid);
            Assert.StartsWith("REC-", fetchedReceipt.ReceiptNumber);

            // =========================================================================
            // 23 & 24. Create exams for Diploma and Basic Computer, enter marks & results
            // =========================================================================
            var examDiploma = await _examService.CreateExamAsync(
                diplomaCourse.Id,
                hardwareModule.Id,
                intakeJan.Id,
                "Hardware A+ Midterm Examination",
                DateTime.UtcNow,
                100.00m,
                50.00m,
                "Practical and theory examination");

            Assert.NotNull(examDiploma);
            Assert.True(examDiploma.Id > 0);

            // Enter marks for Student 1: 85/100 -> Grade A (Very Good), IsPass = true
            var resultStudent1 = await _examService.RecordStudentResultAsync(
                examDiploma.Id,
                student1.Id,
                enrollment1.Id,
                85.00m,
                "Excellent lab demonstration and written performance");

            Assert.Equal(85.00m, resultStudent1.MarksObtained);
            Assert.Equal(85.00m, resultStudent1.Percentage);
            Assert.Equal("A", resultStudent1.Grade);
            Assert.True(resultStudent1.IsPass);

            // Create exam for Basic Computer (Windows 11)
            var win11Module = await _db.CurriculumModules.FirstAsync(m => m.Name == "Windows 11");
            var examBasic = await _examService.CreateExamAsync(
                courseBasic.Id,
                win11Module.Id,
                intakeJan.Id,
                "Windows 11 Module Test",
                DateTime.UtcNow,
                50.00m,
                25.00m,
                "Desktop and file system operations");

            Assert.NotNull(examBasic);

            // =========================================================================
            // 25. Do NOT create exams for advanced courses (verify system rejects!)
            // =========================================================================
            var advCourse = await _db.Courses.FirstAsync(c => c.Code == "ADV-GD"); // Graphic Design
            await Assert.ThrowsAsync<InvalidOperationException>(async () =>
            {
                await _examService.CreateExamAsync(
                    advCourse.Id,
                    null,
                    intakeJan.Id,
                    "Graphic Design Exam",
                    DateTime.UtcNow,
                    100.00m,
                    50.00m,
                    "Should fail");
            });

            // =========================================================================
            // 26. Create a new intake (April 2027 Intake)
            // =========================================================================
            var intakeApril = new Intake
            {
                Code = "INTAKE-2027-TEST-04",
                Name = "April 2027 Intake",
                StartDate = new DateTime(2027, 4, 1),
                EndDate = new DateTime(2027, 6, 30),
                RegistrationOpen = true,
                Notes = "Second quarter cohort"
            };
            _db.Intakes.Add(intakeApril);
            await _db.SaveChangesAsync();

            Assert.True(intakeApril.Id > 0);

            // Issue Certificate to Student 1 in January intake
            var certStudent1 = new Certificate
            {
                CertificateNumber = "TC-CERT-2027-00001",
                StudentId = student1.Id,
                EnrollmentId = enrollment1.Id,
                CourseId = diplomaCourse.Id,
                IntakeId = intakeJan.Id,
                IssueDate = DateTime.UtcNow,
                Classification = "Distinction",
                CertificateFeePaid = true
            };
            _db.Certificates.Add(certStudent1);
            await _db.SaveChangesAsync();

            // =========================================================================
            // 27. Verify that every previous student's history is 100% intact!
            // =========================================================================
            var allIntakes = await _db.Intakes.ToListAsync();
            Assert.Contains(allIntakes, i => i.Name == "January 2027 Intake");
            Assert.Contains(allIntakes, i => i.Name == "April 2027 Intake");

            // Student 1 (from January intake) full verification:
            var prevStudent1 = await _db.Students
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.Payments)
                .Include(s => s.ExamResults)
                .Include(s => s.Certificates)
                .FirstOrDefaultAsync(s => s.StudentId == "TC-000101");

            Assert.NotNull(prevStudent1);
            Assert.Single(prevStudent1.Enrollments);
            Assert.Equal("DIP-ICT-2027", prevStudent1.Enrollments.First().Course?.Code);
            Assert.Single(prevStudent1.ExamResults);
            Assert.Equal("A", prevStudent1.ExamResults.First().Grade);
            Assert.Single(prevStudent1.Certificates);
            Assert.Equal("TC-CERT-2027-00001", prevStudent1.Certificates.First().CertificateNumber);

            // Student 2 (from January intake) payments and balance verification:
            var prevStudent2 = await _db.Students
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.Payments)
                .FirstOrDefaultAsync(s => s.StudentId == "TC-000102");

            Assert.NotNull(prevStudent2);
            var enr2 = prevStudent2.Enrollments.First();
            Assert.Equal(2, enr2.Payments.Count); // Both $5 payments preserved!
            Assert.Equal(10.00m, enr2.Payments.Sum(p => p.Amount));
            Assert.Equal(42.00m, enr2.TotalExpectedAmount - enr2.Payments.Sum(p => p.Amount)); // 52 - 10 = 42 balance intact!

            // Schedules preserved
            var prevSchedules = await _db.ClassSchedules.CountAsync();
            Assert.True(prevSchedules >= 3);
        }
    }
}
