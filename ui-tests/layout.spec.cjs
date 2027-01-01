const { test, expect } = require('@playwright/test')
test.beforeEach(async ({ page }) => {
  await page.route('https://**', (route) => route.abort())
  page.on('pageerror', (error) => {
    throw error
  })
  const students = ['Hodan Ali', 'Abdirahman Mohamed Abdullahi', 'Hassan Yusuf', 'Fatima Aden'].map(
    (fullName, i) => ({
      id: i + 1,
      fullName,
      studentId: 'STU-2026-000' + i,
      phone: '+252 63 1234567',
      latestCourse: 'Diploma in Information and Communication Technology',
      latestIntake: 'September 2026',
      branchName: 'Main campus',
      totalFeesPaid: 105.25,
      status: 'Active',
      paymentStatus: 'Partial',
      dueNowAmount: 120,
    }),
  )
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname
    const responses = {
      '/api/auth/me': { role: 'Manager', fullName: 'Test Manager', id: 1 },
      '/api/students': { data: students, total: 4, page: 1, totalPages: 1, limit: 25 },
      '/api/dashboard': { totalStudents: 4, activeStudents: 4, recentRegistrations: students },
      '/api/enrollments': [{ studentId: 1, id: 9, studentName: 'Hodan Ali', status: 'Active', totalPaid: 120 }],
    }
    return route.fulfill({ json: responses[path] || [] })
  })
  await page.addInitScript(() => {
    const token = 'fixture.' + btoa(JSON.stringify({ exp: 4000000000 })) + '.fixture'
    localStorage.setItem('tanaad_auth_v1', JSON.stringify({ token }))
  })
  await page.goto('/#students')
  await expect(page.locator('.directory-row')).toHaveCount(4)
})
for (const width of [320, 390, 768, 1024, 1280, 1366, 1600]) {
  test('directory fits ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.evaluate(() => document.fonts.ready)
    for (const expanded of [false, true]) {
      if (expanded) await page.locator('.directory-toolbar .filters-toggle').click()
      const overflow = await page
        .locator('#main-view,.directory-row,.directory,.directory-toolbar,.topbar,.directory-row>*')
        .evaluateAll((nodes) =>
          nodes
            .filter((el) => el.scrollWidth > el.clientWidth + 1)
            .map((el) => [el.className, el.scrollWidth, el.clientWidth]),
        )
      expect(overflow).toEqual([])
    }
    await page.locator('.directory-toolbar .filters-toggle').click()
    if (process.env.CAPTURE_RECORDS && (width === 390 || width === 1280))
      await page.screenshot({
        path: `/workspace/scratch/tanaad-students-${width}.png`,
        animations: 'disabled',
      })
  })
}
test('long course names use compact labels in the directory', async ({ page }) => {
  await expect(page.locator('.directory-row .program strong').first()).toHaveText('Diploma in ICT')
})

test('bulk selection, keyboard cancellation and dashboard navigation', async ({ page }) => {
  await page.getByLabel('Select Hodan Ali').check()
  await expect(page.locator('#selection-summary')).toContainText('1 selected')
  const button = page.getByRole('button', { name: 'Actions for Hodan Ali' })
  await button.click()
  await page.getByRole('menuitem', { name: 'Delete student' }).click()
  await expect(page.getByRole('alertdialog')).toContainText('Hodan Ali')
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(button).toBeFocused()
  await page.locator('#nav-dashboard').click()
  await expect(page.locator('.metrics article')).toHaveCount(4)
})

test('module shells fit phone and laptop widths', async ({ page }) => {
  const views = await page.locator('a.nav-link').evaluateAll((els) => els.map((a) => a.id.slice(4)))
  expect(views.length).toBe(15)
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    for (const view of views) {
      await page.locator('#nav-' + view).evaluate((a) => a.click())
      await expect(page.locator('#nav-' + view)).toHaveAttribute('aria-current', 'page')
      await page.evaluate(() => new Promise(requestAnimationFrame))
      const overflow = await page
        .locator('#main-view,.topbar')
        .evaluateAll((els) => els.map((el) => el.scrollWidth - el.clientWidth))
      expect.soft(overflow, view + ' ' + width).toEqual([0, 0])
    }
  }
})

