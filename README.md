# CampusHub

CampusHub is a full-stack campus resource reservation system developed for CS 5500 Labs 1–12. Students can browse rooms, equipment, and labs; create and manage bookings; and see a clear conflict response when a time slot is already taken. The React client uses an authenticated Express API backed by a MongoDB replica set. The repository contains the source, API contract, tests, Docker configuration, cloud deployment definition, and [final engineering audit](docs/prompt-trajectory-report.md).

## Executive overview

```mermaid
flowchart LR
    Browser["React client"] --> Fetch["Typed API wrapper"]
    Fetch --> Routes["Express routes"]
    Routes --> Controllers["Controllers"]
    Controllers --> Services["Services and booking transactions"]
    Services --> Models["Mongoose models"]
    Models --> DB[("MongoDB replica set")]
    Contracts["shared/contracts.d.ts"] -. "type-only imports" .-> Fetch
    Contracts -. "type-only imports" .-> Controllers
```

The backend keeps HTTP routing, response handling, business rules, and persistence in separate layers. Booking transactions serialize competing requests against the same resource. Signed two-hour demo tokens bind reservation operations to a student ID. The public deployment uses a Render static client, a Render Docker API, and a dedicated MongoDB Atlas cluster; see [deployment details](docs/deployment.md) and [security limitations](docs/security-audit.md).

## Live deployment

