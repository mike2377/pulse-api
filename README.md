# Pulse API - Uptime Monitor & Public Status Page

A fully functional uptime monitoring service built with **Node.js, Express 5, and PostgreSQL**. Operators register URLs to watch with a polling interval, the system checks them automatically on schedule, records every check as time-series data, opens and resolves incidents on state transitions, and exposes a public status page.

---

## 🎯 Project Goals

This project aims to:

- Build a **background scheduler** that polls registered URLs on their configured interval
- Implement **outbound `fetch` calls with timeouts** using `AbortSignal.timeout()`
- Handle **every failure mode** cleanly: non-2xx responses, network errors, and timeouts - without crashing the scheduler
- Record every check as **time-series data** (ok/fail, status code, latency, error message)
- Manage **incident lifecycle transactionally**: open on up→down transition, resolve on down→up - without duplicates
- Compute **uptime % and latency percentiles** (avg + p95) via SQL window/aggregate functions
- Expose a **public status page** aggregating the state of all active monitors + open incidents
- Validate every input with **Zod at the boundary** and use parameterized SQL everywhere
- Test the whole contract, including **scheduler failure paths** (timeout, non-2xx) and a security regression
- Document the API with **OpenAPI 3.0.3** + Swagger UI at `/docs`

---

## 🚀 Key Features

### Monitor Management

- `POST /monitors` with `{ name, url, interval_seconds?, expected_status? }`
- **Intervals** 10 - 3600s (default 60s), expected HTTP code 100–599 (default 200)
- **URL validation** at the boundary, only http(s) accepted
- `PATCH /monitors/:id` to change interval, URL, expected status, or toggle `is_active`
- `DELETE /monitors/:id` cascades to checks and incidents
- **Keyset pagination** on `GET /monitors`, no `OFFSET`

### ⏱️ Background Scheduler

- A **5-second tick loop** runs in the server process (`setInterval`)
- Each tick finds **due monitors**: those whose last check is older than `interval_seconds`, or who never had a check
- Each due monitor is checked with **`fetch` + `AbortSignal.timeout(5000)`** - a 5s timeout cap
- Every failure mode is caught: the scheduler **never crashes** because a target URL is down
- A `tick()` function is exported so it can be tested **in isolation** without waiting for real intervals

### Failure Classification

The `checks` table records **four distinct outcomes**:

- `ok: true` - expected status code received, latency recorded
- `ok: false, status_code: 500` - wrong HTTP response (got a reply, wrong code)
- `ok: false, status_code: null, error: 'Request timed out'` - timeout (no reply)
- `ok: false, status_code: null, error: '...'` - network error (DNS, connection refused, etc.)

### 🚨 Incident Lifecycle

- **Up → Down**: open an incident (`resolved_at = NULL`)
- **Down → Up**: resolve the incident (`resolved_at = now()`)
- **Down → Down**: do **nothing**, no duplicate incidents
- **Up → Up**: do **nothing**
- Handled inside a **single transaction** with `SELECT ... FOR UPDATE` on the incident row, so concurrent checks can't race

### Check History & Pagination

- `GET /monitors/:id/checks?after=&limit=`, **keyset-paginated** time-series
- `GET /monitors/:id/checks.csv`, **streamed CSV** of the full log
- Returns `{ data, next_cursor }`; `next_cursor` is `null` at the end

### Uptime Aggregation (SQL)

- `GET /monitors/:id/uptime?window=24h` returns:
  - `total_checks` - count in window
  - `successful_checks` - count of `ok = true`
  - `uptime_percentage` - `ROUND(success/total * 100, 2)` as a float
  - `avg_latency_ms` - average latency
  - `p95_latency_ms` - 95th percentile via **`PERCENTILE_CONT(0.95)`**
- Supported windows: `1h`, `24h`, `7d`, etc.

### 🌐 Public Status Page

