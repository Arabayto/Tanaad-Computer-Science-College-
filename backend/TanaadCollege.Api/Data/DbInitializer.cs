using System;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using TanaadCollege.Api.Models;

namespace TanaadCollege.Api.Data
{
    public static class DbInitializer
    {
        public static void Initialize(TanaadDbContext context)
        {
            context.Database.EnsureCreated();

            if (context.Roles.Any())
            {
                return; // DB has been seeded
            }

            // 1. Seed Roles
            var adminRole = new Role { Name = "Admin", Description = "Full system administration and reporting access" };
            var staffRole = new Role { Name = "Staff", Description = "Staff member for admissions, payments, and schedules" };
            context.Roles.AddRange(adminRole, staffRole);
            context.SaveChanges();

            // 2. Seed Admin and Staff Users
            var adminUser = new User
            {
                Username = "admin",
                Email = "admin@tanaad.edu.so",
                FullName = "System Administrator",
                PasswordHash = HashPassword("Admin@123"),
                RoleId = adminRole.Id,
                IsActive = true
            };
            var staffUser = new User
            {
                Username = "staff",
                Email = "staff@tanaad.edu.so",
                FullName = "Admissions Staff",
                PasswordHash = HashPassword("Staff@123"),
                RoleId = staffRole.Id,
                IsActive = true
            };
            context.Users.AddRange(adminUser, staffUser);

            // 3. Seed Time Slots (Standard College 1-Hour Sessions)
            var slot1 = new TimeSlot { Name = "08:00 AM - 09:00 AM", StartTime = new TimeSpan(8, 0, 0), EndTime = new TimeSpan(9, 0, 0), SessionType = "Morning", IsActive = true };
            var slot2 = new TimeSlot { Name = "09:00 AM - 10:00 AM", StartTime = new TimeSpan(9, 0, 0), EndTime = new TimeSpan(10, 0, 0), SessionType = "Morning", IsActive = true };
            var slot3 = new TimeSlot { Name = "10:00 AM - 11:00 AM", StartTime = new TimeSpan(10, 0, 0), EndTime = new TimeSpan(11, 0, 0), SessionType = "Morning", IsActive = true };
            var slot4 = new TimeSlot { Name = "02:30 PM - 03:30 PM", StartTime = new TimeSpan(14, 30, 0), EndTime = new TimeSpan(15, 30, 0), SessionType = "Afternoon", IsActive = true };
            var slot5 = new TimeSlot { Name = "04:00 PM - 05:00 PM", StartTime = new TimeSpan(16, 0, 0), EndTime = new TimeSpan(17, 0, 0), SessionType = "Afternoon", IsActive = true };
            var slot6 = new TimeSlot { Name = "05:00 PM - 06:00 PM", StartTime = new TimeSpan(17, 0, 0), EndTime = new TimeSpan(18, 0, 0), SessionType = "Afternoon", IsActive = true };
            var slot7 = new TimeSlot { Name = "06:30 PM - 07:30 PM", StartTime = new TimeSpan(18, 30, 0), EndTime = new TimeSpan(19, 30, 0), SessionType = "Evening", IsActive = true };
            var slot8 = new TimeSlot { Name = "07:30 PM - 08:30 PM", StartTime = new TimeSpan(19, 30, 0), EndTime = new TimeSpan(20, 30, 0), SessionType = "Evening", IsActive = true };
            context.TimeSlots.AddRange(slot1, slot2, slot3, slot4, slot5, slot6, slot7, slot8);

            // 4. Seed Rooms
            var room1 = new Room { Name = "Room 1", Capacity = 35, Status = "Available", Notes = "Standard lecture classroom" };
            var room2 = new Room { Name = "Room 2", Capacity = 35, Status = "Available", Notes = "Standard lecture classroom" };
            var room3 = new Room { Name = "Room 3", Capacity = 30, Status = "Available", Notes = "Standard lecture classroom" };
            var lab1 = new Room { Name = "Lab 1", Capacity = 25, Status = "Available", Notes = "Network & Hardware Lab" };
            var lab2 = new Room { Name = "Lab 2", Capacity = 25, Status = "Available", Notes = "Software & Multimedia Lab" };
            context.Rooms.AddRange(room1, room2, room3, lab1, lab2);

            // 5. Seed Instructors
            var instAhmed = new Instructor { Name = "Teacher Ahmed Ali", Phone = "+252 61 5001122", Email = "ahmed.ali@tanaad.edu.so", Specialization = "Hardware (A+) & Networking", Status = "Active" };
            var instMohamed = new Instructor { Name = "Teacher Mohamed Jama", Phone = "+252 61 5002233", Email = "mohamed.jama@tanaad.edu.so", Specialization = "Web Design & Programming", Status = "Active" };
            var instHassan = new Instructor { Name = "Teacher Hassan Warsame", Phone = "+252 61 5003344", Email = "hassan.warsame@tanaad.edu.so", Specialization = "Multimedia & Graphic Design", Status = "Active" };
            var instFatima = new Instructor { Name = "Teacher Fatima Farah", Phone = "+252 61 5004455", Email = "fatima.farah@tanaad.edu.so", Specialization = "Database & Basic Computer Application", Status = "Active" };
            context.Instructors.AddRange(instAhmed, instMohamed, instHassan, instFatima);

            // 6. Seed Course Categories
            var catAdvanced = new CourseCategory
            {
                Name = "Advanced Courses",
                Code = "ADV",
                Description = "Short professional courses (2 months) for working specialists. Runs on Thursday and Friday. No exams.",
                HasExams = false,
                DefaultDays = "Thursday and Friday"
            };
            var catDiploma = new CourseCategory
            {
                Name = "Diploma in ICT",
                Code = "DIP",
                Description = "9-month comprehensive technical diploma with modular exams. Available in Normal (Sat-Wed) and Weekend (Thu-Fri) tracks.",
                HasExams = true,
                DefaultDays = "Saturday to Wednesday"
            };
            var catBasic = new CourseCategory
            {
                Name = "Basic Computer Application",
                Code = "BCA",
                Description = "3-month foundational IT office skills program with monthly fee progression ($10, $7, $25). Includes exams.",
                HasExams = true,
                DefaultDays = "Saturday to Wednesday"
            };
            context.CourseCategories.AddRange(catAdvanced, catDiploma, catBasic);
            context.SaveChanges();

            // 7. Seed Courses & Curriculum Modules
            // 7a. Diploma in ICT
            var courseDiploma = new Course
            {
                Name = "Diploma in ICT",
                Code = "DIP-ICT",
                CategoryId = catDiploma.Id,
                DurationMonths = 9,
                DefaultFee = 180.00m,
                HasExams = true,
                CertificateRequired = true,
                DefaultScheduleType = "Normal",
                Description = "9-Month Professional Information and Communications Technology Diploma"
            };
            context.Courses.Add(courseDiploma);
            context.SaveChanges();

            var dipModules = new[]
            {
                new CurriculumModule { CourseId = courseDiploma.Id, Name = "Hardware (A+)", Description = "Computer architecture, assembly, repair & troubleshooting", DurationMonths = 2, SequenceOrder = 1, StartMonth = 1, EndMonth = 2, ExamRequired = true },
                new CurriculumModule { CourseId = courseDiploma.Id, Name = "Multimedia", Description = "Digital audio, video, graphics & content production", DurationMonths = 1, SequenceOrder = 2, StartMonth = 3, EndMonth = 3, ExamRequired = true },
                new CurriculumModule { CourseId = courseDiploma.Id, Name = "Web Design", Description = "HTML5, CSS3, JavaScript, and responsive UI design", DurationMonths = 2, SequenceOrder = 3, StartMonth = 4, EndMonth = 5, ExamRequired = true },
                new CurriculumModule { CourseId = courseDiploma.Id, Name = "Networking", Description = "TCP/IP, routing, switching, LAN configuration & network security", DurationMonths = 1, SequenceOrder = 4, StartMonth = 6, EndMonth = 6, ExamRequired = true },
                new CurriculumModule { CourseId = courseDiploma.Id, Name = "Database", Description = "Relational database design, SQL querying, and administration", DurationMonths = 1, SequenceOrder = 5, StartMonth = 7, EndMonth = 7, ExamRequired = true },
                new CurriculumModule { CourseId = courseDiploma.Id, Name = "Programming", Description = "Foundations of modern programming, algorithms & logic", DurationMonths = 1, SequenceOrder = 6, StartMonth = 8, EndMonth = 8, ExamRequired = true }
            };
            context.CurriculumModules.AddRange(dipModules);

            // 7b. Basic Computer Application
            var courseBasic = new Course
            {
                Name = "Basic Computer Application",
                Code = "BCA-01",
                CategoryId = catBasic.Id,
                DurationMonths = 3,
                DefaultFee = 42.00m, // Month 1 $10 + Month 2 $7 + Month 3 $25
                HasExams = true,
                CertificateRequired = true,
                DefaultScheduleType = "Normal",
                Description = "3-Month Comprehensive Foundations of Computing & Office Applications"
            };
            context.Courses.Add(courseBasic);
            context.SaveChanges();

            var bcaModules = new[]
            {
                new CurriculumModule { CourseId = courseBasic.Id, Name = "Windows 11", Description = "OS navigation, file system, settings & security", DurationMonths = 1, SequenceOrder = 1, StartMonth = 1, EndMonth = 1, ExamRequired = true },
                new CurriculumModule { CourseId = courseBasic.Id, Name = "MS Word", Description = "Professional document authoring, formatting, tables & layout", DurationMonths = 1, SequenceOrder = 2, StartMonth = 1, EndMonth = 1, ExamRequired = true },
                new CurriculumModule { CourseId = courseBasic.Id, Name = "MS Excel", Description = "Spreadsheets, formulas, functions, data charts & analysis", DurationMonths = 1, SequenceOrder = 3, StartMonth = 2, EndMonth = 2, ExamRequired = true },
                new CurriculumModule { CourseId = courseBasic.Id, Name = "MS Access", Description = "Databases, tables, queries, forms and reports", DurationMonths = 1, SequenceOrder = 4, StartMonth = 2, EndMonth = 2, ExamRequired = true },
                new CurriculumModule { CourseId = courseBasic.Id, Name = "MS PowerPoint", Description = "Slide presentations, transitions, animations & media", DurationMonths = 1, SequenceOrder = 5, StartMonth = 3, EndMonth = 3, ExamRequired = true },
                new CurriculumModule { CourseId = courseBasic.Id, Name = "MS Publisher", Description = "Marketing flyers, newsletters, business cards & publications", DurationMonths = 1, SequenceOrder = 6, StartMonth = 3, EndMonth = 3, ExamRequired = true },
                new CurriculumModule { CourseId = courseBasic.Id, Name = "MS Outlook", Description = "Business email management, calendar, contacts & scheduling", DurationMonths = 1, SequenceOrder = 7, StartMonth = 3, EndMonth = 3, ExamRequired = true },
                new CurriculumModule { CourseId = courseBasic.Id, Name = "Computer Ethics", Description = "Digital citizenship, intellectual property, cyber laws", DurationMonths = 1, SequenceOrder = 8, StartMonth = 3, EndMonth = 3, ExamRequired = true },
                new CurriculumModule { CourseId = courseBasic.Id, Name = "Internet Training", Description = "Web browsing, search techniques, cloud tools & online safety", DurationMonths = 1, SequenceOrder = 9, StartMonth = 3, EndMonth = 3, ExamRequired = true }
            };
            context.CurriculumModules.AddRange(bcaModules);

            // 7c. Advanced Courses (Configurable, Default Fee $15, 2 months, NO EXAMS, Thursday/Friday)
            var advCourses = new[]
            {
                new Course { Name = "Graphic Design", Code = "ADV-GD", CategoryId = catAdvanced.Id, DurationMonths = 2, DefaultFee = 15.00m, HasExams = false, CertificateRequired = true, DefaultScheduleType = "Weekend", Description = "Photoshop, Illustrator, InDesign and creative branding" },
                new Course { Name = "Data Analysis", Code = "ADV-DA", CategoryId = catAdvanced.Id, DurationMonths = 2, DefaultFee = 15.00m, HasExams = false, CertificateRequired = true, DefaultScheduleType = "Weekend", Description = "Advanced Excel, Power BI, Python and statistical dashboards" },
                new Course { Name = "Odoo ERP System", Code = "ADV-ODOO", CategoryId = catAdvanced.Id, DurationMonths = 2, DefaultFee = 15.00m, HasExams = false, CertificateRequired = true, DefaultScheduleType = "Weekend", Description = "ERP deployment, accounting, inventory, sales & HR modules" },
                new Course { Name = "CCTV Camera", Code = "ADV-CCTV", CategoryId = catAdvanced.Id, DurationMonths = 2, DefaultFee = 15.00m, HasExams = false, CertificateRequired = true, DefaultScheduleType = "Weekend", Description = "Surveillance system installation, IP camera networking & DVR/NVR configuration" }
            };
            context.Courses.AddRange(advCourses);

            // 8. Seed Intakes (Cohorts every 3 months)
            var intakeJan = new Intake { Code = "INTAKE-2027-01", Name = "January 2027 Intake", StartDate = new DateTime(2027, 1, 1), EndDate = new DateTime(2027, 3, 31), RegistrationOpen = true, Notes = "First quarter intake for 2027" };
            var intakeApr = new Intake { Code = "INTAKE-2027-04", Name = "April 2027 Intake", StartDate = new DateTime(2027, 4, 1), EndDate = new DateTime(2027, 6, 30), RegistrationOpen = false, Notes = "Second quarter intake for 2027" };
            var intakeJul = new Intake { Code = "INTAKE-2027-07", Name = "July 2027 Intake", StartDate = new DateTime(2027, 7, 1), EndDate = new DateTime(2027, 9, 30), RegistrationOpen = false, Notes = "Third quarter intake for 2027" };
            var intakeOct = new Intake { Code = "INTAKE-2027-10", Name = "October 2027 Intake", StartDate = new DateTime(2027, 10, 1), EndDate = new DateTime(2027, 12, 31), RegistrationOpen = false, Notes = "Fourth quarter intake for 2027" };
            context.Intakes.AddRange(intakeJan, intakeApr, intakeJul, intakeOct);

            // 9. Seed Grading Scale
            var grades = new[]
            {
                new GradeScale { Grade = "A+", MinPercentage = 90.00m, MaxPercentage = 100.00m, GradePoint = 4.00m, Description = "Distinction / Excellent" },
                new GradeScale { Grade = "A", MinPercentage = 80.00m, MaxPercentage = 89.99m, GradePoint = 3.75m, Description = "Very Good" },
                new GradeScale { Grade = "B", MinPercentage = 70.00m, MaxPercentage = 79.99m, GradePoint = 3.00m, Description = "Good" },
                new GradeScale { Grade = "C", MinPercentage = 60.00m, MaxPercentage = 69.99m, GradePoint = 2.00m, Description = "Satisfactory" },
                new GradeScale { Grade = "D", MinPercentage = 50.00m, MaxPercentage = 59.99m, GradePoint = 1.00m, Description = "Passing" },
                new GradeScale { Grade = "F", MinPercentage = 0.00m, MaxPercentage = 49.99m, GradePoint = 0.00m, Description = "Fail" }
            };
            context.GradeScales.AddRange(grades);

            // 10. Seed Fee Structure for Basic Computer Application
            var bcaFeeStructure = new FeeStructure
            {
                CourseId = courseBasic.Id,
                Name = "Basic Computer Standard Monthly Schedule",
                Items = new List<FeeStructureItem>
                {
                    new FeeStructureItem { ItemName = "Month 1 Tuition Fee", Amount = 10.00m, SequenceOrder = 1, DueMonth = 1 },
                    new FeeStructureItem { ItemName = "Month 2 Tuition Fee", Amount = 7.00m, SequenceOrder = 2, DueMonth = 2 },
                    new FeeStructureItem { ItemName = "Month 3 Tuition Fee", Amount = 25.00m, SequenceOrder = 3, DueMonth = 3 },
                    new FeeStructureItem { ItemName = "Certificate Fee (Configurable)", Amount = 10.00m, SequenceOrder = 4, DueMonth = 3 }
                }
            };
            context.FeeStructures.Add(bcaFeeStructure);

            context.SaveChanges();
        }

        private static string HashPassword(string password)
        {
            using var sha = SHA256.Create();
            var bytes = sha.ComputeHash(Encoding.UTF8.GetBytes(password));
            return Convert.ToBase64String(bytes);
        }
    }
}
