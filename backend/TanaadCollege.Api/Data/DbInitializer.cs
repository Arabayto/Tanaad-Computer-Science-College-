using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.EntityFrameworkCore;
using TanaadCollege.Api.Models;
using TanaadCollege.Api.Services;

namespace TanaadCollege.Api.Data
{
    public static class DbInitializer
    {
        public static void Initialize(TanaadDbContext context)
        {
            context.Database.EnsureCreated();
            EnsureSchemaUpgrades(context);

            // Every seed group is idempotent: a partially-seeded database
            // (for example from an interrupted first run) is completed on
            // the next start instead of being left broken forever.
            // Professional role names (Mubarik, 2026-12-17): Manager
            // has full control of all branches, Cashier runs the front
            // desk, Teacher remains for future users. There is no
            // Admin or Staff role: a legacy Admin role row is renamed
            // to Manager in place, and a legacy Staff role is merged
            // into Cashier, so existing user links survive.
            var (managerRole, cashierRole) = EnsureRoles(context);
            context.SaveChanges();

            EnsureBranches(context);

            // One-time production fresh start, gated by the
            // TANAAD_PRODUCTION_RESET env token (see
            // Services/ProductionReset.cs). No token = no wipe.
            // Once applied, the marker row keeps the database
            // production-clean forever: seeded monthly test batches
            // and login users are never resurrected on restart,
            // even after the env var is removed.
            var productionClean = ProductionReset.ApplyIfRequested(
                context, managerRole, cashierRole);
            if (!productionClean)
                EnsureUsers(context, managerRole, cashierRole);

            // One-time Manager/Cashier password rotation, gated by
            // the TANAAD_PASSWORD_ROTATION env token (see
            // Services/PasswordRotation.cs). No token = no change.
            // Only the two password hashes + token versions change;
            // college data is never touched.
            PasswordRotation.ApplyIfRequested(context);

            // One-time real-use wipe, gated by the TANAAD_REAL_USE_WIPE
            // env token (see Services/RealUseWipe.cs). No token = no
            // wipe. Erases only students/payments/attendance and their
            // linked records; courses, times, exams, intakes, sections
            // and users are kept.
            RealUseWipe.ApplyIfRequested(context);
            EnsureTimeSlots(context);
            EnsureRooms(context);
            EnsureInstructors(context);
            context.SaveChanges();

            var catAdvanced = EnsureCategory(context, "Advanced Courses", "ADV",
                "Short professional courses (2 months) for working specialists. Runs on Thursday and Friday. No exams.",
                false, "Thursday and Friday");
            var catDiploma = EnsureCategory(context, "Diploma in ICT", "DIP",
                "8-month comprehensive technical diploma with modular exams. Available in Normal (Sat-Wed) and Weekend (Thu-Fri) tracks.",
                true, "Saturday to Wednesday");
            var catBasic = EnsureCategory(context, "Basic Computer Application", "BCA",
                "3-month foundational IT office skills program with monthly fee progression ($10, $7, $25). Includes exams.",
                true, "Saturday to Wednesday");
            context.SaveChanges();

            // DefaultFee is the per-stage (per-component) fee shown for
            // Diploma in ICT: $15 per component, certificate separate.
            // The old $180 whole-course default is reconciled to $15 so
            // no screen displays $180 as the fee; any other value an
            // manager set deliberately is left alone.
            var courseDiploma = EnsureCourse(context, "Diploma in ICT", "DIP-ICT", catDiploma.Id, 9, 15.00m,
                true, "Normal", "9-Month Diploma in ICT");
            if (courseDiploma.Description == "8-Month Professional Information and Communications Technology Diploma")
                courseDiploma.Description = "9-Month Diploma in ICT";
            if (courseDiploma.DefaultFee == 180.00m)
                courseDiploma.DefaultFee = 15.00m;
            context.SaveChanges();
            ReconcileDiplomaModules(context, courseDiploma);

            // DefaultFee is the first-month fee shown for Basic ($10);
            // Month 2 is $7 and Month 3 is the $25 certificate month.
            // The old whole-course default is reconciled to $10 so no
            // screen displays a total of all months as the fee.
            var courseBasic = EnsureCourse(context, "Basic Computer Application", "BCA-01", catBasic.Id, 3, 10.00m,
                true, "Normal", "3-Month Comprehensive Foundations of Computing & Office Applications");
            if (courseBasic.DefaultFee == 42.00m)
                courseBasic.DefaultFee = 10.00m;
            context.SaveChanges();
            // Basic cycle: Month 1 ($10) Windows 11 + MS Word, exam each;
            // Month 2 ($7) MS Excel (one exam alone) + MS Access &
            // MS PowerPoint (one combined exam);
            // Month 3 ($25 certificate fee only) MS Publisher & MS Outlook
            // (one exam) and Computer Ethics & Internet Training (one exam,
            // separate). Paid month by month; no grand total is shown.
            UpsertModule(context, courseBasic.Id, "Windows 11", "OS navigation, file system, settings & security", 1, 1, 1, 1);
            UpsertModule(context, courseBasic.Id, "MS Word", "Professional document authoring, formatting, tables & layout", 1, 2, 1, 1);
            UpsertModule(context, courseBasic.Id, "MS Excel", "Spreadsheets, formulas, functions, data charts & analysis", 1, 3, 2, 2);
            // MS Access + MS PowerPoint are ONE section: one combined exam.
            MergeAccessPowerPointModule(context, courseBasic.Id);
            // MS Publisher + MS Outlook are ONE section: one exam.
            MergePublisherOutlookModule(context, courseBasic.Id);
            // Computer Ethics + Internet Training are ONE section: one book, one exam.
            MergeEthicsInternetModule(context, courseBasic.Id);

            EnsureCourse(context, "Graphic Design", "ADV-GD", catAdvanced.Id, 2, 15.00m, false, "Weekend",
                "Photoshop, Illustrator, InDesign and creative branding");
            EnsureCourse(context, "Data Analysis", "ADV-DA", catAdvanced.Id, 2, 15.00m, false, "Weekend",
                "Advanced Excel, Power BI, Python and statistical dashboards");
            EnsureCourse(context, "Odoo ERP System", "ADV-ODOO", catAdvanced.Id, 2, 15.00m, false, "Weekend",
                "ERP deployment, accounting, inventory, sales & HR modules");
            EnsureCourse(context, "CCTV Camera", "ADV-CCTV", catAdvanced.Id, 2, 15.00m, false, "Weekend",
                "Surveillance system installation, IP camera networking & DVR/NVR configuration");
            context.SaveChanges();

            // Monthly batches are seeded only before the production
            // fresh start. After it, the system starts with zero
            // batches and the manager creates the real one; restarts must
            // never resurrect seeded test batches.
            if (!productionClean)
                EnsureIntakes(context);
            // Repair legacy INTAKE- codes and month-named intakes whose
            // dates disagree with the name (e.g. "February 2027" stored
            // with 2026 dates). Code strings/dates only; nothing deleted,
            // collisions left alone. See Services/IntakeNaming.cs.
            foreach (var line in IntakeNaming.Reconcile(context))
                Console.WriteLine("[IntakeNaming] " + line);
            EnsureGradeScales(context);
            EnsureDiplomaFeeStructure(context, courseDiploma.Id);
            EnsureFeeStructure(context, courseBasic.Id);
            context.SaveChanges();
            // Repair enrollments stored with only the first stage as
            // tuition (Register bug): internal stage schedule only,
            // payments/history untouched. See StageFeeSchedule.
            foreach (var line in StageFeeSchedule.ReconcileOneStageTotals(context))
                Console.WriteLine("[StageFees] " + line);
            BackfillBranches(context);
        }


