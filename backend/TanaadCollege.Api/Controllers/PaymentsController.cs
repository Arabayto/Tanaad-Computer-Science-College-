using Microsoft.AspNetCore.Authorization;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TanaadCollege.Api.Data;
using TanaadCollege.Api.DTOs;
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
            [FromQuery] int? intakeId)
        {
            var query = _db.Payments
                .Include(p => p.Student)
                .Include(p => p.Enrollment)
                    .ThenInclude(e => e!.Course)
                .Include(p => p.Enrollment)
                    .ThenInclude(e => e!.Intake)
                .AsQueryable();

            if (studentId.HasValue) query = query.Where(p => p.StudentId == studentId.Value);
            if (enrollmentId.HasValue) query = query.Where(p => p.EnrollmentId == enrollmentId.Value);
            if (intakeId.HasValue) query = query.Where(p => p.Enrollment!.IntakeId == intakeId.Value);

            var list = await query
                .OrderByDescending(p => p.PaymentDate)
                .Select(p => new
                {
                    p.Id,
                    p.ReceiptNumber,
                    p.StudentId,
                    StudentCode = p.Student != null ? p.Student.StudentId : "",
                    StudentName = p.Student != null ? p.Student.FullName : "",
                    p.EnrollmentId,
                    CourseName = p.Enrollment != null && p.Enrollment.Course != null ? p.Enrollment.Course.Name : "",
                    IntakeName = p.Enrollment != null && p.Enrollment.Intake != null ? p.Enrollment.Intake.Name : "",
                    p.Amount,
                    p.PaymentDate,
                    p.PaymentMethod,
                    p.RecordedBy,
                    p.Notes,
                    p.CreatedAt
                })
                .ToListAsync();

            return Ok(list);
        }

        [HttpPost]
        public async Task<IActionResult> RecordPayment([FromBody] RecordPaymentRequest request)
        {
            if (request.Amount <= 0)
            {
                return BadRequest(new { message = "Payment amount must be greater than zero." });
            }

            try
            {
                var receipt = await _ledgerService.RecordPaymentAsync(
                    request.StudentId,
                    request.EnrollmentId,
                    request.Amount,
                    request.PaymentMethod,
                    request.RecordedBy,
                    request.Notes);

                return Ok(new
                {
                    message = "Payment recorded successfully in ledger.",
                    receipt
                });
            }
            catch (System.Exception ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [HttpGet("receipt/{receiptNumber}")]
        public async Task<IActionResult> GetReceipt(string receiptNumber)
        {
            var receipt = await _ledgerService.GetReceiptByNumberAsync(receiptNumber);
            if (receipt == null)
            {
                return NotFound(new { message = $"Receipt '{receiptNumber}' not found." });
            }
            return Ok(receipt);
        }

        [HttpGet("enrollment/{enrollmentId}/balance")]
        public async Task<IActionResult> GetEnrollmentBalance(int enrollmentId)
        {
            try
            {
                var balance = await _ledgerService.GetEnrollmentBalanceAsync(enrollmentId);
                return Ok(balance);
            }
            catch (System.Exception ex)
            {
                return NotFound(new { message = ex.Message });
            }
        }
    }
}

