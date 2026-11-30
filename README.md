# NYX

A payments platform I built to study what it actually takes to keep money correct: double-entry bookkeeping, atomic transfers, idempotency, a transactional outbox, and reconciliation.

This is a personal project, not a product in production. It runs end to end locally, has integration tests around the financial flows, and includes a partial Terraform foundation that has not been deployed. The point was to make the hard decisions myself and understand why each one exists.

---

## What it does

- Anyone can register, then open a BRL checking account by providing a valid CPF and a birth date that shows they are an adult.
- Customers hold accounts with balances derived from ledger entries, never edited directly.
- Transfers move money between accounts atomically, with row-level locking and idempotency keys.
- Incoming payments are recorded and later reconciled against the ledger.
- Domain events go through an outbox and are delivered as signed webhooks.
- A reconciliation job compares ledger history against current balances and flags mismatches.
- Debit cards authorize simulated purchases against the account balance and a daily limit, and post every approval to the ledger.
- Pix keys route BRL transfers to the account that owns the key.
- Each account has a statement read straight from the ledger, with the balance after every entry.
- A Next.js console lets you open an account, move money, manage cards and Pix keys, read statements, check an account against the ledger, and inspect webhook deliveries.

---

## Design decisions

### Double-entry ledger

Every movement is a `LedgerTransaction` with at least two `LedgerEntry` rows, and the database rejects unbalanced postings. The ledger is the source of truth: customer account balances are a projection that the database maintains itself. Inserting a ledger entry for a customer account applies its amount to the balance in the same statement (credits increase it, debits decrease it), accounts open with a zero balance, and any other change to a balance is rejected. Application code has a single write path, `LedgerPostingService`, and never updates a balance directly, so a balance cannot drift from its ledger. Internal clearing accounts are currency-specific ledger accounts, not customer accounts, and are created outside the posting transaction so concurrent first-time postings do not collide.

### Concurrency control

Transfers run inside a single database transaction and lock the affected account rows with `SELECT ... FOR UPDATE` before checking balances. Without that, two concurrent transfers can both read the same balance and overdraw the account. The lock is the boring, correct answer here; optimistic retries would also work but add more moving parts.

### Idempotency

`/transfers`, `/accounts/:id/deposit`, `/payments`, card purchases, and transfer reversals require an `idempotencyKey`. The operation and a SHA-256 fingerprint of its canonical request are committed with the financial posting. Retries return the original result, while reuse of a key with different parameters is rejected. A transfer can have at most one reversal.

Keys are scoped to the account the operation acts on: the source account for transfers and Pix transfers, the deposited account for deposits, the destination account for payments, the card for purchases, and the transfer for reversals. Two customers can use the same key without colliding, and a conflict never reveals that someone else used a key.

### Database constraints

Beyond foreign keys and the ledger triggers, `CHECK` constraints mirror the API contracts: positive amounts, distinct transfer accounts, non-negative balances, three-letter uppercase currency codes, and the allowed values of every status, role, type, and payment method. A bug that writes an unknown value fails at commit instead of producing data the API cannot read.

### Onboarding

`POST /onboarding` turns a registered user into a customer: it validates the CPF check digits and requires the applicant to be at least 18, then creates the customer, links it to the user, and opens a BRL checking account with a zero balance, all in one transaction with an audit record and a `customer.onboarded` event. The user row is locked, so concurrent attempts produce exactly one customer. An existing customer record is never attached to the user, even when the email matches, because the email alone does not prove ownership of it. Because the API loads the user on every request, the same access token can use the new account immediately.

Account numbers have the format `0001-123456-7`: the branch, six digits from a CSPRNG, and a mod-11 check digit. A collision with an existing number is retried with a new one.

There is no document or identity verification; the CPF is only checked for validity and uniqueness.

### Card purchases

A purchase locks the card row and then the account row, so purchases on the same card are serialized and the daily limit and balance checks see committed values. The debit is a conditional `UPDATE ... WHERE balance >= amount`, and the database rejects negative balances with a `CHECK` constraint as a last line of defense. Every purchase requires an idempotency key scoped to the card; a retry returns the original authorization and a reused key with different parameters is rejected.

Declines are recorded and returned with HTTP 200 and a `declineReason`, the way card authorization responses report them, so a retry replays the same outcome. Three wrong security codes block the card.

The full card number and security code are returned once, at issuance, and never stored. The security code is derived from `CARD_VERIFICATION_KEY` with HMAC, the way issuers compute it inside an HSM, so it can be verified without persisting it. Cards blocked by an operator or by the security-code lockout can only be unblocked by an operator, and cancelled cards cannot be reactivated.

