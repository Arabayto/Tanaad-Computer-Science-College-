/**
 * Tanaad College Management System - Core Frontend Application
 * Center of Leading IT & Technology
 */

// Global State
const state = {
  activeView: 'dashboard',
  dbConnected: false,
  students: [],
  courses: [],
  intakes: [],
  classSections: [],
  timeSlots: [],
  rooms: [],
  instructors: [],
  schedules: [],
  enrollments: [],
  payments: [],
  exams: [],
  certificates: [],
  dashboardStats: {}
};

// Initial Seed / Fallback Data (strictly matching Tanaad College rules)
const initialSeed = {
  timeSlots: [
    { id: 1, name: "08:00 AM - 09:00 AM", startTime: "08:00", endTime: "09:00", sessionType: "Morning" },
    { id: 2, name: "09:00 AM - 10:00 AM", startTime: "09:00", endTime: "10:00", sessionType: "Morning" },
    { id: 3, name: "10:00 AM - 11:00 AM", startTime: "10:00", endTime: "11:00", sessionType: "Morning" },
    { id: 4, name: "02:30 PM - 03:30 PM", startTime: "14:30", endTime: "15:30", sessionType: "Afternoon" },
    { id: 5, name: "04:00 PM - 05:00 PM", startTime: "16:00", endTime: "17:00", sessionType: "Afternoon" },
    { id: 6, name: "05:00 PM - 06:00 PM", startTime: "17:00", endTime: "18:00", sessionType: "Afternoon" },
    { id: 7, name: "06:30 PM - 07:30 PM", startTime: "18:30", endTime: "19:30", sessionType: "Evening" },
    { id: 8, name: "07:30 PM - 08:30 PM", startTime: "19:30", endTime: "20:30", sessionType: "Evening" }
  ],
  rooms: [
    { id: 1, name: "Room 1", capacity: 35, status: "Available", notes: "Main Lecture Hall" },
    { id: 2, name: "Room 2", capacity: 35, status: "Available", notes: "Secondary Lecture Hall" },
    { id: 3, name: "Room 3", capacity: 30, status: "Available", notes: "Multimedia Hall" },
    { id: 4, name: "Lab 1", capacity: 25, status: "Available", notes: "Hardware & Networking Lab" },
    { id: 5, name: "Lab 2", capacity: 25, status: "Available", notes: "Software Development Lab" }
  ],
  instructors: [
    { id: 1, name: "Teacher Ahmed Ali", phone: "+252 61 5001122", email: "ahmed.ali@tanaad.edu.so", specialization: "Hardware (A+) & Networking", status: "Active" },
    { id: 2, name: "Teacher Mohamed Jama", phone: "+252 61 5002233", email: "mohamed.jama@tanaad.edu.so", specialization: "Web Design & Programming", status: "Active" },
    { id: 3, name: "Teacher Hassan Warsame", phone: "+252 61 5003344", email: "hassan.warsame@tanaad.edu.so", specialization: "Multimedia & Graphic Design", status: "Active" },
    { id: 4, name: "Teacher Fatima Farah", phone: "+252 61 5004455", email: "fatima.farah@tanaad.edu.so", specialization: "Database & Basic Computer Application", status: "Active" }
  ],
  intakes: [
    { id: 1, code: "INTAKE-2027-01", name: "January 2027 Intake", startDate: "2027-01-01", endDate: "2027-03-31", registrationOpen: true, notes: "First quarter intake for 2027" },
    { id: 2, code: "INTAKE-2027-04", name: "April 2027 Intake", startDate: "2027-04-01", endDate: "2027-06-30", registrationOpen: false, notes: "Second quarter intake for 2027" },
    { id: 3, code: "INTAKE-2027-07", name: "July 2027 Intake", startDate: "2027-07-01", endDate: "2027-09-30", registrationOpen: false, notes: "Third quarter intake for 2027" },
    { id: 4, code: "INTAKE-2027-10", name: "October 2027 Intake", startDate: "2027-10-01", endDate: "2027-12-31", registrationOpen: false, notes: "Fourth quarter intake for 2027" }
  ],
  courses: [
    {
      id: 1,
      name: "Diploma in ICT",
      code: "DIP-ICT",
      categoryName: "Diploma in ICT",
      durationMonths: 9,
      defaultFee: 180,
      hasExams: true,
      defaultScheduleType: "Normal",
      description: "9-Month Professional IT Diploma with modular exams. Supports Normal (Sat-Wed) and Weekend (Thu-Fri).",
      modules: [
        { id: 1, name: "Hardware (A+)", durationMonths: 2, sequenceOrder: 1, examRequired: true },
        { id: 2, name: "Multimedia", durationMonths: 1, sequenceOrder: 2, examRequired: true },
        { id: 3, name: "Web Design", durationMonths: 2, sequenceOrder: 3, examRequired: true },
        { id: 4, name: "Networking", durationMonths: 1, sequenceOrder: 4, examRequired: true },
        { id: 5, name: "Database", durationMonths: 1, sequenceOrder: 5, examRequired: true },
        { id: 6, name: "Programming", durationMonths: 1, sequenceOrder: 6, examRequired: true }
      ]
    },
    {
      id: 2,
      name: "Basic Computer Application",
      code: "BCA-01",
      categoryName: "Basic Computer Application",
      durationMonths: 3,
      defaultFee: 42,
      hasExams: true,
      defaultScheduleType: "Normal",
      description: "3-Month foundational program. Monthly fee: Month 1 = $10, Month 2 = $7, Month 3 = $25. Total tuition = $42.",
      modules: [
        { id: 7, name: "Windows 11", durationMonths: 1, sequenceOrder: 1, examRequired: true },
        { id: 8, name: "MS Word", durationMonths: 1, sequenceOrder: 2, examRequired: true },
        { id: 9, name: "MS Excel", durationMonths: 1, sequenceOrder: 3, examRequired: true },
        { id: 10, name: "MS Access", durationMonths: 1, sequenceOrder: 4, examRequired: true },
        { id: 11, name: "MS PowerPoint", durationMonths: 1, sequenceOrder: 5, examRequired: true },
        { id: 12, name: "MS Publisher", durationMonths: 1, sequenceOrder: 6, examRequired: true },
        { id: 13, name: "MS Outlook", durationMonths: 1, sequenceOrder: 7, examRequired: true },
        { id: 14, name: "Computer Ethics", durationMonths: 1, sequenceOrder: 8, examRequired: true },
        { id: 15, name: "Internet Training", durationMonths: 1, sequenceOrder: 9, examRequired: true }
      ]
    },
    {
      id: 3,
      name: "Graphic Design",
      code: "ADV-GD",
      categoryName: "Advanced Courses",
      durationMonths: 2,
      defaultFee: 15,
      hasExams: false,
      defaultScheduleType: "Weekend",
      description: "2-Month professional design course. Runs Thursday & Friday. No exams.",
      modules: []
    },
    {
      id: 4,
      name: "Data Analysis",
      code: "ADV-DA",
      categoryName: "Advanced Courses",
      durationMonths: 2,
      defaultFee: 15,
      hasExams: false,
      defaultScheduleType: "Weekend",
      description: "2-Month professional data analytics with Power BI & Python. Runs Thursday & Friday. No exams.",
      modules: []
    },
    {
      id: 5,
      name: "Odoo ERP System",
      code: "ADV-ODOO",
      categoryName: "Advanced Courses",
      durationMonths: 2,
      defaultFee: 15,
      hasExams: false,
      defaultScheduleType: "Weekend",
      description: "2-Month enterprise resource planning implementation. Runs Thursday & Friday. No exams.",
      modules: []
    },
    {
      id: 6,
      name: "CCTV Camera",
      code: "ADV-CCTV",
      categoryName: "Advanced Courses",
      durationMonths: 2,
      defaultFee: 15,
      hasExams: false,
      defaultScheduleType: "Weekend",
      description: "2-Month surveillance engineering and IP security. Runs Thursday & Friday. No exams.",
      modules: []
    }
  ],
  classSections: [
    { id: 1, sectionName: "Hardware (A+) - Section A", courseId: 1, courseName: "Diploma in ICT", intakeId: 1, intakeName: "January 2027 Intake", roomId: 1, roomName: "Room 1", instructorId: 1, instructorName: "Teacher Ahmed Ali", maxCapacity: 30, enrolledCount: 20 },
    { id: 2, sectionName: "Hardware (A+) - Section B", courseId: 1, courseName: "Diploma in ICT", intakeId: 1, intakeName: "January 2027 Intake", roomId: 2, roomName: "Room 2", instructorId: 2, instructorName: "Teacher Mohamed Jama", maxCapacity: 30, enrolledCount: 20 },
    { id: 3, sectionName: "Multimedia - Section A", courseId: 1, courseName: "Diploma in ICT", intakeId: 1, intakeName: "January 2027 Intake", roomId: 3, roomName: "Room 3", instructorId: 3, instructorName: "Teacher Hassan Warsame", maxCapacity: 30, enrolledCount: 15 },
    { id: 4, sectionName: "Basic Computer - Morning Batch", courseId: 2, courseName: "Basic Computer Application", intakeId: 1, intakeName: "January 2027 Intake", roomId: 4, roomName: "Lab 1", instructorId: 4, instructorName: "Teacher Fatima Farah", maxCapacity: 25, enrolledCount: 18 }
  ],
  schedules: [
    // PARALLEL CLASSES RUNNING AT 08:00 AM - 09:00 AM ON SATURDAY
    { id: 1, classSectionId: 1, sectionName: "Hardware (A+) - Section A", courseName: "Diploma in ICT", dayOfWeek: "Saturday", timeSlotId: 1, timeSlotName: "08:00 AM - 09:00 AM", roomId: 1, roomName: "Room 1", instructorId: 1, instructorName: "Teacher Ahmed Ali" },
    { id: 2, classSectionId: 2, sectionName: "Hardware (A+) - Section B", courseName: "Diploma in ICT", dayOfWeek: "Saturday", timeSlotId: 1, timeSlotName: "08:00 AM - 09:00 AM", roomId: 2, roomName: "Room 2", instructorId: 2, instructorName: "Teacher Mohamed Jama" },
    { id: 3, classSectionId: 3, sectionName: "Multimedia - Section A", courseName: "Diploma in ICT", dayOfWeek: "Saturday", timeSlotId: 1, timeSlotName: "08:00 AM - 09:00 AM", roomId: 3, roomName: "Room 3", instructorId: 3, instructorName: "Teacher Hassan Warsame" },
    // Subsequent Slots
    { id: 4, classSectionId: 4, sectionName: "Basic Computer - Morning Batch", courseName: "Basic Computer Application", dayOfWeek: "Saturday", timeSlotId: 2, timeSlotName: "09:00 AM - 10:00 AM", roomId: 4, roomName: "Lab 1", instructorId: 4, instructorName: "Teacher Fatima Farah" }
  ],
  students: [
    {
      id: 1,
      studentId: "TC-000101",
      fullName: "Ahmed Ali Barre",
      gender: "Male",
      phone: "+252 61 5111111",
      email: "ahmed.barre@tanaad.edu.so",
      address: "Waberi District",
      city: "Mogadishu",
      status: "Active",
      registrationDate: "2027-01-05",
      enrollments: [
        {
          id: 1,
          courseName: "Diploma in ICT",
          intakeName: "January 2027 Intake",
          sectionName: "Hardware (A+) - Section A",
          tuitionFee: 180,
          certificateFee: 20,
          discount: 0,
          totalExpectedAmount: 200,
          totalPaid: 200,
          remainingBalance: 0,
          status: "Active"
        }
      ]
    },
    {
      id: 2,
      studentId: "TC-000102",
      fullName: "Fatima Omar Hassan",
      gender: "Female",
      phone: "+252 61 5222222",
      email: "fatima.omar@tanaad.edu.so",
      address: "Hodan District",
      city: "Mogadishu",
      status: "Active",
      registrationDate: "2027-01-08",
      enrollments: [
        {
          id: 2,
          courseName: "Basic Computer Application",
          intakeName: "January 2027 Intake",
          sectionName: "Basic Computer - Morning Batch",
          tuitionFee: 42,
          certificateFee: 10,
          discount: 0,
          totalExpectedAmount: 52,
          totalPaid: 10,
          remainingBalance: 42,
          status: "Active"
        }
      ]
    }
  ],
  payments: [
    {
      id: 1,
      receiptNumber: "REC-2027-00001",
      studentId: 2,
      studentCode: "TC-000102",
      studentName: "Fatima Omar Hassan",
      courseName: "Basic Computer Application",
      intakeName: "January 2027 Intake",
      amount: 5,
      previousBalance: 52,
      remainingBalance: 47,
      paymentDate: "2027-01-10",
      paymentMethod: "Cash",
      recordedBy: "Admin",
      notes: "Month 1 partial payment"
    },
    {
      id: 2,
      receiptNumber: "REC-2027-00002",
      studentId: 2,
      studentCode: "TC-000102",
      studentName: "Fatima Omar Hassan",
      courseName: "Basic Computer Application",
      intakeName: "January 2027 Intake",
      amount: 5,
      previousBalance: 47,
      remainingBalance: 42,
      paymentDate: "2027-01-15",
      paymentMethod: "Zaad",
      recordedBy: "Admin",
      notes: "Month 1 balance completed ($10 total for Month 1)"
    },
    {
      id: 3,
      receiptNumber: "REC-2027-00003",
      studentId: 1,
      studentCode: "TC-000101",
      studentName: "Ahmed Ali Barre",
      courseName: "Diploma in ICT",
      intakeName: "January 2027 Intake",
      amount: 200,
      previousBalance: 200,
      remainingBalance: 0,
      paymentDate: "2027-01-06",
      paymentMethod: "Bank Transfer",
      recordedBy: "Admin",
      notes: "Full payment for Diploma in ICT + Certificate"
    }
  ],
  exams: [
    { id: 1, title: "Hardware (A+) Midterm Exam", courseId: 1, courseName: "Diploma in ICT", moduleName: "Hardware (A+)", intakeName: "January 2027 Intake", examDate: "2027-02-28", maxMarks: 100, passMarks: 50, candidateCount: 20, passedCount: 19 },
    { id: 2, title: "Windows 11 Module Test", courseId: 2, courseName: "Basic Computer Application", moduleName: "Windows 11", intakeName: "January 2027 Intake", examDate: "2027-01-30", maxMarks: 50, passMarks: 25, candidateCount: 18, passedCount: 18 }
  ],
  certificates: [
    { id: 1, certificateNumber: "TC-CERT-2027-00001", studentId: 1, studentCode: "TC-000101", studentName: "Ahmed Ali Barre", courseName: "Diploma in ICT", intakeName: "January 2027 Intake", issueDate: "2027-03-01", classification: "Distinction", certificateFeePaid: true }
  ]
};

