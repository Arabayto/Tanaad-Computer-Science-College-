using Microsoft.AspNetCore.Authorization;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TanaadCollege.Api.Data;
using TanaadCollege.Api.DTOs;
using TanaadCollege.Api.Models;
using TanaadCollege.Api.Services;

namespace TanaadCollege.Api.Controllers
{
    [Authorize]
    [ApiController]
    [Route("api/[controller]")]
    public class CoursesController : ControllerBase
    {
        private static readonly string[] AllowedScheduleTypes = { "Normal", "Weekend", "Both" };

        private readonly TanaadDbContext _db;
        private readonly IBranchScopeService _branchScope;

        public CoursesController(TanaadDbContext db, IBranchScopeService branchScope)
        {
            _db = db;
            _branchScope = branchScope;
        }

        [HttpGet]
        public async Task<IActionResult> GetCourses(
            [FromQuery] int? categoryId,
            [FromQuery] string? search,
            [FromQuery] bool includeInactive = false)
        {
            var scope = await _branchScope.GetAsync(User);
            var query = _db.Courses.AsNoTracking().AsQueryable();

            if (!scope.IsManager)
            {
                var ownBranchId = scope.BranchId;
                query = query.Where(c => c.BranchId == null || c.BranchId == ownBranchId);
            }

            if (!includeInactive)
                query = query.Where(c => c.IsActive);

            if (categoryId.HasValue)
                query = query.Where(c => c.CategoryId == categoryId.Value);

            if (!string.IsNullOrWhiteSpace(search))
            {
                var term = search.Trim().ToLower();
                query = query.Where(c =>
                    c.Name.ToLower().Contains(term) ||
                    c.Code.ToLower().Contains(term) ||
                    c.Description.ToLower().Contains(term) ||
                    (c.Category != null && c.Category.Name.ToLower().Contains(term)));
            }

            var rows = await query
                .OrderBy(c => c.Category != null ? c.Category.Name : "")
                .ThenBy(c => c.Name)
                .Select(c => new CourseRow
                {
                    Id = c.Id,
                    Name = c.Name,
                    Code = c.Code,
                    CategoryId = c.CategoryId,
                    CategoryName = c.Category != null ? c.Category.Name : "",
                    DurationMonths = c.DurationMonths,
                    DefaultFee = c.DefaultFee,
                    HasExams = c.HasExams,
                    CertificateRequired = c.CertificateRequired,
                    DefaultScheduleType = c.DefaultScheduleType,
                    Description = c.Description,
                    IsActive = c.IsActive,
                    CreatedAt = c.CreatedAt,
                    BranchId = c.BranchId,
                    BranchName = c.Branch != null ? c.Branch.Name : null,
                    ModuleCount = c.Modules.Count,
                    TotalEnrollments = scope.IsManager
                        ? c.Enrollments.Count
                        : c.Enrollments.Count(e =>
                            (e.BranchId ?? (e.Student != null ? e.Student.BranchId : null)) == scope.BranchId),
                    ActiveSectionsCount = scope.IsManager
                        ? c.ClassSections.Count(cs => cs.Status == "Active")
                        : c.ClassSections.Count(cs => cs.Status == "Active" &&
                            (cs.BranchId == null || cs.BranchId == scope.BranchId))
                })
                .ToListAsync();

            var modulesByCourse = await LoadModulesByCourseAsync(rows.Select(r => r.Id).ToList());
            return Ok(rows.Select(row => MapCourse(
                row,
                modulesByCourse.TryGetValue(row.Id, out var modules)
                    ? modules
                    : new List<ModuleRow>())).ToList());
        }

        [HttpGet("categories")]
        public async Task<IActionResult> GetCategories()
        {
            var rows = await _db.CourseCategories
                .AsNoTracking()
                .OrderBy(c => c.Name)
                .Select(c => new CategoryRow
                {
                    Id = c.Id,
                    Name = c.Name,
                    Code = c.Code,
                    Description = c.Description,
                    HasExams = c.HasExams,
                    DefaultDays = c.DefaultDays,
                    CreatedAt = c.CreatedAt,
                    CoursesCount = c.Courses.Count
                })
                .ToListAsync();

            return Ok(rows.Select(MapCategory).ToList());
        }