        // Diploma in ICT has eight components over nine months.
        // Existing modules are renamed/repurposed in place so exam and
        // section links survive (Hardware (A+) becomes A+, the
        // old two-month Web Design becomes month 4 and Web Development
        // (JavaScript) is added as month 5, and so on). Missing components
        // are created; Basic Computer Application is untouched.
        private static void ReconcileDiplomaModules(TanaadDbContext context, Course course)
        {
            var desired = new[]
            {
                ("A+", "Computer architecture, assembly, repair & troubleshooting", 1),
                ("A+2", "Operating systems, diagnostics, maintenance & support", 2),
                ("Multimedia", "Digital audio, video, graphics & content production", 3),
                ("Web Design", "HTML5, CSS3 and responsive UI design", 4),
                ("Web Development (JavaScript)", "JavaScript programming for interactive web applications", 5),
                ("Networking", "TCP/IP, routing, switching, LAN configuration & network security", 6),
                ("Database", "Relational database design, SQL querying, and administration", 7),
                ("Programming (C#)", "C# programming, algorithms and logic", 8)
            };
            var aliases = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase)
            {
                ["A+"] = new[] { "A+ Month 1", "Hardware (A+)", "Hardware" },
                ["A+2"] = new[] { "A+ Month 2", "Hardware (A+) Month 2", "A+ 2" },
                ["Web Development (JavaScript)"] = new[] { "Web Development", "JavaScript" },
                ["Programming (C#)"] = new[] { "Programming", "C#", "Programming C#", "C# Programming" }
            };

            var modules = context.CurriculumModules
                .Where(m => m.CourseId == course.Id)
                .OrderBy(m => m.SequenceOrder).ThenBy(m => m.Id)
                .ToList();
            var claimed = new HashSet<int>();
            var missing = new List<(string Name, string Description, int Month)>();

            foreach (var (name, description, month) in desired)
            {
                var module = modules.FirstOrDefault(m =>
                    !claimed.Contains(m.Id) &&
                    (string.Equals(m.Name, name, StringComparison.OrdinalIgnoreCase) ||
                     (aliases.TryGetValue(name, out var names) &&
                      names.Any(a => string.Equals(m.Name, a, StringComparison.OrdinalIgnoreCase)))));
                if (module == null)
                {
                    missing.Add((name, description, month));
                    continue;
                }
                claimed.Add(module.Id);
                module.Name = name;
                module.Description = description;
                module.DurationMonths = month == 8 ? 2 : 1;
                module.SequenceOrder = month;
                module.StartMonth = month;
                module.EndMonth = month + module.DurationMonths - 1;
                module.ExamRequired = true;
                module.IsActive = true;
            }

            // Repurpose leftover modules for missing components before
            // creating new rows, so a module carrying exams is renamed
            // rather than deleted.
            var leftovers = modules.Where(m => !claimed.Contains(m.Id)).ToList();
            foreach (var (name, description, month) in missing)
            {
                var reuse = leftovers.FirstOrDefault();
                if (reuse != null)
                {
                    leftovers.Remove(reuse);
                    claimed.Add(reuse.Id);
                    reuse.Name = name;
                    reuse.Description = description;
                    reuse.DurationMonths = month == 8 ? 2 : 1;
                    reuse.SequenceOrder = month;
                    reuse.StartMonth = month;
                    reuse.EndMonth = month + reuse.DurationMonths - 1;
                    reuse.ExamRequired = true;
                    reuse.IsActive = true;
                }
                else
                {
                    var duration = month == 8 ? 2 : 1;
                    EnsureModule(context, course.Id, name, description, duration, month, month, month + duration - 1);
                }
            }

            // Anything still left over is not part of the 8 components.
            // Move its exam/section links to the component in the same
            // month (or the last component) and remove the extra row;
            // exam history itself is never deleted.
            if (leftovers.Count > 0)
            {
                context.SaveChanges();
                var components = context.CurriculumModules
                    .Where(m => m.CourseId == course.Id && claimed.Contains(m.Id))
                    .ToList();
                foreach (var extra in leftovers)
                {
                    var target = components
                        .OrderBy(m => Math.Abs(m.StartMonth - extra.StartMonth))
                        .ThenBy(m => m.SequenceOrder)
                        .FirstOrDefault();
                    if (target != null)
                    {
                        foreach (var exam in context.Exams.Where(e => e.ModuleId == extra.Id))
                            exam.ModuleId = target.Id;
                        foreach (var section in context.ClassSections.Where(cs => cs.ModuleId == extra.Id))
                            section.ModuleId = target.Id;
                    }
                    context.CurriculumModules.Remove(extra);
                }
            }