### Pix keys

Pix settles in BRL only. A CPF key must match the account holder's CPF and an email key must match the registered email, so a customer cannot register someone else's identifier and receive their payments. Phone keys stay pending until a six-digit code is confirmed; there is no SMS provider, so outside production the code is returned in the registration response. Each account holds at most five keys, random keys are generated by the server, and directory lookups are rate limited and never expose internal account identifiers.

### Account statement

`GET /accounts/:id/statement` lists the account's ledger entries newest first: transfers, reversals, deposits, incoming payments, card purchases, and adjustments. When an entry is inserted, the same database trigger that updates the balance also stamps it with a per-account sequence number and the balance right after it, so the running balance is recorded at posting time instead of recomputed on every read, and it always matches the stored balance for the latest entry. The statement pages by that sequence (`limit`, `cursor`) and filters by `direction` (`credit` or `debit`) and by a `from`/`to` date range. Counterparty account numbers are masked to their last digits, and card purchases show the merchant name. Only the account's owner or an admin can read it.

### Financial API values and pagination

Monetary JSON values are decimal strings in currency minor units. Requests accept exact strings and safe integer numbers; responses never convert ledger amounts to JavaScript floating-point numbers. Account, transfer, and payment list routes return `{ items, nextCursor, hasMore }` and accept `limit` and `cursor` query parameters.

### Transactional outbox

Events are written to an `Outbox` table in the same transaction that commits the ledger change. A separate worker process (`dist/worker.js`, no HTTP server) polls the table, claims due rows in batches with leases and PostgreSQL `SKIP LOCKED`, signs payloads with HMAC-SHA256, and retries failed endpoints without resending successful deliveries. Several workers can run side by side; a row is held by one of them at a time, and a lease that is not renewed lets another worker reclaim the row after a crash. After a full batch the worker polls again right away; otherwise it sleeps for the poll interval. On `SIGTERM` or `SIGINT` it stops claiming, lets the batch in flight finish (up to a shutdown timeout), and exits.

A failed attempt puts the event back in the queue with exponential backoff and full jitter: the delay is random between zero and `min(OUTBOX_RETRY_MAX_DELAY_MS, 1 s × 2^attempt)`, so endpoints that come back are not hit by every waiting event at once. After `OUTBOX_MAX_ATTEMPTS` attempts the event stays in the `failed` state, which is the dead letter. `nyx_outbox_failed_events` on `/metrics` counts them, `GET /webhooks/events?status=failed` lists them, and `POST /webhooks/events/:id/retry` puts one back in the queue with a fresh attempt budget. Both routes are admin-only, and every replay is written to the audit log. A replay only resends to endpoints that have not yet received the event.

| Variable                     | Default | Meaning                                                                           |
| ---------------------------- | ------- | --------------------------------------------------------------------------------- |
| `OUTBOX_POLL_INTERVAL_MS`    | 1000    | Sleep between polls when the last batch was not full                              |
| `OUTBOX_BATCH_SIZE`          | 50      | Events claimed per batch (1–500); `POST /webhooks/dispatch` uses it too           |
| `OUTBOX_LEASE_MS`            | 120000  | How long a claimed event stays locked before it can be reclaimed                  |
| `OUTBOX_MAX_ATTEMPTS`        | 8       | Attempts before an event is dead-lettered; stored on the event when it is written |
| `OUTBOX_RETRY_MAX_DELAY_MS`  | 300000  | Cap for the retry delay                                                           |
| `OUTBOX_SHUTDOWN_TIMEOUT_MS` | 25000   | How long shutdown waits for the batch in flight                                   |

Delivery is at-least-once: a worker that dies after an endpoint accepted a request but before the result was recorded sends it again. The delivery ID stays stable across retries, and consumers should deduplicate by that ID. `POST /webhooks/dispatch` still runs a single batch on demand.

### Reconciliation

The reconciliation engine sums historical debits and credits for an account and compares the result with the stored balance. Any difference is flagged with the metadata needed to investigate. Because balances are maintained by the database from the ledger, a discrepancy now means someone bypassed those rules, for example with a manual database change; reconciliation is the detector for that.

An integration test runs a concurrent mixed workload of transfers, deposits, payments, card purchases, and reversals, then checks that every balance equals its ledger, that no balance is negative, and that debits equal credits in every currency.

---

## Stack

