# Kesatria Academy LMS

Server-rendered Learning Management System (LMS) for [Kesatria Academy](https://kesatriaacademy.com): programs, syllabuses, weeks & sessions, learning materials, quizzes (including voice-note support), assignments, attendance, student & mentor logbooks, certificates, portfolios, payments with installments & vouchers, automated Google Drive backups, and the public marketing site — in one NestJS application.

| Layer | Technology |
|---|---|
| Backend | NestJS 11, TypeScript 5, Express |
| Views & Client | Handlebars (`express-handlebars`), Tailwind CSS 3, Alpine.js, Editor.js, Quill 2 |
| Database | PostgreSQL, TypeORM 0.3 (`synchronize: false` by default; schema managed via migrations) |
| Auth & Security | `express-session` in PostgreSQL (`web_sessions`), Passport (Local & Google OAuth 2.0), bcrypt, Origin/Referer CSRF check |
| Integrations | Xendit (payments & installments), Nodemailer (SMTP), LibreOffice (PPTX → PDF), Playwright Chromium (PDF certificates), Google Drive API (slides & automated backups) |
| i18n | `nestjs-i18n` via `lang` cookie (`en` fallback, `id`, `ja`) |

## Contents

- [Features and roles](#features-and-roles)
- [Prerequisites](#prerequisites)
- [Quick start](#quick-start)
- [Environment variables](#environment-variables)
- [Database, migrations, and seeds](#database-migrations-and-seeds)
- [Running and deployment](#running-and-deployment)
- [Project structure](#project-structure)
- [Testing and quality gates](#testing-and-quality-gates)

## Features and roles

Three roles enforced via `@Roles()` / `@DenyRoles()` metadata and the global `RolesGuard`:

| Role | Responsibilities |
|---|---|
| `super_admin` | Full back-office control: users, programs, approvals, payment & installment verification, payment settings, vouchers (with quota), maintenance mode, DB/public backups, and marketing CMS (about, vision, mission, values, team, partners, gallery, FAQ, social links). |
| `admin` | Mentor role. Manages assigned programs, weeks/sessions or flat syllabuses, materials, quizzes, assignments, grading, attendance, and mentor logbooks. |
| `user` | Student role. Enrolls in free or paid programs, pays in full or monthly installments, completes sessions/syllabuses, quizzes, assignments, attendance, logbooks, builds portfolios, and downloads certificates & invoices. |

## Prerequisites

- **Node.js >= 24** and npm (matches `package.json` `engines` and `Dockerfile` `node:24-bookworm-slim`).
- **PostgreSQL 14+** (verified with PostgreSQL 16/17) with the `uuid-ossp` extension available.
- **LibreOffice** (optional locally; required for PPT/PPTX → PDF material conversion, configured via `LIBREOFFICE_PATH`).
- **Playwright Chromium** (optional locally; used for rendering PDF certificates).
- **Xendit, Google OAuth/Drive, and SMTP credentials** (optional to boot locally, required for payment checkout, Google login/backups, and transactional emails).

## Quick start

```bash
npm ci
cp .env.example .env         # configure database & app secrets (see below)
# restore an existing schema dump into your local PostgreSQL database first
npm run migration:run        # builds the project and applies pending migrations
npm run seed                 # optional (dev): default accounts + sample program
npm run seed:content         # optional (dev): public marketing content
npm run start:dev
```

Open `http://localhost:3069` (or `PORT` from `.env`; falls back to `3000`). Swagger API docs are served at `/api-docs` and health checks at `/healthz`.

## Environment variables

Copy `.env.example` to `.env`. Key groups configured in `.env.example`:

| Variable / Group | Purpose |
|---|---|
| `PORT`, `APP_URL`, `APP_URL_LMS` | HTTP listen port (`3069` default in `.env.example`) and base URLs for email links |
| `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_NAME` | PostgreSQL connection shared by TypeORM runtime, TypeORM CLI, and `connect-pg-simple` session store |
| `DB_POOL_MAX`, `DB_POOL_MIN`, `SESSION_DB_POOL_MAX` | Per-instance PostgreSQL connection pool sizing |
| `SESSION_SECRET`, `TRUST_PROXY_HOPS` | Session signing secret (**required in production**) and reverse-proxy hop count (`1` for host Nginx → PM2, `2` for host Nginx → Docker Nginx → App) |
| `ENABLE_CRON` | Set `true` on **only one** app instance so scheduled jobs (installment reminders, backups, activity tasks) do not run in duplicate across replicas |
| `XENDIT_SECRET_KEY`, `XENDIT_CALLBACK_TOKEN` | Xendit invoice creation and webhook callback token verification |
| `GOOGLE_OAUTH_*`, `GOOGLE_SERVICE_ACCOUNT_*`, `GOOGLE_LOGIN_CALLBACK_URL` | Google OAuth 2.0 login and Google Drive/Slides integration |
| `MAIL_HOST`, `MAIL_PORT`, `MAIL_SECURE`, `MAIL_USER`, `MAIL_PASSWORD`, `MAIL_FROM`, `MAIL_FROM_NAME` | Transactional emails (verification, password reset, installment reminders) |
| `LIBREOFFICE_PATH`, `LIBREOFFICE_TEMP_DIR` | LibreOffice binary (`soffice`) and temp directory for slide conversion |
| `DB_BACKUP_*`, `GOOGLE_DRIVE_BACKUP_FOLDER_ID`, `PG_DUMP_PATH` | Scheduled/manual PostgreSQL `.sql.gz` backups uploaded to Google Drive |
| `PUBLIC_BACKUP_*`, `GOOGLE_DRIVE_PUBLIC_BACKUP_FOLDER_ID` | Scheduled/manual `./public` `.tar.gz` media backups uploaded to a separate Google Drive folder |
| `APP_REPLICAS`, `APP_HEAP_MB`, `HTTP_BIND`, `HTTP_PORT`, `PG_CLIENT_VERSION` | Production Docker Compose scaling, resource limits, and `pg_dump` client version |

> **Note:** The public contact form (`src/contact/contact.service.ts`) reads `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASS`, and `CONTACT_EMAIL`. Add those keys to `.env` if enabling contact form email delivery.

## Database, migrations, and seeds

### Schema and migrations

`src/data-source.ts` loads compiled entities from `dist/entities/*.entity.js` and top-level migrations from `dist/database/migrations/*.js`. Historical migrations that transformed the legacy schema live in `src/database/migrations/_archive/` and are intentionally excluded from automatic runs — see [`src/database/migrations/_archive/README.md`](src/database/migrations/_archive/README.md) for full context.

> **Important for fresh environments:** Because earlier schema-creation migrations were archived after database consolidation, an empty PostgreSQL database cannot be bootstrapped solely via `npm run migration:run`. Restore a schema/data dump from an existing environment first (`pg_restore --no-owner`), then run `npm run migration:run` to apply any newer migrations (such as `1797600000000-AddVoucherQuota.ts`).

| Command | Description |
|---|---|
| `npm run migration:run` | Builds `dist/` and applies pending migrations in `src/database/migrations/` |
| `npm run migration:revert` | Builds `dist/` and reverts the last applied migration |
| `npm run migration:generate -- src/database/migrations/<Name>` | Builds `dist/` and diffs entities against the connected database |
| `npm run migration:create -- src/database/migrations/<Name>` | Scaffolds an empty timestamped migration |
| `npm run typeorm -- migration:show` | Lists applied and pending migrations |

### Seeds & backup CLI

Build first (`npm run build`) before running compiled seed scripts:

- `npm run seed` — Development seed: default `super_admin`, `admin` (mentor), and `user` (student) accounts plus a sample program.
- `npm run seed:account` — Seeds default user accounts only.
- `npm run seed:content` — Seeds marketing/public landing tables (refuses to overwrite non-empty tables).
- `npm run seed:student` — Seeds sample student learning records.
- `npm run backup:db` / `npm run backup:public` — Triggers database or `public/` folder backup to Google Drive via CLI (`:prod` variants run from `dist/`).

## Running and deployment

### Local development

```bash
npm run start:dev
```

Builds the Font Awesome icon index and invoice PDF bundle, then runs four watchers concurrently:
1. Tailwind CSS (`src/common/public/style.css` → `src/common/public/css/style.css`)
2. Alpine.js client bundle (`src/common/public/js/alpine.js` → `src/common/public/assets/main.js`)
3. Editor.js client bundle (`src/common/public/js/editor.js` → `src/common/public/assets/editor.bundle.js`)
4. NestJS dev server (`nest start --watch`)

### Production via Docker & Makefile (recommended)

Production containerization is provided by [`Dockerfile`](Dockerfile), [`docker-compose.prod.yml`](docker-compose.prod.yml), [`Makefile`](Makefile), and [`docker/README.md`](docker/README.md) (multi-stage Node 24 image with `tini`, LibreOffice, Poppler, `postgresql-client`, Playwright Chromium, primary `app` + scalable `app-replica` instances behind an internal Nginx gateway).

```bash
make help             # list all operational targets
make deploy           # pull branch, build image, run migrations, rolling update & health check
make migrate          # run pending TypeORM migrations in one-off container
make rolling-restart  # zero-downtime restart of app, replicas, and nginx
make scale N=3        # scale app-replica count dynamically
make health           # probe /healthz through the container gateway
make backup-all       # run DB + public folder backups to Google Drive
```

### Production via PM2 (bare-metal)

```bash
npm run build         # compiles NestJS, minified CSS, main/editor/invoice JS bundles, and icon index
npm run start:prod    # node -r tsconfig-paths/register dist/main.js
```

Note that `src/views`, `src/common/public`, `src/common/assets`, and `src/i18n` are read relative to the working directory (`process.cwd()`) at runtime, so `src/` must ship alongside `dist/`. [`ecosystem.config.js`](ecosystem.config.js) and [`nginx.conf`](nginx.conf) provide reference PM2 and host reverse-proxy configurations.

## Project structure

```text
src/
├── main.ts                    Bootstrap: trust proxy, CSRF check, Handlebars (cached in prod), PG sessions, Passport, flash, global filters & RolesGuard
├── app.module.ts              Root module wiring ~70 feature modules and route middlewares (Auth, Maintenance, UserActivity, Footer)
├── data-source.ts             Shared TypeORM DataSource options for runtime and CLI
├── entities/                  73 TypeORM entities centralized in one directory
├── database/
│   ├── migrations/            Active migrations (+ _archive/ historical migrations & README)
│   └── seeds/                 user, account, content, and student seeders
├── database-backup/           Cron & CLI backup services for PostgreSQL and public/ media to Google Drive
├── courses/                   Program management module
│   ├── courses.controller.ts  HTTP routes under /program
│   ├── courses.service.ts     Facade service delegating to domain sub-services:
│   └── services/
│       ├── course-catalog.service.ts   Public catalog, filters, recommendations & program attributes
│       ├── course-learning.service.ts  Student enrollment, week/session/syllabus unlock & learning stats
│       └── course-admin.service.ts     Admin CRUD, status lifecycle, structure lock, mentoring & course reports
├── payments/                  Payment & installment module
│   ├── payments.controller.ts Server-rendered payment flows & admin approvals
│   ├── api-payment.controller.ts JSON endpoints for checkout & monthly installments
│   ├── payments.service.ts    Facade service delegating to domain sub-services:
│   └── services/
│       ├── payment-enrollment.service.ts        Course quota checks, post-payment enrollment & file cleanup
│       ├── payment-checkout.service.ts          Manual/Xendit order creation, voucher pricing snapshots & proof re-upload
│       └── payment-installment-query.service.ts Xendit reconciliation, monthly installment billing & payment history
├── common/
│   ├── guards/                RolesGuard, AuthenticatedGuard
│   ├── decorators/            @Roles, @DenyRoles, @ValidateImage, @ValidateAudio, @ValidateFile
│   ├── interceptors/          Media/file validation & Multer error handling
│   ├── filters/               403, 404, 500, and file-upload exception filters
│   ├── helpers/               Handlebars helpers aggregated via src/common/helpers/index.ts
│   ├── email/ & notification/ SMTP email templates and super-admin enrollment notifications
│   ├── cleanup/               Orphan uploaded image cleanup service
│   └── public/                Tailwind CSS entry, client JS sources (Alpine, Editor.js, invoice PDF, sessionUnlock) & built assets
├── i18n/                      Translation dictionaries (en/, id/, ja/)
├── views/                     ~1,006 Handlebars templates:
│   ├── layouts/               Base HTML layout (main.hbs)
│   ├── partials/components/   Reusable UI component library (cards, modals, forms, sections, tables)
│   ├── super_admin/           Super admin back-office pages
│   ├── admin/                 Mentor program, syllabus, quiz & material management pages
│   ├── user/                  Student dashboard, learning workspace, quiz & profile pages
│   └── detail_program/        Public free, paid, and special program detail pages
└── <feature>/                 Domain modules (auth, users, invoice, voucher, syllabus, quiz, questions, materials, logbook, certificates, portfolios, ...)
docker/                        Production deployment script (deploy.sh) and operational guide (docker/README.md)
nginx/                         Container Nginx gateway configuration
scripts/                       Build & maintenance scripts (icon index generator, rclone public sync)
test/                          Jest E2E configuration (test/jest-e2e.json)
```

## Testing and quality gates

- **Build gate (`npm run build`)**: Compiles TypeScript (`nest build`), minified Tailwind CSS, Alpine/Editor/Invoice esbuild bundles, and the icon index. Must pass before merging or deploying.
- **Type check (`npx tsc --noEmit`)**: Verifies TypeScript types across `src/`.
- **Targeted unit tests (`npx jest <path>`)**: Over 30 dedicated unit test suites cover core business logic (`courses`, `payments`, `invoice`, `voucher`, `installment_payment`, `users`, `auth`, `certificates`, `materials`, `categories`, `database-backup`, `maintenance`, `bulk_delete`, `search`, `user_activity`, `sessionUnlock`, etc.). Note that several older NestJS CLI-generated `.spec.ts` files remain unconfigured scaffolds; prefer running targeted specs for the modules you modify.
- **Formatting & Linting**: `.prettierrc` enforces `endOfLine: crlf` on Windows. Avoid running `npm run lint` (`eslint --fix`) across untouched files without normalizing line endings first, as it will mass-rewrite LF files.