            foreach (var (oldName, name) in new[] { ("A+ Month 1", "A+"), ("A+ Month 2", "A+2") })
            {
                var prefix = oldName + " · ";
                foreach (var section in context.ClassSections.Where(s =>
                    s.CourseId == course.Id && s.SectionName.StartsWith(prefix)))
                    section.SectionName = name + section.SectionName[oldName.Length..];

                var oldTitle = oldName + " Exam";
                foreach (var exam in context.Exams.Where(e =>
                    e.CourseId == course.Id && (e.ComponentName == oldName || e.Title == oldTitle)))
                {
                    if (exam.ComponentName == oldName) exam.ComponentName = name;
                    if (exam.Title == oldTitle) exam.Title = name + " Exam";
                }
            }

            course.DurationMonths = 9;
            context.SaveChanges();
        }

        // Backfill branch assignments for rows that predate branches.
        // Runs on every start; each statement only touches null rows, so
        // it is idempotent and never overwrites a real assignment. This
        // EF version covers fresh/non-Npgsql databases; the Npgsql DDL
        // in EnsureSchemaUpgrades does the same for the live database
        // before seeding.
        private static void BackfillBranches(TanaadDbContext context)
        {
            var firstBranchId = context.Branches.OrderBy(b => b.Id)
                .Select(b => (int?)b.Id).FirstOrDefault();
            if (!firstBranchId.HasValue) return;

            foreach (var student in context.Students.Where(s => s.BranchId == null))
                student.BranchId = firstBranchId;
            context.SaveChanges();
            foreach (var student in context.Students.Where(s => s.OriginalBranchId == null))
                student.OriginalBranchId = student.BranchId;
            foreach (var enrollment in context.Enrollments.Where(e => e.BranchId == null))
                enrollment.BranchId = firstBranchId;
            foreach (var payment in context.Payments.Where(p => p.BranchId == null))
                payment.BranchId = firstBranchId;
            foreach (var section in context.ClassSections.Where(cs => cs.BranchId == null))
                section.BranchId = firstBranchId;
            foreach (var user in context.Users
                         .Include(u => u.Role)
                         .Where(u => u.BranchId == null &&
                                     (u.Role == null || (u.Role.Name.ToLower() != "manager" && u.Role.Name.ToLower() != "admin"))))
                user.BranchId = firstBranchId;
            context.SaveChanges();
        }

        private static void MergeEthicsInternetModule(TanaadDbContext context, int courseId)
        {
            const string mergedName = "Computer Ethics & Internet Training";
            var modules = context.CurriculumModules.Where(m => m.CourseId == courseId &&
                (m.Name == "Computer Ethics" || m.Name == "Internet Training" || m.Name == mergedName)).ToList();
            var keep = modules.FirstOrDefault(m => m.Name == mergedName) ?? modules.FirstOrDefault();
            if (keep == null)
            {
                EnsureModule(context, courseId, mergedName,
                    "Digital citizenship, intellectual property, cyber laws, web browsing, search techniques, cloud tools & online safety",
                    1, 6, 3, 3);
                return;
            }
            keep.Name = mergedName;
            keep.Description = "Digital citizenship, intellectual property, cyber laws, web browsing, search techniques, cloud tools & online safety";
            keep.SequenceOrder = 6; keep.StartMonth = 3; keep.EndMonth = 3; keep.ExamRequired = true; keep.IsActive = true;
            foreach (var dup in modules.Where(m => m.Id != keep.Id))
            {
                foreach (var exam in context.Exams.Where(e => e.ModuleId == dup.Id)) exam.ModuleId = keep.Id;
                context.CurriculumModules.Remove(dup);
            }
            context.SaveChanges();
        }

        private static void MergeAccessPowerPointModule(TanaadDbContext context, int courseId)
        {
            const string mergedName = "MS Access & MS PowerPoint";
            var modules = context.CurriculumModules.Where(m => m.CourseId == courseId &&
                (m.Name == "MS Access" || m.Name == "MS PowerPoint" || m.Name == mergedName)).ToList();
            var keep = modules.FirstOrDefault(m => m.Name == mergedName) ?? modules.FirstOrDefault();
            if (keep == null)
            {
                EnsureModule(context, courseId, mergedName,
                    "Databases, tables, queries, forms and reports; slide presentations, transitions, animations & media",
                    1, 4, 2, 2);
                return;
            }
            keep.Name = mergedName;
            keep.Description = "Databases, tables, queries, forms and reports; slide presentations, transitions, animations & media";
            keep.SequenceOrder = 4; keep.StartMonth = 2; keep.EndMonth = 2; keep.ExamRequired = true; keep.IsActive = true;
            foreach (var dup in modules.Where(m => m.Id != keep.Id))
            {
                foreach (var exam in context.Exams.Where(e => e.ModuleId == dup.Id)) exam.ModuleId = keep.Id;
                context.CurriculumModules.Remove(dup);
            }
            context.SaveChanges();
        }

        private static void MergePublisherOutlookModule(TanaadDbContext context, int courseId)
        {
            const string mergedName = "MS Publisher & MS Outlook";
            var modules = context.CurriculumModules.Where(m => m.CourseId == courseId &&
                (m.Name == "MS Publisher" || m.Name == "MS Outlook" || m.Name == mergedName)).ToList();
            var keep = modules.FirstOrDefault(m => m.Name == mergedName) ?? modules.FirstOrDefault();
            if (keep == null)
            {
                EnsureModule(context, courseId, mergedName,
                    "Marketing flyers, newsletters, business cards & publications; business email management, calendar, contacts & scheduling",
                    1, 5, 3, 3);
                return;
            }
            keep.Name = mergedName;
            keep.Description = "Marketing flyers, newsletters, business cards & publications; business email management, calendar, contacts & scheduling";
            keep.SequenceOrder = 5; keep.StartMonth = 3; keep.EndMonth = 3; keep.ExamRequired = true; keep.IsActive = true;
            foreach (var dup in modules.Where(m => m.Id != keep.Id))
            {
                foreach (var exam in context.Exams.Where(e => e.ModuleId == dup.Id)) exam.ModuleId = keep.Id;
                context.CurriculumModules.Remove(dup);
            }
            context.SaveChanges();
        }