- **Monorepo:** pnpm workspaces
- **API:** NestJS 11, TypeScript, Node.js 22
- **Data:** PostgreSQL 16, Prisma 6
- **Web console:** Next.js 15 (App Router), React 19, TanStack Query, Tailwind CSS
- **Shared contracts:** Zod schemas used by both API and web
- **Auth and hardening:** bcrypt, JWT, RBAC, Helmet, CORS, rate limiting
- **Observability:** Prometheus metrics, liveness and readiness probes, correlation IDs
- **Infrastructure:** multi-stage Docker images, Docker Compose, and a partial AWS VPC, RDS PostgreSQL, and load balancer Terraform blueprint
- **CI:** GitHub Actions for lint, typecheck, tests, Gitleaks, and image publishing

---

## Repository structure

```text
nyx/
├── apps/
│   ├── api/                   # NestJS service
│   │   ├── prisma/            # schema and migrations
│   │   └── src/
│   │       ├── common/        # filters, interceptors, correlation middleware
│   │       ├── config/        # environment validation
│   │       ├── infrastructure/# Prisma client and database wiring
│   │       ├── modules/
│   │       │   ├── accounts/       # account lifecycle and balances
│   │       │   ├── audit/          # append-only audit trail
│   │       │   ├── auth/           # sessions, token rotation, and role guards
│   │       │   ├── cards/          # debit cards and purchase authorization
│   │       │   ├── customers/      # customer profiles
│   │       │   ├── health/         # liveness and readiness
│   │       │   ├── ledger/         # double-entry core
│   │       │   ├── observability/  # Prometheus metrics
│   │       │   ├── outbox/         # transactional outbox
│   │       │   ├── payments/       # incoming payments
│   │       │   ├── pix/            # Pix keys, directory lookup, and Pix transfers
│   │       │   ├── reconciliation/ # balance verification
│   │       │   ├── transfers/      # atomic transfers
│   │       │   └── webhooks/       # registration and HMAC delivery
│   │       └── worker/        # outbox worker process (entry point: src/worker.ts)
│   └── web/                   # Next.js console
│       └── src/
│           ├── app/           # routes
│           ├── components/    # app shell and feature screens
│           └── lib/           # session, queries, i18n, formatting
├── packages/
│   └── contracts/             # shared Zod schemas and types
├── infrastructure/
│   ├── docker/                # Dockerfiles
│   ├── scripts/               # backup and restore scripts
│   └── terraform/             # AWS definitions
├── docker-compose.yml
├── docker-compose.prod.yml
└── pnpm-workspace.yaml
```

---

## Security

- Three roles: `admin`, `user`, `auditor`. Access tokens are HS256 JWTs bound to an issuer and audience, valid for 15 minutes, and carry only the user id and a token version. Role and customer ownership are loaded from the database on every request, so a role change or a deleted user takes effect immediately.
- Sessions continue through refresh tokens kept in an `httpOnly`, `SameSite=Strict` cookie scoped to `/auth`. Only a SHA-256 hash of each refresh token is stored. Every refresh rotates the token; presenting a token that was already rotated revokes the whole session and is recorded in the audit log. Sessions end after 30 days regardless of activity.
- `POST /auth/logout` ends the current session and `POST /auth/logout-all` ends every session and invalidates all access tokens issued so far.
- Five wrong passwords lock the account for 15 minutes. A locked account gets the same response as wrong credentials, unknown emails take as long to reject as known ones, and the login and registration routes have their own rate limits. Passwords are hashed with bcrypt at cost 12, and older hashes are upgraded on the next successful login.
- `JWT_SECRET` is required in every environment except tests, which generate a random secret per process. There is no built-in fallback key.
- Authentication is required by default. Health checks, metrics, login, refresh, logout, and public registration are the explicit public routes.
- Public registration always creates an unprivileged user without customer ownership; that user can become a customer only through onboarding. The initial administrator is provisioned through the local administration command.
- Webhook secrets are encrypted at rest with AES-256-GCM. Production requires a separately managed `WEBHOOK_SECRET_ENCRYPTION_KEY`.
- Card security codes are derived from `CARD_VERIFICATION_KEY`, which production requires. Full card numbers and security codes are never stored.
- Users that are not linked to a customer see no customer data; card, Pix, and account operations check ownership of the account involved.
- Webhook destinations are revalidated at registration and dispatch, private and reserved network addresses are rejected, DNS results are pinned for the request, and redirects are not followed.
- Transfers check that the caller owns or is authorized over the source account.
- Financial operation audit records include the actor, client IP, correlation ID, and operation details. They commit in the same database transaction as the financial posting. The audit table is not backed by external WORM storage.
- Outgoing webhooks carry an `X-Nyx-Signature` HMAC-SHA256 over a timestamped body, so consumers can reject tampered or replayed requests.
- Helmet headers, strict CORS, and global rate limiting. Behind a load balancer, set `TRUST_PROXY` to the number of proxies so rate limits and audit records use the client address.

