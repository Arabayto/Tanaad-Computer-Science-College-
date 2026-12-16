using System;
using System.Collections.Generic;
using System.Globalization;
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
        // StudentId is the permanent student code (e.g. TC-000123), kept for
        // backward compatibility with the existing frontend/receipt layout.
        public string StudentId { get; set; } = string.Empty;
        public string StudentCode { get; set; } = string.Empty;
        public int StudentDbId { get; set; }
        public string StudentName { get; set; } = string.Empty;
        public int EnrollmentId { get; set; }
        public string CourseName { get; set; } = string.Empty;
        public string IntakeName { get; set; } = string.Empty;
        public DateTime PaymentDate { get; set; }
        public decimal AmountPaid { get; set; }
        public decimal Amount { get; set; }
        public string PaymentMethod { get; set; } = string.Empty;
        public decimal TotalExpected { get; set; }
        public decimal TotalPaid { get; set; }
        public decimal PreviousBalance { get; set; }
        public decimal RemainingBalance { get; set; }
        public string RecordedBy { get; set; } = string.Empty;
        public string Notes { get; set; } = string.Empty;
        public bool IsVoided { get; set; }
        public string VoidReason { get; set; } = string.Empty;
        public DateTime? VoidedAt { get; set; }
        public string VoidedBy { get; set; } = string.Empty;
        public string FeeMonth { get; set; } = string.Empty;
        public int? BranchId { get; set; }
        public string? BranchName { get; set; }
        public string StudentPhone { get; set; } = string.Empty;
        public string CollegeName { get; set; } = "Tanaad College";
        public string CollegeTagline { get; set; } = "Center of Leading IT & Technology";
    }

    public class EnrollmentBalanceDto
    {
        public int EnrollmentId { get; set; }
        public string StudentId { get; set; } = string.Empty;
        public string StudentCode { get; set; } = string.Empty;
        public int StudentDbId { get; set; }
        public string StudentName { get; set; } = string.Empty;
        public int CourseId { get; set; }
        public string CourseName { get; set; } = string.Empty;
        public int IntakeId { get; set; }
        public string IntakeName { get; set; } = string.Empty;
        public string EnrollmentStatus { get; set; } = string.Empty;
        public decimal TuitionFee { get; set; }
        public decimal Discount { get; set; }
        public decimal CertificateFee { get; set; }
        public decimal TotalExpectedAmount { get; set; }
        public decimal TotalPaid { get; set; }
        public decimal RemainingBalance { get; set; }
        public string PaymentStatus { get; set; } = "Unpaid"; // Unpaid, Partial, Paid
        // Includes voided payments (flagged IsVoided) for audit; they are
        // never counted in TotalPaid / RemainingBalance.
        public List<Payment> Payments { get; set; } = new List<Payment>();
        public MonthlyLedgerDto? MonthlyLedger { get; set; }
        public string StudentPhone { get; set; } = string.Empty;
        public int? BranchId { get; set; }
        public string? BranchName { get; set; }
    }

    public interface IFeeLedgerService
    {
        Task<PaymentReceiptDto> RecordPaymentAsync(int studentId, int enrollmentId, decimal amount, string paymentMethod, string recordedBy, string notes);
        Task<PaymentReceiptDto> RecordPaymentAsync(int studentId, int enrollmentId, decimal amount, string paymentMethod, string recordedBy, string notes, string? idempotencyKey);
        Task<PaymentReceiptDto> RecordPaymentAsync(int studentId, int enrollmentId, decimal amount, string paymentMethod, string recordedBy, string notes, string? idempotencyKey, string? feeMonth);
        Task<EnrollmentBalanceDto> GetEnrollmentBalanceAsync(int enrollmentId);
        Task<List<PaymentReceiptDto>> GetStudentPaymentHistoryAsync(int studentId);
        Task<PaymentReceiptDto?> GetReceiptByNumberAsync(string receiptNumber);
    }

    public class FeeLedgerService : IFeeLedgerService
    {
        private readonly TanaadDbContext _db;

        private static readonly string[] AllowedMethods =
            { "Cash", "Zaad", "E-Dahab", "Bank Transfer", "Card", "Other" };

        public FeeLedgerService(TanaadDbContext db)
        {
            _db = db;
        }

        // Backward-compatible overload (existing tests/callers).
        public Task<PaymentReceiptDto> RecordPaymentAsync(
            int studentId, int enrollmentId, decimal amount,
            string paymentMethod, string recordedBy, string notes)
            => RecordPaymentAsync(studentId, enrollmentId, amount, paymentMethod, recordedBy, notes, null, null);

        public Task<PaymentReceiptDto> RecordPaymentAsync(
            int studentId, int enrollmentId, decimal amount,
            string paymentMethod, string recordedBy, string notes,
            string? idempotencyKey)
            => RecordPaymentAsync(studentId, enrollmentId, amount, paymentMethod,
                recordedBy, notes, idempotencyKey, null);

        public async Task<PaymentReceiptDto> RecordPaymentAsync(
            int studentId,
            int enrollmentId,
            decimal amount,
            string paymentMethod,
            string recordedBy,
            string notes,
            string? idempotencyKey,
            string? feeMonth)
        {
            if (amount <= 0)
                throw new InvalidOperationException("Payment amount must be greater than zero.");
            if (amount != Math.Round(amount, 2))
                throw new InvalidOperationException("Payment amount must have at most two decimal places.");
            if (string.IsNullOrWhiteSpace(recordedBy))
                throw new InvalidOperationException("RecordedBy is required (taken from the signed-in user).");

            string method = CanonicalizeMethod(paymentMethod);
            string? key = string.IsNullOrWhiteSpace(idempotencyKey) ? null : idempotencyKey.Trim();
            if (key != null && key.Length > 80)
                throw new InvalidOperationException("IdempotencyKey must be at most 80 characters.");

            // Idempotent replay: return the original receipt instead of
            // recording the payment twice (double-click / network retry).
            if (key != null)
            {
                var existing = await FindByIdempotencyKeyAsync(key);
                if (existing != null)
                    return await ReceiptForExistingAsync(existing, studentId, enrollmentId, amount);
            }

            var student = await _db.Students.FindAsync(studentId);
            if (student == null)
                throw new KeyNotFoundException($"Student #{studentId} not found.");

            var enrollment = await _db.Enrollments
                .Include(e => e.Course)
                .Include(e => e.Intake)
                .FirstOrDefaultAsync(e => e.Id == enrollmentId);
            if (enrollment == null)
                throw new KeyNotFoundException($"Enrollment #{enrollmentId} not found.");
            if (enrollment.StudentId != studentId)
                throw new InvalidOperationException("Enrollment does not belong to the specified student.");

            string status = (enrollment.Status ?? string.Empty).Trim();
            if (!status.Equals("Active", StringComparison.OrdinalIgnoreCase) &&
                !status.Equals("Suspended", StringComparison.OrdinalIgnoreCase) &&
                !status.Equals("Completed", StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException(
                    $"Cannot record a payment for an enrollment with status '{enrollment.Status}'. " +
                    "Payments are only accepted for Active, Suspended or Completed enrollments.");
            }

            decimal totalPaidBefore = await _db.Payments
                .Where(p => p.EnrollmentId == enrollmentId && !p.IsVoided)
                .SumAsync(p => (decimal?)p.Amount) ?? 0m;
            decimal previousBalance = Math.Max(0m, enrollment.TotalExpectedAmount - totalPaidBefore);

            if (previousBalance <= 0)
                throw new InvalidOperationException(
                    "This enrollment is already fully settled; there is no balance remaining to pay.");
            if (amount > previousBalance)
                throw new InvalidOperationException(
                    $"Payment of {Money(amount)} exceeds the remaining balance of {Money(previousBalance)}. " +
                    "Overpayments are not accepted; record at most the remaining balance.");

            var now = DateTime.UtcNow;

            // Fee month: the supplied valid yyyy-MM wins; otherwise the
            // earliest month still carrying a balance; otherwise the
            // payment month itself.
            string resolvedFeeMonth;
            if (MonthlyLedgerService.IsValidFeeMonth(feeMonth))
            {
                resolvedFeeMonth = feeMonth!.Trim();
            }
            else
            {
                if (!string.IsNullOrWhiteSpace(feeMonth))
                    throw new InvalidOperationException("FeeMonth must be in yyyy-MM format.");
                var ledger = await new MonthlyLedgerService(_db).BuildAsync(enrollmentId);
                resolvedFeeMonth = ledger?.Months.FirstOrDefault(m => m.Balance > 0m)?.Month
                    ?? now.AddHours(3).ToString("yyyy-MM", CultureInfo.InvariantCulture);
            }

            var payment = new Payment
            {
                // Placeholder keeps the unique index satisfied until the real
                // sequential number (derived from the row id) is assigned.
                ReceiptNumber = "TMP-" + Guid.NewGuid().ToString("N"),
                StudentId = studentId,
                EnrollmentId = enrollmentId,
                Amount = amount,
                PaymentDate = now,
                PaymentMethod = method,
                RecordedBy = recordedBy.Trim(),
                Notes = notes ?? string.Empty,
                PreviousBalance = previousBalance,
                RemainingBalance = previousBalance - amount,
                IdempotencyKey = key,
                BranchId = student.BranchId ?? enrollment.BranchId,
                FeeMonth = resolvedFeeMonth,
                CreatedAt = now
            };

            using var transaction = _db.Database.IsRelational()
                ? await _db.Database.BeginTransactionAsync()
                : null;
            try
            {
                _db.Payments.Add(payment);
                await _db.SaveChangesAsync();

                payment.ReceiptNumber = $"REC-{now.Year}-{payment.Id:D5}";
                await _db.SaveChangesAsync();

                if (transaction != null) await transaction.CommitAsync();
            }
            catch (DbUpdateException) when (key != null)
            {
                // Lost a race against a concurrent request with the same
                // idempotency key: roll back and return the winner's receipt.
                if (transaction != null) await transaction.RollbackAsync();
                _db.ChangeTracker.Clear();
                var existing = await FindByIdempotencyKeyAsync(key);
                if (existing == null) throw;
                return await ReceiptForExistingAsync(existing, studentId, enrollmentId, amount);
            }

            return BuildReceipt(payment, student, enrollment,
                payment.PreviousBalance, payment.RemainingBalance,
                totalPaidBefore + amount);
        }

        public async Task<EnrollmentBalanceDto> GetEnrollmentBalanceAsync(int enrollmentId)
        {
            var enrollment = await _db.Enrollments
                .Include(e => e.Student)
                .Include(e => e.Course)
                .Include(e => e.Intake)
                .Include(e => e.Payments)
                .FirstOrDefaultAsync(e => e.Id == enrollmentId);

            if (enrollment == null)
                throw new KeyNotFoundException($"Enrollment #{enrollmentId} not found.");

            decimal totalPaid = enrollment.Payments.Where(p => !p.IsVoided).Sum(p => p.Amount);
            decimal remaining = Math.Max(0m, enrollment.TotalExpectedAmount - totalPaid);

            string paymentStatus = remaining <= 0 ? "Paid"
                : totalPaid > 0 ? "Partial"
                : "Unpaid";

            return new EnrollmentBalanceDto
            {
                EnrollmentId = enrollment.Id,
                StudentId = enrollment.Student?.StudentId ?? string.Empty,
                StudentCode = enrollment.Student?.StudentId ?? string.Empty,
                StudentDbId = enrollment.StudentId,
                StudentName = enrollment.Student?.FullName ?? string.Empty,
                CourseId = enrollment.CourseId,
                CourseName = enrollment.Course?.Name ?? string.Empty,
                IntakeId = enrollment.IntakeId,
                IntakeName = enrollment.Intake?.Name ?? string.Empty,
                EnrollmentStatus = enrollment.Status,
                TuitionFee = enrollment.TuitionFee,
                Discount = enrollment.Discount,
                CertificateFee = enrollment.CertificateFee,
                TotalExpectedAmount = enrollment.TotalExpectedAmount,
                TotalPaid = totalPaid,
                RemainingBalance = remaining,
                PaymentStatus = paymentStatus,
                StudentPhone = enrollment.Student?.Phone ?? string.Empty,
                BranchId = enrollment.BranchId ?? enrollment.Student?.BranchId,
                BranchName = await BranchNameAsync(enrollment.BranchId ?? enrollment.Student?.BranchId),
                MonthlyLedger = await new MonthlyLedgerService(_db).BuildAsync(enrollmentId),
                Payments = enrollment.Payments
                    .OrderByDescending(p => p.PaymentDate)
                    .ThenByDescending(p => p.Id)
                    .ToList()
            };
        }

        public async Task<List<PaymentReceiptDto>> GetStudentPaymentHistoryAsync(int studentId)
        {
            var student = await _db.Students.FindAsync(studentId);
            if (student == null)
                throw new KeyNotFoundException($"Student #{studentId} not found.");

            // Chronological, with running balances per enrollment. Voided
            // payments are included (flagged) but never counted.
            var payments = await _db.Payments
                .Include(p => p.Enrollment)
                    .ThenInclude(e => e!.Course)
                .Include(p => p.Enrollment)
                    .ThenInclude(e => e!.Intake)
                .Where(p => p.StudentId == studentId)
                .OrderBy(p => p.PaymentDate)
                .ThenBy(p => p.Id)
                .ToListAsync();

            var paidByEnrollment = new Dictionary<int, decimal>();
            var list = new List<PaymentReceiptDto>();
            foreach (var p in payments)
            {
                decimal expected = p.Enrollment?.TotalExpectedAmount ?? 0m;
                paidByEnrollment.TryGetValue(p.EnrollmentId, out decimal paidBefore);
                decimal previousBalance = Math.Max(0m, expected - paidBefore);

                decimal paidAfter = paidBefore;
                if (!p.IsVoided)
                {
                    paidAfter = paidBefore + p.Amount;
                    paidByEnrollment[p.EnrollmentId] = paidAfter;
                }
                decimal remainingBalance = Math.Max(0m, expected - paidAfter);

                list.Add(BuildReceipt(p, student, p.Enrollment,
                    previousBalance, remainingBalance, paidAfter));
            }
            return list;
        }

        public async Task<PaymentReceiptDto?> GetReceiptByNumberAsync(string receiptNumber)
        {
            if (string.IsNullOrWhiteSpace(receiptNumber)) return null;

            var payment = await _db.Payments
                .Include(p => p.Student)
                .Include(p => p.Enrollment)
                    .ThenInclude(e => e!.Course)
                .Include(p => p.Enrollment)
                    .ThenInclude(e => e!.Intake)
                .FirstOrDefaultAsync(p => p.ReceiptNumber == receiptNumber.Trim());

            if (payment == null || payment.Enrollment == null || payment.Student == null)
                return null;

            decimal previousBalance = payment.PreviousBalance;
            decimal remainingBalance = payment.RemainingBalance;

            // Legacy rows recorded before balances were stored: recompute
            // from the non-voided payments up to this one.
            if (previousBalance == 0m && remainingBalance == 0m && payment.Amount > 0)
            {
                decimal paidBefore = await _db.Payments
                    .Where(p => p.EnrollmentId == payment.EnrollmentId
                                && !p.IsVoided
                                && p.Id < payment.Id)
                    .SumAsync(p => (decimal?)p.Amount) ?? 0m;
                decimal expected = payment.Enrollment.TotalExpectedAmount;
                previousBalance = Math.Max(0m, expected - paidBefore);
                remainingBalance = payment.IsVoided
                    ? previousBalance
                    : Math.Max(0m, expected - paidBefore - payment.Amount);
            }

            decimal totalPaid = await _db.Payments
                .Where(p => p.EnrollmentId == payment.EnrollmentId && !p.IsVoided)
                .SumAsync(p => (decimal?)p.Amount) ?? 0m;

            return BuildReceipt(payment, payment.Student, payment.Enrollment,
                previousBalance, remainingBalance, totalPaid);
        }

        private async Task<Payment?> FindByIdempotencyKeyAsync(string key)
        {
            return await _db.Payments
                .Include(p => p.Student)
                .Include(p => p.Enrollment)
                    .ThenInclude(e => e!.Course)
                .Include(p => p.Enrollment)
                    .ThenInclude(e => e!.Intake)
                .FirstOrDefaultAsync(p => p.IdempotencyKey == key);
        }

        private async Task<PaymentReceiptDto> ReceiptForExistingAsync(
            Payment existing, int studentId, int enrollmentId, decimal amount)
        {
            if (existing.StudentId != studentId ||
                existing.EnrollmentId != enrollmentId ||
                existing.Amount != amount)
            {
                throw new InvalidOperationException(
                    "This IdempotencyKey was already used for a different payment " +
                    "(student, enrollment or amount does not match). Use a new key for a new payment.");
            }

            var receipt = await GetReceiptByNumberAsync(existing.ReceiptNumber);
            if (receipt != null) return receipt;

            // Should not happen (row exists), but never fabricate a receipt.
            throw new InvalidOperationException("The original payment for this IdempotencyKey could not be loaded.");
        }

        private async Task<string?> BranchNameAsync(int? branchId)
        {
            if (!branchId.HasValue) return null;
            return await _db.Branches.AsNoTracking()
                .Where(b => b.Id == branchId.Value)
                .Select(b => b.Name)
                .FirstOrDefaultAsync();
        }

        private PaymentReceiptDto BuildReceipt(
            Payment payment, Student student, Enrollment? enrollment,
            decimal previousBalance, decimal remainingBalance, decimal totalPaid)
        {
            return new PaymentReceiptDto
            {
                PaymentId = payment.Id,
                ReceiptNumber = payment.ReceiptNumber,
                StudentId = student.StudentId,
                StudentCode = student.StudentId,
                StudentDbId = student.Id,
                StudentName = student.FullName,
                EnrollmentId = payment.EnrollmentId,
                CourseName = enrollment?.Course?.Name ?? string.Empty,
                IntakeName = enrollment?.Intake?.Name ?? string.Empty,
                PaymentDate = payment.PaymentDate,
                AmountPaid = payment.Amount,
                Amount = payment.Amount,
                PaymentMethod = payment.PaymentMethod,
                TotalExpected = enrollment?.TotalExpectedAmount ?? 0m,
                TotalPaid = totalPaid,
                PreviousBalance = previousBalance,
                RemainingBalance = remainingBalance,
                RecordedBy = payment.RecordedBy,
                Notes = payment.Notes,
                IsVoided = payment.IsVoided,
                VoidReason = payment.VoidReason,
                VoidedAt = payment.VoidedAt,
                VoidedBy = payment.VoidedBy,
                FeeMonth = payment.FeeMonth ?? string.Empty,
                BranchId = payment.BranchId ?? student.BranchId,
                BranchName = payment.Branch?.Name
                    ?? _db.Branches.AsNoTracking()
                        .Where(b => b.Id == (payment.BranchId ?? student.BranchId))
                        .Select(b => b.Name)
                        .FirstOrDefault(),
                StudentPhone = student.Phone
            };
        }

        private static string CanonicalizeMethod(string? paymentMethod)
        {
            if (string.IsNullOrWhiteSpace(paymentMethod)) return "Cash";
            string candidate = paymentMethod.Trim();
            foreach (var allowed in AllowedMethods)
            {
                if (allowed.Equals(candidate, StringComparison.OrdinalIgnoreCase))
                    return allowed;
            }
            // Accept common spellings of the mobile-money methods.
            string squashed = candidate.Replace(" ", string.Empty).Replace("-", string.Empty);
            if (squashed.Equals("edahab", StringComparison.OrdinalIgnoreCase)) return "E-Dahab";
            if (squashed.Equals("banktransfer", StringComparison.OrdinalIgnoreCase)) return "Bank Transfer";
            throw new InvalidOperationException(
                $"Invalid payment method '{paymentMethod}'. Allowed methods: {string.Join(", ", AllowedMethods)}.");
        }

        private static string Money(decimal value)
            => "$" + value.ToString("0.00", CultureInfo.InvariantCulture);
    }
}
