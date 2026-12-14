# PostPilot AI

PostPilot is a single-workspace recruitment demo: a reviewer signs in, generates drafts from verified facts, validates claims, approves a specific revision, and submits that approved snapshot to a mock publishing worker. No Facebook or Instagram account is contacted.

## Public demo deployment runbook

**Architecture:** Vercel serves the static React application. The browser calls the Railway Express API over HTTPS. Only the API calls the configured AI provider. PostgreSQL on Neon holds business data, revisions, approval history, publishing jobs and receipts. The API enqueues committed jobs in Railway Redis; a separate always-running Railway worker reconciles jobs from PostgreSQL and rechecks eligibility immediately before mock delivery.

1. **Data services.** Choose the intended existing Neon database/branch and confirm its backup/recovery point. Keep TLS enabled. Use a least-privilege pooled application URL and an unpooled migration URL for that same database. Configure Railway Redis with persistence and `maxmemory-policy noeviction`; use its authenticated private-network URL, not a public unauthenticated TCP endpoint. Do not reuse these services for integration tests.
2. **Railway API.** Repository root as build context; select custom config path `/railway.api.json`. The [Dockerfile](./Dockerfile) installs the backend workspace from the root lockfile, generates the matching Linux Prisma client, and runs as non-root. The [API config](./railway.api.json) runs `/usr/local/bin/node /app/node_modules/prisma/build/index.js migrate deploy --schema /app/backend/prisma/schema.prisma` once per release before `/usr/local/bin/node /app/backend/src/server.js`. Use **one API replica**. Enable HTTPS public networking, leave `PORT` to Railway, and use `/api/ready` as the healthcheck. The server listens on `0.0.0.0:$PORT`.
3. **Railway worker.** Same repository root and image; select custom config path `/railway.worker.json`. The [worker config](./railway.worker.json) starts `/usr/local/bin/node /app/backend/src/workers/publishing.js`. Use one continuously running replica; disable sleeping/serverless mode. No public domain, HTTP healthcheck, port, or migration step. Start after the API migration has succeeded.
4. **Vercel frontend.** Repository root, Node 24.x, Other/static framework setting. [Vercel config](./vercel.json) installs with `npm ci --workspace frontend --include=dev`, builds with `npm run build -w frontend`, and serves `frontend/dist`. It rewrites deep links to the SPA and sends security headers. Set the API URL **before** building. Set the API's CORS allowlist to the exact frontend HTTPS origin; no wildcard preview domains. If enabling a preview, explicitly pair it with its intended API. After provisioning actual hostnames, narrow the frontend CSP `connect-src` HTTPS allowance to the API origin.
5. **Verify.** Open a private browser tab on a deep link. Confirm login is required, refresh preserves the route, the dashboard loads, and logout locks it again. Public health is liveness only; readiness returns 503 if a dependency is down. With authorized provider access and fictional input, exercise generation → semantic validation → explicit approval → publish. Check that the job records the approved snapshot and a `MOCK-` receipt. A queued job alone is not evidence of delivery.

### Environment by service

- **Vercel:** only `VITE_API_BASE_URL=https://<railway-api-host>/api`. This is public, not a secret. Do not configure database, Redis, AI, or demo credentials here. Rebuild on change.
- **Both API and worker:** `NODE_ENV=production`, `DATABASE_URL` (Neon pooled, TLS), `REDIS_URL` (same private Redis instance), `PUBLISH_PROVIDER=mock`. Keep `PUBLISH_MAX_ATTEMPTS` (default 3) and `PUBLISH_BACKOFF_MS` (2000) consistent. Worker-only tuning: `PUBLISH_WORKER_CONCURRENCY` (2), `PUBLISH_RECONCILE_MS` (10000).
- **API only:** hosting-provided `PORT`; `DIRECT_URL` for pre-deploy migrations; `CORS_ORIGINS` (comma-separated HTTPS origins, no paths/trailing slashes); `DEMO_USERNAME` and a unique random `DEMO_PASSWORD` (16–512 characters). Store these in Railway service variables and give reviewers credentials privately. Set `AI_API_KEY`, `AI_BASE_URL` (HTTPS API root), `AI_MODEL`, and optionally `AI_TIMEOUT_MS` (60000). Use only a model/account eligible for this demo; set a provider budget. The worker does not need AI or login credentials.
- **Local:** copy the [backend example](./backend/.env.example) and [frontend example](./frontend/.env.example) only if the real files do not exist. Fill in private values locally. There is **no default password or authentication bypass**, including in development. Use `npm run dev:backend`, `npm run dev:frontend`, and `npm run worker` in separate terminals.

