# Tanaad College Management System

> **Center of Leading IT & Technology**
> College management & student information system for Tanaad Computer Science College.

## Tech stack

- **Backend:** ASP.NET Core Web API (.NET 10 / C#), EF Core + Npgsql
- **Database:** PostgreSQL
- **Auth:** JWT bearer tokens, `Admin` / `Staff` roles, PBKDF2 password hashing,
  login rate limiting, and session revocation (logout, password change, admin
  reset, role change and deactivation all invalidate old tokens immediately)
- **Frontend:** single-page dashboard (React 19, TypeScript, Radix UI and Tailwind CSS) served
  by the same container as the API — one deployable unit

## Modules

- **Dashboard** — live KPIs, today's classes (Somalia time), recent payments
  and registrations
- **Students** — registration with permanent `TC-000XXX` IDs, search/filter,
  360° profile (enrollments, payments, results, certificates). Students with
  history cannot be deleted; set them Inactive instead.
- **Enrollments** — fees/discount/certificate fee, duplicate-enrollment and
  capacity checks, section assignment with student-conflict detection,
  status lifecycle (Active / Suspended / Completed / Dropped)
- **Class sections & timetable** — weekly schedules with room, instructor,
  same-section and student conflict detection (intake date ranges respected),
  parallel classes supported
- **Courses & curricula** — categories, courses and modules. Categories with
  `HasExams = false` (Advanced Courses) can never have exams.
- **Intakes** — monthly batches, auto-seeded for the current month and the
  next 11 months; registration open/closed
- **Payments ledger** — append-only; overpayment rejected; idempotent
  recording (double-submit safe); receipts `REC-YYYY-XXXXX` with stored
  previous/remaining balances; admin void with reason (voided payments never
  count toward balances); printable branded receipts
- **Exams & grading** — scheduling per course/module/intake, single and bulk
  marks entry, percentage/grade/pass calculation from configurable grade
  scales, regrading when max/pass marks change
- **Certificates** — issued only for Completed enrollments with zero balance
  and all exams passed; classification computed from average percentage;
  `TC-CERT-YYYY-XXXXX` numbering; verify by number; admin revoke with reason;
  printable certificate
- **Rooms & faculty** — rooms, instructors and time slots
- **Reports** — revenue by course/intake, outstanding student balances, exam
  performance, room utilization, instructor schedules (all live data)
- **Users & settings** — admin user management, password reset, grade scales,
  fee structures, change password

### Roles

- **Staff:** day-to-day work — students, enrollments, payments, marks entry,
  all reads.
- **Admin:** everything Staff can do, plus setup data (courses, intakes,
  rooms, instructors, sections, schedules, exams), deletes, payment voids,
  certificate issue/revoke, users and settings.

## Configuration

All secrets come from environment variables — never commit them.

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | PostgreSQL URI (`postgres://user:pass@host:5432/db?sslmode=require`) or Npgsql keyword string |
| `JWT_SECRET` | yes | JWT signing secret, at least 32 characters |
| `ADMIN_INITIAL_PASSWORD` | first seed | Initial `admin` password, at least 12 characters |
| `STAFF_INITIAL_PASSWORD` | first seed | Initial `staff` password, at least 12 characters, different from admin |
| `DATABASE_SSL` | no | `disable` or `require` to override SSL detection |
| `PORT` | no | HTTP port (default 5000) |

On first start the database is created and seeded (roles, admin/staff users,
time slots, rooms, instructors, categories, courses/modules, monthly
intakes, grade scales, BCA fee structure). Seeding is idempotent — a
partially seeded database is completed on the next start, and schema
upgrades for existing databases are applied automatically.

**Change both initial passwords immediately after first login**
(Settings → Change Password; admins can reset the staff password under
Users & Roles).

## Local development

Requires the .NET 10 SDK and PostgreSQL (or Docker).

```bash
# Option A: Docker Compose (app + PostgreSQL + Caddy HTTPS)
cp .env.example .env   # fill in DOMAIN, POSTGRES_PASSWORD, JWT_SECRET,
                       # ADMIN_INITIAL_PASSWORD, STAFF_INITIAL_PASSWORD
docker compose up -d --build

# Option B: run the API directly against a local PostgreSQL
export DATABASE_URL="postgres://postgres:postgres@localhost:5432/tanaad?sslmode=disable"
export JWT_SECRET="a-long-random-secret-at-least-32-chars"
export ADMIN_INITIAL_PASSWORD="choose-a-strong-password"
export STAFF_INITIAL_PASSWORD="choose-a-different-password"
dotnet run --project backend/TanaadCollege.Api
# open http://localhost:5000
```

## Tests

```bash
dotnet test backend/TanaadCollege.Tests/TanaadCollege.Tests.csproj
```

The suite runs against a temporary SQLite database (no PostgreSQL needed)
and covers scheduling conflicts, the fee ledger (overpayment, idempotency,
voids, running balances), exam grading rules, password hashing and
idempotent seeding.

## Deployment

See [DEPLOYMENT.md](DEPLOYMENT.md) for hosting options and the
Docker Compose / VM setup, including nightly backups (`backup.sh`).

## Frontend development

From the repository root with Node 24, run `npm ci` and `npm run build`.
The ASP.NET app serves the checked-in Vite output under `wwwroot/ui`.
Run `npm run watch` for component work and run the build again before committing
to refresh asset versions in index.html. Keep the generated output with its sources.
The entry point is `frontend/main.tsx`. `Shell.tsx` contains navigation and layout,
`navigation.tsx` maps routes to feature components, and `session.tsx` handles API
authentication. The build checks TypeScript, compiles Tailwind and Vite, and
updates cache versions in `wwwroot/index.html`. Hosting requires no Node server.

Run `npx playwright install chromium` and `npm test` for the responsive layout
checks. Alternatively set CHROMIUM_PATH to an existing Chromium executable.
The suite uses Python 3 to serve static assets and runs with fixture data.
