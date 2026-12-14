# Amaken — Server

The REST API for Amaken, a restaurant reservation app. It's built with Node.js, Express 5 and MongoDB. The frontend is in [`../amaken-frontend`](../amaken-frontend), and the [root README](../README.md) explains how to run the whole stack with Docker Compose or Kubernetes.

## Features

- **JWT authentication** with short-lived access tokens (15 min) and rotating refresh tokens (30 days) in an `httpOnly` cookie
  - Refresh tokens are stored hashed (SHA-256) and each one can be used only once. If a used token is replayed, every token in its family is revoked
  - `logout-all` revokes every session for a user by bumping their `tokenVersion`
- **Role-based access** with three roles: `user`, `moderator` and `admin`
- **Reservations** that respect seat capacity
  - Bookings start on a 30-minute slot grid
  - Each slot has a seat limit (40 by default). Seats are claimed with one atomic upsert inside a MongoDB transaction, so two requests can't overbook a slot and a crash can't leak seats
  - Users can see, edit and cancel only their own reservations. Staff can see all of them, and admins can edit or delete any of them
  - Lists are paginated and can be filtered by date
- **Security hardening**: `helmet`, a CORS allowlist, per-route rate limiting (shared through Redis when `REDIS_URL` is set), a 10 kB JSON body limit, bcrypt (cost 12) and timing-safe sign-in
- **Operations**: separate liveness and readiness endpoints, a `trust proxy` hop count read from the environment, and graceful shutdown on `SIGTERM`/`SIGINT`
- **One error handler** that turns validation, cast and duplicate-key errors into clean JSON responses

## Tech stack

| Area | Technology |
| --- | --- |
| Runtime | Node.js 24 |
| Framework | Express 5 |
| Database | MongoDB (replica set) with Mongoose 9 |
| Auth | jsonwebtoken, bcryptjs, cookie-parser |
| Dates | Luxon |
| Security | helmet, cors, express-rate-limit, rate-limit-redis |
| Logging | morgan |

## Project structure

```
server/
├── app/
│   ├── config/         # env (required vars, trust proxy), auth (JWT secret), booking, optional Redis client
│   ├── controllers/    # auth, reservations, users, role assignment
│   ├── middleware/     # authJwt (token and role checks), error handler
│   ├── models/         # User, Role, Reservation, Slot, RefreshToken
│   ├── routes/         # auth, reservations, user routes
│   ├── services/       # tokens, seat availability, pagination, editing
│   └── utils/          # date/time parsing, async wrapper, pagination, public user shape
├── bin/www             # Entry point: connects Redis, starts HTTP, handles graceful shutdown
├── seeds/roles.js      # Creates the user / moderator / admin roles
├── server.js           # Express app setup
├── Dockerfile
└── package.json
```

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org/) 24 (the version the Docker image uses)
- A MongoDB **replica set**, because reservations use transactions. A standalone `mongod` won't work. Either use MongoDB Atlas, or run a local single-member replica set:

  ```bash
  mongod --replSet rs0 --dbpath /path/to/data
  mongosh --eval "rs.initiate()"     # once
  ```

- Optionally, Redis, for rate-limit counters shared across instances

### Installation

```bash
cd server
npm install
```

### Configuration

Create a `.env` file in `server/`. It's loaded automatically when `NODE_ENV` isn't `production`, and git ignores it.

```env
DB_URL=mongodb://127.0.0.1:27017/amaken?replicaSet=rs0
ALLOWED_ORIGIN=http://localhost:5173
JWT_SECRET=replace-with-a-long-random-string
```

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `DB_URL` | Yes | | MongoDB connection string (must point to a replica set) |
| `ALLOWED_ORIGIN` | Yes | | Allowed CORS origins, comma-separated, exact match with no trailing slash |
| `JWT_SECRET` | Yes | | Secret used to sign access tokens |
| `PORT` | No | `8080` | HTTP port |
| `NODE_ENV` | No | | `production` skips `.env`, enables Secure cookies and uses `combined` logs |
| `TRUST_PROXY` | No | `false` | Number of proxy hops in front of the app (for example `1` behind nginx), or a subnet list. `true` is rejected because it would let clients spoof their IP |
| `REDIS_URL` | No | | Redis connection for shared rate-limit counters. Without it, counters are kept in memory |
| `SLOT_CAPACITY` | No | `40` | Maximum guests per 30-minute slot |
| `RESTAURANT_TIMEZONE` | No | `Europe/Rome` | Time zone of the restaurant |

The server won't start if a required variable is missing. You can generate a secret with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### Seed the roles

Sign-up needs the `user` role to exist. Run the seed script once:

```bash
npm run seed
```

It's safe to run again. Roles that already exist are left unchanged.

### Run the server

```bash
npm start
```

The API is served at `http://localhost:8080`. Check it with `GET /health/ready`. On startup the log shows `Rate limiting store: redis` or `Rate limiting store: memory`.

### Docker

```bash
docker build -t amaken-backend .
```

The image runs as the non-root `node` user and starts with `node bin/www`. Usually you run it with Docker Compose from the repository root instead of on its own.

## API