- `GET /status` composes the current state of all active monitors + their open incidents in one document
- Status is computed: `up` if latest check is OK, `down` if it failed or an incident is open, `unknown` if no check yet
- Single JSON response, no auth required

### 💚 Health Check

- `GET /health` runs `SELECT 1` against the DB
- **200** `{ status: "ok", database: "ok" }` when live, **503** when the DB is unreachable

---

## 🛡️ Signature Feature: Scheduler + Failure Handling + Incident Lifecycle

The core lesson of this project is **making outbound calls safely and handling their failures**.

### 1. Safe outbound fetch

```javascript
const res = await fetch(monitor.url, { signal: AbortSignal.timeout(5000) })
```

Every check is **bounded by a 5-second timeout**. A monitored URL that hangs cannot block the scheduler or leave dangling connections.

### 2. Failure classification

The scheduler distinguishes **non-2xx responses** from **network failures / timeouts**:

```javascript
try {
  const res = await fetch(monitor.url, { signal: AbortSignal.timeout(5000) })
  statusCode = res.status
  ok = (statusCode === monitor.expected_status)
  if (!ok) error = `Expected status ${monitor.expected_status}, got ${statusCode}`
} catch (err) {
  error = err.name === 'TimeoutError' ? 'Request timed out' : err.message
}
```

Both outcomes record `ok = false` — but with **different `error` and `status_code` values**, so the time-series can be analyzed.

### 3. Transactional incident lifecycle

Opening or resolving an incident is guarded by a **`SELECT ... FOR UPDATE`** inside a transaction, which prevents the race where two concurrent checks could both try to open an incident for the same monitor:

```sql
BEGIN;
SELECT id FROM incidents WHERE monitor_id = $1 AND resolved_at IS NULL FOR UPDATE;
-- If no row and !ok  → INSERT a new incident
-- If row exists and ok → UPDATE resolved_at = now()
COMMIT;
```

**Proof:** `test/scheduler.test.js` exercises all three paths:

1. Non-2xx response records a failed check and **opens one** incident
2. Timeout records a failed check with `'Request timed out'` and **opens one** incident
3. Recovery records a successful check and **resolves** the incident — with **no second incident** created

---

## 🛠 Tech Stack

### Languages & Frameworks

- **Node.js (ESM)** ≥ 20 - native `fetch`, `AbortSignal.timeout`, `node:test`
- **Express 5** — native async error handling
- **PostgreSQL 16**

### Libraries

- **pg** - PostgreSQL driver with connection pooling
- **Zod** - boundary validation
- **Swagger UI Express** - interactive documentation
- **yaml** - OpenAPI YAML parsing

### Dev Tools

- **node:test** - built-in test runner
- **supertest** - HTTP assertions
- **ESLint** + **StandardJS** + **Prettier**

---

## 📊 Database Schema

```sql
CREATE TABLE monitors (
  id INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  url TEXT NOT NULL,
  interval_seconds INTEGER NOT NULL DEFAULT 60
    CHECK (interval_seconds BETWEEN 10 AND 3600),
  expected_status INTEGER NOT NULL DEFAULT 200,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE checks (
  id INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  monitor_id INTEGER NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ok BOOLEAN NOT NULL,
  status_code INTEGER,
  latency_ms INTEGER,
  error TEXT
);

-- Time-series index (queries filter by monitor and time)
CREATE INDEX checks_monitor_id_checked_at_idx ON checks (monitor_id, checked_at DESC);

CREATE TABLE incidents (
  id INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  monitor_id INTEGER NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ,
  cause TEXT
);

-- Index to find open incidents quickly
CREATE INDEX incidents_monitor_id_resolved_at_idx ON incidents (monitor_id, resolved_at);
```

---

## 📁 Project Structure

