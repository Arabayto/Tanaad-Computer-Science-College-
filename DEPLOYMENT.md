# Tanaad College — hosting decision (checked 14 Dec 2026)

## What the code needs
ASP.NET Core (.NET 10) Web API + static frontend in `wwwroot`, EF Core + Npgsql
(PostgreSQL only), JWT auth, `Dockerfile` present, binds `0.0.0.0:$PORT`,
reads `DATABASE_URL` + `JWT_SECRET`. One container serves UI + API.
No uploads, no websockets, no background jobs. ~512 MB RAM is enough.

Cloudflare Pages/D1/Workers cannot run this: Pages is static, D1 is SQLite
behind Workers, ASP.NET Core needs a real server/container. Cloudflare
Containers require the $5 Workers Paid plan and the included allowance
(375 vCPU-min, 25 GiB-hours/mo) is far below an always-on container.
Use Cloudflare for DNS + Tunnel + R2 backups instead — all free.

## Sleep types (this is the whole game)
- **Manual power-off** (worst): Aiven free Postgres, Supabase free pause.
  Site stays down until a human clicks resume. AVOID.
- **Auto-wake**: Neon (5 min idle, wakes in ~hundreds of ms), Layerbase
  (15 min idle, wakes 1–5 s, archives after 14 idle days, keep-alive pings
  banned — must sleep 25% of the week). Users barely notice Neon.
- **Truly always-on**: Northflank Sandbox, Oracle Always Free VM,
  self-hosted Postgres. This is what we want.

## Option A — Northflank Sandbox (easiest, always-on, $0)
Free Sandbox: 2 services, 2 jobs, 1 database, up to $20/mo of resources,
"always on, no sleeping", custom domain + SSL. Valid payment method required.
Sizing that fits the $20: app nf-compute-20 (0.2 vCPU/512 MB, ~$5.41/mo)
+ Postgres nf-compute-20 (0.2/512 MB, ~$5.41) + 5 GB disk (~$0.58)
+ egress $0.06/GB ≈ **$11–12/mo of the $20 credit**.
Steps: connect GitHub repo → service from Dockerfile → add Postgres addon →
set env `DATABASE_URL` (addon internal URL) + `JWT_SECRET` → add domain.
Caveats: Sandbox terms say not-for-production; Northflank had an Oct 2026
breach where stored secrets were decrypted — use unique secrets, keep
off-platform backups, be ready to move. Free terms can change.

## Option B — Oracle Cloud Always Free VM (most resources, $0, you maintain it)
Ampere A1: 2 OCPU / 12 GB total (halved from 4/24 in June 2026), 200 GB disk,
10 TB egress, no expiry. Card required for signup; A1 capacity often
unavailable in busy regions; Oracle may reclaim instances idle (<20% CPU,
memory, network) for 7 days. Pick home region carefully (cannot change):
Frankfurt or Johannesburg/Dubai for Somalia latency vs capacity.
Run the included stack:
  cp .env.example .env   # fill DOMAIN, POSTGRES_PASSWORD, JWT_SECRET
  docker compose up -d --build
Point DNS A record at the VM, open ports 80/443 in OCI security list + host
firewall. Caddy gets HTTPS automatically. Add backup.sh to cron and sync
backups to Cloudflare R2 (10 GB free). .NET 10 images are multi-arch, so
the existing Dockerfile builds on ARM unchanged.

## Option C — No-card fallback
MonsterASP.NET free: .NET 10 + 1 GB PostgreSQL, 256 MB RAM, EU, no card,
no custom domain, app sleeps after 3 h idle (first hit wakes in seconds),
archived after 6 months unused. Or app on Render/Koyeb free (sleeps
15 min / 1 h) + Neon free Postgres. Demo-grade only.

## Rejected
Render free (sleeps 15 min, ~1 min wake; free Postgres expires in 30 days),
Aiven free (powers off when idle, manual restart), Supabase free (pauses
after ~1 week, manual resume), Layerbase free (must sleep, archives),
Koyeb free (sleeps 1 h; new accounts pushed to $29 Pro), Back4app free
(256 MB, ~60 min container lifetime), Google e2-micro (1 GB, US-only,
public IPv4 now ~$3.65/mo, 1 GB egress), Cloud Run free (scale-to-zero
cold starts; min-instance ~$9.63/mo).

## Paid reality check
If the college depends on this daily: MonsterASP Premium from ~$1.95/mo
(billed yearly; AlwaysRunning, custom domain, daily backups) or a Hetzner
VPS ~€3.79–4.50/mo running this same docker-compose. Either removes every
free-tier sleep/reclaim/terms risk for less than the $5 Cloudflare plan.

## Fixes applied in this copy (required before any deploy)
1. JWT bug: Program.cs validated tokens with `JWT_SECRET` env var but
   AuthController signed with the appsettings secret — login tokens would
   be rejected whenever JWT_SECRET differed. Both now use JWT_SECRET first,
   and the hardcoded fallback secret is removed (app refuses to start
   without JWT_SECRET — set it everywhere, including local dev).
2. `ConvertDatabaseUrl` forced SSL on every connection, which breaks
   internal Postgres (Docker Compose / Northflank addon). It now honours
   `sslmode=` in the URL, `DATABASE_SSL=disable|require`, and defaults to
   no-SSL for internal hostnames. Passwords containing `:` also parse now.

## Security fixes added for the Oracle deployment copy
- Initial admin/staff passwords now come from `ADMIN_INITIAL_PASSWORD` and
  `STAFF_INITIAL_PASSWORD`; there are no seeded password literals.
- `DATABASE_URL` and `JWT_SECRET` are environment-only. The copied
  `appsettings.json` no longer contains a connection string or JWT secret.
  The original repository history still contains old secrets, so rotate them
  there and purge the history before sharing that repo again.
- Passwords now use salted PBKDF2-SHA256 (600,000 iterations). Existing
  legacy SHA-256 hashes are upgraded after a successful login.
- `/api/health` reports only healthy/unhealthy, with no record counts.
- The AllowAll CORS policy was removed because the frontend is same-origin.

## Still to fix before real student/finance data
- No EF migrations (EnsureCreated only): future schema changes won't apply
  to an existing database. Add migrations before launch.
- Schedule `backup.sh` with cron, sync backups off the VM (for example to
  Cloudflare R2), and test a restore.