This is application-level security. It is not a compliance implementation, and there is no PCI scope anywhere in the project: cards are simulated and never touch a card network.

---

## Observability

Structured JSON logging in production (pretty-printed in development) powered by `pino` and `nestjs-pino`. Each HTTP request runs in an `AsyncLocalStorage` context (`RequestContext`) that carries `correlationId`, request method, and route across logs and response headers. Worker processes tag logs with `workerId` and batch statistics.

`/metrics` exports Prometheus metrics via `prom-client`:

- `nyx_http_requests_total{method, route, status}`: total HTTP requests
- `nyx_http_request_duration_seconds`: request latency histogram with route-level labels
- `nyx_outbox_pending_events`: current pending transactional outbox events
- `nyx_outbox_failed_events`: dead-lettered outbox events requiring operator attention
- `nyx_financial_transfers_total`: total transfers recorded
- `nyx_financial_payments_total`: total incoming payments recorded
- `nyx_accounts_total`: total customer accounts
- `process_uptime_seconds`, `nodejs_heap_used_bytes`, and standard Node.js runtime metrics (`process_*`, `nodejs_*`)

`/health/live` reports process responsiveness. `/health/ready` checks database connectivity before accepting traffic.

### API Documentation

The REST API contracts are documented with OpenAPI 3.0.3, generated directly from the `@nyx/contracts` Zod schemas:

- `GET /docs`: Interactive Swagger UI documentation with bearer token authentication support
- `GET /openapi.json`: Complete OpenAPI 3.0.3 specification in JSON format

Both endpoints are public and require no authentication.

---

## Web console

Each screen has its own URL: `/` (accounts and recent transfers), `/pix`, `/cards`, `/statement`, and `/transfers`, plus `/admin/reconciliation` and `/admin/outbox` for administrators. Other users who open an admin URL get a not-authorized message, and the API rejects their requests anyway.

The access token is kept only in memory. On load, the console exchanges the `httpOnly` refresh cookie for a new access token; a request that gets a 401 refreshes once and retries, and concurrent refreshes share one request because the API treats a reused refresh token as theft. A registered user who is not a customer yet sees the onboarding form before anything else.

Server data goes through TanStack Query. A transfer, deposit, or Pix payment refetches balances, transfers, and statements, and signing out clears the cache. Transfer and deposit forms keep the same idempotency key while you retry an unchanged submission and generate a new one after it succeeds.

The outbox page lists the registered webhook endpoints and their latest 50 delivery attempts from `GET /webhooks/endpoints` and `GET /webhooks/deliveries`, and has a button that calls `POST /webhooks/dispatch` and shows what was delivered.

The console uses a dark palette built around `#100F1D` and `#191B35`, with `#7963B5` as the interactive color and `#E5E0F0` for text. The idea was a monitoring screen you can stare at for a while, not a marketing page.

---

## Running locally

Requirements: Node.js 22, pnpm 9, Docker.

```bash
git clone <repository-url>
cd nyx
cp .env.example .env
docker compose up -d postgres
pnpm install
pnpm --filter @nyx/api exec prisma migrate dev
pnpm --filter @nyx/api admin:create
pnpm db:seed
pnpm dev
```

`pnpm dev` does not deliver webhooks. To dispatch outbox events, run the worker in a second terminal:

```bash
pnpm --filter @nyx/api dev:worker
```

Without it, events wait in the outbox until the worker runs or an admin calls `POST /webhooks/dispatch`.

Set `NYX_ADMIN_EMAIL` and `NYX_ADMIN_PASSWORD` before running `admin:create`. Public registration always creates an unprivileged user and cannot assign roles or customer ownership.

`pnpm db:seed` creates demonstration customers, accounts, transfers, a card, and Pix keys, and refuses to run in production. Every balance it creates comes from a balanced ledger posting, and the script finishes by reconciling all accounts. Set `NYX_DEMO_PASSWORD` (at least 12 characters) first; the demo customer signs in as `NYX_DEMO_EMAIL`, `cliente@nyx.local` by default. Running it again writes nothing.

- API: `http://localhost:3001`
- Web: `http://localhost:3000`
- API Docs: `http://localhost:3001/docs`
- OpenAPI spec: `http://localhost:3001/openapi.json`
- Metrics: `http://localhost:3001/metrics`
- Health: `http://localhost:3001/health/ready`

