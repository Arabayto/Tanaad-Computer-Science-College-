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
        public DateTime ExamDate { get; set; }
        public string CourseName { get; set; } = string.Empty;
        public string ModuleName { get; set; } = string.Empty;
        public string IntakeName { get; set; } = string.Empty;
        public int StudentId { get; set; }
        public string StudentCode { get; set; } = string.Empty;
        public string StudentName { get; set; } = string.Empty;
        public int EnrollmentId { get; set; }
        public decimal MarksObtained { get; set; }
        public decimal MaxMarks { get; set; }
        public decimal Percentage { get; set; }
        public string Grade { get; set; } = string.Empty;
        public decimal GradePoint { get; set; }
        public bool IsPass { get; set; }
        public string Remarks { get; set; } = string.Empty;
        public DateTime GradedAt { get; set; }
    }

    public class RecordMarksInput
    {
        public int StudentId { get; set; }
        public int EnrollmentId { get; set; }
        public decimal MarksObtained { get; set; }
        public string Remarks { get; set; } = string.Empty;
    }

    public interface IExamGradingService
    {
        Task<Exam> CreateExamAsync(int courseId, int? moduleId, int intakeId, string title, DateTime examDate, decimal maxMarks, decimal passMarks, string remarks);
        Task<Exam> UpdateExamAsync(int examId, int courseId, int? moduleId, int intakeId, string title, DateTime examDate, decimal maxMarks, decimal passMarks, string remarks);
        Task DeleteExamAsync(int examId);
        Task<ExamResultDto> RecordStudentResultAsync(int examId, int studentId, int enrollmentId, decimal marksObtained, string remarks);
        Task<List<ExamResultDto>> RecordBulkResultsAsync(int examId, List<RecordMarksInput> inputs);
        Task DeleteResultAsync(int examId, int resultId);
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
            var (course, module, intake) = await ValidateExamInputsAsync(
                courseId, moduleId, intakeId, title, maxMarks, passMarks,
                grandfatherCourseId: null, grandfatherModuleId: null);

            var exam = new Exam
            {
                CourseId = course.Id,
                Course = course,
                ModuleId = module?.Id,
                Module = module,
                IntakeId = intake.Id,
                Intake = intake,
                Title = title.Trim(),
                ExamDate = examDate == default ? DateTime.UtcNow : examDate,
                MaxMarks = maxMarks,
                PassMarks = passMarks,
                Remarks = remarks ?? string.Empty,
                CreatedAt = DateTime.UtcNow
            };

            _db.Exams.Add(exam);
            await _db.SaveChangesAsync();
            return exam;
        }

        public async Task<Exam> UpdateExamAsync(
            int examId,
            int courseId,
            int? moduleId,
            int intakeId,
            string title,
            DateTime examDate,
            decimal maxMarks,
            decimal passMarks,
            string remarks)
        {
            var exam = await _db.Exams
                .Include(e => e.Results)
                .FirstOrDefaultAsync(e => e.Id == examId);
            if (exam == null)
                throw new KeyNotFoundException($"Exam #{examId} not found.");

            var (course, module, intake) = await ValidateExamInputsAsync(
                courseId, moduleId, intakeId, title, maxMarks, passMarks,
                grandfatherCourseId: exam.CourseId, grandfatherModuleId: exam.ModuleId);

            if (exam.Results.Any())
            {
                decimal highest = exam.Results.Max(r => r.MarksObtained);
                if (maxMarks < highest)
                    throw new InvalidOperationException(
                        $"Max marks cannot be reduced to {maxMarks} because a recorded result already has {highest} marks. " +
                        "Delete or correct that result first.");
            }

            bool gradingChanged = exam.MaxMarks != maxMarks || exam.PassMarks != passMarks;

            exam.CourseId = course.Id;
            exam.Course = course;
            exam.ModuleId = module?.Id;
            exam.Module = module;
            exam.IntakeId = intake.Id;
            exam.Intake = intake;
            exam.Title = title.Trim();
            if (examDate != default) exam.ExamDate = examDate;
            exam.MaxMarks = maxMarks;
            exam.PassMarks = passMarks;
            exam.Remarks = remarks ?? string.Empty;

            if (gradingChanged && exam.Results.Any())
            {
                var scales = await LoadGradeScalesAsync();
                foreach (var result in exam.Results)
                {
                    result.MaxMarks = maxMarks;
                    result.Percentage = PercentageOf(result.MarksObtained, maxMarks);
                    result.Grade = ResolveGrade(result.Percentage, scales).Grade;
                    result.IsPass = result.MarksObtained >= passMarks;
                    result.GradedAt = DateTime.UtcNow;
                }
            }

            await _db.SaveChangesAsync();
            return exam;
        }

        public async Task DeleteExamAsync(int examId)
        {
            var exam = await _db.Exams
                .Include(e => e.Results)
                .FirstOrDefaultAsync(e => e.Id == examId);
            if (exam == null)
                throw new KeyNotFoundException($"Exam #{examId} not found.");
            if (exam.Results.Any())
                throw new InvalidOperationException(
                    $"Cannot delete this exam because {exam.Results.Count} result(s) have already been recorded for it. " +
                    "Delete the results first if the exam was created in error.");

            _db.Exams.Remove(exam);
            await _db.SaveChangesAsync();
        }

        public async Task<ExamResultDto> RecordStudentResultAsync(
            int examId, int studentId, int enrollmentId, decimal marksObtained, string remarks)
        {
            var exam = await LoadExamAsync(examId);
            var scales = await LoadGradeScalesAsync();
            var (dto, result) = await RecordResultCoreAsync(exam, scales, studentId, enrollmentId, marksObtained, remarks);
            await _db.SaveChangesAsync();
            dto.ResultId = result.Id; // id is only assigned once the row is saved
            return dto;
        }

        public async Task<List<ExamResultDto>> RecordBulkResultsAsync(int examId, List<RecordMarksInput> inputs)
        {
            if (inputs == null || inputs.Count == 0)
                throw new InvalidOperationException("No results were supplied to record.");

            var duplicates = inputs
                .GroupBy(i => new { i.StudentId, i.EnrollmentId })
                .Where(g => g.Count() > 1)
                .Select(g => g.Key.EnrollmentId)
                .ToList();
            if (duplicates.Any())
                throw new InvalidOperationException(
                    $"Duplicate entries in the submitted marks for enrollment(s): {string.Join(", ", duplicates)}. " +
                    "Each student may appear only once.");

            var exam = await LoadExamAsync(examId);
            var scales = await LoadGradeScalesAsync();

            // All-or-nothing: any invalid row rolls the whole sheet back.
            using var transaction = _db.Database.IsRelational()
                ? await _db.Database.BeginTransactionAsync()
                : null;
            try
            {
                var recorded = new List<(ExamResultDto Dto, ExamResult Result)>();
                foreach (var input in inputs)
                {
                    recorded.Add(await RecordResultCoreAsync(
                        exam, scales, input.StudentId, input.EnrollmentId,
                        input.MarksObtained, input.Remarks));
                }
                await _db.SaveChangesAsync();
                foreach (var (dto, result) in recorded) dto.ResultId = result.Id;
                var results = recorded.Select(r => r.Dto).ToList();
                if (transaction != null) await transaction.CommitAsync();
                return results;
            }
            catch
            {
                if (transaction != null) await transaction.RollbackAsync();
                _db.ChangeTracker.Clear();
                throw;
            }
        }

        public async Task DeleteResultAsync(int examId, int resultId)
        {
            var result = await _db.ExamResults
                .FirstOrDefaultAsync(r => r.Id == resultId && r.ExamId == examId);
            if (result == null)
                throw new KeyNotFoundException($"Result #{resultId} not found for exam #{examId}.");

            _db.ExamResults.Remove(result);
            await _db.SaveChangesAsync();
        }

        public async Task<List<ExamResultDto>> GetExamResultsSheetAsync(int examId)
        {
            var exam = await LoadExamAsync(examId);
            var scales = await LoadGradeScalesAsync();

            var results = await _db.ExamResults
                .Include(r => r.Student)
                .Where(r => r.ExamId == examId)
                .ToListAsync();

            return results
                .OrderBy(r => r.Student?.FullName ?? string.Empty, StringComparer.OrdinalIgnoreCase)
                .ThenBy(r => r.Student?.StudentId ?? string.Empty)
                .Select(r => ToDto(r, exam, r.Student, scales))
                .ToList();
        }

        public async Task<List<ExamResultDto>> GetStudentExamHistoryAsync(int studentId)
        {
            var student = await _db.Students.FindAsync(studentId);
            if (student == null)
                throw new KeyNotFoundException($"Student #{studentId} not found.");

            var scales = await LoadGradeScalesAsync();
            var results = await _db.ExamResults
                .Include(r => r.Exam)
                    .ThenInclude(e => e!.Course)
                .Include(r => r.Exam)
                    .ThenInclude(e => e!.Module)
                .Include(r => r.Exam)
                    .ThenInclude(e => e!.Intake)
                .Where(r => r.StudentId == studentId)
                .OrderByDescending(r => r.Exam!.ExamDate)
                .ThenByDescending(r => r.GradedAt)
                .ToListAsync();

            return results.Select(r => ToDto(r, r.Exam, student, scales)).ToList();
        }

        // ------------------------------------------------------------------
        // Internals
        // ------------------------------------------------------------------

        private async Task<Exam> LoadExamAsync(int examId)
        {
            var exam = await _db.Exams
                .Include(e => e.Course)
                .Include(e => e.Module)
                .Include(e => e.Intake)
                .FirstOrDefaultAsync(e => e.Id == examId);
            if (exam == null)
                throw new KeyNotFoundException($"Exam #{examId} not found.");
            return exam;
        }

        private async Task<(Course Course, CurriculumModule? Module, Intake Intake)> ValidateExamInputsAsync(
            int courseId, int? moduleId, int intakeId, string title,
            decimal maxMarks, decimal passMarks,
            int? grandfatherCourseId, int? grandfatherModuleId)
        {
            if (string.IsNullOrWhiteSpace(title))
                throw new InvalidOperationException("Exam title is required.");
            if (maxMarks <= 0)
                throw new InvalidOperationException("Max marks must be greater than zero.");
            if (passMarks < 0 || passMarks > maxMarks)
                throw new InvalidOperationException(
                    $"Pass marks ({passMarks}) must be between 0 and the max marks ({maxMarks}).");

            var course = await _db.Courses
                .Include(c => c.Category)
                .FirstOrDefaultAsync(c => c.Id == courseId);
            if (course == null)
                throw new KeyNotFoundException($"Course #{courseId} not found.");

            bool sameCourse = grandfatherCourseId.HasValue && grandfatherCourseId.Value == course.Id;
            if (!course.IsActive && !sameCourse)
                throw new InvalidOperationException($"Course '{course.Name}' is inactive; exams cannot be created for it.");

            // Flag-driven rule (not name-based): both the category and the
            // course itself must allow exams. Advanced courses have
            // HasExams = false on both.
            bool categoryAllowsExams = course.Category == null || course.Category.HasExams;
            if ((!course.HasExams || !categoryAllowsExams) && !sameCourse)
                throw new InvalidOperationException(
                    $"Cannot create an exam for '{course.Name}'. This course does not have exams.");

            var intake = await _db.Intakes.FindAsync(intakeId);
            if (intake == null)
                throw new KeyNotFoundException($"Intake #{intakeId} not found.");

            CurriculumModule? module = null;
            if (moduleId.HasValue)
            {
                module = await _db.CurriculumModules.FindAsync(moduleId.Value);
                if (module == null)
                    throw new KeyNotFoundException($"Module #{moduleId.Value} not found.");
                if (module.CourseId != course.Id)
                    throw new InvalidOperationException(
                        $"Module '{module.Name}' does not belong to course '{course.Name}'.");
                bool sameModule = grandfatherModuleId.HasValue && grandfatherModuleId.Value == module.Id;
                if (!module.ExamRequired && !sameModule)
                    throw new InvalidOperationException(
                        $"Module '{module.Name}' does not require an exam, so an exam cannot be created for it.");
            }

            return (course, module, intake);
        }

        private async Task<(ExamResultDto Dto, ExamResult Result)> RecordResultCoreAsync(
            Exam exam, List<GradeScale> scales,
            int studentId, int enrollmentId, decimal marksObtained, string remarks)
        {
            var student = await _db.Students.FindAsync(studentId);
            if (student == null)
                throw new KeyNotFoundException($"Student #{studentId} not found.");

            var enrollment = await _db.Enrollments.FindAsync(enrollmentId);
            if (enrollment == null)
                throw new KeyNotFoundException($"Enrollment #{enrollmentId} not found.");
            if (enrollment.StudentId != studentId)
                throw new InvalidOperationException(
                    $"Enrollment #{enrollmentId} does not belong to student '{student.FullName}'.");
            if (enrollment.CourseId != exam.CourseId)
                throw new InvalidOperationException(
                    $"Student '{student.FullName}' is not enrolled in this exam's course " +
                    $"('{exam.Course?.Name ?? "course"}') under enrollment #{enrollmentId}.");
            if (enrollment.IntakeId != exam.IntakeId)
                throw new InvalidOperationException(
                    $"Student '{student.FullName}' belongs to a different intake than this exam " +
                    $"('{exam.Intake?.Name ?? "intake"}'), so marks cannot be recorded here.");

            string status = (enrollment.Status ?? string.Empty).Trim();
            if (!status.Equals("Active", StringComparison.OrdinalIgnoreCase) &&
                !status.Equals("Completed", StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException(
                    $"Cannot record marks for '{student.FullName}': enrollment status is '{enrollment.Status}'. " +
                    "Only Active or Completed enrollments can be graded.");
            }

            if (marksObtained < 0 || marksObtained > exam.MaxMarks)
                throw new InvalidOperationException(
                    $"Marks obtained ({marksObtained}) for '{student.FullName}' must be between 0 and {exam.MaxMarks}.");

            decimal percentage = PercentageOf(marksObtained, exam.MaxMarks);
            var (grade, gradePoint) = ResolveGrade(percentage, scales);
            bool isPass = marksObtained >= exam.PassMarks;

            var result = await _db.ExamResults
                .FirstOrDefaultAsync(r => r.ExamId == exam.Id
                                          && r.StudentId == studentId
                                          && r.EnrollmentId == enrollmentId);
            if (result == null)
            {
                result = new ExamResult
                {
                    ExamId = exam.Id,
                    StudentId = studentId,
                    EnrollmentId = enrollmentId
                };
                _db.ExamResults.Add(result);
            }

            result.MarksObtained = marksObtained;
            result.MaxMarks = exam.MaxMarks;
            result.Percentage = percentage;
            result.Grade = grade;
            result.IsPass = isPass;
            result.Remarks = remarks ?? string.Empty;
            result.GradedAt = DateTime.UtcNow;

            var dto = ToDto(result, exam, student, scales);
            dto.GradePoint = gradePoint;
            return (dto, result);
        }

        private async Task<List<GradeScale>> LoadGradeScalesAsync()
            => await _db.GradeScales.OrderByDescending(g => g.MinPercentage).ToListAsync();

        private static decimal PercentageOf(decimal marks, decimal maxMarks)
            => maxMarks <= 0 ? 0m
               : Math.Round((marks / maxMarks) * 100m, 2, MidpointRounding.AwayFromZero);

        private static (string Grade, decimal GradePoint) ResolveGrade(decimal percentage, List<GradeScale> scales)
        {
            if (scales.Count == 0)
            {
                // Built-in fallback when no grade scales are configured.
                if (percentage >= 90m) return ("A+", 4.00m);
                if (percentage >= 80m) return ("A", 3.75m);
                if (percentage >= 70m) return ("B", 3.00m);
                if (percentage >= 60m) return ("C", 2.00m);
                if (percentage >= 50m) return ("D", 1.00m);
                return ("F", 0.00m);
            }

            var match = scales
                .Where(g => percentage >= g.MinPercentage && percentage <= g.MaxPercentage)
                .OrderByDescending(g => g.MinPercentage)
                .FirstOrDefault();
            if (match == null)
                throw new InvalidOperationException(
                    $"No grade scale covers {percentage}%. Fix the grade scales in Settings so every percentage from 0 to 100 has a grade.");
            return (match.Grade, match.GradePoint);
        }

        private static decimal GradePointFor(decimal percentage, string grade, List<GradeScale> scales)
        {
            var match = scales
                .Where(g => percentage >= g.MinPercentage && percentage <= g.MaxPercentage)
                .OrderByDescending(g => g.MinPercentage)
                .FirstOrDefault();
            if (match != null) return match.GradePoint;

            var byGrade = scales.FirstOrDefault(
                g => g.Grade.Equals(grade, StringComparison.OrdinalIgnoreCase));
            if (byGrade != null) return byGrade.GradePoint;

            return grade switch
            {
                "A+" => 4.00m,
                "A" => 3.75m,
                "B" => 3.00m,
                "C" => 2.00m,
                "D" => 1.00m,
                _ => 0.00m
            };
        }

        private static ExamResultDto ToDto(ExamResult result, Exam? exam, Student? student, List<GradeScale> scales)
        {
            return new ExamResultDto
            {
                ResultId = result.Id,
                ExamId = result.ExamId,
                ExamTitle = exam?.Title ?? string.Empty,
                ExamDate = exam?.ExamDate ?? default,
                CourseName = exam?.Course?.Name ?? string.Empty,
                ModuleName = exam?.Module?.Name ?? string.Empty,
                IntakeName = exam?.Intake?.Name ?? string.Empty,
                StudentId = result.StudentId,
                StudentCode = student?.StudentId ?? string.Empty,
                StudentName = student?.FullName ?? string.Empty,
                EnrollmentId = result.EnrollmentId,
                MarksObtained = result.MarksObtained,
                MaxMarks = result.MaxMarks,
                Percentage = result.Percentage,
                Grade = result.Grade,
                GradePoint = GradePointFor(result.Percentage, result.Grade, scales),
                IsPass = result.IsPass,
                Remarks = result.Remarks,
                GradedAt = result.GradedAt
            };
        }
    }
}
