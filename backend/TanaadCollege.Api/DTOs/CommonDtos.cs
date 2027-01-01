using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;

namespace TanaadCollege.Api.DTOs
{
    public class LoginRequest
    {
        [Required, StringLength(50)] public string Username { get; set; } = string.Empty;
        [Required, StringLength(200)] public string Password { get; set; } = string.Empty;
    }
    public class LoginResponse
    {
        public int UserId { get; set; }
        public string Username { get; set; } = string.Empty;
        public string FullName { get; set; } = string.Empty;
        public string Role { get; set; } = string.Empty;
        public string Token { get; set; } = string.Empty;
        public int? BranchId { get; set; }
        public string? BranchName { get; set; }
        public bool IsManager { get; set; }
    }
    public class ChangePasswordRequest
    {
        [Required, StringLength(200)] public string CurrentPassword { get; set; } = string.Empty;
        [Required, StringLength(200, MinimumLength = 12)] public string NewPassword { get; set; } = string.Empty;
    }
    public class CreateUserRequest
    {
        [Required, StringLength(50, MinimumLength = 3)] public string Username { get; set; } = string.Empty;
        [Required, StringLength(100)] public string Email { get; set; } = string.Empty;
        [Required, StringLength(100)] public string FullName { get; set; } = string.Empty;
        [Required, StringLength(200, MinimumLength = 12)] public string Password { get; set; } = string.Empty;
        [Required, StringLength(50)] public string Role { get; set; } = "Cashier";
        public bool IsActive { get; set; } = true;
        public int? BranchId { get; set; }
    }
    public class UpdateUserRequest
    {
        [Required, StringLength(100)] public string Email { get; set; } = string.Empty;
        [Required, StringLength(100)] public string FullName { get; set; } = string.Empty;
        [Required, StringLength(50)] public string Role { get; set; } = "Cashier";
        public bool IsActive { get; set; } = true;
        public int? BranchId { get; set; }
    }
    public class ResetPasswordRequest
    {
        [Required, StringLength(200, MinimumLength = 12)] public string NewPassword { get; set; } = string.Empty;
    }
    public class CreateBranchRequest
    {
        [Required, StringLength(100)] public string Name { get; set; } = string.Empty;
        [StringLength(20)] public string Code { get; set; } = string.Empty;
        [StringLength(500)] public string Address { get; set; } = string.Empty;
        [StringLength(30)] public string Phone { get; set; } = string.Empty;
        public bool IsActive { get; set; } = true;
    }
    public class CreateStudentRequest
    {
        [StringLength(30)] public string? StudentId { get; set; }
        [Required, StringLength(120)] public string FullName { get; set; } = string.Empty;
        [StringLength(10)] public string Gender { get; set; } = "Male";
        [StringLength(30)] public string Phone { get; set; } = string.Empty;
        [StringLength(100)] public string City { get; set; } = "Hargeisa";
        [StringLength(500)] public string PhotoUrl { get; set; } = string.Empty;
        [StringLength(30)] public string Status { get; set; } = "Active";
        public int? BranchId { get; set; }
    }
    public class TransferBranchRequest
    {
        [Range(1, int.MaxValue)] public int ToBranchId { get; set; }
        [StringLength(2000)] public string? Notes { get; set; }
    }
    public class CreateCategoryRequest
    {
        [Required, StringLength(100)] public string Name { get; set; } = string.Empty;
        [Required, StringLength(30)] public string Code { get; set; } = string.Empty;
        [StringLength(500)] public string Description { get; set; } = string.Empty;
        public bool HasExams { get; set; } = true;
        [StringLength(100)] public string DefaultDays { get; set; } = "Saturday to Wednesday";
    }
    public class CreateCourseRequest
    {
        [Required, StringLength(120)] public string Name { get; set; } = string.Empty;
        [StringLength(30)] public string Code { get; set; } = string.Empty;
        [Range(1, int.MaxValue)] public int CategoryId { get; set; }
        [Range(1, 60)] public int DurationMonths { get; set; } = 2;
        [Range(typeof(decimal), "0", "99999999")] public decimal DefaultFee { get; set; } = 15;
        public bool HasExams { get; set; } = true;
        public bool CertificateRequired { get; set; } = true;
        [StringLength(50)] public string DefaultScheduleType { get; set; } = "Normal";
        [StringLength(2000)] public string Description { get; set; } = string.Empty;
        public bool IsActive { get; set; } = true;
        // Null = shared across all branches.
        public int? BranchId { get; set; }
    }
    public class CreateModuleRequest
    {
        [Required, StringLength(120)] public string Name { get; set; } = string.Empty;
        [StringLength(2000)] public string Description { get; set; } = string.Empty;
        [Range(1, 60)] public int DurationMonths { get; set; } = 1;
        [Range(1, 1000)] public int SequenceOrder { get; set; } = 1;
        [Range(1, 60)] public int StartMonth { get; set; } = 1;
        [Range(1, 60)] public int EndMonth { get; set; } = 1;
        public bool ExamRequired { get; set; } = true;
        public bool IsActive { get; set; } = true;
    }
    public class CreateIntakeRequest
    {
        [StringLength(40)] public string Code { get; set; } = string.Empty;
        [Required, StringLength(100)] public string Name { get; set; } = string.Empty;
        public DateTime StartDate { get; set; }
        public DateTime EndDate { get; set; }
        public bool RegistrationOpen { get; set; } = true;
        [StringLength(2000)] public string Notes { get; set; } = string.Empty;
        // Null = shared across all branches.
        public int? BranchId { get; set; }
    }
    public class CreateRoomRequest
    {
        [Required, StringLength(60)] public string Name { get; set; } = string.Empty;
        [Range(1, 10000)] public int Capacity { get; set; } = 30;
        [StringLength(30)] public string Status { get; set; } = "Available";
        [StringLength(2000)] public string Notes { get; set; } = string.Empty;
    }
    public class CreateInstructorRequest
    {
        [Required, StringLength(120)] public string Name { get; set; } = string.Empty;
        [StringLength(30)] public string Phone { get; set; } = string.Empty;
        [StringLength(120)] public string Email { get; set; } = string.Empty;
        [StringLength(120)] public string Specialization { get; set; } = string.Empty;
        [StringLength(30)] public string Status { get; set; } = "Active";
        [StringLength(2000)] public string Notes { get; set; } = string.Empty;
    }
    public class CreateTimeSlotRequest
    {
        [StringLength(60)] public string Name { get; set; } = string.Empty;
        [Required, StringLength(5)] public string StartTime { get; set; } = "08:00";
        [Required, StringLength(5)] public string EndTime { get; set; } = "09:00";
        [StringLength(30)] public string SessionType { get; set; } = "Morning";
        public bool IsActive { get; set; } = true;
    }
    public class CreateClassSectionRequest
    {
        [Required, StringLength(80)] public string SectionName { get; set; } = string.Empty;
        [Range(1, int.MaxValue)] public int CourseId { get; set; }
        public int? ModuleId { get; set; }
        [Range(1, int.MaxValue)] public int IntakeId { get; set; }
        public int? InstructorId { get; set; }
        public int? RoomId { get; set; }
        [Range(1, 10000)] public int MaxCapacity { get; set; } = 30;
        // Null/blank from the client is coerced to "Active" server-side;
        // it must never fail validation as a missing required field.
        [StringLength(30)] public string? Status { get; set; } = "Active";
        public int? BranchId { get; set; }
        [Range(1, int.MaxValue)] public int? InitialTimeSlotId { get; set; }
        [StringLength(20)] public string? InitialScheduleDay { get; set; }
    }
    public class CreateScheduleRequest
    {
        [Range(1, int.MaxValue)] public int ClassSectionId { get; set; }
        [Required, StringLength(20)] public string DayOfWeek { get; set; } = "Saturday";
        [Range(1, int.MaxValue)] public int TimeSlotId { get; set; }
        public int? RoomId { get; set; }
        public int? InstructorId { get; set; }
    }
    public class CreateEnrollmentRequest
    {
        [Range(1, int.MaxValue)] public int StudentId { get; set; }
        [Range(1, int.MaxValue)] public int CourseId { get; set; }
        [Range(1, int.MaxValue)] public int IntakeId { get; set; }
        public int? PrimarySectionId { get; set; }
        // When PrimarySectionId is null and TimeSlotId is set, the server
        // find-or-creates the section for course + ModuleId (null ok) +
        // intake + branch that runs at this time slot.
        public int? TimeSlotId { get; set; }
        public int? ModuleId { get; set; }
        [StringLength(30)] public string ScheduleType { get; set; } = "Normal";
        public DateTime StartDate { get; set; }
        public DateTime ExpectedEndDate { get; set; }
        [Range(typeof(decimal), "0", "99999999")] public decimal? TuitionFee { get; set; }
        [Range(typeof(decimal), "0", "99999999")] public decimal Discount { get; set; } = 0;
        // Accepted for older clients but IGNORED: stage fees always
        // derive server-side from the fee structure (2026-12-16).
        [Range(typeof(decimal), "0", "99999999")] public decimal? CertificateFee { get; set; }
        [StringLength(30)] public string Status { get; set; } = "Active";
    }
    public class AssignSectionRequest { public int? ClassSectionId { get; set; } }
    // Assign a class time to an existing enrollment: the server
    // find-or-creates the section for course + module (inferred from
    // the current section when omitted) + batch + branch at this slot.
    public class AssignTimeRequest
    {
        [Range(1, int.MaxValue)] public int TimeSlotId { get; set; }
        public int? ModuleId { get; set; }
    }
    public class BulkAssignTimeRequest
    {
        [Required] public List<int> EnrollmentIds { get; set; } = new List<int>();
        [Range(1, int.MaxValue)] public int TimeSlotId { get; set; }
        public int? ModuleId { get; set; }
    }
    public class RecordPaymentRequest
    {
        [Range(1, int.MaxValue)] public int StudentId { get; set; }
        [Range(1, int.MaxValue)] public int EnrollmentId { get; set; }
        [Range(typeof(decimal), "0.01", "99999999")] public decimal Amount { get; set; }
        [StringLength(50)] public string PaymentMethod { get; set; } = "Cash";
        [StringLength(100)] public string RecordedBy { get; set; } = string.Empty;
        [StringLength(2000)] public string Notes { get; set; } = string.Empty;
        [StringLength(80)] public string? IdempotencyKey { get; set; }
        // A month tag unless ApplyToFeeMonth is explicitly requested.
        [StringLength(7)] public string? FeeMonth { get; set; }
        public bool ApplyToFeeMonth { get; set; }
    }
    public class BulkMoveBatchRequest
    {
        [Required] public List<int> EnrollmentIds { get; set; } = new List<int>();
        [Range(1, int.MaxValue)] public int TargetIntakeId { get; set; }
        public int? TargetSectionId { get; set; }
    }
    public class AttendanceMarkItem
    {
        [Range(1, int.MaxValue)] public int StudentId { get; set; }
        [Range(1, int.MaxValue)] public int EnrollmentId { get; set; }
        [Required, StringLength(20)] public string Status { get; set; } = "Present";
    }
    public class AttendanceMarkRequest
    {
        [Range(1, int.MaxValue)] public int ClassSectionId { get; set; }
        public DateTime Date { get; set; }
        [Required] public List<AttendanceMarkItem> Marks { get; set; } = new List<AttendanceMarkItem>();
    }
    public class VoidPaymentRequest
    {
        [Required, StringLength(255)] public string Reason { get; set; } = string.Empty;
    }
    public class CreateExamRequest
    {
        [StringLength(120)] public string Title { get; set; } = string.Empty;
        [Range(1, int.MaxValue)] public int CourseId { get; set; }
        public int? ModuleId { get; set; }
        public List<int> ComponentModuleIds { get; set; } = new List<int>();
        [Range(1, int.MaxValue)] public int IntakeId { get; set; }
        public DateTime ExamDate { get; set; }
        [Range(typeof(decimal), "0.01", "9999")] public decimal MaxMarks { get; set; } = 100;
        [Range(typeof(decimal), "0", "9999")] public decimal PassMarks { get; set; } = 50;
        [StringLength(2000)] public string Remarks { get; set; } = string.Empty;
    }
    public class RecordMarksRequest
    {
        [Range(1, int.MaxValue)] public int StudentId { get; set; }
        [Range(1, int.MaxValue)] public int EnrollmentId { get; set; }
        [Range(typeof(decimal), "0", "9999")] public decimal MarksObtained { get; set; }
        public bool IsAbsent { get; set; }
        [StringLength(2000)] public string Remarks { get; set; } = string.Empty;
    }
    // Student-first Exams & Grading: record one student's mark for one
    // component exam; the exam record is found or created behind the scenes.
    public class RecordStudentMarkRequest
    {
        [Range(1, int.MaxValue)] public int EnrollmentId { get; set; }
        public List<int> ComponentModuleIds { get; set; } = new List<int>();
        [Range(typeof(decimal), "0", "9999")] public decimal MarksObtained { get; set; }
        public bool IsAbsent { get; set; }
        [StringLength(2000)] public string Remarks { get; set; } = string.Empty;
    }
    public class BulkRecordMarksRequest
    {
        [Required] public List<RecordMarksRequest> Results { get; set; } = new List<RecordMarksRequest>();
    }
    public class IssueCertificateRequest
    {
        [Range(1, int.MaxValue)] public int StudentId { get; set; }
        [Range(1, int.MaxValue)] public int EnrollmentId { get; set; }
        public int CourseId { get; set; }
        public int IntakeId { get; set; }
        [StringLength(80)] public string Classification { get; set; } = string.Empty;
        public bool CertificateFeePaid { get; set; }
        [StringLength(2000)] public string Notes { get; set; } = string.Empty;
    }
    public class RevokeCertificateRequest
    {
        [Required, StringLength(255)] public string Reason { get; set; } = string.Empty;
    }
    public class GradeScaleRequest
    {
        [Required, StringLength(10)] public string Grade { get; set; } = string.Empty;
        [Range(typeof(decimal), "0", "100")] public decimal MinPercentage { get; set; }
        [Range(typeof(decimal), "0", "100")] public decimal MaxPercentage { get; set; }
        [Range(typeof(decimal), "0", "10")] public decimal GradePoint { get; set; }
        [StringLength(100)] public string Description { get; set; } = string.Empty;
    }
    public class FeeStructureItemRequest
    {
        [Required, StringLength(80)] public string ItemName { get; set; } = string.Empty;
        [Range(typeof(decimal), "0", "99999999")] public decimal Amount { get; set; }
        [Range(1, 1000)] public int SequenceOrder { get; set; } = 1;
        [Range(1, 60)] public int DueMonth { get; set; } = 1;
    }
    public class FeeStructureRequest
    {
        [Range(1, int.MaxValue)] public int CourseId { get; set; }
        public int? IntakeId { get; set; }
        [Required, StringLength(100)] public string Name { get; set; } = string.Empty;
        public List<FeeStructureItemRequest> Items { get; set; } = new List<FeeStructureItemRequest>();
    }