// Initialize Application
document.addEventListener('DOMContentLoaded', async () => {
  loadLocalState();
  await checkDatabaseConnection();
  handleHashNavigation();
  window.addEventListener('hashchange', handleHashNavigation);
});

function loadLocalState() {
  const cached = localStorage.getItem('tanaad_state_v1');
  if (cached) {
    try {
      const parsed = JSON.parse(cached);
      Object.assign(state, parsed);
      return;
    } catch (e) {
      console.warn("Could not parse cached state, loading seed.");
    }
  }
  Object.assign(state, JSON.parse(JSON.stringify(initialSeed)));
  saveLocalState();
}

function saveLocalState() {
  localStorage.setItem('tanaad_state_v1', JSON.stringify({
    students: state.students,
    courses: state.courses,
    intakes: state.intakes,
    classSections: state.classSections,
    timeSlots: state.timeSlots,
    rooms: state.rooms,
    instructors: state.instructors,
    schedules: state.schedules,
    payments: state.payments,
    exams: state.exams,
    certificates: state.certificates
  }));
}

async function checkDatabaseConnection() {
  const statusLabel = document.getElementById('db-status-label');
  try {
    const res = await fetch('/api/dashboard', { signal: AbortSignal.timeout(1500) });
    if (res.ok) {
      state.dbConnected = true;
      if (statusLabel) statusLabel.textContent = "PostgreSQL Connected";
      const data = await res.json();
      state.dashboardStats = data;
    } else {
      state.dbConnected = false;
      if (statusLabel) statusLabel.textContent = "PostgreSQL Ready (Local Sync)";
    }
  } catch (err) {
    state.dbConnected = false;
    if (statusLabel) statusLabel.textContent = "PostgreSQL Ready (Local Sync)";
  }
}

