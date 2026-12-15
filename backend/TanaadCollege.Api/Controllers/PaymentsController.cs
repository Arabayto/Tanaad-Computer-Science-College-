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

        public PaymentsController(TanaadDbContext db, IFeeLedgerService ledgerService)
        {
            _db = db;
            _ledgerService = ledgerService;
        }

        [HttpGet]
        public async Task<IActionResult> GetPayments(
            [FromQuery] int? studentId,
            [FromQuery] int? enrollmentId,
            [FromQuery] int? intakeId,
            [FromQuery] int? courseId,
            [FromQuery] string? search,
            [FromQuery] string? method,
            [FromQuery] DateTime? from,
            [FromQuery] DateTime? to,
            [FromQuery] bool includeVoided = true)
        {
            var query = _db.Payments
                .Include(p => p.Student)
                .Include(p => p.Enrollment)
                    .ThenInclude(e => e!.Course)
                .Include(p => p.Enrollment)
                    .ThenInclude(e => e!.Intake)
                .AsQueryable();

            if (!includeVoided) query = query.Where(p => !p.IsVoided);
            if (studentId.HasValue) query = query.Where(p => p.StudentId == studentId.Value);
            if (enrollmentId.HasValue) query = query.Where(p => p.EnrollmentId == enrollmentId.Value);
            if (intakeId.HasValue) query = query.Where(p => p.Enrollment!.IntakeId == intakeId.Value);
            if (courseId.HasValue) query = query.Where(p => p.Enrollment!.CourseId == courseId.Value);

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
                    (p.Student != null && p.Student.StudentId.ToLower().Contains(term)));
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

            var list = await query
                .OrderByDescending(p => p.PaymentDate)
                .ThenByDescending(p => p.Id)
                .ToListAsync();

            return Ok(list.Select(PaymentDto));
        }

        [HttpGet("{id:int}")]
        public async Task<IActionResult> GetPayment(int id)
        {
            var payment = await LoadPaymentAsync(id);
            if (payment == null)
                return NotFound(new { message = $"Payment #{id} not found." });
            return Ok(PaymentDto(payment));
        }

        [Authorize(Roles = "Admin,Staff")]
        [HttpPost]
        public async Task<IActionResult> RecordPayment([FromBody] RecordPaymentRequest request)
        {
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
                    request.IdempotencyKey);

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

        [Authorize(Roles = "Admin")]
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
                message = $"Payment {payment.ReceiptNumber} voided. It no longer counts toward balances or revenue.",
                payment = PaymentDto(payment),
                receipt
            });
        }

        [HttpGet("receipt/{receiptNumber}")]
        public async Task<IActionResult> GetReceipt(string receiptNumber)
        {
            var receipt = await _ledgerService.GetReceiptByNumberAsync(receiptNumber);
            if (receipt == null)
                return NotFound(new { message = $"Receipt '{receiptNumber}' not found." });
            return Ok(receipt);
        }

        [HttpGet("enrollment/{enrollmentId:int}/balance")]
        public async Task<IActionResult> GetEnrollmentBalance(int enrollmentId)
        {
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

        private static object PaymentDto(Payment p) => new
        {
            p.Id,
            p.ReceiptNumber,
            p.StudentId,
            StudentCode = p.Student?.StudentId ?? string.Empty,
            StudentName = p.Student?.FullName ?? string.Empty,
            p.EnrollmentId,
            CourseId = p.Enrollment?.CourseId ?? 0,
            CourseName = p.Enrollment?.Course?.Name ?? string.Empty,
            IntakeId = p.Enrollment?.IntakeId ?? 0,
            IntakeName = p.Enrollment?.Intake?.Name ?? string.Empty,
            p.Amount,
            p.PaymentDate,
            p.PaymentMethod,
            p.RecordedBy,
            p.Notes,
            p.PreviousBalance,
            p.RemainingBalance,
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
