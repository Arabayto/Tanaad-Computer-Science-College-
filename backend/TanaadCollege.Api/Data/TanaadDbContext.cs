using Microsoft.EntityFrameworkCore;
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