        // Like EnsureModule, but also updates sequence/months on an existing
        // module so an already-deployed database follows the current cycle.
        private static void UpsertModule(TanaadDbContext context, int courseId, string name, string description,
            int durationMonths, int sequence, int startMonth, int endMonth)
        {
            var module = context.CurriculumModules.FirstOrDefault(m => m.CourseId == courseId && m.Name == name);
            if (module == null)
            {
                EnsureModule(context, courseId, name, description, durationMonths, sequence, startMonth, endMonth);
                return;
            }
            module.Description = description;
            module.DurationMonths = durationMonths;
            module.SequenceOrder = sequence;
            module.StartMonth = startMonth;
            module.EndMonth = endMonth;
            module.ExamRequired = true;
            module.IsActive = true;
        }

        private static Role EnsureRole(TanaadDbContext context, string name, string description)
        {
            var role = context.Roles.FirstOrDefault(r => r.Name == name);
            if (role == null)
            {
                role = new Role { Name = name, Description = description };
                context.Roles.Add(role);
            }
            return role;
        }

        // Manager / Cashier / Teacher are the only roles. Legacy rows
        // from the test period are migrated in place: Admin becomes
        // Manager (same row, user links survive), Staff merges into
        // Cashier (users reassigned, Staff row removed).
        private static (Role Manager, Role Cashier) EnsureRoles(TanaadDbContext context)
        {
            var manager = context.Roles.FirstOrDefault(r => r.Name == "Manager");
            var legacyAdmin = context.Roles.FirstOrDefault(r => r.Name == "Admin");
            if (manager == null && legacyAdmin != null)
            {
                legacyAdmin.Name = "Manager";
                manager = legacyAdmin;
            }
            manager ??= EnsureRole(context, "Manager",
                "Manager with full control of all branches");
            manager.Description = "Manager with full control of all branches";
            if (legacyAdmin != null && legacyAdmin.Id != manager.Id)
            {
                foreach (var user in context.Users.Where(u => u.RoleId == legacyAdmin.Id))
                    user.RoleId = manager.Id;
                context.Roles.Remove(legacyAdmin);
            }

            var cashier = EnsureRole(context, "Cashier",
                "Cashier for admissions, enrolments, payments and receipts");
            cashier.Description =
                "Cashier for admissions, enrolments, payments and receipts";
            context.SaveChanges(); // cashier Id exists before merging Staff

            var legacyStaff = context.Roles.FirstOrDefault(r => r.Name == "Staff");
            if (legacyStaff != null)
            {
                foreach (var user in context.Users.Where(u => u.RoleId == legacyStaff.Id))
                    user.RoleId = cashier.Id;
                context.Roles.Remove(legacyStaff);
            }

            EnsureRole(context, "Teacher",
                "Teacher for exams, results, and class schedules");
            return (manager, cashier);
        }

        private static void EnsureBranches(TanaadDbContext context)
        {
            var branches = new[]
            {
                ("Tanaad Campus One", "CAMPUS-1"),
                ("Tanaad Campus 2", "CAMPUS-2")
            };
            foreach (var (name, code) in branches)
            {
                if (!context.Branches.Any(b => b.Name == name))
                {
                    context.Branches.Add(new Branch
                    {
                        Name = name, Code = code, IsActive = true,
                        CreatedAt = DateTime.UtcNow
                    });
                }
            }
            context.SaveChanges();
        }

        private static void EnsureUsers(TanaadDbContext context, Role managerRole, Role cashierRole)
        {
            bool needManager = !context.Users.Any(u => u.Username == "manager");
            bool needCashier = !context.Users.Any(u => u.Username == "cashier");
            if (!needManager && !needCashier) return;

            var managerPassword = Environment.GetEnvironmentVariable("TANAAD_MANAGER_PASSWORD");
            var cashierPassword = Environment.GetEnvironmentVariable("TANAAD_CASHIER_PASSWORD");
            if (needManager && (string.IsNullOrWhiteSpace(managerPassword) || managerPassword.Length < 12))
                throw new InvalidOperationException(
                    "TANAAD_MANAGER_PASSWORD must be set to at least 12 characters before first database seeding.");
            if (needCashier && (string.IsNullOrWhiteSpace(cashierPassword) || cashierPassword.Length < 12))
                throw new InvalidOperationException(
                    "TANAAD_CASHIER_PASSWORD must be set to at least 12 characters before first database seeding.");
            if (needManager && needCashier && managerPassword == cashierPassword)
                throw new InvalidOperationException(
                    "TANAAD_MANAGER_PASSWORD and TANAAD_CASHIER_PASSWORD must be different.");

            if (needManager)
            {
                context.Users.Add(new User
                {
                    Username = "manager",
                    Email = "manager@tanaad.edu.so",
                    FullName = "Manager",
                    PasswordHash = PasswordHasher.Hash(managerPassword!),
                    RoleId = managerRole.Id,
                    BranchId = null, // Manager sees all branches
                    IsActive = true
                });
            }
            if (needCashier)
            {
                var firstBranchId = context.Branches.OrderBy(b => b.Id)
                    .Select(b => (int?)b.Id).FirstOrDefault();
                context.Users.Add(new User
                {
                    Username = "cashier",
                    Email = "cashier@tanaad.edu.so",
                    FullName = "Cashier",
                    PasswordHash = PasswordHasher.Hash(cashierPassword!),
                    RoleId = cashierRole.Id,
                    BranchId = firstBranchId,
                    IsActive = true
                });
            }
            context.SaveChanges();
        }

