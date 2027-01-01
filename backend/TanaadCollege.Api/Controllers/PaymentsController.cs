using System;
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
    [Authorize]
    [ApiController]
    [Route("api/[controller]")]
    public class PaymentsController : ControllerBase
    {
        private readonly TanaadDbContext _db;
        private readonly IFeeLedgerService _ledgerService;
        private readonly IBranchScopeService _branchScope;
        private readonly IMonthlyLedgerService _monthlyLedger;

        public PaymentsController(TanaadDbContext db, IFeeLedgerService ledgerService,
            IBranchScopeService branchScope, IMonthlyLedgerService monthlyLedger)
        {
            _db = db;
            _ledgerService = ledgerService;
            _branchScope = branchScope;
            _monthlyLedger = monthlyLedger;
        }

        // Payments carry their own branch; legacy rows fall back to the
        // student's branch, then to the first branch.
        private static int? EffectiveBranchId(Payment p) =>
            p.BranchId ?? p.Student?.BranchId;

        private async Task<Dictionary<int, string>> BranchNamesAsync() =>
            await _branchScope.BranchNamesAsync();

        // Server-side paged payment ledger. COUNT + LIMIT/OFFSET
        // (Skip/Take) for the page; the summary strip numbers are
        // branch-scoped aggregate queries (Count/Sum), never loaded
        // rows. Response envelope: { data, total, page, totalPages,
        // limit, summary: { collectedThisMonth, totalPayments,
        // voidedCount, filteredCollected } } with totalPages = 0 when
        // total = 0. summary.collectedThisMonth/totalPayments/
        // voidedCount ignore the list filters (matching the old
        // summary strip, which scanned every payment); collectedThisMonth
        // is non-voided payments whose PaymentDate falls in the current
        // UTC month. filteredCollected is the non-voided sum over the
        // current filter set (used for monthly-tab cash collected).
        [HttpGet]
        public async Task<IActionResult> GetPayments(
            [FromQuery] int? studentId,
            [FromQuery] int? enrollmentId,
            [FromQuery] int? intakeId,
            [FromQuery] int? courseId,
            [FromQuery] int? moduleId,
            [FromQuery] string? search,
            [FromQuery] string? method,
            [FromQuery] DateTime? from,
            [FromQuery] DateTime? to,
            [FromQuery] bool includeVoided = true,
            [FromQuery] string? month = null,
            [FromQuery] int page = 1,
            [FromQuery] int limit = 25)
        {
            if (!string.IsNullOrWhiteSpace(month) && !MonthlyLedgerService.IsValidFeeMonth(month))
                return BadRequest(new { message = "Month must be in yyyy-MM format." });

            page = Math.Max(1, page);
            limit = Math.Clamp(limit, 1, 100);

            var scope = await _branchScope.GetAsync(User);

            // Branch scope exactly as before: payment branch, falling
            // back to the student's branch, plus legacy null rows for
            // the branch that owns them.
            IQueryable<Payment> ApplyScope(IQueryable<Payment> q)
            {
                if (scope.IsManager) return q;
                var ownBranchId = scope.BranchId;
                var includeLegacy = scope.IncludesLegacyNullBranch;
                return q.Where(p =>
                    (p.BranchId ?? (p.Student != null ? p.Student.BranchId : null)) == ownBranchId
                    || (includeLegacy && p.BranchId == null
                        && (p.Student == null || p.Student.BranchId == null)));
            }

            var query = ApplyScope(_db.Payments.AsNoTracking());

            if (!string.IsNullOrWhiteSpace(month))
            {
                var feeMonth = month.Trim();
                var monthStart = DateTime.ParseExact(feeMonth + "-01", "yyyy-MM-dd",
                    System.Globalization.CultureInfo.InvariantCulture);
                var monthStartUtc = DateTime.SpecifyKind(monthStart, DateTimeKind.Utc);
                var nextMonthUtc = monthStartUtc.AddMonths(1);
                // FeeMonth is authoritative; legacy rows without one fall
                // back to the month the payment was made.
                query = query.Where(p => p.FeeMonth == feeMonth
                    || ((p.FeeMonth == null || p.FeeMonth == "")
                        && p.PaymentDate >= monthStartUtc
                        && p.PaymentDate < nextMonthUtc));
            }

            if (!includeVoided) query = query.Where(p => !p.IsVoided);
            if (studentId.HasValue) query = query.Where(p => p.StudentId == studentId.Value);
            if (enrollmentId.HasValue) query = query.Where(p => p.EnrollmentId == enrollmentId.Value);
            if (intakeId.HasValue) query = query.Where(p => p.Enrollment!.IntakeId == intakeId.Value);
            if (courseId.HasValue) query = query.Where(p => p.Enrollment!.CourseId == courseId.Value);
            if (moduleId.HasValue) query = query.Where(p =>
                p.Enrollment!.PrimarySection != null &&
                p.Enrollment.PrimarySection.ModuleId == moduleId.Value);

            if (!string.IsNullOrWhiteSpace(method))
            {
                string m = method.Trim().ToLower();
                query = query.Where(p => p.PaymentMethod.ToLower() == m);
            }

            if (!string.IsNullOrWhiteSpace(search))
            {
                string term = search.Trim().ToLower();
                query = query.Where(p =>
                    p.ReceiptNumber.ToLower().Contains(term) ||
                    (p.Student != null && p.Student.FullName.ToLower().Contains(term)) ||
                    (p.Student != null && p.Student.StudentId.ToLower().Contains(term)) ||
                    (p.Student != null && p.Student.Phone.ToLower().Contains(term)));
            }

            if (from.HasValue)
            {
                var fromUtc = DateTime.SpecifyKind(from.Value, DateTimeKind.Utc);
                query = query.Where(p => p.PaymentDate >= fromUtc);
            }
            if (to.HasValue)
            {
                var toUtc = DateTime.SpecifyKind(to.Value, DateTimeKind.Utc);
                // A bare date means "up to the end of that day".
                query = toUtc.TimeOfDay == TimeSpan.Zero
                    ? query.Where(p => p.PaymentDate < toUtc.AddDays(1))
                    : query.Where(p => p.PaymentDate <= toUtc);
            }

            var total = await query.CountAsync();
            var filteredCollected = await query
                .Where(p => !p.IsVoided)
                .SumAsync(p => (decimal?)p.Amount) ?? 0m;

            // Unfiltered, branch-scoped summary aggregates.
            var scoped = ApplyScope(_db.Payments.AsNoTracking());
            var nowUtc = DateTime.UtcNow;
            var thisMonthStartUtc = new DateTime(nowUtc.Year, nowUtc.Month, 1,
                0, 0, 0, DateTimeKind.Utc);
            var nextMonthStartUtc = thisMonthStartUtc.AddMonths(1);
            var collectedThisMonth = await scoped
                .Where(p => !p.IsVoided
                            && p.PaymentDate >= thisMonthStartUtc
                            && p.PaymentDate < nextMonthStartUtc)
                .SumAsync(p => (decimal?)p.Amount) ?? 0m;
            var totalPayments = await scoped.CountAsync();
            var voidedCount = await scoped.CountAsync(p => p.IsVoided);

            var list = await query
                .Include(p => p.Student)
                .Include(p => p.Enrollment)
                    .ThenInclude(e => e!.Course)
                .Include(p => p.Enrollment)
                    .ThenInclude(e => e!.Intake)
                .Include(p => p.Enrollment)
                    .ThenInclude(e => e!.PrimarySection)
                        .ThenInclude(cs => cs!.Module)
                .OrderByDescending(p => p.PaymentDate)
                .ThenByDescending(p => p.Id)
                .Skip((page - 1) * limit)
                .Take(limit)
                .ToListAsync();

            var branchNames = await BranchNamesAsync();
            return Ok(new
            {
                data = list.Select(p => PaymentDto(p, branchNames)).ToList(),
                total,
                page,
                totalPages = total == 0 ? 0 : (int)Math.Ceiling(total / (double)limit),
                limit,
                summary = new
                {
                    collectedThisMonth,
                    totalPayments,
                    voidedCount,
                    filteredCollected
                }
            });
        }

        // Monthly fee ledgers: one row per enrollment with the exact
        // month-by-month expected/paid/balance/status breakdown.
        [HttpGet("monthly")]
        public async Task<IActionResult> GetMonthlyLedgers(
            [FromQuery] string? search,
            [FromQuery] int? courseId,
            [FromQuery] int? moduleId,
            [FromQuery] int? intakeId,
            [FromQuery] string? month,
            [FromQuery] bool missingOnly = false)
        {
            if (!string.IsNullOrWhiteSpace(month) && !MonthlyLedgerService.IsValidFeeMonth(month))
                return BadRequest(new { message = "Month must be in yyyy-MM format." });

            var scope = await _branchScope.GetAsync(User);
            var query = _db.Enrollments.AsNoTracking().AsQueryable();

            if (!scope.IsManager)
            {
                var ownBranchId = scope.BranchId;
                var includeLegacy = scope.IncludesLegacyNullBranch;
                query = query.Where(e =>
                    (e.BranchId ?? (e.Student != null ? e.Student.BranchId : null)) == ownBranchId
                    || (includeLegacy && e.BranchId == null
                        && (e.Student == null || e.Student.BranchId == null)));
            }
            if (courseId.HasValue) query = query.Where(e => e.CourseId == courseId.Value);
            if (moduleId.HasValue) query = query.Where(e =>
                e.PrimarySection != null && e.PrimarySection.ModuleId == moduleId.Value);
            if (intakeId.HasValue) query = query.Where(e => e.IntakeId == intakeId.Value);
            if (!string.IsNullOrWhiteSpace(search))
            {
                var term = search.Trim().ToLower();
                query = query.Where(e => e.Student != null &&
                    (e.Student.StudentId.ToLower().Contains(term) ||
                     e.Student.FullName.ToLower().Contains(term) ||
                     e.Student.Phone.ToLower().Contains(term)));
            }

            var enrollmentIds = await query
                .OrderBy(e => e.Student != null ? e.Student.FullName : "")
                .ThenBy(e => e.Id)
                .Select(e => e.Id)
                .ToListAsync();

            var ledgers = await _monthlyLedger.BuildManyAsync(enrollmentIds);

            if (!string.IsNullOrWhiteSpace(month))
            {
                var wanted = month.Trim();
                ledgers = ledgers.Where(l => l.Months.Any(m => m.Month == wanted)).ToList();
                if (missingOnly)
                {
                    ledgers = ledgers.Where(l => l.MissingMonths.Any(m => m.Month == wanted)).ToList();
                }
            }
            else if (missingOnly)
            {
                ledgers = ledgers.Where(l => l.MissingMonths.Count > 0).ToList();
            }

            return Ok(ledgers);
        }

        [HttpGet("{id:int}")]
        public async Task<IActionResult> GetPayment(int id)
        {
            var payment = await LoadPaymentAsync(id);
            var scope = await _branchScope.GetAsync(User);
            if (payment == null || !scope.CanAccess(EffectiveBranchId(payment)))
                return NotFound(new { message = $"Payment #{id} not found." });
            return Ok(PaymentDto(payment, await BranchNamesAsync()));
        }

        [Authorize(Roles = "Manager,Cashier")]
        [HttpPost]
        public async Task<IActionResult> RecordPayment([FromBody] RecordPaymentRequest request)
        {
            var scope = await _branchScope.GetAsync(User);
            var student = await _db.Students.AsNoTracking()
                .FirstOrDefaultAsync(s => s.Id == request.StudentId);
            if (student != null && !scope.CanAccess(student.BranchId))
                return NotFound(new { message = $"Student #{request.StudentId} not found." });
            var enrollmentBranchId = await _db.Enrollments.AsNoTracking()
                .Where(e => e.Id == request.EnrollmentId)
                .Select(e => e.BranchId)
                .FirstOrDefaultAsync();
            if (enrollmentBranchId.HasValue && !scope.CanAccess(enrollmentBranchId))
                return NotFound(new { message = $"Enrollment #{request.EnrollmentId} not found." });

            try
            {
                // RecordedBy always comes from the signed-in user (JWT);
                // any value sent in the request body is ignored.
                var receipt = await _ledgerService.RecordPaymentAsync(
                    request.StudentId,
                    request.EnrollmentId,
                    request.Amount,
                    request.PaymentMethod,
                    CurrentUserName(),
                    request.Notes,
                    request.IdempotencyKey,
                    request.FeeMonth,
                    request.ApplyToFeeMonth);

                return CreatedAtAction(nameof(GetPayment), new { id = receipt.PaymentId }, new
                {
                    message = "Payment recorded successfully in ledger.",
                    receipt
                });
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { message = ex.Message });
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
            catch (ArgumentException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [Authorize(Roles = "Manager")]
        [HttpPost("{id:int}/void")]
        public async Task<IActionResult> VoidPayment(int id, [FromBody] VoidPaymentRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Reason))
                return BadRequest(new { message = "A reason is required to void a payment." });

            var payment = await LoadPaymentAsync(id);
            if (payment == null)
                return NotFound(new { message = $"Payment #{id} not found." });
            if (payment.IsVoided)
                return Conflict(new { message = $"Payment {payment.ReceiptNumber} has already been voided." });

            payment.IsVoided = true;
            payment.VoidReason = request.Reason.Trim();
            payment.VoidedAt = DateTime.UtcNow;
            payment.VoidedBy = CurrentUserName();
            await _db.SaveChangesAsync();

            var receipt = await _ledgerService.GetReceiptByNumberAsync(payment.ReceiptNumber);
            return Ok(new
            {
                message = $"Payment {payment.ReceiptNumber} voided. It no longer counts toward paid stages or revenue.",
                payment = PaymentDto(payment, await BranchNamesAsync()),
                receipt
            });
        }

        [HttpGet("receipt/{receiptNumber}")]
        public async Task<IActionResult> GetReceipt(string receiptNumber)
        {
            var receipt = await _ledgerService.GetReceiptByNumberAsync(receiptNumber);
            var scope = await _branchScope.GetAsync(User);
            if (receipt == null || !scope.CanAccess(receipt.BranchId))
                return NotFound(new { message = $"Receipt '{receiptNumber}' not found." });
            return Ok(receipt);
        }

        [HttpGet("enrollment/{enrollmentId:int}/balance")]
        public async Task<IActionResult> GetEnrollmentBalance(int enrollmentId)
        {
            var scope = await _branchScope.GetAsync(User);
            var enrollment = await _db.Enrollments.AsNoTracking()
                .Include(e => e.Student)
                .FirstOrDefaultAsync(e => e.Id == enrollmentId);
            if (enrollment != null &&
                !scope.CanAccess(enrollment.BranchId ?? enrollment.Student?.BranchId))
                return NotFound(new { message = $"Enrollment #{enrollmentId} not found." });

            try
            {
                var balance = await _ledgerService.GetEnrollmentBalanceAsync(enrollmentId);
                return Ok(balance);
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { message = ex.Message });
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [HttpGet("student/{studentId:int}/history")]
        public async Task<IActionResult> GetStudentHistory(int studentId)
        {
            var scope = await _branchScope.GetAsync(User);
            var student = await _db.Students.AsNoTracking()
                .FirstOrDefaultAsync(s => s.Id == studentId);
            if (student != null && !scope.CanAccess(student.BranchId))
                return NotFound(new { message = $"Student #{studentId} not found." });

            try
            {
                var history = await _ledgerService.GetStudentPaymentHistoryAsync(studentId);
                return Ok(history);
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { message = ex.Message });
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        private async Task<Payment?> LoadPaymentAsync(int id)
        {
            return await _db.Payments
                .Include(p => p.Student)
                .Include(p => p.Enrollment)
                    .ThenInclude(e => e!.Course)
                .Include(p => p.Enrollment)
                    .ThenInclude(e => e!.Intake)
                .FirstOrDefaultAsync(p => p.Id == id);
        }

        private static object PaymentDto(Payment p, IReadOnlyDictionary<int, string>? branchNames = null) => new
        {
            p.Id,
            p.ReceiptNumber,
            p.StudentId,
            StudentCode = p.Student?.StudentId ?? string.Empty,
            StudentName = p.Student?.FullName ?? string.Empty,
            StudentPhone = p.Student?.Phone ?? string.Empty,
            BranchId = EffectiveBranchId(p),
            BranchName = EffectiveBranchId(p).HasValue && branchNames != null &&
                         branchNames.TryGetValue(EffectiveBranchId(p)!.Value, out var branchName)
                ? branchName
                : null,
            FeeMonth = p.FeeMonth ?? string.Empty,
            p.ApplyToFeeMonth,
            p.EnrollmentId,
            CourseId = p.Enrollment?.CourseId ?? 0,
            CourseName = p.Enrollment?.Course?.Name ?? string.Empty,
            ModuleId = p.Enrollment?.PrimarySection?.ModuleId,
            ModuleName = p.Enrollment?.PrimarySection?.Module?.Name ?? string.Empty,
            IntakeId = p.Enrollment?.IntakeId ?? 0,
            IntakeName = p.Enrollment?.Intake?.Name ?? string.Empty,
            p.Amount,
            p.PaymentDate,
            p.PaymentMethod,
            p.RecordedBy,
            p.Notes,
            p.IsVoided,
            p.VoidReason,
            p.VoidedAt,
            p.VoidedBy,
            p.CreatedAt
        };

        private string CurrentUserName()
        {
            // AuthController issues ClaimTypes.GivenName = full name and
            // ClaimTypes.Name = username; check the raw JWT names too in
            // case inbound claim mapping is ever disabled.
            return User.FindFirst(ClaimTypes.GivenName)?.Value
                ?? User.FindFirst("given_name")?.Value
                ?? User.FindFirst(ClaimTypes.Name)?.Value
                ?? User.FindFirst("unique_name")?.Value
                ?? User.Identity?.Name
                ?? string.Empty;
        }
    }
}