test('phone edit form and cashier permissions', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: { role: 'Cashier', id: 2 } }))
  await page.goto('/?role=cashier#students')
  await expect(page.locator('.directory-row')).toHaveCount(4)
  await page.getByRole('button', { name: 'Actions for Hodan Ali' }).click()
  await expect(page.getByRole('menuitem', { name: 'Transfer branch' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Delete student' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.getByTitle('Edit student').first().click()
  await expect(page.locator('.fk-modal-title')).toContainText('Edit Student')
  expect(await page.locator('.fk-modal-body').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
})

test('confirm sends one delete request to the mock API', async ({ page }) => {
  let deletes = 0
  await page.route('**/api/students/1', async (route) => {
    if (route.request().method() === 'DELETE') deletes++
    await route.fulfill({ status: 409, json: { message: 'Student has enrollments' } })
  })
  await page.getByRole('button', { name: 'Actions for Hodan Ali' }).click()
  await page.getByRole('menuitem', { name: 'Delete student' }).click()
  await page.getByRole('alertdialog').getByText('Delete student', { exact: true }).click()
  await expect(page.locator('#toast-container')).toContainText('Student has enrollments')
  expect(deletes).toBe(1)
})

test('quick add supports keyboard navigation and protects a dirty form', async ({ page }) => {
  await page.locator('#quick-add-btn').focus()
  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name: 'New student' }).click()
  await page.locator('#student-form [name="fullName"]').fill('Unsaved draft')
  await page.locator('.fk-modal-close').click()
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('#student-form [name="fullName"]')).toHaveValue('Unsaved draft')
})

test('searchable filters refetch with the selected value', async ({ page }) => {
  await page.locator('.filters-toggle').click()
  const field = page
    .locator('.directory-toolbar .combo')
    .filter({ has: page.locator('[name="studentMonthFilter"]') })
  await field.locator('.combo-text').click()
  const request = page.waitForRequest((req) => new URL(req.url()).searchParams.has('month'))
  await field.locator('.combo-option').nth(1).click()
  expect(new URL((await request).url()).searchParams.get('month')).toMatch(/^\d{4}-\d{2}$/)
})

test('branch dialog submits values and returns to the branch list', async ({ page }) => {
  await page.route('**/api/branches', (route) =>
    route.fulfill({ json: route.request().method() === 'POST' ? { id: 2 } : [] }),
  )
  await page.locator('#nav-branches').evaluate((a) => a.click())
  await page.locator('#main-view').getByRole('button', { name: 'Add branch' }).first().click()
  await page.fill('#branch-form [name=name]', 'New campus')
  const request = page.waitForRequest((req) => req.method() === 'POST' && req.url().endsWith('/api/branches'))
  await page.click('#branch-form [type=submit]')
  expect((await request).postDataJSON()).toMatchObject({ name: 'New campus', isActive: true })
  await expect(page.locator('#modal-container')).toBeHidden()
})