        private static void EnsureTimeSlots(TanaadDbContext context)
        {
            var slots = new[]
            {
                ("08:00 AM - 09:00 AM", 8, 0, 9, 0, "Morning"),
                ("09:00 AM - 10:00 AM", 9, 0, 10, 0, "Morning"),
                ("10:00 AM - 11:00 AM", 10, 0, 11, 0, "Morning"),
                ("02:30 PM - 03:30 PM", 14, 30, 15, 30, "Afternoon"),
                ("04:00 PM - 05:00 PM", 16, 0, 17, 0, "Afternoon"),
                ("05:00 PM - 06:00 PM", 17, 0, 18, 0, "Afternoon"),
                ("06:30 PM - 07:30 PM", 18, 30, 19, 30, "Evening"),
                ("07:30 PM - 08:30 PM", 19, 30, 20, 30, "Evening")
            };
            foreach (var (name, sh, sm, eh, em, session) in slots)
            {
                var start = new TimeSpan(sh, sm, 0);
                var end = new TimeSpan(eh, em, 0);
                if (!context.TimeSlots.Any(t => t.StartTime == start && t.EndTime == end))
                {
                    context.TimeSlots.Add(new TimeSlot
                    {
                        Name = name, StartTime = start, EndTime = end,
                        SessionType = session, IsActive = true
                    });
                }
            }
        }

        private static void EnsureRooms(TanaadDbContext context)
        {
            var rooms = new[]
            {
                ("Room 1", 35, "Standard lecture classroom"),
                ("Room 2", 35, "Standard lecture classroom"),
                ("Room 3", 30, "Standard lecture classroom"),
                ("Lab 1", 25, "Network & Hardware Lab"),
                ("Lab 2", 25, "Software & Multimedia Lab")
            };
            foreach (var (name, capacity, notes) in rooms)
            {
                if (!context.Rooms.Any(r => r.Name == name))
                    context.Rooms.Add(new Room { Name = name, Capacity = capacity, Status = "Available", Notes = notes });
            }
        }

        private static void EnsureInstructors(TanaadDbContext context)
        {
            var instructors = new[]
            {
                ("Teacher Ahmed Ali", "+252 61 5001122", "ahmed.ali@tanaad.edu.so", "Hardware (A+) & Networking"),
                ("Teacher Mohamed Jama", "+252 61 5002233", "mohamed.jama@tanaad.edu.so", "Web Design & Programming"),
                ("Teacher Hassan Warsame", "+252 61 5003344", "hassan.warsame@tanaad.edu.so", "Multimedia & Graphic Design"),
                ("Teacher Fatima Farah", "+252 61 5004455", "fatima.farah@tanaad.edu.so", "Database & Basic Computer Application")
            };
            foreach (var (name, phone, email, spec) in instructors)
            {
                if (!context.Instructors.Any(i => i.Email == email))
                {
                    context.Instructors.Add(new Instructor
                    {
                        Name = name, Phone = phone, Email = email,
                        Specialization = spec, Status = "Active"
                    });
                }
            }
        }

        private static CourseCategory EnsureCategory(TanaadDbContext context, string name, string code,
            string description, bool hasExams, string defaultDays)
        {
            var category = context.CourseCategories.FirstOrDefault(c => c.Code == code);
            if (category == null)
            {
                category = new CourseCategory
                {
                    Name = name, Code = code, Description = description,
                    HasExams = hasExams, DefaultDays = defaultDays
                };
                context.CourseCategories.Add(category);
            }
            return category;
        }

        private static Course EnsureCourse(TanaadDbContext context, string name, string code, int categoryId,
            int durationMonths, decimal fee, bool hasExams, string scheduleType, string description)
        {
            var course = context.Courses.FirstOrDefault(c => c.Code == code);
            if (course == null)
            {
                course = new Course
                {
                    Name = name, Code = code, CategoryId = categoryId,
                    DurationMonths = durationMonths, DefaultFee = fee, HasExams = hasExams,
                    CertificateRequired = true, DefaultScheduleType = scheduleType,
                    Description = description, IsActive = true
                };
                context.Courses.Add(course);
            }
            return course;
        }

        private static void EnsureModule(TanaadDbContext context, int courseId, string name, string description,
            int durationMonths, int sequence, int startMonth, int endMonth)
        {
            if (!context.CurriculumModules.Any(m => m.CourseId == courseId && m.Name == name))
            {
                context.CurriculumModules.Add(new CurriculumModule
                {
                    CourseId = courseId, Name = name, Description = description,
                    DurationMonths = durationMonths, SequenceOrder = sequence,
                    StartMonth = startMonth, EndMonth = endMonth,
                    ExamRequired = true, IsActive = true
                });
            }
        }

