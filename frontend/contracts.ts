export interface Session {
  token: string
  userId: number
  username: string
  fullName: string
  role: string
  branchId: number | null
  branchName: string | null
  isManager: boolean
}

export interface Page<T> {
  data: T[]
  page: number
  total: number
  totalPages: number
  limit: number
  loaded: boolean
  loading: boolean
  error: string | null
  summary?: Record<string, number> | null
}

export interface Student {
  id: number
  fullName: string
  studentId: string
  gender: string
  phone: string
  status: string
  branchId: number
  branchName: string
  latestCourse?: string
  latestIntake?: string
  moduleName?: string
  classTimeLabel?: string
  totalFeesPaid?: number
  dueNowAmount?: number
  paymentStatus?: string
  photoUrl?: string
}

export interface Payment {
  id: number
  studentId: number
  studentName: string
  studentCode: string
  studentPhone?: string
  courseName: string
  intakeName: string
  moduleName?: string
  branchName?: string
  receiptNumber: string
  feeMonth: string
  paymentDate: string
  amount: number
  paymentMethod: string
  recordedBy: string
  isVoided: boolean
}

// The reporting endpoints return different sets of columns per report.
type Row = Record<string, any>
type Collection =
  | 'courses'
  | 'categories'
  | 'intakes'
  | 'branches'
  | 'rooms'
  | 'instructors'
  | 'sections'
  | 'slots'
  | 'exams'
  | 'examResults'
  | 'certificates'
  | 'enrollments'
  | 'users'
  | 'gradeScales'
  | 'feeStructures'
  | 'monthlyLedgers'
  | 'attendanceSections'
export type CollegeData = Record<Collection, Row[]> & {
  dashboard: Row | null
  timetable: Row | null
  reports: Record<string, Row[]> | null
  attendanceGrid: Row | null
  monthlyCashMonth: { month: string; amount: number } | null
  loadErrors: string[]
  students: Student[]
  payments: Payment[]
  studentPage: Page<Student>
  paymentPage: Page<Payment>
}
