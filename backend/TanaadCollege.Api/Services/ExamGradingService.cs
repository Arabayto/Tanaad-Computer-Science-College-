using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using TanaadCollege.Api.Data;
using TanaadCollege.Api.Models;

namespace TanaadCollege.Api.Services
{
    public class ExamResultDto
    {
        public int ResultId { get; set; }
        public int ExamId { get; set; }
        public string ExamTitle { get; set; } = string.Empty;
        public string CourseName { get; set; } = string.Empty;
        public string ModuleName { get; set; } = string.Empty;
        public int StudentId { get; set; }
        public string StudentCode { get; set; } = string.Empty;
        public string StudentName { get; set; } = string.Empty;
        public decimal MarksObtained { get; set; }
        public decimal MaxMarks { get; set; }
        public decimal Percentage { get; set; }
        public string Grade { get; set; } = string.Empty;
        public bool IsPass { get; set; }
        public string Remarks { get; set; } = string.Empty;
    }

    public interface IExamGradingService
    {
        Task<Exam> CreateExamAsync(int courseId, int? moduleId, int intakeId, string title, DateTime examDate, decimal maxMarks, decimal passMarks, string remarks);
        Task<ExamResultDto> RecordStudentResultAsync(int examId, int studentId, int enrollmentId, decimal marksObtained, string remarks);
        Task<List<ExamResultDto>> GetExamResultsSheetAsync(int examId);
        Task<List<ExamResultDto>> GetStudentExamHistoryAsync(int studentId);
    }

    public class ExamGradingService : IExamGradingService
    {
        private readonly TanaadDbContext _db;

        public ExamGradingService(TanaadDbContext db)
        {
            _db = db;
        }

        public async Task<Exam> CreateExamAsync(
            int courseId, 
            int? moduleId, 
            int intakeId, 
            string title, 
            DateTime examDate, 
            decimal maxMarks, 
            decimal passMarks, 
            string remarks)
        {
            var course = await _db.Courses
                .Include(c => c.Category)
                .FirstOrDefaultAsync(c => c.Id == courseId);

            if (course == null) throw new InvalidOperationException($"Course #{courseId} not found.");

            // Strict Business Rule: Advanced Courses do NOT have exams!
            if (!course.HasExams || (course.Category != null && course.Category.Name.Equals("Advanced Courses", StringComparison.OrdinalIgnoreCase)))
            {
                throw new InvalidOperationException($"Cannot create exam for '{course.Name}'. Advanced courses do not have exams.");
            }

            var exam = new Exam
            {
                CourseId = courseId,
                ModuleId = moduleId,
                IntakeId = intakeId,
                Title = title,
                ExamDate = examDate,
                MaxMarks = maxMarks <= 0 ? 100 : maxMarks,
                PassMarks = passMarks <= 0 ? 50 : passMarks,
                Remarks = remarks ?? string.Empty,
                CreatedAt = DateTime.UtcNow
            };

            _db.Exams.Add(exam);
            await _db.SaveChangesAsync();
            return exam;
        }

