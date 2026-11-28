# TripSphere architecture

```mermaid
flowchart LR
  Browser --> Next["Next.js App Router"]
  Next --> API["Express booking API"]
  API --> DB["PostgreSQL / PGlite"]
  API --> Processing["FastAPI quote and ranking"]
  DB --> Worker["Outbox and BullMQ worker"]
  Worker --> Redis
  Worker --> SMTP["SMTP / Mailpit"]
```

```mermaid
erDiagram
  USERS ||--o{ SESSIONS : authorizes
  USERS ||--o{ PROPERTIES : manages
  USERS ||--o{ HOLDS : owns
  PROPERTIES ||--o{ ROOMS : contains
  PLANS ||--o{ ROOMS : prices
  ROOMS ||--o{ HOLDS : reserves
  HOLDS ||--o| PAYMENTS : records
  HOLDS ||--o| BOOKINGS : confirms
  BOOKINGS ||--o{ GUESTS : includes
  BOOKINGS ||--o{ NOTIFICATIONS : queues
```

```mermaid
sequenceDiagram
  Traveler->>Express: Search rooms for dates
  Express->>PostgreSQL: Filter availability
  Express->>FastAPI: Rank bounded catalogue
  Traveler->>Express: Request hold
  Express->>FastAPI: Price stay
  Express->>PostgreSQL: Lock room and insert hold
  Traveler->>Express: Simulate payment
  Express->>PostgreSQL: Lock room and atomically store result
  Express-->>Traveler: Return reservation or decline
  Worker->>PostgreSQL: Read pending confirmation or cancellation
  Worker->>SMTP: Send sandbox email
```

Express owns authoritative business rows. FastAPI owns pricing and ranking and stores no customer data. Parameterized SQL makes transaction scope and the inventory predicate explicit.

Intervals are arrival-inclusive and departure-exclusive. Hold and payment operations serialize on the same room row. When creating a hold, Express rechecks availability after acquiring the lock. Declined payments consume the hold in the same transaction as the recorded outcome. Replaying the same payment reference returns its recorded result. Cancellation locks the booking and updates refund and outbox records in one transaction.

Pricing uses integer INR paise and rounds half-up. November through February nights use 120 percent of base rate. Each guest above two adds 700 rupees per night. A stay of seven or more nights receives a 10 percent discount, then simulated tax adds 12 percent. Cancellations less than 24 hours before 14:00 IST check-in incur 25 percent. FastAPI ranks by descending rating, ascending nightly rate, and stable property identifier. Destination counts describe the bounded catalogue received.
