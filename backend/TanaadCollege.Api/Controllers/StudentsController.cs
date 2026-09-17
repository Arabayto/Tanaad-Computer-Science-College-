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
    [Route("api/[controller]")]
    public class StudentsController : ControllerBase
    {
        private readonly TanaadDbContext _db;

        public StudentsController(TanaadDbContext db)
        {
            _db = db;
        }

        [HttpGet]
        public async Task<IActionResult> GetStudents(
            [FromQuery] string? search,
            [FromQuery] string? status,
            [FromQuery] int? intakeId,
            [FromQuery] int? courseId)
        {
            var query = _db.Students
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.Course)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.Intake)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.Payments)
                .AsQueryable();

            if (!string.IsNullOrWhiteSpace(search))
            {
                string term = search.Trim().ToLower();
                query = query.Where(s => 
                    s.StudentId.ToLower().Contains(term) ||
                    s.FullName.ToLower().Contains(term) ||
                    s.Phone.ToLower().Contains(term) ||
                    s.Email.ToLower().Contains(term));
            }

            if (!string.IsNullOrWhiteSpace(status))
            {
                query = query.Where(s => s.Status.ToLower() == status.Trim().ToLower());
            }

            if (intakeId.HasValue)
            {
                query = query.Where(s => s.Enrollments.Any(e => e.IntakeId == intakeId.Value));
            }

            if (courseId.HasValue)
            {
                query = query.Where(s => s.Enrollments.Any(e => e.CourseId == courseId.Value));
            }

            var students = await query
                .OrderByDescending(s => s.RegistrationDate)
                .Select(s => new
                {
                    s.Id,
                    s.StudentId,
                    s.FullName,
                    s.Gender,
                    s.DateOfBirth,
                    s.Phone,
                    s.Email,
                    s.Address,
                    s.City,
                    s.RegistrationDate,
                    s.Status,
                    s.PhotoUrl,
                    s.Notes,
                    ActiveEnrollmentsCount = s.Enrollments.Count(e => e.Status == "Active"),
                    TotalEnrollmentsCount = s.Enrollments.Count,
                    TotalFeesExpected = s.Enrollments.Sum(e => e.TotalExpectedAmount),
                    TotalFeesPaid = s.Enrollments.SelectMany(e => e.Payments).Sum(p => p.Amount),
                    RemainingBalance = s.Enrollments.Sum(e => e.TotalExpectedAmount) - s.Enrollments.SelectMany(e => e.Payments).Sum(p => p.Amount),
                    LatestCourse = s.Enrollments.OrderByDescending(e => e.StartDate).Select(e => e.Course != null ? e.Course.Name : "").FirstOrDefault(),
                    LatestIntake = s.Enrollments.OrderByDescending(e => e.StartDate).Select(e => e.Intake != null ? e.Intake.Name : "").FirstOrDefault()
                })
                .ToListAsync();

            return Ok(students);
        }

        [HttpGet("{id}")]
        public async Task<IActionResult> GetStudentById(int id)
        {
            var s = await _db.Students
                .Include(st => st.Enrollments)
                    .ThenInclude(e => e.Course)
                .Include(st => st.Enrollments)
                    .ThenInclude(e => e.Intake)
                .Include(st => st.Enrollments)
                    .ThenInclude(e => e.Payments)
                .Include(st => st.Enrollments)
                    .ThenInclude(e => e.PrimarySection)
                .FirstOrDefaultAsync(st => st.Id == id);

            if (s == null) return NotFound(new { message = $"Student with ID #{id} not found." });

            return Ok(s);
        }

        [HttpGet("{id}/profile")]
        public async Task<IActionResult> GetStudentProfile(int id)
        {
            var student = await _db.Students
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.Course)
                        .ThenInclude(c => c!.Category)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.Intake)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.PrimarySection)
                        .ThenInclude(sec => sec!.Room)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.PrimarySection)
                        .ThenInclude(sec => sec!.Instructor)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.PrimarySection)
                        .ThenInclude(sec => sec!.Schedules)
                            .ThenInclude(sch => sch.TimeSlot)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.EnrollmentSections)
                        .ThenInclude(es => es.ClassSection)
                            .ThenInclude(cs => cs!.Schedules)
                                .ThenInclude(sch => sch.TimeSlot)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.Payments)
                .Include(s => s.ExamResults)
                    .ThenInclude(r => r.Exam)
                        .ThenInclude(ex => ex!.Module)
                .Include(s => s.Certificates)
                    .ThenInclude(c => c.Course)
                .FirstOrDefaultAsync(s => s.Id == id);

            if (student == null) return NotFound(new { message = $"Student #{id} not found." });

            var lifetimeEnrollments = student.Enrollments
                .OrderByDescending(e => e.StartDate)
                .Select(e =>
                {
                    decimal totalPaid = e.Payments.Sum(p => p.Amount);
                    decimal balance = Math.Max(0, e.TotalExpectedAmount - totalPaid);

                    // Collect all active section schedules
                    var schedules = new List<object>();
                    if (e.PrimarySection?.Schedules != null)
                    {
                        foreach (var sc in e.PrimarySection.Schedules)
                        {
                            schedules.Add(new
                            {
                                sc.DayOfWeek,
                                TimeSlot = sc.TimeSlot?.Name ?? "",
                                Room = sc.Room?.Name ?? e.PrimarySection.Room?.Name ?? "",
                                Instructor = sc.Instructor?.Name ?? e.PrimarySection.Instructor?.Name ?? "",
                                Section = e.PrimarySection.SectionName
                            });
                        }
                    }

                    return new
                    {
                        e.Id,
                        CourseId = e.CourseId,
                        CourseName = e.Course?.Name ?? "",
                        CategoryName = e.Course?.Category?.Name ?? "",
                        IntakeId = e.IntakeId,
                        IntakeName = e.Intake?.Name ?? "",
                        PrimarySectionName = e.PrimarySection?.SectionName ?? "Unassigned",
                        e.ScheduleType,
                        e.StartDate,
                        e.ExpectedEndDate,
                        e.TuitionFee,
                        e.Discount,
                        e.CertificateFee,
                        e.TotalExpectedAmount,
                        TotalPaid = totalPaid,
                        RemainingBalance = balance,
                        PaymentStatus = totalPaid >= e.TotalExpectedAmount ? "Paid" : (totalPaid > 0 ? "Partial" : "Unpaid"),
                        e.Status,
                        Schedules = schedules,
                        Payments = e.Payments.OrderByDescending(p => p.PaymentDate).Select(p => new
                        {
                            p.Id,
                            p.ReceiptNumber,
                            p.Amount,
                            p.PaymentDate,
                            p.PaymentMethod,
                            p.RecordedBy,
                            p.Notes
                        }).ToList()
                    };
                }).ToList();

            var examHistory = student.ExamResults
                .OrderByDescending(r => r.GradedAt)
                .Select(r => new
                {
                    r.Id,
                    r.ExamId,
                    ExamTitle = r.Exam?.Title ?? "",
                    ModuleName = r.Exam?.Module?.Name ?? "",
                    r.MarksObtained,
                    r.MaxMarks,
                    r.Percentage,
                    r.Grade,
                    r.IsPass,
                    r.Remarks,
                    r.GradedAt
                }).ToList();

            var certificates = student.Certificates
                .OrderByDescending(c => c.IssueDate)
                .Select(c => new
                {
                    c.Id,
                    c.CertificateNumber,
                    CourseName = c.Course?.Name ?? "",
                    c.IssueDate,
                    c.Classification,
                    c.CertificateFeePaid,
                    c.Notes
                }).ToList();

            decimal grandTotalExpected = student.Enrollments.Sum(e => e.TotalExpectedAmount);
            decimal grandTotalPaid = student.Enrollments.SelectMany(e => e.Payments).Sum(p => p.Amount);
            decimal grandRemainingBalance = Math.Max(0, grandTotalExpected - grandTotalPaid);

            return Ok(new
            {
                Student = new
                {
                    student.Id,
                    student.StudentId,
                    student.FullName,
                    student.Gender,
                    student.DateOfBirth,
                    student.Phone,
                    student.Email,
                    student.Address,
                    student.City,
                    student.RegistrationDate,
                    student.Status,
                    student.PhotoUrl,
                    student.Notes
                },
                FinancialSummary = new
                {
                    TotalExpected = grandTotalExpected,
                    TotalPaid = grandTotalPaid,
                    RemainingBalance = grandRemainingBalance,
                    Status = grandTotalPaid >= grandTotalExpected ? "Paid" : (grandTotalPaid > 0 ? "Partial" : "Unpaid")
                },
                Enrollments = lifetimeEnrollments,
                ExamResults = examHistory,
                Certificates = certificates
            });
        }

        [HttpPost]
        public async Task<IActionResult> CreateStudent([FromBody] CreateStudentRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.FullName))
            {
                return BadRequest(new { message = "Full name is required." });
            }

            // Generate unique permanent student ID if not provided
            string studentCode = request.StudentId?.Trim() ?? "";
            if (string.IsNullOrWhiteSpace(studentCode))
            {
                int nextNum = await _db.Students.CountAsync() + 101;
                studentCode = $"TC-{nextNum:D6}";
                while (await _db.Students.AnyAsync(s => s.StudentId == studentCode))
                {
                    nextNum++;
                    studentCode = $"TC-{nextNum:D6}";
                }
            }
            else
            {
                if (await _db.Students.AnyAsync(s => s.StudentId.ToLower() == studentCode.ToLower()))
                {
                    return BadRequest(new { message = $"Student ID '{studentCode}' already exists." });
                }
            }

            var student = new Student
            {
                StudentId = studentCode,
                FullName = request.FullName.Trim(),
                Gender = request.Gender ?? "Male",
                DateOfBirth = request.DateOfBirth,
                Phone = request.Phone ?? "",
                Email = request.Email ?? "",
                Address = request.Address ?? "",
                City = string.IsNullOrWhiteSpace(request.City) ? "Mogadishu" : request.City,
                PhotoUrl = request.PhotoUrl ?? "",
                Notes = request.Notes ?? "",
                Status = "Active",
                RegistrationDate = DateTime.UtcNow,
                CreatedAt = DateTime.UtcNow
            };

            _db.Students.Add(student);
            await _db.SaveChangesAsync();

            return CreatedAtAction(nameof(GetStudentById), new { id = student.Id }, student);
        }

        [HttpPut("{id}")]
        public async Task<IActionResult> UpdateStudent(int id, [FromBody] CreateStudentRequest request)
        {
            var student = await _db.Students.FindAsync(id);
            if (student == null) return NotFound(new { message = $"Student #{id} not found." });

            student.FullName = request.FullName.Trim();
            student.Gender = request.Gender ?? student.Gender;
            student.DateOfBirth = request.DateOfBirth ?? student.DateOfBirth;
            student.Phone = request.Phone ?? student.Phone;
            student.Email = request.Email ?? student.Email;
            student.Address = request.Address ?? student.Address;
            student.City = request.City ?? student.City;
            student.PhotoUrl = request.PhotoUrl ?? student.PhotoUrl;
            student.Notes = request.Notes ?? student.Notes;

            await _db.SaveChangesAsync();
            return Ok(student);
        }

        [HttpDelete("{id}")]
        public async Task<IActionResult> DeleteStudent(int id)
        {
            var student = await _db.Students
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.Payments)
                .Include(s => s.ExamResults)
                .Include(s => s.Certificates)
                .FirstOrDefaultAsync(s => s.Id == id);

            if (student == null) return NotFound(new { message = $"Student #{id} not found." });

            foreach (var enr in student.Enrollments)
            {
                if (enr.Payments != null && enr.Payments.Any())
                {
                    _db.Payments.RemoveRange(enr.Payments);
                }
            }
            if (student.Enrollments != null && student.Enrollments.Any())
            {
                _db.Enrollments.RemoveRange(student.Enrollments);
            }
            if (student.ExamResults != null && student.ExamResults.Any())
            {
                _db.ExamResults.RemoveRange(student.ExamResults);
            }
            if (student.Certificates != null && student.Certificates.Any())
            {
                _db.Certificates.RemoveRange(student.Certificates);
            }

            _db.Students.Remove(student);
            await _db.SaveChangesAsync();

            return Ok(new { message = $"Student '{student.FullName}' ({student.StudentId}) was deleted successfully." });
        }
    }
}

