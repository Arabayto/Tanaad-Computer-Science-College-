using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Security.Claims;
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
    /// <summary>
    /// Daily attendance, Diploma in ICT (IT) sections only. Basic Computer
    /// Application sections are rejected with a clear message.
    /// </summary>
    [Authorize]
    [ApiController]
    [Route("api/attendance")]
    public class AttendanceController : ControllerBase
    {
        private static readonly string[] AllowedStatuses =
            { "Present", "Absent", "Late", "Excused" };

        private readonly TanaadDbContext _db;
        private readonly IBranchScopeService _branchScope;

        public AttendanceController(TanaadDbContext db, IBranchScopeService branchScope)
        {
            _db = db;
            _branchScope = branchScope;
        }

        [HttpGet("sections")]
        public async Task<IActionResult> GetSections([FromQuery] string? date)
        {
            if (!TryParseDate(date, out var day))
                return BadRequest(new { message = "Date must be in yyyy-MM-dd format." });

            var scope = await _branchScope.GetAsync(User);
            var query = DiplomaSectionsQuery();
            if (!scope.IsManager)
            {
                var ownBranchId = scope.BranchId;
                query = query.Where(cs => cs.BranchId == null || cs.BranchId == ownBranchId);
            }

            var sections = await query
                .OrderBy(cs => cs.IntakeId)
                .ThenBy(cs => cs.SectionName)
                .ThenBy(cs => cs.Id)
                .ToListAsync();

            var sectionIds = sections.Select(cs => cs.Id).ToList();
            var studentsBySection = await SectionStudentsAsync(sectionIds, scope);
            var records = await _db.AttendanceRecords
                .AsNoTracking()
                .Where(a => sectionIds.Contains(a.ClassSectionId) && a.Date == day)
                .ToListAsync();
            var recordsBySection = records
                .GroupBy(a => a.ClassSectionId)
                .ToDictionary(g => g.Key, g => g.ToList());
            var branchNames = await _branchScope.BranchNamesAsync();

            var result = sections.Select(cs =>
            {
                var sectionRecords = recordsBySection.TryGetValue(cs.Id, out var list)
                    ? list
                    : new List<AttendanceRecord>();
                return new
                {
                    SectionId = cs.Id,
                    SectionName = cs.SectionName,
                    CourseId = cs.CourseId,
                    CourseName = cs.Course?.Name ?? string.Empty,
                    ModuleId = cs.ModuleId,
                    ModuleName = cs.Module?.Name ?? string.Empty,
                    IntakeId = cs.IntakeId,
                    IntakeName = cs.Intake?.Name ?? string.Empty,
                    BranchId = cs.BranchId,
                    BranchName = cs.BranchId.HasValue &&
                                 branchNames.TryGetValue(cs.BranchId.Value, out var branchName)
                        ? branchName
                        : null,
                    ClassTimeLabel = SectionLabels.ClassTimeLabel(cs),
                    Label = SectionLabels.ClearLabel(cs,
                        cs.BranchId.HasValue && branchNames.TryGetValue(cs.BranchId.Value, out var bn)
                            ? bn : null),
                    SectionLabel = SectionLabels.ClearLabel(cs,
                        cs.BranchId.HasValue && branchNames.TryGetValue(cs.BranchId.Value, out var bn2)
                            ? bn2 : null),
                    Schedules = cs.Schedules
                        .OrderBy(sch => SchedulingConflictService.DayIndex(sch.DayOfWeek))
                        .ThenBy(sch => sch.TimeSlot?.StartTime ?? TimeSpan.MaxValue)
                        .Select(sch => new
                        {
                            DayOfWeek = SchedulingConflictService.CanonicalizeDay(sch.DayOfWeek) ?? sch.DayOfWeek,
                            TimeSlot = sch.TimeSlot?.Name ?? string.Empty,
                            RoomName = sch.Room?.Name ?? cs.Room?.Name ?? string.Empty,
                            InstructorName = sch.Instructor?.Name ?? cs.Instructor?.Name ?? string.Empty
                        })
                        .ToList(),
                    StudentCount = studentsBySection.TryGetValue(cs.Id, out var students)
                        ? students.Count
                        : 0,
                    MarkedCount = sectionRecords.Count,
                    PresentCount = sectionRecords.Count(a => StatusIs(a.Status, "Present")),
                    AbsentCount = sectionRecords.Count(a => StatusIs(a.Status, "Absent")),
                    LateCount = sectionRecords.Count(a => StatusIs(a.Status, "Late")),
                    ExcusedCount = sectionRecords.Count(a => StatusIs(a.Status, "Excused"))
                };
            }).ToList();

            return Ok(result);
        }

        /// <summary>
        /// Attendance grid for one section. Single day:
        /// ?sectionId=1&amp;date=2026-12-16. Date range (Sheets grid):
        /// ?sectionId=1&amp;from=2026-12-01&amp;to=2026-12-31.
        /// Response keeps the single-day shape (section, date,
        /// students[].status for that date) and additively returns
        /// from/to, dates[] (every yyyy-MM-dd in range) and
        /// students[].records, a map of yyyy-MM-dd -> status holding
        /// only dates actually marked.
        /// </summary>
        [HttpGet("grid")]
        public async Task<IActionResult> GetGrid(
            [FromQuery] int sectionId,
            [FromQuery] string? date,
            [FromQuery] string? from = null,
            [FromQuery] string? to = null)
        {
            if (sectionId <= 0)
                return BadRequest(new { message = "A class section is required." });
            if (!TryParseDate(date, out var day))
                return BadRequest(new { message = "Date must be in yyyy-MM-dd format." });

            DateTime rangeFrom = day, rangeTo = day;
            if (!string.IsNullOrWhiteSpace(from) || !string.IsNullOrWhiteSpace(to))
            {
                if (!TryParseExactDate(from, out rangeFrom)
                    || !TryParseExactDate(to, out rangeTo))
                    return BadRequest(new { message = "From and to must both be in yyyy-MM-dd format." });
                if (rangeTo < rangeFrom)
                    return BadRequest(new { message = "To date must not be before from date." });
                if ((rangeTo - rangeFrom).TotalDays > 365)
                    return BadRequest(new { message = "Date range cannot exceed 366 days." });
                day = rangeFrom;
            }

            var scope = await _branchScope.GetAsync(User);
            var section = await LoadSectionAsync(sectionId);
            if (section == null || !scope.CanAccess(section.BranchId, allowShared: true))
                return NotFound(new { message = $"Section #{sectionId} not found." });
            if (!IsDiplomaIct(section))
                return BadRequest(new { message = NotDiplomaMessage(section) });

            var studentsBySection = await SectionStudentsAsync(new List<int> { sectionId }, scope);
            var students = studentsBySection.TryGetValue(sectionId, out var list)
                ? list
                : new List<SectionStudent>();

            var rangeEndExclusive = rangeTo.AddDays(1);
            var records = await _db.AttendanceRecords
                .AsNoTracking()
                .Where(a => a.ClassSectionId == sectionId
                            && a.Date >= rangeFrom && a.Date < rangeEndExclusive)
                .ToListAsync();
            var recordsByStudent = records
                .GroupBy(a => a.StudentId)
                .ToDictionary(
                    g => g.Key,
                    g => g.GroupBy(a => a.Date.Date)
                        .ToDictionary(
                            d => d.Key.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                            d => CanonicalStatus(d.First().Status) ?? d.First().Status));

            var dates = new List<string>();
            for (var d = rangeFrom; d <= rangeTo; d = d.AddDays(1))
                dates.Add(d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
            var dayKey = day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

            var branchNames = await _branchScope.BranchNamesAsync();
            string? sectionBranchName = section.BranchId.HasValue &&
                    branchNames.TryGetValue(section.BranchId.Value, out var branchName)
                ? branchName
                : null;
            return Ok(new
            {
                Section = new
                {
                    SectionId = section.Id,
                    SectionName = section.SectionName,
                    CourseId = section.CourseId,
                    CourseName = section.Course?.Name ?? string.Empty,
                    ModuleId = section.ModuleId,
                    ModuleName = section.Module?.Name ?? string.Empty,
                    IntakeId = section.IntakeId,
                    IntakeName = section.Intake?.Name ?? string.Empty,
                    BranchId = section.BranchId,
                    BranchName = sectionBranchName,
                    ClassTimeLabel = SectionLabels.ClassTimeLabel(section),
                    Label = SectionLabels.ClearLabel(section, sectionBranchName),
                    SectionLabel = SectionLabels.ClearLabel(section, sectionBranchName),
                    Schedules = section.Schedules
                        .OrderBy(sch => SchedulingConflictService.DayIndex(sch.DayOfWeek))
                        .ThenBy(sch => sch.TimeSlot?.StartTime ?? TimeSpan.MaxValue)
                        .Select(sch => new
                        {
                            DayOfWeek = SchedulingConflictService.CanonicalizeDay(sch.DayOfWeek) ?? sch.DayOfWeek,
                            TimeSlot = sch.TimeSlot?.Name ?? string.Empty,
                            RoomName = sch.Room?.Name ?? section.Room?.Name ?? string.Empty,
                            InstructorName = sch.Instructor?.Name ?? section.Instructor?.Name ?? string.Empty
                        })
                        .ToList()
                },
                Date = dayKey,
                From = dates[0],
                To = dates[dates.Count - 1],
                Dates = dates,
                Students = students
                    .OrderBy(st => st.StudentName, StringComparer.OrdinalIgnoreCase)
                    .ThenBy(st => st.StudentId)
                    .Select(st =>
                    {
                        var studentRecords = recordsByStudent.TryGetValue(st.StudentId, out var map)
                            ? map
                            : new Dictionary<string, string>();
                        return new
                        {
                            st.StudentId,
                            st.StudentCode,
                            st.StudentName,
                            st.EnrollmentId,
                            Status = studentRecords.TryGetValue(dayKey, out var status)
                                ? status
                                : "Present",
                            Records = studentRecords
                        };
                    })
                    .ToList()
            });
        }

        [Authorize(Roles = "Manager,Cashier,Teacher")]
        [HttpPost("mark")]
        public async Task<IActionResult> Mark([FromBody] AttendanceMarkRequest request)
        {
            if (request == null || request.ClassSectionId <= 0)
                return BadRequest(new { message = "A class section is required." });
            if (request.Marks == null || request.Marks.Count == 0)
                return BadRequest(new { message = "No attendance marks were supplied." });
            if (request.Date == default)
                return BadRequest(new { message = "A date is required." });

            var day = DateTime.SpecifyKind(request.Date.Date, DateTimeKind.Utc);
            var scope = await _branchScope.GetAsync(User);
            var section = await LoadSectionAsync(request.ClassSectionId);
            if (section == null || !scope.CanAccess(section.BranchId, allowShared: true))
                return NotFound(new { message = $"Section #{request.ClassSectionId} not found." });
            if (!IsDiplomaIct(section))
                return BadRequest(new { message = NotDiplomaMessage(section) });

            // Every mark must be a valid status for a student actually
            // enrolled in this section, inside the caller's branch.
            var studentsBySection = await SectionStudentsAsync(
                new List<int> { section.Id }, scope);
            var enrolled = (studentsBySection.TryGetValue(section.Id, out var list)
                    ? list
                    : new List<SectionStudent>())
                .ToDictionary(st => st.EnrollmentId);

            var marks = new List<(AttendanceMarkItem Item, string Status)>();
            var seenStudents = new HashSet<int>();
            foreach (var mark in request.Marks)
            {
                var status = CanonicalStatus(mark.Status);
                if (status == null)
                    return BadRequest(new { message = "Attendance status must be Present, Absent, Late, or Excused." });
                if (!enrolled.TryGetValue(mark.EnrollmentId, out var student) ||
                    student.StudentId != mark.StudentId)
                {
                    return BadRequest(new
                    {
                        message = "One or more students are not enrolled in this section (or belong to another branch)."
                    });
                }
                if (!seenStudents.Add(mark.StudentId))
                    return BadRequest(new { message = "A student appears more than once in the marks." });
                marks.Add((mark, status));
            }

            var studentIds = marks.Select(m => m.Item.StudentId).ToList();
            var existing = await _db.AttendanceRecords
                .Where(a => a.ClassSectionId == section.Id && a.Date == day &&
                            studentIds.Contains(a.StudentId))
                .ToListAsync();
            var existingByStudent = existing.ToDictionary(a => a.StudentId);

            var now = DateTime.UtcNow;
            var markedBy = CurrentUserName();
            foreach (var (item, status) in marks)
            {
                if (existingByStudent.TryGetValue(item.StudentId, out var record))
                {
                    record.EnrollmentId = item.EnrollmentId;
                    record.Status = status;
                    record.MarkedBy = markedBy;
                    record.UpdatedAt = now;
                }
                else
                {
                    _db.AttendanceRecords.Add(new AttendanceRecord
                    {
                        ClassSectionId = section.Id,
                        StudentId = item.StudentId,
                        EnrollmentId = item.EnrollmentId,
                        Date = day,
                        Status = status,
                        MarkedBy = markedBy,
                        CreatedAt = now,
                        UpdatedAt = now
                    });
                }
            }
            await _db.SaveChangesAsync();

            return Ok(new
            {
                message = $"Attendance saved for {marks.Count} student(s) in '{section.SectionName}' on {day:yyyy-MM-dd}.",
                classSectionId = section.Id,
                date = day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                markedCount = marks.Count,
                presentCount = marks.Count(m => m.Status == "Present"),
                absentCount = marks.Count(m => m.Status == "Absent"),
                lateCount = marks.Count(m => m.Status == "Late"),
                excusedCount = marks.Count(m => m.Status == "Excused")
            });
        }

        // ------------------------------------------------------------------
        // Helpers
        // ------------------------------------------------------------------

        private sealed class SectionStudent
        {
            public int StudentId { get; set; }
            public string StudentCode { get; set; } = string.Empty;
            public string StudentName { get; set; } = string.Empty;
            public int EnrollmentId { get; set; }
        }

        private IQueryable<ClassSection> DiplomaSectionsQuery()
        {
            return _db.ClassSections
                .Include(cs => cs.Course)
                    .ThenInclude(c => c!.Category)
                .Include(cs => cs.Module)
                .Include(cs => cs.Intake)
                .Include(cs => cs.Room)
                .Include(cs => cs.Instructor)
                .Include(cs => cs.Schedules)
                    .ThenInclude(sch => sch.TimeSlot)
                .Include(cs => cs.Schedules)
                    .ThenInclude(sch => sch.Room)
                .Include(cs => cs.Schedules)
                    .ThenInclude(sch => sch.Instructor)
                .Where(cs => cs.Course != null &&
                    ((cs.Course.Category != null && cs.Course.Category.Code == "DIP") ||
                     cs.Course.Name.Contains("Diploma in ICT")));
        }

        private async Task<ClassSection?> LoadSectionAsync(int sectionId)
        {
            return await _db.ClassSections
                .Include(cs => cs.Course)
                    .ThenInclude(c => c!.Category)
                .Include(cs => cs.Module)
                .Include(cs => cs.Intake)
                .Include(cs => cs.Room)
                .Include(cs => cs.Instructor)
                .Include(cs => cs.Schedules)
                    .ThenInclude(sch => sch.TimeSlot)
                .Include(cs => cs.Schedules)
                    .ThenInclude(sch => sch.Room)
                .Include(cs => cs.Schedules)
                    .ThenInclude(sch => sch.Instructor)
                .FirstOrDefaultAsync(cs => cs.Id == sectionId);
        }

        private static bool IsDiplomaIct(ClassSection section)
        {
            var categoryCode = section.Course?.Category?.Code ?? string.Empty;
            var courseName = section.Course?.Name ?? string.Empty;
            return string.Equals(categoryCode.Trim(), "DIP", StringComparison.OrdinalIgnoreCase)
                   || courseName.Contains("Diploma in ICT", StringComparison.OrdinalIgnoreCase);
        }

        private static string NotDiplomaMessage(ClassSection section) =>
            $"Attendance is only for Diploma in ICT (IT) sections. Section '{section.SectionName}' " +
            $"belongs to '{section.Course?.Name ?? "another course"}', so attendance cannot be marked for it.";

        /// <summary>
        /// Active students per section, counting both EnrollmentSection
        /// links and legacy PrimarySectionId rows, branch-scoped.
        /// </summary>
        private async Task<Dictionary<int, List<SectionStudent>>> SectionStudentsAsync(
            List<int> sectionIds, BranchScope scope)
        {
            var result = new Dictionary<int, Dictionary<int, SectionStudent>>();
            if (sectionIds.Count == 0)
                return new Dictionary<int, List<SectionStudent>>();

            void Add(int sectionId, Enrollment enrollment)
            {
                if (!result.TryGetValue(sectionId, out var byEnrollment))
                {
                    byEnrollment = new Dictionary<int, SectionStudent>();
                    result[sectionId] = byEnrollment;
                }
                byEnrollment[enrollment.Id] = new SectionStudent
                {
                    StudentId = enrollment.StudentId,
                    StudentCode = enrollment.Student?.StudentId ?? string.Empty,
                    StudentName = enrollment.Student?.FullName ?? string.Empty,
                    EnrollmentId = enrollment.Id
                };
            }

            bool InScope(Enrollment e) => scope.CanAccess(e.BranchId ?? e.Student?.BranchId);

            var links = await _db.EnrollmentSections
                .Include(es => es.Enrollment)
                    .ThenInclude(e => e!.Student)
                .Where(es => sectionIds.Contains(es.ClassSectionId) &&
                             es.Enrollment != null && es.Enrollment.Status == "Active")
                .ToListAsync();
            foreach (var link in links)
            {
                if (link.Enrollment != null && InScope(link.Enrollment))
                    Add(link.ClassSectionId, link.Enrollment);
            }

            var primaries = await _db.Enrollments
                .Include(e => e.Student)
                .Where(e => e.Status == "Active" && e.PrimarySectionId.HasValue &&
                            sectionIds.Contains(e.PrimarySectionId.Value))
                .ToListAsync();
            foreach (var enrollment in primaries)
            {
                if (InScope(enrollment))
                    Add(enrollment.PrimarySectionId!.Value, enrollment);
            }

            return result.ToDictionary(
                kv => kv.Key,
                kv => kv.Value.Values.ToList());
        }

        private static bool TryParseExactDate(string? value, out DateTime day)
        {
            day = default;
            if (string.IsNullOrWhiteSpace(value)) return false;
            if (!DateTime.TryParseExact(value.Trim(), "yyyy-MM-dd",
                    CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed))
                return false;
            day = DateTime.SpecifyKind(parsed.Date, DateTimeKind.Utc);
            return true;
        }

        private static bool TryParseDate(string? value, out DateTime day)
        {
            if (string.IsNullOrWhiteSpace(value))
            {
                // Default to today in Somalia time (UTC+3).
                day = DateTime.SpecifyKind(DateTime.UtcNow.AddHours(3).Date, DateTimeKind.Utc);
                return true;
            }
            if (DateTime.TryParseExact(value.Trim(), "yyyy-MM-dd",
                    CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed))
            {
                day = DateTime.SpecifyKind(parsed.Date, DateTimeKind.Utc);
                return true;
            }
            day = default;
            return false;
        }

        private static string? CanonicalStatus(string? status)
        {
            if (string.IsNullOrWhiteSpace(status)) return null;
            foreach (var candidate in AllowedStatuses)
            {
                if (string.Equals(candidate, status.Trim(), StringComparison.OrdinalIgnoreCase))
                    return candidate;
            }
            return null;
        }

        private static bool StatusIs(string? status, string expected) =>
            string.Equals((status ?? string.Empty).Trim(), expected, StringComparison.OrdinalIgnoreCase);

        private string CurrentUserName()
        {
            return User.FindFirst(ClaimTypes.GivenName)?.Value
                ?? User.FindFirst("given_name")?.Value
                ?? User.FindFirst(ClaimTypes.Name)?.Value
                ?? User.Identity?.Name
                ?? string.Empty;
        }
    }
}
