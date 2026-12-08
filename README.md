# Pooja Shah — Terminal Portfolio

A personal portfolio site that looks and feels like a terminal instead of a traditional website. Built with Next.js (App Router), TypeScript, and Tailwind CSS — no extra runtime packages.

## The idea

The whole site is styled as a shell session: dark background, monospace font (Geist Mono), green for the prompt and primary accents, purple for highlights. Navigation links are shell commands (`cd /about-me`, `ls /projects`), page content is framed as command output (`whoami`, `cat bio.txt`, `ls skills/`), and the landing page greets you with a typing animation and an interactive mini terminal you can actually type commands into.

## Getting started

Prerequisites: **Node.js ≥ 20.9** (Next 16's minimum) and Docker. The site's data (bookings, contact submissions, availability) lives in PostgreSQL, accessed through Prisma. A fresh clone needs its database set up before first run:

```bash
npm install                 # also generates the Prisma client (postinstall — works before .env exists)
cp .env.example .env        # DATABASE_URL points at the local Docker Postgres
docker compose up -d        # starts Postgres 18 on localhost:5433 (first run initializes it)
npm run db:migrate          # prisma migrate deploy — replays the checked-in migrations
npm run db:seed             # optional: example data across every model (see "Seed data")
npm run dev
```

To verify the setup before opening the site: `npx prisma migrate status` should print "Database schema is up to date!", `curl localhost:3000/api/bookings` should return a JSON list (empty `[]` or seeded slots), and the scheduler at `/meet` should render without a database error. To stop, `docker compose down` — the volume keeps all records for the next `up`.

The checked-in migrations (`prisma/migrations/`) build the full schema from an empty database on their own — verified by replaying them against a virgin database and diffing the result against `prisma/schema.prisma` ("No difference detected"). No manual SQL or repair steps are ever needed.

Prefer to run everything in Docker instead of a local Postgres + dev server? The compose file brings up the whole stack — PostgreSQL, a one-shot migration, and the Next.js app in production mode:

```bash
docker compose up --build   # app on http://localhost:3001, db on localhost:5433
```

The `db` service reuses the same project volume (`my-portfolio_portfolio_pgdata`), so data written through the dev server and the containerized app is one and the same, and it survives `docker compose down`/`up` cycles. Clones in other directories are fully isolated: each compose project gets its own `db` container and its own `<project>_portfolio_pgdata` volume, so a test clone can never touch another clone's data.

### Environment variables and local URLs

The only required environment variable is `DATABASE_URL` — the PostgreSQL connection string read by `prisma7.config.ts` (CLI/migrations) and `lib/prisma.ts` (the app). `.env.example` carries the safe local value:

| Variable | Purpose | Safe local value |
| --- | --- | --- |
| `DATABASE_URL` | PostgreSQL connection string (app + Prisma CLI) | `postgresql://portfolio:portfolio@localhost:5433/portfolio?schema=public` |
| `RESEND_API_KEY` | Booking emails (confirmation + "resend my code") via [Resend](https://resend.com). Optional — without it bookings still work and emails are skipped with a log line | create a free API key at resend.com |
| `EMAIL_FROM` | From-address for those emails | `onboarding@resend.dev` (Resend's test sender — only delivers to your own Resend account email; verify a domain to email real visitors) |

Its `portfolio:portfolio` credentials and `portfolio` database name must match the `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` values in `docker-compose.yml`; `5433` is the host port published there. Inside the compose stack the app instead connects to `postgresql://portfolio:portfolio@db:5432/portfolio` — the service hostname `db` on Postgres's internal port — which is why no `.env` is needed in containers.

Local access points:

| What | URL |
| --- | --- |
| Dev server (`npm run dev`) | http://localhost:3000 |
| Production build (`npm run start`) | http://localhost:3000 |
| Containerized app (`docker compose up`) | http://localhost:3001 |
| PostgreSQL (host tools, e.g. psql/TablePlus) | `localhost:5433` |

### Seed data

`npm run db:seed` fills every model with working examples so no page starts empty:

- **2 visitors** — Ada books coffee chats, Grace uses the contact form
- **2 bookings** under Ada (one `confirmed`, one `requested`, both in the future so they show on `/meet`)
- **3 questions** attached to Ada's confirmed booking
- **2 contact submissions** under Grace (one `new`, one `responded`)
- **1 blocked day** the scheduler greys out

The seed is safe to re-run: it resets only rows marked with `@example.dev` emails (and the blocked day it owns), never real visitor data.

Open [http://localhost:3000](http://localhost:3000).

For a production build:

```bash
npm run build
npm run start
```

## Pages / routes

| Route | What you see |
| --- | --- |
| `/` | Typing animation (`> Hi, I'm Pooja Shah`) with a blinking caret, tagline, and an interactive mini terminal |
| `/about-me` | Bio, education, experience, and skills rendered as terminal command output, with a skills venn diagram |
| `/projects` | Project list styled like `ls projects/`, loaded from `data/projects.json` |
| `/projects/[slug]` | Dynamically routed project detail pages |
| `/blogs` | Public blog list — loaded in the browser from `GET /api/blogs`, each post links to its own page |
| `/blogs/[id]` | Dynamically routed blog post detail page (also reachable at `/blog-posts/[id]`) |
| `/meet` | Coffee-chat scheduler — pick an open slot, book a 15-minute call, get a code to reschedule or cancel; includes a private question notepad |
| `/contact-me` | Contact form (client component) that sends the message as JSON to `POST /api/contact` |
| `/contact-me-server-form` | Server-rendered contact form (works without JavaScript) that saves through the same PostgreSQL storage |
| `/admin/blogs` | Blog management — create, edit, and remove posts (full CRUD) |
| `/admin/projects` | Project management — create, edit, and remove projects (full CRUD) |
| `/admin/contacts` | Contact inbox — read submissions, mark them responded, remove them |
| `/admin/meetings` | Meeting requests — confirm, decline, remove, and block/unblock calendar days |

The mini terminal on the landing page supports: `help`, `about`, `projects`, `blogs`, `contact`, `meet`, `cal` (lists live open slots), `cv`, `email`, `whoami`, `clear` — anything else returns `command not found`.

## API

Every object is served over an API with full CRUD. Bookings, contact submissions, and availability are backed by PostgreSQL through Prisma; blogs, projects, and request logs remain file-backed.

| Endpoint | Methods | Storage |
| --- | --- | --- |
| `/api/projects` | GET, POST | `data/projects.json` |
| `/api/projects/[slug]` | GET, PUT, DELETE | `data/projects.json` |
| `/api/blogs` | GET, POST | `data/blogs.json` |
| `/api/blogs/[id]` | GET, PUT, DELETE | `data/blogs.json` |
| `/api/contact` (alias `/api/contacts`) | GET, POST | PostgreSQL (`Submission`) — public list omits visitor identity; `?view=host` returns full records |
| `/api/contact/[id]` | GET, PUT, DELETE | PostgreSQL (`Submission`) |
| `/api/bookings` | GET, POST | PostgreSQL (`Booking`) — public list returns only slot/status; `?view=host` returns full records |
| `/api/bookings/[id]` | PUT, DELETE | PostgreSQL (`Booking`) — changes need the booking code |
| `/api/availability` | GET, POST, DELETE | PostgreSQL (`BlockedDay`) |
| `/api/availability/[date]` | PUT | PostgreSQL (`BlockedDay`) |
| `/api/logs` | GET | `data/logs.json` |

Validation lives in the route handlers (required fields, length caps, email format, ISO datetimes, duplicate-slot protection). Invalid requests get a 400 with a plain-text explanation; unknown ids get a 404; a booking code mismatch gets a 403.

## Server logs

Every API request is logged with timestamp, method, path, status, and duration:

- to **stdout** (`[api] 2026-... GET /api/blogs -> 200 (1ms)`) — visible in the dev terminal and in Vercel's runtime logs,
- and appended as JSON lines to `data/logs.json`, which `GET /api/logs` returns.

## The coffee-chat scheduler

`/meet` turns "contact me" into "book time with me":

1. **Pick a time** — the page renders the next open weekday slots (12:30 / 17:30 PT), skipping booked slots and days blocked in `/admin/meetings`.
2. **Book** — the form posts to `POST /api/bookings`; the visitor gets a 6-character booking code and can download a `.ics` calendar invite.
3. **Reschedule or cancel** — `PUT`/`DELETE /api/bookings/[id]` require the booking code, so no account is needed.
4. **Admin side** — `/admin/meetings` confirms, declines, or removes requests and manages blocked days (vacations, finals) via `/api/availability`.

The visitor's question notepad is the one piece that intentionally uses **localStorage** instead of the backend: it's private, per-browser scratch space (`lib/notepad.ts` handles all reads/writes with validation against corrupt data). Open questions are prefilled into the booking form, so they arrive with the meeting request.

## Componentization

Shared pieces live in `components/` and `lib/`:

- `slot-list.tsx` — the open-slot grid, reused by the booking flow and the reschedule panel
- `status-banner.tsx` — success/error banner used by every form and admin page
- `cmd.tsx`, `nav.tsx`, `mini-terminal.tsx`, `venn-diagram.tsx`, `about-tabs.tsx`
- `blog-list.tsx`, `blog-manager.tsx`, `project-manager.tsx`, `contact-inbox.tsx`, `meeting-manager.tsx`, `meet-scheduler.tsx`, `meet-notepad.tsx`
- storage helpers isolated per object in `lib/` (`projects.ts`, `blogs.ts`, `submissions.ts`, `bookings.ts`, `availability.ts`, `logger.ts`), browser storage in `lib/notepad.ts`, shared slot generation in `lib/slots.ts`, calendar export in `lib/calendar-ics.ts`, shared form styles in `lib/ui.ts`

## Publishing content

Blog posts and projects are public content, so they live in the repo. After publishing locally, push them live:

```bash
./publish    # commits data/blogs.json and pushes — Vercel auto-deploys
```

## How the contact form works, step by step

From the browser to `data/submissions.json`:

1. **Submit** — on `/contact-me-server-form`, pressing "send message" posts the `<form>` to a Next.js **Server Action** (`actions/submit-contact.ts`, marked with `'use server'`). The form works even with JavaScript disabled (progressive enhancement).
2. **Read** — the action receives the fields as `FormData` and pulls out `name`, `email`, and `message`.
3. **Validate (server-side)** — if any field is empty or the email is malformed, the action redirects back with `?error=required` or `?error=email`.
4. **Write** — on success, `appendSubmission()` in `lib/submissions.ts` upserts the visitor by lowercased email and inserts the submission row through Prisma, in one transaction.
5. **Confirm** — the action redirects to `?submitted=1` and the page shows a green success banner.

The API-backed form at `/contact-me` does the same through `POST /api/contact` from a client component.

## Data storage

Bookings, questions, contact submissions, and blocked days are stored in PostgreSQL through Prisma (see `prisma/schema.prisma`). Each visitor record is shared between the booking and contact flows, matched by lowercased email. Deployments that need a real database set `DATABASE_URL` accordingly — on Vercel, point it at a hosted Postgres (e.g. Neon or Supabase) and run `prisma migrate deploy` once against it.

The request logger (`lib/logger.ts`) is the only thing still writing to the server filesystem; it appends one-line JSON entries per request and degrades gracefully on read-only serverless filesystems.

## License

[MIT](LICENSE)
