# Skills

What Sohag (`sheikhsohag`) can do, taken from the code he has actually committed. Written on 2026-12-02 from the git history of his work and personal repositories. Each item names the project it comes from, so the claim can be checked.

Levels used below:

- **Strong**: many commits over months, in production code.
- **Working**: built real features with it, but in fewer places.
- **Basic**: used it in a small or early project.

## Summary

Full-stack developer, strongest on the backend. About 20 months of production Laravel work on two Australian finance and dealership platforms, plus a TypeScript microservice system built alone as a personal project.

- **Main stack**: PHP 8.2 to 8.4, Laravel 10 to 13, MySQL, Redis, Next.js 15 (App Router), React 19.
- **Second stack**: Node.js, TypeScript, Express, Prisma, BullMQ.
- **Known for**: third-party integrations (credit bureau, identity checks, bank statements, payments, accounting), security-sensitive flows (OTP, HMAC-signed service calls, signed cookies), and transactional email/PDF work.

## Where the evidence comes from

| Project | What it is | His commits | Period |
|---|---|---|---|
| BIXCEL backend | Main Laravel 12 API of an Australian loan platform | about 1,000 (34% of the repo, second-largest contributor) | Apr 2025 to Dec 2026 |
| BIXCEL dealer service | Laravel 13 service that hosts the Equifax enquiry API | 27 (35%) | Jul to Dec 2026 |
| BIXCEL email service | Laravel 13 service that imports illion bank statements over IMAP | 10 of 13 | Nov 2026 |
| BIXCEL repayment service | Laravel 13 repayment and ledger service | 10 | Oct to Nov 2026 |
| BIXCEL frontend | Next.js 15 App Router dashboard | 42, plus about 70 pull-request merges | Jul to Nov 2026 |
| DealerCore | Multi-tenant dealership SaaS, Laravel 12 with Blade and Vue 3 | 601 | Jun 2025 to Oct 2026 |
| deal-view, dc-kanban | Laravel API proxies in front of DealerCore | 14 | Jan to Feb 2026 |
| BrokerCore | Multi-tenant broker platform, Laravel 13 services on Postgres | 2 (just started) | Nov 2026 |
| RoktoSheba (personal) | Blood-donation platform, 6 TypeScript repos | 105, all his own | Oct to Nov 2026 |
| task-manager (personal) | Multi-company task manager, Express and Next.js | 9 | Sep 2026 |
| worklog-tracker (personal) | Daily time tracker, Express and SQLite | 7 | Sep 2026 |
| claude (this repo) | Claude Code learning workspace with a small Node gallery app | 3 | Dec 2026 |

## Backend: PHP and Laravel (Strong)

- **Application structure**: service classes, DTOs, traits, policies, observers, form requests, custom middleware. He also wrote a custom `make:service` Artisan generator with its own stub (BIXCEL backend).
- **Business workflows**: loan lifecycle endpoints (settlement, final approval, due diligence, tax invoices, revert to draft), guarantor rules, purchase orders, trade-ins, consignments, refunds of holding deposits, finance and registration-fee calculations (BIXCEL, DealerCore).
- **Soft delete with cascade and restore** across every loan-scoped model, with a confirmation token and token revoke (BIXCEL backend).
- **Data export and import**: export a loan and import it as a new loan with new ids and remapped references (BIXCEL backend).
- **API proxy / backend-for-frontend services** that forward tokens and scope results to the caller's dealer and yard (deal-view, dc-kanban).
- **Feature flags and kill switches**: a global on/off switch for credit enquiries, and a config switch that guarantees zero outbound calls to a third party when it is off (BIXCEL, DealerCore).

## Backend: Node.js and TypeScript (Working)