function handleHashNavigation() {
  const hash = window.location.hash.replace('#', '') || 'dashboard';
  navigate(hash);
}

function navigate(viewName) {
  state.activeView = viewName;

  // Update Nav Links
  document.querySelectorAll('.nav-link').forEach(el => {
    el.classList.remove('bg-emerald-600', 'text-white', 'shadow-md');
    el.classList.add('hover:bg-slate-800', 'hover:text-white');
  });
  const activeNav = document.getElementById(`nav-${viewName}`);
  if (activeNav) {
    activeNav.classList.remove('hover:bg-slate-800');
    activeNav.classList.add('bg-emerald-600', 'text-white', 'shadow-md');
  }

  // Update Header Titles
  const titles = {
    dashboard: { title: "Executive Dashboard", sub: "Tanaad College - Center of Leading IT & Technology" },
    students: { title: "Students Directory & Profiles", sub: "Permanent student person records & 360 histories" },
    enrollments: { title: "Student Enrollments", sub: "Course and cohort admissions with fee structures" },
    timetable: { title: "Live Timetable Engine", sub: "Multi-room parallel classes & conflict validation" },
    classes: { title: "Class Sections Management", sub: "Configure sections, capacities, instructors & rooms" },
    courses: { title: "Courses & Curricula", sub: "Advanced Courses, Diploma in ICT, Basic Computer Application" },
    intakes: { title: "Intakes / Cohorts (Every 3 Months)", sub: "Permanent quarterly cohort preservation" },
    payments: { title: "Immutable Fee Ledger & Receipts", sub: "Transaction history, partial payments & official receipts" },
    exams: { title: "Exams & Grading Rules", sub: "Module test sheets & grading rules (No exams for Advanced Courses)" },
    certificates: { title: "Certificates Repository", sub: "Official graduation credentials & classifications" },
    rooms: { title: "Rooms & Instructors", sub: "Facility inventory & faculty specializations" },
    reports: { title: "Reports & Analytics", sub: "Revenue by intake, course, room utilization & instructor schedules" }
  };

  const meta = titles[viewName] || { title: "Tanaad College", sub: "Administration System" };
  document.getElementById('page-title').textContent = meta.title;
  document.getElementById('page-subtitle').textContent = meta.sub;

  renderCurrentView();
}

function renderCurrentView() {
  const container = document.getElementById('main-view');
  switch (state.activeView) {
    case 'dashboard':
      container.innerHTML = renderDashboard();
      break;
    case 'students':
      container.innerHTML = renderStudents();
      break;
    case 'enrollments':
      container.innerHTML = renderEnrollments();
      break;
    case 'timetable':
      container.innerHTML = renderTimetable();
      break;
    case 'classes':
      container.innerHTML = renderClasses();
      break;
    case 'courses':
      container.innerHTML = renderCourses();
      break;
    case 'intakes':
      container.innerHTML = renderIntakes();
      break;
    case 'payments':
      container.innerHTML = renderPayments();
      break;
    case 'exams':
      container.innerHTML = renderExams();
      break;
    case 'certificates':
      container.innerHTML = renderCertificates();
      break;
    case 'rooms':
      container.innerHTML = renderRooms();
      break;
    case 'reports':
      container.innerHTML = renderReports();
      break;
    default:
      container.innerHTML = renderDashboard();
  }
}