    // Student bulk upload: one request = one chunk of rows for ONE class
    // (branch + course + component + batch + class time chosen for the
    // whole file). The client sends chunks (500 rows) with the same
    // ImportId so a retried chunk cannot double-record first payments.
    public class BulkImportStudentsRequest
    {
        [StringLength(64)] public string ImportId { get; set; } = string.Empty;
        [Range(1, int.MaxValue)] public int BranchId { get; set; }
        [Range(1, int.MaxValue)] public int CourseId { get; set; }
        public int? ModuleId { get; set; }
        [Range(1, int.MaxValue)] public int IntakeId { get; set; }
        [Range(1, int.MaxValue)] public int TimeSlotId { get; set; }
        public DateTime? StartDate { get; set; }
        public bool MatchByName { get; set; }
        [Required] public List<BulkImportStudentRow> Rows { get; set; } = new List<BulkImportStudentRow>();
    }
    public class BulkImportStudentRow
    {
        // 1-based row number in the uploaded file (header excluded),
        // echoed back so errors point at the spreadsheet row.
        public int RowIndex { get; set; }
        [StringLength(200)] public string FullName { get; set; } = string.Empty;
        [StringLength(50)] public string Phone { get; set; } = string.Empty;
        [StringLength(20)] public string Gender { get; set; } = string.Empty;
        public decimal? FirstPayment { get; set; }
        public DateOnly? PaymentDate { get; set; }
        [StringLength(50)] public string PaymentMethod { get; set; } = string.Empty;
        public decimal? Discount { get; set; }
    }
}