### Authentication and security boundaries

The API issues a cryptographically random opaque bearer session on `POST /api/auth/login` with JSON fields `username` and `password`. The backend keeps only its hash and absolute one-hour expiry in memory. `GET /api/auth/session` checks validity; `POST /api/auth/logout` revokes it. Restarting the API invalidates all sessions; rotate credentials and restart if access must be withdrawn. The frontend keeps the bearer in tab-scoped session storage, not a URL or a cookie. It checks the server on refresh and clears its session on expiry or 401. This works across the two hosting domains without third-party cookies. An XSS flaw could read a tab's token; serve only trusted frontend code over TLS.

All business, post, history, AI, approval, job and dashboard routes require the bearer header. CORS is a browser policy, **not** authorization. The public exceptions are login and the minimal health/readiness probes. Production readiness shares a short-lived probe and omits dependency details. Requests are limited to 128 KiB of uncompressed JSON; private and auth responses are not cacheable. Login permits 10 failed attempts per 15 minutes, and AI-backed routes share 20 requests per minute. Both budgets are per process for the shared account and do not trust forwarded IP headers.

This is **one shared reviewer identity**, not multi-user authorization or tenant isolation. Reviewers can see and change all demo records. Use fictional demo data on an appropriate branch, not private customer data; the configured AI provider receives the business profile and draft. Rate limits can temporarily lock out legitimate reviewers and are not provider spending caps. Add per-user identities, a shared session/rate-limit store, and attribution before scaling beyond this demo. Never log authorization headers, login bodies, environment dumps, or connection strings. Use only versioned `prisma migrate deploy`; if existing schema/history disagrees, stop and reconcile it rather than resetting, seeding, or pushing a schema over existing data.

For the historical API examples below, first authenticate privately and set the returned token in `POSTPILOT_TOKEN` in your current shell. The helper reads the header from stdin so it is not part of curl's command-line arguments. Do not enable shell tracing. Prefer the browser login for interactive use.

```sh
demo_curl() {
  printf 'Authorization: Bearer %s\n' "${POSTPILOT_TOKEN:?sign in first}" | curl -H @- "$@"
}
```