test('grade scales fit narrow panels and mobile screens', async ({ page }) => {
  await page.route('**/api/settings/grade-scales', (route) =>
    route.fulfill({
      json: [
        {
          id: 1,
          grade: 'A+',
          minPercentage: 90,
          maxPercentage: 100,
          gradePoint: 4,
          description: 'Excellent',
        },
        {
          id: 2,
          grade: 'A',
          minPercentage: 80,
          maxPercentage: 89.99,
          gradePoint: 3.75,
          description: 'Very good',
        },
      ],
    }),
  )
  await page.goto('/#settings')
  const rows = page.locator('.ds-table tbody tr')
  await expect(rows).toHaveCount(2)
  for (const width of [390, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const [first, second] = await rows.evaluateAll((elements) =>
      elements.map((row) => ({
        top: row.getBoundingClientRect().top,
        bottom: row.getBoundingClientRect().bottom,
        lastCellBottom: Math.max(...Array.from(row.cells, (cell) => cell.getBoundingClientRect().bottom)),
      })),
    )
    expect(first.lastCellBottom).toBeLessThanOrEqual(first.bottom + 1)
    expect(first.bottom).toBeLessThanOrEqual(second.top + 1)
  }
})

test('fee settings show A+ and A+2 as plain labels', async ({ page }) => {
  await page.route('**/api/settings/fee-structures', (route) =>
    route.fulfill({
      json: [{
        id: 1,
        courseId: 1,
        courseName: 'Diploma in ICT',
        name: 'Diploma in ICT Fee Schedule',
        items: [
          { id: 1, itemName: 'A+', amount: 15, dueMonth: 1 },
          { id: 2, itemName: 'A+2', amount: 15, dueMonth: 2 },
        ],
      }],
    }),
  )
  await page.goto('/#settings')
  const fees = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Fee Structures' }) })
  await expect(fees.getByText('A+', { exact: true })).toBeVisible()
  await expect(fees.getByText('A+2', { exact: true })).toBeVisible()
  await expect(fees).not.toContainText(/\bstage\b|\bstages\b/i)
})

test('creating a section offers saved evening time slots', async ({ page }) => {
  await page.route('**/api/courses?includeInactive=true', (route) =>
    route.fulfill({ json: [{ id: 1, name: 'Diploma in ICT', isActive: true }] }),
  )
  await page.route('**/api/intakes', (route) => route.fulfill({ json: [{ id: 1, name: 'December Batch' }] }))
  await page.route('**/api/timetable/slots', (route) =>
    route.fulfill({
      json: [{ id: 19, startTime: '18:30', endTime: '19:30', sessionType: 'Evening', isActive: true }],
    }),
  )
  let section
  await page.route('**/api/classsections', async (route) => {
    if (route.request().method() === 'POST') {
      const request = route.request().postDataJSON()
      expect(request.initialTimeSlotId).toBe(19)
      expect(request.initialScheduleDay).toBe('Saturday')
      section = {
        id: 1,
        sectionName: request.sectionName,
        courseName: 'Diploma in ICT',
        status: 'Active',
        schedules: [{ dayOfWeek: 'Saturday', timeSlotId: 19 }],
      }
      return route.fulfill({ status: 201, json: section })
    }
    return route.fulfill({ json: section ? [section] : [] })
  })
  await page.goto('/#classes')
  await page.getByRole('button', { name: 'Add section' }).first().click()
  const form = page.locator('#section-form')
  await form.locator('[name=sectionName]').fill('Diploma Evening A')
  await form.locator('[name=courseId]').selectOption('1')
  await form.locator('[name=intakeId]').selectOption('1')
  await form.locator('[name=initialScheduleDay]').selectOption('Saturday')
  await form.locator('[name=initialTimeSlotId]').selectOption({ label: '6:30 PM – 7:30 PM' })
  await form.locator('button[type=submit]').click()
  await expect(page.getByRole('heading', { name: '6:30 PM – 7:30 PM' })).toBeVisible()
  await expect(page.getByText('Saturday · 6:30 PM – 7:30 PM')).toBeVisible()
})

test('grade preview respects configured ranges and reports gaps', async ({ page }) => {
  await page.route('**/api/courses?includeInactive=true', (route) =>
    route.fulfill({
      json: [
        {
          id: 1,
          name: 'Diploma in ICT',
          isActive: true,
          modules: [{ id: 1, name: 'Networking', examRequired: true }],
        },
      ],
    }),
  )
  await page.route('**/api/enrollments', (route) =>
    route.fulfill({
      json: [{ id: 1, studentId: 1, courseId: 1, studentName: 'Hodan Ali', status: 'Active' }],
    }),
  )
  await page.route('**/api/settings/grade-scales', (route) =>
    route.fulfill({ json: [{ grade: 'Merit', minPercentage: 80, maxPercentage: 89.99 }] }),
  )
  await page.goto('/#exams')
  await page.getByRole('button', { name: /Hodan Ali/ }).click()
  await page.getByRole('spinbutton', { name: 'Mark for Networking' }).fill('89.99')
  await expect(page.locator('[data-grade-preview]')).toContainText('Merit')
  await expect(page.locator('[data-grade-preview]')).toContainText('89.99%')
  await page.getByRole('spinbutton', { name: 'Mark for Networking' }).fill('90')
  await expect(page.locator('[data-grade-preview]')).toContainText('No grade scale covers 90%')
})

for (const width of [390, 1280]) {
  test(`intake calendars navigate to future months and save the range at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.clock.setFixedTime(new Date('2026-12-31T12:00:00Z'))
    let savedIntake
    await page.route('**/api/intakes', async (route) => {
      if (route.request().method() === 'POST') {
        savedIntake = route.request().postDataJSON()
        return route.fulfill({ status: 201, json: { id: 1, ...savedIntake } })
      }
      return route.fulfill({ json: savedIntake ? [{ id: 1, ...savedIntake }] : [] })
    })
    await page.goto('/#intakes')
    await page.getByRole('button', { name: 'New intake' }).first().click()
    const form = page.locator('#intake-form')
    await expect(form.getByRole('textbox', { name: 'Start date' })).toBeEmpty()
    await expect(form.getByRole('textbox', { name: 'End date' })).toBeEmpty()
    await form.locator('[name=name]').fill('January 2027 Batch')

    await form.getByRole('textbox', { name: 'Start date' }).click()
    const calendar = form.getByRole('dialog', { name: 'Choose date' })
    await calendar.getByRole('button', { name: 'Next month' }).click()
    await expect(calendar).toContainText('January 2027')
    await expect(calendar.getByRole('button', { name: 'Next month' })).toBeFocused()
    await calendar.getByRole('button', { name: /^0?1 Jan 2027$/ }).click()

    await form.getByRole('textbox', { name: 'End date' }).click()
    for (let month = 0; month < 9; month++) {
      await calendar.getByRole('button', { name: 'Next month' }).click()
    }
    await expect(calendar).toContainText('September 2027')
    await calendar.getByRole('button', { name: /^30 Sept? 2027$/ }).click()
    await form.getByRole('button', { name: 'Create Intake' }).click()
    await expect.poll(() => savedIntake).toMatchObject({ startDate: '2027-01-01', endDate: '2027-09-30' })
  })
}

test('dashboard uses scoped daily totals and adapts to phone and laptop widths', async ({ page }) => {
  await page.route('**/api/dashboard', (route) =>
    route.fulfill({
      json: {
        totalStudents: 486,
        activeStudents: 425,
        activeEnrollments: 392,
        monthlyRevenue: 8460,
        dueNowAmount: 1265,
        stats: {
          newRegistrationsThisMonth: 24,
          todaysPayments: 290,
          activeCourses: 8,
          upcomingExams: 3,
          currentIntake: { name: 'January 2027 Batch' },
        },
        collectionsHistory: Array.from({ length: 30 }, (_, index) => ({
          date: `2026-12-${String(index + 1).padStart(2, '0')}`,
          amount: index * 10,
        })),
        recentRegistrations: [
          {
            id: 1,
            studentId: 'TC-2026-0486',
            fullName: 'Hodan Ali',
            phone: '063 444 2211',
            registrationDate: '2026-12-28',
            status: 'Active',
          },
          {
            id: 2,
            studentId: 'TC-2026-0485',
            fullName: 'Mohamed Aden',
            phone: '063 444 2212',
            registrationDate: '2026-12-27',
            status: 'Active',
          },
          {
            id: 3,
            studentId: 'TC-2026-0484',
            fullName: 'Ayaan Hassan',
            phone: '063 444 2213',
            registrationDate: '2026-12-26',
            status: 'Active',
          },
        ],
        todaysClasses: [{ id: 1, moduleName: 'A+', timeSlot: '6:30 PM–7:30 PM', room: 'Lab 1' }],
        recentPayments: [
          {
            id: 1,
            studentName: 'Hodan Ali',
            amount: 15,
            receiptNumber: 'TC-001',
            paymentDate: '2026-12-28',
            paymentMethod: 'Zaad',
          },
        ],
      },
    }),
  )
  await page.goto('/#dashboard')
  await expect(page.locator('.collections-bars button')).toHaveCount(30)
  await expect(page.locator('.collections-summary')).toContainText('$4,350.00')
  await page.getByRole('button', { name: '7 days' }).click()
  await expect(page.locator('.collections-bars button')).toHaveCount(7)
  await expect(page.locator('.collections-summary')).toContainText('$1,820.00')
  await page.locator('.collections-bars button').last().focus()
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.collections-day-value')).toContainText('$280.00')
  await page.getByRole('button', { name: '30 days' }).click()
  for (const width of [320, 390, 1280, 1600]) {
    await page.setViewportSize({ width, height: width === 1280 ? 1050 : 900 })
    await expect(page.getByRole('heading', { name: 'Recent registrations' })).toBeVisible()
    const overflow = await page
      .locator('#main-view,.staff-dashboard,.collections-card')
      .evaluateAll((elements) => elements.map((element) => element.scrollWidth - element.clientWidth))
    expect(overflow).toEqual([0, 0, 0])
    if (process.env.CAPTURE_DASHBOARD && (width === 390 || width === 1280))
      await page.screenshot({ path: `/workspace/scratch/tanaad-dashboard-${width}.png` })
  }
})

test('sidebar groups, icon rail and account menu keep navigation accessible', async ({ page }) => {
  const navigation = page.getByRole('navigation', { name: 'Staff navigation' })
  const finance = navigation.getByRole('button', { name: 'Finance' })
  const payments = navigation.getByRole('link', { name: 'Payments Ledger' })
  await expect(finance).toHaveAttribute('aria-expanded', 'false')
  await expect(payments).toBeHidden()
  await finance.click()
  await expect(payments).toBeVisible()
  await finance.click()

  await page.getByRole('button', { name: 'Collapse sidebar' }).click()
  await expect(payments).toBeVisible()
  await payments.click()
  await expect(payments).toHaveAttribute('aria-current', 'page')
  await page.getByRole('button', { name: 'Expand sidebar' }).click()
  await expect(finance).toHaveAttribute('aria-expanded', 'true')
  await page.getByRole('button', { name: 'Account menu' }).click()
  await expect(page.getByRole('menuitem', { name: 'Sign out' })).toBeVisible()
  await page.keyboard.press('Escape')

  await page.setViewportSize({ width: 390, height: 820 })
  await expect(navigation).toBeHidden()
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await expect(payments).toBeVisible()
  if (process.env.CAPTURE_DASHBOARD)
    await page.screenshot({ path: '/workspace/scratch/tanaad-sidebar-390.png' })
  await navigation.getByRole('link', { name: 'Dashboard' }).click()
  await expect(navigation).toBeHidden()
  await expect(page.getByRole('heading', { name: 'College overview' })).toBeVisible()
})

test('payments keeps receipts and monthly balances usable at phone and laptop widths', async ({ page }) => {
  const payment = {
    id: 1,
    studentId: 1,
    studentName: 'Hodan Ali',
    studentCode: 'STU-2026-0001',
    receiptNumber: 'REC-2027-0142',
    courseName: 'Diploma of Information & Communications Technology',
    moduleName: 'A+',
    intakeName: 'January 2027 Batch',
    branchName: 'Main campus',
    feeMonth: '2027-01',
    paymentDate: '2027-01-10T10:00:00Z',
    paymentMethod: 'Zaad',
    recordedBy: 'Test Manager',
    amount: 15,
  }
  await page.clock.setFixedTime(new Date('2027-01-10T12:00:00Z'))
  const ledger = [
    payment,
    {
      ...payment,
      id: 2,
      studentName: 'Hassan Yusuf',
      studentCode: 'STU-2026-0002',
      receiptNumber: 'REC-2027-0141',
      paymentMethod: 'Cash',
      amount: 30,
    },
    {
      ...payment,
      id: 3,
      studentName: 'Fatima Aden',
      studentCode: 'STU-2026-0003',
      receiptNumber: 'REC-2027-0140',
      moduleName: 'Networking',
      paymentMethod: 'E-Dahab',
      amount: 20,
    },
    {
      ...payment,
      id: 4,
      studentName: 'Ayaan Ali',
      studentCode: 'STU-2026-0004',
      receiptNumber: 'REC-2027-0139',
      paymentMethod: 'Cash',
      isVoided: true,
    },
  ]
  await page.route('**/api/payments?**', (route) =>
    route.fulfill({
      json: {
        data: ledger,
        page: 1,
        limit: 25,
        total: ledger.length,
        totalPages: 1,
        summary: { collectedThisMonth: 65, filteredCollected: 65, totalPayments: 4, voidedCount: 1 },
      },
    }),
  )
  await page.route('**/api/payments/receipt/**', (route) => route.fulfill({ json: payment }))
  await page.route('**/api/payments/monthly?**', (route) =>
    route.fulfill({
      json: [
        {
          ...payment,
          enrollmentId: 1,
          totalPaid: 15,
          paymentStatus: 'Partial',
          currentStageLabel: 'A+2',
          currentStageDue: 15,
          months: [{ month: '2027-01', label: 'A+', status: 'Paid', paid: 15, balance: 0 }],
        },
      ],
    }),
  )
  await page.goto('/#payments')
  const receiptLink = page.getByRole('button', { name: payment.receiptNumber, exact: true })
  await expect(receiptLink).toBeVisible()
  await expect(
    page.locator('.financial-table').getByText('Diploma in ICT · A+').first(),
  ).toBeVisible()
  for (const width of [320, 390, 1024, 1280]) {
    await page.setViewportSize({ width, height: 850 })
    await expect(receiptLink).toBeVisible()
    expect(
      await page.locator('#main-view').evaluate((element) => element.scrollWidth - element.clientWidth),
    ).toBe(0)
    if (width === 1280) expect(await page.locator('.financial-table thead').isVisible()).toBe(true)
    if (process.env.CAPTURE_RECORDS && (width === 390 || width === 1280))
      await page.screenshot({
        path: `/workspace/scratch/tanaad-payments-${width}.png`,
        animations: 'disabled',
      })
  }
  await receiptLink.click()
  await expect(page.locator('#receipt-modal')).toBeVisible()
  await expect(page.locator('#rcpt-num')).toHaveText(payment.receiptNumber)
  await expect(page.locator('#rcpt-course')).toHaveText(payment.courseName)
  await page.locator('#receipt-modal').getByRole('button', { name: 'Close' }).click()
  await expect(receiptLink).toBeFocused()
  await expect(page.getByRole('button', { name: 'Actions for REC-2027-0139' })).toHaveCount(0)
  await page.getByRole('button', { name: `Actions for ${payment.receiptNumber}` }).click()
  await expect(page.getByRole('menuitem', { name: 'Void payment' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('tab', { name: 'Monthly tracking' }).click()
  await expect(page.locator('#monthly-results')).toContainText('Hodan Ali')
  await expect(page.locator('#monthly-summary')).toContainText('Fees for Jan 2027')
})

test('attendance roster saves exceptions and the sheet shows the same marks', async ({ page }) => {
  const date = '2027-01-10'
  await page.clock.setFixedTime(new Date(date + 'T12:00:00Z'))
  const section = {
    sectionId: 1,
    sectionName: 'Evening A',
    classTimeLabel: '6:30 PM–7:30 PM',
    courseName: 'Diploma in ICT',
    moduleName: 'A+',
    intakeName: 'January 2027 Batch',
    branchName: 'Main campus',
    studentCount: 2,
  }
  const students = [
    { studentId: 1, studentName: 'Hodan Ali', studentCode: 'TC-0001', enrollmentId: 1 },
    { studentId: 2, studentName: 'Hassan Yusuf', studentCode: 'TC-0002', enrollmentId: 2 },
  ]
  let request
  await page.route('**/api/attendance/sections?**', (route) => route.fulfill({ json: [section] }))
  await page.route('**/api/attendance/grid?**', (route) =>
    route.fulfill({ json: { students, section, records: [] } }),
  )
  await page.route('**/api/attendance/mark', async (route) => {
    request = route.request().postDataJSON()
    return route.fulfill({ json: { message: 'Saved' } })
  })
  await page.setViewportSize({ width: 390, height: 850 })
  await page.goto('/#attendance')
  await expect(page.getByRole('combobox', { name: 'Class section' })).toHaveValue(/6:30 PM/)
  const absent = page
    .getByRole('group', { name: 'Attendance for Hodan Ali' })
    .getByRole('button', { name: 'Absent' })
  await absent.click()
  await expect(absent).toHaveAttribute('aria-pressed', 'true')
  await expect(absent).toBeFocused()
  await expect(page.locator('#attendance-summary')).toContainText('1 absent')
  await page.getByRole('button', { name: 'Save attendance' }).click()
  await expect
    .poll(() => request)
    .toMatchObject({
      date,
      classSectionId: 1,
      marks: [
        { studentId: 1, enrollmentId: 1, status: 'Absent' },
        { studentId: 2, enrollmentId: 2, status: 'Present' },
      ],
    })
  await expect(page.locator('#toast-container')).toContainText('Attendance saved')
  await expect(page.locator('#attendance-unsaved')).toBeEmpty()
  if (process.env.CAPTURE_RECORDS) {
    await expect(page.locator('#toast-container')).not.toContainText('Attendance saved')
    await page.locator('.att-roster-head').evaluate((element) => element.scrollIntoView({ block: 'start' }))
    await page.screenshot({ path: '/workspace/scratch/tanaad-attendance-390.png', animations: 'disabled' })
  }
  await page.getByRole('button', { name: 'Attendance sheet' }).click()
  await expect(page.getByRole('button', { name: /Hodan Ali, 10 Jan 2027, Absent/ })).toBeVisible()
  await page.setViewportSize({ width: 1280, height: 850 })
  expect(
    await page.locator('.att-wrap').evaluate((element) => element.scrollWidth - element.clientWidth),
  ).toBe(0)
  if (process.env.CAPTURE_RECORDS)
    await page.screenshot({ path: '/workspace/scratch/tanaad-attendance-1280.png', animations: 'disabled' })
})

test('monthly student fees separate paid months from current and future balances', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-10T12:00:00Z'))
  await page.route('**/api/students/1/profile', (route) =>
    route.fulfill({
      json: {
        student: { id: 1, fullName: 'Hodan Ali', studentId: 'STU-2026-0001', status: 'Active' },
        financialSummary: { totalPaid: 120, dueNowAmount: 120 },
        enrollments: [
          {
            id: 9,
            status: 'Active',
            courseName: 'Diploma in ICT',
            monthlyLedger: {
              months: [
                { month: '2026-12', label: 'Month 1', expected: 120, paid: 120, balance: 0, status: 'Paid' },
                {
                  month: '2027-01',
                  label: 'Month 2',
                  expected: 120,
                  paid: 0,
                  balance: 120,
                  status: 'Missing',
                },
                {
                  month: '2027-02',
                  label: 'Month 3',
                  expected: 75,
                  paid: 0,
                  balance: 75,
                  status: 'Upcoming',
                },
              ],
            },
          },
        ],
      },
    }),
  )
  const student = page.locator('.directory-row').first()
  await expect(student).toContainText('Fees due')
  await expect(student).not.toContainText('$120.00')
  await page.setViewportSize({ width: 390, height: 850 })
  await page.getByRole('button', { name: 'Monthly fees for Hodan Ali' }).click()
  await expect(page.getByRole('heading', { name: 'Monthly fees' })).toBeFocused()
  const calculation = page.getByLabel('Balance calculation')
  await expect(calculation).toHaveText(
    /Fees through Jan 2027\s*\$240\.00\s*−\s*Applied to those fees\s*\$120\.00\s*=\s*Due now\s*\$120\.00/,
  )
  const ledger = page.locator('.profile-fee-months')
  await expect(ledger.getByText('Dec 2026', { exact: true })).toBeVisible()
  await expect(ledger.getByText('Upcoming', { exact: true })).toBeVisible()
  await expect(ledger.getByText('$75.00').first()).toBeVisible()
  expect(
    await page.locator('.fk-modal-body').evaluate((element) => element.scrollWidth - element.clientWidth),
  ).toBe(0)
  if (process.env.CAPTURE_RECORDS)
    await page.screenshot({
      path: '/workspace/scratch/tanaad-student-monthly-fees.png',
      animations: 'disabled',
    })
})

test('staff can record a voucher for January without applying it to December', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-12T12:00:00Z'))
  const months = [
    { month: '2026-12', label: 'A+', expected: 15, paid: 0, balance: 15, status: 'Missing' },
    { month: '2027-01', label: 'A+2', expected: 15, paid: 0, balance: 15, status: 'Missing' },
  ]
  await page.route('**/api/payments/monthly?**', (route) =>
    route.fulfill({
      json: [{ enrollmentId: 9, studentName: 'Hodan Ali', courseName: 'Diploma in ICT', months }],
    }),
  )
  await page.route('**/api/payments/enrollment/9/balance', (route) =>
    route.fulfill({
      json: { monthlyLedger: { dueNowAmount: 30, months } },
    }),
  )
  let request
  await page.route('**/api/payments', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    request = route.request().postDataJSON()
    return route.fulfill({ status: 201, json: { message: 'Recorded' } })
  })
  await page.goto('/#payments')
  await page.getByRole('tab', { name: 'Monthly tracking' }).click()
  const record = page.getByRole('button', { name: 'Record', exact: true })
  await record.click()
  const form = page.locator('#payment-form')
  await expect(form.getByLabel('Pay for month')).toHaveValue('2027-01')
  await expect(form.getByRole('combobox', { name: 'Student' })).toHaveValue('Hodan Ali')
  await form.getByRole('button', { name: 'Cancel' }).click()
  await expect(form).toBeHidden()
  await page.setViewportSize({ width: 390, height: 850 })
  await record.click()
  await expect(form.getByLabel('Pay for month')).toHaveValue('2027-01')
  expect(
    await page.locator('.fk-modal-body').evaluate((element) => element.scrollWidth - element.clientWidth),
  ).toBe(0)
  await form.getByRole('button', { name: 'Pay month balance $15.00' }).click()
  await form.locator('[name="notes"]').fill('Voucher 042')
  await form.getByRole('button', { name: 'Record Payment' }).click()
  await expect
    .poll(() => request)
    .toMatchObject({
      feeMonth: '2027-01',
      applyToFeeMonth: true,
      amount: 15,
      notes: 'Voucher 042',
    })
})

test('bulk upload accepts the sheet columns and short diploma module names', async ({ page }) => {
  await page.route('**/api/courses?includeInactive=true', (route) =>
    route.fulfill({
      json: [{
        id: 1,
        name: 'Diploma in ICT',
        modules: [
          { id: 11, name: 'A+' },
          { id: 12, name: 'A+2' },
          { id: 14, name: 'Web Design' },
          { id: 16, name: 'Networking' },
          { id: 17, name: 'Database' },
        ],
      }],
    }),
  )
  await page.route('**/api/intakes', (route) =>
    route.fulfill({ json: [{ id: 3, name: 'January Batch', startDate: '2027-01-02', registrationOpen: true }] }),
  )
  await page.route('**/api/branches', (route) =>
    route.fulfill({ json: [{ id: 4, name: 'Tanaad Campus One' }] }),
  )
  await page.route('**/api/timetable/slots', (route) =>
    route.fulfill({
      json: ['08:00', '10:00', '14:00', '16:00'].map((startTime, index) => ({ id: index + 1, startTime })),
    }),
  )
  const requests = []
  await page.route('**/api/students/bulk-import', (route) => {
    const request = route.request().postDataJSON()
    requests.push(request)
    return route.fulfill({ json: { created: request.rows.length, results: [] } })
  })
  await page.goto('/#students')
  await page.getByRole('button', { name: 'Bulk upload', exact: true }).click()
  await page.getByLabel('CSV file').setInputFiles({
    name: 'students.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from([
      'ID,Name,Phone,Time,Course,Amount,Balance,Date',
      '26-101,Hassan Test Ali,0634000010,08:00 AM,A+,$15,$1,2027-01-01',
      '26-102,Fatima Test Omar,0634000010,10:00 AM,Web Desing,$15,$10,2027-01-01',
      '26-103,Bilal Test Jama,0634000020,02:00 PM,Networking,$15,$30,2027-01-02',
      '26-104,Amina Test Nur,0634000030,04:00 PM,Database,$15,$0,2027-01-02',
      '26-105,Omar Test Aden,0634000040,08:00 AM,A+2,$15,$0,2027-01-02',
      '26-106,Ibrahim Test Ali,0634000050,08:00 AM,A+ Month 1,$15,$0,2027-01-02',
      '26-107,Maryan Test Aden,0634000060,10:00 AM,A+ Month 2,$15,$0,2027-01-02',
    ].join('\n')),
  })
  await expect(page.getByText('26-103', { exact: true })).toBeVisible()
  await expect(page.getByText('$30', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Import 7 students' }).click()
  await expect(page.getByRole('heading', { name: 'Bulk upload result' })).toBeVisible()
  expect(requests.map((request) => request.moduleId)).toEqual([11, 14, 16, 17, 12, 12])
  expect(requests[0].rows.map((row) => row.rowIndex)).toEqual([2, 7])
  expect(requests[0]).toMatchObject({
    matchByName: true,
    startDate: '2027-01-02',
  })
  expect(requests[0].rows[0]).toMatchObject({ gender: '', firstPayment: 15, paymentDate: '2027-01-01' })
  expect(requests[2].timeSlotId).toBe(3)
  expect(requests[2].rows[0]).not.toHaveProperty('sheetBalance')
})
