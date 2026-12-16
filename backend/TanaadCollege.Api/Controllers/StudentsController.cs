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
        private static readonly string[] AllowedGenders = { "Male", "Female" };
        private static readonly string[] AllowedStatuses = { "Active", "Inactive", "Suspended", "Completed" };
        private static readonly string[] DayOrder =
            { "Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday" };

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
            var query = _db.Students.AsNoTracking().AsQueryable();

            if (!string.IsNullOrWhiteSpace(search))
            {
                var term = search.Trim().ToLower();
                query = query.Where(s =>
                    s.StudentId.ToLower().Contains(term) ||
                    s.FullName.ToLower().Contains(term) ||
                    s.Phone.ToLower().Contains(term));
            }

            if (!string.IsNullOrWhiteSpace(status))
            {
                var normalizedStatus = status.Trim().ToLower();
                query = query.Where(s => s.Status.ToLower() == normalizedStatus);
            }

            if (intakeId.HasValue)
            {
                query = query.Where(s => s.Enrollments.Any(e => e.IntakeId == intakeId.Value));
            }

            if (courseId.HasValue)
            {
                query = query.Where(s => s.Enrollments.Any(e => e.CourseId == courseId.Value));
            }

            var rows = await query
                .OrderByDescending(s => s.RegistrationDate)
                .ThenByDescending(s => s.Id)
                .Select(s => new StudentSummaryRow
                {
                    Id = s.Id,
                    StudentId = s.StudentId,
                    FullName = s.FullName,
                    Gender = s.Gender,
                    Phone = s.Phone,
                    City = s.City,
                    RegistrationDate = s.RegistrationDate,
                    Status = s.Status,
                    PhotoUrl = s.PhotoUrl,
                    CreatedAt = s.CreatedAt,
                    ActiveEnrollmentsCount = s.Enrollments.Count(e => e.Status == "Active"),
                    TotalEnrollmentsCount = s.Enrollments.Count,
                    TotalFeesExpected = s.Enrollments.Sum(e => e.TotalExpectedAmount),
                    TotalFeesPaid = s.Enrollments
                        .SelectMany(e => e.Payments)
                        .Where(p => !p.IsVoided)
                        .Sum(p => p.Amount),
                    LatestCourse = s.Enrollments
                        .OrderByDescending(e => e.StartDate)
                        .ThenByDescending(e => e.Id)
                        .Select(e => e.Course != null ? e.Course.Name : "")
                        .FirstOrDefault(),
                    LatestIntake = s.Enrollments
                        .OrderByDescending(e => e.StartDate)
                        .ThenByDescending(e => e.Id)
                        .Select(e => e.Intake != null ? e.Intake.Name : "")
                        .FirstOrDefault()
                })
                .ToListAsync();

            return Ok(rows.Select(MapStudentSummary).ToList());
        }

        [HttpGet("{id}")]
        public async Task<IActionResult> GetStudentById(int id)
        {
            var student = await BuildStudentDtoAsync(id);
            if (student == null)
                return NotFound(new { message = $"Student with ID #{id} not found." });

            return Ok(student);
        }

        [HttpGet("{id}/profile")]
        public async Task<IActionResult> GetStudentProfile(int id)
        {
            var student = await _db.Students
                .AsNoTrackingWithIdentityResolution()
                .AsSplitQuery()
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
                    .ThenInclude(e => e.PrimarySection)
                        .ThenInclude(sec => sec!.Schedules)
                            .ThenInclude(sch => sch.Room)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.PrimarySection)
                        .ThenInclude(sec => sec!.Schedules)
                            .ThenInclude(sch => sch.Instructor)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.EnrollmentSections)
                        .ThenInclude(es => es.ClassSection)
                            .ThenInclude(cs => cs!.Room)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.EnrollmentSections)
                        .ThenInclude(es => es.ClassSection)
                            .ThenInclude(cs => cs!.Instructor)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.EnrollmentSections)
                        .ThenInclude(es => es.ClassSection)
                            .ThenInclude(cs => cs!.Schedules)
                                .ThenInclude(sch => sch.TimeSlot)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.EnrollmentSections)
                        .ThenInclude(es => es.ClassSection)
                            .ThenInclude(cs => cs!.Schedules)
                                .ThenInclude(sch => sch.Room)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.EnrollmentSections)
                        .ThenInclude(es => es.ClassSection)
                            .ThenInclude(cs => cs!.Schedules)
                                .ThenInclude(sch => sch.Instructor)
                .Include(s => s.Enrollments)
                    .ThenInclude(e => e.Payments)
                .Include(s => s.ExamResults)
                    .ThenInclude(r => r.Exam)
                        .ThenInclude(ex => ex!.Module)
                .Include(s => s.Certificates)
                    .ThenInclude(c => c.Course)
                .FirstOrDefaultAsync(s => s.Id == id);

            if (student == null)
                return NotFound(new { message = $"Student #{id} not found." });

            var lifetimeEnrollments = student.Enrollments
                .OrderByDescending(e => e.StartDate)
                .ThenByDescending(e => e.Id)
                .Select(e =>
                {
                    var totalPaid = e.Payments.Where(p => !p.IsVoided).Sum(p => p.Amount);
                    var balance = Math.Max(0m, e.TotalExpectedAmount - totalPaid);

                    var scheduleRows = new List<(ClassSection Section, ClassSchedule Schedule)>();
                    if (e.PrimarySection != null)
                    {
                        foreach (var schedule in e.PrimarySection.Schedules)
                            scheduleRows.Add((e.PrimarySection, schedule));
                    }

                    foreach (var enrollmentSection in e.EnrollmentSections)
                    {
                        if (enrollmentSection.ClassSection == null) continue;
                        foreach (var schedule in enrollmentSection.ClassSection.Schedules)
                            scheduleRows.Add((enrollmentSection.ClassSection, schedule));
                    }

                    var schedules = scheduleRows
                        .GroupBy(x => new { SectionId = x.Section.Id, x.Schedule.DayOfWeek, x.Schedule.TimeSlotId })
                        .Select(g => g.First())
                        .OrderBy(x =>
                        {
                            var dayIndex = Array.IndexOf(DayOrder, x.Schedule.DayOfWeek);
                            return dayIndex < 0 ? DayOrder.Length : dayIndex;
                        })
                        .ThenBy(x => x.Schedule.TimeSlot != null ? x.Schedule.TimeSlot.StartTime : TimeSpan.Zero)
                        .Select(x => new
                        {
                            SectionId = x.Section.Id,
                            x.Schedule.DayOfWeek,
                            x.Schedule.TimeSlotId,
                            TimeSlot = x.Schedule.TimeSlot?.Name ?? "",
                            StartTime = x.Schedule.TimeSlot != null
                                ? x.Schedule.TimeSlot.StartTime.ToString(@"hh\:mm")
                                : "",
                            EndTime = x.Schedule.TimeSlot != null
                                ? x.Schedule.TimeSlot.EndTime.ToString(@"hh\:mm")
                                : "",
                            RoomId = x.Schedule.RoomId ?? x.Section.RoomId,
                            Room = x.Schedule.Room?.Name ?? x.Section.Room?.Name ?? "",
                            InstructorId = x.Schedule.InstructorId ?? x.Section.InstructorId,
                            Instructor = x.Schedule.Instructor?.Name ?? x.Section.Instructor?.Name ?? "",
                            Section = x.Section.SectionName
                        })
                        .ToList();

                    return new
                    {
                        e.Id,
                        e.CourseId,
                        CourseName = e.Course?.Name ?? "",
                        CategoryName = e.Course?.Category?.Name ?? "",
                        e.IntakeId,
                        IntakeName = e.Intake?.Name ?? "",
                        e.PrimarySectionId,
                        PrimarySectionName = e.PrimarySection?.SectionName ?? "Unassigned",
                        e.ScheduleType,
                        e.StartDate,
                        e.ExpectedEndDate,
                        e.CompletedAt,
                        e.TuitionFee,
                        e.Discount,
                        e.CertificateFee,
                        e.TotalExpectedAmount,
                        TotalPaid = totalPaid,
                        RemainingBalance = balance,
                        PaymentStatus = PaymentStatus(e.TotalExpectedAmount, totalPaid),
                        e.Status,
                        Schedules = schedules,
                        Payments = e.Payments
                            .OrderByDescending(p => p.PaymentDate)
                            .ThenByDescending(p => p.Id)
                            .Select(p => new
                            {
                                p.Id,
                                p.ReceiptNumber,
                                p.Amount,
                                p.PaymentDate,
                                p.PaymentMethod,
                                p.RecordedBy,
                                p.Notes,
                                p.IsVoided,
                                p.VoidReason,
                                p.VoidedAt,
                                p.VoidedBy
                            })
                            .ToList()
                    };
                })
                .ToList();

            var examHistory = student.ExamResults
                .OrderByDescending(r => r.GradedAt)
                .ThenByDescending(r => r.Id)
                .Select(r => new
                {
                    r.Id,
                    r.ExamId,
                    r.EnrollmentId,
                    ExamTitle = r.Exam?.Title ?? "",
                    CourseId = r.Exam?.CourseId,
                    ModuleId = r.Exam?.ModuleId,
                    ModuleName = r.Exam?.Module?.Name ?? "",
                    r.MarksObtained,
                    r.MaxMarks,
                    r.Percentage,
                    r.Grade,
                    r.IsPass,
                    r.Remarks,
                    r.GradedAt
                })
                .ToList();

            var certificates = student.Certificates
                .OrderByDescending(c => c.IssueDate)
                .ThenByDescending(c => c.Id)
                .Select(c => new
                {
                    c.Id,
                    c.CertificateNumber,
                    c.EnrollmentId,
                    c.CourseId,
                    CourseName = c.Course?.Name ?? "",
                    c.IntakeId,
                    c.IssueDate,
                    c.Classification,
                    c.CertificateFeePaid,
                    c.IsRevoked,
                    c.RevokedAt,
                    c.RevokeReason,
                    c.Notes
                })
                .ToList();

            var grandTotalExpected = student.Enrollments.Sum(e => e.TotalExpectedAmount);
            var grandTotalPaid = student.Enrollments
                .SelectMany(e => e.Payments)
                .Where(p => !p.IsVoided)
                .Sum(p => p.Amount);
            var grandRemainingBalance = Math.Max(0m, grandTotalExpected - grandTotalPaid);

            return Ok(new
            {
                Student = new
                {
                    student.Id,
                    student.StudentId,
                    student.FullName,
                    student.Gender,
                    student.Phone,
                    student.City,
                    student.RegistrationDate,
                    student.Status,
                    student.PhotoUrl,
                    student.CreatedAt
                },
                FinancialSummary = new
                {
                    TotalExpected = grandTotalExpected,
                    TotalPaid = grandTotalPaid,
                    RemainingBalance = grandRemainingBalance,
                    Status = PaymentStatus(grandTotalExpected, grandTotalPaid)
                },
                Enrollments = lifetimeEnrollments,
                ExamResults = examHistory,
                Certificates = certificates
            });
        }

        [Authorize(Roles = "Admin,Staff")]
        [HttpPost]
        public async Task<IActionResult> CreateStudent([FromBody] CreateStudentRequest request)
        {
            if (request == null)
                return BadRequest(new { message = "Student details are required." });

            var (input, error) = ValidateStudent(request);
            if (error != null || input == null)
                return BadRequest(new { message = error ?? "Invalid student details." });

            if (!string.IsNullOrWhiteSpace(input.StudentCode))
            {
                var code = input.StudentCode;
                if (await StudentCodeExistsAsync(code, null))
                    return Conflict(new { message = $"Student ID '{code}' already exists." });

                var explicitStudent = BuildStudent(input, code);
                _db.Students.Add(explicitStudent);
                try
                {
                    await _db.SaveChangesAsync();
                }
                catch (DbUpdateException)
                {
                    _db.ChangeTracker.Clear();
                    if (await StudentCodeExistsAsync(code, null))
                        return Conflict(new { message = $"Student ID '{code}' already exists." });
                    throw;
                }

                var created = await BuildStudentDtoAsync(explicitStudent.Id);
                return CreatedAtAction(nameof(GetStudentById), new { id = explicitStudent.Id }, created);
            }

            // Auto-generated codes: insert under a unique placeholder inside a
            // transaction, then derive the permanent code from the database ID.
            // Concurrent creates therefore cannot pick the same code.
            for (var attempt = 0; attempt < 5; attempt++)
            {
                var placeholder = "TMP-" + Guid.NewGuid().ToString("N").Substring(0, 26);
                var student = BuildStudent(input, placeholder);

                await using var transaction = await _db.Database.BeginTransactionAsync();
                try
                {
                    _db.Students.Add(student);
                    await _db.SaveChangesAsync();

                    var baseCode = $"TC-{student.Id + 100:D6}";
                    var candidate = baseCode;
                    var suffix = 2;
                    while (await StudentCodeExistsAsync(candidate, student.Id))
                    {
                        candidate = $"{baseCode}-{suffix}";
                        suffix++;
                    }

                    student.StudentId = candidate;
                    await _db.SaveChangesAsync();
                    await transaction.CommitAsync();

                    var created = await BuildStudentDtoAsync(student.Id);
                    return CreatedAtAction(nameof(GetStudentById), new { id = student.Id }, created);
                }
                catch (DbUpdateException)
                {
                    await transaction.RollbackAsync();
                    _db.ChangeTracker.Clear();
                    if (attempt == 4)
                    {
                        return Conflict(new
                        {
                            message = "Could not generate a unique student ID. Please try again."
                        });
                    }
                }
            }

            return Conflict(new { message = "Could not generate a unique student ID. Please try again." });
        }

        [Authorize(Roles = "Admin,Staff")]
        [HttpPut("{id}")]
        public async Task<IActionResult> UpdateStudent(int id, [FromBody] CreateStudentRequest request)
        {
            if (request == null)
                return BadRequest(new { message = "Student details are required." });

            var student = await _db.Students.FirstOrDefaultAsync(s => s.Id == id);
            if (student == null)
                return NotFound(new { message = $"Student #{id} not found." });

            var (input, error) = ValidateStudent(request);
            if (error != null || input == null)
                return BadRequest(new { message = error ?? "Invalid student details." });

            // A blank code on update keeps the existing permanent code; a
            // supplied code is a deliberate change and must stay unique.
            var newCode = string.IsNullOrWhiteSpace(input.StudentCode)
                ? student.StudentId
                : input.StudentCode;
            if (await StudentCodeExistsAsync(newCode, id))
                return Conflict(new { message = $"Student ID '{newCode}' already exists." });

            student.StudentId = newCode;
            student.FullName = input.FullName;
            student.Gender = input.Gender;
            student.Phone = input.Phone;
            student.City = input.City;
            student.PhotoUrl = input.PhotoUrl;
            student.Status = input.Status;

            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                _db.ChangeTracker.Clear();
                if (await StudentCodeExistsAsync(newCode, id))
                    return Conflict(new { message = $"Student ID '{newCode}' already exists." });
                throw;
            }

            return Ok(await BuildStudentDtoAsync(id));
        }

        [Authorize(Roles = "Admin")]
        [HttpDelete("{id}")]
        public async Task<IActionResult> DeleteStudent(int id)
        {
            var student = await _db.Students.AsNoTracking().FirstOrDefaultAsync(s => s.Id == id);
            if (student == null)
                return NotFound(new { message = $"Student #{id} not found." });

            var hasHistory =
                await _db.Enrollments.AnyAsync(e => e.StudentId == id) ||
                await _db.Payments.AnyAsync(p => p.StudentId == id) ||
                await _db.ExamResults.AnyAsync(r => r.StudentId == id) ||
                await _db.Certificates.AnyAsync(c => c.StudentId == id);

            if (hasHistory)
            {
                return Conflict(new
                {
                    message = $"Student '{student.FullName}' ({student.StudentId}) has enrollment, payment, exam, or certificate history and cannot be deleted. Set the student status to Inactive instead."
                });
            }

            var tracked = await _db.Students.FirstOrDefaultAsync(s => s.Id == id);
            if (tracked == null)
                return NotFound(new { message = $"Student #{id} not found." });

            _db.Students.Remove(tracked);
            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                _db.ChangeTracker.Clear();
                return Conflict(new
                {
                    message = $"Student '{student.FullName}' ({student.StudentId}) could not be deleted because related records exist. Set the student status to Inactive instead."
                });
            }

            return Ok(new
            {
                message = $"Student '{student.FullName}' ({student.StudentId}) was deleted successfully."
            });
        }

        private async Task<object?> BuildStudentDtoAsync(int id)
        {
            var row = await _db.Students
                .AsNoTracking()
                .Where(s => s.Id == id)
                .Select(s => new StudentSummaryRow
                {
                    Id = s.Id,
                    StudentId = s.StudentId,
                    FullName = s.FullName,
                    Gender = s.Gender,
                    Phone = s.Phone,
                    City = s.City,
                    RegistrationDate = s.RegistrationDate,
                    Status = s.Status,
                    PhotoUrl = s.PhotoUrl,
                    CreatedAt = s.CreatedAt,
                    ActiveEnrollmentsCount = s.Enrollments.Count(e => e.Status == "Active"),
                    TotalEnrollmentsCount = s.Enrollments.Count,
                    TotalFeesExpected = s.Enrollments.Sum(e => e.TotalExpectedAmount),
                    TotalFeesPaid = s.Enrollments
                        .SelectMany(e => e.Payments)
                        .Where(p => !p.IsVoided)
                        .Sum(p => p.Amount),
                    LatestCourse = s.Enrollments
                        .OrderByDescending(e => e.StartDate)
                        .ThenByDescending(e => e.Id)
                        .Select(e => e.Course != null ? e.Course.Name : "")
                        .FirstOrDefault(),
                    LatestIntake = s.Enrollments
                        .OrderByDescending(e => e.StartDate)
                        .ThenByDescending(e => e.Id)
                        .Select(e => e.Intake != null ? e.Intake.Name : "")
                        .FirstOrDefault()
                })
                .FirstOrDefaultAsync();

            return row == null ? null : MapStudentSummary(row);
        }

        private async Task<bool> StudentCodeExistsAsync(string code, int? excludeStudentId)
        {
            var normalized = code.Trim().ToLower();
            return await _db.Students.AsNoTracking().AnyAsync(s =>
                (!excludeStudentId.HasValue || s.Id != excludeStudentId.Value) &&
                s.StudentId.ToLower() == normalized);
        }

        private static Student BuildStudent(ValidatedStudentInput input, string studentCode)
        {
            var now = DateTime.UtcNow;
            return new Student
            {
                StudentId = studentCode,
                FullName = input.FullName,
                Gender = input.Gender,
                Phone = input.Phone,
                City = input.City,
                PhotoUrl = input.PhotoUrl,
                Status = input.Status,
                RegistrationDate = now,
                CreatedAt = now
            };
        }

        private static (ValidatedStudentInput? Input, string? Error) ValidateStudent(
            CreateStudentRequest request)
        {
            var fullName = (request.FullName ?? "").Trim();
            if (fullName.Length == 0)
                return (null, "Full name is required.");
            if (fullName.Length > 120)
                return (null, "Full name must be 120 characters or fewer.");

            var gender = Canonical((request.Gender ?? "").Trim(), AllowedGenders);
            if (gender == null)
                return (null, "Gender must be Male or Female.");

            var statusText = (request.Status ?? "").Trim();
            var status = statusText.Length == 0
                ? "Active"
                : Canonical(statusText, AllowedStatuses);
            if (status == null)
                return (null, "Status must be Active, Inactive, Suspended, or Completed.");

            var studentCode = (request.StudentId ?? "").Trim();
            if (studentCode.Length > 30)
                return (null, "Student ID must be 30 characters or fewer.");

            var phone = (request.Phone ?? "").Trim();
            if (phone.Length > 30)
                return (null, "Phone must be 30 characters or fewer.");

            var city = (request.City ?? "").Trim();
            if (city.Length > 100)
                return (null, "City must be 100 characters or fewer.");
            if (city.Length == 0)
                city = "Hargeisa";

            var photoUrl = (request.PhotoUrl ?? "").Trim();
            if (photoUrl.Length > 500)
                return (null, "Photo URL must be 500 characters or fewer.");

            return (new ValidatedStudentInput(
                studentCode,
                fullName,
                gender,
                phone,
                city,
                photoUrl,
                status), null);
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

        private static string PaymentStatus(decimal expected, decimal paid)
        {
            if (expected <= 0m)
                return paid > 0m ? "Paid" : "Unpaid";
            if (paid >= expected)
                return "Paid";
            return paid > 0m ? "Partial" : "Unpaid";
        }

        private static object MapStudentSummary(StudentSummaryRow row)
        {
            var remaining = Math.Max(0m, row.TotalFeesExpected - row.TotalFeesPaid);
            return new
            {
                row.Id,
                row.StudentId,
                row.FullName,
                row.Gender,
                row.Phone,
                row.City,
                row.RegistrationDate,
                row.Status,
                row.PhotoUrl,
                row.CreatedAt,
                row.ActiveEnrollmentsCount,
                row.TotalEnrollmentsCount,
                row.TotalFeesExpected,
                row.TotalFeesPaid,
                RemainingBalance = remaining,
                PaymentStatus = PaymentStatus(row.TotalFeesExpected, row.TotalFeesPaid),
                LatestCourse = row.LatestCourse ?? "",
                LatestIntake = row.LatestIntake ?? ""
            };
        }

        private sealed record ValidatedStudentInput(
            string StudentCode,
            string FullName,
            string Gender,
            string Phone,
            string City,
            string PhotoUrl,
            string Status);

        private sealed class StudentSummaryRow
        {
            public int Id { get; set; }
            public string StudentId { get; set; } = "";
            public string FullName { get; set; } = "";
            public string Gender { get; set; } = "";
            public string Phone { get; set; } = "";
            public string City { get; set; } = "";
            public DateTime RegistrationDate { get; set; }
            public string Status { get; set; } = "";
            public string PhotoUrl { get; set; } = "";
            public DateTime CreatedAt { get; set; }
            public int ActiveEnrollmentsCount { get; set; }
            public int TotalEnrollmentsCount { get; set; }
            public decimal TotalFeesExpected { get; set; }
            public decimal TotalFeesPaid { get; set; }
            public string? LatestCourse { get; set; }
            public string? LatestIntake { get; set; }
        }
    }
}
