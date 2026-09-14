using System;
using System.Collections.Generic;

namespace TanaadCollege.Api.DTOs
{
    public class LoginRequest
    {
        public string Username { get; set; } = string.Empty;
        public string Password { get; set; } = string.Empty;
    }

    public class LoginResponse
    {
        public int UserId { get; set; }
        public string Username { get; set; } = string.Empty;
        public string FullName { get; set; } = string.Empty;
        public string Role { get; set; } = string.Empty;
        public string Token { get; set; } = string.Empty;
    }

    public class ChangePasswordRequest
    {
        public string CurrentPassword { get; set; } = string.Empty;
        public string NewPassword { get; set; } = string.Empty;
    }

    public class CreateStudentRequest
    {
        public string? StudentId { get; set; } // Optional: auto-generated if omitted
        public string FullName { get; set; } = string.Empty;
        public string Gender { get; set; } = "Male";
        public DateTime? DateOfBirth { get; set; }
        public string Phone { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
        public string Address { get; set; } = string.Empty;
        public string City { get; set; } = "Mogadishu";
        public string PhotoUrl { get; set; } = string.Empty;
        public string Notes { get; set; } = string.Empty;
    }

    public class CreateCourseRequest
    {
        public string Name { get; set; } = string.Empty;
        public string Code { get; set; } = string.Empty;
        public int CategoryId { get; set; }
        public int DurationMonths { get; set; } = 2;
        public decimal DefaultFee { get; set; } = 15;
        public bool HasExams { get; set; } = true;
        public bool CertificateRequired { get; set; } = true;
        public string DefaultScheduleType { get; set; } = "Normal";
        public string Description { get; set; } = string.Empty;
    }

    public class CreateModuleRequest
    {
        public string Name { get; set; } = string.Empty;
        public string Description { get; set; } = string.Empty;
        public int DurationMonths { get; set; } = 1;
        public int SequenceOrder { get; set; } = 1;
        public int StartMonth { get; set; } = 1;
        public int EndMonth { get; set; } = 1;
        public bool ExamRequired { get; set; } = true;
    }

    public class CreateIntakeRequest
    {
        public string Code { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public DateTime StartDate { get; set; }
        public DateTime EndDate { get; set; }
        public bool RegistrationOpen { get; set; } = true;
        public string Notes { get; set; } = string.Empty;
    }

    public class CreateRoomRequest
    {
        public string Name { get; set; } = string.Empty;
        public int Capacity { get; set; } = 30;
        public string Status { get; set; } = "Available";
        public string Notes { get; set; } = string.Empty;
    }

    public class CreateInstructorRequest
    {
        public string Name { get; set; } = string.Empty;
        public string Phone { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
        public string Specialization { get; set; } = string.Empty;
        public string Status { get; set; } = "Active";
        public string Notes { get; set; } = string.Empty;
    }

    public class CreateClassSectionRequest
    {
        public string SectionName { get; set; } = string.Empty; // "Section A"
        public int CourseId { get; set; }
        public int? ModuleId { get; set; }
        public int IntakeId { get; set; }
        public int? InstructorId { get; set; }
        public int? RoomId { get; set; }
        public int MaxCapacity { get; set; } = 30;
    }

    public class CreateScheduleRequest
    {
        public int ClassSectionId { get; set; }
        public string DayOfWeek { get; set; } = "Saturday";
        public int TimeSlotId { get; set; }
        public int? RoomId { get; set; }
        public int? InstructorId { get; set; }
    }

    public class CreateEnrollmentRequest
    {
        public int StudentId { get; set; }
        public int CourseId { get; set; }
        public int IntakeId { get; set; }
        public int? PrimarySectionId { get; set; }
        public string ScheduleType { get; set; } = "Normal";
        public DateTime StartDate { get; set; }
        public DateTime ExpectedEndDate { get; set; }
        public decimal? TuitionFee { get; set; }
        public decimal Discount { get; set; } = 0;
        public decimal CertificateFee { get; set; } = 0;
    }

    public class RecordPaymentRequest
    {
        public int StudentId { get; set; }
        public int EnrollmentId { get; set; }
        public decimal Amount { get; set; }
        public string PaymentMethod { get; set; } = "Cash";
        public string RecordedBy { get; set; } = "Admin";
        public string Notes { get; set; } = string.Empty;
    }

    public class CreateExamRequest
    {
        public string Title { get; set; } = string.Empty;
        public int CourseId { get; set; }
        public int? ModuleId { get; set; }
        public int IntakeId { get; set; }
        public DateTime ExamDate { get; set; }
        public decimal MaxMarks { get; set; } = 100;
        public decimal PassMarks { get; set; } = 50;
        public string Remarks { get; set; } = string.Empty;
    }

    public class RecordMarksRequest
    {
        public int StudentId { get; set; }
        public int EnrollmentId { get; set; }
        public decimal MarksObtained { get; set; }
        public string Remarks { get; set; } = string.Empty;
    }

    public class IssueCertificateRequest
    {
        public int StudentId { get; set; }
        public int EnrollmentId { get; set; }
        public int CourseId { get; set; }
        public int IntakeId { get; set; }
        public string Classification { get; set; } = "Pass";
        public bool CertificateFeePaid { get; set; } = true;
        public string Notes { get; set; } = string.Empty;
    }
}
