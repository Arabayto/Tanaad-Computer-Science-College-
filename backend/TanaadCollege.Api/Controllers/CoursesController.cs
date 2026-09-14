using Microsoft.AspNetCore.Authorization;
using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TanaadCollege.Api.Data;
using TanaadCollege.Api.DTOs;
using TanaadCollege.Api.Models;

namespace TanaadCollege.Api.Controllers
{
    [Authorize]
    [ApiController]
    [Route("api/[controller]")]
    public class CoursesController : ControllerBase
    {
        private readonly TanaadDbContext _db;

        public CoursesController(TanaadDbContext db)
        {
            _db = db;
        }

        [HttpGet]
        public async Task<IActionResult> GetCourses([FromQuery] int? categoryId)
        {
            var query = _db.Courses
                .Include(c => c.Category)
                .Include(c => c.Modules.OrderBy(m => m.SequenceOrder))
                .Include(c => c.ClassSections)
                .Include(c => c.Enrollments)
                .AsQueryable();

            if (categoryId.HasValue)
            {
                query = query.Where(c => c.CategoryId == categoryId.Value);
            }

            var courses = await query.ToListAsync();
            var result = courses.Select(c => new
            {
                c.Id,
                c.Name,
                c.Code,
                c.CategoryId,
                CategoryName = c.Category?.Name ?? "",
                c.DurationMonths,
                c.DefaultFee,
                c.HasExams,
                c.CertificateRequired,
                c.DefaultScheduleType,
                c.Description,
                c.IsActive,
                ModuleCount = c.Modules.Count,
                Modules = c.Modules.Select(m => new
                {
                    m.Id,
                    m.Name,
                    m.Description,
                    m.DurationMonths,
                    m.SequenceOrder,
                    m.StartMonth,
                    m.EndMonth,
                    m.ExamRequired,
                    m.IsActive
                }).ToList(),
                TotalEnrollments = c.Enrollments.Count,
                ActiveSectionsCount = c.ClassSections.Count(cs => cs.Status == "Active")
            });

            return Ok(result);
        }

        [HttpGet("categories")]
        public async Task<IActionResult> GetCategories()
        {
            var categories = await _db.CourseCategories
                .Include(c => c.Courses)
                .ToListAsync();

            return Ok(categories.Select(cat => new
            {
                cat.Id,
                cat.Name,
                cat.Code,
                cat.Description,
                cat.HasExams,
                cat.DefaultDays,
                CoursesCount = cat.Courses.Count
            }));
        }

        [HttpGet("{id}")]
        public async Task<IActionResult> GetCourseById(int id)
        {
            var course = await _db.Courses
                .Include(c => c.Category)
                .Include(c => c.Modules.OrderBy(m => m.SequenceOrder))
                .Include(c => c.ClassSections)
                .FirstOrDefaultAsync(c => c.Id == id);

            if (course == null) return NotFound(new { message = $"Course #{id} not found." });

            return Ok(course);
        }

        [HttpPost]
        public async Task<IActionResult> CreateCourse([FromBody] CreateCourseRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Name))
                return BadRequest(new { message = "Course name is required." });

            var category = await _db.CourseCategories.FindAsync(request.CategoryId);
            if (category == null)
                return BadRequest(new { message = "Invalid category specified." });

            // If category is Advanced Courses, force HasExams = false
            bool hasExams = request.HasExams;
            if (category.Name.Equals("Advanced Courses", StringComparison.OrdinalIgnoreCase))
            {
                hasExams = false;
            }

            var course = new Course
            {
                Name = request.Name.Trim(),
                Code = string.IsNullOrWhiteSpace(request.Code) ? "CRS-" + Guid.NewGuid().ToString("N")[..4].ToUpper() : request.Code.Trim(),
                CategoryId = request.CategoryId,
                DurationMonths = request.DurationMonths,
                DefaultFee = request.DefaultFee,
                HasExams = hasExams,
                CertificateRequired = request.CertificateRequired,
                DefaultScheduleType = string.IsNullOrWhiteSpace(request.DefaultScheduleType) ? "Normal" : request.DefaultScheduleType,
                Description = request.Description ?? "",
                IsActive = true,
                CreatedAt = DateTime.UtcNow
            };

            _db.Courses.Add(course);
            await _db.SaveChangesAsync();

            return CreatedAtAction(nameof(GetCourseById), new { id = course.Id }, course);
        }

        [HttpPut("{id}")]
        public async Task<IActionResult> UpdateCourse(int id, [FromBody] CreateCourseRequest request)
        {
            var course = await _db.Courses.Include(c => c.Category).FirstOrDefaultAsync(c => c.Id == id);
            if (course == null) return NotFound(new { message = $"Course #{id} not found." });

            course.Name = request.Name.Trim();
            course.Code = request.Code.Trim();
            course.CategoryId = request.CategoryId;
            course.DurationMonths = request.DurationMonths;
            course.DefaultFee = request.DefaultFee;
            course.DefaultScheduleType = request.DefaultScheduleType;
            course.Description = request.Description ?? "";
            course.CertificateRequired = request.CertificateRequired;

            // Enforce no exams for Advanced Courses
            var cat = await _db.CourseCategories.FindAsync(request.CategoryId);
            if (cat != null && cat.Name.Equals("Advanced Courses", StringComparison.OrdinalIgnoreCase))
            {
                course.HasExams = false;
            }
            else
            {
                course.HasExams = request.HasExams;
            }

            await _db.SaveChangesAsync();
            return Ok(course);
        }

        [HttpPost("{id}/modules")]
        public async Task<IActionResult> AddModule(int id, [FromBody] CreateModuleRequest request)
        {
            var course = await _db.Courses.FindAsync(id);
            if (course == null) return NotFound(new { message = $"Course #{id} not found." });

            var module = new CurriculumModule
            {
                CourseId = id,
                Name = request.Name.Trim(),
                Description = request.Description ?? "",
                DurationMonths = request.DurationMonths <= 0 ? 1 : request.DurationMonths,
                SequenceOrder = request.SequenceOrder,
                StartMonth = request.StartMonth,
                EndMonth = request.EndMonth,
                ExamRequired = course.HasExams && request.ExamRequired,
                IsActive = true,
                CreatedAt = DateTime.UtcNow
            };

            _db.CurriculumModules.Add(module);
            await _db.SaveChangesAsync();

            return Ok(module);
        }

        [HttpDelete("modules/{moduleId}")]
        public async Task<IActionResult> DeleteModule(int moduleId)
        {
            var m = await _db.CurriculumModules.FindAsync(moduleId);
            if (m == null) return NotFound();

            _db.CurriculumModules.Remove(m);
            await _db.SaveChangesAsync();
            return Ok(new { message = "Module deleted successfully." });
        }
    }
}