        [HttpGet("categories/{id}")]
        public async Task<IActionResult> GetCategoryById(int id)
        {
            var category = await BuildCategoryDtoAsync(id);
            if (category == null)
                return NotFound(new { message = $"Course category #{id} not found." });

            return Ok(category);
        }

        [Authorize(Roles = "Manager")]
        [HttpPost("categories")]
        public async Task<IActionResult> CreateCategory([FromBody] CreateCategoryRequest request)
        {
            if (request == null)
                return BadRequest(new { message = "Category details are required." });

            var (input, error) = ValidateCategory(request);
            if (error != null || input == null)
                return BadRequest(new { message = error ?? "Invalid category details." });

            if (await CategoryCodeExistsAsync(input.Code, null))
                return Conflict(new { message = $"Category code '{input.Code}' already exists." });

            var category = new CourseCategory
            {
                Name = input.Name,
                Code = input.Code,
                Description = input.Description,
                HasExams = input.HasExams,
                DefaultDays = input.DefaultDays,
                CreatedAt = DateTime.UtcNow
            };

            _db.CourseCategories.Add(category);
            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                _db.ChangeTracker.Clear();
                if (await CategoryCodeExistsAsync(input.Code, null))
                    return Conflict(new { message = $"Category code '{input.Code}' already exists." });
                throw;
            }

            var created = await BuildCategoryDtoAsync(category.Id);
            return CreatedAtAction(nameof(GetCategoryById), new { id = category.Id }, created);
        }

        [Authorize(Roles = "Manager")]
        [HttpPut("categories/{id}")]
        public async Task<IActionResult> UpdateCategory(
            int id,
            [FromBody] CreateCategoryRequest request)
        {
            if (request == null)
                return BadRequest(new { message = "Category details are required." });

            var category = await _db.CourseCategories.FirstOrDefaultAsync(c => c.Id == id);
            if (category == null)
                return NotFound(new { message = $"Course category #{id} not found." });

            var (input, error) = ValidateCategory(request);
            if (error != null || input == null)
                return BadRequest(new { message = error ?? "Invalid category details." });

            if (await CategoryCodeExistsAsync(input.Code, id))
                return Conflict(new { message = $"Category code '{input.Code}' already exists." });

            category.Name = input.Name;
            category.Code = input.Code;
            category.Description = input.Description;
            category.HasExams = input.HasExams;
            category.DefaultDays = input.DefaultDays;

            if (!input.HasExams)
            {
                var courses = await _db.Courses
                    .Where(c => c.CategoryId == id && c.HasExams)
                    .ToListAsync();
                foreach (var course in courses)
                    course.HasExams = false;
            }

            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                _db.ChangeTracker.Clear();
                if (await CategoryCodeExistsAsync(input.Code, id))
                    return Conflict(new { message = $"Category code '{input.Code}' already exists." });
                throw;
            }

