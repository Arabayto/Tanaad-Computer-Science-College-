using System;
using System.Linq;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using TanaadCollege.Api.Models;

namespace TanaadCollege.Api.Data
{
    public class TanaadDbContext : DbContext
    {
        public TanaadDbContext(DbContextOptions<TanaadDbContext> options) : base(options)
        {
        }

        public DbSet<User> Users => Set<User>();
        public DbSet<Role> Roles => Set<Role>();
        public DbSet<Branch> Branches => Set<Branch>();
        public DbSet<Student> Students => Set<Student>();
        public DbSet<CourseCategory> CourseCategories => Set<CourseCategory>();
        public DbSet<Course> Courses => Set<Course>();
        public DbSet<CurriculumModule> CurriculumModules => Set<CurriculumModule>();
        public DbSet<Intake> Intakes => Set<Intake>();
        public DbSet<Room> Rooms => Set<Room>();
        public DbSet<Instructor> Instructors => Set<Instructor>();
        public DbSet<TimeSlot> TimeSlots => Set<TimeSlot>();
        public DbSet<ClassSection> ClassSections => Set<ClassSection>();
        public DbSet<ClassSchedule> ClassSchedules => Set<ClassSchedule>();
        public DbSet<Enrollment> Enrollments => Set<Enrollment>();
        public DbSet<EnrollmentSection> EnrollmentSections => Set<EnrollmentSection>();
        public DbSet<Payment> Payments => Set<Payment>();
        public DbSet<FeeStructure> FeeStructures => Set<FeeStructure>();
        public DbSet<FeeStructureItem> FeeStructureItems => Set<FeeStructureItem>();
        public DbSet<Exam> Exams => Set<Exam>();
        public DbSet<ExamResult> ExamResults => Set<ExamResult>();
        public DbSet<GradeScale> GradeScales => Set<GradeScale>();
        public DbSet<Certificate> Certificates => Set<Certificate>();
        public DbSet<AttendanceRecord> AttendanceRecords => Set<AttendanceRecord>();
        public DbSet<BranchTransfer> BranchTransfers => Set<BranchTransfer>();
        public DbSet<SystemSetting> SystemSettings => Set<SystemSetting>();

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);

            // Unique Constraints
            modelBuilder.Entity<Student>()
                .HasIndex(s => s.StudentId)
                .IsUnique();

            modelBuilder.Entity<Payment>()
                .HasIndex(p => p.ReceiptNumber)
                .IsUnique();

            modelBuilder.Entity<Certificate>()
                .HasIndex(c => c.CertificateNumber)
                .IsUnique();

            modelBuilder.Entity<Intake>()
                .HasIndex(i => i.Code)
                .IsUnique();

            modelBuilder.Entity<User>()
                .HasIndex(u => u.Username)
                .IsUnique();

            modelBuilder.Entity<User>()
                .HasIndex(u => u.Email)
                .IsUnique();

            modelBuilder.Entity<Role>().HasIndex(r => r.Name).IsUnique();
            modelBuilder.Entity<Branch>().HasIndex(b => b.Name).IsUnique();
            modelBuilder.Entity<CourseCategory>().HasIndex(c => c.Code).IsUnique();
            modelBuilder.Entity<Course>().HasIndex(c => c.Code).IsUnique();
            modelBuilder.Entity<Room>().HasIndex(r => r.Name).IsUnique();
            modelBuilder.Entity<GradeScale>().HasIndex(g => g.Grade).IsUnique();
            modelBuilder.Entity<EnrollmentSection>()
                .HasIndex(es => new { es.EnrollmentId, es.ClassSectionId }).IsUnique();
            modelBuilder.Entity<ExamResult>()
                .HasIndex(r => new { r.ExamId, r.StudentId, r.EnrollmentId }).IsUnique();
            modelBuilder.Entity<Certificate>()
                .HasIndex(c => c.EnrollmentId).IsUnique()
                .HasFilter("\"IsRevoked\" = false");
            modelBuilder.Entity<ClassSchedule>()
                .HasIndex(s => new { s.ClassSectionId, s.DayOfWeek, s.TimeSlotId }).IsUnique();
            modelBuilder.Entity<Payment>()
                .HasIndex(p => p.IdempotencyKey).IsUnique()
                .HasFilter("\"IdempotencyKey\" IS NOT NULL");
            modelBuilder.Entity<AttendanceRecord>()
                .HasIndex(a => new { a.ClassSectionId, a.StudentId, a.Date }).IsUnique();
            modelBuilder.Entity<User>().HasIndex(u => u.BranchId);
            modelBuilder.Entity<Student>().HasIndex(s => s.BranchId);
            modelBuilder.Entity<Course>().HasIndex(c => c.BranchId);
            modelBuilder.Entity<Intake>().HasIndex(i => i.BranchId);
            modelBuilder.Entity<ClassSection>().HasIndex(cs => cs.BranchId);
            modelBuilder.Entity<Enrollment>().HasIndex(e => e.BranchId);
            modelBuilder.Entity<Payment>().HasIndex(p => p.BranchId);
            modelBuilder.Entity<BranchTransfer>().HasIndex(t => t.StudentId);
            modelBuilder.Entity<SystemSetting>().HasIndex(s => s.Key).IsUnique();