```text
pulse-api/
├── .github/
│   └── workflows/
│       └── linter.yml
├── images
│   ├── checks-log.png
│   ├── post-monitor.png
│   ├── response-post-monitor.png
│   ├── status-page.png
│   ├── ui.png
│   └── uptime-stats.png
├── scripts
│   ├── db-setup.js
│   └── seed.js
├── src
│   ├── app.js
│   ├── config.js
│   ├── db
│   │   └── schema.sql
│   ├── db.js
│   ├── middleware
│   │   └── errorHandler.js
│   ├── routes
│   │   ├── incidents.js
│   │   ├── monitors.js
│   │   └── status.js
│   ├── schemas
│   │   └── monitorSchemas.js
│   ├── server.js
│   ├── services
│   │   ├── incidentService.js
│   │   ├── monitorService.js
│   │   └── schedulerService.js
│   └── utils
│       ├── csv.js
│       └── errors.js
├── test
|   ├── checks.test.js
|   ├── helpers.js
|   ├── incidents.test.js
|   ├── monitors.test.js
|   ├── scheduler.test.js
|   ├── security.test.js
|   └── setup.js          # SQL injection regression
├── .env.example                    # Environment variables template
├── .nvmrc                          # Node version (20)
├── eslint.local.config.js
├── openapi.yaml
├── package.json
├── package-lock.json
├── README.md
```

---

## 🌐 Live Demo

- **API URL**: <https://pulse-api-7ei3.onrender.com>
- **Swagger UI**: <https://pulse-api-7ei3.onrender.com/docs>

> ⚠️ *When hosted on Render's free tier, the first request may take 30-60 seconds (cold start).*

---

## 📸 Screenshots

![Swagger UI - Pulse API](images/ui.png)

### Create a Monitor (`POST /monitors`)

| Request | Response (201 Created) |
| :---: | :---: |
| ![POST /monitors](images/post-monitor.png) | ![Response](images/response-post-monitor.png) |

### Public Status Page Aggregation (`GET /status`)

![GET /status](images/status-page.png)

### Monitor Checks Log (`GET /monitors/:id/checks`)

![Checks log](images/checks-log.png)

### Uptime & Latency Stats (`GET /monitors/:id/uptime`)

![Uptime stats](images/uptime-stats.png)

---

## 🚀 Getting Started (Local)

### Prerequisites

- Node.js ≥ 20 (`node --version`)
- PostgreSQL ≥ 15 (`pg_isready`)
- A database user with `CREATEDB` privilege

### Installation

```bash
# 1. Clone the repository
git clone https://github.com/mike2377/pulse-api.git
cd pulse-api

# 2. Install dependencies
npm install

# 3. Create the databases
createdb pulse
createdb pulse_test

# 4. Configure environment
cp .env.example .env
# Edit .env with your DATABASE_URL and TEST_DATABASE_URL

# 5. Apply schema
npm run db:setup

# 6. Start the development server
npm run dev
```

The API is available at `http://localhost:3000`.
Swagger UI: `http://localhost:3000/docs`

### Useful Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start server with `--watch` (scheduler included) |
| `npm start` | Start server (production) |
| `npm test` | Run all tests against `pulse_test` |
| `npm run lint` | Run ESLint |
| `npm run db:setup` | Apply `schema.sql` to the DB |
| `npm run seed` | Insert demo monitors |

---

## 🧪 Testing

```bash
npm test
```

Runs `node:test` against `pulse_test`. Covers:

- **Contract tests:** CRUD + pagination + validation for `/monitors`
- **Checks listing & uptime aggregate:** pagination + `uptime_percentage` + `avg_latency_ms`
- **Incident lifecycle:** transactional open/resolve with no duplicates
- **Scheduler failure modes:** non-2xx response, timeout, recovery — asserts `ok` value, `error` field, and incident state
- **Status page aggregation:** `/status` returns correct state for each monitor
- **Security regression:** SQL injection attempt in monitor fields is stored literally and the table survives

---

## ⏱️ Scheduling Approach

This is an **in-process, single-instance scheduler**:

