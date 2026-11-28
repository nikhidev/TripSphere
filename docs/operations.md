# Operations

## Deployment

Provision a host and DNS record. Use non-demo account secrets, set `COOKIE_SECURE=1`, launch Compose, and deploy Caddy with `TRIPSPHERE_DOMAIN` and `ops/Caddyfile`. Expose Caddy on 80 and 443. Keep PostgreSQL, Redis, FastAPI and Mailpit private. Check DNS, TLS, cookies, health and readiness, and collect the hosted CI results before issuing a release.

## Backup and restore

Create a custom-format archive with `docker compose exec -T db pg_dump -U tripsphere -Fc tripsphere`. Use binary-safe redirection. Restore into a disposable PostgreSQL database with `pg_restore --exit-on-error --no-owner`. Compare property, room and reservation counts and record restore time. Use encrypted off-host copies in production. A local PostgreSQL dump and restore is recorded in the submission evidence.

## Incident drills

- Double booking or stale inventory. Find the room and date interval. Compare expiration and booking state. Reproduce concurrent holds against a disposable database and verify there is a single winner.
- Payment mismatch. Compare the simulator reference and stored result. Replay the same reference and outcome. For any future external provider, reconcile with its authoritative status before issuing a refund.
- Cancellation failure. Check the check-in cutoff and booking state. Retry a cancelled booking and verify the amount remains unchanged.
- Processing outage. Look up the request ID, inspect health and service configuration, restore FastAPI, and retry the read. The API exposes 503 while processing is unavailable.
- Notification failure. Inspect the BullMQ job and outbox record. Fix SMTP connectivity, then retry the original job and verify the sandbox inbox and delivery timestamp.

The automated test suite exercises booking overlap, expiry, decline, duplicate capture, cancellation replay and processing outage. Full provider incident drills, monitoring alerts, hosted deployment and cloud recovery require separate execution evidence.
