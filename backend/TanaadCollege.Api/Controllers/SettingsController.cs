using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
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
    [Route("api/settings")]
    public class SettingsController : ControllerBase
    {
        private readonly TanaadDbContext _db;
        private readonly IBranchScopeService _branchScope;

        public SettingsController(TanaadDbContext db, IBranchScopeService branchScope)
        {
            _db = db;
            _branchScope = branchScope;
        }

        // ------------------------------------------------------------------
        // Grade scales
        // ------------------------------------------------------------------

        [HttpGet("grade-scales")]
        public async Task<IActionResult> GetGradeScales()
        {
            var scales = await _db.GradeScales
                .OrderByDescending(g => g.MinPercentage)
                .ToListAsync();
            return Ok(scales.Select(GradeScaleDto));
        }

        [HttpGet("grade-scales/{id:int}")]
        public async Task<IActionResult> GetGradeScale(int id)
        {
            var scale = await _db.GradeScales.FindAsync(id);
            if (scale == null)
                return NotFound(new { message = $"Grade scale #{id} not found." });
            return Ok(GradeScaleDto(scale));
        }

        [Authorize(Roles = "Manager")]
        [HttpPost("grade-scales")]
        public async Task<IActionResult> CreateGradeScale([FromBody] GradeScaleRequest request)
        {
            var error = await ValidateGradeScaleAsync(request, excludeId: null);
            if (error != null) return error;

            var scale = new GradeScale
            {
                Grade = request.Grade.Trim(),
                MinPercentage = request.MinPercentage,
                MaxPercentage = request.MaxPercentage,
                GradePoint = request.GradePoint,
                Description = request.Description ?? string.Empty
            };
            _db.GradeScales.Add(scale);
            await _db.SaveChangesAsync();

            return CreatedAtAction(nameof(GetGradeScale), new { id = scale.Id }, new
            {
                message = "Grade scale created successfully.",
                gradeScale = GradeScaleDto(scale)
            });
        }

        [Authorize(Roles = "Manager")]
        [HttpPut("grade-scales/{id:int}")]
        public async Task<IActionResult> UpdateGradeScale(int id, [FromBody] GradeScaleRequest request)
        {
            var scale = await _db.GradeScales.FindAsync(id);
            if (scale == null)
                return NotFound(new { message = $"Grade scale #{id} not found." });

            var error = await ValidateGradeScaleAsync(request, excludeId: id);
            if (error != null) return error;

            scale.Grade = request.Grade.Trim();
            scale.MinPercentage = request.MinPercentage;
            scale.MaxPercentage = request.MaxPercentage;
            scale.GradePoint = request.GradePoint;
            scale.Description = request.Description ?? string.Empty;
            await _db.SaveChangesAsync();

            return Ok(new
            {
                message = "Grade scale updated successfully. It applies to marks recorded or regraded from now on.",
                gradeScale = GradeScaleDto(scale)
            });
        }

        [Authorize(Roles = "Manager")]
        [HttpDelete("grade-scales/{id:int}")]
        public async Task<IActionResult> DeleteGradeScale(int id)
        {
            var scale = await _db.GradeScales.FindAsync(id);
            if (scale == null)
                return NotFound(new { message = $"Grade scale #{id} not found." });

            _db.GradeScales.Remove(scale);
            await _db.SaveChangesAsync();
            return Ok(new { message = $"Grade scale '{scale.Grade}' deleted successfully." });
        }

        private async Task<IActionResult?> ValidateGradeScaleAsync(GradeScaleRequest request, int? excludeId)
        {
            if (string.IsNullOrWhiteSpace(request.Grade))
                return BadRequest(new { message = "Grade is required." });
            if (request.MinPercentage < 0 || request.MaxPercentage > 100)
                return BadRequest(new { message = "Percentages must be between 0 and 100." });
            if (request.MinPercentage > request.MaxPercentage)
                return BadRequest(new
                {
                    message = $"Min percentage ({request.MinPercentage}) cannot be greater than max percentage ({request.MaxPercentage})."
                });
            if (request.GradePoint < 0)
                return BadRequest(new { message = "Grade point cannot be negative." });

            string grade = request.Grade.Trim().ToLower();
            bool duplicate = await _db.GradeScales.AnyAsync(g =>
                g.Grade.ToLower() == grade && (!excludeId.HasValue || g.Id != excludeId.Value));
            if (duplicate)
                return Conflict(new { message = $"A grade scale for '{request.Grade.Trim()}' already exists." });

            var others = await _db.GradeScales
                .Where(g => !excludeId.HasValue || g.Id != excludeId.Value)
                .ToListAsync();
            var overlap = others.FirstOrDefault(g =>
                request.MinPercentage <= g.MaxPercentage && request.MaxPercentage >= g.MinPercentage);
            if (overlap != null)
                return BadRequest(new
                {
                    message = $"Range {request.MinPercentage}–{request.MaxPercentage}% overlaps grade '{overlap.Grade}' " +
                              $"({overlap.MinPercentage}–{overlap.MaxPercentage}%). Grade ranges must not overlap."
                });

            return null;
        }

        private static object GradeScaleDto(GradeScale g) => new
        {
            g.Id,
            g.Grade,
            g.MinPercentage,
            g.MaxPercentage,
            g.GradePoint,
            g.Description
        };

        // ------------------------------------------------------------------
        // Fee structures (templates; deleting one never touches enrollments
        // or payments, which carry their own amounts)
        // ------------------------------------------------------------------

        [HttpGet("fee-structures")]
        public async Task<IActionResult> GetFeeStructures(
            [FromQuery] int? courseId,
            [FromQuery] int? intakeId)
        {
            var query = _db.FeeStructures
                .Include(f => f.Course)
                .Include(f => f.Intake)
                .Include(f => f.Items)
                .AsQueryable();

            var scope = await _branchScope.GetAsync(User);
            if (!scope.IsManager)
            {
                var ownBranchId = scope.BranchId;
                query = query.Where(f =>
                    (f.Course == null || f.Course.BranchId == null || f.Course.BranchId == ownBranchId) &&
                    (f.Intake == null || f.Intake.BranchId == null || f.Intake.BranchId == ownBranchId));
            }
            if (courseId.HasValue) query = query.Where(f => f.CourseId == courseId.Value);
            if (intakeId.HasValue) query = query.Where(f => f.IntakeId == intakeId.Value);

            var list = await query.OrderBy(f => f.Name).ToListAsync();
            return Ok(list.Select(FeeStructureDto));
        }

        [HttpGet("fee-structures/{id:int}")]
        public async Task<IActionResult> GetFeeStructure(int id)
        {
            var structure = await LoadFeeStructureAsync(id);
            var scope = await _branchScope.GetAsync(User);
            if (structure == null ||
                !scope.CanAccess(structure.Course?.BranchId, allowShared: true) ||
                !scope.CanAccess(structure.Intake?.BranchId, allowShared: true))
                return NotFound(new { message = $"Fee structure #{id} not found." });
            return Ok(FeeStructureDto(structure));
        }

        [Authorize(Roles = "Manager")]
        [HttpPost("fee-structures")]
        public async Task<IActionResult> CreateFeeStructure([FromBody] FeeStructureRequest request)
        {
            var (course, intake, error) = await ValidateFeeStructureAsync(request);
            if (error != null) return error;

            var structure = new FeeStructure
            {
                CourseId = course!.Id,
                Course = course,
                IntakeId = intake?.Id,
                Intake = intake,
                Name = request.Name.Trim(),
                Items = request.Items.Select(i => new FeeStructureItem
                {
                    ItemName = FeeItemName(course, i.ItemName),
                    Amount = i.Amount,
                    SequenceOrder = i.SequenceOrder,
                    DueMonth = i.DueMonth
                }).ToList()
            };
            _db.FeeStructures.Add(structure);
            await _db.SaveChangesAsync();

            return CreatedAtAction(nameof(GetFeeStructure), new { id = structure.Id }, new
            {
                message = "Fee structure created successfully.",
                feeStructure = FeeStructureDto(structure)
            });
        }

        [Authorize(Roles = "Manager")]
        [HttpPut("fee-structures/{id:int}")]
        public async Task<IActionResult> UpdateFeeStructure(int id, [FromBody] FeeStructureRequest request)
        {
            var structure = await LoadFeeStructureAsync(id);
            if (structure == null)
                return NotFound(new { message = $"Fee structure #{id} not found." });

            var (course, intake, error) = await ValidateFeeStructureAsync(request);
            if (error != null) return error;

            structure.CourseId = course!.Id;
            structure.Course = course;
            structure.IntakeId = intake?.Id;
            structure.Intake = intake;
            structure.Name = request.Name.Trim();

            // Items are replaced wholesale; they are template rows only.
            _db.FeeStructureItems.RemoveRange(structure.Items);
            structure.Items = request.Items.Select(i => new FeeStructureItem
            {
                FeeStructureId = structure.Id,
                ItemName = FeeItemName(course, i.ItemName),
                Amount = i.Amount,
                SequenceOrder = i.SequenceOrder,
                DueMonth = i.DueMonth
            }).ToList();

            await _db.SaveChangesAsync();
            return Ok(new
            {
                message = "Fee structure updated successfully.",
                feeStructure = FeeStructureDto(structure)
            });
        }

        [Authorize(Roles = "Manager")]
        [HttpDelete("fee-structures/{id:int}")]
        public async Task<IActionResult> DeleteFeeStructure(int id)
        {
            var structure = await _db.FeeStructures.FindAsync(id);
            if (structure == null)
                return NotFound(new { message = $"Fee structure #{id} not found." });

            _db.FeeStructures.Remove(structure);
            await _db.SaveChangesAsync();
            return Ok(new { message = $"Fee structure '{structure.Name}' deleted successfully." });
        }

        private async Task<(Course? Course, Intake? Intake, IActionResult? Error)>
            ValidateFeeStructureAsync(FeeStructureRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Name))
                return (null, null, BadRequest(new { message = "Fee structure name is required." }));
            if (request.Items == null || request.Items.Count == 0)
                return (null, null, BadRequest(new { message = "A fee structure must have at least one fee item." }));
            foreach (var item in request.Items)
            {
                if (string.IsNullOrWhiteSpace(item.ItemName))
                    return (null, null, BadRequest(new { message = "Every fee item must have a name." }));
                if (item.Amount < 0)
                    return (null, null, BadRequest(new
                    {
                        message = $"Fee item '{item.ItemName.Trim()}' has a negative amount; amounts must be zero or more."
                    }));
                if (item.Amount != Math.Round(item.Amount, 2))
                    return (null, null, BadRequest(new
                    {
                        message = $"Fee item '{item.ItemName.Trim()}' amount must have at most two decimal places."
                    }));
            }

            var course = await _db.Courses.FindAsync(request.CourseId);
            if (course == null)
                return (null, null, NotFound(new { message = $"Course #{request.CourseId} not found." }));

            Intake? intake = null;
            if (request.IntakeId.HasValue)
            {
                intake = await _db.Intakes.FindAsync(request.IntakeId.Value);
                if (intake == null)
                    return (null, null, NotFound(new { message = $"Intake #{request.IntakeId.Value} not found." }));
            }

            return (course, intake, null);
        }

        private async Task<FeeStructure?> LoadFeeStructureAsync(int id)
        {
            return await _db.FeeStructures
                .Include(f => f.Course)
                .Include(f => f.Intake)
                .Include(f => f.Items)
                .FirstOrDefaultAsync(f => f.Id == id);
        }

        private static string FeeItemName(Course? course, string itemName)
        {
            var name = itemName.Trim();
            return string.Equals(course?.Code, "DIP-ICT", StringComparison.OrdinalIgnoreCase)
                ? StageFeeSchedule.NormalizeDiplomaItemName(name)
                : name;
        }

        private static object FeeStructureDto(FeeStructure f) => new
        {
            f.Id,
            f.CourseId,
            CourseName = f.Course?.Name ?? string.Empty,
            f.IntakeId,
            IntakeName = f.Intake?.Name ?? string.Empty,
            f.Name,
            Items = f.Items
                .OrderBy(i => i.SequenceOrder)
                .ThenBy(i => i.Id)
                .Select(i => new
                {
                    i.Id,
                    ItemName = FeeItemName(f.Course, i.ItemName),
                    i.Amount,
                    i.SequenceOrder,
                    i.DueMonth
                })
                .ToList()
        };
    }
}