            return Ok(await BuildCategoryDtoAsync(id));
        }

        [Authorize(Roles = "Manager")]
        [HttpDelete("categories/{id}")]
        public async Task<IActionResult> DeleteCategory(int id)
        {
            var category = await _db.CourseCategories.FirstOrDefaultAsync(c => c.Id == id);
            if (category == null)
                return NotFound(new { message = $"Course category #{id} not found." });

            var coursesCount = await _db.Courses.CountAsync(c => c.CategoryId == id);
            if (coursesCount > 0)
            {
                return Conflict(new
                {
                    message = $"Category '{category.Name}' cannot be deleted because it has {coursesCount} course(s). Move or delete those courses first."
                });
            }

            _db.CourseCategories.Remove(category);
            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                _db.ChangeTracker.Clear();
                return Conflict(new
                {
                    message = $"Category '{category.Name}' cannot be deleted because related records exist."
                });
            }

            return Ok(new { message = $"Category '{category.Name}' deleted successfully." });
        }

        [HttpGet("{id}")]
        public async Task<IActionResult> GetCourseById(int id)
        {
            var scope = await _branchScope.GetAsync(User);
            var course = await BuildCourseDtoAsync(id, scope);
            if (course == null)
                return NotFound(new { message = $"Course #{id} not found." });

            return Ok(course);
        }

        [Authorize(Roles = "Manager")]
        [HttpPost]
        public async Task<IActionResult> CreateCourse([FromBody] CreateCourseRequest request)
        {
            if (request == null)
                return BadRequest(new { message = "Course details are required." });

            var (input, error) = ValidateCourse(request);
            if (error != null || input == null)
                return BadRequest(new { message = error ?? "Invalid course details." });

            var category = await _db.CourseCategories
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.Id == input.CategoryId);
            if (category == null)
                return BadRequest(new { message = "Invalid category specified." });
            if (request.BranchId.HasValue && !await _branchScope.BranchExistsAsync(request.BranchId.Value))
                return BadRequest(new { message = "Branch does not exist." });

            var code = input.Code;
            if (code.Length == 0)
            {
                code = await GenerateCourseCodeAsync();
            }
            else if (await CourseCodeExistsAsync(code, null))
            {
                return Conflict(new { message = $"Course code '{code}' already exists." });
            }

            var course = new Course
            {
                Name = input.Name,
                Code = code,
                CategoryId = input.CategoryId,
                DurationMonths = input.DurationMonths,
                DefaultFee = input.DefaultFee,
                HasExams = input.HasExams && category.HasExams,
                CertificateRequired = input.CertificateRequired,
                DefaultScheduleType = input.DefaultScheduleType,
                Description = input.Description,
                IsActive = input.IsActive,
                CreatedAt = DateTime.UtcNow,
                BranchId = request.BranchId
            };

            _db.Courses.Add(course);
            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                _db.ChangeTracker.Clear();
                if (await CourseCodeExistsAsync(code, null))
                    return Conflict(new { message = $"Course code '{code}' already exists." });
                throw;
            }

            var created = await BuildCourseDtoAsync(course.Id);
            return CreatedAtAction(nameof(GetCourseById), new { id = course.Id }, created);
        }

        [Authorize(Roles = "Manager")]
        [HttpPut("{id}")]
        public async Task<IActionResult> UpdateCourse(int id, [FromBody] CreateCourseRequest request)
        {
            if (request == null)
                return BadRequest(new { message = "Course details are required." });

            var course = await _db.Courses.FirstOrDefaultAsync(c => c.Id == id);
            if (course == null)
                return NotFound(new { message = $"Course #{id} not found." });

            var (input, error) = ValidateCourse(request);
            if (error != null || input == null)
                return BadRequest(new { message = error ?? "Invalid course details." });

            var category = await _db.CourseCategories
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.Id == input.CategoryId);
            if (category == null)
                return BadRequest(new { message = "Invalid category specified." });
            if (request.BranchId.HasValue && !await _branchScope.BranchExistsAsync(request.BranchId.Value))
                return BadRequest(new { message = "Branch does not exist." });

            var code = input.Code.Length == 0 ? course.Code : input.Code;
            if (await CourseCodeExistsAsync(code, id))
                return Conflict(new { message = $"Course code '{code}' already exists." });

            course.Name = input.Name;
            course.Code = code;
            course.CategoryId = input.CategoryId;
            course.DurationMonths = input.DurationMonths;
            course.DefaultFee = input.DefaultFee;
            course.HasExams = input.HasExams && category.HasExams;
            course.CertificateRequired = input.CertificateRequired;
            course.DefaultScheduleType = input.DefaultScheduleType;
            course.Description = input.Description;
            course.IsActive = input.IsActive;
            course.BranchId = request.BranchId;

            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                _db.ChangeTracker.Clear();
                if (await CourseCodeExistsAsync(code, id))
                    return Conflict(new { message = $"Course code '{code}' already exists." });
                throw;
            }

            return Ok(await BuildCourseDtoAsync(id));
        }

        [Authorize(Roles = "Manager")]
        [HttpDelete("{id}")]
        public async Task<IActionResult> DeleteCourse(int id)
        {
            var course = await _db.Courses.FirstOrDefaultAsync(c => c.Id == id);
            if (course == null)
                return NotFound(new { message = $"Course #{id} not found." });

            var moduleIds = await _db.CurriculumModules
                .AsNoTracking()
                .Where(m => m.CourseId == id)
                .Select(m => m.Id)
                .ToListAsync();

            var blockers = new List<string>();
            if (await _db.Enrollments.AnyAsync(e => e.CourseId == id))
                blockers.Add("enrollments");
            if (await _db.ClassSections.AnyAsync(cs =>
                    cs.CourseId == id ||
                    (cs.ModuleId.HasValue && moduleIds.Contains(cs.ModuleId.Value))))
                blockers.Add("class sections");
            if (await _db.Exams.AnyAsync(ex =>
                    ex.CourseId == id ||
                    (ex.ModuleId.HasValue && moduleIds.Contains(ex.ModuleId.Value))))
                blockers.Add("exams");
            if (await _db.Certificates.AnyAsync(c => c.CourseId == id))
                blockers.Add("certificates");
            if (await _db.FeeStructures.AnyAsync(f => f.CourseId == id))
                blockers.Add("fee structures");

            if (blockers.Count > 0)
            {
                return Conflict(new
                {
                    message = $"Course '{course.Name}' cannot be deleted because it has {string.Join(", ", blockers)}. Deactivate the course instead."
                });
            }

            var modules = await _db.CurriculumModules
                .Where(m => m.CourseId == id)
                .ToListAsync();
            _db.CurriculumModules.RemoveRange(modules);
            _db.Courses.Remove(course);

            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                _db.ChangeTracker.Clear();
                return Conflict(new
                {
                    message = $"Course '{course.Name}' cannot be deleted because related records exist. Deactivate the course instead."
                });
            }

            return Ok(new { message = $"Course '{course.Name}' deleted successfully." });
        }

        [HttpGet("modules/{moduleId}")]
        public async Task<IActionResult> GetModuleById(int moduleId)
        {
            var module = await _db.CurriculumModules
                .AsNoTracking()
                .Where(m => m.Id == moduleId)
                .Select(m => new ModuleRow
                {
                    Id = m.Id,
                    CourseId = m.CourseId,
                    Name = m.Name,
                    Description = m.Description,
                    DurationMonths = m.DurationMonths,
                    SequenceOrder = m.SequenceOrder,
                    StartMonth = m.StartMonth,
                    EndMonth = m.EndMonth,
                    ExamRequired = m.ExamRequired,
                    IsActive = m.IsActive,
                    CreatedAt = m.CreatedAt
                })
                .FirstOrDefaultAsync();

            if (module == null)
                return NotFound(new { message = $"Module #{moduleId} not found." });

            var scope = await _branchScope.GetAsync(User);
            var courseBranchId = await _db.Courses.AsNoTracking()
                .Where(c => c.Id == module.CourseId)
                .Select(c => c.BranchId)
                .FirstOrDefaultAsync();
            if (!scope.CanAccess(courseBranchId, allowShared: true))
                return NotFound(new { message = $"Module #{moduleId} not found." });

            return Ok(MapModule(module));
        }

        [Authorize(Roles = "Manager")]
        [HttpPost("{id}/modules")]
        public async Task<IActionResult> AddModule(int id, [FromBody] CreateModuleRequest request)
        {
            if (request == null)
                return BadRequest(new { message = "Module details are required." });

            var course = await _db.Courses.AsNoTracking().FirstOrDefaultAsync(c => c.Id == id);
            if (course == null)
                return NotFound(new { message = $"Course #{id} not found." });

            var (input, error) = ValidateModule(request);
            if (error != null || input == null)
                return BadRequest(new { message = error ?? "Invalid module details." });

            var module = new CurriculumModule
            {
                CourseId = id,
                Name = input.Name,
                Description = input.Description,
                DurationMonths = input.DurationMonths,
                SequenceOrder = input.SequenceOrder,
                StartMonth = input.StartMonth,
                EndMonth = input.EndMonth,
                ExamRequired = course.HasExams && input.ExamRequired,
                IsActive = input.IsActive,
                CreatedAt = DateTime.UtcNow
            };

            _db.CurriculumModules.Add(module);
            await _db.SaveChangesAsync();

            return CreatedAtAction(
                nameof(GetModuleById),
                new { moduleId = module.Id },
                MapModule(ToModuleRow(module)));
        }

        [Authorize(Roles = "Manager")]
        [HttpPut("modules/{moduleId}")]
        [HttpPut("{courseId}/modules/{moduleId}")]
        public async Task<IActionResult> UpdateModule(
            int moduleId,
            [FromBody] CreateModuleRequest request,
            int? courseId = null)
        {
            if (request == null)
                return BadRequest(new { message = "Module details are required." });

            var module = await _db.CurriculumModules
                .Include(m => m.Course)
                .FirstOrDefaultAsync(m => m.Id == moduleId);
            if (module == null)
                return NotFound(new { message = $"Module #{moduleId} not found." });

            if (courseId.HasValue && module.CourseId != courseId.Value)
            {
                return NotFound(new
                {
                    message = $"Module #{moduleId} was not found in course #{courseId.Value}."
                });
            }

            var (input, error) = ValidateModule(request);
            if (error != null || input == null)
                return BadRequest(new { message = error ?? "Invalid module details." });

            module.Name = input.Name;
            module.Description = input.Description;
            module.DurationMonths = input.DurationMonths;
            module.SequenceOrder = input.SequenceOrder;
            module.StartMonth = input.StartMonth;
            module.EndMonth = input.EndMonth;
            module.ExamRequired = (module.Course?.HasExams ?? false) && input.ExamRequired;
            module.IsActive = input.IsActive;

            await _db.SaveChangesAsync();
            return Ok(MapModule(ToModuleRow(module)));
        }

        [Authorize(Roles = "Manager")]
        [HttpDelete("modules/{moduleId}")]
        [HttpDelete("{courseId}/modules/{moduleId}")]
        public async Task<IActionResult> DeleteModule(int moduleId, int? courseId = null)
        {
            var module = await _db.CurriculumModules.FirstOrDefaultAsync(m => m.Id == moduleId);
            if (module == null)
                return NotFound(new { message = $"Module #{moduleId} not found." });

            if (courseId.HasValue && module.CourseId != courseId.Value)
            {
                return NotFound(new
                {
                    message = $"Module #{moduleId} was not found in course #{courseId.Value}."
                });
            }

            var referenced =
                await _db.ClassSections.AnyAsync(cs => cs.ModuleId == moduleId) ||
                await _db.Exams.AnyAsync(ex => ex.ModuleId == moduleId);
            if (referenced)
            {
                return Conflict(new
                {
                    message = $"Module '{module.Name}' cannot be deleted because class sections or exams reference it. Deactivate the module instead."
                });
            }

            _db.CurriculumModules.Remove(module);
            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                _db.ChangeTracker.Clear();
                return Conflict(new
                {
                    message = $"Module '{module.Name}' cannot be deleted because related records exist. Deactivate the module instead."
                });
            }

            return Ok(new { message = $"Module '{module.Name}' deleted successfully." });
        }

        private async Task<object?> BuildCourseDtoAsync(int id, BranchScope? scope = null)
        {
            var row = await _db.Courses
                .AsNoTracking()
                .Where(c => c.Id == id)
                .Select(c => new CourseRow
                {
                    Id = c.Id,
                    Name = c.Name,
                    Code = c.Code,
                    CategoryId = c.CategoryId,
                    CategoryName = c.Category != null ? c.Category.Name : "",
                    DurationMonths = c.DurationMonths,
                    DefaultFee = c.DefaultFee,
                    HasExams = c.HasExams,
                    CertificateRequired = c.CertificateRequired,
                    DefaultScheduleType = c.DefaultScheduleType,
                    Description = c.Description,
                    IsActive = c.IsActive,
                    CreatedAt = c.CreatedAt,
                    BranchId = c.BranchId,
                    BranchName = c.Branch != null ? c.Branch.Name : null,
                    ModuleCount = c.Modules.Count,
                    TotalEnrollments = c.Enrollments.Count,
                    ActiveSectionsCount = c.ClassSections.Count(cs => cs.Status == "Active")
                })
                .FirstOrDefaultAsync();

            if (row == null) return null;
            if (scope != null && !scope.CanAccess(row.BranchId, allowShared: true)) return null;

            var modulesByCourse = await LoadModulesByCourseAsync(new List<int> { id });
            return MapCourse(
                row,
                modulesByCourse.TryGetValue(id, out var modules)
                    ? modules
                    : new List<ModuleRow>());
        }

        private async Task<object?> BuildCategoryDtoAsync(int id)
        {
            var row = await _db.CourseCategories
                .AsNoTracking()
                .Where(c => c.Id == id)
                .Select(c => new CategoryRow
                {
                    Id = c.Id,
                    Name = c.Name,
                    Code = c.Code,
                    Description = c.Description,
                    HasExams = c.HasExams,
                    DefaultDays = c.DefaultDays,
                    CreatedAt = c.CreatedAt,
                    CoursesCount = c.Courses.Count
                })
                .FirstOrDefaultAsync();

            return row == null ? null : MapCategory(row);
        }

        private async Task<Dictionary<int, List<ModuleRow>>> LoadModulesByCourseAsync(
            List<int> courseIds)
        {
            if (courseIds.Count == 0)
                return new Dictionary<int, List<ModuleRow>>();

            var modules = await _db.CurriculumModules
                .AsNoTracking()
                .Where(m => courseIds.Contains(m.CourseId))
                .OrderBy(m => m.CourseId)
                .ThenBy(m => m.SequenceOrder)
                .ThenBy(m => m.StartMonth)
                .ThenBy(m => m.Id)
                .Select(m => new ModuleRow
                {
                    Id = m.Id,
                    CourseId = m.CourseId,
                    Name = m.Name,
                    Description = m.Description,
                    DurationMonths = m.DurationMonths,
                    SequenceOrder = m.SequenceOrder,
                    StartMonth = m.StartMonth,
                    EndMonth = m.EndMonth,
                    ExamRequired = m.ExamRequired,
                    IsActive = m.IsActive,
                    CreatedAt = m.CreatedAt
                })
                .ToListAsync();

            return modules
                .GroupBy(m => m.CourseId)
                .ToDictionary(g => g.Key, g => g.ToList());
        }

        private async Task<bool> CategoryCodeExistsAsync(string code, int? excludeId)
        {
            var normalized = code.Trim().ToLower();
            return await _db.CourseCategories.AsNoTracking().AnyAsync(c =>
                (!excludeId.HasValue || c.Id != excludeId.Value) &&
                c.Code.ToLower() == normalized);
        }

        private async Task<bool> CourseCodeExistsAsync(string code, int? excludeId)
        {
            var normalized = code.Trim().ToLower();
            return await _db.Courses.AsNoTracking().AnyAsync(c =>
                (!excludeId.HasValue || c.Id != excludeId.Value) &&
                c.Code.ToLower() == normalized);
        }

        private async Task<string> GenerateCourseCodeAsync()
        {
            for (var attempt = 0; attempt < 20; attempt++)
            {
                var candidate = "CRS-" + Guid.NewGuid().ToString("N").Substring(0, 8).ToUpperInvariant();
                if (!await CourseCodeExistsAsync(candidate, null))
                    return candidate;
            }

            return "CRS-" + Guid.NewGuid().ToString("N").Substring(0, 12).ToUpperInvariant();
        }

        private static (ValidatedCategoryInput? Input, string? Error) ValidateCategory(
            CreateCategoryRequest request)
        {
            var name = (request.Name ?? "").Trim();
            if (name.Length == 0)
                return (null, "Category name is required.");
            if (name.Length > 100)
                return (null, "Category name must be 100 characters or fewer.");

            var code = (request.Code ?? "").Trim();
            if (code.Length == 0)
                return (null, "Category code is required.");
            if (code.Length > 30)
                return (null, "Category code must be 30 characters or fewer.");

            var description = (request.Description ?? "").Trim();
            if (description.Length > 500)
                return (null, "Category description must be 500 characters or fewer.");

            var defaultDays = (request.DefaultDays ?? "").Trim();
            if (defaultDays.Length > 100)
                return (null, "Default days must be 100 characters or fewer.");
            if (defaultDays.Length == 0)
                defaultDays = "Saturday to Wednesday";

            return (new ValidatedCategoryInput(
                name, code, description, request.HasExams, defaultDays), null);
        }

        private static (ValidatedCourseInput? Input, string? Error) ValidateCourse(
            CreateCourseRequest request)
        {
            var name = (request.Name ?? "").Trim();
            if (name.Length == 0)
                return (null, "Course name is required.");
            if (name.Length > 120)
                return (null, "Course name must be 120 characters or fewer.");

            var code = (request.Code ?? "").Trim();
            if (code.Length > 30)
                return (null, "Course code must be 30 characters or fewer.");

            if (request.CategoryId < 1)
                return (null, "Invalid category specified.");
            if (request.DurationMonths < 1 || request.DurationMonths > 60)
                return (null, "Duration must be between 1 and 60 months.");
            if (request.DefaultFee < 0m)
                return (null, "Default fee cannot be negative.");

            var scheduleText = (request.DefaultScheduleType ?? "").Trim();
            var scheduleType = scheduleText.Length == 0
                ? "Normal"
                : Canonical(scheduleText, AllowedScheduleTypes);
            if (scheduleType == null)
                return (null, "Schedule type must be Normal, Weekend, or Both.");

            var description = (request.Description ?? "").Trim();

            return (new ValidatedCourseInput(
                name,
                code,
                request.CategoryId,
                request.DurationMonths,
                request.DefaultFee,
                request.HasExams,
                request.CertificateRequired,
                scheduleType,
                description,
                request.IsActive), null);
        }

        private static (ValidatedModuleInput? Input, string? Error) ValidateModule(
            CreateModuleRequest request)
        {
            var name = (request.Name ?? "").Trim();
            if (name.Length == 0)
                return (null, "Module name is required.");
            if (name.Length > 120)
                return (null, "Module name must be 120 characters or fewer.");
            if (request.DurationMonths < 1 || request.DurationMonths > 60)
                return (null, "Module duration must be between 1 and 60 months.");
            if (request.SequenceOrder < 1 || request.SequenceOrder > 1000)
                return (null, "Sequence order must be between 1 and 1000.");
            if (request.StartMonth < 1 || request.StartMonth > 60)
                return (null, "Start month must be between 1 and 60.");
            if (request.EndMonth < 1 || request.EndMonth > 60)
                return (null, "End month must be between 1 and 60.");
            if (request.EndMonth < request.StartMonth)
                return (null, "End month cannot be before start month.");

            return (new ValidatedModuleInput(
                name,
                (request.Description ?? "").Trim(),
                request.DurationMonths,
                request.SequenceOrder,
                request.StartMonth,
                request.EndMonth,
                request.ExamRequired,
                request.IsActive), null);
        }

        private static string? Canonical(string value, IEnumerable<string> allowed)
        {
            foreach (var candidate in allowed)
            {
                if (string.Equals(candidate, value, StringComparison.OrdinalIgnoreCase))
                    return candidate;
            }

            return null;
        }

        private static object MapCategory(CategoryRow row)
        {
            return new
            {
                row.Id,
                row.Name,
                row.Code,
                row.Description,
                row.HasExams,
                row.DefaultDays,
                row.CoursesCount,
                row.CreatedAt
            };
        }

        private static object MapCourse(CourseRow row, List<ModuleRow> modules)
        {
            return new
            {
                row.Id,
                row.Name,
                row.Code,
                row.CategoryId,
                row.CategoryName,
                row.DurationMonths,
                row.DefaultFee,
                row.HasExams,
                row.CertificateRequired,
                row.DefaultScheduleType,
                row.Description,
                row.IsActive,
                row.BranchId,
                row.BranchName,
                ModuleCount = modules.Count,
                Modules = modules.Select(MapModule).ToList(),
                row.TotalEnrollments,
                row.ActiveSectionsCount,
                row.CreatedAt
            };
        }

        private static object MapModule(ModuleRow row)
        {
            return new
            {
                row.Id,
                row.CourseId,
                row.Name,
                row.Description,
                row.DurationMonths,
                row.SequenceOrder,
                row.StartMonth,
                row.EndMonth,
                row.ExamRequired,
                row.IsActive,
                row.CreatedAt
            };
        }

        private static ModuleRow ToModuleRow(CurriculumModule module)
        {
            return new ModuleRow
            {
                Id = module.Id,
                CourseId = module.CourseId,
                Name = module.Name,
                Description = module.Description,
                DurationMonths = module.DurationMonths,
                SequenceOrder = module.SequenceOrder,
                StartMonth = module.StartMonth,
                EndMonth = module.EndMonth,
                ExamRequired = module.ExamRequired,
                IsActive = module.IsActive,
                CreatedAt = module.CreatedAt
            };
        }

        private sealed record ValidatedCategoryInput(
            string Name,
            string Code,
            string Description,
            bool HasExams,
            string DefaultDays);

        private sealed record ValidatedCourseInput(
            string Name,
            string Code,
            int CategoryId,
            int DurationMonths,
            decimal DefaultFee,
            bool HasExams,
            bool CertificateRequired,
            string DefaultScheduleType,
            string Description,
            bool IsActive);

        private sealed record ValidatedModuleInput(
            string Name,
            string Description,
            int DurationMonths,
            int SequenceOrder,
            int StartMonth,
            int EndMonth,
            bool ExamRequired,
            bool IsActive);

        private sealed class CategoryRow
        {
            public int Id { get; set; }
            public string Name { get; set; } = "";
            public string Code { get; set; } = "";
            public string Description { get; set; } = "";
            public bool HasExams { get; set; }
            public string DefaultDays { get; set; } = "";
            public DateTime CreatedAt { get; set; }
            public int CoursesCount { get; set; }
        }

        private sealed class CourseRow
        {
            public int Id { get; set; }
            public string Name { get; set; } = "";
            public string Code { get; set; } = "";
            public int CategoryId { get; set; }
            public string CategoryName { get; set; } = "";
            public int DurationMonths { get; set; }
            public decimal DefaultFee { get; set; }
            public bool HasExams { get; set; }
            public bool CertificateRequired { get; set; }
            public string DefaultScheduleType { get; set; } = "";
            public string Description { get; set; } = "";
            public bool IsActive { get; set; }
            public DateTime CreatedAt { get; set; }
            public int? BranchId { get; set; }
            public string? BranchName { get; set; }
            public int ModuleCount { get; set; }
            public int TotalEnrollments { get; set; }
            public int ActiveSectionsCount { get; set; }
        }

        private sealed class ModuleRow
        {
            public int Id { get; set; }
            public int CourseId { get; set; }
            public string Name { get; set; } = "";
            public string Description { get; set; } = "";
            public int DurationMonths { get; set; }
            public int SequenceOrder { get; set; }
            public int StartMonth { get; set; }
            public int EndMonth { get; set; }
            public bool ExamRequired { get; set; }
            public bool IsActive { get; set; }
            public DateTime CreatedAt { get; set; }
        }
    }
}
