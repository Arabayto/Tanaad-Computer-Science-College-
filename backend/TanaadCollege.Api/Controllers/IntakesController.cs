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
    public class IntakesController : ControllerBase
    {
        private readonly TanaadDbContext _db;

        public IntakesController(TanaadDbContext db)
        {
            _db = db;
        }

        [HttpGet]
        public async Task<IActionResult> GetIntakes()
        {
            // Ensure monthly batches exist for each year if not already seeded
            if (!await _db.Intakes.AnyAsync(i => i.Code.StartsWith("BATCH-")))
            {
                await SeedMonthlyBatchesAsync(_db);
            }

            var intakes = await _db.Intakes
                .Include(i => i.Enrollments)
                    .ThenInclude(e => e.Payments)
                .Include(i => i.ClassSections)
                .OrderByDescending(i => i.StartDate)
                .ToListAsync();

            var result = intakes.Select(i => new
            {
                i.Id,
                i.Code,
                i.Name,
                Year = i.StartDate.Year,
                Month = i.StartDate.Month,
                i.StartDate,
                i.EndDate,
                i.RegistrationOpen,
                i.Notes,
                i.CreatedAt,
                TotalStudentsEnrolled = i.Enrollments.Count,
                ActiveStudents = i.Enrollments.Count(e => e.Status == "Active"),
                TotalSectionsCount = i.ClassSections.Count,
                TotalFeesExpected = i.Enrollments.Sum(e => e.TotalExpectedAmount),
                TotalFeesCollected = i.Enrollments.SelectMany(e => e.Payments).Sum(p => p.Amount),
                RemainingBalance = i.Enrollments.Sum(e => e.TotalExpectedAmount) - i.Enrollments.SelectMany(e => e.Payments).Sum(p => p.Amount)
            });

            return Ok(result);
        }

        private static async Task SeedMonthlyBatchesAsync(TanaadDbContext db)
        {
            var months = new[]
            {
                "January", "February", "March", "April", "May", "June",
                "July", "August", "September", "October", "November", "December"
            };

            var years = new[] { 2025, 2026, 2027 };
            var now = DateTime.UtcNow;

            foreach (var year in years)
            {
                for (int m = 1; m <= 12; m++)
                {
                    string monthName = months[m - 1];
                    string code = $"BATCH-{year}-{m:D2}";
                    string name = $"{monthName} {year} Batch";

                    if (!await db.Intakes.AnyAsync(i => i.Code == code))
                    {
                        var start = new DateTime(year, m, 1, 0, 0, 0, DateTimeKind.Utc);
                        var end = new DateTime(year, m, DateTime.DaysInMonth(year, m), 23, 59, 59, DateTimeKind.Utc);
                        bool isOpen = (year == now.Year && m == now.Month) || (year == now.Year && m == now.Month + 1);

                        db.Intakes.Add(new Intake
                        {
                            Code = code,
                            Name = name,
                            StartDate = start,
                            EndDate = end,
                            RegistrationOpen = isOpen,
                            Notes = $"Monthly intake batch for {monthName} {year}",
                            CreatedAt = DateTime.UtcNow
                        });
                    }
                }
            }

            await db.SaveChangesAsync();
        }

        [HttpGet("{id}")]
        public async Task<IActionResult> GetIntakeById(int id)
        {
            var i = await _db.Intakes
                .Include(it => it.Enrollments)
                    .ThenInclude(e => e.Student)
                .Include(it => it.Enrollments)
                    .ThenInclude(e => e.Course)
                .Include(it => it.Enrollments)
                    .ThenInclude(e => e.Payments)
                .Include(it => it.ClassSections)
                .FirstOrDefaultAsync(it => it.Id == id);

            if (i == null) return NotFound(new { message = $"Intake #{id} not found." });

            return Ok(new
            {
                i.Id,
                i.Code,
                i.Name,
                i.StartDate,
                i.EndDate,
                i.RegistrationOpen,
                i.Notes,
                i.CreatedAt,
                TotalStudents = i.Enrollments.Count,
                TotalRevenueExpected = i.Enrollments.Sum(e => e.TotalExpectedAmount),
                TotalRevenueCollected = i.Enrollments.SelectMany(e => e.Payments).Sum(p => p.Amount),
                OutstandingBalance = i.Enrollments.Sum(e => e.TotalExpectedAmount) - i.Enrollments.SelectMany(e => e.Payments).Sum(p => p.Amount),
                Students = i.Enrollments.Select(e => new
                {
                    e.StudentId,
                    StudentCode = e.Student?.StudentId ?? "",
                    StudentName = e.Student?.FullName ?? "",
                    CourseName = e.Course?.Name ?? "",
                    e.ScheduleType,
                    e.TotalExpectedAmount,
                    TotalPaid = e.Payments.Sum(p => p.Amount),
                    Remaining = Math.Max(0, e.TotalExpectedAmount - e.Payments.Sum(p => p.Amount)),
                    e.Status
                }).ToList()
            });
        }

        [HttpPost]
        public async Task<IActionResult> CreateIntake([FromBody] CreateIntakeRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Name))
                return BadRequest(new { message = "Intake name is required." });

            string code = string.IsNullOrWhiteSpace(request.Code) 
                ? $"INTAKE-{DateTime.UtcNow.Year}-{(await _db.Intakes.CountAsync() + 1):D2}" 
                : request.Code.Trim();

            if (await _db.Intakes.AnyAsync(i => i.Code.ToLower() == code.ToLower()))
            {
                return BadRequest(new { message = $"Intake code '{code}' already exists." });
            }

            var intake = new Intake
            {
                Code = code,
                Name = request.Name.Trim(),
                StartDate = request.StartDate == default ? DateTime.UtcNow : request.StartDate,
                EndDate = request.EndDate == default ? DateTime.UtcNow.AddMonths(3) : request.EndDate,
                RegistrationOpen = request.RegistrationOpen,
                Notes = request.Notes ?? "",
                CreatedAt = DateTime.UtcNow
            };

            _db.Intakes.Add(intake);
            await _db.SaveChangesAsync();

            return CreatedAtAction(nameof(GetIntakeById), new { id = intake.Id }, intake);
        }

        [HttpPut("{id}")]
        public async Task<IActionResult> UpdateIntake(int id, [FromBody] CreateIntakeRequest request)
        {
            var intake = await _db.Intakes.FindAsync(id);
            if (intake == null) return NotFound(new { message = $"Intake #{id} not found." });

            intake.Name = request.Name.Trim();
            intake.StartDate = request.StartDate;
            intake.EndDate = request.EndDate;
            intake.RegistrationOpen = request.RegistrationOpen;
            intake.Notes = request.Notes ?? intake.Notes;

            await _db.SaveChangesAsync();
            return Ok(intake);
        }

        [HttpDelete("{id}")]
        public async Task<IActionResult> DeleteIntake(int id)
        {
            var intake = await _db.Intakes.Include(i => i.Enrollments).FirstOrDefaultAsync(i => i.Id == id);
            if (intake == null) return NotFound(new { message = $"Intake #{id} not found." });

            if (intake.Enrollments.Any())
            {
                return BadRequest(new { message = $"Cannot delete intake '{intake.Name}' because it has {intake.Enrollments.Count} enrolled student(s)." });
            }

            _db.Intakes.Remove(intake);
            await _db.SaveChangesAsync();
            return Ok(new { message = $"Intake '{intake.Name}' deleted successfully." });
        }
    }
}