        private static void EnsureIntakes(TanaadDbContext context)
        {
            // Monthly batches for the current month and the next 11 months,
            // so the system always has an open intake without hard-coded years.
            var now = DateTime.UtcNow;
            var first = new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc);
            for (int offset = 0; offset < 12; offset++)
            {
                var start = first.AddMonths(offset);
                var end = start.AddMonths(1).AddDays(-1);
                string code = IntakeNaming.CodeFor(start);
                if (!context.Intakes.Any(i => i.Code == code))
                {
                    context.Intakes.Add(new Intake
                    {
                        Code = code,
                        Name = $"{start:MMMM yyyy} Batch",
                        StartDate = start,
                        EndDate = end,
                        RegistrationOpen = offset <= 1,
                        Notes = $"Monthly intake batch for {start:MMMM yyyy}",
                        CreatedAt = DateTime.UtcNow
                    });
                }
            }
        }

        private static void EnsureGradeScales(TanaadDbContext context)
        {
            var grades = new[]
            {
                ("A+", 90.00m, 100.00m, 4.00m, "Distinction / Excellent"),
                ("A", 80.00m, 89.99m, 3.75m, "Very Good"),
                ("B", 70.00m, 79.99m, 3.00m, "Good"),
                ("C", 60.00m, 69.99m, 2.00m, "Satisfactory"),
                ("D", 50.00m, 59.99m, 1.00m, "Passing"),
                ("F", 0.00m, 49.99m, 0.00m, "Fail")
            };
            foreach (var (grade, min, max, points, description) in grades)
            {
                if (!context.GradeScales.Any(g => g.Grade == grade))
                {
                    context.GradeScales.Add(new GradeScale
                    {
                        Grade = grade, MinPercentage = min, MaxPercentage = max,
                        GradePoint = points, Description = description
                    });
                }
            }
        }

        // Nine teaching months at $15 per month, then the certificate fee.
        public const string DiplomaFeeScheduleName = "Diploma in ICT Fee Schedule";
        internal const string LegacyDiplomaFeeScheduleName = "Diploma in ICT Stage Schedule";
        public const string ProgrammingMonth1Fee = "Programming (C#) Month 1";
        public const string ProgrammingMonth2Fee = "Programming (C#) Month 2";

        private static void EnsureDiplomaFeeStructure(TanaadDbContext context, int diplomaCourseId)
        {
            // Existing batch-specific schedules also carry their own fee labels.
            var diplomaItems = context.FeeStructureItems
                .Where(i => i.FeeStructure!.CourseId == diplomaCourseId)
                .ToList();
            foreach (var item in diplomaItems)
                item.ItemName = StageFeeSchedule.NormalizeDiplomaItemName(item.ItemName);

            var components = new[]
            {
                "A+", "A+2", "Multimedia", "Web Design",
                "Web Development (JavaScript)", "Networking", "Database", ProgrammingMonth1Fee, ProgrammingMonth2Fee
            };
            var structure = context.FeeStructures
                .Include(f => f.Items)
                .OrderBy(f => f.Id)
                .FirstOrDefault(f => f.CourseId == diplomaCourseId
                                     && (f.Name == DiplomaFeeScheduleName || f.Name == LegacyDiplomaFeeScheduleName)
                                     && f.IntakeId == null);
            if (structure == null)
            {
                structure = new FeeStructure
                {
                    CourseId = diplomaCourseId
                };
                context.FeeStructures.Add(structure);
            }
            structure.Name = DiplomaFeeScheduleName;

            var desiredNames = components.Concat(new[] { "Certificate Fee" }).ToList();
            foreach (var stale in structure.Items
                         .Where(i => !desiredNames.Any(n =>
                             string.Equals(n, i.ItemName, StringComparison.OrdinalIgnoreCase)))
                         .Concat(structure.Items
                             .GroupBy(i => i.ItemName, StringComparer.OrdinalIgnoreCase)
                             .SelectMany(g => g.Skip(1)))
                         .Distinct().ToList())
            {
                structure.Items.Remove(stale);
                context.FeeStructureItems.Remove(stale);
            }

            for (int i = 0; i < components.Length; i++)
            {
                var item = structure.Items.FirstOrDefault(x =>
                    string.Equals(x.ItemName, components[i], StringComparison.OrdinalIgnoreCase));
                if (item == null)
                {
                    item = new FeeStructureItem { ItemName = components[i] };
                    structure.Items.Add(item);
                }
                item.ItemName = components[i];
                item.Amount = 15.00m;
                item.SequenceOrder = i + 1;
                item.DueMonth = i + 1;
            }

            var certificate = structure.Items.FirstOrDefault(x =>
                string.Equals(x.ItemName, "Certificate Fee", StringComparison.OrdinalIgnoreCase));
            if (certificate == null)
            {
                certificate = new FeeStructureItem
                {
                    ItemName = "Certificate Fee",
                    Amount = 65.00m
                };
                structure.Items.Add(certificate);
            }
            // Amount deliberately not reset: an manager-edited certificate
            // fee survives restarts.
            certificate.ItemName = "Certificate Fee";
            certificate.SequenceOrder = components.Length + 1;
            certificate.DueMonth = components.Length + 1;
        }

        private static void EnsureFeeStructure(TanaadDbContext context, int basicCourseId)
        {
            // Basic months: Month 1 $10, Month 2 $7, Month 3
            // certificate fee $25 (certificate included, no extra charge).
            const string name = "Basic Computer Standard Monthly Schedule";
            var desired = new[]
            {
                ("Month 1 Tuition Fee", 10.00m, 1, 1),
                ("Month 2 Tuition Fee", 7.00m, 2, 2),
                ("Month 3 Certificate Fee", 25.00m, 3, 3)
            };
            var structure = context.FeeStructures
                .Include(f => f.Items)
                .FirstOrDefault(f => f.CourseId == basicCourseId && f.Name == name);
            if (structure == null)
            {
                structure = new FeeStructure { CourseId = basicCourseId, Name = name };
                context.FeeStructures.Add(structure);
            }
            // Reconcile existing items in place: drop stale items (old
            // Month 3 Tuition / separate Certificate Fee), update or add
            // the three correct ones. Idempotent on every start.
            foreach (var stale in structure.Items
                         .Where(i => !desired.Any(d => d.Item1 == i.ItemName))
                         .Concat(structure.Items.GroupBy(i => i.ItemName).SelectMany(g => g.Skip(1)))
                         .Distinct().ToList())
            {
                structure.Items.Remove(stale);
                context.FeeStructureItems.Remove(stale);
            }
            foreach (var (itemName, amount, sequence, dueMonth) in desired)
            {
                var item = structure.Items.FirstOrDefault(i => i.ItemName == itemName);
                if (item == null)
                {
                    item = new FeeStructureItem { ItemName = itemName };
                    structure.Items.Add(item);
                }
                item.Amount = amount;
                item.SequenceOrder = sequence;
                item.DueMonth = dueMonth;
            }
        }

        // EnsureCreated never alters an existing database. Apply the columns
        // and indexes added after first release with idempotent DDL so an
        // already-deployed database upgrades in place on startup.
        private static void EnsureSchemaUpgrades(TanaadDbContext context)
        {
            if (!context.Database.IsNpgsql()) return;

            var statements = new[]
            {
                "ALTER TABLE \"Students\" DROP COLUMN IF EXISTS \"Email\"",
                "ALTER TABLE \"Students\" DROP COLUMN IF EXISTS \"DateOfBirth\"",
                "ALTER TABLE \"Students\" DROP COLUMN IF EXISTS \"Address\"",
                "ALTER TABLE \"Students\" DROP COLUMN IF EXISTS \"Notes\"",
                "ALTER TABLE \"Users\" ADD COLUMN IF NOT EXISTS \"TokenVersion\" integer NOT NULL DEFAULT 1",
                "ALTER TABLE \"Users\" ADD COLUMN IF NOT EXISTS \"LastLoginAt\" timestamp with time zone NULL",
                "ALTER TABLE \"Enrollments\" ADD COLUMN IF NOT EXISTS \"CompletedAt\" timestamp with time zone NULL",
                "ALTER TABLE \"Payments\" ADD COLUMN IF NOT EXISTS \"PreviousBalance\" numeric(10,2) NOT NULL DEFAULT 0",
                "ALTER TABLE \"Payments\" ADD COLUMN IF NOT EXISTS \"RemainingBalance\" numeric(10,2) NOT NULL DEFAULT 0",
                "ALTER TABLE \"Payments\" ADD COLUMN IF NOT EXISTS \"IdempotencyKey\" character varying(80) NULL",
                "ALTER TABLE \"Payments\" ADD COLUMN IF NOT EXISTS \"IsVoided\" boolean NOT NULL DEFAULT false",
                "ALTER TABLE \"Payments\" ADD COLUMN IF NOT EXISTS \"VoidReason\" character varying(255) NOT NULL DEFAULT ''",
                "ALTER TABLE \"Payments\" ADD COLUMN IF NOT EXISTS \"VoidedAt\" timestamp with time zone NULL",
                "ALTER TABLE \"Payments\" ADD COLUMN IF NOT EXISTS \"VoidedBy\" character varying(100) NOT NULL DEFAULT ''",
                "ALTER TABLE \"Certificates\" ADD COLUMN IF NOT EXISTS \"IsRevoked\" boolean NOT NULL DEFAULT false",
                "ALTER TABLE \"Certificates\" ADD COLUMN IF NOT EXISTS \"RevokedAt\" timestamp with time zone NULL",
                "ALTER TABLE \"Certificates\" ADD COLUMN IF NOT EXISTS \"RevokeReason\" character varying(255) NOT NULL DEFAULT ''",
                "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_Roles_Name\" ON \"Roles\" (\"Name\")",
                "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_CourseCategories_Code\" ON \"CourseCategories\" (\"Code\")",
                "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_Courses_Code\" ON \"Courses\" (\"Code\")",
                "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_Rooms_Name\" ON \"Rooms\" (\"Name\")",
                "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_GradeScales_Grade\" ON \"GradeScales\" (\"Grade\")",
                "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_EnrollmentSections_EnrollmentId_ClassSectionId\" ON \"EnrollmentSections\" (\"EnrollmentId\", \"ClassSectionId\")",
                "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_ExamResults_ExamId_StudentId_EnrollmentId\" ON \"ExamResults\" (\"ExamId\", \"StudentId\", \"EnrollmentId\")",
                "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_Certificates_EnrollmentId\" ON \"Certificates\" (\"EnrollmentId\") WHERE \"IsRevoked\" = false",
                "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_ClassSchedules_ClassSectionId_DayOfWeek_TimeSlotId\" ON \"ClassSchedules\" (\"ClassSectionId\", \"DayOfWeek\", \"TimeSlotId\")",
                "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_Payments_IdempotencyKey\" ON \"Payments\" (\"IdempotencyKey\") WHERE \"IdempotencyKey\" IS NOT NULL",
                // Branches table added after first release: EnsureCreated will
                // not create it on the existing live database, so create it here.
                "CREATE TABLE IF NOT EXISTS \"Branches\" (\"Id\" integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, \"Name\" character varying(100) NOT NULL, \"Code\" character varying(20) NOT NULL DEFAULT '', \"Address\" text NOT NULL DEFAULT '', \"Phone\" text NOT NULL DEFAULT '', \"IsActive\" boolean NOT NULL DEFAULT true, \"CreatedAt\" timestamp with time zone NOT NULL DEFAULT now())",
                "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_Branches_Name\" ON \"Branches\" (\"Name\")",
                // Branch scoping columns (additive only; existing rows are
                // backfilled to the first branch below, never deleted).
                "ALTER TABLE \"Users\" ADD COLUMN IF NOT EXISTS \"BranchId\" integer NULL",
                "ALTER TABLE \"Students\" ADD COLUMN IF NOT EXISTS \"BranchId\" integer NULL",
                "ALTER TABLE \"Students\" ADD COLUMN IF NOT EXISTS \"OriginalBranchId\" integer NULL",
                "ALTER TABLE \"Courses\" ADD COLUMN IF NOT EXISTS \"BranchId\" integer NULL",
                "ALTER TABLE \"Intakes\" ADD COLUMN IF NOT EXISTS \"BranchId\" integer NULL",
                "ALTER TABLE \"ClassSections\" ADD COLUMN IF NOT EXISTS \"BranchId\" integer NULL",
                "ALTER TABLE \"Enrollments\" ADD COLUMN IF NOT EXISTS \"BranchId\" integer NULL",
                "ALTER TABLE \"Enrollments\" ADD COLUMN IF NOT EXISTS \"UsesNineMonthDiplomaPlan\" boolean NOT NULL DEFAULT false",
                "ALTER TABLE \"Payments\" ADD COLUMN IF NOT EXISTS \"BranchId\" integer NULL",
                "ALTER TABLE \"Payments\" ADD COLUMN IF NOT EXISTS \"FeeMonth\" character varying(7) NOT NULL DEFAULT ''",
                "ALTER TABLE \"Payments\" ADD COLUMN IF NOT EXISTS \"ApplyToFeeMonth\" boolean NOT NULL DEFAULT false",
                "ALTER TABLE \"ExamResults\" ADD COLUMN IF NOT EXISTS \"IsAbsent\" boolean NOT NULL DEFAULT false",
                "ALTER TABLE \"Exams\" ADD COLUMN IF NOT EXISTS \"ComponentName\" character varying(200) NOT NULL DEFAULT ''",
                "ALTER TABLE \"Exams\" ADD COLUMN IF NOT EXISTS \"ComponentModuleIds\" character varying(200) NOT NULL DEFAULT ''",
                "CREATE TABLE IF NOT EXISTS \"AttendanceRecords\" (\"Id\" integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, \"ClassSectionId\" integer NOT NULL, \"StudentId\" integer NOT NULL, \"EnrollmentId\" integer NOT NULL, \"Date\" timestamp with time zone NOT NULL, \"Status\" character varying(20) NOT NULL DEFAULT 'Present', \"MarkedBy\" character varying(100) NOT NULL DEFAULT '', \"CreatedAt\" timestamp with time zone NOT NULL DEFAULT now(), \"UpdatedAt\" timestamp with time zone NOT NULL DEFAULT now())",
                "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_AttendanceRecords_ClassSectionId_StudentId_Date\" ON \"AttendanceRecords\" (\"ClassSectionId\", \"StudentId\", \"Date\")",
                "CREATE TABLE IF NOT EXISTS \"SystemSettings\" (\"Id\" integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, \"Key\" character varying(100) NOT NULL, \"Value\" text NOT NULL DEFAULT '', \"UpdatedAt\" timestamp with time zone NOT NULL DEFAULT now())",
                "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_SystemSettings_Key\" ON \"SystemSettings\" (\"Key\")",
                "CREATE TABLE IF NOT EXISTS \"BranchTransfers\" (\"Id\" integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, \"StudentId\" integer NOT NULL, \"FromBranchId\" integer NULL, \"ToBranchId\" integer NOT NULL, \"TransferredBy\" character varying(100) NOT NULL DEFAULT '', \"Notes\" text NOT NULL DEFAULT '', \"CreatedAt\" timestamp with time zone NOT NULL DEFAULT now())",
                "CREATE INDEX IF NOT EXISTS \"IX_Users_BranchId\" ON \"Users\" (\"BranchId\")",
                "CREATE INDEX IF NOT EXISTS \"IX_Students_BranchId\" ON \"Students\" (\"BranchId\")",
                "CREATE INDEX IF NOT EXISTS \"IX_Courses_BranchId\" ON \"Courses\" (\"BranchId\")",
                "CREATE INDEX IF NOT EXISTS \"IX_Intakes_BranchId\" ON \"Intakes\" (\"BranchId\")",
                "CREATE INDEX IF NOT EXISTS \"IX_ClassSections_BranchId\" ON \"ClassSections\" (\"BranchId\")",
                "CREATE INDEX IF NOT EXISTS \"IX_Enrollments_BranchId\" ON \"Enrollments\" (\"BranchId\")",
                "CREATE INDEX IF NOT EXISTS \"IX_Payments_BranchId\" ON \"Payments\" (\"BranchId\")",
                "CREATE INDEX IF NOT EXISTS \"IX_BranchTransfers_StudentId\" ON \"BranchTransfers\" (\"StudentId\")",
                // Pagination/search indexes for the Students and Payments
                // lists (2026-12-19). Real columns only: there is no
                // students.class_id (class is via Enrollments) and no
                // payments.term/status (term = FeeMonth, status = IsVoided).
                // Substring search (lower(...) LIKE '%term%') cannot use a
                // plain btree on FullName/Phone; Phone is indexed for
                // exact/prefix phone lookups only.
                "CREATE INDEX IF NOT EXISTS \"IX_Students_BranchId_Status\" ON \"Students\" (\"BranchId\", \"Status\")",
                "CREATE INDEX IF NOT EXISTS \"IX_Students_RegistrationDate_Id\" ON \"Students\" (\"RegistrationDate\", \"Id\")",
                "CREATE INDEX IF NOT EXISTS \"IX_Students_Phone\" ON \"Students\" (\"Phone\")",
                "CREATE INDEX IF NOT EXISTS \"IX_Enrollments_StudentId_Status\" ON \"Enrollments\" (\"StudentId\", \"Status\")",
                "CREATE INDEX IF NOT EXISTS \"IX_Enrollments_CourseId\" ON \"Enrollments\" (\"CourseId\")",
                "CREATE INDEX IF NOT EXISTS \"IX_Enrollments_IntakeId\" ON \"Enrollments\" (\"IntakeId\")",
                "CREATE INDEX IF NOT EXISTS \"IX_Payments_StudentId_PaymentDate\" ON \"Payments\" (\"StudentId\", \"PaymentDate\")",
                "CREATE INDEX IF NOT EXISTS \"IX_Payments_EnrollmentId_PaymentDate\" ON \"Payments\" (\"EnrollmentId\", \"PaymentDate\")",
                "CREATE INDEX IF NOT EXISTS \"IX_Payments_BranchId_IsVoided_PaymentDate\" ON \"Payments\" (\"BranchId\", \"IsVoided\", \"PaymentDate\")",
                "CREATE INDEX IF NOT EXISTS \"IX_Payments_PaymentDate_Id\" ON \"Payments\" (\"PaymentDate\", \"Id\")",
                "CREATE INDEX IF NOT EXISTS \"IX_Payments_FeeMonth\" ON \"Payments\" (\"FeeMonth\")",
                // Backfill: everything that predates branches belongs to
                // the first branch. Courses/intakes stay null = shared.
                // Manager users stay null = all branches.
                "UPDATE \"Students\" SET \"BranchId\" = (SELECT MIN(\"Id\") FROM \"Branches\") WHERE \"BranchId\" IS NULL",
                "UPDATE \"Students\" SET \"OriginalBranchId\" = \"BranchId\" WHERE \"OriginalBranchId\" IS NULL",
                "UPDATE \"Enrollments\" SET \"BranchId\" = (SELECT MIN(\"Id\") FROM \"Branches\") WHERE \"BranchId\" IS NULL",
                "UPDATE \"Payments\" SET \"BranchId\" = (SELECT MIN(\"Id\") FROM \"Branches\") WHERE \"BranchId\" IS NULL",
                "UPDATE \"ClassSections\" SET \"BranchId\" = (SELECT MIN(\"Id\") FROM \"Branches\") WHERE \"BranchId\" IS NULL",
                "UPDATE \"Users\" SET \"BranchId\" = (SELECT MIN(\"Id\") FROM \"Branches\") WHERE \"BranchId\" IS NULL AND \"RoleId\" IN (SELECT \"Id\" FROM \"Roles\" WHERE lower(\"Name\") NOT IN ('admin', 'manager'))"
            };

            foreach (var sql in statements)
            {
                try { context.Database.ExecuteSqlRaw(sql); }
                catch { /* duplicate legacy data can block a unique index; seeding must still proceed */ }
            }
        }
    }
}