- **Microservices behind an API gateway**: six services with written contracts between them, one database per service (RoktoSheba).
- **Event-driven design**: transactional outbox pattern publishing to Redis Streams with consumer groups, and BullMQ workers (RoktoSheba).
- **Express REST APIs** on Express 4 and 5, with zod validation and pino logging (RoktoSheba, task-manager, worklog-tracker).
- **Node HTTP server with no framework and no dependencies**, including input sanitising and safe static file serving (this repo's `gallery/`).

## Frontend (Working)

- **Next.js App Router**: middleware, server actions, route handlers, route groups (BIXCEL frontend, RoktoSheba).
- **React 19 with Redux Toolkit**: slices, custom hooks, a multi-step loan application with a preview step (BIXCEL frontend).
- **Forms**: react-hook-form with zod schemas, multipart document upload with draft saving (BIXCEL frontend).
- **Long-running job UI**: start a backend export and poll its progress (BIXCEL frontend).
- **Tailwind CSS** with shadcn/ui (BIXCEL frontend) and Tailwind 4 (RoktoSheba).
- **Bangla/English i18n, a district map drawn with d3-geo, PWA with web push** (RoktoSheba).
- **Blade, jQuery and select2 forms, plus some Vue 3 with Pinia** (DealerCore).
- **Vanilla JavaScript**: drag and drop, lightbox, masonry grid, no framework (worklog-tracker, this repo's `gallery/`).

## Database (Strong)

- **MySQL schema work in production**: about 200 migrations touched in BIXCEL and 27 migration commits in DealerCore, including indexes, constraint changes and column type changes.
- **Append-only history tables** for tax invoices and signatures, so updates keep the old rows (BIXCEL backend).
- **Transactions and row locking** for multi-table writes (BIXCEL, DealerCore).
- **Reading a second database** from one Laravel app over a separate connection (BIXCEL email service).
- **Prisma on MySQL** with versioned migrations (RoktoSheba).
- **Raw SQL** without an ORM, including row-level visibility written as subqueries over a 22-table schema (task-manager).
- **SQLite** (worklog-tracker) and **Redis** as cache, queue backend and stream store.

## Authentication and security (Strong)

- **HMAC-signed service-to-service calls** with timestamp and nonce replay protection, both the client and the server middleware (BIXCEL backend and dealer service).
- **OTP flows**: settlement OTP, account-change OTP, action verification tokens, rate limiting on verification (BIXCEL backend).
- **TOTP (Google Authenticator)** gate on a sensitive download (BIXCEL backend).
- **Signed cookies on the Edge runtime**: HMAC-SHA256 through Web Crypto, constant-time comparison, HttpOnly and SameSite=strict (BIXCEL frontend).
- **Roles and permissions**: Spatie permission in Laravel (BIXCEL, DealerCore), and a permission engine written from scratch with allow/deny overrides and a company boundary (task-manager).
- **JWT access and refresh tokens**, httpOnly-cookie sessions, bcrypt, AES-256-GCM sealing of secrets, captcha, gateway rate limits per IP, device and phone (RoktoSheba, task-manager).
- **Audit trails**: activity logs through observers, and audit export in PDF, CSV and XLSX (BIXCEL, DealerCore).
- **Privacy rules**: masking of contact details and of a system account's identity in API payloads (RoktoSheba, BIXCEL).

## Third-party integrations (Strong)

- **Equifax** credit enquiries: queued submission with an idempotency key, result delivered by signed webhook, two bureau accounts routed by report type, report PDFs in storage (BIXCEL).
- **IDVerse / IDKit** identity verification: send link, webhook on completion, resend and expiry rules (BIXCEL).
- **illion** bank statements: IMAP ingestion on a schedule, a mailbox cursor so runs resume, one queued job per email, matching statements to users (BIXCEL email service, BrokerCore).
- **AWS S3**: file storage through Flysystem, expiring signed URLs, multipart streaming upload of large zip files (BIXCEL).
- **Twilio** SMS and voice calls (BIXCEL).
- **Pusher and Laravel Reverb** for real-time notifications and private conversation channels (BIXCEL).
- **ABN/ABR business lookup** and an outbound application webhook to a partner (BIXCEL).
- **Xero and MYOB** accounting OAuth and chart of accounts, **Stripe** billing touch-points, **Redbook** inspection, **PPSR** (DealerCore).
- **Firebase Cloud Messaging** web push with an SMS fallback behind an interface (RoktoSheba).
- **Monoova** direct debit: worked around it safely (in-flight repayment checks when deleting a loan); the integration itself is a teammate's.

## Queues, scheduling and notifications (Strong)

- **Queued jobs** on named queues, including a self-chaining job that builds a large export in steps (BIXCEL).
- **Scheduled commands**: reminders, digests, log rotation, export cleanup, with overlap and single-server locks (BIXCEL, BrokerCore).
- **Transactional email at scale**: about 70 notification classes and 15 mailables in BIXCEL, and a large set of mailables and Blade templates in DealerCore.
- **Notification tracking** across email, SMS and database, with a log viewer and a one-click email tester for developers (BIXCEL).

## Caching and performance (Working)

- **Redis response cache** for JSON endpoints, invalidated by a per-table version counter, shared between two services so a write in one clears the cache in the other (BIXCEL backend and repayment service).
- **Query and payload trimming**: lean list rows for dashboards, removal of unneeded eager loads (BIXCEL).
- **Debugging by measurement**: traced a production failure to old email bodies exhausting memory and leaving a scheduler lock held; fixed it by reading headers first (BrokerCore).

## Documents and reporting (Strong)

- **PDF generation with dompdf**: loan agreements, certificates, remittance advice, purchase orders, consignment agreements, with custom fonts and page numbering (BIXCEL, DealerCore).
- **Excel and CSV exports** with Laravel Excel (BIXCEL).
- **Offline portfolio export**: a zip of HTML built by a queue, stored in S3, downloaded behind an OTP, purged hourly (BIXCEL).

## Testing (Working)

- **PHPUnit feature and unit tests** for his own features: Equifax job, response cache, soft delete, silent login, portfolio export, guarantor policy, duplicate detection (BIXCEL, 24 test files).
- **Pest, test-first**: failing tests written before the fix, with a fake mailbox and `.eml` fixtures (BrokerCore).
- **Vitest**: unit tests, integration tests against a real MySQL and Redis, and Testing Library component tests, about 190 test files (RoktoSheba).
- **Node's built-in test runner** for API tests and for pure logic pulled out of React components (this repo, BIXCEL frontend).

## Tooling and operations (Working)

- **Git**: one branch per feature, Conventional Commit messages, pull requests; also merges other developers' branches for releases.
- **Docker**: Docker Compose stacks with health checks, multi-stage Dockerfiles, a separate test stack (RoktoSheba); running Composer, Pest, Pint and Larastan inside service containers (BrokerCore).
- **Local environment for a multi-service platform**: a Compose stack of five APIs, queue workers, a scheduler and three frontends, tuned for Windows bind mounts, plus PowerShell start and database-import scripts (BIXCEL; kept outside git).
- **Servers and deploys**: Ploi-managed servers over SSH, PM2 for frontends, Nginx site config, queue restarts, migrations supplied as raw SQL, AWS RDS MySQL in daily use (BIXCEL; from operations work, not visible in git).
- **Technical writing**: design specs, deploy-ordering notes across services, production runbooks with dry-run and rollback steps, and HTML reports that explain calculation flows.

## AI-assisted development (Working)

- **Claude Code** as a daily tool: `CLAUDE.md` project instructions, custom slash commands, rules, memory, and context-window management (this repo).
- **Spec-driven workflow**: read the existing specs, discuss, write a new spec, then implement and verify. 48 numbered specs in RoktoSheba; specs and plans for BIXCEL and DealerCore features.
- **Subagent-driven development** with the superpowers plugin (RoktoSheba).

## Languages

| Language | Level | Where |
|---|---|---|
| PHP | Strong | BIXCEL, DealerCore, BrokerCore |
| SQL (MySQL) | Strong | BIXCEL, DealerCore, task-manager |
| JavaScript | Strong | BIXCEL frontend, DealerCore, personal projects |
| TypeScript | Working | RoktoSheba |
| PowerShell | Basic | local environment and database scripts |
