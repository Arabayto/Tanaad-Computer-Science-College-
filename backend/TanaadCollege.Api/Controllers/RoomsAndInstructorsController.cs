using Microsoft.AspNetCore.Authorization;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Mail;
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
    public class RoomsController : ControllerBase
    {
        private static readonly string[] AllowedStatuses =
            { "Available", "Maintenance", "Unavailable" };

        private readonly TanaadDbContext _db;

        public RoomsController(TanaadDbContext db)
        {
            _db = db;
        }

        [HttpGet]
        public async Task<IActionResult> GetRooms()
        {
            var rooms = await _db.Rooms
                .AsNoTracking()
                .OrderBy(r => r.Name)
                .Select(r => new RoomRow
                {
                    Id = r.Id,
                    Name = r.Name,
                    Capacity = r.Capacity,
                    Status = r.Status,
                    Notes = r.Notes,
                    CreatedAt = r.CreatedAt
                })
                .ToListAsync();

            var counts = await LoadEffectiveScheduleCountsAsync();
            return Ok(rooms.Select(room => MapRoom(
                room,
                counts.TryGetValue(room.Id, out var count) ? count : 0)).ToList());
        }

        [HttpGet("{id}")]
        public async Task<IActionResult> GetRoomById(int id)
        {
            var room = await BuildRoomDtoAsync(id);
            if (room == null)
                return NotFound(new { message = $"Room #{id} not found." });

            return Ok(room);
        }

        [Authorize(Roles = "Manager")]
        [HttpPost]
        public async Task<IActionResult> CreateRoom([FromBody] CreateRoomRequest request)
        {
            if (request == null)
                return BadRequest(new { message = "Room details are required." });

            var (input, error) = ValidateRoom(request);
            if (error != null || input == null)
                return BadRequest(new { message = error ?? "Invalid room details." });

            if (await RoomNameExistsAsync(input.Name, null))
                return Conflict(new { message = $"Room '{input.Name}' already exists." });

            var room = new Room
            {
                Name = input.Name,
                Capacity = input.Capacity,
                Status = input.Status,
                Notes = input.Notes,
                CreatedAt = DateTime.UtcNow
            };

            _db.Rooms.Add(room);
            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                _db.ChangeTracker.Clear();
                if (await RoomNameExistsAsync(input.Name, null))
                    return Conflict(new { message = $"Room '{input.Name}' already exists." });
                throw;
            }

            var created = await BuildRoomDtoAsync(room.Id);
            return CreatedAtAction(nameof(GetRoomById), new { id = room.Id }, created);
        }

        [Authorize(Roles = "Manager")]
        [HttpPut("{id}")]
        public async Task<IActionResult> UpdateRoom(int id, [FromBody] CreateRoomRequest request)
        {
            if (request == null)
                return BadRequest(new { message = "Room details are required." });

            var room = await _db.Rooms.FirstOrDefaultAsync(r => r.Id == id);
            if (room == null)
                return NotFound(new { message = $"Room #{id} not found." });

            var (input, error) = ValidateRoom(request);
            if (error != null || input == null)
                return BadRequest(new { message = error ?? "Invalid room details." });

            if (await RoomNameExistsAsync(input.Name, id))
                return Conflict(new { message = $"Room '{input.Name}' already exists." });

            room.Name = input.Name;
            room.Capacity = input.Capacity;
            room.Status = input.Status;
            room.Notes = input.Notes;

            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                _db.ChangeTracker.Clear();
                if (await RoomNameExistsAsync(input.Name, id))
                    return Conflict(new { message = $"Room '{input.Name}' already exists." });
                throw;
            }

            return Ok(await BuildRoomDtoAsync(id));
        }

        [Authorize(Roles = "Manager")]
        [HttpDelete("{id}")]
        public async Task<IActionResult> DeleteRoom(int id)
        {
            var room = await _db.Rooms.FirstOrDefaultAsync(r => r.Id == id);
            if (room == null)
                return NotFound(new { message = $"Room #{id} not found." });

            var referenced =
                await _db.ClassSections.AnyAsync(cs => cs.RoomId == id) ||
                await _db.ClassSchedules.AnyAsync(s => s.RoomId == id);
            if (referenced)
            {
                return Conflict(new
                {
                    message = $"Room '{room.Name}' cannot be deleted because class sections or schedules reference it. Set its status to Unavailable instead."
                });
            }

            _db.Rooms.Remove(room);
            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                _db.ChangeTracker.Clear();
                return Conflict(new
                {
                    message = $"Room '{room.Name}' cannot be deleted because related records exist. Set its status to Unavailable instead."
                });
            }

            return Ok(new { message = $"Room '{room.Name}' deleted successfully." });
        }

        private async Task<object?> BuildRoomDtoAsync(int id)
        {
            var room = await _db.Rooms
                .AsNoTracking()
                .Where(r => r.Id == id)
                .Select(r => new RoomRow
                {
                    Id = r.Id,
                    Name = r.Name,
                    Capacity = r.Capacity,
                    Status = r.Status,
                    Notes = r.Notes,
                    CreatedAt = r.CreatedAt
                })
                .FirstOrDefaultAsync();

            if (room == null) return null;

            var count = await _db.ClassSchedules
                .AsNoTracking()
                .CountAsync(s =>
                    s.RoomId == id ||
                    (s.RoomId == null &&
                     s.ClassSection != null &&
                     s.ClassSection.RoomId == id));

            return MapRoom(room, count);
        }

        private async Task<Dictionary<int, int>> LoadEffectiveScheduleCountsAsync()
        {
            var schedules = await _db.ClassSchedules
                .AsNoTracking()
                .Select(s => new
                {
                    s.RoomId,
                    SectionRoomId = s.ClassSection != null ? s.ClassSection.RoomId : null
                })
                .ToListAsync();

            return schedules
                .Select(s => s.RoomId ?? s.SectionRoomId)
                .Where(roomId => roomId.HasValue)
                .GroupBy(roomId => roomId!.Value)
                .ToDictionary(g => g.Key, g => g.Count());
        }

        private async Task<bool> RoomNameExistsAsync(string name, int? excludeId)
        {
            var normalized = name.Trim().ToLower();
            return await _db.Rooms.AsNoTracking().AnyAsync(r =>
                (!excludeId.HasValue || r.Id != excludeId.Value) &&
                r.Name.ToLower() == normalized);
        }

        private static (ValidatedRoomInput? Input, string? Error) ValidateRoom(
            CreateRoomRequest request)
        {
            var name = (request.Name ?? "").Trim();
            if (name.Length == 0)
                return (null, "Room name is required.");
            if (name.Length > 60)
                return (null, "Room name must be 60 characters or fewer.");
            if (request.Capacity < 1 || request.Capacity > 10000)
                return (null, "Room capacity must be between 1 and 10000.");

            var statusText = (request.Status ?? "").Trim();
            var status = statusText.Length == 0
                ? "Available"
                : Canonical(statusText, AllowedStatuses);
            if (status == null)
                return (null, "Room status must be Available, Maintenance, or Unavailable.");

            return (new ValidatedRoomInput(
                name,
                request.Capacity,
                status,
                (request.Notes ?? "").Trim()), null);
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

        private static object MapRoom(RoomRow row, int scheduledClassesCount)
        {
            return new
            {
                row.Id,
                row.Name,
                row.Capacity,
                row.Status,
                row.Notes,
                ScheduledClassesCount = scheduledClassesCount,
                row.CreatedAt
            };
        }

        private sealed record ValidatedRoomInput(
            string Name,
            int Capacity,
            string Status,
            string Notes);

        private sealed class RoomRow
        {
            public int Id { get; set; }
            public string Name { get; set; } = "";
            public int Capacity { get; set; }
            public string Status { get; set; } = "";
            public string Notes { get; set; } = "";
            public DateTime CreatedAt { get; set; }
        }
    }

    [Authorize]
    [ApiController]
    [Route("api/[controller]")]
    public class InstructorsController : ControllerBase
    {
        private static readonly string[] AllowedStatuses = { "Active", "Inactive" };

        private readonly TanaadDbContext _db;

        public InstructorsController(TanaadDbContext db)
        {
            _db = db;
        }

        [HttpGet]
        public async Task<IActionResult> GetInstructors()
        {
            var instructors = await _db.Instructors
                .AsNoTracking()
                .OrderBy(i => i.Name)
                .Select(i => new InstructorRow
                {
                    Id = i.Id,
                    Name = i.Name,
                    Phone = i.Phone,
                    Email = i.Email,
                    Specialization = i.Specialization,
                    Status = i.Status,
                    Notes = i.Notes,
                    CreatedAt = i.CreatedAt
                })
                .ToListAsync();

            var counts = await LoadEffectiveScheduleCountsAsync();
            return Ok(instructors.Select(instructor => MapInstructor(
                instructor,
                counts.TryGetValue(instructor.Id, out var count) ? count : 0)).ToList());
        }

        [HttpGet("{id}")]
        public async Task<IActionResult> GetInstructorById(int id)
        {
            var instructor = await BuildInstructorDtoAsync(id);
            if (instructor == null)
                return NotFound(new { message = $"Instructor #{id} not found." });

            return Ok(instructor);
        }

        [Authorize(Roles = "Manager")]
        [HttpPost]
        public async Task<IActionResult> CreateInstructor(
            [FromBody] CreateInstructorRequest request)
        {
            if (request == null)
                return BadRequest(new { message = "Instructor details are required." });

            var (input, error) = ValidateInstructor(request);
            if (error != null || input == null)
                return BadRequest(new { message = error ?? "Invalid instructor details." });

            var instructor = new Instructor
            {
                Name = input.Name,
                Phone = input.Phone,
                Email = input.Email,
                Specialization = input.Specialization,
                Status = input.Status,
                Notes = input.Notes,
                CreatedAt = DateTime.UtcNow
            };

            _db.Instructors.Add(instructor);
            await _db.SaveChangesAsync();

            var created = await BuildInstructorDtoAsync(instructor.Id);
            return CreatedAtAction(
                nameof(GetInstructorById),
                new { id = instructor.Id },
                created);
        }

        [Authorize(Roles = "Manager")]
        [HttpPut("{id}")]
        public async Task<IActionResult> UpdateInstructor(
            int id,
            [FromBody] CreateInstructorRequest request)
        {
            if (request == null)
                return BadRequest(new { message = "Instructor details are required." });

            var instructor = await _db.Instructors.FirstOrDefaultAsync(i => i.Id == id);
            if (instructor == null)
                return NotFound(new { message = $"Instructor #{id} not found." });

            var (input, error) = ValidateInstructor(request);
            if (error != null || input == null)
                return BadRequest(new { message = error ?? "Invalid instructor details." });

            instructor.Name = input.Name;
            instructor.Phone = input.Phone;
            instructor.Email = input.Email;
            instructor.Specialization = input.Specialization;
            instructor.Status = input.Status;
            instructor.Notes = input.Notes;

            await _db.SaveChangesAsync();
            return Ok(await BuildInstructorDtoAsync(id));
        }

        [Authorize(Roles = "Manager")]
        [HttpDelete("{id}")]
        public async Task<IActionResult> DeleteInstructor(int id)
        {
            var instructor = await _db.Instructors.FirstOrDefaultAsync(i => i.Id == id);
            if (instructor == null)
                return NotFound(new { message = $"Instructor #{id} not found." });

            var referenced =
                await _db.ClassSections.AnyAsync(cs => cs.InstructorId == id) ||
                await _db.ClassSchedules.AnyAsync(s => s.InstructorId == id);
            if (referenced)
            {
                return Conflict(new
                {
                    message = $"Instructor '{instructor.Name}' cannot be deleted because class sections or schedules reference them. Set their status to Inactive instead."
                });
            }

            _db.Instructors.Remove(instructor);
            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                _db.ChangeTracker.Clear();
                return Conflict(new
                {
                    message = $"Instructor '{instructor.Name}' cannot be deleted because related records exist. Set their status to Inactive instead."
                });
            }

            return Ok(new { message = $"Instructor '{instructor.Name}' deleted successfully." });
        }

        private async Task<object?> BuildInstructorDtoAsync(int id)
        {
            var instructor = await _db.Instructors
                .AsNoTracking()
                .Where(i => i.Id == id)
                .Select(i => new InstructorRow
                {
                    Id = i.Id,
                    Name = i.Name,
                    Phone = i.Phone,
                    Email = i.Email,
                    Specialization = i.Specialization,
                    Status = i.Status,
                    Notes = i.Notes,
                    CreatedAt = i.CreatedAt
                })
                .FirstOrDefaultAsync();

            if (instructor == null) return null;

            var count = await _db.ClassSchedules
                .AsNoTracking()
                .CountAsync(s =>
                    s.InstructorId == id ||
                    (s.InstructorId == null &&
                     s.ClassSection != null &&
                     s.ClassSection.InstructorId == id));

            return MapInstructor(instructor, count);
        }

        private async Task<Dictionary<int, int>> LoadEffectiveScheduleCountsAsync()
        {
            var schedules = await _db.ClassSchedules
                .AsNoTracking()
                .Select(s => new
                {
                    s.InstructorId,
                    SectionInstructorId = s.ClassSection != null
                        ? s.ClassSection.InstructorId
                        : null
                })
                .ToListAsync();

            return schedules
                .Select(s => s.InstructorId ?? s.SectionInstructorId)
                .Where(instructorId => instructorId.HasValue)
                .GroupBy(instructorId => instructorId!.Value)
                .ToDictionary(g => g.Key, g => g.Count());
        }

        private static (ValidatedInstructorInput? Input, string? Error) ValidateInstructor(
            CreateInstructorRequest request)
        {
            var name = (request.Name ?? "").Trim();
            if (name.Length == 0)
                return (null, "Instructor name is required.");
            if (name.Length > 120)
                return (null, "Instructor name must be 120 characters or fewer.");

            var phone = (request.Phone ?? "").Trim();
            if (phone.Length > 30)
                return (null, "Phone must be 30 characters or fewer.");

            var email = (request.Email ?? "").Trim();
            if (email.Length > 120)
                return (null, "Email must be 120 characters or fewer.");
            if (email.Length > 0 && !IsValidEmail(email))
                return (null, "Email address is not valid.");

            var specialization = (request.Specialization ?? "").Trim();
            if (specialization.Length > 120)
                return (null, "Specialization must be 120 characters or fewer.");

            var statusText = (request.Status ?? "").Trim();
            var status = statusText.Length == 0
                ? "Active"
                : Canonical(statusText, AllowedStatuses);
            if (status == null)
                return (null, "Instructor status must be Active or Inactive.");

            return (new ValidatedInstructorInput(
                name,
                phone,
                email,
                specialization,
                status,
                (request.Notes ?? "").Trim()), null);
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

        private static bool IsValidEmail(string email)
        {
            return MailAddress.TryCreate(email, out var parsed) &&
                   parsed != null &&
                   string.Equals(parsed.Address, email, StringComparison.OrdinalIgnoreCase);
        }

        private static object MapInstructor(InstructorRow row, int scheduledClassesCount)
        {
            return new
            {
                row.Id,
                row.Name,
                row.Phone,
                row.Email,
                row.Specialization,
                row.Status,
                row.Notes,
                ScheduledClassesCount = scheduledClassesCount,
                row.CreatedAt
            };
        }

        private sealed record ValidatedInstructorInput(
            string Name,
            string Phone,
            string Email,
            string Specialization,
            string Status,
            string Notes);

        private sealed class InstructorRow
        {
            public int Id { get; set; }
            public string Name { get; set; } = "";
            public string Phone { get; set; } = "";
            public string Email { get; set; } = "";
            public string Specialization { get; set; } = "";
            public string Status { get; set; } = "";
            public string Notes { get; set; } = "";
            public DateTime CreatedAt { get; set; }
        }
    }
}