Hosting references: [Vercel Vite SPA routing](https://vercel.com/docs/frameworks/frontend/vite), [Railway service config](https://docs.railway.com/config-as-code/reference), and [Railway pre-deploy commands](https://docs.railway.com/deployments/pre-deploy-command).

### Deployment preparation verification (12 December 2026)

- **Code and credentials:** Reviewed the browser/API boundary, route registration, validation, ORM and parameterized SQL, migration, AI transport, errors/logging, worker and approval snapshot checks. The checkout had no indexed files, commits, or reflog entries. A redacted scan covered prospective source files, both compiled frontend assets and all locally available Git blobs (including unreachable blobs). No scanner or known local secret-value matches; no real environment file in the Git candidate set. This is a local check, not a guarantee about previous remote copies. The production image runs as non-root and contains no backend environment file, AI key or demo password.
- **Dependencies:** npm audit initially reported 9 findings (2 critical, 4 high, 3 moderate); the final full and production audits reported 0 known vulnerabilities. Removed unused nodemon, upgraded both Vitest workspaces to 4.1.12, and scoped two overrides to Prisma's config loader (effect 3.22.6, deepmerge-ts 8.0.2). Verified with a clean npm install from the lockfile, Prisma generation, migration and integration tests. No forced audit fix or Prisma major upgrade.
- **Tests:** 90 backend unit/HTTP tests, 12 frontend tests, and 6 isolated PostgreSQL/Redis integration tests passed. The Vercel-style frontend build and local production Docker build passed. In a separate two-process container smoke check: login worked; anonymous access and unapproved submission failed; the API accepted the approved revision; the worker delivered its exact snapshot with a mock receipt; logout invalidated the session. The starting validated draft was a test fixture, not live model output.
- **Release boundary:** No public deployment, push, commit, or change to existing database records. Actual hosting domains, private service variables and a hosted browser smoke check remain operator steps. No live AI result is claimed by these tests.

**Files changed for this preparation:**

- API access and runtime: [auth routes](./backend/src/routes/auth.js), [middleware order and headers](./backend/src/app.js), [config validation](./backend/src/config/env.js), [API entry](./backend/src/server.js), [worker entry](./backend/src/workers/publishing.js), [readiness](./backend/src/controllers/health.js), [AI rate limiting](./backend/src/routes/content.js), [product-tag evidence](./backend/src/services/claims.js).
- Browser: [route gate](./frontend/src/components/layout/AuthGate.jsx), [API client](./frontend/src/api/client.js), [router](./frontend/src/main.jsx), [logout control](./frontend/src/components/layout/Layout.jsx), [login styles](./frontend/src/style.css), [production URL check](./frontend/vite.config.js).
- Deployment and dependencies: [Dockerfile](./Dockerfile), [Docker build-context exclusions](./.dockerignore), [Vercel upload exclusions](./.vercelignore), [Vercel](./vercel.json), [Railway API](./railway.api.json), [Railway worker](./railway.worker.json), [Git exclusions](./.gitignore), [root manifest](./package.json), [backend manifest](./backend/package.json), [frontend manifest](./frontend/package.json), [workspace lockfile](./package-lock.json), both environment examples and this README. Local demo credentials were added only to the ignored backend environment.
- Tests: [security](./backend/test/security.test.js), [authenticated test client](./backend/test/demo-client.js), [claims](./backend/test/claims.test.js), [content](./backend/test/content.test.js), [approval](./backend/test/approvals.test.js), [publishing](./backend/test/publishing.test.js), [real database/queue integration](./backend/integration/publishing.integration.js), [frontend login](./frontend/test/auth.test.jsx), [frontend workspace](./frontend/test/workspace.test.jsx).

## Local setup

Use Node 24 LTS, npm, Docker with Compose, and a **development** branch in Neon. From the repository root:

```sh
npm ci
cp -n backend/.env.example backend/.env
cp -n frontend/.env.example frontend/.env
docker compose up -d --wait redis
docker compose exec redis redis-cli ping
```

In the Neon dashboard select the intended development branch, database and role, then open **Connect**. Copy its pooled connection string into DATABASE_URL and the corresponding non-pooled connection string into DIRECT_URL. Keep Neon's TLS parameters. Add connect_timeout=3 and pool_timeout=3 to the pooled URL query parameters to bound connection and pool waits. Never paste connection strings into chat, logs or frontend variables.

Backend environment (edit the existing backend/.env locally; do not overwrite it):

- PORT: API port (default 5001).
- CLIENT_URL: frontend origin (http://localhost:5173).
- CORS_ORIGINS: required explicit HTTPS allowlist in production; development defaults to CLIENT_URL and http://localhost:4173.
- DATABASE_URL: pooled PostgreSQL URL for application traffic.
- DIRECT_URL: unpooled URL to the **same database and branch** for administration.
- REDIS_URL: redis://localhost:6379 locally; use the hosted provider's rediss:// URL for TLS.

Frontend: set VITE_API_BASE_URL to http://localhost:5001/api (change the port to match your backend). Restart Vite after environment changes; rebuild after changing production frontend configuration.

## Database setup

Run from the root after checking the branch and database in Neon:

```sh
npm run db:validate -w backend
npm run db:generate -w backend
npm run db:status -w backend
npm run db:migrate -w backend
npm run db:status -w backend
```

Status may report unapplied migrations on first setup. The migration command deploys pending versioned SQL; it does not reset the database. Use an empty development database for initial setup. If Prisma reports drift, existing tables or a failed migration, stop and inspect rather than resetting. For interactive inspection run `npm run db:studio -w backend`. Optional fictional data: verify DIRECT_URL first, then run `NODE_ENV=development npm run db:seed -w backend`. Fixed IDs and a transaction preserve previous edits and prevent duplicate sample rows. Never point seed at production.

## Data model

- Business stores profile, audience, tone and verified facts; one business owns many posts.
- Post stores current content, revision, approval decision and separate claim-validation results. New posts start at revision 1, DRAFT and PENDING.
- ApprovalHistory records a post revision, action and content snapshot. Multiple events can describe the same revision.
- PublishingJob records one platform delivery of an approved revision. Unique keys reject duplicate idempotency tokens and duplicate post/revision/platform operations. A database trigger prevents changing its approved snapshot or delivery identity while allowing status and retry updates.
- PublishingAttempt records one execution of a job; attempt numbers cannot repeat within a job.

Foreign keys restrict parent deletion when dependent records exist. PostgreSQL timestamptz stores absolute instants; clients can display them in local time. Future approval code must record approval against the specific revision and use that snapshot when creating a job, not the latest editable caption.

## Run and check

```sh
npm run dev:backend
# Separate terminal:
npm run dev:frontend
```

Open http://localhost:5173. GET /api/health returns HTTP 200 when Express is running, independent of infrastructure. GET /api/ready runs SELECT 1 and Redis PING in parallel, returning HTTP 200 only if both succeed, otherwise 503. In development, its checks.database and checks.redis booleans identify the failing dependency without revealing connection details. Each probe has a four-second response deadline.

Run `npm test` for HTTP tests (readiness tests mock dependencies), `npm run build` for the frontend, and `npm run preview -w frontend` to inspect the build. For production use a static host for frontend/dist and `NODE_ENV=production npm start` for the API after generating the client.

## Troubleshooting

- Health succeeds but readiness fails: check the failing boolean. For Neon verify branch, TLS settings, credentials and network access; retry after a database cold start. No migration is required for SELECT 1.
- For Redis, run `docker compose ps` and check that PING replies PONG. Compose binds only loopback, uses append-only persistence on a named volume, and disables key eviction for future BullMQ jobs. Stop with `docker compose down` (without -v) to preserve data.
- Frontend unavailable: check API port and allowed browser origin. The development UI reports liveness, not database readiness.

## Phase 3: business profiles and AI drafts

The new endpoints use the existing tables; no Phase 3 migration is required. Apply the existing initial migration on your intended development database before using the content API. The frontend is unchanged.

### Configure a hosted model

In the backend environment only, set:

```dotenv
AI_API_KEY=
AI_BASE_URL=
AI_MODEL=
AI_TIMEOUT_MS=60000
```

Use an account and model you are authorized to use. Set AI_BASE_URL to the provider's HTTPS API root (including its version path, e.g. https://api.openai.com/v1 for an authorized OpenAI account), **not** the full completion URL. Use a model ID enabled for that account and supporting chat completions with JSON-object output. The backend appends /chat/completions and sends a bearer token. No local model or SDK is required. The provider receives the business profile and draft: only submit information authorized for that service. No test fixture substitutes for a missing provider.

### How a generation request works

1. Routes select the controller. Zod checks strict objects, UUIDs, string lengths, hashtags and enum values before database writes. For example: `input.generateInput.parse(req.body)`.
2. The service reads the business by ID. The fixed system prompt defines the task and forbids invented claims. A separate user message encodes inputs as data: `{ role: 'user', content: JSON.stringify(data) }`. Audience and tone overrides apply to that request; regeneration otherwise uses profile defaults.
3. The provider sends `response_format: { type: 'json_object' }` with an abort deadline. It parses the message and checks it with `schema.safeParse(...)`. Generation expects `{"caption":"...","hashtags":["#Design"],"cta":"..."}`. Invalid or unavailable generation never creates a draft.
4. The rule checker scans caption, hashtags and CTA. It recognizes common price and opening-hours paraphrases by matching the product, currency and amount, or the days and time range. A sentence can combine supported claims; a matching number alone does not establish support. Other high-risk wording still needs matching verified text. A separate model call checks meaning and context, including testimonials and claims the rules missed. Each finding has claim, reason, severity and suggestedCorrection. Any flagged claim means FAILED; an incomplete semantic check means PENDING unless rules already found a problem. PASSED means both checks completed without findings. A review failure is returned in the saved draft, not hidden as a pass.
5. `prisma.$transaction(tx => tx.post.create(...))` saves the draft and nested CREATED history together. For edits/regeneration, `tx.post.updateMany({ where: { id, revision }, data })` updates only the version the client saw. If zero rows match, the transaction returns a conflict instead of recording history. Successful revisions append a snapshot and reset approval to DRAFT. Provider calls happen outside database transactions to avoid holding locks during network calls. Validation alone updates findings, not content revision. No publishing records are touched.

### Try every endpoint

Start the API with `npm run dev:backend` from the root. In another shell set API to your actual backend port (example below uses 5001). Use the returned UUIDs, not the example placeholders. These examples intentionally create and edit a draft when you run them.

```sh
API=http://localhost:5001/api
demo_curl -sS "$API/businesses" -H 'Content-Type: application/json' -d '{"name":"Paper Kite","description":"Paper designs","industry":"Design","targetAudience":"Families","preferredTone":"Warm","verifiedFacts":["We make paper kites."]}'
# 201: business object including id and timestamps
BUSINESS_ID='replace-with-returned-business-id'
demo_curl -sS "$API/businesses"
# 200: array of business objects
demo_curl -sS "$API/businesses/$BUSINESS_ID"
# 200: the saved business object
demo_curl -sS "$API/posts/generate" -H 'Content-Type: application/json' -d "{\"businessId\":\"$BUSINESS_ID\",\"topic\":\"Meet the studio\",\"targetPlatform\":\"INSTAGRAM\"}"
# 201: saved post with id, caption, hashtags, cta, revision:1, approvalStatus:DRAFT, validationStatus and validationFindings
POST_ID='replace-with-returned-post-id'
demo_curl -sS "$API/posts?businessId=$BUSINESS_ID&approvalStatus=DRAFT"
# 200: matching post array (both filters optional)
demo_curl -sS "$API/posts/$POST_ID"
# 200: full saved post including current revision
demo_curl -sS -X PATCH "$API/posts/$POST_ID" -H 'Content-Type: application/json' -d '{"revision":1,"caption":"We make paper kites."}'
# 200: revised draft, revision:2, new validation results
demo_curl -sS "$API/posts/$POST_ID/regenerate" -H 'Content-Type: application/json' -d '{"revision":2,"preferredTone":"Playful"}'
# 200: freshly generated draft, revision:3, new validation results
demo_curl -sS "$API/posts/$POST_ID/validate" -H 'Content-Type: application/json' -d '{"revision":3}'
# 200: same post and revision with refreshed validation results
```

Generation and regeneration optionally accept targetAudience, preferredTone, targetPlatform (FACEBOOK or INSTAGRAM). PATCH accepts caption, hashtags and/or cta. Always send the revision from the latest GET for edits, regeneration and validation. On 409, reload and reconcile the edits rather than blindly retrying. Successful save does not mean claims passed: inspect validationStatus and validationFindings.

### Errors, tests and limits

- 400: invalid input; 404: unknown resource; 409: stale revision; 429: local or upstream rate limit; 502: failed or malformed generation; 503: unavailable AI configuration, credentials, timeout or known database connection failure. Unexpected failures return a generic 500. A semantic review outage can still produce a saved, non-passing draft.
- From root: `npm test` runs isolated HTTP tests. Content tests mock fetch and Prisma, not a real Neon database. `npm run build` checks the frontend. For the separate **live** provider check, run `(cd backend && node scripts/ai-smoke.js)` after configuring credentials. It requests generation and semantic review, incurs provider usage, prints no generated text and writes no database records.
- Claim checks use user-supplied information, **not external fact verification**. Conservative rules can flag accurate paraphrases; edit to use the verified wording and revalidate. LLMs can miss misleading claims; a pass is not human approval. Structured prompts are not a guarantee against prompt injection.
- The single-process, shared-account limit is 20 AI-backed requests/minute, shared across generation, regeneration, edits and explicit checks. It is not an account quota or a distributed limit. List endpoints are unpaginated.

## Phase 4: human approval

An operator reviews the **current revision** of the caption, hashtags, CTA and claim findings. Passing validation alone never approves it. Approval requires DRAFT + PASSED; rejection requires DRAFT and a nonblank reason, even if validation is pending or failed. Neither decision changes the revision number. An identical decision on that revision returns the post without rewriting the original comments or appending history. The opposite decision returns HTTP 409: edit or regenerate to start a new draft revision. Demo login restricts access but does not identify individual reviewers.

Decisions lock the post row, conditionally update its status and append history in one Prisma transaction. If either write fails, both roll back. A queued, scheduled, processing or published job for that revision blocks a new decision. Content edits and regenerations recheck revision, approval and validation state after the AI call. They create a newly validated draft and never modify existing approval or publishing snapshots.

Revalidation alone keeps the human decision separate from the validation result. A previously approved revision with a new FAILED or PENDING result is **ineligible**. If the same unchanged revision later passes again, its explicit approval still applies.

The service-only `requirePublishingEligibility(tx, id, revision, intendedContent)` checks the locked current post, PASSED validation, APPROVED state and a matching APPROVED history snapshot. Caption, ordered hashtags and CTA must match exactly. A future job creator must call it **inside the same interactive transaction** as job insertion; checking earlier would allow an edit between the check and the write. The publishing routes use this guard.

### Decision and audit API

Use a real post ID and the revision from GET /api/posts/:id. These are **alternative** decisions on a draft, not successive steps:

```sh
API=http://localhost:5001/api  # match your backend port
POST_ID='replace-with-post-id'
REV=1
demo_curl -sS "$API/posts/$POST_ID/approve" -H 'Content-Type: application/json' \
  -d "{\"revision\":$REV,\"comments\":\"Reviewed the claims and copy.\"}"
# 200: full post, unchanged revision, approvalStatus APPROVED. Comments optional.
demo_curl -sS "$API/posts/$POST_ID/reject" -H 'Content-Type: application/json' \
  -d "{\"revision\":$REV,\"comments\":\"Please clarify the offer.\"}"
# 200 on a draft: full post, approvalStatus REJECTED. 409 if already approved.
demo_curl -sS "$API/posts/$POST_ID/history"
# 200: array of {id, postId, revision, action, comments, snapshot, createdAt},
# oldest first, then by ID for equal timestamps.
```

Both decision bodies require a positive integer revision; comments are limited to 1000 characters. Invalid inputs return 400, missing posts 404, and stale revisions, invalid transitions or failed approval prerequisites 409. History is append-only through the application API.

Run `npm test` from the root for all phases, or `npm test -w backend -- test/approvals.test.js` for the isolated decision and eligibility tests. The fixtures supply a draft, validation result and mocked transaction client; they do not set real database flags or require a live AI key. The content tests exercise edit/regenerate invalidation. There is no production switch to force validation to pass.

## Phase 5: MOCK publishing

PostgreSQL is the delivery ledger; Redis holds disposable wake-up messages. BullMQ is the library that adds, delays, retries and consumes those messages. A separate Node worker performs deliveries. **Nothing is sent to Facebook or Instagram.** The previous phases' scope descriptions above describe those milestones; the routes below are now available.

### Start locally

Use the existing backend environment file. DATABASE_URL is the pooled application URL; DIRECT_URL is the migration URL for the same development database. The initial migration already defines all required tables, unique keys and immutable snapshot trigger; Phase 5 needs no new migration. Keep PORT, CLIENT_URL and optional CORS_ORIGINS unchanged. Existing AI settings are not used by publishing. Additional settings (defaults shown):
```dotenv
REDIS_URL=redis://localhost:6379
PUBLISH_PROVIDER=mock
PUBLISH_MAX_ATTEMPTS=3
PUBLISH_BACKOFF_MS=2000
PUBLISH_WORKER_CONCURRENCY=2
PUBLISH_RECONCILE_MS=10000
```

From the repository root:
```sh
npm ci
npm run db:generate -w backend
docker compose up -d --wait redis
npm run dev:backend
# Separate terminal, same environment:
npm run worker
```

Use rediss:// for hosted TLS Redis and noeviction for the queue instance. Both processes must use the same database, Redis and backoff settings; use separate Redis instances/databases between deployments. The producer fails fast when Redis is offline. Workers use a separate reconnecting connection suitable for blocking reads. Deploy the worker as an always-running process with restart supervision, synchronized clocks and enough termination grace to finish a transaction.

### Request and execution flow

1. Express validates a positive revision and one or two distinct target platforms. A schedule also requires a future timestamp with a timezone. UTC instants are compared, not textual offsets.
2. The service locks and verifies the post via the Phase 4 guard. All requested jobs commit in **one** transaction; a conflict on one platform rolls back new jobs for the others. The operation key is post ID + approved revision + platform. Matching requests reuse the existing row; a different scheduled instant or immediate/scheduled mode for that operation returns 409. Replays still require a currently eligible revision and valid request.
3. After commit, `jobId: row.id` tells BullMQ to deduplicate by the PostgreSQL UUID. The payload is only `{publishingJobId: row.id}`. HTTP 202 means **accepted durably**, not published. If Redis refuses a dispatch the response still includes the jobs and dispatchPending:true; do not create another operation. Poll the detail endpoint for current state.
4. The worker scans nonterminal rows on startup and after each reconciliation interval. Scans use bounded pages and deterministic queue IDs, so multiple reconcilers can overlap. Missing Redis messages are recreated and unexpectedly finished Redis jobs can be retried if PostgreSQL is still nonterminal. Terminal database states are not candidates. An obsolete message racing with completion cannot publish again. Queue retention is bounded (up to 1000 each; completed age one hour, failed age one day, pruned by BullMQ). The database history remains.
5. A worker locks the delivery row. A future schedule is delayed rather than attempted. Otherwise it persists PROCESSING and the numbered attempt together. An interrupted PROCESSING attempt resumes with the **same** number. A second short transaction locks the job and rechecks approval, revision, validation and snapshot while holding the post row lock. An edit that wins first prevents delivery; an edit after the committed delivery does not rewrite its historical snapshot.
6. The mock's **only effect** is the durable provider reference and timestamp on the unique publishing job. Both are committed with PUBLISHED and the successful attempt. There is no independent external side effect to duplicate. A crash after commit but before Redis acknowledgement is a no-op on replay. This is *at-least-once processing with an idempotent database effect*, not a guarantee of exactly-once delivery to an external API.
7. QUEUED and SCHEDULED mean awaiting execution; PROCESSING means an attempt has started. Stale approval fails permanently. A transient mock provider failure records a sanitized FAILED attempt, leaves the job QUEUED while retries remain, then uses exponential delays (defaults: 2s, 4s, three total attempts). The worker also checks the last persisted completion time before retrying, including after Redis loss. On exhaustion the job becomes FAILED. Infrastructure interruptions resume from PostgreSQL rather than consuming new provider attempts indefinitely. Existing jobs retain their stored attempt cap; keep the backoff setting stable across restarts.

The two mock providers do not randomly fail. The integration suite injects a test-only failing function into the consumer to demonstrate automatic retries. There is no failure-injection route or production approval override.

### Publishing API examples

Set API to your backend port and use a real explicitly approved, validated post and its current revision. The two examples use different platforms to show both modes without creating a conflict.

```sh
API=http://localhost:5001/api
POST_ID='replace-with-approved-post-uuid'
REV=1
demo_curl -sS "$API/posts/$POST_ID/publish" -H 'Content-Type: application/json' \
  -d "{\"revision\":$REV,\"platforms\":[\"FACEBOOK\"]}"
# 202: {jobs:[{id,postId,approvedRevision,platform:"FACEBOOK",status:"QUEUED",providerType:"MOCK",...}],dispatchPending:false}

WHEN='2035-01-01T15:00:00+05:30'  # replace with desired future time
demo_curl -sS "$API/posts/$POST_ID/schedule" -H 'Content-Type: application/json' \
  -d "{\"revision\":$REV,\"platforms\":[\"INSTAGRAM\"],\"scheduledAt\":\"$WHEN\"}"
# 202: job initially SCHEDULED, scheduledAt serialized in UTC

demo_curl -sS "$API/jobs?postId=$POST_ID&platform=FACEBOOK&status=PUBLISHED&limit=50&offset=0"
# 200: matching jobs with post summary; [] is valid. Default limit 50, max 100.
JOB_ID='replace-with-returned-job-uuid'
demo_curl -sS "$API/jobs/$JOB_ID"
# 200: approved snapshot, revision, providerType, counts, reference, timestamps,
# sanitized lastError and attempts in ascending attemptNumber order.
demo_curl -sS "$API/dashboard/stats"
# 200: totalPosts, draftPosts, approvedPosts, rejectedPosts, queuedJobs, scheduledJobs,
# processingJobs, publishedJobs, failedJobs, distinctPublishedPosts, distinctScheduledPosts
```

A single post published on two platforms counts as two published jobs but one distinct published post. Scheduled-post counts include only jobs currently SCHEDULED. Unknown IDs return 404, invalid input 400, and ineligible or conflicting requests 409. Database connection unavailability can return 503.

### Verification

```sh
npm test                         # all isolated HTTP/unit tests
npm run test:publishing -w backend
npm run build
```

**Opt-in integration suite:** use a dedicated test PostgreSQL database (name ending in _test) and a dedicated Redis instance, never your development services. Supply TEST_DATABASE_URL and TEST_REDIS_URL privately in your shell. The tests insert fictional fixtures and retain history; they do not reset databases. With those variables set, run:

```sh
DATABASE_URL="${TEST_DATABASE_URL:?set a dedicated test database URL}" DIRECT_URL="$TEST_DATABASE_URL" npm run db:migrate -w backend
npm run test:integration -w backend
```

The suite uses real PostgreSQL transactions, BullMQ workers and Redis. It exercises concurrent requests, multiple platforms, retry exhaustion, successful redelivery, interrupted-attempt recovery, and scheduled eligibility checks without a live AI key. No worker means no delivery; after downtime, overdue schedules execute when service returns, not retroactively at the requested second. Job processing history and MOCK receipts are durable only to the extent your PostgreSQL storage and backups are durable. The dashboard is an API, not a frontend redesign.

## Phase 6: PostPilot workspace

The React/Vite workspace now drives the existing API. The sidebar (menu button on small screens) connects these pages:

- **Overview** (/): distinct scheduled and published *post* counts, job distribution, review pipeline, recent jobs and shortcuts. Click the API indicator to check dependency readiness.
- **Businesses** (/businesses, /businesses/:id): create a profile, review its verified facts, or start a generation brief with that business selected.
- **Create post** (/posts/new): submit a topic and optional audience, tone and platform to the hosted generator. Successful generation opens the saved draft. Missing provider configuration displays the API error; there is no offline substitute.
- **All posts** (/posts): filter by business and approval. Open /posts/:id for the editor, platform previews, claim findings, explicit review, snapshots and mock publishing.
- **Publishing jobs** (/jobs, /jobs/:id): apply status, platform or post-ID filters; page through results; inspect the approved snapshot, provider reference and attempt history. Active details refresh automatically.
- **Calendar** (/calendar): navigate weekly local-time agendas of deliveries with a scheduled timestamp and open a job directly.

### Start the complete application

From the project root, install dependencies with `npm ci` and generate the Prisma client with `npm run db:generate -w backend`. Keep the existing backend database/Redis configuration. Set private demo credentials on the backend. The browser needs only this setting in frontend/.env:

```dotenv
VITE_API_BASE_URL=http://localhost:5001/api
```

The client calls Express directly (no Vite proxy). It uses VITE_API_BASE_URL first, then the older VITE_API_URL, then http://localhost:5001/api. For each variable, an exported shell value takes precedence over Vite's env files, and mode-specific files take precedence over generic ones. Never put provider keys or database URLs in VITE_ variables. With backend PORT=5001 and frontend origin http://localhost:5173 allowed by CORS:

```sh
docker compose up -d --wait redis
npm run dev:backend
# Terminal 2:
npm run worker
# Terminal 3:
npm run dev:frontend
```

Open http://localhost:5173. If requests still go to port 5000, check both frontend API variables for stale overrides and restart Vite. On macOS, a 403 on port 5000 can come from AirPlay Receiver rather than Express.

### Review and publishing workflow

Create a business, generate a post, inspect the claim findings, then edit or regenerate as necessary. Saving a new revision invalidates the old approval. A 409 leaves your text intact; review your edits before explicitly refreshing the saved revision. Approve only the saved, PASSED draft or reject with a reason. Select platforms for the approved revision, verify the confirmation dialog, and publish now or schedule in local time. The browser submits an ISO UTC instant. **Accepted is not published:** a 202 means the ledger has the job. If dispatch is pending, the worker can recover it. QUEUED/SCHEDULED are waiting, PROCESSING is an active attempt, PUBLISHED is a durable *mock* receipt, and FAILED is terminal. No real social account, manual retry, cancellation or rescheduling is offered.

### Frontend code and verification

Pages compose layout, cards, forms, history and preview components. React Router maps URLs to pages; the API client parses JSON and safe HTTP errors. useResource owns cancellable reads and schedules another poll only after the previous one settles. Filters, form inputs and pending confirmations live in React state. PostgreSQL through the API remains authoritative; editable drafts are not stored in localStorage. The calendar pages through real jobs because the API has no date-range filter.

```sh
npm test -w frontend        # React Testing Library + Vitest with isolated HTTP responses
npm test                    # backend regression tests
npm run build               # frontend production bundle
npm run test:integration -w backend  # dedicated test PostgreSQL + Redis; see Phase 5 setup
```

Live AI verification remains separate from UI tests. The frontend login gate and SPA fallback are described in the deployment runbook above.

### Try Live Demo
The login page can open a passwordless 30-minute sandbox via POST /api/auth/demo.
Each visitor gets a separate temporary business, draft history and mock job list;
no demo data goes to PostgreSQL, Redis or a publishing worker. Logout invalidates
access immediately. Sessions are process-local and do not survive API restarts.
Use a single API instance for consistent sessions and limits. The existing server-side
AI configuration powers generation and claim review; no additional frontend keys
are needed. Per API process, demo entry is limited to 20 starts per 15 minutes
and AI routes to 12 requests per minute. Each workspace allows six AI operations
(generation plus review may make two provider calls) and 50 mutations total.