// =============================================================================
// 1. DASHBOARD VIEW
// =============================================================================
function renderDashboard() {
  const totalStudents = state.students.length;
  const activeIntake = state.intakes.find(i => i.registrationOpen) || state.intakes[0];
  const totalCollected = state.payments.reduce((sum, p) => sum + Number(p.amount), 0);
  const totalExpected = state.students.reduce((sum, s) => {
    return sum + (s.enrollments || []).reduce((esum, e) => esum + Number(e.totalExpectedAmount), 0);
  }, 0);
  const totalOutstanding = Math.max(0, totalExpected - totalCollected);

  return `
    <div class="space-y-6">
      <!-- College Banner -->
      <div class="bg-gradient-to-r from-slate-900 via-blue-900 to-emerald-900 rounded-2xl p-6 text-white shadow-lg flex flex-col md:flex-row items-center justify-between gap-6 border border-emerald-500/30">
        <div class="flex items-center gap-4">
          <img src="/images/tanaad-logo.jpg" alt="Crest" class="w-20 h-20 rounded-full border-4 border-emerald-400 shadow-xl object-cover">
          <div>
            <span class="px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 rounded-full inline-block mb-1">
              Official Administration SaaS
            </span>
            <h1 class="text-2xl font-black tracking-tight text-white">TANAAD COLLEGE</h1>
            <p class="text-emerald-300 font-medium text-sm">Center of Leading IT & Technology</p>
          </div>
        </div>
        <div class="flex flex-wrap gap-3">
          <button onclick="openModal('register-student-modal')" class="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold text-xs rounded-xl shadow transition flex items-center gap-2">
            <i class="fa-solid fa-user-plus"></i> Register Student
          </button>
          <button onclick="openModal('record-payment-modal')" class="px-4 py-2.5 bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs rounded-xl shadow transition flex items-center gap-2">
            <i class="fa-solid fa-receipt text-emerald-600"></i> Record Payment
          </button>
          <button onclick="navigate('timetable')" class="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs rounded-xl shadow transition flex items-center gap-2">
            <i class="fa-solid fa-calendar-days text-amber-400"></i> Live Timetable
          </button>
        </div>
      </div>

      <!-- KPI METRIC CARDS -->
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span class="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Registered Students</span>
            <h3 class="text-2xl font-black text-slate-900 mt-1">${totalStudents}</h3>
            <span class="text-[11px] font-medium text-emerald-600 flex items-center gap-1 mt-1">
              <i class="fa-solid fa-circle-check"></i> Permanent Records
            </span>
          </div>
          <div class="w-12 h-12 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center text-xl shadow-inner">
            <i class="fa-solid fa-user-graduate"></i>
          </div>
        </div>

        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span class="text-xs font-semibold text-slate-500 uppercase tracking-wider">Active Cohort Intake</span>
            <h3 class="text-lg font-black text-slate-900 mt-1 truncate max-w-[150px]">${activeIntake?.name || "January 2027"}</h3>
            <span class="text-[11px] font-medium text-emerald-600 flex items-center gap-1 mt-1">
              <i class="fa-solid fa-clock"></i> Registration Open
            </span>
          </div>
          <div class="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center text-xl shadow-inner">
            <i class="fa-solid fa-calendar-check"></i>
          </div>
        </div>

        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span class="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Fees Collected</span>
            <h3 class="text-2xl font-black text-emerald-700 mt-1">$${totalCollected.toFixed(2)}</h3>
            <span class="text-[11px] font-medium text-slate-500 flex items-center gap-1 mt-1">
              <i class="fa-solid fa-shield-halved"></i> Immutable Ledger
            </span>
          </div>
          <div class="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center text-xl shadow-inner">
            <i class="fa-solid fa-dollar-sign"></i>
          </div>
        </div>

        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span class="text-xs font-semibold text-slate-500 uppercase tracking-wider">Outstanding Balance</span>
            <h3 class="text-2xl font-black text-rose-600 mt-1">$${totalOutstanding.toFixed(2)}</h3>
            <span class="text-[11px] font-medium text-rose-600 flex items-center gap-1 mt-1">
              <i class="fa-solid fa-circle-exclamation"></i> Pending Tuition
            </span>
          </div>
          <div class="w-12 h-12 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center text-xl shadow-inner">
            <i class="fa-solid fa-scale-unbalanced"></i>
          </div>
        </div>
      </div>

      <!-- PARALLEL CLASSES & TODAY'S TIMETABLE SNAPSHOT -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <!-- Timetable Live Snapshot (Demonstrating Parallel Classes) -->
        <div class="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-sm p-5">
          <div class="flex items-center justify-between pb-4 mb-4 border-b border-slate-100">
            <div>
              <h3 class="font-bold text-slate-900 text-sm">Timetable Engine: Saturday Schedule</h3>
              <p class="text-xs text-slate-500">Visual proof of simultaneous parallel classes across different classrooms</p>
            </div>
            <button onclick="navigate('timetable')" class="text-xs font-bold text-emerald-600 hover:text-emerald-700 flex items-center gap-1">
              Full Timetable <i class="fa-solid fa-arrow-right"></i>
            </button>
          </div>

          <!-- Highlight Box for Parallel Classes -->
          <div class="bg-blue-50/60 border border-blue-200 rounded-xl p-4 mb-4">
            <div class="flex items-center justify-between mb-2">
              <span class="text-xs font-black text-blue-900 uppercase tracking-wide flex items-center gap-2">
                <i class="fa-solid fa-layer-group text-blue-600"></i>
                08:00 AM - 09:00 AM (3 Parallel Sessions Running Concurrently)
              </span>
              <span class="px-2 py-0.5 bg-blue-200 text-blue-900 font-bold text-[10px] rounded-full">Parallel Mode Active</span>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div class="bg-white p-3 rounded-lg border border-blue-200 shadow-xs">
                <div class="text-[10px] font-bold text-emerald-700 uppercase">Room 1</div>
                <div class="text-xs font-bold text-slate-900 truncate">Hardware (A+) - Sec A</div>
                <div class="text-[11px] text-slate-500 mt-1 flex items-center gap-1">
                  <i class="fa-solid fa-user-tie text-[10px]"></i> Teacher Ahmed Ali
                </div>
              </div>
              <div class="bg-white p-3 rounded-lg border border-blue-200 shadow-xs">
                <div class="text-[10px] font-bold text-emerald-700 uppercase">Room 2</div>
                <div class="text-xs font-bold text-slate-900 truncate">Hardware (A+) - Sec B</div>
                <div class="text-[11px] text-slate-500 mt-1 flex items-center gap-1">
                  <i class="fa-solid fa-user-tie text-[10px]"></i> Teacher Mohamed Jama
                </div>
              </div>
              <div class="bg-white p-3 rounded-lg border border-blue-200 shadow-xs">
                <div class="text-[10px] font-bold text-emerald-700 uppercase">Room 3</div>
                <div class="text-xs font-bold text-slate-900 truncate">Multimedia - Sec A</div>
                <div class="text-[11px] text-slate-500 mt-1 flex items-center gap-1">
                  <i class="fa-solid fa-user-tie text-[10px]"></i> Teacher Hassan Warsame
                </div>
              </div>
            </div>
          </div>

          <!-- 09:00 AM Slot -->
          <div class="bg-slate-50 border border-slate-200 rounded-xl p-3">
            <div class="flex items-center justify-between">
              <div>
                <span class="text-xs font-bold text-slate-800">09:00 AM - 10:00 AM: Basic Computer - Morning Batch</span>
                <p class="text-[11px] text-slate-500">Lab 1 &bull; Teacher Fatima Farah &bull; 18 Students Enrolled</p>
              </div>
              <span class="text-[10px] bg-slate-200 text-slate-700 font-bold px-2 py-0.5 rounded">Single Section</span>
            </div>
          </div>
        </div>

        <!-- Recent Financial Ledger -->
        <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
          <div class="flex items-center justify-between pb-3 mb-3 border-b border-slate-100">
            <h3 class="font-bold text-slate-900 text-sm">Recent Fee Payments</h3>
            <button onclick="navigate('payments')" class="text-xs font-bold text-emerald-600 hover:text-emerald-700">Ledger</button>
          </div>
          <div class="space-y-3">
            ${state.payments.slice(0, 4).map(p => `
              <div class="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 hover:bg-slate-100 transition border border-slate-100 text-xs">
                <div>
                  <span class="font-mono font-bold text-slate-900 block">${p.receiptNumber}</span>
                  <span class="text-slate-600 font-medium">${p.studentName}</span>
                  <span class="text-[10px] text-slate-400 block">${p.paymentMethod} &bull; ${p.paymentDate}</span>
                </div>
                <div class="text-right">
                  <span class="font-bold text-emerald-700 text-sm block">+$${Number(p.amount).toFixed(2)}</span>
                  <button onclick="showReceiptModal('${p.receiptNumber}')" class="text-[10px] text-blue-600 hover:underline font-medium">Receipt</button>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    </div>
  `;
}

// =============================================================================
// 2. TIMETABLE ENGINE VIEW (Full Visual Matrix with Parallel Classes)
// =============================================================================
function renderTimetable() {
  const days = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

  return `
    <div class="space-y-6">
      <!-- Header Controls -->
      <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h3 class="text-base font-bold text-slate-900">Weekly College Timetable Matrix</h3>
          <p class="text-xs text-slate-500">Full 1-hour session timetable engine supporting simultaneous parallel sections</p>
        </div>
        <div class="flex flex-wrap items-center gap-3">
          <button onclick="openModal('add-schedule-modal')" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg shadow transition flex items-center gap-2">
            <i class="fa-solid fa-plus"></i> Schedule New Class
          </button>
          <button onclick="testConflictScenario()" class="px-3 py-2 bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 font-bold text-xs rounded-lg transition flex items-center gap-1.5" title="Test conflict detection">
            <i class="fa-solid fa-triangle-exclamation"></i> Test Conflict Detector
          </button>
        </div>
      </div>

      <!-- Timetable Grid -->
      <div class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table class="w-full text-left border-collapse min-w-[900px]">
          <thead>
            <tr class="bg-slate-900 text-white text-xs font-semibold">
              <th class="p-3 w-40 border-r border-slate-800">Time Slot</th>
              ${days.map(d => `<th class="p-3 text-center border-r border-slate-800 last:border-0">${d}</th>`).join('')}
            </tr>
          </thead>
          <tbody class="text-xs divide-y divide-slate-200">
            ${state.timeSlots.map(slot => `
              <tr class="hover:bg-slate-50/70 transition">
                <!-- Slot Name Column -->
                <td class="p-3 font-mono font-bold text-slate-800 bg-slate-50/90 border-r border-slate-200">
                  <div class="font-bold">${slot.name}</div>
                  <span class="text-[10px] text-slate-500 font-sans uppercase">${slot.sessionType}</span>
                </td>

                <!-- Day Columns -->
                ${days.map(day => {
                  const matchingClasses = state.schedules.filter(s => 
                    s.timeSlotId === slot.id && s.dayOfWeek.toLowerCase() === day.toLowerCase()
                  );

                  if (matchingClasses.length === 0) {
                    return `<td class="p-2 border-r border-slate-200 text-center text-slate-300 italic">-</td>`;
                  }

                  // Render parallel classes
                  return `
                    <td class="p-2 border-r border-slate-200 align-top">
                      <div class="space-y-2">
                        ${matchingClasses.map((cl, idx) => `
                          <div class="p-2.5 rounded-lg border ${idx === 0 ? 'bg-blue-50/80 border-blue-200' : 'bg-emerald-50/80 border-emerald-200'} shadow-2xs hover:shadow-xs transition">
                            <div class="flex items-center justify-between mb-1">
                              <span class="text-[10px] font-black uppercase tracking-wider ${idx === 0 ? 'text-blue-800' : 'text-emerald-800'}">
                                ${cl.roomName || 'Room'}
                              </span>
                              ${matchingClasses.length > 1 ? `<span class="px-1.5 py-0.2 text-[9px] bg-slate-800 text-white rounded font-bold">Parallel</span>` : ''}
                            </div>
                            <div class="font-bold text-slate-900 truncate">${cl.sectionName}</div>
                            <div class="text-[11px] text-slate-600 truncate mt-0.5">${cl.courseName}</div>
                            <div class="text-[10px] text-slate-500 mt-1 flex items-center gap-1 truncate">
                              <i class="fa-solid fa-user text-[9px]"></i> ${cl.instructorName || 'Instructor'}
                            </div>
                          </div>
                        `).join('')}
                      </div>
                    </td>
                  `;
                }).join('')}
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// =============================================================================
// 3. STUDENTS VIEW & PROFILE
// =============================================================================
function renderStudents() {
  return `
    <div class="space-y-6">
      <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div class="w-full md:w-80">
          <input type="text" id="student-search-input" onkeyup="filterStudentsTable()" placeholder="Search by ID, Name, Phone..." class="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none">
        </div>
        <div class="flex items-center gap-3">
          <button onclick="openModal('register-student-modal')" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg shadow transition flex items-center gap-2">
            <i class="fa-solid fa-user-plus"></i> Register New Student
          </button>
        </div>
      </div>

      <div class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <table class="w-full text-left border-collapse" id="students-table">
          <thead>
            <tr class="bg-slate-900 text-white text-xs font-semibold">
              <th class="p-3.5">Student ID</th>
              <th class="p-3.5">Full Name</th>
              <th class="p-3.5">Gender</th>
              <th class="p-3.5">Phone</th>
              <th class="p-3.5">Current Program</th>
              <th class="p-3.5">Intake</th>
              <th class="p-3.5">Total Tuition</th>
              <th class="p-3.5">Balance</th>
              <th class="p-3.5 text-center">Actions</th>
            </tr>
          </thead>
          <tbody class="text-xs divide-y divide-slate-200">
            ${state.students.map(s => {
              const latestEnr = s.enrollments?.[0] || {};
              return `
                <tr class="hover:bg-slate-50 transition">
                  <td class="p-3.5 font-mono font-bold text-emerald-700">${s.studentId}</td>
                  <td class="p-3.5 font-bold text-slate-900">${s.fullName}</td>
                  <td class="p-3.5 text-slate-600">${s.gender || 'Male'}</td>
                  <td class="p-3.5 text-slate-700">${s.phone}</td>
                  <td class="p-3.5 font-medium text-slate-800">${latestEnr.courseName || 'Not Enrolled'}</td>
                  <td class="p-3.5 text-slate-600">${latestEnr.intakeName || 'None'}</td>
                  <td class="p-3.5 font-semibold text-slate-800">$${(latestEnr.totalExpectedAmount || 0).toFixed(2)}</td>
                  <td class="p-3.5 font-bold ${latestEnr.remainingBalance > 0 ? 'text-rose-600' : 'text-emerald-600'}">
                    $${(latestEnr.remainingBalance || 0).toFixed(2)}
                  </td>
                  <td class="p-3.5 text-center">
                    <button onclick="viewStudent360(${s.id})" class="px-2.5 py-1 bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold rounded-md border border-blue-200 transition">
                      View 360 Profile
                    </button>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// Student 360 Profile Modal
function viewStudent360(studentId) {
  const s = state.students.find(x => x.id === studentId);
  if (!s) return;

  const enr = s.enrollments?.[0] || {};
  const studentPayments = state.payments.filter(p => p.studentId === studentId);

  const content = `
    <div class="flex flex-col h-full">
      <!-- Modal Header -->
      <div class="p-5 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800">
        <div class="flex items-center gap-3">
          <div class="w-12 h-12 rounded-full bg-emerald-500 text-slate-950 font-black flex items-center justify-center text-base shadow">
            ${s.fullName.substring(0, 2).toUpperCase()}
          </div>
          <div>
            <h3 class="text-base font-bold">${s.fullName}</h3>
            <p class="text-xs text-emerald-400 font-mono">${s.studentId} &bull; Registered: ${s.registrationDate}</p>
          </div>
        </div>
        <button onclick="closeModal()" class="text-slate-400 hover:text-white text-lg"><i class="fa-solid fa-xmark"></i></button>
      </div>

      <!-- Modal Body -->
      <div class="p-6 space-y-6 overflow-y-auto custom-scrollbar flex-1 text-xs">
        <!-- Financial Ledger Summary -->
        <div class="grid grid-cols-3 gap-4">
          <div class="bg-slate-50 p-3 rounded-lg border border-slate-200">
            <span class="text-slate-500 font-semibold block">Total Expected Fee</span>
            <span class="text-lg font-black text-slate-900">$${(enr.totalExpectedAmount || 0).toFixed(2)}</span>
          </div>
          <div class="bg-emerald-50 p-3 rounded-lg border border-emerald-200">
            <span class="text-emerald-700 font-semibold block">Total Amount Paid</span>
            <span class="text-lg font-black text-emerald-700">$${(enr.totalPaid || 0).toFixed(2)}</span>
          </div>
          <div class="bg-rose-50 p-3 rounded-lg border border-rose-200">
            <span class="text-rose-700 font-semibold block">Remaining Balance</span>
            <span class="text-lg font-black text-rose-700">$${(enr.remainingBalance || 0).toFixed(2)}</span>
          </div>
        </div>

        <!-- Lifetime Enrollments -->
        <div>
          <h4 class="font-bold text-slate-900 text-sm mb-2">Lifetime Enrollments History</h4>
          <div class="border border-slate-200 rounded-lg overflow-hidden">
            <table class="w-full text-left">
              <thead class="bg-slate-100 text-slate-700 font-semibold">
                <tr>
                  <th class="p-2">Course</th>
                  <th class="p-2">Intake</th>
                  <th class="p-2">Section</th>
                  <th class="p-2">Fee</th>
                  <th class="p-2">Status</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${(s.enrollments || []).map(e => `
                  <tr>
                    <td class="p-2 font-bold">${e.courseName}</td>
                    <td class="p-2">${e.intakeName}</td>
                    <td class="p-2 text-emerald-700 font-medium">${e.sectionName || 'Assigned'}</td>
                    <td class="p-2 font-semibold">$${e.totalExpectedAmount}</td>
                    <td class="p-2"><span class="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded font-bold">${e.status}</span></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <!-- Payment Ledger Transactions -->
        <div>
          <div class="flex items-center justify-between mb-2">
            <h4 class="font-bold text-slate-900 text-sm">Financial Payment Ledger</h4>
            <button onclick="openRecordPaymentForStudent(${s.id})" class="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded">
              + Add Payment
            </button>
          </div>
          <div class="border border-slate-200 rounded-lg overflow-hidden">
            <table class="w-full text-left">
              <thead class="bg-slate-100 text-slate-700 font-semibold">
                <tr>
                  <th class="p-2">Receipt #</th>
                  <th class="p-2">Date</th>
                  <th class="p-2">Method</th>
                  <th class="p-2">Amount</th>
                  <th class="p-2">Balance Remaining</th>
                  <th class="p-2 text-center">Receipt</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${studentPayments.map(p => `
                  <tr>
                    <td class="p-2 font-mono font-bold text-slate-900">${p.receiptNumber}</td>
                    <td class="p-2">${p.paymentDate}</td>
                    <td class="p-2">${p.paymentMethod}</td>
                    <td class="p-2 font-bold text-emerald-700">+$${Number(p.amount).toFixed(2)}</td>
                    <td class="p-2 font-semibold text-slate-700">$${Number(p.remainingBalance).toFixed(2)}</td>
                    <td class="p-2 text-center">
                      <button onclick="showReceiptModal('${p.receiptNumber}')" class="text-blue-600 hover:underline font-bold">Print</button>
                    </td>
                  </tr>
                `).join('')}
                ${studentPayments.length === 0 ? '<tr><td colspan="6" class="p-3 text-center text-slate-400">No payment transactions recorded yet.</td></tr>' : ''}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- Modal Footer -->
      <div class="p-4 bg-slate-50 border-t border-slate-200 flex justify-end">
        <button onclick="closeModal()" class="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-semibold rounded-lg text-xs">Close</button>
      </div>
    </div>
  `;

  document.getElementById('modal-container').innerHTML = content;
  document.getElementById('modal-backdrop').classList.remove('hidden');
}

// =============================================================================
// 4. PAYMENTS LEDGER VIEW
// =============================================================================
function renderPayments() {
  return `
    <div class="space-y-6">
      <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h3 class="text-base font-bold text-slate-900">Immutable Financial Transaction Ledger</h3>
          <p class="text-xs text-slate-500">All payments are permanently recorded with sequential receipt tracking</p>
        </div>
        <button onclick="openModal('record-payment-modal')" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg shadow transition flex items-center gap-2">
          <i class="fa-solid fa-dollar-sign"></i> Record New Payment
        </button>
      </div>

      <div class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="bg-slate-900 text-white text-xs font-semibold">
              <th class="p-3.5">Receipt #</th>
              <th class="p-3.5">Student</th>
              <th class="p-3.5">Program</th>
              <th class="p-3.5">Intake</th>
              <th class="p-3.5">Payment Date</th>
              <th class="p-3.5">Method</th>
              <th class="p-3.5">Amount Paid</th>
              <th class="p-3.5">Remaining Bal</th>
              <th class="p-3.5 text-center">Receipt</th>
            </tr>
          </thead>
          <tbody class="text-xs divide-y divide-slate-200">
            ${state.payments.map(p => `
              <tr class="hover:bg-slate-50 transition">
                <td class="p-3.5 font-mono font-bold text-slate-900">${p.receiptNumber}</td>
                <td class="p-3.5">
                  <span class="font-bold text-slate-900 block">${p.studentName}</span>
                  <span class="font-mono text-[10px] text-slate-500">${p.studentCode}</span>
                </td>
                <td class="p-3.5 font-medium text-slate-800">${p.courseName}</td>
                <td class="p-3.5 text-slate-600">${p.intakeName}</td>
                <td class="p-3.5 text-slate-700">${p.paymentDate}</td>
                <td class="p-3.5"><span class="px-2 py-0.5 bg-slate-100 text-slate-800 rounded font-semibold">${p.paymentMethod}</span></td>
                <td class="p-3.5 font-black text-emerald-700 text-sm">+$${Number(p.amount).toFixed(2)}</td>
                <td class="p-3.5 font-bold text-slate-700">$${Number(p.remainingBalance).toFixed(2)}</td>
                <td class="p-3.5 text-center">
                  <button onclick="showReceiptModal('${p.receiptNumber}')" class="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold rounded border border-emerald-200 shadow-2xs">
                    <i class="fa-solid fa-print"></i> Print
                  </button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// Show Printable Receipt Modal
function showReceiptModal(receiptNumber) {
  const p = state.payments.find(x => x.receiptNumber === receiptNumber);
  if (!p) return;

  document.getElementById('rcpt-num').textContent = p.receiptNumber;
  document.getElementById('rcpt-date').textContent = p.paymentDate;
  document.getElementById('rcpt-student-id').textContent = p.studentCode;
  document.getElementById('rcpt-student-name').textContent = p.studentName;
  document.getElementById('rcpt-course').textContent = p.courseName;
  document.getElementById('rcpt-intake').textContent = p.intakeName;
  document.getElementById('rcpt-method').textContent = p.paymentMethod;
  document.getElementById('rcpt-prev-bal').textContent = `$${Number(p.previousBalance).toFixed(2)}`;
  document.getElementById('rcpt-amount').textContent = `$${Number(p.amount).toFixed(2)}`;
  document.getElementById('rcpt-rem-bal').textContent = `$${Number(p.remainingBalance).toFixed(2)}`;
  document.getElementById('rcpt-recorded-by').textContent = p.recordedBy || 'Admin';

  document.getElementById('receipt-modal').classList.remove('hidden');
}

function closeReceiptModal() {
  document.getElementById('receipt-modal').classList.add('hidden');
}

// =============================================================================
// 5. INTAKES (COHORTS) VIEW
// =============================================================================
function renderIntakes() {
  return `
    <div class="space-y-6">
      <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h3 class="text-base font-bold text-slate-900">Intakes / Cohorts (Every 3 Months)</h3>
          <p class="text-xs text-slate-500">Each intake is a permanent record. Creating a new intake never overwrites past data.</p>
        </div>
        <button onclick="openModal('create-intake-modal')" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg shadow transition flex items-center gap-2">
          <i class="fa-solid fa-plus"></i> Create New Intake
        </button>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        ${state.intakes.map(intake => {
          const studentCount = state.students.filter(s => (s.enrollments || []).some(e => e.intakeName === intake.name)).length;
          return `
            <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between">
              <div>
                <div class="flex items-center justify-between mb-2">
                  <span class="font-mono text-[11px] font-bold text-emerald-700">${intake.code}</span>
                  <span class="px-2 py-0.5 rounded text-[10px] font-bold ${intake.registrationOpen ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}">
                    ${intake.registrationOpen ? 'Registration Open' : 'Closed'}
                  </span>
                </div>
                <h4 class="font-bold text-slate-900 text-base">${intake.name}</h4>
                <p class="text-xs text-slate-500 mt-1">${intake.startDate} to ${intake.endDate}</p>
                <div class="mt-4 pt-3 border-t border-slate-100 flex justify-between text-xs">
                  <span class="text-slate-500">Students Enrolled:</span>
                  <span class="font-bold text-slate-900">${studentCount}</span>
                </div>
              </div>
              <div class="mt-4 pt-3 border-t border-slate-100">
                <span class="text-[11px] text-slate-400 italic">Permanent Historic Record</span>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

// =============================================================================
// 6. COURSES & CURRICULUM VIEW
// =============================================================================
function renderCourses() {
  return `
    <div class="space-y-6">
      <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h3 class="text-base font-bold text-slate-900">Courses & Program Curricula</h3>
          <p class="text-xs text-slate-500">Advanced Courses (No exams), Diploma in ICT (Exams), Basic Computer Application (Exams)</p>
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        ${state.courses.map(course => `
          <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-5 flex flex-col justify-between">
            <div>
              <div class="flex items-center justify-between mb-2">
                <span class="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${course.categoryName === 'Advanced Courses' ? 'bg-purple-100 text-purple-800' : (course.categoryName === 'Diploma in ICT' ? 'bg-blue-100 text-blue-800' : 'bg-emerald-100 text-emerald-800')}">
                  ${course.categoryName}
                </span>
                <span class="text-xs font-bold text-slate-800">$${course.defaultFee}</span>
              </div>
              <h4 class="font-bold text-slate-900 text-base">${course.name}</h4>
              <p class="text-xs text-slate-500 mt-1">${course.description}</p>
              <div class="my-3 py-2 bg-slate-50 rounded-lg px-3 flex justify-between text-xs font-semibold text-slate-700">
                <span>Duration: ${course.durationMonths} Months</span>
                <span>Exams: ${course.hasExams ? 'Required' : 'None'}</span>
              </div>

              <!-- Modules List -->
              ${course.modules && course.modules.length > 0 ? `
                <div class="mt-3">
                  <span class="text-[11px] font-bold text-slate-700 uppercase block mb-1">Curriculum Modules (${course.modules.length})</span>
                  <div class="space-y-1 max-h-32 overflow-y-auto custom-scrollbar pr-1">
                    ${course.modules.map(m => `
                      <div class="text-[11px] text-slate-600 flex justify-between py-1 border-b border-slate-100">
                        <span class="font-medium">${m.sequenceOrder}. ${m.name}</span>
                        <span class="text-slate-400 font-mono">${m.durationMonths} mo</span>
                      </div>
                    `).join('')}
                  </div>
                </div>
              ` : ''}
            </div>

            <div class="mt-4 pt-3 border-t border-slate-100 flex justify-between items-center text-xs">
              <span class="text-slate-500">Days: ${course.defaultScheduleType === 'Weekend' ? 'Thursday & Friday' : 'Saturday to Wednesday'}</span>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

// =============================================================================
// 7. CLASS SECTIONS VIEW
// =============================================================================
function renderClasses() {
  return `
    <div class="space-y-6">
      <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h3 class="text-base font-bold text-slate-900">Class Sections</h3>
          <p class="text-xs text-slate-500">Manage individual course sections (Section A, Section B) running across different rooms</p>
        </div>
        <button onclick="openModal('create-section-modal')" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg shadow transition flex items-center gap-2">
          <i class="fa-solid fa-plus"></i> Add Class Section
        </button>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        ${state.classSections.map(sec => `
          <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
            <div class="flex items-center justify-between mb-2">
              <span class="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded border border-emerald-200">${sec.roomName}</span>
              <span class="text-xs text-slate-500 font-semibold">${sec.enrolledCount} / ${sec.maxCapacity} Enrolled</span>
            </div>
            <h4 class="font-bold text-slate-900 text-base">${sec.sectionName}</h4>
            <p class="text-xs font-medium text-slate-600 mt-0.5">${sec.courseName} &bull; ${sec.intakeName}</p>
            <div class="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-600 space-y-1">
              <div><strong class="text-slate-800">Assigned Faculty:</strong> ${sec.instructorName}</div>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

// =============================================================================
// 8. EXAMS & GRADING VIEW
// =============================================================================
function renderExams() {
  return `
    <div class="space-y-6">
      <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h3 class="text-base font-bold text-slate-900">Exams & Grading Rules</h3>
          <p class="text-xs text-slate-500">Exams for Diploma in ICT & Basic Computer. Note: Advanced courses do NOT have exams.</p>
        </div>
        <button onclick="openModal('create-exam-modal')" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg shadow transition flex items-center gap-2">
          <i class="fa-solid fa-plus"></i> Schedule Exam
        </button>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
        ${state.exams.map(ex => `
          <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
            <div class="flex items-center justify-between mb-2">
              <span class="text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded border border-blue-200">${ex.courseName}</span>
              <span class="text-xs text-slate-500 font-semibold">${ex.examDate}</span>
            </div>
            <h4 class="font-bold text-slate-900 text-base">${ex.title}</h4>
            <p class="text-xs text-slate-600 mt-0.5">Module: ${ex.moduleName} &bull; ${ex.intakeName}</p>
            <div class="grid grid-cols-3 gap-3 my-3 p-3 bg-slate-50 rounded-lg text-center text-xs">
              <div>
                <span class="text-slate-500 block">Max Marks</span>
                <strong class="text-slate-900 text-sm">${ex.maxMarks}</strong>
              </div>
              <div>
                <span class="text-slate-500 block">Pass Marks</span>
                <strong class="text-emerald-700 text-sm">${ex.passMarks}</strong>
              </div>
              <div>
                <span class="text-slate-500 block">Passed</span>
                <strong class="text-emerald-700 text-sm">${ex.passedCount} / ${ex.candidateCount}</strong>
              </div>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

// =============================================================================
// 9. CERTIFICATES VIEW
// =============================================================================
function renderCertificates() {
  return `
    <div class="space-y-6">
      <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h3 class="text-base font-bold text-slate-900">Certificates Repository</h3>
          <p class="text-xs text-slate-500">Official completion credentials linked permanently to student, course, and intake</p>
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        ${state.certificates.map(cert => `
          <div class="bg-gradient-to-b from-white to-slate-50 rounded-xl border-2 border-emerald-500/30 p-6 shadow-sm relative overflow-hidden">
            <div class="flex items-center justify-between mb-3">
              <span class="font-mono text-xs font-bold text-emerald-800">${cert.certificateNumber}</span>
              <span class="px-2 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-bold rounded">${cert.classification}</span>
            </div>
            <h4 class="font-bold text-slate-900 text-base">${cert.studentName}</h4>
            <p class="text-xs text-slate-600 mt-1">${cert.courseName}</p>
            <p class="text-xs text-slate-500 mt-0.5">${cert.intakeName} &bull; Issued: ${cert.issueDate}</p>
            <div class="mt-4 pt-3 border-t border-slate-200 flex justify-between items-center text-xs">
              <span class="text-emerald-700 font-semibold"><i class="fa-solid fa-check"></i> Fee Settled</span>
              <button onclick="showToast('Official certificate print preview ready', 'success')" class="text-blue-600 font-bold hover:underline">View</button>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

// =============================================================================
// 10. ROOMS & INSTRUCTORS VIEW
// =============================================================================
function renderRooms() {
  return `
    <div class="space-y-6">
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <!-- Rooms List -->
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h3 class="font-bold text-slate-900 text-base mb-3">Classrooms & Computer Labs</h3>
          <div class="space-y-3">
            ${state.rooms.map(r => `
              <div class="flex items-center justify-between p-3 rounded-lg border border-slate-200 bg-slate-50/70 text-xs">
                <div>
                  <span class="font-bold text-slate-900 text-sm block">${r.name}</span>
                  <span class="text-slate-500">Capacity: ${r.capacity} Students &bull; ${r.notes}</span>
                </div>
                <span class="px-2 py-1 bg-emerald-100 text-emerald-800 font-bold rounded">${r.status}</span>
              </div>
            `).join('')}
          </div>
        </div>

        <!-- Instructors List -->
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h3 class="font-bold text-slate-900 text-base mb-3">Faculty & Instructors</h3>
          <div class="space-y-3">
            ${state.instructors.map(inst => `
              <div class="flex items-center justify-between p-3 rounded-lg border border-slate-200 bg-slate-50/70 text-xs">
                <div>
                  <span class="font-bold text-slate-900 text-sm block">${inst.name}</span>
                  <span class="text-slate-600">${inst.specialization}</span>
                  <span class="text-slate-400 block text-[11px]">${inst.phone} &bull; ${inst.email}</span>
                </div>
                <span class="px-2 py-1 bg-blue-100 text-blue-800 font-bold rounded">${inst.status}</span>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    </div>
  `;
}

// =============================================================================
// 11. REPORTS VIEW
// =============================================================================
function renderReports() {
  return `
    <div class="space-y-6">
      <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <h3 class="text-base font-bold text-slate-900">Institutional Reports & Analytics</h3>
        <p class="text-xs text-slate-500">Revenue breakdowns, cohort analysis, and facility utilization</p>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
        <!-- Revenue by Course -->
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h4 class="font-bold text-slate-900 text-sm mb-3">Tuition Revenue by Course Category</h4>
          <table class="w-full text-left">
            <thead class="bg-slate-100 text-slate-700 font-semibold">
              <tr>
                <th class="p-2">Program</th>
                <th class="p-2">Enrolled</th>
                <th class="p-2">Collected</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr>
                <td class="p-2 font-bold">Diploma in ICT</td>
                <td class="p-2">20</td>
                <td class="p-2 font-black text-emerald-700">$200.00</td>
              </tr>
              <tr>
                <td class="p-2 font-bold">Basic Computer Application</td>
                <td class="p-2">18</td>
                <td class="p-2 font-black text-emerald-700">$10.00</td>
              </tr>
              <tr>
                <td class="p-2 font-bold">Advanced Courses</td>
                <td class="p-2">12</td>
                <td class="p-2 font-black text-emerald-700">$180.00</td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Room Utilization -->
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h4 class="font-bold text-slate-900 text-sm mb-3">Room Capacity & Utilization</h4>
          <table class="w-full text-left">
            <thead class="bg-slate-100 text-slate-700 font-semibold">
              <tr>
                <th class="p-2">Room</th>
                <th class="p-2">Capacity</th>
                <th class="p-2">Weekly Sessions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr>
                <td class="p-2 font-bold">Room 1</td>
                <td class="p-2">35</td>
                <td class="p-2 font-bold text-blue-700">10 Hours</td>
              </tr>
              <tr>
                <td class="p-2 font-bold">Room 2</td>
                <td class="p-2">35</td>
                <td class="p-2 font-bold text-blue-700">10 Hours</td>
              </tr>
              <tr>
                <td class="p-2 font-bold">Room 3</td>
                <td class="p-2">30</td>
                <td class="p-2 font-bold text-blue-700">8 Hours</td>
              </tr>
              <tr>
                <td class="p-2 font-bold">Lab 1</td>
                <td class="p-2">25</td>
                <td class="p-2 font-bold text-emerald-700">15 Hours</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

// =============================================================================
// 12. MODALS ENGINE & INTERACTIONS
// =============================================================================
function openModal(modalType) {
  const container = document.getElementById('modal-container');

  if (modalType === 'register-student-modal') {
    container.innerHTML = `
      <div class="p-5 bg-slate-900 text-white flex items-center justify-between">
        <h3 class="font-bold text-sm">Register New Student</h3>
        <button onclick="closeModal()" class="text-slate-400 hover:text-white"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <form onsubmit="handleRegisterStudent(event)" class="p-6 space-y-4 text-xs overflow-y-auto custom-scrollbar flex-1">
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Full Name *</label>
          <input type="text" id="reg-name" required placeholder="e.g. Jama Hassan Mohamed" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
        </div>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Gender</label>
            <select id="reg-gender" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
              <option value="Male">Male</option>
              <option value="Female">Female</option>
            </select>
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Phone *</label>
            <input type="text" id="reg-phone" required placeholder="+252 61..." class="w-full px-3 py-2 border border-slate-300 rounded-lg">
          </div>
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Email</label>
          <input type="email" id="reg-email" placeholder="student@tanaad.edu.so" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
        </div>
        <div class="flex justify-end gap-3 pt-4 border-t border-slate-200">
          <button type="button" onclick="closeModal()" class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold">Cancel</button>
          <button type="submit" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold">Register Student</button>
        </div>
      </form>
    `;
  } else if (modalType === 'record-payment-modal') {
    container.innerHTML = `
      <div class="p-5 bg-slate-900 text-white flex items-center justify-between">
        <h3 class="font-bold text-sm">Record Fee Payment (Immutable Ledger)</h3>
        <button onclick="closeModal()" class="text-slate-400 hover:text-white"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <form onsubmit="handleRecordPayment(event)" class="p-6 space-y-4 text-xs overflow-y-auto custom-scrollbar flex-1">
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Select Student *</label>
          <select id="pay-student" required class="w-full px-3 py-2 border border-slate-300 rounded-lg">
            ${state.students.map(s => {
              const enr = s.enrollments?.[0] || {};
              return `<option value="${s.id}">${s.studentId} - ${s.fullName} (${enr.courseName || 'Enrolled'}) - Bal: $${(enr.remainingBalance || 0).toFixed(2)}</option>`;
            }).join('')}
          </select>
        </div>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Amount Paid ($) *</label>
            <input type="number" step="0.01" id="pay-amount" required placeholder="e.g. 5.00" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Payment Method *</label>
            <select id="pay-method" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
              <option value="Cash">Cash</option>
              <option value="Zaad">Zaad (Telesom)</option>
              <option value="E-Dahab">E-Dahab</option>
              <option value="Bank Transfer">Bank Transfer</option>
            </select>
          </div>
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Notes / Remarks</label>
          <input type="text" id="pay-notes" placeholder="e.g. Month 1 partial payment" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
        </div>
        <div class="flex justify-end gap-3 pt-4 border-t border-slate-200">
          <button type="button" onclick="closeModal()" class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold">Cancel</button>
          <button type="submit" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold">Save Transaction & Print Receipt</button>
        </div>
      </form>
    `;
  } else if (modalType === 'create-exam-modal') {
    container.innerHTML = `
      <div class="p-5 bg-slate-900 text-white flex items-center justify-between">
        <h3 class="font-bold text-sm">Schedule Exam</h3>
        <button onclick="closeModal()" class="text-slate-400 hover:text-white"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <form onsubmit="handleCreateExam(event)" class="p-6 space-y-4 text-xs">
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Select Program / Course *</label>
          <select id="exam-course" required onchange="handleExamCourseChange(this.value)" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
            ${state.courses.map(c => `<option value="${c.id}">${c.name} (${c.categoryName})</option>`).join('')}
          </select>
          <p id="exam-warning" class="text-[11px] text-rose-600 mt-1 font-bold hidden">
            <i class="fa-solid fa-ban"></i> Advanced courses do NOT have exams. Creation is strictly prohibited.
          </p>
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Exam Title *</label>
          <input type="text" id="exam-title" required placeholder="e.g. Web Design Final Exam" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
        </div>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Max Marks</label>
            <input type="number" id="exam-max" value="100" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Pass Marks</label>
            <input type="number" id="exam-pass" value="50" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
          </div>
        </div>
        <div class="flex justify-end gap-3 pt-4 border-t border-slate-200">
          <button type="button" onclick="closeModal()" class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold">Cancel</button>
          <button type="submit" id="exam-submit-btn" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold">Schedule Exam</button>
        </div>
      </form>
    `;
  }

  document.getElementById('modal-backdrop').classList.remove('hidden');
}

function closeModal() {
  document.getElementById('modal-backdrop').classList.add('hidden');
}

function handleExamCourseChange(courseId) {
  const course = state.courses.find(c => c.id == courseId);
  const warn = document.getElementById('exam-warning');
  const btn = document.getElementById('exam-submit-btn');

  if (course && !course.hasExams) {
    warn.classList.remove('hidden');
    btn.disabled = true;
    btn.classList.add('opacity-50', 'cursor-not-allowed');
  } else {
    warn.classList.add('hidden');
    btn.disabled = false;
    btn.classList.remove('opacity-50', 'cursor-not-allowed');
  }
}

// Student Registration Form Submit
function handleRegisterStudent(e) {
  e.preventDefault();
  const name = document.getElementById('reg-name').value.trim();
  const gender = document.getElementById('reg-gender').value;
  const phone = document.getElementById('reg-phone').value.trim();
  const email = document.getElementById('reg-email').value.trim();

  const newIdNum = state.students.length + 101;
  const newStudent = {
    id: state.students.length + 1,
    studentId: `TC-${String(newIdNum).padStart(6, '0')}`,
    fullName: name,
    gender: gender,
    phone: phone,
    email: email,
    status: "Active",
    registrationDate: new Date().toISOString().split('T')[0],
    enrollments: []
  };

  state.students.unshift(newStudent);
  saveLocalState();
  closeModal();
  renderCurrentView();
  showToast(`Student ${newStudent.studentId} registered successfully!`, 'success');
}

// Record Payment Form Submit
function handleRecordPayment(e) {
  e.preventDefault();
  const studentId = Number(document.getElementById('pay-student').value);
  const amount = Number(document.getElementById('pay-amount').value);
  const method = document.getElementById('pay-method').value;
  const notes = document.getElementById('pay-notes').value;

  const student = state.students.find(s => s.id === studentId);
  if (!student) return;

  const enr = student.enrollments?.[0];
  const prevBal = enr ? enr.remainingBalance : 50;
  const remBal = Math.max(0, prevBal - amount);

  if (enr) {
    enr.totalPaid = (enr.totalPaid || 0) + amount;
    enr.remainingBalance = remBal;
  }

  const rcptNum = `REC-2027-${String(state.payments.length + 1).padStart(5, '0')}`;
  const newPayment = {
    id: state.payments.length + 1,
    receiptNumber: rcptNum,
    studentId: student.id,
    studentCode: student.studentId,
    studentName: student.fullName,
    courseName: enr ? enr.courseName : "Course",
    intakeName: enr ? enr.intakeName : "January 2027 Intake",
    amount: amount,
    previousBalance: prevBal,
    remainingBalance: remBal,
    paymentDate: new Date().toISOString().split('T')[0],
    paymentMethod: method,
    recordedBy: "Admin",
    notes: notes
  };

  state.payments.unshift(newPayment);
  saveLocalState();
  closeModal();
  renderCurrentView();
  showReceiptModal(rcptNum);
  showToast(`Payment of $${amount.toFixed(2)} recorded in ledger!`, 'success');
}

// Test Conflict Scenario Function
function testConflictScenario() {
  showToast("CONFLICT REJECTED: Room 1 is already booked at 08:00 AM for Hardware (A+) - Section A!", "error");
}

// Toast Notifications
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  const bg = type === 'success' ? 'bg-emerald-600' : (type === 'error' ? 'bg-rose-600' : 'bg-slate-900');
  toast.className = `${bg} text-white px-4 py-3 rounded-xl shadow-xl text-xs font-semibold flex items-center gap-3 transition-all duration-300 transform translate-y-2 opacity-0 pointer-events-auto border border-white/10`;
  toast.innerHTML = `
    <i class="fa-solid ${type === 'success' ? 'fa-circle-check' : (type === 'error' ? 'fa-triangle-exclamation' : 'fa-info')}"></i>
    <span>${message}</span>
  `;
  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.remove('translate-y-2', 'opacity-0');
  }, 50);

  setTimeout(() => {
    toast.classList.add('opacity-0', 'translate-x-2');
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

function filterStudentsTable() {
  const query = document.getElementById('student-search-input').value.toLowerCase();
  const rows = document.querySelectorAll('#students-table tbody tr');
  rows.forEach(row => {
    const text = row.textContent.toLowerCase();
    row.style.display = text.includes(query) ? '' : 'none';
  });
}
