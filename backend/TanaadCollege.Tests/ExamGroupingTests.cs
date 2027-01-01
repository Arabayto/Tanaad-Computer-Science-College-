using System;
using System.Collections.Generic;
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
    // Exams & Grading redesign (2026-12-18/19): no scheduling step,
    // combined Diploma components, absent results, auto titles.
    public class ExamGroupingTests : IDisposable
    {
        private readonly TanaadDbContext _db;
        private readonly string _dbPath;

        public ExamGroupingTests()
        {
            Environment.SetEnvironmentVariable("TANAAD_MANAGER_PASSWORD", "TestManagerPassword123!");
            Environment.SetEnvironmentVariable("TANAAD_CASHIER_PASSWORD", "TestCashierPassword123!");
            _dbPath = Path.Combine(Path.GetTempPath(), "TanaadExams_" + Guid.NewGuid().ToString("N") + ".db");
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

        private async Task<List<CurriculumModule>> DiplomaModulesAsync()
        {
            var diploma = await _db.Courses.FirstAsync(c => c.Code == "DIP-ICT");
            return await _db.CurriculumModules
                .Where(m => m.CourseId == diploma.Id)
                .OrderBy(m => m.SequenceOrder)
                .ToListAsync();
        }

        [Fact]
        public async Task Diploma_Combined_Components_Share_One_Exam()
        {
            var diploma = await _db.Courses.FirstAsync(c => c.Code == "DIP-ICT");
            var intake = await _db.Intakes.OrderBy(i => i.StartDate).FirstAsync();
            var modules = await DiplomaModulesAsync();
            Assert.Equal(8, modules.Count);
            var exams = new ExamGradingService(_db);

            // A+ Month 1 + Month 2 = one "A+" exam, title auto-derived.
            var aplus = modules.Where(m => m.Name.StartsWith("A+ Month")).ToList();
            var aplusExam = await exams.CreateExamAsync(diploma.Id, aplus[0].Id, intake.Id,
                "", DateTime.UtcNow, 100m, 50m, "", aplus.Select(m => m.Id).ToList());
            Assert.Equal("A+", aplusExam.ComponentName);
            Assert.Equal("A+ Exam", aplusExam.Title);
            Assert.Equal(string.Join(",", aplus.Select(m => m.Id)), aplusExam.ComponentModuleIds);

            // Web Design + Web Development = one combined exam.
            var web = modules.Where(m => m.Name == "Web Design" ||
                                         m.Name == "Web Development (JavaScript)").ToList();
            var webExam = await exams.CreateExamAsync(diploma.Id, web[0].Id, intake.Id,
                "", DateTime.UtcNow, 100m, 50m, "", web.Select(m => m.Id).ToList());
            Assert.Equal("Web Design & Web Development", webExam.ComponentName);
            Assert.Equal("Web Design & Web Development Exam", webExam.Title);

            // The other Diploma components are one exam each:
            // Multimedia, Networking, Database, Programming (6 total).
            foreach (var name in new[] { "Multimedia", "Networking", "Database", "Programming (C#)" })
            {
                var module = modules.First(m => m.Name == name);
                var exam = await exams.CreateExamAsync(diploma.Id, module.Id, intake.Id,
                    "", DateTime.UtcNow, 100m, 50m, "", new List<int> { module.Id });
                Assert.Equal(name, exam.ComponentName);
                Assert.Equal(name + " Exam", exam.Title);
            }
        }

        [Fact]
        public async Task Basic_Components_Are_Six_Exam_Components()
        {
            var basic = await _db.Courses.FirstAsync(c => c.Code == "BCA-01");
            var modules = await _db.CurriculumModules
                .Where(m => m.CourseId == basic.Id && m.ExamRequired)
                .OrderBy(m => m.SequenceOrder)
                .Select(m => m.Name)
                .ToListAsync();
            Assert.Equal(new[]
            {
                "Windows 11", "MS Word", "MS Excel", "MS Access & MS PowerPoint",
                "MS Publisher & MS Outlook", "Computer Ethics & Internet Training"
            }, modules);
        }

        [Fact]
        public async Task Absent_Result_Is_Not_A_Pass_Or_A_Grade()
        {
            var basic = await _db.Courses.FirstAsync(c => c.Code == "BCA-01");
            var intake = await _db.Intakes.OrderBy(i => i.StartDate).FirstAsync();
            var student = new Student
            {
                StudentId = "TC-ABS-1", FullName = "Absent Student",
                Gender = "Male", Status = "Active"
            };
            _db.Students.Add(student);
            await _db.SaveChangesAsync();
            var enrollment = new Enrollment
            {
                StudentId = student.Id, CourseId = basic.Id, IntakeId = intake.Id,
                ScheduleType = "Normal", StartDate = DateTime.UtcNow,
                ExpectedEndDate = DateTime.UtcNow.AddMonths(3),
                TuitionFee = 42m, TotalExpectedAmount = 42m, Status = "Active"
            };
            _db.Enrollments.Add(enrollment);
            await _db.SaveChangesAsync();

            var exams = new ExamGradingService(_db);
            var word = await _db.CurriculumModules
                .FirstAsync(m => m.CourseId == basic.Id && m.Name == "MS Word");
            var exam = await exams.CreateExamAsync(basic.Id, word.Id, intake.Id,
                "", DateTime.UtcNow, 100m, 50m, "", new List<int> { word.Id });
            Assert.Equal("MS Word Exam", exam.Title);

            // Absent overrides any marks sent with it.
            var absent = await exams.RecordStudentResultAsync(
                exam.Id, student.Id, enrollment.Id, 80m, "", isAbsent: true);
            Assert.True(absent.IsAbsent);
            Assert.False(absent.IsPass);
            Assert.Equal(0m, absent.MarksObtained);
            Assert.Equal("Absent", absent.Grade);
            Assert.Equal("MS Word", absent.ModuleName);

            // Editing the same row to a real mark clears absent.
            var marked = await exams.RecordBulkResultsAsync(exam.Id, new List<RecordMarksInput>
            {
                new RecordMarksInput
                {
                    StudentId = student.Id, EnrollmentId = enrollment.Id,
                    MarksObtained = 72m, IsAbsent = false
                }
            });
            Assert.Single(marked);
            Assert.False(marked[0].IsAbsent);
            Assert.True(marked[0].IsPass);
            Assert.Equal(1, await _db.ExamResults.CountAsync());
        }

        [Fact]
        public async Task Student_Mark_Find_Or_Creates_Exam_And_Reuses_Existing()
        {
            var diploma = await _db.Courses.FirstAsync(c => c.Code == "DIP-ICT");
            var intake = await _db.Intakes.OrderBy(i => i.StartDate).FirstAsync();
            var modules = await DiplomaModulesAsync();
            var aplus = modules.Where(m => m.Name.StartsWith("A+ Month"))
                .Select(m => m.Id).ToList();
            var multimedia = modules.First(m => m.Name == "Multimedia");
            var student = new Student
            {
                StudentId = "TC-SF-1", FullName = "Student First",
                Gender = "Male", Status = "Active"
            };
            _db.Students.Add(student);
            await _db.SaveChangesAsync();
            var enrollment = new Enrollment
            {
                StudentId = student.Id, CourseId = diploma.Id, IntakeId = intake.Id,
                ScheduleType = "Normal", StartDate = DateTime.UtcNow,
                ExpectedEndDate = DateTime.UtcNow.AddMonths(8),
                TuitionFee = 185m, TotalExpectedAmount = 185m, Status = "Active"
            };
            _db.Enrollments.Add(enrollment);
            await _db.SaveChangesAsync();
            var exams = new ExamGradingService(_db);

            // Existing A+ exam (like live) is reused, not duplicated.
            var existing = await exams.CreateExamAsync(diploma.Id, aplus[0], intake.Id,
                "", DateTime.UtcNow, 100m, 50m, "", aplus);
            var marked = await exams.RecordStudentComponentMarkAsync(
                enrollment.Id, aplus, 85m, false, "");
            Assert.Equal(existing.Id, marked.ExamId);
            Assert.Equal("A+", marked.ModuleName);
            Assert.True(marked.IsPass);
            Assert.Equal(1, await _db.Exams.CountAsync());

            // No Multimedia exam yet: entering a mark creates it (100/50).
            var absent = await exams.RecordStudentComponentMarkAsync(
                enrollment.Id, new List<int> { multimedia.Id }, 0m, true, "");
            Assert.True(absent.IsAbsent);
            Assert.Equal("Multimedia", absent.ModuleName);
            var created = await _db.Exams.FirstAsync(e => e.Id == absent.ExamId);
            Assert.Equal(100m, created.MaxMarks);
            Assert.Equal(50m, created.PassMarks);
            Assert.Equal(2, await _db.Exams.CountAsync());

            // Transcript source: both results come back for the student.
            var all = await exams.GetAllExamResultsAsync();
            Assert.Equal(2, all.Count(r => r.EnrollmentId == enrollment.Id));

            // Cross-course component is rejected.
            var basic = await _db.Courses.FirstAsync(c => c.Code == "BCA-01");
            var basicModule = await _db.CurriculumModules.FirstAsync(m => m.CourseId == basic.Id);
            await Assert.ThrowsAsync<InvalidOperationException>(() =>
                exams.RecordStudentComponentMarkAsync(enrollment.Id,
                    new List<int> { basicModule.Id }, 50m, false, ""));
        }

        [Fact]
        public async Task Combined_Exam_Rejects_Other_Course_Components()
        {
            var diploma = await _db.Courses.FirstAsync(c => c.Code == "DIP-ICT");
            var basic = await _db.Courses.FirstAsync(c => c.Code == "BCA-01");
            var intake = await _db.Intakes.OrderBy(i => i.StartDate).FirstAsync();
            var basicModule = await _db.CurriculumModules
                .FirstAsync(m => m.CourseId == basic.Id);
            var exams = new ExamGradingService(_db);
            await Assert.ThrowsAsync<InvalidOperationException>(() =>
                exams.CreateExamAsync(diploma.Id, basicModule.Id, intake.Id,
                    "", DateTime.UtcNow, 100m, 50m, "",
                    new List<int> { basicModule.Id }));
        }
    }
}
