using Microsoft.AspNetCore.Authorization;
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
    public class RoomsController : ControllerBase
    {
        private readonly TanaadDbContext _db;

        public RoomsController(TanaadDbContext db)
        {
            _db = db;
        }

        [HttpGet]
        public async Task<IActionResult> GetRooms()
        {
            var rooms = await _db.Rooms
                .Include(r => r.ClassSchedules)
                .OrderBy(r => r.Name)
                .Select(r => new
                {
                    r.Id,
                    r.Name,
                    r.Capacity,
                    r.Status,
                    r.Notes,
                    ScheduledClassesCount = r.ClassSchedules.Count
                })
                .ToListAsync();

            return Ok(rooms);
        }

        [HttpPost]
        public async Task<IActionResult> CreateRoom([FromBody] CreateRoomRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Name))
                return BadRequest(new { message = "Room name is required." });

            var room = new Room
            {
                Name = request.Name.Trim(),
                Capacity = request.Capacity <= 0 ? 30 : request.Capacity,
                Status = string.IsNullOrWhiteSpace(request.Status) ? "Available" : request.Status,
                Notes = request.Notes ?? ""
            };

            _db.Rooms.Add(room);
            await _db.SaveChangesAsync();

            return Ok(room);
        }

        [HttpPut("{id}")]
        public async Task<IActionResult> UpdateRoom(int id, [FromBody] CreateRoomRequest request)
        {
            var room = await _db.Rooms.FindAsync(id);
            if (room == null) return NotFound();

            room.Name = request.Name.Trim();
            room.Capacity = request.Capacity;
            room.Status = request.Status;
            room.Notes = request.Notes ?? room.Notes;

            await _db.SaveChangesAsync();
            return Ok(room);
        }
    }

    [Authorize]
    [ApiController]
    [Route("api/[controller]")]
    public class InstructorsController : ControllerBase
    {
        private readonly TanaadDbContext _db;

        public InstructorsController(TanaadDbContext db)
        {
            _db = db;
        }

        [HttpGet]
        public async Task<IActionResult> GetInstructors()
        {
            var instructors = await _db.Instructors
                .Include(i => i.ClassSchedules)
                .OrderBy(i => i.Name)
                .Select(i => new
                {
                    i.Id,
                    i.Name,
                    i.Phone,
                    i.Email,
                    i.Specialization,
                    i.Status,
                    i.Notes,
                    ScheduledClassesCount = i.ClassSchedules.Count
                })
                .ToListAsync();

            return Ok(instructors);
        }

        [HttpPost]
        public async Task<IActionResult> CreateInstructor([FromBody] CreateInstructorRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Name))
                return BadRequest(new { message = "Instructor name is required." });

            var inst = new Instructor
            {
                Name = request.Name.Trim(),
                Phone = request.Phone ?? "",
                Email = request.Email ?? "",
                Specialization = request.Specialization ?? "",
                Status = string.IsNullOrWhiteSpace(request.Status) ? "Active" : request.Status,
                Notes = request.Notes ?? ""
            };

            _db.Instructors.Add(inst);
            await _db.SaveChangesAsync();

            return Ok(inst);
        }

        [HttpPut("{id}")]
        public async Task<IActionResult> UpdateInstructor(int id, [FromBody] CreateInstructorRequest request)
        {
            var inst = await _db.Instructors.FindAsync(id);
            if (inst == null) return NotFound();

            inst.Name = request.Name.Trim();
            inst.Phone = request.Phone ?? inst.Phone;
            inst.Email = request.Email ?? inst.Email;
            inst.Specialization = request.Specialization ?? inst.Specialization;
            inst.Status = request.Status ?? inst.Status;
            inst.Notes = request.Notes ?? inst.Notes;

            await _db.SaveChangesAsync();
            return Ok(inst);
        }
    }
}