        public async Task<ExamResultDto> RecordStudentResultAsync(int examId, int studentId, int enrollmentId, decimal marksObtained, string remarks)
        {
            var exam = await _db.Exams
                .Include(e => e.Course)
                .Include(e => e.Module)
                .FirstOrDefaultAsync(e => e.Id == examId);

            if (exam == null) throw new InvalidOperationException($"Exam #{examId} not found.");

            var student = await _db.Students.FindAsync(studentId);
            if (student == null) throw new InvalidOperationException($"Student #{studentId} not found.");

            var enrollment = await _db.Enrollments.FindAsync(enrollmentId);
            if (enrollment == null) throw new InvalidOperationException($"Enrollment #{enrollmentId} not found.");
            if (enrollment.StudentId != studentId) throw new InvalidOperationException("Enrollment student mismatch.");

            if (marksObtained < 0 || marksObtained > exam.MaxMarks)
            {
                throw new ArgumentException($"Marks obtained ({marksObtained}) must be between 0 and {exam.MaxMarks}.");
            }

            decimal percentage = Math.Round((marksObtained / exam.MaxMarks) * 100m, 2);

            // Determine Grade from GradeScales
            var gradeScales = await _db.GradeScales.OrderByDescending(g => g.MinPercentage).ToListAsync();
            string letterGrade = "F";
            foreach (var scale in gradeScales)
            {
                if (percentage >= scale.MinPercentage && percentage <= scale.MaxPercentage)
                {
                    letterGrade = scale.Grade;
                    break;
                }
            }

            bool isPass = marksObtained >= exam.PassMarks;

            // Check if result already exists (update or insert)
            var existingResult = await _db.ExamResults
                .FirstOrDefaultAsync(r => r.ExamId == examId && r.StudentId == studentId && r.EnrollmentId == enrollmentId);

            if (existingResult != null)
            {
                existingResult.MarksObtained = marksObtained;
                existingResult.MaxMarks = exam.MaxMarks;
                existingResult.Percentage = percentage;
                existingResult.Grade = letterGrade;
                existingResult.IsPass = isPass;
                existingResult.Remarks = remarks ?? existingResult.Remarks;
                existingResult.GradedAt = DateTime.UtcNow;
            }
            else
            {
                existingResult = new ExamResult
                {
                    ExamId = examId,
                    StudentId = studentId,
                    EnrollmentId = enrollmentId,
                    MarksObtained = marksObtained,
                    MaxMarks = exam.MaxMarks,
                    Percentage = percentage,
                    Grade = letterGrade,
                    IsPass = isPass,
                    Remarks = remarks ?? string.Empty,
                    GradedAt = DateTime.UtcNow
                };
                _db.ExamResults.Add(existingResult);
            }

            await _db.SaveChangesAsync();

            return new ExamResultDto
            {
                ResultId = existingResult.Id,
                ExamId = exam.Id,
                ExamTitle = exam.Title,
                CourseName = exam.Course?.Name ?? "",
                ModuleName = exam.Module?.Name ?? "",
                StudentId = student.Id,
                StudentCode = student.StudentId,
                StudentName = student.FullName,
                MarksObtained = marksObtained,
                MaxMarks = exam.MaxMarks,
                Percentage = percentage,
                Grade = letterGrade,
                IsPass = isPass,
                Remarks = existingResult.Remarks
            };
        }

        public async Task<List<ExamResultDto>> GetExamResultsSheetAsync(int examId)
        {
            var exam = await _db.Exams
                .Include(e => e.Course)
                .Include(e => e.Module)
                .FirstOrDefaultAsync(e => e.Id == examId);

            if (exam == null) throw new InvalidOperationException($"Exam #{examId} not found.");

            var results = await _db.ExamResults
                .Include(r => r.Student)
                .Where(r => r.ExamId == examId)
                .ToListAsync();

            return results.Select(r => new ExamResultDto
            {
                ResultId = r.Id,
                ExamId = exam.Id,
                ExamTitle = exam.Title,
                CourseName = exam.Course?.Name ?? "",
                ModuleName = exam.Module?.Name ?? "",
                StudentId = r.StudentId,
                StudentCode = r.Student?.StudentId ?? "",
                StudentName = r.Student?.FullName ?? "",
                MarksObtained = r.MarksObtained,
                MaxMarks = r.MaxMarks,
                Percentage = r.Percentage,
                Grade = r.Grade,
                IsPass = r.IsPass,
                Remarks = r.Remarks
            }).ToList();
        }

        public async Task<List<ExamResultDto>> GetStudentExamHistoryAsync(int studentId)
        {
            var results = await _db.ExamResults
                .Include(r => r.Student)
                .Include(r => r.Exam)
                    .ThenInclude(e => e!.Course)
                .Include(r => r.Exam)
                    .ThenInclude(e => e!.Module)
                .Where(r => r.StudentId == studentId)
                .OrderByDescending(r => r.GradedAt)
                .ToListAsync();

            return results.Select(r => new ExamResultDto
            {
                ResultId = r.Id,
                ExamId = r.ExamId,
                ExamTitle = r.Exam?.Title ?? "",
                CourseName = r.Exam?.Course?.Name ?? "",
                ModuleName = r.Exam?.Module?.Name ?? "",
                StudentId = r.StudentId,
                StudentCode = r.Student?.StudentId ?? "",
                StudentName = r.Student?.FullName ?? "",
                MarksObtained = r.MarksObtained,
                MaxMarks = r.MaxMarks,
                Percentage = r.Percentage,
                Grade = r.Grade,
                IsPass = r.IsPass,
                Remarks = r.Remarks
            }).ToList();
        }
    }
}
