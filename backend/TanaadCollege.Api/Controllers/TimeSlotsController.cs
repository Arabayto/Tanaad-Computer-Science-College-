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

namespace TanaadCollege.Api.Controllers
{
    [Authorize]
    [ApiController]
    [Route("api/timeslots")]
    public class TimeSlotsController : ControllerBase
    {
        private static readonly string[] AllowedSessionTypes =
            { "Morning", "Afternoon", "Evening" };

        private readonly TanaadDbContext _db;

        public TimeSlotsController(TanaadDbContext db)
        {
            _db = db;
        }

        [HttpGet]
        public async Task<IActionResult> GetTimeSlots()
        {
            var slots = await _db.TimeSlots
                .AsNoTracking()
                .OrderBy(t => t.StartTime)
                .ThenBy(t => t.EndTime)
                .ThenBy(t => t.Name)
                .Select(t => new TimeSlotRow
                {
                    Id = t.Id,
                    Name = t.Name,
                    StartTime = t.StartTime,
                    EndTime = t.EndTime,
                    SessionType = t.SessionType,
                    IsActive = t.IsActive
                })
                .ToListAsync();

            var counts = await _db.ClassSchedules
                .AsNoTracking()
                .GroupBy(s => s.TimeSlotId)
                .Select(g => new { TimeSlotId = g.Key, Count = g.Count() })
                .ToListAsync();
            var countBySlot = counts.ToDictionary(c => c.TimeSlotId, c => c.Count);
            foreach (var slot in slots)
            {
                slot.ScheduledClassesCount =
                    countBySlot.TryGetValue(slot.Id, out var count) ? count : 0;
            }

            return Ok(slots.Select(MapTimeSlot).ToList());
        }

        [HttpGet("{id}")]
        public async Task<IActionResult> GetTimeSlotById(int id)
        {
            var slot = await BuildTimeSlotDtoAsync(id);
            if (slot == null)
                return NotFound(new { message = $"Time slot #{id} not found." });

            return Ok(slot);
        }

        [Authorize(Roles = "Manager")]
        [HttpPost]
        public async Task<IActionResult> CreateTimeSlot([FromBody] CreateTimeSlotRequest request)
        {
            if (request == null)
                return BadRequest(new { message = "Time slot details are required." });

            var (input, error) = ValidateTimeSlot(request);
            if (error != null || input == null)
                return BadRequest(new { message = error ?? "Invalid time slot details." });

            if (input.IsActive &&
                await ActiveDuplicateExistsAsync(input.StartTime, input.EndTime, null))
            {
                return Conflict(new
                {
                    message = $"An active time slot already exists for {Format(input.StartTime)} - {Format(input.EndTime)}."
                });
            }

            var slot = new TimeSlot
            {
                Name = input.Name,
                StartTime = input.StartTime,
                EndTime = input.EndTime,
                SessionType = input.SessionType,
                IsActive = input.IsActive
            };

            _db.TimeSlots.Add(slot);
            await _db.SaveChangesAsync();

            var created = await BuildTimeSlotDtoAsync(slot.Id);
            return CreatedAtAction(nameof(GetTimeSlotById), new { id = slot.Id }, created);
        }

        [Authorize(Roles = "Manager")]
        [HttpPut("{id}")]
        public async Task<IActionResult> UpdateTimeSlot(
            int id,
            [FromBody] CreateTimeSlotRequest request)
        {
            if (request == null)
                return BadRequest(new { message = "Time slot details are required." });

            var slot = await _db.TimeSlots.FirstOrDefaultAsync(t => t.Id == id);
            if (slot == null)
                return NotFound(new { message = $"Time slot #{id} not found." });

            var (input, error) = ValidateTimeSlot(request);
            if (error != null || input == null)
                return BadRequest(new { message = error ?? "Invalid time slot details." });

            if (input.IsActive &&
                await ActiveDuplicateExistsAsync(input.StartTime, input.EndTime, id))
            {
                return Conflict(new
                {
                    message = $"An active time slot already exists for {Format(input.StartTime)} - {Format(input.EndTime)}."
                });
            }

            slot.Name = input.Name;
            slot.StartTime = input.StartTime;
            slot.EndTime = input.EndTime;
            slot.SessionType = input.SessionType;
            slot.IsActive = input.IsActive;

            await _db.SaveChangesAsync();
            return Ok(await BuildTimeSlotDtoAsync(id));
        }