---

## Tests and checks

```bash
pnpm lint
pnpm typecheck
pnpm format:check
pnpm test
pnpm test:e2e
pnpm build
```

The test suite is made of integration tests against a real PostgreSQL instance, covering the ledger, idempotency, concurrent transfers and card purchases, auth boundaries, Pix key ownership, the audit trail, webhooks, payments, and reconciliation. I favored integration tests over unit tests here because the interesting failures live at the transaction boundary, not inside a single function.

Browser end-to-end tests run under `@nyx/e2e` with Playwright (`pnpm test:e2e`), testing the real Next.js web application against the NestJS API with an isolated PostgreSQL database (`nyx_e2e`). The automated suites cover unauthenticated landing, customer registration and onboarding, admin fund injection and customer transfers, statement running balances and receipts, virtual cards and Pix key management, and role authorization boundaries protecting admin outbox and reconciliation panels.

---

## Operations

Manual compressed database backups and restores are supported by scripts in `infrastructure/scripts/`. CI verifies backup, checksum, and restore behavior against a disposable PostgreSQL database:

```bash
DB_PASSWORD=... ./infrastructure/scripts/backup-database.sh
DB_PASSWORD=... DB_NAME=nyx_restore ./infrastructure/scripts/restore-database.sh /path/to/backup.sql.gz
```

The restore target must already exist and be empty. CI creates a disposable target to verify the full backup and restore path.

### Containers

`docker-compose.prod.yml` runs the production images locally. A one-off `migrate` service applies pending migrations and must finish successfully before the API and the worker start; the web console waits for the API to report ready. The `worker` service runs the API image with `node dist/worker.js`, opens no ports, and gets 30 seconds to finish its current batch when stopped.

```bash
POSTGRES_PASSWORD=... DATABASE_URL=postgresql://nyx_prod_user:...@postgres:5432/nyx_prod \
JWT_SECRET=... WEBHOOK_SECRET_ENCRYPTION_KEY=... CARD_VERIFICATION_KEY=... \
docker compose -f docker-compose.prod.yml up --build
```

- The API image contains only the compiled code and production dependencies, generates the Prisma client for Alpine, and runs as a non-root user.
- `NEXT_PUBLIC_API_URL` is inlined into the browser bundle when the web image is built, so it is a build argument. Setting it on a running container has no effect.
- Host ports default to 3000 (API) and 3001 (web) and can be changed with `API_PORT` and `WEB_PORT`.

`infrastructure/scripts/smoke-test-containers.sh` builds the images, starts the stack with throwaway secrets, and checks that migrations ran, the API is ready and rejects anonymous requests, the outbox worker is running, the web bundle points at the configured API, and neither image ships environment files, test code, or runs as root. CI runs it on every pull request.

The container release workflow validates the Terraform and publishes the API, migration, and web images to GHCR. It does not deploy the application. Terraform currently describes a partial VPC, RDS PostgreSQL instance, and ALB foundation; it does not define ECS task definitions, ECS services, Secrets Manager, or a complete production network path.

---

## Limitations

Worth being explicit about, because the gaps are part of the project:

- Single region, single currency, no sharding. Correctness was the goal, not throughput.
- The outbox worker polls PostgreSQL, and endpoints within a batch are called one at a time, so one slow endpoint delays the rest of its batch. At real volume this becomes a queue or a CDC pipeline. Dead-lettered events are replayed one at a time by hand; there is no bulk replay and no alerting on the failed count.
- Terraform is a partial infrastructure blueprint and has not been applied to AWS.
- CI does not deploy staging or production workloads; published container images are artifacts only.
- Refresh token reuse detection has no grace period: two browser tabs refreshing the same session at the same moment end it, and the user signs in again. There is no multi-factor authentication yet.
- Metrics and rate limiting are basic. There is no tracing, no alerting, no dashboards.
- No card network integration, no PCI scope, no regulatory reporting. Card purchases settle immediately; there is no separate authorization hold, capture, or chargeback flow.
- Pix is internal to NYX: there is no connection to the central bank directory or settlement system, and phone verification codes are not delivered by SMS.
- The web console is for inspection and demos, not for operators under load.
- Browser E2E coverage validates desktop Chromium flows on deterministic seeds; mobile viewports, slow network degradation, and non-Chromium browser engines are not currently run in CI.

---

## License

Personal project. The code is public so it can be read and reviewed. No license is granted for reuse.
