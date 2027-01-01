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
        // Paid so far only. No previous/remaining grand-total balance
        // is ever shown on a receipt; DueNowAmount is the unpaid
        // already-due stages right now (null on historical rows).
        public decimal TotalPaid { get; set; }
        public decimal PaidSoFar { get; set; }
        public decimal? DueNowAmount { get; set; }
        public bool? UpToDate { get; set; }
        public string RecordedBy { get; set; } = string.Empty;
        public string Notes { get; set; } = string.Empty;
        public bool IsVoided { get; set; }
        public string VoidReason { get; set; } = string.Empty;
        public DateTime? VoidedAt { get; set; }
        public string VoidedBy { get; set; } = string.Empty;
        public string FeeMonth { get; set; } = string.Empty;
        public bool ApplyToFeeMonth { get; set; }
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
        public decimal Discount { get; set; }
        public decimal TotalPaid { get; set; }
        public decimal PaidSoFar { get; set; }
        public decimal DueNowAmount { get; set; }
        public decimal MissingMonthsDue { get; set; }
        public bool UpToDate { get; set; }
        public bool AllStagesPaid { get; set; }
        public string CurrentStageLabel { get; set; } = string.Empty;
        public decimal CurrentStageDue { get; set; }
        public int PaidStages { get; set; }
        public int TotalStages { get; set; }
        public string PaymentStatus { get; set; } = "Unpaid"; // Unpaid, Partial, Paid (due-to-date)
        // Includes voided payments (flagged IsVoided) for audit; they are
        // never counted in TotalPaid / DueNowAmount.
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
        Task<PaymentReceiptDto> RecordPaymentAsync(int studentId, int enrollmentId, decimal amount, string paymentMethod, string recordedBy, string notes, string? idempotencyKey, string? feeMonth, bool applyToFeeMonth = false);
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
            string? feeMonth,
            bool applyToFeeMonth = false)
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

            if ((applyToFeeMonth || !string.IsNullOrWhiteSpace(feeMonth)) &&
                !MonthlyLedgerService.IsValidFeeMonth(feeMonth))
                throw new InvalidOperationException("Select a valid fee month.");

            feeMonth = string.IsNullOrWhiteSpace(feeMonth) ? null : feeMonth.Trim();

            using var transaction = _db.Database.IsRelational()
                ? await _db.Database.BeginTransactionAsync()
                : null;
            // Serialize balance checks and inserts for the same enrollment.
            if (_db.Database.IsNpgsql())
                await _db.Database.ExecuteSqlInterpolatedAsync(
                    $"SELECT 1 FROM \"Enrollments\" WHERE \"Id\" = {enrollmentId} FOR UPDATE");

            // Idempotent replay: return the original receipt instead of
            // recording the payment twice (double-click / network retry).
            if (key != null)
            {
                var existing = await FindByIdempotencyKeyAsync(key);
                if (existing != null)
                    return await ReceiptForExistingAsync(existing, studentId, enrollmentId, amount, applyToFeeMonth, feeMonth);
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
            // Internal unpaid-stage cap + stored payment history fields;
            // never returned in a DTO or displayed.
            decimal previousBalance = Math.Max(0m, enrollment.TotalExpectedAmount - totalPaidBefore);

            // Internal cap only: paying current + missing + future
            // stages is allowed, but never more than the unpaid stage
            // schedule. The cap itself is a grand-total figure and is
            // never printed.
            if (previousBalance <= 0)
                throw new InvalidOperationException(
                    "All stages for this enrollment are already paid; there is nothing left to pay.");
            if (amount > previousBalance)
                throw new InvalidOperationException(
                    "Payment is more than the unpaid stages for this enrollment. " +
                    "Overpayments are not accepted.");

            var now = DateTime.UtcNow;

            var ledger = await new MonthlyLedgerService(_db).BuildAsync(enrollmentId);
            if (applyToFeeMonth)
            {
                var selectedMonth = ledger?.Months.FirstOrDefault(month => month.Month == feeMonth);
                if (selectedMonth == null)
                    throw new InvalidOperationException("That month is not on this enrollment’s fee schedule.");
                if (amount > selectedMonth.Balance)
                    throw new InvalidOperationException(
                        $"The remaining balance for {selectedMonth.MonthLabel} is ${selectedMonth.Balance.ToString("0.00", CultureInfo.InvariantCulture)}.");
            }

            var resolvedFeeMonth = feeMonth
                ?? ledger?.Months.FirstOrDefault(month => month.Balance > 0m)?.Month
                ?? now.AddHours(3).ToString("yyyy-MM", CultureInfo.InvariantCulture);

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
                ApplyToFeeMonth = applyToFeeMonth,
                CreatedAt = now
            };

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
                return await ReceiptForExistingAsync(existing, studentId, enrollmentId, amount, applyToFeeMonth, feeMonth);
            }

            var ledgerAfter = await new MonthlyLedgerService(_db).BuildAsync(enrollmentId);
            return BuildReceipt(payment, student, enrollment,
                totalPaidBefore + amount, ledgerAfter);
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
            var ledger = await new MonthlyLedgerService(_db).BuildAsync(enrollmentId);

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
                Discount = enrollment.Discount,
                TotalPaid = totalPaid,
                PaidSoFar = totalPaid,
                DueNowAmount = ledger?.DueNowAmount ?? 0m,
                MissingMonthsDue = ledger?.MissingMonthsDue ?? 0m,
                UpToDate = ledger?.UpToDate ?? true,
                AllStagesPaid = ledger?.AllStagesPaid ?? false,
                CurrentStageLabel = ledger?.CurrentStageLabel ?? string.Empty,
                CurrentStageDue = ledger?.CurrentStageDue ?? 0m,
                PaidStages = ledger?.PaidStages ?? 0,
                TotalStages = ledger?.TotalStages ?? 0,
                PaymentStatus = ledger?.PaymentStatus ?? "Unpaid",
                StudentPhone = enrollment.Student?.Phone ?? string.Empty,
                BranchId = enrollment.BranchId ?? enrollment.Student?.BranchId,
                BranchName = await BranchNameAsync(enrollment.BranchId ?? enrollment.Student?.BranchId),
                MonthlyLedger = ledger,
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

            // Chronological. Voided payments are included (flagged)
            // but never counted in paid-so-far.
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
                paidByEnrollment.TryGetValue(p.EnrollmentId, out decimal paidBefore);
                decimal paidAfter = paidBefore;
                if (!p.IsVoided)
                {
                    paidAfter = paidBefore + p.Amount;
                    paidByEnrollment[p.EnrollmentId] = paidAfter;
                }
                list.Add(BuildReceipt(p, student, p.Enrollment, paidAfter, null));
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

            decimal totalPaid = await _db.Payments
                .Where(p => p.EnrollmentId == payment.EnrollmentId && !p.IsVoided)
                .SumAsync(p => (decimal?)p.Amount) ?? 0m;
            var ledger = await new MonthlyLedgerService(_db).BuildAsync(payment.EnrollmentId);

            return BuildReceipt(payment, payment.Student, payment.Enrollment,
                totalPaid, ledger);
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
            Payment existing, int studentId, int enrollmentId, decimal amount, bool applyToFeeMonth, string? feeMonth)
        {
            if (existing.StudentId != studentId ||
                existing.EnrollmentId != enrollmentId ||
                existing.Amount != amount ||
                existing.ApplyToFeeMonth != applyToFeeMonth ||
                (applyToFeeMonth && existing.FeeMonth != feeMonth))
            {
                throw new InvalidOperationException(
                    "This IdempotencyKey was already used for a different payment " +
                    "(student, enrollment, amount or fee allocation does not match). Use a new key for a new payment.");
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
            decimal totalPaid, MonthlyLedgerDto? ledger)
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
                TotalPaid = totalPaid,
                PaidSoFar = totalPaid,
                DueNowAmount = ledger?.DueNowAmount,
                UpToDate = ledger?.UpToDate,
                RecordedBy = payment.RecordedBy,
                Notes = payment.Notes,
                IsVoided = payment.IsVoided,
                VoidReason = payment.VoidReason,
                VoidedAt = payment.VoidedAt,
                VoidedBy = payment.VoidedBy,
                FeeMonth = payment.FeeMonth ?? string.Empty,
                ApplyToFeeMonth = payment.ApplyToFeeMonth,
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

    }
}