            // Pagination/search indexes for the Students and Payments
            // lists (names match DbInitializer.EnsureSchemaUpgrades and
            // Postgres_Init_Schema.sql). Enrollments entries are join
            // support for the student course/intake filters.
            modelBuilder.Entity<Student>()
                .HasIndex(s => new { s.BranchId, s.Status })
                .HasDatabaseName("IX_Students_BranchId_Status");
            modelBuilder.Entity<Student>()
                .HasIndex(s => new { s.RegistrationDate, s.Id })
                .HasDatabaseName("IX_Students_RegistrationDate_Id");
            modelBuilder.Entity<Student>()
                .HasIndex(s => s.Phone)
                .HasDatabaseName("IX_Students_Phone");
            modelBuilder.Entity<Enrollment>()
                .HasIndex(e => new { e.StudentId, e.Status })
                .HasDatabaseName("IX_Enrollments_StudentId_Status");
            modelBuilder.Entity<Enrollment>()
                .HasIndex(e => e.CourseId)
                .HasDatabaseName("IX_Enrollments_CourseId");
            modelBuilder.Entity<Enrollment>()
                .HasIndex(e => e.IntakeId)
                .HasDatabaseName("IX_Enrollments_IntakeId");
            modelBuilder.Entity<Payment>()
                .HasIndex(p => new { p.StudentId, p.PaymentDate })
                .HasDatabaseName("IX_Payments_StudentId_PaymentDate");
            modelBuilder.Entity<Payment>()
                .HasIndex(p => new { p.EnrollmentId, p.PaymentDate })
                .HasDatabaseName("IX_Payments_EnrollmentId_PaymentDate");
            modelBuilder.Entity<Payment>()
                .HasIndex(p => new { p.BranchId, p.IsVoided, p.PaymentDate })
                .HasDatabaseName("IX_Payments_BranchId_IsVoided_PaymentDate");
            modelBuilder.Entity<Payment>()
                .HasIndex(p => new { p.PaymentDate, p.Id })
                .HasDatabaseName("IX_Payments_PaymentDate_Id");
            modelBuilder.Entity<Payment>()
                .HasIndex(p => p.FeeMonth)
                .HasDatabaseName("IX_Payments_FeeMonth");

            // Branch relationships (a student has both a current and an
            // original branch; a transfer has a from and a to branch).
            modelBuilder.Entity<Student>()
                .HasOne(s => s.Branch).WithMany()
                .HasForeignKey(s => s.BranchId).OnDelete(DeleteBehavior.Restrict);
            modelBuilder.Entity<Student>()
                .HasOne(s => s.OriginalBranch).WithMany()
                .HasForeignKey(s => s.OriginalBranchId).OnDelete(DeleteBehavior.Restrict);
            modelBuilder.Entity<BranchTransfer>()
                .HasOne(t => t.FromBranch).WithMany()
                .HasForeignKey(t => t.FromBranchId).OnDelete(DeleteBehavior.Restrict);
            modelBuilder.Entity<BranchTransfer>()
                .HasOne(t => t.ToBranch).WithMany()
                .HasForeignKey(t => t.ToBranchId).OnDelete(DeleteBehavior.Restrict);

            // All timestamps are stored in UTC. Date-only values from the
            // browser arrive with DateTimeKind.Unspecified; treat those as UTC
            // instead of letting Npgsql reject them for timestamptz columns.
            var utcConverter = new ValueConverter<DateTime, DateTime>(
                v => v.Kind == DateTimeKind.Local ? v.ToUniversalTime() : DateTime.SpecifyKind(v, DateTimeKind.Utc),
                v => DateTime.SpecifyKind(v, DateTimeKind.Utc));
            var nullableUtcConverter = new ValueConverter<DateTime?, DateTime?>(
                v => v.HasValue
                    ? (v.Value.Kind == DateTimeKind.Local ? v.Value.ToUniversalTime() : DateTime.SpecifyKind(v.Value, DateTimeKind.Utc))
                    : null,
                v => v.HasValue ? DateTime.SpecifyKind(v.Value, DateTimeKind.Utc) : null);
            foreach (var entityType in modelBuilder.Model.GetEntityTypes())
            {
                foreach (var property in entityType.GetProperties())
                {
                    if (property.ClrType == typeof(DateTime))
                        property.SetValueConverter(utcConverter);
                    else if (property.ClrType == typeof(DateTime?))
                        property.SetValueConverter(nullableUtcConverter);
                }
            }

