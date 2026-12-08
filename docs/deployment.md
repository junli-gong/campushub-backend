# Lab 11 deployment

## Public endpoints

- Application: https://junli-campushub.onrender.com
- API health check: https://junli-campushub-api.onrender.com/api/v1/health
- Source repository: https://github.com/junli-gong/campushub-backend

The repository is public by the student's choice so the instructor can open it directly. The Lab 11 handout requests a private repository; this accessibility choice is recorded here for clarity.

## Architecture

The React application is built into a Render static site. Its `VITE_API_ORIGIN` points to the Render Docker API. The API allows browser requests from the exact static-site origin using `CLIENT_ORIGIN`. It connects over TLS to a dedicated MongoDB Atlas M0 cluster (`campushub`) in the **CampusHub Lab 11** project. The Atlas user has `readWrite` access only to the `campushub` database. Four demonstration resources are inserted idempotently at API startup. No database URI, password, or JWT secret is stored in this repository.

`render.yaml` declares both Render services and their environment-variable names for reproducible deployments. The live services track `main` and deploy new commits automatically. Set `MONGODB_URI` and `JWT_SECRET` as secret environment variables on the API service before first deployment; `CLIENT_ORIGIN` must match the live site URL. The static-site build embeds `VITE_API_ORIGIN`, so changes to the API URL require a new frontend build. Render reports shared Oregon outbound ranges `74.220.48.0/24` and `74.220.56.0/24` for this API service. Add both to the dedicated Atlas project access list before deploying the API; do not add `0.0.0.0/0`. The local machine's IP is separately allowlisted only for database initialization and maintenance.

## Local containers

The root `Dockerfile` compiles TypeScript in a build stage and copies only compiled output plus production dependencies into a Node 26 Alpine runtime, running as the `node` user. `client/Dockerfile` builds Vite and serves static assets with Nginx. Node 26 satisfies this project's `>=24.21` requirement; the handout's Node 20 example would not.

1. Put a random `JWT_SECRET` of at least 32 bytes in ignored `.env`. The optional `CAMPUSHUB_API_HOST_PORT` selects the host API port; it defaults to 5000.
2. Run `npm run stack:up` (equivalent to `docker compose up --build -d`).
3. Open `http://localhost:3000` and `http://localhost:5000/api/v1/health` (or the chosen API port). Nginx forwards same-origin `/api/` calls to `backend:5000` on the Compose network.
4. Run `npm run stack:down` when finished. This retains the `campushub-lab3` MongoDB volume and reservation data. Never use `down -v` for routine verification.

The database uses MongoDB 8 with a single-node replica set because reservations use transactions. The Compose project and existing volume name remain compatible with prior labs. `npm run db:up` still starts only MongoDB and its replica-set initializer for non-containerized development.

## Verification

- Both production Docker images built locally; `docker compose config --quiet` passed.
- The three local containers reached ready state. Through `http://localhost:3000`, the frontend loaded, health and resource requests succeeded, and an authenticated reservation was created (`201`), listed (`200`), and cancelled (`200`). A permitted CORS preflight returned `204`.
- `npm run check`, `npm test` (100 Jest tests and 24 Node regression tests), client lint/types/tests/build, and six Playwright browser scenarios passed.
- The Render Blueprint configuration passed `render blueprints validate`.
- Live public-browser reservation confirmation: **pending API network allowlist and redeployment**.

Render's free API service can sleep after inactivity, so its first health check may take longer to respond. Atlas M0 and Render free-tier limits apply to this demonstration deployment.