        [Authorize(Roles = "Manager")]
        [HttpDelete("{id}")]
        public async Task<IActionResult> DeleteTimeSlot(int id)
        {
            var slot = await _db.TimeSlots.FirstOrDefaultAsync(t => t.Id == id);
            if (slot == null)
                return NotFound(new { message = $"Time slot #{id} not found." });

            if (await _db.ClassSchedules.AnyAsync(s => s.TimeSlotId == id))
            {
                return Conflict(new
                {
                    message = $"Time slot '{slot.Name}' cannot be deleted because schedules reference it. Deactivate it instead."
                });
            }

            _db.TimeSlots.Remove(slot);
            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                _db.ChangeTracker.Clear();
                return Conflict(new
                {
                    message = $"Time slot '{slot.Name}' cannot be deleted because related records exist. Deactivate it instead."
                });
            }

            return Ok(new { message = $"Time slot '{slot.Name}' deleted successfully." });
        }

        private async Task<object?> BuildTimeSlotDtoAsync(int id)
        {
            var row = await _db.TimeSlots
                .AsNoTracking()
                .Where(t => t.Id == id)
                .Select(t => new TimeSlotRow
                {
                    Id = t.Id,
                    Name = t.Name,
                    StartTime = t.StartTime,
                    EndTime = t.EndTime,
                    SessionType = t.SessionType,
                    IsActive = t.IsActive
                })
                .FirstOrDefaultAsync();

            if (row == null) return null;

            row.ScheduledClassesCount = await _db.ClassSchedules
                .AsNoTracking()
                .CountAsync(s => s.TimeSlotId == id);
            return MapTimeSlot(row);
        }

        private async Task<bool> ActiveDuplicateExistsAsync(
            TimeSpan startTime,
            TimeSpan endTime,
            int? excludeId)
        {
            return await _db.TimeSlots.AsNoTracking().AnyAsync(t =>
                t.IsActive &&
                (!excludeId.HasValue || t.Id != excludeId.Value) &&
                t.StartTime == startTime &&
                t.EndTime == endTime);
        }

        private static (ValidatedTimeSlotInput? Input, string? Error) ValidateTimeSlot(
            CreateTimeSlotRequest request)
        {
            if (!TryParseTime(request.StartTime, out var startTime))
                return (null, "Start time must use HH:mm format.");
            if (!TryParseTime(request.EndTime, out var endTime))
                return (null, "End time must use HH:mm format.");
            if (endTime <= startTime)
                return (null, "End time must be after start time.");

            var sessionText = (request.SessionType ?? "").Trim();
            var sessionType = sessionText.Length == 0
                ? DefaultSessionType(startTime)
                : Canonical(sessionText, AllowedSessionTypes);
            if (sessionType == null)
                return (null, "Session type must be Morning, Afternoon, or Evening.");

            var name = (request.Name ?? "").Trim();
            if (name.Length > 60)
                return (null, "Time slot name must be 60 characters or fewer.");
            if (name.Length == 0)
                name = $"{Format(startTime)} - {Format(endTime)}";

            return (new ValidatedTimeSlotInput(
                name,
                startTime,
                endTime,
                sessionType,
                request.IsActive), null);
        }

        private static bool TryParseTime(string? value, out TimeSpan result)
        {
            result = TimeSpan.Zero;
            var text = (value ?? "").Trim();
            var parts = text.Split(':');
            if (parts.Length != 2)
                return false;
            if (parts[0].Length < 1 || parts[0].Length > 2 ||
                parts[1].Length != 2)
            {
                return false;
            }
            if (!int.TryParse(parts[0], out var hour) ||
                !int.TryParse(parts[1], out var minute))
            {
                return false;
            }
            if (hour < 0 || hour > 23 || minute < 0 || minute > 59)
                return false;

            result = new TimeSpan(hour, minute, 0);
            return true;
        }

        private static string DefaultSessionType(TimeSpan startTime)
        {
            if (startTime.Hours < 12) return "Morning";
            if (startTime.Hours < 17) return "Afternoon";
            return "Evening";
        }

        private static string Format(TimeSpan time)
        {
            return time.ToString(@"hh\:mm");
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

        private static object MapTimeSlot(TimeSlotRow row)
        {
            return new
            {
                row.Id,
                row.Name,
                StartTime = Format(row.StartTime),
                EndTime = Format(row.EndTime),
                row.SessionType,
                row.IsActive,
                row.ScheduledClassesCount
            };
        }

        private sealed record ValidatedTimeSlotInput(
            string Name,
            TimeSpan StartTime,
            TimeSpan EndTime,
            string SessionType,
            bool IsActive);

        private sealed class TimeSlotRow
        {
            public int Id { get; set; }
            public string Name { get; set; } = "";
            public TimeSpan StartTime { get; set; }
            public TimeSpan EndTime { get; set; }
            public string SessionType { get; set; } = "";
            public bool IsActive { get; set; }
            public int ScheduledClassesCount { get; set; }
        }
    }
}