            // Decimal Precisions
            modelBuilder.Entity<Course>()
                .Property(c => c.DefaultFee)
                .HasPrecision(10, 2);

            modelBuilder.Entity<Enrollment>()
                .Property(e => e.TuitionFee)
                .HasPrecision(10, 2);

            modelBuilder.Entity<Enrollment>()
                .Property(e => e.Discount)
                .HasPrecision(10, 2);

            modelBuilder.Entity<Enrollment>()
                .Property(e => e.CertificateFee)
                .HasPrecision(10, 2);

            modelBuilder.Entity<Enrollment>()
                .Property(e => e.TotalExpectedAmount)
                .HasPrecision(10, 2);

            modelBuilder.Entity<Payment>()
                .Property(p => p.Amount)
                .HasPrecision(10, 2);

            modelBuilder.Entity<Payment>().Property(p => p.PreviousBalance).HasPrecision(10, 2);
            modelBuilder.Entity<Payment>().Property(p => p.RemainingBalance).HasPrecision(10, 2);

            modelBuilder.Entity<FeeStructureItem>()
                .Property(f => f.Amount)
                .HasPrecision(10, 2);

            modelBuilder.Entity<Exam>()
                .Property(e => e.MaxMarks)
                .HasPrecision(6, 2);

            modelBuilder.Entity<Exam>()
                .Property(e => e.PassMarks)
                .HasPrecision(6, 2);

            modelBuilder.Entity<ExamResult>()
                .Property(r => r.MarksObtained)
                .HasPrecision(6, 2);

            modelBuilder.Entity<ExamResult>()
                .Property(r => r.MaxMarks)
                .HasPrecision(6, 2);

            modelBuilder.Entity<ExamResult>()
                .Property(r => r.Percentage)
                .HasPrecision(5, 2);

            modelBuilder.Entity<GradeScale>()
                .Property(g => g.MinPercentage)
                .HasPrecision(5, 2);

            modelBuilder.Entity<GradeScale>()
                .Property(g => g.MaxPercentage)
                .HasPrecision(5, 2);

            modelBuilder.Entity<GradeScale>()
                .Property(g => g.GradePoint)
                .HasPrecision(4, 2);

            // Protect historical relationships: never cascade-delete college
            // records. Only pure join/child rows may cascade with their parent.
            foreach (var relationship in modelBuilder.Model.GetEntityTypes()
                         .SelectMany(e => e.GetForeignKeys()))
            {
                var dependent = relationship.DeclaringEntityType.ClrType;
                if (dependent != typeof(EnrollmentSection) &&
                    dependent != typeof(FeeStructureItem) &&
                    dependent != typeof(ClassSchedule))
                {
                    relationship.DeleteBehavior = DeleteBehavior.Restrict;
                }
            }

            // Protect Historical Relationships (Restrict cascading delete)
            modelBuilder.Entity<Enrollment>()
                .HasOne(e => e.Student)
                .WithMany(s => s.Enrollments)
                .HasForeignKey(e => e.StudentId)
                .OnDelete(DeleteBehavior.Restrict);

            modelBuilder.Entity<Enrollment>()
                .HasOne(e => e.Intake)
                .WithMany(i => i.Enrollments)
                .HasForeignKey(e => e.IntakeId)
                .OnDelete(DeleteBehavior.Restrict);

            modelBuilder.Entity<Enrollment>()
                .HasOne(e => e.Course)
                .WithMany(c => c.Enrollments)
                .HasForeignKey(e => e.CourseId)
                .OnDelete(DeleteBehavior.Restrict);

            modelBuilder.Entity<Payment>()
                .HasOne(p => p.Enrollment)
                .WithMany(e => e.Payments)
                .HasForeignKey(p => p.EnrollmentId)
                .OnDelete(DeleteBehavior.Restrict);

            modelBuilder.Entity<Payment>()
                .HasOne(p => p.Student)
                .WithMany(s => s.Payments)
                .HasForeignKey(p => p.StudentId)
                .OnDelete(DeleteBehavior.Restrict);

            modelBuilder.Entity<Certificate>()
                .HasOne(c => c.Student)
                .WithMany(s => s.Certificates)
                .HasForeignKey(c => c.StudentId)
                .OnDelete(DeleteBehavior.Restrict);

            modelBuilder.Entity<ExamResult>()
                .HasOne(r => r.Student)
                .WithMany(s => s.ExamResults)
                .HasForeignKey(r => r.StudentId)
                .OnDelete(DeleteBehavior.Restrict);
        }
    }
}
