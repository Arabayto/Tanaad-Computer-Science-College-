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
        public bool IsAbsent { get; set; }
        public string Remarks { get; set; } = string.Empty;
        public DateTime GradedAt { get; set; }
    }

    public class RecordMarksInput
    {
        public int StudentId { get; set; }
        public int EnrollmentId { get; set; }
        public decimal MarksObtained { get; set; }
        public bool IsAbsent { get; set; }
        public string Remarks { get; set; } = string.Empty;
    }

    public interface IExamGradingService
    {
        Task<Exam> CreateExamAsync(int courseId, int? moduleId, int intakeId, string title, DateTime examDate, decimal maxMarks, decimal passMarks, string remarks, IReadOnlyList<int>? componentModuleIds = null);
        Task<Exam> UpdateExamAsync(int examId, int courseId, int? moduleId, int intakeId, string title, DateTime examDate, decimal maxMarks, decimal passMarks, string remarks, IReadOnlyList<int>? componentModuleIds = null);
        Task DeleteExamAsync(int examId);
        Task<ExamResultDto> RecordStudentResultAsync(int examId, int studentId, int enrollmentId, decimal marksObtained, string remarks, bool isAbsent = false);
        Task<List<ExamResultDto>> RecordBulkResultsAsync(int examId, List<RecordMarksInput> inputs);
        Task DeleteResultAsync(int examId, int resultId);
        Task<List<ExamResultDto>> GetExamResultsSheetAsync(int examId);
        Task<List<ExamResultDto>> GetStudentExamHistoryAsync(int studentId);
        Task<List<ExamResultDto>> GetAllExamResultsAsync();
        Task<ExamResultDto> RecordStudentComponentMarkAsync(int enrollmentId,
            IReadOnlyList<int> componentModuleIds, decimal marksObtained, bool isAbsent, string remarks);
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
            string remarks,
            IReadOnlyList<int>? componentModuleIds = null)
        {
            var (course, module, intake) = await ValidateExamInputsAsync(
                courseId, moduleId, intakeId, title, maxMarks, passMarks,
                grandfatherCourseId: null, grandfatherModuleId: null);
            var components = await ResolveComponentsAsync(course, module, componentModuleIds);

            var exam = new Exam
            {
                CourseId = course.Id,
                Course = course,
                ModuleId = components.FirstOrDefault()?.Id ?? module?.Id,
                Module = components.FirstOrDefault() ?? module,
                ComponentName = ComponentLabel(components),
                ComponentModuleIds = string.Join(",", components.Select(m => m.Id)),
                IntakeId = intake.Id,
                Intake = intake,
                Title = ResolveTitle(title, course, components.FirstOrDefault() ?? module, ComponentLabel(components)),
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
            string remarks,
            IReadOnlyList<int>? componentModuleIds = null)
        {
            var exam = await _db.Exams
                .Include(e => e.Results)
                .FirstOrDefaultAsync(e => e.Id == examId);
            if (exam == null)
                throw new KeyNotFoundException($"Exam #{examId} not found.");

            var (course, module, intake) = await ValidateExamInputsAsync(
                courseId, moduleId, intakeId, title, maxMarks, passMarks,
                grandfatherCourseId: exam.CourseId, grandfatherModuleId: exam.ModuleId);
            var components = await ResolveComponentsAsync(course, module, componentModuleIds);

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
            exam.ModuleId = components.FirstOrDefault()?.Id ?? module?.Id;
            exam.Module = components.FirstOrDefault() ?? module;
            exam.ComponentName = ComponentLabel(components);
            exam.ComponentModuleIds = string.Join(",", components.Select(m => m.Id));
            exam.IntakeId = intake.Id;
            exam.Intake = intake;
            exam.Title = ResolveTitle(title, course, components.FirstOrDefault() ?? module, ComponentLabel(components));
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
                    if (result.IsAbsent)
                    {
                        result.MarksObtained = 0m;
                        result.Percentage = 0m;
                        result.Grade = "Absent";
                        result.IsPass = false;
                    }
                    else
                    {
                        result.Percentage = PercentageOf(result.MarksObtained, maxMarks);
                        result.Grade = ResolveGrade(result.Percentage, scales).Grade;
                        result.IsPass = result.MarksObtained >= passMarks;
                    }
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
            int examId, int studentId, int enrollmentId, decimal marksObtained, string remarks, bool isAbsent = false)
        {
            var exam = await LoadExamAsync(examId);
            var scales = await LoadGradeScalesAsync();
            var (dto, result) = await RecordResultCoreAsync(exam, scales, studentId, enrollmentId, marksObtained, remarks, isAbsent);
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
                        input.MarksObtained, input.Remarks, input.IsAbsent));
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

        public async Task<List<ExamResultDto>> GetAllExamResultsAsync()
        {
            var scales = await LoadGradeScalesAsync();
            var results = await _db.ExamResults
                .Include(r => r.Student)
                .Include(r => r.Exam).ThenInclude(e => e!.Course)
                .Include(r => r.Exam).ThenInclude(e => e!.Module)
                .Include(r => r.Exam).ThenInclude(e => e!.Intake)
                .OrderByDescending(r => r.GradedAt)
                .ToListAsync();
            return results.Select(r => ToDto(r, r.Exam, r.Student, scales)).ToList();
        }

        // Student-first mark entry: no "create exam" step for the user.
        // Finds the exam for this enrollment's course + batch + component
        // group (existing exams/results keep showing), or creates it with
        // today / max 100 / pass 50, then upserts the student's result.
        public async Task<ExamResultDto> RecordStudentComponentMarkAsync(
            int enrollmentId, IReadOnlyList<int> componentModuleIds,
            decimal marksObtained, bool isAbsent, string remarks)
        {
            var enrollment = await _db.Enrollments
                .Include(e => e.Course)
                .FirstOrDefaultAsync(e => e.Id == enrollmentId);
            if (enrollment == null)
                throw new KeyNotFoundException($"Enrollment #{enrollmentId} not found.");
            if (enrollment.Course == null)
                throw new InvalidOperationException("This enrollment has no course.");

            var components = await ResolveComponentsAsync(
                enrollment.Course, null, componentModuleIds);
            if (components.Count == 0)
                throw new InvalidOperationException("Choose which component exam this mark is for.");
            var wanted = new HashSet<int>(components.Select(m => m.Id));
            string label = ComponentLabel(components);

            var candidates = await _db.Exams
                .Include(e => e.Course).Include(e => e.Module).Include(e => e.Intake)
                .Include(e => e.Results)
                .Where(e => e.CourseId == enrollment.CourseId && e.IntakeId == enrollment.IntakeId)
                .ToListAsync();
            var exam = candidates
                .Where(e => ExamMatchesGroup(e, wanted, label))
                .OrderByDescending(e => e.Results.Any(r => r.EnrollmentId == enrollmentId))
                .ThenBy(e => e.Id)
                .FirstOrDefault();

            exam ??= await CreateExamAsync(enrollment.CourseId, null, enrollment.IntakeId,
                string.Empty, DateTime.UtcNow, 100m, 50m, string.Empty,
                components.Select(m => m.Id).ToList());

            var scales = await LoadGradeScalesAsync();
            var (dto, result) = await RecordResultCoreAsync(exam, scales,
                enrollment.StudentId, enrollmentId, marksObtained, remarks, isAbsent);
            await _db.SaveChangesAsync();
            dto.ResultId = result.Id;
            return dto;
        }

        private static bool ExamMatchesGroup(Exam exam, HashSet<int> wanted, string label)
        {
            var ids = (exam.ComponentModuleIds ?? string.Empty)
                .Split(',', StringSplitOptions.RemoveEmptyEntries)
                .Select(v => int.TryParse(v, out var n) ? n : 0)
                .Where(n => n > 0).ToHashSet();
            if (ids.Count == 0 && exam.ModuleId.HasValue) ids.Add(exam.ModuleId.Value);
            if (ids.SetEquals(wanted)) return true;
            // Legacy single-module exam inside a combined group (e.g. an
            // old A+ Month 1 exam) still belongs to that group's transcript.
            if (ids.Count > 0 && ids.IsSubsetOf(wanted)) return true;
            return !string.IsNullOrWhiteSpace(label) &&
                   string.Equals(exam.ComponentName?.Trim(), label,
                       StringComparison.OrdinalIgnoreCase);
        }

        // ------------------------------------------------------------------
        // Internals
        // ------------------------------------------------------------------

        private static string ResolveTitle(string? title, Course course, CurriculumModule? module,
            string componentName = "")
        {
            string trimmed = (title ?? string.Empty).Trim();
            if (trimmed.Length > 0) return trimmed;
            string basis = !string.IsNullOrWhiteSpace(componentName)
                ? componentName
                : module?.Name ?? course.Name;
            return basis.EndsWith("Exam", StringComparison.OrdinalIgnoreCase)
                ? basis
                : basis + " Exam";
        }

        // Diploma ICT exam groupings (Mubarik 2026-12-19): A+ Month 1 +
        // A+ Month 2 are ONE exam, Web Design + Web Development are ONE
        // exam; Multimedia, Networking, Database and Programming are one
        // exam each (6 Diploma exams). Basic pairings are already single
        // merged modules. The label is derived server-side from the
        // module set so clients cannot invent component names.
        private async Task<List<CurriculumModule>> ResolveComponentsAsync(
            Course course, CurriculumModule? module, IReadOnlyList<int>? componentModuleIds)
        {
            var ids = (componentModuleIds ?? Array.Empty<int>())
                .Where(id => id > 0).Distinct().ToList();
            if (ids.Count == 0)
                return module == null ? new List<CurriculumModule>() : new List<CurriculumModule> { module };
            var modules = await _db.CurriculumModules
                .Where(m => ids.Contains(m.Id))
                .ToListAsync();
            if (modules.Count != ids.Count)
                throw new KeyNotFoundException("One or more exam components were not found.");
            foreach (var m in modules)
            {
                if (m.CourseId != course.Id)
                    throw new InvalidOperationException(
                        $"Component '{m.Name}' does not belong to course '{course.Name}'.");
                if (!m.ExamRequired)
                    throw new InvalidOperationException(
                        $"Component '{m.Name}' does not require an exam, so an exam cannot be created for it.");
            }
            return ids.Select(id => modules.First(m => m.Id == id))
                .OrderBy(m => m.SequenceOrder).ThenBy(m => m.Id).ToList();
        }

        public static string ComponentLabel(IReadOnlyList<CurriculumModule> components)
        {
            if (components.Count == 0) return string.Empty;
            var names = components.Select(m => m.Name.Trim()).ToList();
            var set = new HashSet<string>(names, StringComparer.OrdinalIgnoreCase);
            if (set.SetEquals(new[] { "A+ Month 1", "A+ Month 2" })) return "A+";
            if (set.SetEquals(new[] { "Web Design", "Web Development (JavaScript)" }))
                return "Web Design & Web Development";
            return string.Join(" & ", names);
        }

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
            // Title is optional: blank derives "<Component> Exam" below.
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
            int studentId, int enrollmentId, decimal marksObtained, string remarks, bool isAbsent = false)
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

            if (isAbsent) marksObtained = 0m;
            if (marksObtained < 0 || marksObtained > exam.MaxMarks)
                throw new InvalidOperationException(
                    $"Marks obtained ({marksObtained}) for '{student.FullName}' must be between 0 and {exam.MaxMarks}.");

            decimal percentage = isAbsent ? 0m : PercentageOf(marksObtained, exam.MaxMarks);
            var (grade, gradePoint) = isAbsent
                ? ("Absent", 0m)
                : ResolveGrade(percentage, scales);
            bool isPass = !isAbsent && marksObtained >= exam.PassMarks;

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
            result.IsAbsent = isAbsent;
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
                ModuleName = !string.IsNullOrWhiteSpace(exam?.ComponentName) ? exam.ComponentName : (exam?.Module?.Name ?? string.Empty),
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
                IsAbsent = result.IsAbsent,
                Remarks = result.Remarks,
                GradedAt = result.GradedAt
            };
        }
    }
}
