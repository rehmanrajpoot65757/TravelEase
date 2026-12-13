# TravelEase

TravelEase is a MERN travel booking academic project for Bus, Train and Flight journeys. The existing React/Vite screens now use the Express API for authentication, journey search, booking, profile, operator and admin workflows.

## Project structure

```text
src/                         React + Vite application and API/socket clients
server/server.js             Express and Socket.IO entry point
server/models/               User, Journey, Booking and Payment schemas
server/routes/               Auth, user, journey, booking, payment and admin APIs
server/middleware/           JWT authorization and centralized API errors
server/realtime/             Private Socket.IO event emitters
server/test/                 Node test-runner model and HTTP checks
server/Dockerfile             Backend image
server/docker-compose.yml    Backend, frontend and MongoDB services
```

## Local development

Use Node.js 22 and MongoDB Atlas or another MongoDB deployment that supports transactions.

1. Install frontend packages from the repository root: `npm ci`.
2. Install backend packages: `npm ci --prefix server`.
3. Copy `server/.env.example` to `server/.env` if it does not exist. Set `MONGO_URI` and a private random `JWT_SECRET` of at least 32 characters. Set `PAYMENT_MODE=sandbox` only when you want to enable the explicitly simulated payment endpoint.
4. Start the backend in one terminal: `npm run dev --prefix server`.
5. Copy the root `.env.example` to `.env` if needed. Start Vite in another terminal: `npm run dev`.

Vite development uses `http://localhost:5000/api`; production builds never fall back to localhost and use the same-origin `/api` path if no URL is configured. For Vercel with a separately hosted backend, set `VITE_API_BASE_URL` to the deployed backend's full `/api` URL and `VITE_SOCKET_URL` to that backend's origin. These Vite variables are embedded at build time, so save them in Vercel and redeploy after changing them. Configure the backend's `CLIENT_ORIGIN` to the exact deployed frontend origin.

### First admin account

Register a normal customer account, then promote that account using an administrator-controlled environment setting:

```powershell
$env:ADMIN_EMAIL = "the-registered-account@example.com"
npm run make:admin --prefix server
Remove-Item Env:ADMIN_EMAIL
```

The script reads `MONGO_URI` from the backend environment and does not accept a password or create a public admin-registration path.

## API and authentication

See [API documentation](docs/API.md). Protected routes use `Authorization: Bearer <JWT>`. Public registration always creates a customer. Admin/operator roles are assigned by an existing admin or the one-time local promotion script.

## Payment limitation

There is no payment gateway configured. `POST /api/payments/sandbox` only records an explicitly labeled `test_succeeded` or `test_failed` simulation when `PAYMENT_MODE=sandbox`. It does not contact a processor, collect card information, or move money. Admin revenue reports separate sandbox totals from real revenue, which remains zero until a real gateway is integrated.

## Docker

Docker Compose uses a separate `server/.env.docker` file so local Atlas settings in `server/.env` remain unchanged. Its MongoDB service runs as a single-node replica set, which supports the transaction-based booking and inventory routes. The health check initializes the replica set on first startup and waits until it is primary. MongoDB is internal to the Compose network and persists in the existing `mongo_data` named volume; changing the MongoDB startup command does not remove or reset that volume.

```powershell
cd server
if (!(Test-Path .env.docker)) { Copy-Item .env.docker.example .env.docker }
# Set a private JWT_SECRET in .env.docker before starting.
docker compose up --build -d
docker compose ps
docker compose logs -f backend frontend mongo
```

The containerized app is served at `http://localhost:5174`; the backend is published at `http://localhost:5001` to avoid conflicting with the normal local development server on port 5000. To apply the replica-set startup configuration to an existing Compose deployment, run `docker compose up --build -d`; this recreates containers as needed but preserves the named data volume. To stop without deleting persistent data, run `docker compose stop`. Do not use `down -v` unless you intend to remove the MongoDB volume.

## Tests and CI

Run frontend production build and backend checks:

```powershell
npm run build
npm test --prefix server
```

The GitHub Actions workflow runs those checks on pushes and pull requests to `main` or `master`. It does not deploy; deployment credentials and target hosting have not been provided.

Database-backed API integration tests are opt-in and require `TEST_MONGO_URI` to point to a disposable database whose name contains `test`. They create and remove only uniquely identified test records in that database. For the Compose MongoDB, run them with `docker compose exec -e TEST_MONGO_URI='mongodb://mongo:27017/travelease_test?replicaSet=rs0' backend npm test`.

## Current limitations

- The sandbox payment is only a test record, not a real payment.
- Socket.IO and transactional seat updates require a running MongoDB deployment with transaction support.
- The normal backend test run skips database-backed tests unless `TEST_MONGO_URI` is supplied. The opt-in integration test exercises transactions and duplicate booking requests against a dedicated test database.
- No Vercel/backend deployment has been run from this workspace.
