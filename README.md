# TripSphere

TripSphere is a travel-booking demo for finding stays across India, comparing rooms, placing a temporary hold, and managing a reservation. It includes a traveler itinerary and a staff portal for property inventory.

![TripSphere Explore page with dates, guest count and available stays](docs/images/explore.png)

## Try the demo

**Prerequisite:** Node.js 20.9+ and npm. Run these commands from the repository root:

```bash
npm ci
npm run dev
```

Open [TripSphere on localhost](http://127.0.0.1:4318/).

1. Sign in as **Traveler**, search for **Goa**, and select one guest.
2. Open **Palm House Goa**, compare rooms, and select a room to create a hold.
3. Simulate payment and open **My trips** to see the itinerary. Cancel the booking to see the simulated refund.
4. Switch to **Property manager**, open **Staff portal**, and try pausing and resuming a room.

The default preview is loopback-only and uses fictional accounts, embedded PostgreSQL (PGlite), and a payment simulator. Selecting an account creates a session without asking for a password in this mode. Data is saved in `.data/tripsphere`. Set `TRIPSPHERE_EPHEMERAL=1` for disposable demo data.

## Architecture

| Layer | Responsibility |
| --- | --- |
| Next.js, React, TypeScript and TanStack Query | Search, checkout, itinerary and staff UI |
| Express, Zod and PostgreSQL | Booking rules, sessions, inventory, payments and notification records |
| FastAPI and Pydantic | Seasonal pricing, ranking and destination analytics |
| Redis, BullMQ and Mailpit | Queued confirmation and cancellation email in the Compose sandbox |

Room holds expire after five minutes. Booking transactions lock the room and check for overlapping stays using an inclusive arrival date and exclusive departure date. A simulated decline releases the hold without confirming a booking. Payment retries and repeated cancellations return the recorded result.

The API uses HTTP-only session cookies, server-side role and ownership checks, session rotation and logout. With `DEMO_MODE=0`, sign-in requires a configured password for the selected account. The demo has a fixed account list. For diagrams and data ownership, see [Architecture](docs/architecture.md).

## Run the full stack

Copy [.env.example](.env.example) to `.env` and set unique account passwords, a database password, and a private service key. With Docker and Docker Compose installed, run:

```bash
docker compose up --build -d
docker compose ps
```

The app is at [localhost:4318](http://127.0.0.1:4318/) and Mailpit is at [localhost:8025](http://127.0.0.1:8025/). The app applies the [database schema](db/001.sql) and seeds fictional properties at startup. To use native PostgreSQL 16+ without Compose, set `DATABASE_URL`. Set `PROCESSING_URL` and `SERVICE_KEY` to connect to FastAPI. The lightweight demo uses local pricing and ranking when the service is unconfigured.

## Test and inspect

```bash
npm test
npm run build
python -m pip install -r services/pricing/requirements.txt
python -m pytest -q services/pricing
npx playwright install chromium
npm run test:e2e
```

Set `TEST_DATABASE_URL` to a fresh disposable PostgreSQL database to run the API suite against native PostgreSQL. The suite creates and updates fixtures. Local verification covered overlapping holds, expiry, declined payment, payment replay, booking ownership, cancellation, a processing outage, and PostgreSQL backup restore.

- [OpenAPI specification](docs/openapi.json) and [Postman collection](docs/tripsphere.postman_collection.json)
- [Local review checklist](docs/review.md)
- [Deployment, backup and incident runbook](docs/operations.md)
- [GitHub Actions workflow](.github/workflows/ci.yml)

## Project status

Payments and refunds use a simulator. External payment callbacks, public deployment, production monitoring, geocoding, and live hotel inventory synchronization are pending. Docker Compose configuration was validated locally. Runtime verification covered the app, native PostgreSQL and FastAPI.

Destination photos are illustrative. Kerala hero by [Ramsankar S R](https://unsplash.com/photos/1jqF6xG_W0A), Kerala catalogue by [Dileep M](https://unsplash.com/photos/rv5ddI1WyCw), and Jaipur catalogue by [Dewang Gupta](https://unsplash.com/photos/AP-b1xyQwSo), via Unsplash. The illustrative [beach](https://images.unsplash.com/photo-1507525428034-b723cf961d3e) and [mountain](https://images.unsplash.com/photo-1464822759023-fed622ff2c3b) photos are also from Unsplash.