Protected routes need the access token in the `x-access-token` header.

### Auth — `/api/auth`

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/signup` | — | Register. Body: `{ username, email, password }` |
| `POST` | `/signin` | — | Log in. Body: `{ username, password }`. Returns `accessToken` and sets the refresh cookie |
| `POST` | `/refresh` | Refresh cookie | Rotates the refresh cookie and returns a new `accessToken` |
| `POST` | `/logout` | Refresh cookie | Revokes the current session |
| `POST` | `/logout-all` | Access token | Revokes every session for the user |
| `GET` | `/me` | Access token | Returns the current user |

- Usernames are 3–30 characters from `a-z 0-9 _ . -` and are stored in lowercase
- Passwords must be at least 8 characters and at most 72 bytes
- Users are returned as `{ _id, username, email, roles }`, where `roles` looks like `["ROLE_USER", "ROLE_ADMIN"]`

The client must send requests with credentials (for example `credentials: 'include'`) so the refresh cookie is sent. The cookie is `sameSite: strict` and is only sent to `/api/auth/*`.

### Reservations — `/api/reservation`

| Method | Path | Role | Description |
| --- | --- | --- | --- |
| `GET` | `/reservation` | user | Your reservations (paginated) |
| `POST` | `/reservation` | user | Create a reservation |
| `GET` | `/reservation/:id` | user | View one of your reservations |
| `PUT` | `/reservation/:id` | user | Edit one of your reservations |
| `DELETE` | `/reservation/:id` | user | Cancel one of your reservations |
| `GET` | `/reservation/staff` | moderator, admin | All reservations, including the user who made them |
| `GET` | `/reservation/admin/:id` | moderator, admin | View any reservation |
| `PUT` | `/reservation/admin/:id` | admin | Edit any reservation |
| `DELETE` | `/reservation/admin/:id` | admin | Delete any reservation |

**Create body:**

```json
{
  "name": "Rossi",
  "date": "2026-12-24",
  "time": "19:30",
  "people": 4,
  "phoneNumber": "+39 333 123 4567",
  "email": "rossi@example.com",
  "event": "Birthday"
}
```

- `name`, `date` (`YYYY-MM-DD`), `time` (`HH:mm`, 24-hour, on a `:00` or `:30` mark) and `people` (1–30) are required
- Dates and times are in the restaurant's time zone (`RESTAURANT_TIMEZONE`)
- The date must be in the future
- Returns `409` if the slot doesn't have enough seats

**Edit body:** send any of `name`, `phoneNumber`, `email` and `event`. To move a reservation, send `date`, `time` and `people` together. The new slot is booked before the old one is released, in one transaction.

**List query parameters:** `page` (default 1, max 1000), `limit` (default 20, max 100), and `from` and `to` (ISO dates). The response looks like this:

```json
{ "data": [], "page": 1, "limit": 20, "total": 0, "totalPages": 0 }
```

### Users — `/api`

| Method | Path | Role | Description |
| --- | --- | --- | --- |
| `GET` | `/users` | admin | List users (paginated). Optional `q` filters by username or email prefix (up to 50 characters) |
| `PUT` | `/user/:id/roles` | admin | Replace a user's roles. Body: `{ "roles": ["moderator"] }` |

The `user` role is always kept. The roles allowed are `user`, `moderator` and `admin`. You can't remove the last admin, and trying returns `409`.

### Health

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health/live` | The process is up. Returns `{ "status": "ok" }` |
| `GET` | `/health/ready` | The database is connected. Returns `200 { "status": "ready" }` or `503 { "status": "not ready" }` |

Health requests aren't logged and aren't rate limited.

### Errors

Every error is returned as JSON:

```json
{ "message": "Validation failed", "errors": { "people": "at least 1 person" } }
```

Status codes: `400` for invalid input, `401` when not authenticated, `403` for the wrong role, `404` when not found, `409` for a conflict or full slot, `429` when rate limited, and `500` for server errors. Details of `500` errors are only written to the server log.

### Rate limits

| Scope | Limit |
| --- | --- |
| `/api/auth/signin` | 10 failed attempts per 15 min |
| `/api/auth/signup` | 5 accounts per hour per IP |
| `/api/*` | 400 requests per 15 min |

Limits are counted per client IP, so `TRUST_PROXY` must be set correctly behind a proxy. If Redis is unreachable, requests are let through (fail open).

## Making an admin

New users always get the `user` role. To create the first admin, set the role directly in MongoDB:

```js
// mongosh
use amaken
const admin = db.roles.findOne({ name: 'admin' })
db.users.updateOne({ username: 'yourname' }, { $set: { roles: [admin._id] } })
```

After that, the admin can assign roles to other users with `PUT /api/user/:id/roles`.

## Roadmap

- [x] Move configuration to environment variables
- [x] Role seeding
- [x] JWT with refresh-token rotation
- [x] Transactions for seat accounting
- [x] Redis-backed rate limiting
- [ ] Optimistic concurrency on reservation edits
- [ ] Split into microservices (auth and reservations)
- [ ] Add tests
- [ ] Add a license

## Author

[Suleiman-001](https://github.com/Suleiman-001)
