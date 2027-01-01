using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace TanaadCollege.Api.Models
{
    public class User
    {
        public int Id { get; set; }
        [Required, MaxLength(50)]
        public string Username { get; set; } = string.Empty;
        [Required, MaxLength(100)]
        public string Email { get; set; } = string.Empty;
        [Required]
        public string PasswordHash { get; set; } = string.Empty;
        [Required, MaxLength(100)]
        public string FullName { get; set; } = string.Empty;
        public int RoleId { get; set; }
        public Role? Role { get; set; }
        // Null for Manager (sees all branches); set for branch users.
        public int? BranchId { get; set; }
        public Branch? Branch { get; set; }
        public bool IsActive { get; set; } = true;
        public int TokenVersion { get; set; } = 1;
        public DateTime? LastLoginAt { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }

    public class Role
    {
        public int Id { get; set; }
        [Required, MaxLength(50)]
        public string Name { get; set; } = string.Empty; // "Manager", "Cashier", "Teacher"
        [MaxLength(200)]
        public string Description { get; set; } = string.Empty;
    }

    public class Branch
    {
        public int Id { get; set; }
        [Required, MaxLength(100)]
        public string Name { get; set; } = string.Empty; // "Tanaad Campus One", "Tanaad Campus 2"
        [MaxLength(20)]
        public string Code { get; set; } = string.Empty;
        public string Address { get; set; } = string.Empty;
        public string Phone { get; set; } = string.Empty;
        public bool IsActive { get; set; } = true;
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }

    public class Student
    {
        public int Id { get; set; }
        [Required, MaxLength(30)]
        public string StudentId { get; set; } = string.Empty; // Unique permanent e.g. TC-000123
        [Required, MaxLength(120)]
        public string FullName { get; set; } = string.Empty;
        [MaxLength(10)]
        public string Gender { get; set; } = string.Empty;
        [MaxLength(30)]
        public string Phone { get; set; } = string.Empty;
        [MaxLength(100)]
        public string City { get; set; } = "Hargeisa";
        public DateTime RegistrationDate { get; set; } = DateTime.UtcNow;
        [MaxLength(500)]
        public string PhotoUrl { get; set; } = string.Empty;
        [MaxLength(30)]
        public string Status { get; set; } = "Active"; // Active, Inactive, Completed, Suspended
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public int? BranchId { get; set; }
        public Branch? Branch { get; set; }
        public int? OriginalBranchId { get; set; }
        public Branch? OriginalBranch { get; set; }

        // Navigation
        public ICollection<Enrollment> Enrollments { get; set; } = new List<Enrollment>();
        public ICollection<Payment> Payments { get; set; } = new List<Payment>();
        public ICollection<ExamResult> ExamResults { get; set; } = new List<ExamResult>();
        public ICollection<Certificate> Certificates { get; set; } = new List<Certificate>();
    }

    public class CourseCategory
    {
        public int Id { get; set; }
        [Required, MaxLength(100)]
        public string Name { get; set; } = string.Empty; // "Advanced Courses", "Diploma in ICT", "Basic Computer Application"
        [Required, MaxLength(30)]
        public string Code { get; set; } = string.Empty;
        [MaxLength(500)]
        public string Description { get; set; } = string.Empty;
        public bool HasExams { get; set; } = true; // Advanced courses = false
        [MaxLength(100)]
        public string DefaultDays { get; set; } = "Saturday to Wednesday"; // or Thursday and Friday
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        public ICollection<Course> Courses { get; set; } = new List<Course>();
    }

    public class Course
    {
        public int Id { get; set; }
        [Required, MaxLength(120)]
        public string Name { get; set; } = string.Empty;
        [Required, MaxLength(30)]
        public string Code { get; set; } = string.Empty;
        public int CategoryId { get; set; }
        public CourseCategory? Category { get; set; }
        public string Description { get; set; } = string.Empty;
        public int DurationMonths { get; set; }
        [Column(TypeName = "decimal(10,2)")]
        public decimal DefaultFee { get; set; }
        public bool HasExams { get; set; } = true;
        public bool CertificateRequired { get; set; } = true;
        [MaxLength(50)]
        public string DefaultScheduleType { get; set; } = "Normal"; // Normal, Weekend, Both
        public bool IsActive { get; set; } = true;
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        // Null = shared across all branches.
        public int? BranchId { get; set; }
        public Branch? Branch { get; set; }

        public ICollection<CurriculumModule> Modules { get; set; } = new List<CurriculumModule>();
        public ICollection<ClassSection> ClassSections { get; set; } = new List<ClassSection>();
        public ICollection<Enrollment> Enrollments { get; set; } = new List<Enrollment>();
    }

    public class CurriculumModule
    {
        public int Id { get; set; }
        public int CourseId { get; set; }
        public Course? Course { get; set; }
        [Required, MaxLength(120)]
        public string Name { get; set; } = string.Empty;
        public string Description { get; set; } = string.Empty;
        public int DurationMonths { get; set; } = 1;
        public int SequenceOrder { get; set; } = 1;
        public int StartMonth { get; set; } = 1;
        public int EndMonth { get; set; } = 1;
        public bool ExamRequired { get; set; } = true;
        public bool IsActive { get; set; } = true;
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }

    public class Intake
    {
        public int Id { get; set; }
        [Required, MaxLength(40)]
        public string Code { get; set; } = string.Empty; // e.g. BATCH-2027-01
        [Required, MaxLength(100)]
        public string Name { get; set; } = string.Empty; // e.g. January 2027 Intake
        public DateTime StartDate { get; set; }
        public DateTime EndDate { get; set; }
        public bool RegistrationOpen { get; set; } = true;
        public string Notes { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        // Null = shared across all branches.
        public int? BranchId { get; set; }
        public Branch? Branch { get; set; }

        public ICollection<Enrollment> Enrollments { get; set; } = new List<Enrollment>();
        public ICollection<ClassSection> ClassSections { get; set; } = new List<ClassSection>();
    }

    public class Room
    {
        public int Id { get; set; }
        [Required, MaxLength(60)]
        public string Name { get; set; } = string.Empty; // Room 1, Room 2, Lab 1, etc.
        public int Capacity { get; set; } = 30;
        [MaxLength(30)]
        public string Status { get; set; } = "Available"; // Available, Maintenance
        public string Notes { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        public ICollection<ClassSchedule> ClassSchedules { get; set; } = new List<ClassSchedule>();
    }

    public class Instructor
    {
        public int Id { get; set; }
        [Required, MaxLength(120)]
        public string Name { get; set; } = string.Empty;
        [MaxLength(30)]
        public string Phone { get; set; } = string.Empty;
        [MaxLength(120)]
        public string Email { get; set; } = string.Empty;
        [MaxLength(120)]
        public string Specialization { get; set; } = string.Empty;
        [MaxLength(30)]
        public string Status { get; set; } = "Active"; // Active, Inactive
        public string Notes { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        public ICollection<ClassSchedule> ClassSchedules { get; set; } = new List<ClassSchedule>();
    }

    public class TimeSlot
    {
        public int Id { get; set; }
        [Required, MaxLength(60)]
        public string Name { get; set; } = string.Empty; // "08:00 AM - 09:00 AM"
        public TimeSpan StartTime { get; set; } // 08:00:00
        public TimeSpan EndTime { get; set; }   // 09:00:00
        [MaxLength(30)]
        public string SessionType { get; set; } = "Morning"; // Morning, Afternoon, Evening
        public bool IsActive { get; set; } = true;
    }

    public class ClassSection
    {
        public int Id { get; set; }
        [Required, MaxLength(80)]
        public string SectionName { get; set; } = string.Empty; // "Section A", "Section B"
        public int CourseId { get; set; }
        public Course? Course { get; set; }
        public int? ModuleId { get; set; }
        public CurriculumModule? Module { get; set; }
        public int IntakeId { get; set; }
        public Intake? Intake { get; set; }
        public int? InstructorId { get; set; }
        public Instructor? Instructor { get; set; }
        public int? RoomId { get; set; }
        public Room? Room { get; set; }
        public int MaxCapacity { get; set; } = 30;
        [MaxLength(30)]
        public string Status { get; set; } = "Active";
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public int? BranchId { get; set; }
        public Branch? Branch { get; set; }

        public ICollection<ClassSchedule> Schedules { get; set; } = new List<ClassSchedule>();
        public ICollection<EnrollmentSection> EnrollmentSections { get; set; } = new List<EnrollmentSection>();
    }

    public class ClassSchedule
    {
        public int Id { get; set; }
        public int ClassSectionId { get; set; }
        public ClassSection? ClassSection { get; set; }
        [Required, MaxLength(20)]
        public string DayOfWeek { get; set; } = "Saturday"; // Saturday, Sunday, Monday, Tuesday, Wednesday, Thursday, Friday
        public int TimeSlotId { get; set; }
        public TimeSlot? TimeSlot { get; set; }
        public int? RoomId { get; set; }
        public Room? Room { get; set; }
        public int? InstructorId { get; set; }
        public Instructor? Instructor { get; set; }
    }

    public class Enrollment
    {
        public int Id { get; set; }
        public int StudentId { get; set; }
        public Student? Student { get; set; }
        public int CourseId { get; set; }
        public Course? Course { get; set; }
        public int IntakeId { get; set; }
        public Intake? Intake { get; set; }
        public int? PrimarySectionId { get; set; }
        public ClassSection? PrimarySection { get; set; }
        [MaxLength(30)]
        public string ScheduleType { get; set; } = "Normal"; // Normal, Weekend
        public DateTime StartDate { get; set; }
        public DateTime ExpectedEndDate { get; set; }
        public bool UsesNineMonthDiplomaPlan { get; set; }
        [Column(TypeName = "decimal(10,2)")]
        public decimal TuitionFee { get; set; }
        [Column(TypeName = "decimal(10,2)")]
        public decimal Discount { get; set; } = 0;
        [Column(TypeName = "decimal(10,2)")]
        public decimal CertificateFee { get; set; } = 0;
        [Column(TypeName = "decimal(10,2)")]
        public decimal TotalExpectedAmount { get; set; } // (TuitionFee + CertificateFee - Discount)
        [MaxLength(30)]
        public string Status { get; set; } = "Active"; // Active, Completed, Dropped, Suspended
        public DateTime? CompletedAt { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public int? BranchId { get; set; }
        public Branch? Branch { get; set; }

        public ICollection<EnrollmentSection> EnrollmentSections { get; set; } = new List<EnrollmentSection>();
        public ICollection<Payment> Payments { get; set; } = new List<Payment>();
        public ICollection<ExamResult> ExamResults { get; set; } = new List<ExamResult>();
        public ICollection<Certificate> Certificates { get; set; } = new List<Certificate>();
    }

    public class EnrollmentSection
    {
        public int Id { get; set; }
        public int EnrollmentId { get; set; }
        public Enrollment? Enrollment { get; set; }
        public int ClassSectionId { get; set; }
        public ClassSection? ClassSection { get; set; }
        public DateTime EnrolledAt { get; set; } = DateTime.UtcNow;
    }

    public class Payment
    {
        public int Id { get; set; }
        [Required, MaxLength(40)]
        public string ReceiptNumber { get; set; } = string.Empty; // Unique REC-2027-00001
        public int StudentId { get; set; }
        public Student? Student { get; set; }
        public int EnrollmentId { get; set; }
        public Enrollment? Enrollment { get; set; }
        [Column(TypeName = "decimal(10,2)")]
        public decimal Amount { get; set; }
        public DateTime PaymentDate { get; set; } = DateTime.UtcNow;
        [MaxLength(50)]
        public string PaymentMethod { get; set; } = "Cash"; // Cash, Zaad, E-Dahab, Bank Transfer
        public string Notes { get; set; } = string.Empty;
        [MaxLength(100)]
        public string RecordedBy { get; set; } = "Manager";
        [Column(TypeName = "decimal(10,2)")]
        public decimal PreviousBalance { get; set; }
        [Column(TypeName = "decimal(10,2)")]
        public decimal RemainingBalance { get; set; }
        [MaxLength(80)]
        public string? IdempotencyKey { get; set; }
        public bool IsVoided { get; set; }
        [MaxLength(255)]
        public string VoidReason { get; set; } = string.Empty;
        public DateTime? VoidedAt { get; set; }
        [MaxLength(100)]
        public string VoidedBy { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public int? BranchId { get; set; }
        public Branch? Branch { get; set; }
        // Fee month this payment covers, yyyy-MM; "" for legacy rows.
        [MaxLength(7)]
        public string FeeMonth { get; set; } = string.Empty;
        public bool ApplyToFeeMonth { get; set; }
    }

    public class FeeStructure
    {
        public int Id { get; set; }
        public int CourseId { get; set; }
        public Course? Course { get; set; }
        public int? IntakeId { get; set; }
        public Intake? Intake { get; set; }
        [Required, MaxLength(100)]
        public string Name { get; set; } = string.Empty;
        public ICollection<FeeStructureItem> Items { get; set; } = new List<FeeStructureItem>();
    }

    public class FeeStructureItem
    {
        public int Id { get; set; }
        public int FeeStructureId { get; set; }
        public FeeStructure? FeeStructure { get; set; }
        [Required, MaxLength(80)]
        public string ItemName { get; set; } = string.Empty; // "Month 1 Fee", "Certificate Fee"
        [Column(TypeName = "decimal(10,2)")]
        public decimal Amount { get; set; }
        public int SequenceOrder { get; set; }
        public int DueMonth { get; set; }
    }

    public class Exam
    {
        public int Id { get; set; }
        [Required, MaxLength(120)]
        public string Title { get; set; } = string.Empty;
        public int CourseId { get; set; }
        public Course? Course { get; set; }
        public int? ModuleId { get; set; }
        public CurriculumModule? Module { get; set; }
        // Combined-component exams (Diploma A+ Month 1+2, Web Design +
        // Web Development) cover more than one module: ModuleId keeps the
        // first for compatibility, these carry the full grouping.
        [MaxLength(200)]
        public string ComponentName { get; set; } = string.Empty;
        [MaxLength(200)]
        public string ComponentModuleIds { get; set; } = string.Empty;
        public int IntakeId { get; set; }
        public Intake? Intake { get; set; }
        public DateTime ExamDate { get; set; }
        [Column(TypeName = "decimal(6,2)")]
        public decimal MaxMarks { get; set; } = 100;
        [Column(TypeName = "decimal(6,2)")]
        public decimal PassMarks { get; set; } = 50;
        public string Remarks { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        public ICollection<ExamResult> Results { get; set; } = new List<ExamResult>();
    }

    public class ExamResult
    {
        public int Id { get; set; }
        public int ExamId { get; set; }
        public Exam? Exam { get; set; }
        public int StudentId { get; set; }
        public Student? Student { get; set; }
        public int EnrollmentId { get; set; }
        public Enrollment? Enrollment { get; set; }
        [Column(TypeName = "decimal(6,2)")]
        public decimal MarksObtained { get; set; }
        [Column(TypeName = "decimal(6,2)")]
        public decimal MaxMarks { get; set; } = 100;
        [Column(TypeName = "decimal(5,2)")]
        public decimal Percentage { get; set; }
        [MaxLength(10)]
        public string Grade { get; set; } = "F"; // A, B, C, D, F
        public bool IsPass { get; set; }
        public bool IsAbsent { get; set; }
        public string Remarks { get; set; } = string.Empty;
        public DateTime GradedAt { get; set; } = DateTime.UtcNow;
    }

    public class GradeScale
    {
        public int Id { get; set; }
        [Required, MaxLength(10)]
        public string Grade { get; set; } = string.Empty; // "A+", "A", "B", "C", "D", "F"
        [Column(TypeName = "decimal(5,2)")]
        public decimal MinPercentage { get; set; }
        [Column(TypeName = "decimal(5,2)")]
        public decimal MaxPercentage { get; set; }
        [Column(TypeName = "decimal(4,2)")]
        public decimal GradePoint { get; set; }
        [MaxLength(100)]
        public string Description { get; set; } = string.Empty;
    }

    public class Certificate
    {
        public int Id { get; set; }
        [Required, MaxLength(50)]
        public string CertificateNumber { get; set; } = string.Empty; // TC-CERT-2027-00001
        public int StudentId { get; set; }
        public Student? Student { get; set; }
        public int EnrollmentId { get; set; }
        public Enrollment? Enrollment { get; set; }
        public int CourseId { get; set; }
        public Course? Course { get; set; }
        public int IntakeId { get; set; }
        public Intake? Intake { get; set; }
        public DateTime IssueDate { get; set; } = DateTime.UtcNow;
        [MaxLength(80)]
        public string Classification { get; set; } = "Distinction"; // Distinction, Merit, Pass
        public bool CertificateFeePaid { get; set; } = true;
        public bool IsRevoked { get; set; }
        public DateTime? RevokedAt { get; set; }
        [MaxLength(255)]
        public string RevokeReason { get; set; } = string.Empty;
        public string Notes { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }

    public class AttendanceRecord
    {
        public int Id { get; set; }
        public int ClassSectionId { get; set; }
        public ClassSection? ClassSection { get; set; }
        public int StudentId { get; set; }
        public Student? Student { get; set; }
        public int EnrollmentId { get; set; }
        public Enrollment? Enrollment { get; set; }
        public DateTime Date { get; set; }
        [MaxLength(20)]
        public string Status { get; set; } = "Present"; // Present, Absent, Late, Excused
        [MaxLength(100)]
        public string MarkedBy { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    }

    // Internal key/value markers (never shown in the UI or API).
    // Currently holds the applied production-reset token so the
    // one-time wipe cannot run twice and seeded test batches are
    // never resurrected after the production fresh start.
    public class SystemSetting
    {
        public int Id { get; set; }
        [Required, MaxLength(100)]
        public string Key { get; set; } = string.Empty;
        public string Value { get; set; } = string.Empty;
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    }

    public class BranchTransfer
    {
        public int Id { get; set; }
        public int StudentId { get; set; }
        public Student? Student { get; set; }
        public int? FromBranchId { get; set; }
        public Branch? FromBranch { get; set; }
        public int ToBranchId { get; set; }
        public Branch? ToBranch { get; set; }
        [MaxLength(100)]
        public string TransferredBy { get; set; } = string.Empty;
        public string Notes { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }
}
