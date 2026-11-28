# TripSphere

TripSphere is a travel reservation platform for destination search, availability, room comparison, sandbox checkout, traveler itineraries and property operations.

## Run locally

```powershell
Set-Location 'D:\TripSphere'
$env:npm_config_cache = 'D:\TripSphere\.npm-cache'
$env:NEXT_TELEMETRY_DISABLED = '1'
npm.cmd ci
npm.cmd run dev
```

Open http://127.0.0.1:4318. Choose Traveler, Second traveler, Property manager, Support agent or Administrator in the sign-in dialog. Loopback mode provides fictional accounts. It stores data in embedded PostgreSQL under `.data/tripsphere`. Set `TRIPSPHERE_EPHEMERAL=1` for disposable data. To use the compiled UI, run `npm.cmd run build` then `npm.cmd start`.

To use native PostgreSQL, set `DATABASE_URL` to an empty database on PostgreSQL 16 or newer. The application runs the idempotent schema in `db/001.sql` and seeds fictional properties and users at startup. Set `PROCESSING_URL` and `SERVICE_KEY` to use FastAPI. The lightweight preview uses equivalent Node pricing and ranking without these variables.

## Run the service stack

```powershell
Copy-Item .env.example .env
# Set unique account passwords, database password and the service key in .env.
docker compose up --build -d
docker compose ps
```

Compose uses the above app URL, a PostgreSQL server, Redis, FastAPI, the queue worker and a Mailpit inbox at http://127.0.0.1:8025. Set Docker Desktop's storage to D: before downloading images if C: is low on space. Use `DEMO_MODE=0` and separate high-entropy credentials outside the loopback demonstration.

## Verify

```powershell
npm.cmd test
npm.cmd run build
python -m pip install -r services/pricing/requirements.txt
python -m pytest -q services/pricing
python services/pricing/benchmark.py
$env:BROWSER_CHANNEL = 'msedge'
npm.cmd run test:e2e
```

Use `TEST_DATABASE_URL` for API tests against a fresh disposable PostgreSQL database. These tests create and mutate fixtures. See `docs/review.md` for a demo script, `docs/architecture.md` for diagrams, `docs/operations.md` for incident and deployment procedures, and the OpenAPI and Postman files in `docs` for request contracts.

## Scope

Payments and refunds are simulated. External payment sandbox credentials and callbacks, map geocoding, inventory synchronization, hosted CI/CD, public deployment and public recovery evidence are pending. The stack captures transactional email through Mailpit when Compose is running. SMTP uses a deterministic message ID, with possible duplicate delivery if the process crashes after sending and before updating the outbox. Travel dates use India Standard Time and currency amounts use INR paise.

## Photos

The property photos are illustrative. Hero by Ramsankar S R, Kerala by Dileep M, and Jaipur by Dewang Gupta, via Unsplash. Beach and mountain photos via Unsplash.

- https://unsplash.com/photos/1jqF6xG_W0A
- https://unsplash.com/photos/rv5ddI1WyCw
- https://unsplash.com/photos/AP-b1xyQwSo
- https://images.unsplash.com/photo-1507525428034-b723cf961d3e
- https://images.unsplash.com/photo-1464822759023-fed622ff2c3b