- [Open the CampusHub app](https://junli-campushub.onrender.com)
- [Check the API health endpoint](https://junli-campushub-api.onrender.com/api/v1/health)
- [Watch the screencast demonstration](https://drive.google.com/file/d/1eEv274v_FHbDHgWNJQVIfLeVfv36y_fy/view) (5:39, no sign-in required)
- [View the production repository](https://github.com/junli-gong/campushub-backend)

The free API service may need a short wake-up period. Health reports process liveness; a separate [resource request](https://junli-campushub-api.onrender.com/api/v1/resources) exercises the database-backed read path. To create bookings, sign in with a short-lived token issued by a trusted operator as described below.

## Quick start

### Docker Compose: complete local stack

Install Docker Desktop (or a compatible Docker/Compose setup). From the repository root:

```sh
cp -n .env-example .env    # Preserve an existing .env; merge missing keys if needed.
openssl rand -hex 32       # Paste the generated value after JWT_SECRET= in .env.
docker compose up --build -d
docker compose ps
```

Open **http://localhost:3000**. The direct API health URL is **http://localhost:5000/api/v1/health**. The backend image seeds four resources at startup, and Nginx proxies the browser's `/api/` requests to the backend. Stop with `docker compose down`; this keeps the MongoDB volume and existing bookings. If host port 5000 is occupied, set `CAMPUSHUB_API_HOST_PORT=5050` in `.env` before starting; the frontend still works at port 3000. Do not remove the database volume during routine setup.

### Standard Node execution

Requires Node.js **>=24.21.0**, npm **>=11.19.1**, and either Docker Desktop for the local MongoDB replica set or an existing MongoDB replica set. From the repository root:

```sh
npm ci
npm --prefix client ci
cp -n .env-example .env    # Preserve an existing .env; merge missing keys if needed.
openssl rand -hex 32       # Paste the generated value after JWT_SECRET= in .env.
npm run db:up              # Skip only when MONGODB_URI points to your own replica set.
npm run seed
npm run dev
```

In a second terminal, run `npm --prefix client run dev`, then open **http://127.0.0.1:5173**. The API runs at **http://127.0.0.1:3000** by default. Vite proxies `/api` to it. If you use an external replica set, set `MONGODB_URI` in `.env` before `npm run seed`; the database must support transactions. The local `db:up` command initializes a persistent single-node `rs0` replica set bound to loopback. It has no authentication and is for development only. The seed inserts missing resources without overwriting resources or reservations; API startup initializes indexes before opening the listener. Tests create separate temporary databases and do not need `.env` or the local stack.

### Environment variables

| Variable                  | Where used                   | Meaning                                                                                                                             |
| ------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `MONGODB_URI`             | API / `.env` / Render secret | MongoDB replica-set connection string; required for normal API startup. Never commit a production URI.                              |
| `JWT_SECRET`              | API / `.env` / Render secret | Random secret of at least 32 bytes for demo token signing and verification; required. Generate locally with `openssl rand -hex 32`. |
| `PORT`                    | Standard Node API            | API listener port, default `3000`; the Docker image sets `5000`.                                                                    |
| `CLIENT_ORIGIN`           | API                          | Exact allowed browser origin, such as `https://junli-campushub.onrender.com`; blank locally when using same-origin proxy.           |
| `CAMPUSHUB_API_HOST_PORT` | Docker Compose               | Optional direct host API port; default `5000`.                                                                                      |
| `CAMPUSHUB_API_ORIGIN`    | Local Vite                   | Optional proxy target if the Node API does not use port 3000.                                                                       |
| `VITE_API_ORIGIN`         | Static client build          | Public API origin embedded at build time for Render; local Vite/Compose clients use their proxy instead.                            |

Among environment files, only [.env-example](.env-example) is versioned. Real `.env` files, production database credentials, JWT secrets, and access tokens stay outside Git. Render supplies `MONGODB_URI` and `JWT_SECRET` as service environment variables; `render.yaml` records their names, not values. Environment parsing is centralized in `src/config/environment.ts`.

## Demo access tokens

Reservation endpoints require a signed access token. Generate one for a demo student from a **trusted local terminal** after setting the same `JWT_SECRET` in `.env` that the API uses:

```sh
TOKEN=$(npm run -s auth:token -- user-456)
```

Send `Authorization: Bearer $TOKEN` on reservation requests, or paste the token into the client sign-in form. `GET /api/v1/auth/me` verifies a token and returns its `userId`. Tokens expire after two hours; create a new token when one expires. The browser keeps it only in memory, so a reload signs out. Do not commit or share `JWT_SECRET` or tokens. The CLI is a demo operator tool; a real deployment needs a university identity provider and HTTPS.

## Contract and API

[docs/openapi.json](docs/openapi.json) is the authoritative contract (version 1.2.0).

| Method | Endpoint                             | Behavior                                                       |
| ------ | ------------------------------------ | -------------------------------------------------------------- |
| GET    | `/api/v1/health`                     | Process liveness, 200                                          |
| GET    | `/api/v1/auth/me`                    | Verified token identity, 200                                   |
| GET    | `/api/v1/resources`                  | Resource array; optional `type` and `isAvailable` filters      |
| POST   | `/api/v1/reservations`               | 201 created; 400 invalid input; 409 overlapping active booking |
| GET    | `/api/v1/reservations/user/{userId}` | All user bookings, including CANCELLED, 200                    |
| PATCH  | `/api/v1/reservations/{id}/confirm`  | 200 CONFIRMED; 404 unknown ID; 409 if already CANCELLED        |
| PATCH  | `/api/v1/reservations/{id}/cancel`   | 200 CANCELLED; 404 unknown ID                                  |

Errors use `{ "code": "VALIDATION_ERROR", "message": "..." }`, with `UNAUTHENTICATED`, `FORBIDDEN`, `DOUBLE_BOOKING`, `INVALID_TRANSITION`, `NOT_FOUND`, or `INTERNAL_ERROR` as appropriate. Reservation routes require a bearer token; create/list requests must use its student ID, and updates are scoped to its owner. Unknown routes and reservation IDs return JSON 404, and unexpected errors return a sanitized JSON 500.

### Run the Lab 2 regression examples

```sh
curl -i http://localhost:3000/api/v1/resources
curl -i 'http://localhost:3000/api/v1/resources?type=ROOM'
curl -i 'http://localhost:3000/api/v1/resources?type=STUDY_ROOM'
curl -i 'http://localhost:3000/api/v1/resources?type='

curl -i -X POST http://localhost:3000/api/v1/reservations \
  -H 'Content-Type: application/json' \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"resourceId":"res-101","userId":"user-456","startTime":"2027-01-01T10:00:00Z","endTime":"2027-01-01T11:00:00Z"}'

curl -i -H "Authorization: Bearer $TOKEN" http://localhost:3000/api/v1/reservations/user/user-456
```

With fresh data, the POST returns 201, a generated id, and PENDING status. Repeating it returns 409, including after restarting the API. If that example has already been booked, use an unused time interval to test another successful creation. The automated test suite uses its own isolated database and remains repeatable.

### Filters and status changes

```sh
curl -i 'http://localhost:3000/api/v1/resources?type=ROOM&isAvailable=true'

# Replace BOOKING_ID with the id returned by POST.
curl -i -X PATCH -H "Authorization: Bearer $TOKEN" http://localhost:3000/api/v1/reservations/BOOKING_ID/confirm
curl -i -X PATCH -H "Authorization: Bearer $TOKEN" http://localhost:3000/api/v1/reservations/BOOKING_ID/cancel
curl -i -H "Authorization: Bearer $TOKEN" http://localhost:3000/api/v1/reservations/user/user-456
```

Both PATCH routes take no body and return the full reservation with 200. Repeating the current state is idempotent, and confirming a cancelled reservation returns 409 `INVALID_TRANSITION`. After cancellation, POST can book the same slot again with a new ID.

### Data and booking behavior

- Types are ROOM, EQUIPMENT, LAB. A non-empty unmatched type (including STUDY_ROOM) returns 200 with `[]`; empty or repeated values return 400, preserving the reviewed Lab 2 behavior.
- `isAvailable` accepts exactly `true` or `false` and combines with `type` using AND; empty, repeated, or other values return 400. It is administrative availability, not availability for a requested time slot.
- API resource IDs remain strings such as `res-101`. The service looks up Resource's MongoDB `_id` and stores an ObjectId reference in Reservation.resourceId. Responses translate that reference back to the public ID and never expose `_id`, `__v`, or internal bookingVersion.
- Dates are stored as MongoDB dates and serialized as UTC ISO 8601 strings. Timezone offsets may normalize to `Z`; represented instants remain the same.
- Requests accept exactly resourceId, userId, startTime, endTime. Real calendar dates, required timezone, up to three fractional digits, and endTime > startTime are validated before persistence.
- PENDING and CONFIRMED reservations block overlaps. CANCELLED reservations remain in user history and do not block rebooking. Intervals are half-open `[startTime, endTime)`, so adjacent bookings are allowed.
- Status transitions are PENDING → CONFIRMED and PENDING or CONFIRMED → CANCELLED. CANCELLED is terminal. Status changes share the resource transaction with creation, including after a resource becomes administratively unavailable.
- The user endpoint returns all bookings, including CANCELLED history: Lab 4 asks for all of a student's bookings, whereas Lab 2 listed only active ones. `/confirm` exists because Lab 4 requires updates to both CONFIRMED and CANCELLED; `/cancel` is the route the lab names.
- A transaction first increments the resource's internal bookingVersion, then checks for an overlap and inserts the reservation. Concurrent transactions for the same resource conflict and retry, preventing the race in a bare find-then-create. MongoDB must support transactions: use the supplied replica set or an existing replica set/Atlas deployment, not a standalone mongod. Startup and `npm run seed` exit with an error when connected to a standalone server.
- Creating a reservation for an unknown or unavailable resource returns 400. Seeded `res-104` is unavailable.
- Reservation routes require a server-signed JWT. The caller still supplies `userId` in create/list requests, but it must match the verified token subject. Status changes look up both the booking ID and owner. All booking writes use the service to preserve conflict guarantees. Demo token issuance is local only; no production tenant isolation or SSO is claimed.

## Frontend

The client in [`client/`](client/) uses React, TypeScript, Vite, native fetch, and CSS Modules, and calls the authenticated API above. With the API running (see Quick start), open a **second terminal** at the repository root:

```sh
npm --prefix client run dev
```

Open **http://127.0.0.1:5173**. Vite proxies `/api` to the backend on **127.0.0.1:3000**, so no CORS middleware is needed. Set `CAMPUSHUB_API_ORIGIN` when starting Vite to use a different backend port.

- Filter available resources by Study rooms, Equipment, or Labs; choose **Reserve resource**.
- Select local start and end times, then **Create reservation**. An overlapping booking displays a specific conflict alert and keeps the form usable.
- **My Bookings** shows PENDING and CONFIRMED bookings, labeled by resource name (a resource taken out of service shows its ID). Cancel a booking to free its slot. The API keeps CANCELLED history; the client filters it out of this active-only view.
- Paste an operator-issued access token into **Campus Pass** to sign in. The API verifies the token and supplies the student ID. Sign out to switch students; the token is never persisted in browser storage.
- Loading, empty, validation, API, and network states are visible. Failed reads offer retry/refresh; failed mutations retain the form or booking and enable retry. In-flight mutations prevent duplicate clicks and sign-out during mutations.
- API responses are validated before display. API types come from `shared/contracts.d.ts` through `import type`; backend runtime code is never bundled into the browser.

### Frontend checks and production build

```sh
npm --prefix client run check
npm --prefix client test
npm --prefix client run build
npm --prefix client run preview
```

`client/` declares its own tooling, so these also work after `cd client && npm ci`. Preview the production build at **http://127.0.0.1:4173**, with the API still running on port 3000. The preview proxy is for local verification. The Docker frontend proxies `/api` to the backend on the Compose network. The Render static site embeds `VITE_API_ORIGIN` at build time, and the API allows only its configured `CLIENT_ORIGIN`.

## Testing

```sh
npx playwright install chromium firefox webkit  # Once per machine; see Linux note below.
npm test                # Backend Jest + regression, client unit, and Playwright E2E.
npm run test:backend    # Coverage-gated Jest and Node regression suites only.
npm run test:coverage   # Jest with whole-backend and critical-layer coverage gates.
npm run test:regression # Node architecture, model, and HTTP suite only.
```

`mongodb-memory-server` starts a disposable single-node replica set with WiredTiger, so the booking transactions run for real; it uses temporary storage rather than keeping every byte in RAM. The MongoDB binary (8.0.16, the same 8.0 series as the Compose image) is pinned in `package.json` under `config.mongodbMemoryServer`. `npm ci`, or the first test run, downloads it once (network access and a supported platform are required), and later runs reuse the cache. Each suite uses a generated `campushub_test_*` database and stops its server on teardown.

- `jest.config.ts` and `src/test/setup.ts`: Jest configuration and the ownership-checked database helper.
- `src/services/__tests__/`: service and validation cases, including 32 deterministic millisecond interval cases and eight concurrent duplicate booking attempts against real transactions.
- `src/routes/__tests__/`: Supertest HTTP cases.
- `src/tests/`: the original Node suite, which `src/test/run-regression.ts` runs against its own temporary replica set.
- Coverage includes production `src/` code, excluding tests, fixtures, and CLI scripts. The gate requires **81%** overall lines, statements, branches, and functions, plus 81% statements/branches separately for services and controllers. The latest run measured **86.11% lines, 85.98% statements, 90.90% branches, and 82.45% functions** overall; services and controllers were 100% on all four metrics. `server.ts` is launched in a separate process by browser tests, so its startup/shutdown paths are not counted by Jest. `coverage/index.html` is generated and ignored by Git.

### Browser reservation journeys

Run from the repository root:

```sh
npm ci
npm --prefix client ci
npx playwright install chromium firefox webkit
npx playwright test
```

Playwright starts the React dev server at `http://127.0.0.1:5179` and the Express API at `http://127.0.0.1:3109`. Keep both ports free. The API creates and seeds a temporary MongoDB replica set for the run. On Linux, use `npx playwright install --with-deps chromium firefox webkit` on the first install to include system libraries.

The [Gherkin scenarios](e2e/scenarios/reservation.feature) and [Playwright specs](e2e/reservation.spec.ts) cover a successful study-room booking and a second student's attempt to reserve an occupied printer. Use `npx playwright test --ui` to step through a journey.

## Containers and cloud deployment

`Dockerfile` and `client/Dockerfile` build production backend and Nginx frontend images. The full stack is defined in `docker-compose.yml` and retains the `campushub-lab3` MongoDB volume and replica set. Follow the [Docker Compose quick start](#docker-compose-complete-local-stack), or use the equivalent npm wrappers `npm run stack:up` and `npm run stack:down`. The API container listens on port 5000; `npm run db:up` starts only MongoDB for standard Node execution.

The live Render frontend, Docker API, and dedicated free MongoDB Atlas cluster are described in [docs/deployment.md](docs/deployment.md). Cloud secrets are configured in Render and kept in an ignored local `.env.production.local`; `render.yaml` contains only variable names and public URLs. The repository stays public so the instructor can open it.

## Continuous integration

`.github/workflows/ci.yml` runs high-severity dependency audits, lint, types, formatting, CI runner tests, build, backend coverage/regression, client unit tests, and Playwright browser tests on pushes/PRs to main. Test failures upload `test-results.log` and preserve the failed CI status. A separate job runs both browser journeys in Chromium, Firefox, and WebKit and uploads traces on failure.

For owner-authored, same-repository PRs changing only `reservation.service.ts`, the conditional auto-fix job runs a local Ollama `qwen2.5-coder:7b` model on the failure log, source and diff. No external model API key is needed. The runner loads from the trusted PR base, validates a bounded exact replacement, reruns the unchanged checks/tests/coverage, and only then pushes `fix/auto-heal-<run_id>` and creates a PR against the broken branch. An explicit workflow dispatch independently checks the repair branch because bot-created PRs do not trigger normal PR workflows.

The repository must enable GitHub's combined **Allow GitHub Actions to create and approve pull requests** setting for automatic PR creation. The workflow never approves or merges PRs. Repair evidence is retained as Actions artifacts for 30 days; copy important evidence into the repository for lasting review. Infrastructure or lint failures, forks, and broader changes require manual handling. Run `npm run ci:check` to verify the TypeScript orchestration and patch constraints.

## Commands

- `npm run db:up`: start local MongoDB and initialize/wait for the replica set.
- `npm run db:down`: stop/remove this project's containers, keeping the data volume.
- `npm run stack:up`: build and start the local frontend, backend, and MongoDB containers.
- `npm run stack:down`: stop the full stack while retaining MongoDB data.
- `npm run seed`: insert missing demo resources without resetting data.
- `npm run dev`: run TypeScript, loading `.env` if present.
- `npm run auth:token -- USER_ID`: issue a two-hour demo JWT from the configured secret on a trusted terminal.
- `npm audit --audit-level=high`: fail on high or critical backend dependency findings; use `npm --prefix client audit --audit-level=high` for the client.
- `npm run check`: strict type checking (including `shared/` declarations), architecture-aware ESLint, and Prettier.
- `npm test`: coverage-gated Jest, Node regression, client unit, and Playwright E2E suites.
- `npm run test:backend`: coverage-gated Jest and Node regression suites only (used by the backend CI job).
- `npm run test:coverage`: Jest coverage with >80% overall line/statement/branch/function gates and separate service/controller gates.
- `npm run test:regression`: original Node HTTP/database/model/architecture tests on their own ephemeral replica set.
- `npm run ci:check`: type-check and test the CI repair scripts in `.github/scripts/`.
- `npm run contract:lint`: validate the OpenAPI contract with pinned Redocly CLI.
- `npm run format`: format repository files.
- `npm run build`: compile to ignored `dist/`.
- `npm start`: run the compiled server.

## Architecture

```text
src/config/                  Environment parsing and connection lifecycle
src/app.ts                   Express wiring and async database initialization
src/server.ts                Listener startup and graceful shutdown
src/routes/                  Route-to-controller mappings only
src/controllers/             Extract input, call services, set HTTP responses
src/middleware/              JSON 404 and the central error handler (errorHandler.ts)
src/services/                Validation, queries, booking transactions, serialization
src/models/                  Mongoose schemas; Reservation.resourceId is an ObjectId
src/types/                   Backend-only route params and DomainError
src/scripts/seed.ts          CLI orchestration of the seed service
src/tests/                   Node regression suite: database, HTTP, and boundary probes
src/test/                    Jest database helper, fixtures, and regression launcher
src/**/__tests__/            Jest service and Supertest route suites
shared/contracts.d.ts        API types for the backend and client (type-only imports)
client/src/api/              Fetch wrapper, response guards, user-facing errors
client/src/hooks/            Reservation state and stale-response protection
client/src/components/       UI only; Workspace wires selection and refresh
```

ESLint rejects model/Mongoose/config imports from controllers and routes, HTTP-layer imports from services and models, and `process.env` access outside configuration. The backend runtime dependencies are Express, Mongoose, and jose. Models have no connections and controllers have no ORM queries or try/catch: Express 5 forwards rejected promises to `errorHandler.ts`.

API types are declared once in `shared/contracts.d.ts`. Because it is declaration-only, it adds nothing to `dist/` or the browser bundle, and `shared/tsconfig.json` type-checks it. In the client, `useBooking` and `useReservations` own reservation state and share the duplicate-submit guard, feedback, and busy cleanup in `useReservationMutation`; `useAsyncList` discards stale read responses.

## Agent context

`AGENTS.md` holds the canonical project rules, and `CLAUDE.md` imports it. `.cursorignore` keeps dependencies, build output, lockfiles, logs, source maps, generated artifacts, and historical lab records out of agent search. `.ignore` is a symlink to it, so ripgrep-based tools apply the same rules without extra flags. `docs/openapi.json` and `shared/contracts.d.ts` stay visible. Excluded files remain readable by explicit path; this is a search filter, not access control.

## Review records

- [VERIFICATION.md](VERIFICATION.md): Lab 1 checks and review.
- [docs/lab2-verification.md](docs/lab2-verification.md): Lab 2 checks, contract decisions, and review.
- [docs/lab3-verification.md](docs/lab3-verification.md): Lab 3 checks and the manual layer-isolation audit checklist.
- [docs/lab4-verification.md](docs/lab4-verification.md) and [docs/lab4-steering-log.md](docs/lab4-steering-log.md): Lab 4 checks, review, and agent steering log.
- [docs/lab5-verification.md](docs/lab5-verification.md): Lab 5 checks, browser audit, and review.
- [docs/lab6-verification.md](docs/lab6-verification.md): Lab 6 bloat audit, context measurements, regression checks, and review.
- [docs/lab7-verification.md](docs/lab7-verification.md) and [docs/lab7/coverage-summary.json](docs/lab7/coverage-summary.json): Lab 7 edge-case design, coverage report, and review.
- [docs/lab8-verification.md](docs/lab8-verification.md) and [docs/lab8/rejected-attempts.json](docs/lab8/rejected-attempts.json): Lab 8 CI baseline, break-and-fix runs, rejected model output, and review.
- [docs/lab9-verification.md](docs/lab9-verification.md): Lab 9 browser scenarios, cross-browser results, and review.
- [docs/security-audit.md](docs/security-audit.md) and [docs/security-scan-results.md](docs/security-scan-results.md): Lab 10 threat model, fixes, and scan evidence.
- [docs/deployment.md](docs/deployment.md): Lab 11 local containers, cloud URLs, deployment configuration, and live verification.
- [docs/prompt-trajectory-report.md](docs/prompt-trajectory-report.md): Lab 12 full-system audit, context evolution, steering analysis, and reflection draft.
