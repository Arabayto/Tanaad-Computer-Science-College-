using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using TanaadCollege.Api.Data;
using TanaadCollege.Api.Models;

namespace TanaadCollege.Api.Services
{
    public class PaymentReceiptDto
    {
        public int PaymentId { get; set; }
        public string ReceiptNumber { get; set; } = string.Empty;
        public string StudentId { get; set; } = string.Empty;
        public string StudentName { get; set; } = string.Empty;
        public string CourseName { get; set; } = string.Empty;
        public string IntakeName { get; set; } = string.Empty;
        public DateTime PaymentDate { get; set; }
        public decimal AmountPaid { get; set; }
        public string PaymentMethod { get; set; } = string.Empty;
        public decimal TotalExpected { get; set; }
        public decimal PreviousBalance { get; set; }
        public decimal RemainingBalance { get; set; }
        public string RecordedBy { get; set; } = string.Empty;
        public string Notes { get; set; } = string.Empty;
        public string CollegeName { get; set; } = "Tanaad College";
        public string CollegeTagline { get; set; } = "Center of Leading IT & Technology";
    }

    public class EnrollmentBalanceDto
    {
        public int EnrollmentId { get; set; }
        public string StudentId { get; set; } = string.Empty;
        public string StudentName { get; set; } = string.Empty;
        public string CourseName { get; set; } = string.Empty;
        public string IntakeName { get; set; } = string.Empty;
        public decimal TuitionFee { get; set; }
        public decimal Discount { get; set; }
        public decimal CertificateFee { get; set; }
        public decimal TotalExpectedAmount { get; set; }
        public decimal TotalPaid { get; set; }
        public decimal RemainingBalance { get; set; }
        public string PaymentStatus { get; set; } = "Unpaid"; // Unpaid, Partial, Paid
        public List<Payment> Payments { get; set; } = new List<Payment>();
    }

    public interface IFeeLedgerService
    {
        Task<PaymentReceiptDto> RecordPaymentAsync(int studentId, int enrollmentId, decimal amount, string paymentMethod, string recordedBy, string notes);
        Task<EnrollmentBalanceDto> GetEnrollmentBalanceAsync(int enrollmentId);
        Task<List<PaymentReceiptDto>> GetStudentPaymentHistoryAsync(int studentId);
        Task<PaymentReceiptDto?> GetReceiptByNumberAsync(string receiptNumber);
    }

    public class FeeLedgerService : IFeeLedgerService
    {
        private readonly TanaadDbContext _db;

        public FeeLedgerService(TanaadDbContext db)
        {
            _db = db;
        }

        public async Task<PaymentReceiptDto> RecordPaymentAsync(
            int studentId, 
            int enrollmentId, 
            decimal amount, 
            string paymentMethod, 
            string recordedBy, 
            string notes)
        {
            if (amount <= 0)
            {
                throw new ArgumentException("Payment amount must be greater than zero.");
            }

            var student = await _db.Students.FindAsync(studentId);
            if (student == null) throw new InvalidOperationException($"Student #{studentId} not found.");

            var enrollment = await _db.Enrollments
                .Include(e => e.Course)
                .Include(e => e.Intake)
                .Include(e => e.Payments)
                .FirstOrDefaultAsync(e => e.Id == enrollmentId);

            if (enrollment == null) throw new InvalidOperationException($"Enrollment #{enrollmentId} not found.");
            if (enrollment.StudentId != studentId) throw new InvalidOperationException("Enrollment does not belong to specified student.");

            // Calculate current total paid before this new transaction
            decimal previousTotalPaid = enrollment.Payments.Sum(p => p.Amount);
            decimal previousBalance = enrollment.TotalExpectedAmount - previousTotalPaid;
            if (previousBalance < 0) previousBalance = 0;

            // Generate unique receipt number
            string year = DateTime.UtcNow.Year.ToString();
            int paymentCountForYear = await _db.Payments.CountAsync(p => p.PaymentDate.Year == DateTime.UtcNow.Year);
            string receiptNumber = $"REC-{year}-{(paymentCountForYear + 1):D5}";

            var payment = new Payment
            {
                ReceiptNumber = receiptNumber,
                StudentId = studentId,
                EnrollmentId = enrollmentId,
                Amount = amount,
                PaymentDate = DateTime.UtcNow,
                PaymentMethod = string.IsNullOrWhiteSpace(paymentMethod) ? "Cash" : paymentMethod,
                RecordedBy = string.IsNullOrWhiteSpace(recordedBy) ? "Admin" : recordedBy,
                Notes = notes ?? string.Empty,
                CreatedAt = DateTime.UtcNow
            };

            _db.Payments.Add(payment);
            await _db.SaveChangesAsync();

            decimal newTotalPaid = previousTotalPaid + amount;
            decimal remainingBalance = enrollment.TotalExpectedAmount - newTotalPaid;
            if (remainingBalance < 0) remainingBalance = 0;

            return new PaymentReceiptDto
            {
                PaymentId = payment.Id,
                ReceiptNumber = receiptNumber,
                StudentId = student.StudentId,
                StudentName = student.FullName,
                CourseName = enrollment.Course?.Name ?? "Course",
                IntakeName = enrollment.Intake?.Name ?? "Intake",
                PaymentDate = payment.PaymentDate,
                AmountPaid = amount,
                PaymentMethod = payment.PaymentMethod,
                TotalExpected = enrollment.TotalExpectedAmount,
                PreviousBalance = previousBalance,
                RemainingBalance = remainingBalance,
                RecordedBy = payment.RecordedBy,
                Notes = payment.Notes
            };
        }

