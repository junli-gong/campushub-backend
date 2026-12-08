# CampusHub

CS 5500 Labs 1–11: a MongoDB-backed reservation API, React client, authenticated bookings, browser tests, security audit, and containerized cloud deployment.

## Setup

Requires Node.js >=24.21.0, npm >=11.19.1, and Docker Desktop running (or another MongoDB replica set).

```sh
npm ci
npm --prefix client ci
cp .env-example .env
npm run db:up
npm run seed
# Set JWT_SECRET in .env to a random value from: openssl rand -hex 32
npm run dev
```

If you already have `.env`, merge the settings from `.env-example` instead of overwriting your configuration. The first `db:up` downloads the MongoDB image, starts a single-node `rs0` replica set, and waits for initialization. MongoDB is exposed only on `127.0.0.1:27017` and uses a persistent Docker volume. The local database has no authentication; it is a development environment.

The API requires a real replica set **and seeded resources**; the application has no in-memory fallback. The seed command inserts missing `res-101` through `res-104` without overwriting existing resources or deleting reservations. Restarting the API retains bookings. Startup connects and initializes model indexes before opening the HTTP port; a failed connection exits with an error.

`PORT` defaults to 3000. `MONGODB_URI` and a random `JWT_SECRET` of at least 32 bytes are required. Tests start their own temporary replica sets and need no `.env`, Docker, or existing database (see [Testing](#testing)). Environment reads are centralized in `src/config/environment.ts`.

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

The client in [`client/`](client/) uses React, TypeScript, Vite, native fetch, and CSS Modules, and calls the authenticated API above. With the API running (see Setup), open a **second terminal** at the repository root:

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
npm test                 # Jest suites, then the Node regression suite
npm run test:coverage    # Jest with coverage gates; same result as npx jest --coverage
npm run test:regression  # Node architecture, model, and HTTP suite only
```

`mongodb-memory-server` starts a disposable single-node replica set with WiredTiger, so the booking transactions run for real; it uses temporary storage rather than keeping every byte in RAM. The MongoDB binary (8.0.16, the same 8.0 series as the Compose image) is pinned in `package.json` under `config.mongodbMemoryServer`. `npm ci`, or the first test run, downloads it once (network access and a supported platform are required), and later runs reuse the cache. Each suite uses a generated `campushub_test_*` database and stops its server on teardown.

- `jest.config.ts` and `src/test/setup.ts`: Jest configuration and the ownership-checked database helper.
- `src/services/__tests__/`: service and validation cases, including 32 deterministic millisecond interval cases and eight concurrent duplicate booking attempts against real transactions.
- `src/routes/__tests__/`: Supertest HTTP cases.
- `src/tests/`: the original Node suite, which `src/test/run-regression.ts` runs against its own temporary replica set.
- Coverage includes every production file in `src/services/` and `src/controllers/`; each directory must reach 81% statements and branches. `coverage/index.html` is generated and ignored by Git.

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

`Dockerfile` and `client/Dockerfile` build production backend and Nginx frontend images. The full stack is defined in `docker-compose.yml`; it retains the existing `campushub-lab3` MongoDB volume and replica set. Put a random `JWT_SECRET` in the ignored `.env` before starting it:

```sh
npm run stack:up
# Frontend: http://localhost:3000
# API health: http://localhost:5000/api/v1/health
npm run stack:down
```

The API container listens on port 5000. If host port 5000 is busy, set `CAMPUSHUB_API_HOST_PORT=5050` in `.env` and use that port for direct API checks; the frontend still proxies to the API container. `stack:down` retains the MongoDB data volume. `npm run db:up` starts only MongoDB and its replica-set initializer for the non-containerized development flow.

The live Render frontend, Docker API, and dedicated free MongoDB Atlas cluster are described in [docs/deployment.md](docs/deployment.md). Cloud secrets are configured in Render and kept in an ignored local `.env.production.local`; `render.yaml` contains only variable names and public URLs. The repository stays public so the instructor can open it.

## Continuous integration

`.github/workflows/ci.yml` runs high-severity dependency audits, lint, types, formatting, CI runner tests, build, application tests and coverage on pushes/PRs to main. Test failures upload `test-results.log` and preserve the failed CI status. A separate job runs both browser journeys in Chromium, Firefox, and WebKit and uploads traces on failure.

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
- `npm test`: Jest service and Supertest HTTP tests, then `npm run test:regression`.
- `npm run test:coverage`: Jest coverage with >80% statement/branch gates for services and controllers.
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