1. `setInterval(() => tick(), 5000)` runs every 5 seconds in `src/server.js`.
2. Each `tick()` **queries for due monitors** in one SQL call: active monitors whose latest check is older than `interval_seconds`, or who have never been checked.
3. Each due monitor is checked **sequentially** in the tick (a 50-monitor tick takes ~5s at worst, well under the tick interval).
4. **No distributed coordination is implemented.** If you ran two instances, both would fire checks and incidents could be duplicated. This is **deliberately out of scope** per the brief, a real deployment would use a distributed lock (e.g. `pg_advisory_lock`) or a dedicated worker service.

**Cold start note:** When a fresh instance starts, all monitors are due immediately on the first tick. This is intentional — the state machine rebuilds quickly.

---

## 🧠 Challenges Faced

### 1. Making outbound calls safely

The `fetch` API in Node.js doesn't have a built-in timeout by default - a monitored URL that never responds would hang the scheduler. **Solution:** use `AbortSignal.timeout(5000)` on every `fetch` call. On timeout, `fetch` throws a `TimeoutError` that we catch and record as `ok = false, error = 'Request timed out'`.

### 2. Preventing duplicate incidents

When a monitor stays down across many checks, we must not open a new incident each time. **Solution:** inside a transaction, `SELECT ... FOR UPDATE` on any open incident for this monitor. If one exists and the check is still failing → do nothing. If one exists and the check is now OK → resolve it. If none exists and the check is failing → open one.

### 3. Uptime percentage as a proper number

PostgreSQL's `ROUND(...)` returns a `numeric` type, which the `pg` driver serializes as a **string** to preserve precision. That caused `'50.00' !== 50` in tests. **Solution:** cast the result to `::float` in the SQL, so the response contains a JavaScript number.

### 4. Shared pagination schema (JSCPD)

The `monitorQuerySchema` and `checksQuerySchema` were identical (`after` + `limit`), which the JSCPD linter flagged as duplication. **Solution:** extract one `paginationQuerySchema` and export it under both names as aliases.

### 5. Test safety against accidental DB wipe

`setup.js` runs `schema.sql`, which starts with `DROP TABLE`. If someone ran tests without `TEST_DATABASE_URL` set, they'd wipe their dev database. **Solution:** a guard at the top of `setup.js` that throws if `NODE_ENV !== 'test'` or `TEST_DATABASE_URL` is missing.

---

## 📚 What I Learned

- Writing **bounded outbound calls** with `AbortSignal.timeout` - the difference between a resilient service and one that hangs forever
- Classifying failures: a **non-2xx response** is not the same as a **timeout or network failure**; storing them distinctly enables real analysis
- Doing **state transitions transactionally** with `SELECT ... FOR UPDATE` to prevent race conditions in the incident lifecycle
- Using **PostgreSQL window functions** (`PERCENTILE_CONT`) for latency p95 - no application-level calculation needed
- Building an **in-process scheduler** with a "due monitors" query using a lateral join on the latest check
- Designing a **BFF aggregation endpoint** (`/status`) that composes data from multiple tables into one response
- Extracting shared schemas to keep the linter (JSCPD) happy and the code DRY
- Being explicit about **out-of-scope** concerns (multi-instance coordination) in the README - honesty about limits is part of the design

---

## 📝 Notes / Decisions

- **Scheduler:** in-process `setInterval` with a guard flag preventing overlapping ticks (next tick is skipped if the previous hasn't finished). Distributed coordination is out of scope — a real deployment would use `pg_advisory_lock`.
- **Schema is idempotent:** `npm run db:setup` is safe on an existing DB (`CREATE TABLE IF NOT EXISTS`). Only `test/setup.js` drops tables before re-applying.

---

## 🏽‍💻 Author

**Kembou Keumoe Ivan Michael**
Junior Fullstack Developer

📧 Email: [kman39457@gmail.com](mailto:kman39457@gmail.com)
🌍 Based in Cameroon | Open to remote opportunities
🔗 GitHub: [github.com/mike2377](https://github.com/mike2377)