        public async Task<EnrollmentBalanceDto> GetEnrollmentBalanceAsync(int enrollmentId)
        {
            var enrollment = await _db.Enrollments
                .Include(e => e.Student)
                .Include(e => e.Course)
                .Include(e => e.Intake)
                .Include(e => e.Payments)
                .FirstOrDefaultAsync(e => e.Id == enrollmentId);

            if (enrollment == null) throw new InvalidOperationException($"Enrollment #{enrollmentId} not found.");

            decimal totalPaid = enrollment.Payments.Sum(p => p.Amount);
            decimal remaining = enrollment.TotalExpectedAmount - totalPaid;
            if (remaining < 0) remaining = 0;

            string status = "Unpaid";
            if (totalPaid >= enrollment.TotalExpectedAmount)
            {
                status = "Paid";
            }
            else if (totalPaid > 0)
            {
                status = "Partial";
            }

            return new EnrollmentBalanceDto
            {
                EnrollmentId = enrollment.Id,
                StudentId = enrollment.Student?.StudentId ?? "",
                StudentName = enrollment.Student?.FullName ?? "",
                CourseName = enrollment.Course?.Name ?? "",
                IntakeName = enrollment.Intake?.Name ?? "",
                TuitionFee = enrollment.TuitionFee,
                Discount = enrollment.Discount,
                CertificateFee = enrollment.CertificateFee,
                TotalExpectedAmount = enrollment.TotalExpectedAmount,
                TotalPaid = totalPaid,
                RemainingBalance = remaining,
                PaymentStatus = status,
                Payments = enrollment.Payments.OrderByDescending(p => p.PaymentDate).ToList()
            };
        }

        public async Task<List<PaymentReceiptDto>> GetStudentPaymentHistoryAsync(int studentId)
        {
            var payments = await _db.Payments
                .Include(p => p.Student)
                .Include(p => p.Enrollment)
                    .ThenInclude(e => e!.Course)
                .Include(p => p.Enrollment)
                    .ThenInclude(e => e!.Intake)
                .Where(p => p.StudentId == studentId)
                .OrderByDescending(p => p.PaymentDate)
                .ToListAsync();

            var list = new List<PaymentReceiptDto>();
            foreach (var p in payments)
            {
                list.Add(new PaymentReceiptDto
                {
                    PaymentId = p.Id,
                    ReceiptNumber = p.ReceiptNumber,
                    StudentId = p.Student?.StudentId ?? "",
                    StudentName = p.Student?.FullName ?? "",
                    CourseName = p.Enrollment?.Course?.Name ?? "",
                    IntakeName = p.Enrollment?.Intake?.Name ?? "",
                    PaymentDate = p.PaymentDate,
                    AmountPaid = p.Amount,
                    PaymentMethod = p.PaymentMethod,
                    TotalExpected = p.Enrollment?.TotalExpectedAmount ?? 0,
                    PreviousBalance = 0,
                    RemainingBalance = 0,
                    RecordedBy = p.RecordedBy,
                    Notes = p.Notes
                });
            }
            return list;
        }

        public async Task<PaymentReceiptDto?> GetReceiptByNumberAsync(string receiptNumber)
        {
            var p = await _db.Payments
                .Include(p => p.Student)
                .Include(p => p.Enrollment)
                    .ThenInclude(e => e!.Course)
                .Include(p => p.Enrollment)
                    .ThenInclude(e => e!.Intake)
                .Include(p => p.Enrollment)
                    .ThenInclude(e => e!.Payments)
                .FirstOrDefaultAsync(p => p.ReceiptNumber == receiptNumber);

            if (p == null || p.Enrollment == null) return null;

            // Compute ledger balances at this point in time
            var priorPayments = p.Enrollment.Payments
                .Where(x => x.PaymentDate < p.PaymentDate || (x.PaymentDate == p.PaymentDate && x.Id <= p.Id))
                .ToList();

            decimal totalPaidUpToThis = priorPayments.Sum(x => x.Amount);
            decimal previousTotalPaid = totalPaidUpToThis - p.Amount;
            decimal previousBalance = Math.Max(0, p.Enrollment.TotalExpectedAmount - previousTotalPaid);
            decimal remainingBalance = Math.Max(0, p.Enrollment.TotalExpectedAmount - totalPaidUpToThis);

            return new PaymentReceiptDto
            {
                PaymentId = p.Id,
                ReceiptNumber = p.ReceiptNumber,
                StudentId = p.Student?.StudentId ?? "",
                StudentName = p.Student?.FullName ?? "",
                CourseName = p.Enrollment.Course?.Name ?? "",
                IntakeName = p.Enrollment.Intake?.Name ?? "",
                PaymentDate = p.PaymentDate,
                AmountPaid = p.Amount,
                PaymentMethod = p.PaymentMethod,
                TotalExpected = p.Enrollment.TotalExpectedAmount,
                PreviousBalance = previousBalance,
                RemainingBalance = remainingBalance,
                RecordedBy = p.RecordedBy,
                Notes = p.Notes
            };
        }
    }
}
