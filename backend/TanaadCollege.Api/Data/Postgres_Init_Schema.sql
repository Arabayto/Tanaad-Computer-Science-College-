-- =============================================================================
-- Tanaad College Management System - Database Initialization Schema (PostgreSQL)
-- Center of Leading IT & Technology
-- =============================================================================

-- 1. ROLES
CREATE TABLE IF NOT EXISTS "Roles" (
    "Id" SERIAL PRIMARY KEY,
    "Name" VARCHAR(50) NOT NULL UNIQUE,
    "Description" VARCHAR(200) DEFAULT ''
);

-- 2. USERS
CREATE TABLE IF NOT EXISTS "Users" (
    "Id" SERIAL PRIMARY KEY,
    "Username" VARCHAR(50) NOT NULL UNIQUE,
    "Email" VARCHAR(100) NOT NULL UNIQUE,
    "PasswordHash" TEXT NOT NULL,
    "FullName" VARCHAR(100) NOT NULL,
    "RoleId" INT NOT NULL REFERENCES "Roles"("Id") ON DELETE RESTRICT,
    "IsActive" BOOLEAN NOT NULL DEFAULT TRUE,
    "CreatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 3. COURSE CATEGORIES
CREATE TABLE IF NOT EXISTS "CourseCategories" (
    "Id" SERIAL PRIMARY KEY,
    "Name" VARCHAR(100) NOT NULL UNIQUE,
    "Code" VARCHAR(30) NOT NULL UNIQUE,
    "Description" TEXT DEFAULT '',
    "HasExams" BOOLEAN NOT NULL DEFAULT TRUE,
    "DefaultDays" VARCHAR(100) NOT NULL DEFAULT 'Saturday to Wednesday',
    "CreatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 4. COURSES
CREATE TABLE IF NOT EXISTS "Courses" (
    "Id" SERIAL PRIMARY KEY,
    "Name" VARCHAR(120) NOT NULL,
    "Code" VARCHAR(30) NOT NULL UNIQUE,
    "CategoryId" INT NOT NULL REFERENCES "CourseCategories"("Id") ON DELETE RESTRICT,
    "Description" TEXT DEFAULT '',
    "DurationMonths" INT NOT NULL,
    "DefaultFee" NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    "HasExams" BOOLEAN NOT NULL DEFAULT TRUE,
    "CertificateRequired" BOOLEAN NOT NULL DEFAULT TRUE,
    "DefaultScheduleType" VARCHAR(50) NOT NULL DEFAULT 'Normal',
    "IsActive" BOOLEAN NOT NULL DEFAULT TRUE,
    "CreatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 5. CURRICULUM MODULES
CREATE TABLE IF NOT EXISTS "CurriculumModules" (
    "Id" SERIAL PRIMARY KEY,
    "CourseId" INT NOT NULL REFERENCES "Courses"("Id") ON DELETE CASCADE,
    "Name" VARCHAR(120) NOT NULL,
    "Description" TEXT DEFAULT '',
    "DurationMonths" INT NOT NULL DEFAULT 1,
    "SequenceOrder" INT NOT NULL DEFAULT 1,
    "StartMonth" INT NOT NULL DEFAULT 1,
    "EndMonth" INT NOT NULL DEFAULT 1,
    "ExamRequired" BOOLEAN NOT NULL DEFAULT TRUE,
    "IsActive" BOOLEAN NOT NULL DEFAULT TRUE,
    "CreatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 6. INTAKES (COHORTS)
CREATE TABLE IF NOT EXISTS "Intakes" (
    "Id" SERIAL PRIMARY KEY,
    "Code" VARCHAR(40) NOT NULL UNIQUE,
    "Name" VARCHAR(100) NOT NULL,
    "StartDate" TIMESTAMPTZ NOT NULL,
    "EndDate" TIMESTAMPTZ NOT NULL,
    "RegistrationOpen" BOOLEAN NOT NULL DEFAULT TRUE,
    "CreatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 7. ROOMS
CREATE TABLE IF NOT EXISTS "Rooms" (
    "Id" SERIAL PRIMARY KEY,
    "Name" VARCHAR(60) NOT NULL UNIQUE,
    "Capacity" INT NOT NULL DEFAULT 30,
    "Status" VARCHAR(30) NOT NULL DEFAULT 'Available',
    "CreatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 8. INSTRUCTORS
CREATE TABLE IF NOT EXISTS "Instructors" (
    "Id" SERIAL PRIMARY KEY,
    "Name" VARCHAR(120) NOT NULL,
    "Phone" VARCHAR(30) DEFAULT '',
    "Specialization" VARCHAR(120) DEFAULT '',
    "Status" VARCHAR(30) NOT NULL DEFAULT 'Active',
    "CreatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 9. TIME SLOTS (Standard College 1-Hour Intervals)
CREATE TABLE IF NOT EXISTS "TimeSlots" (
    "Id" SERIAL PRIMARY KEY,
    "Name" VARCHAR(60) NOT NULL,
    "StartTime" TIME NOT NULL,
    "EndTime" TIME NOT NULL,
    "SessionType" VARCHAR(30) NOT NULL DEFAULT 'Morning',
    "IsActive" BOOLEAN NOT NULL DEFAULT TRUE
);

-- 10. CLASS SECTIONS
CREATE TABLE IF NOT EXISTS "ClassSections" (
    "Id" SERIAL PRIMARY KEY,
    "SectionName" VARCHAR(80) NOT NULL,
    "CourseId" INT NOT NULL REFERENCES "Courses"("Id") ON DELETE RESTRICT,
    "ModuleId" INT REFERENCES "CurriculumModules"("Id") ON DELETE SET NULL,
    "IntakeId" INT NOT NULL REFERENCES "Intakes"("Id") ON DELETE RESTRICT,
    "InstructorId" INT REFERENCES "Instructors"("Id") ON DELETE SET NULL,
    "RoomId" INT REFERENCES "Rooms"("Id") ON DELETE SET NULL,
    "MaxCapacity" INT NOT NULL DEFAULT 30,
    "Status" VARCHAR(30) NOT NULL DEFAULT 'Active',
    "CreatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 11. CLASS SCHEDULES (Timetable records)
CREATE TABLE IF NOT EXISTS "ClassSchedules" (
    "Id" SERIAL PRIMARY KEY,
    "ClassSectionId" INT NOT NULL REFERENCES "ClassSections"("Id") ON DELETE CASCADE,
    "DayOfWeek" VARCHAR(20) NOT NULL,
    "TimeSlotId" INT NOT NULL REFERENCES "TimeSlots"("Id") ON DELETE RESTRICT,
    "RoomId" INT REFERENCES "Rooms"("Id") ON DELETE SET NULL,
    "InstructorId" INT REFERENCES "Instructors"("Id") ON DELETE SET NULL
);

-- 12. STUDENTS (Permanent Person Record)
CREATE TABLE IF NOT EXISTS "Students" (
    "Id" SERIAL PRIMARY KEY,
    "StudentId" VARCHAR(30) NOT NULL UNIQUE,
    "FullName" VARCHAR(120) NOT NULL,
    "Gender" VARCHAR(10) DEFAULT 'Male',
    "Phone" VARCHAR(30) DEFAULT '',
    "City" VARCHAR(100) DEFAULT 'Hargeisa',
    "RegistrationDate" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "PhotoUrl" VARCHAR(500) DEFAULT '',
    "Status" VARCHAR(30) NOT NULL DEFAULT 'Active',
    "CreatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 13. ENROLLMENTS
CREATE TABLE IF NOT EXISTS "Enrollments" (
    "Id" SERIAL PRIMARY KEY,
    "StudentId" INT NOT NULL REFERENCES "Students"("Id") ON DELETE RESTRICT,
    "CourseId" INT NOT NULL REFERENCES "Courses"("Id") ON DELETE RESTRICT,
    "IntakeId" INT NOT NULL REFERENCES "Intakes"("Id") ON DELETE RESTRICT,
    "PrimarySectionId" INT REFERENCES "ClassSections"("Id") ON DELETE SET NULL,
    "ScheduleType" VARCHAR(30) NOT NULL DEFAULT 'Normal',
    "StartDate" TIMESTAMPTZ NOT NULL,
    "ExpectedEndDate" TIMESTAMPTZ NOT NULL,
    "TuitionFee" NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    "Discount" NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    "CertificateFee" NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    "TotalExpectedAmount" NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    "Status" VARCHAR(30) NOT NULL DEFAULT 'Active',
    "CreatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 14. ENROLLMENT SECTIONS
CREATE TABLE IF NOT EXISTS "EnrollmentSections" (
    "Id" SERIAL PRIMARY KEY,
    "EnrollmentId" INT NOT NULL REFERENCES "Enrollments"("Id") ON DELETE CASCADE,
    "ClassSectionId" INT NOT NULL REFERENCES "ClassSections"("Id") ON DELETE RESTRICT,
    "EnrolledAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 15. PAYMENTS (Immutable Financial Ledger)
CREATE TABLE IF NOT EXISTS "Payments" (
    "Id" SERIAL PRIMARY KEY,
    "ReceiptNumber" VARCHAR(40) NOT NULL UNIQUE,
    "StudentId" INT NOT NULL REFERENCES "Students"("Id") ON DELETE RESTRICT,
    "EnrollmentId" INT NOT NULL REFERENCES "Enrollments"("Id") ON DELETE RESTRICT,
    "Amount" NUMERIC(10,2) NOT NULL,
    "PaymentDate" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "PaymentMethod" VARCHAR(50) NOT NULL DEFAULT 'Cash',
    "RecordedBy" VARCHAR(100) NOT NULL DEFAULT 'Admin',
    "CreatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 16. EXAMS
CREATE TABLE IF NOT EXISTS "Exams" (
    "Id" SERIAL PRIMARY KEY,
    "Title" VARCHAR(120) NOT NULL,
    "CourseId" INT NOT NULL REFERENCES "Courses"("Id") ON DELETE RESTRICT,
    "ModuleId" INT REFERENCES "CurriculumModules"("Id") ON DELETE SET NULL,
    "IntakeId" INT NOT NULL REFERENCES "Intakes"("Id") ON DELETE RESTRICT,
    "ExamDate" TIMESTAMPTZ NOT NULL,
    "MaxMarks" NUMERIC(6,2) NOT NULL DEFAULT 100.00,
    "PassMarks" NUMERIC(6,2) NOT NULL DEFAULT 50.00,
    "Remarks" TEXT DEFAULT '',
    "CreatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 17. EXAM RESULTS
CREATE TABLE IF NOT EXISTS "ExamResults" (
    "Id" SERIAL PRIMARY KEY,
    "ExamId" INT NOT NULL REFERENCES "Exams"("Id") ON DELETE CASCADE,
    "StudentId" INT NOT NULL REFERENCES "Students"("Id") ON DELETE RESTRICT,
    "EnrollmentId" INT NOT NULL REFERENCES "Enrollments"("Id") ON DELETE RESTRICT,
    "MarksObtained" NUMERIC(6,2) NOT NULL,
    "MaxMarks" NUMERIC(6,2) NOT NULL DEFAULT 100.00,
    "Percentage" NUMERIC(5,2) NOT NULL,
    "Grade" VARCHAR(10) NOT NULL DEFAULT 'F',
    "IsPass" BOOLEAN NOT NULL DEFAULT FALSE,
    "Remarks" TEXT DEFAULT '',
    "GradedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 18. GRADE SCALES
CREATE TABLE IF NOT EXISTS "GradeScales" (
    "Id" SERIAL PRIMARY KEY,
    "Grade" VARCHAR(10) NOT NULL UNIQUE,
    "MinPercentage" NUMERIC(5,2) NOT NULL,
    "MaxPercentage" NUMERIC(5,2) NOT NULL,
    "GradePoint" NUMERIC(4,2) NOT NULL,
    "Description" VARCHAR(100) DEFAULT ''
);

-- 19. CERTIFICATES
CREATE TABLE IF NOT EXISTS "Certificates" (
    "Id" SERIAL PRIMARY KEY,
    "CertificateNumber" VARCHAR(50) NOT NULL UNIQUE,
    "StudentId" INT NOT NULL REFERENCES "Students"("Id") ON DELETE RESTRICT,
    "EnrollmentId" INT NOT NULL REFERENCES "Enrollments"("Id") ON DELETE RESTRICT,
    "CourseId" INT NOT NULL REFERENCES "Courses"("Id") ON DELETE RESTRICT,
    "IntakeId" INT NOT NULL REFERENCES "Intakes"("Id") ON DELETE RESTRICT,
    "IssueDate" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "Classification" VARCHAR(80) NOT NULL DEFAULT 'Pass',
    "CertificateFeePaid" BOOLEAN NOT NULL DEFAULT TRUE,
    "CreatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- INDEXES FOR HIGH-PERFORMANCE SEARCH & CONFLICT CHECKS
CREATE INDEX IF NOT EXISTS "IX_Students_Search" ON "Students"("StudentId", "FullName", "Phone");
CREATE INDEX IF NOT EXISTS "IX_ClassSchedules_Conflict" ON "ClassSchedules"("DayOfWeek", "TimeSlotId", "RoomId", "InstructorId");
-- Pagination/search indexes for the Students and Payments lists
-- (names match DbInitializer.EnsureSchemaUpgrades / TanaadDbContext).
CREATE INDEX IF NOT EXISTS "IX_Students_BranchId_Status" ON "Students"("BranchId", "Status");
CREATE INDEX IF NOT EXISTS "IX_Students_RegistrationDate_Id" ON "Students"("RegistrationDate", "Id");
CREATE INDEX IF NOT EXISTS "IX_Students_Phone" ON "Students"("Phone");
CREATE INDEX IF NOT EXISTS "IX_Enrollments_StudentId_Status" ON "Enrollments"("StudentId", "Status");
CREATE INDEX IF NOT EXISTS "IX_Enrollments_CourseId" ON "Enrollments"("CourseId");
CREATE INDEX IF NOT EXISTS "IX_Enrollments_IntakeId" ON "Enrollments"("IntakeId");
CREATE INDEX IF NOT EXISTS "IX_Payments_StudentId_PaymentDate" ON "Payments"("StudentId", "PaymentDate");
CREATE INDEX IF NOT EXISTS "IX_Payments_EnrollmentId_PaymentDate" ON "Payments"("EnrollmentId", "PaymentDate");
CREATE INDEX IF NOT EXISTS "IX_Payments_BranchId_IsVoided_PaymentDate" ON "Payments"("BranchId", "IsVoided", "PaymentDate");
CREATE INDEX IF NOT EXISTS "IX_Payments_PaymentDate_Id" ON "Payments"("PaymentDate", "Id");
CREATE INDEX IF NOT EXISTS "IX_Payments_FeeMonth" ON "Payments"("FeeMonth");
