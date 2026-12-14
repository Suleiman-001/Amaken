# Amaken — Project Status

**Purpose of this document:** a self-contained snapshot of the project so a new chat can pick up work without re-reading the full history. Paste or attach this at the start of a new conversation.

**Project goal:** a learning project. Build a reservations back end (done), then a React front end (done), then deploy with Docker + nginx (done), then Kubernetes (done), then split into microservices (done — see §15). The person working on this is a software engineer who wants to understand *why* at every step, not just get working code — explanations should precede or accompany solutions, one piece at a time.

---

## 1. Tech stack

**Backend:** two Node.js/Express services (since the microservices stage, §15) — **auth** and **reservations** — each with its own MongoDB database (Mongoose). Shared building blocks: `jsonwebtoken` (ES256 user tokens + ES256 service tokens), `bcryptjs` (auth only), `http-errors`, `helmet`, `cors`, `express-rate-limit` (+ `rate-limit-redis`/`redis` shared store), `luxon` (reservations only). MongoDB runs as a replica set; seat accounting uses transactions (inside the reservations database only).

**Frontend:** React (Vite) + **TypeScript 6.0** (strict), Redux Toolkit + RTK Query, `react-router` v8 (declarative mode), plain CSS, no UI framework by choice (learning fundamentals). ESLint with `typescript-eslint`.

**Deployment (done):** Docker (multi-stage images), Docker Compose, nginx (`nginxinc/nginx-unprivileged`) — static files everywhere; in Compose it also routes `/api/*` by path to the two services. See §13.

**Kubernetes (done):** Docker Desktop Kubernetes (single node), manifests in `k8s/`, Gateway API with Envoy Gateway (Helm) — the HTTPRoute routes the API by path straight to the services — Redis, MongoDB replica set. See §14 and §15.

---

## 2. Repository structure

Git repo root is `~/something` (one repo, all apps):

```
compose.yaml          // mongo (replica set rs0) + auth + reservations + web (nginx routes /api by path) — see §15
k8s/                  // Kubernetes manifests + scripts — see §14/§15 (k8s/secrets/ is git-ignored)
PROJECT_STATUS.md
services/
  auth/               // users, roles, login/refresh/logout, admin user management, INTERNAL user lookup
  reservations/       // reservations + slots; calls auth's internal API for staff-list user info
amaken-frontend/      // frontend
```
`server/` (the monolith) was deleted at the end of the microservices stage; both services started as trimmed copies of it (strangler fig).

### Auth service (`services/auth/`)

```
bin/www                // entry point: loads .env FIRST, starts the public (PORT, 8080) AND internal (INTERNAL_PORT, 8081) servers, graceful shutdown of both
server.js              // public Express app: helmet, cors, trust proxy, morgan, rate limiters (api/signin/signup), /api/auth/*, /api/users*, /health/*
internal.js            // SEPARATE Express app (internal port only): POST /internal/users/lookup
app/
  config/              // env.config.js, redis.js, auth.config.js (user-token private+public key, pair check at startup),
                       // services.config.js (trusted callers: reservations' PUBLIC key)
  controllers/         // auth, setRole, user, internal (lookupUsers: ≤100 ids → { users: [{_id, username, email}] })
  middleware/          // authJwt.js (stateless verifyToken + hasRole), requireService.js (service-token check), errorhandler.js
  models/              // user, role, refreshToken
  routes/              // auth.routes.js, user.routes.js (GET /users, PUT /users/:id/roles)
  services/token.service.js
  utils/               // wrap, pagination, publicUser
seeds/roles.js         // idempotent role upsert (`npm run seed`)
keys/                  // LOCAL DEV ONLY, git-ignored: jwt-private.pem, jwt-public.pem, svc-reservations-public.pem
```

### Reservations service (`services/reservations/`)

```
bin/www, server.js     // public Express app: /api/reservation/*, /health/*
app/
  config/              // env.config.js, redis.js, booking.config.js,
                       // auth.config.js (user-token PUBLIC key only), services.config.js (own service private key, AUTH_INTERNAL_URL)
  controllers/reservations.controller.js
  middleware/          // authJwt.js (same stateless verifyToken), errorhandler.js
  models/              // reservation (user = opaque ObjectId, no ref), slot
  services/            // availability (takeSeats/releaseSeats), applyEdit, paginatedList (degrades staff list),
                       // userDirectory (lookupUsers = HTTP call to auth, 2 s timeout, 503 on failure; attachUsers),
                       // serviceToken (60 s ES256 token per call)
  utils/               // datetime (combineDateTime via luxon), wrap, pagination
keys/                  // LOCAL DEV ONLY, git-ignored: jwt-public.pem, svc-reservations-private.pem
```

## 3. Repository structure (frontend, `amaken-frontend/`)

All source is TypeScript (`.ts`/`.tsx`); `npm run typecheck` runs `tsc --noEmit`, and `npm run build` typechecks before `vite build`.

```
src/
  api/
    client.ts        // publicApi<T>() for signin/signup, api<T>() for authenticated calls (token + auto-refresh), ApiError, session-expired handler
    apiSlice.ts      // RTK Query createApi with a custom base query wrapping client.ts; reservations/staff/users endpoints + tags
  app/
    store.ts         // configureStore; exports RootState, AppDispatch
    hooks.ts         // useAppDispatch / useAppSelector (typed via .withTypes)
  auth/
    authSlice.ts     // restoreSession, login, signup, logout, refreshUser thunks; expireSession; selectors
    useAuth.ts       // convenience hook over the auth slice
    LoginForm.tsx, SignupForm.tsx
  routes/guards.tsx  // RequireAuth / RequireRole / GuestOnly
  reservations/      // ReservationsPage, NewReservationPage, EditReservationPage
  staff/StaffPage.tsx
  admin/UsersPage.tsx
  components/        // DeleteReservationButton, FormField, Pagination
  hooks/             // useDebouncedValue, useFormValues
  types/api.ts       // shared API types: PublicUser, RoleName, Reservation, StaffReservation, NewReservation, Scope, paginated responses, ApiErrorPayload
  util/              // errors.ts (isApiErrorPayload type guard, errorMessage), format.ts, params.ts
  config.ts, vite-env.d.ts, App.tsx, Layout.tsx, main.tsx
tsconfig.json        // strict, noUncheckedIndexedAccess, verbatimModuleSyntax, types: ["vite/client"]
.env                 // VITE_API_URL=http://localhost:8080 — only for `npm run dev` (Vite dev server)
Dockerfile           // multi-stage: node build → nginx-unprivileged serve
nginx.conf           // reverse proxy + SPA fallback + caching (see §13)
security-headers.conf// CSP etc., included per location
.dockerignore
```

---

## 4. Backend: environment variables

Each service loads `.env` (dotenv) **at the top of `bin/www`**, before anything else runs, and only when `NODE_ENV !== "production"`. (Loading it later, in `server.js`, made `bin/www` read `INTERNAL_PORT` before `.env` existed — a real bug hit in §15 4b.)

**Auth**
```
DB_URL                         # own database: amaken_auth, own Mongo user (readWrite on amaken_auth only)
JWT_PRIVATE_KEY_FILE           # signs user access tokens (ES256) — ONLY auth has this
JWT_PUBLIC_KEY_FILE
RESERVATIONS_PUBLIC_KEY_FILE   # verifies service tokens from reservations
ALLOWED_ORIGIN, TRUST_PROXY, NODE_ENV, REDIS_URL (optional)
PORT (default 8080), INTERNAL_PORT (default 8081)
```

**Reservations**
```
DB_URL                         # own database: amaken_reservations, own Mongo user
JWT_PUBLIC_KEY_FILE            # verifies user tokens — NO private user-token key here, by design
SERVICE_PRIVATE_KEY_FILE       # signs its own short-lived service tokens for calls to auth
AUTH_INTERNAL_URL              # local: http://localhost:3101 · Compose: http://auth:8081 · Kubernetes: http://auth:8081
SLOT_CAPACITY (default 40), RESTAURANT_TIMEZONE (default Europe/Rome)
ALLOWED_ORIGIN, TRUST_PROXY, NODE_ENV, REDIS_URL (optional), PORT
```

**Per environment:**
- **Local `npm start`** — `services/<name>/.env` + `services/<name>/keys/` (both git-ignored). Atlas: databases `amaken_auth` / `amaken_reservations` with users `amaken-auth` / `amaken-reservations`. Ports used: auth 3001 + internal 3101, reservations 3002.
- **Compose** — values in `compose.yaml`; keys as Compose secrets (`/run/secrets/...`) read from the services' `keys/` folders; `TRUST_PROXY=1` (nginx). Compose Mongo has **no authentication**, so database ownership is not enforced there.
- **Kubernetes** — ConfigMaps `auth-config` / `reservations-config` (`TRUST_PROXY=1`: only Envoy in front since the cutover) + Secrets `auth-secrets` / `reservations-secrets` (`DB_URL`, `REDIS_URL`); key files mounted from Secrets/ConfigMaps (table in §15).

`.env.example` files do **not** exist yet — still worth adding (placeholders only).

## 5. Frontend: environment variables

Vite variables are **baked into the bundle at build time** (public — never secrets; changing them means rebuilding the image).
```
VITE_API_URL                 # dev: http://localhost:8080 ; Docker build arg: "" (relative /api, same-origin)
VITE_RESTAURANT_TIMEZONE     # optional, default Europe/Rome
```
`client.ts` uses `import.meta.env.VITE_API_URL ?? ''` so a missing value can't produce `"undefined/api/..."`.

---

## 6. Backend: completed work (chronological problem list)

> Historical: written for the monolith (`server/`, now deleted). The fixes live on in `services/auth` and `services/reservations`; item 12's `verifyToken` (DB lookup, HS256) was later replaced by the stateless ES256 version (§15).

All of these were found and fixed through a line-by-line security/design review of an initial Express + MongoDB reservations API. Each one was explained in depth (why it's a problem, best practice, solution, how to test) — that detail isn't repeated here, just the outcome, so a new chat knows what's already solid.

1. **Privilege escalation on signup** — `req.body.roles` was trusted directly, letting anyone register as admin. Fixed: signup always assigns the `user` role; promotion happens through a separate protected endpoint (`setRole`, admin-only).
2. **`ERR_HTTP_HEADERS_SENT` crash** — caused by code running after `res.json()` (a stray `uuid.stringify` call on a Mongo `_id`). Fixed, plus the central error handler now checks `res.headersSent` before writing.
3. **BOLA/IDOR: any user could delete any reservation** — `deleteResevation` didn't check ownership. Fixed: ownership check is now part of the DB query (`findOneAndDelete({ _id, user })`), returns 404 either way (doesn't leak existence).
4. **Mass assignment** — `{ ...req.body }` let clients overwrite `user` or inject operators like `$unset`. Fixed with an explicit field allowlist (`pickAllowed`/`pickContactFields`) and `{ $set: data }`.
5. **No validation on Reservation model** — accepted empty/negative/malformed data; phone numbers stored as `Number` lost leading zeros. Fixed with proper Mongoose validators (`required`, `min`/`max`, regex, correct types) and a central error handler translating `ValidationError`/`CastError` to 400s.
6. **Duplicate user accounts** — no unique index; a check-then-insert approach would race. Fixed with `unique: true` indexes on `username`/`email` (normalized to lowercase) and handling Mongo's `11000` duplicate-key error as 409.
7. **Password handling** — `select: false` on `password` (and explicit `.select('+password')` only in signin); upgraded `hashSync`→async `bcrypt.hash` with cost 12; added length validation; signin now does a constant-time-ish comparison (dummy hash) and returns the same message for "user not found" vs "wrong password" to avoid username enumeration via timing/messages.
8. **Rate limiting misconfigured** — one global limiter (15 req/15min) applied to everything, including static assets, with no distinction between login attempts and normal traffic. Fixed with separate limiters: generous general API limit, strict signin limit (`skipSuccessfulRequests: true`), strict signup limit. Noted `trust proxy` consideration for later deployment behind nginx.
9. **Dead `express-session` config + hardcoded secret fallback** — removed unused session middleware entirely (auth is JWT-only); secrets now come only from env vars with fail-fast validation (`requireEnv`), no insecure fallback string.
10. **Inconsistent error handling** — raw `err.message` leaked to clients (stack traces, Mongo internals), wrong status codes everywhere. Fixed with one central Express error handler (`app.js`) that maps `ValidationError`→400, `CastError`→400, Mongo `11000`→409, everything else→500 with a generic message (full detail only logged server-side). Controllers now just `throw createError(...)` via a `wrap()` helper, no per-handler try/catch.
11. **Duplicate relationship storage** — `User.reservations` array duplicated what `Reservation.user` already encoded, causing sync bugs on create/delete. Removed the array entirely; `Reservation.user` (indexed) is now the single source of truth.
12. **`authJwt` middleware** — three copy-pasted role-check functions, wrong status codes (403 for missing token, 404 for deleted user), no algorithm pinning, callback-style `jwt.verify` swallowing errors. Rewritten: `verifyToken` does one query (user + populated roles), checks the user still exists, pins `algorithms: ['HS256']`; `hasRole(...roles)` is a single factory function generating `isAdmin`/`isModerator`/`isModOrAdmin`.
13. **Double bookings / no capacity control** — nothing prevented overbooking a time slot; naive check-then-write has a race condition. Fixed with a `Slot` model (one doc per 30-min slot, atomic `$inc` with a conditional `findOneAndUpdate` that only succeeds if capacity remains) — `services/availability.js` (`takeSeats`/`releaseSeats`/`assertOnSlotGrid`).
14. **No token revocation; 24h JWTs couldn't be invalidated** — implemented short-lived (15 min) access tokens + long-lived (30-day) refresh tokens stored hashed in a `RefreshToken` collection, with **rotation on every use** and **reuse detection** (replaying a used/invalid token revokes the whole token family). Added `logout` (revoke one session) and `logoutAll` (revoke all sessions + bump `user.tokenVersion`, which `verifyToken` checks so it takes effect immediately even on live access tokens). Refresh token delivered via `httpOnly`, `sameSite: strict`, path-scoped cookie; access token returned in the response body only, kept in memory on the frontend.
15. **`app.js` middleware order and leftovers** — `helmet()` registered after static files (so some responses lacked security headers); unused EJS/session/view-engine code; implicit large body-size limits. Fixed: `helmet()` first, explicit `express.json({ limit: '10kb' })`, removed unused packages/routes, added a `/health` endpoint, mongoose connection failure now exits the process instead of failing silently.
16. **Unbounded list endpoints** — `GET /api/reservation/staff` returned the entire collection with no limit. Fixed with offset pagination (`page`/`limit`, capped at 100, max page 10000), a `from`/`to` date-range filter, a stable sort (`{ date: 1, _id: 1 }` — `_id` breaks ties so paging doesn't skip/duplicate rows), and a compound index to support it. Response shape is now `{ data, page, limit, total, totalPages }` for both the user's own list and the admin list.

**Follow-up full review** (after the 16 numbered problems): added explicit date+time input handling (clients send separate `date: "YYYY-MM-DD"` and `time: "HH:mm"` strings, combined server-side via `luxon` in the restaurant's fixed IANA time zone — `config/booking.js`'s `TIMEZONE`, defaulting to `Europe/Rome` — never the client's own zone, to avoid DST ambiguity), and implemented the previously-skipped **in-place reservation edit** that can move a reservation to a new date/time/people count: it's a single "move" (claim new slot → save → release old slot) — since the Kubernetes stage this runs in **one MongoDB transaction** (§14, step 8.2), while pure contact-detail edits (name/phone/email/event) never touch slot accounting at all.

## 7. Backend: small open items

- Two simultaneous edits of the *same* reservation can both compute from stale values (it is loaded before the transaction starts). Fix: `optimisticConcurrency: true` on the Reservation schema.
- Initial-connection timeout for Redis at startup: the client retries forever, so a missing Redis shows up as an endless "starting" Pod instead of a clear error.
- Automated tests not started yet (everything verified manually with curl/Postman/mongosh). Contract tests between reservations and auth's internal API would be the most valuable new ones.
- **Cleanup still to do after a few days of running the split:** drop the old monolith database and user — Kubernetes: `amaken` database + `amaken_app` user (and the `MONGO_APP_*` lines in `k8s/secrets/mongo.env`); Atlas: the old `amaken` database and its user. Both are irreversible — take a final `mongodump` first if in doubt.
- The existing cluster's `k8s/secrets/mongo.env` predates the new init script (`MONGO_AUTH_PASSWORD` / `MONGO_RESERVATIONS_PASSWORD` are missing). Only matters if Mongo is ever recreated from an empty volume with the old file — `make-secrets.sh` generates a consistent set for fresh installs.
- `.env.example` per service (placeholders only).

## 8. Backend: API reference (current)

**Auth service — public** (`/api/auth`, `/api/users`):
- `POST /api/auth/signup` — `{ username, email, password }` → 201. No roles accepted from client.
- `POST /api/auth/signin` — `{ username, password }` → `{ _id, username, email, roles, accessToken }` + sets refresh cookie (`httpOnly`, `sameSite: strict`, `path: /api/auth`).
- `GET /api/auth/me` — (auth required) → `{ _id, username, email, roles }` (reads the database: always current, unlike the token's claims).
- `POST /api/auth/refresh` — reads refresh cookie → `{ accessToken }` + rotates the cookie. **This is where roles are re-read from the database** (populated) and written into the new token.
- `POST /api/auth/logout` — revokes that one session → 204.
- `POST /api/auth/logout-all` — (auth required) revokes all refresh tokens + bumps `tokenVersion` → 204. Other devices' *access* tokens stay valid until they expire (≤ 15 min), see §15 step 3.
- `GET /api/users` — (admin) paginated users, `?q=` prefix search on username/email.
- `PUT /api/users/:id/roles` — (admin) `{ roles: [...] }`; refuses to remove the last admin. (Was `/api/user/:id/roles` — mismatched with the frontend until the microservices cutover.)

**Auth service — internal** (port 8081, never routed by the Gateway or nginx):
- `POST /internal/users/lookup` — `Authorization: Bearer <service token>` from reservations; body `{ ids: [...] }` (≤ 100 valid ObjectIds) → `{ users: [{ _id, username, email }] }` (unknown ids are simply absent).

**Reservations service** (`/api/reservation`, all require a user access token):
- `GET /` — own reservations, paginated: `?page=&limit=&from=&to=`.
- `POST /` — `{ name, date, time, people, phoneNumber?, email?, event? }`.
- `PUT /:id` — contact-only fields OR `{ date, time, people }` together (moves the slot). Owner only.
- `DELETE /:id` — owner only.
- `GET /staff` — (moderator/admin) all reservations, paginated, `user: { _id, username, email } | null` + **`usersUnavailable: boolean`** (true = auth unreachable; `user` is then null on every row — degraded, still 200).
- `GET /admin/:id` — (moderator/admin) one reservation with user info; **503** if auth is unreachable.
- `PUT /admin/:id`, `DELETE /admin/:id` — (admin) any reservation.

**Health** (both services, not under `/api`, never routed): `GET /health/live`, `GET /health/ready` (ready = *own* Mongo connection only — deliberately not auth or Redis).

**Access token claims** (ES256, 15 min): `sub` (user id), `roles` (names), `tv` (tokenVersion, kept for future revocation), `iss: amaken-auth`, `aud: amaken-api`, `exp`, `iat`. Verified statelessly by both services (no database lookup).

## 9. Frontend: completed so far

> Historical notes from the early build. File names below are the originals (`client.js`, `AuthContext.jsx`); they are now `client.ts` and `auth/authSlice.ts` — see §3 and §10 for the current state.

- Vite + React project scaffolded, Vite template content cleared out.
- `VITE_API_URL` env var set up, `.env` gitignored.
- `src/api/client.js`: two entry points —
  - `publicApi(path, options)` — for `signin`/`signup`, no token attached, no refresh attempted (these are public endpoints; a common bug caught during this build was calling `signin` through the authenticated path, which triggered a pointless refresh attempt before the login request even ran).
  - `api(path, options)` — for authenticated calls: proactively refreshes if the in-memory access token is close to expiry (reads the JWT's `exp` claim client-side, **not** trusted for security, just used to decide when to refresh early), reactively refreshes-and-retries once on a 401 (covers server-side revocation like `logoutAll`/`tokenVersion` bumps that a client-side expiry check can't predict).
  - Both use `credentials: 'include'` so the `httpOnly` refresh cookie is sent cross-origin; backend CORS must have `credentials: true` and an exact `origin` (not `*`) for this to work — **a CORS origin mismatch between `.env`'s `ALLOWED_ORIGIN` and the frontend's actual dev server origin was hit and fixed once already; worth double-checking after any port change.**
  - A single in-flight refresh is shared (`refreshing ??= ...`) so concurrent 401s don't fire multiple simultaneous refreshes, which would trigger the backend's reuse-detection and kill the session.
- `src/auth/AuthContext.jsx`: `AuthProvider` + `useAuth()` hook.
  - On mount: calls `refreshAccessToken()` then `GET /api/auth/me` to recover a session after a page reload (access token lives only in memory and is wiped on reload by design).
  - Exposes `user`, `loading` (true until the recovery attempt finishes — prevents a "flash of logged-out" on reload), `login(username, password)`, `signup(username, email, password)`, `logout()`.
- Verified: session persists correctly across a page reload (refresh cookie → new access token → `/me` → user state restored).
- Hit and resolved: "Invalid hook call" error from calling `useAuth()` inside an `onClick` handler instead of at the top of the component body — a reminder that hooks must only be called during render, never inside callbacks/conditions/loops.

## 10. Frontend: remaining steps (in planned order)

Done since this list was first written: login/signup forms, routing (react-router v8, declarative mode, `RequireAuth`/`RequireRole`/`GuestOnly` guards), Redux Toolkit + RTK Query (`apiSlice` wrapping `client.js` via a custom base query), reservations UI (paginated list, create, edit as two forms: contact-only vs. slot move, delete), staff list with restaurant-time date filters, admin users page with role management, admin edit/delete via `scope: 'own' | 'admin'`.

1. ~~**Polish**~~ — **done.** Session expiring mid-use now logs out cleanly and redirects to `/login` (via `setSessionExpiredHandler` → `expireSession`), `refetchOnFocus`/`refetchOnReconnect` enabled.
2. ~~**Auth in Redux**~~ — **done.** `AuthContext` replaced by `auth/authSlice.ts` (async thunks + selectors); a follow-up commit fixed typos that broke login, session restore and `unwrap`.
3. ~~**TypeScript**~~ — **done.** Whole frontend migrated to `.ts`/`.tsx` under `strict` + `noUncheckedIndexedAccess`; shared API shapes in `types/api.ts`, typed Redux hooks in `app/hooks.ts`, `unknown` errors narrowed through the `isApiErrorPayload` type guard in `util/errors.ts`. `tsc --noEmit` and ESLint pass clean. Original motivation: migrate the frontend to TypeScript. Motivated by several silent bugs in this build that TS would have rejected at compile time: an endpoint defined inside another endpoint's options, misspelled options (`providesTages`, `referchOnFocus`), a tag type declared as `'user'` but used as `'User'`, and a missing required prop (`canManage`). (A wrong URL string, `/api/user/` instead of `/api/users/`, is NOT something TS catches — strings are just strings; that needs a test.) Uses TypeScript 6.0, not 7: typescript-eslint doesn't support 7 yet.
4. **Next — optional: frontend tests** — Vitest + React Testing Library.

## 11. Roadmap

1. ~~**Docker + nginx**~~ — **done**, see §13.
2. ~~**Kubernetes**~~ — **done**, see §14.
3. ~~**Microservices**~~ — **done**, see §15.

Possible next stages (none chosen yet):
- **Automated tests** — backend unit/integration tests, contract tests for the internal API, frontend Vitest + RTL.
- **HTTPS** — TLS at the Gateway (then HSTS, `Secure` cookies everywhere, `X-Forwarded-Proto`).
- **Service mesh / mTLS** (e.g. Linkerd) — encrypts service-to-service traffic, which is still plain HTTP inside the cluster.
- **Immediate revocation** — auth publishes revocation events (`logoutAll`, role changes) that services cache, closing the ≤ 15 min staleness window.
- **Observability** — correlation IDs across services, structured logs, metrics.
- **Kustomize/Helm** — one source for the nginx config and the per-environment differences.

## 12. Working style for this project

The person wants to learn, not just receive working code. Established pattern throughout: one problem/piece at a time — explain *why* something is a problem, the relevant best practice/principle, then the solution, then how to test/verify it. Questions about underlying mechanisms (how JWTs work, closures, hooks, CORS, TTL indexes, etc.) are answered in depth when asked. Prefer this style continuing into the Docker/Kubernetes/microservices stages.

## 13. Deployment stage 1: Docker + nginx (completed)

**Architecture:** nginx is the single front door. Browser → `http://localhost` (host port 80 → container 8080) → nginx serves the built React app and proxies `/api/*` to `backend:8080`; backend → `mongo:27017`. Only `web` publishes a port (bound to `127.0.0.1`); backend and Mongo are reachable only on the Compose network. Same origin for app + API → no CORS for our own app, no preflights, `sameSite: strict` refresh cookie works, CSP can be strict.

**Run it:** `cd ~/something && docker compose up --build -d`, then seed roles once per new volume: `docker compose exec backend node seeds/roles.js`. Project name is fixed (`name: amaken`) so container/volume names don't depend on the folder.

**What was done, step by step** (each explained: why → best practice → solution → test):
1. **Backend image** — `node:24-alpine`, deps layer before source (cache), `npm ci --omit=dev`, `USER node`, exec-form `CMD ["node", "bin/www"]`; `.dockerignore` keeps `.env`/`.git`/`node_modules` out of the image.
2. **Compose + Mongo** — service-name DNS (`mongo`), named volume `mongo-data`, Mongo healthcheck + `depends_on: service_healthy`, `restart: unless-stopped`, `${JWT_SECRET:?…}` fail-fast; Mongo has no published port.
3. **Frontend image** — multi-stage: Node builds (`tsc` + `vite build`, type errors fail the image build), nginx serves only `dist/`. `VITE_API_URL=""` build arg.
4. **nginx reverse proxy** — `location /api/` → `proxy_pass` **without** a URI part (path forwarded unchanged — the refresh cookie is path-scoped to `/api/auth`), `X-Forwarded-*` headers; SPA fallback `try_files $uri $uri/ /index.html`; `/assets/` cached 1 year `immutable`, `index.html` `no-cache`.
5. **`trust proxy`** — `TRUST_PROXY=1` (hop count, from env). Without it every user shared nginx's IP in the rate limiters; `true` would let clients spoof `X-Forwarded-For` and bypass them (rejected at startup by `parseTrustProxy`).
6. **Hardening**
   - 6.1 **Liveness vs readiness** — `/health/live` + `/health/ready`; backend healthcheck uses `node -e fetch(...)` against readiness; `web` waits for backend healthy. Compose does **not** restart unhealthy containers (Kubernetes does).
   - 6.2 **Graceful shutdown** — `SIGTERM`/`SIGINT` handler in `bin/www`: `server.close()` (finish in-flight requests) → close Mongoose → exit 0; 10 s safety timeout < `stop_grace_period: 15s`. Before: Node as PID 1 ignored SIGTERM → SIGKILL after 10 s (exit 137).
   - 6.3 **Stale upstream IP (502)** — `resolver 127.0.0.11 valid=10s` + `upstream api_backend { zone …; server backend:8080 resolve; }` (needs nginx ≥ 1.27.3). nginx now follows backend IP changes without restarting.
   - 6.4 **Security headers** on nginx-served responses via `security-headers.conf` included in each static location (strict CSP `default-src 'self'` etc., nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy, COOP), `always` so 404s get them too, `server_tokens off`. Not added to `/api/` (Helmet owns those — avoids duplicate CSP). No HSTS until HTTPS exists. Verified with a temporary inline-script test page (DevTools-console injection is not a reliable CSP test).
   - 6.5 **Least privilege** — `nginxinc/nginx-unprivileged` (UID 101, listens on 8080); `read_only: true` on backend and web (`tmpfs: /tmp` for nginx).

**Lessons / gotchas hit along the way** (useful when debugging later):
- Inside a container `127.0.0.1` is the container itself. Native Linux Docker needs `--add-host=host.docker.internal:host-gateway`; Docker Desktop (this Mac) provides `host.docker.internal` automatically.
- `docker compose …` commands need to find `compose.yaml` (current dir or parents); Compose reads `.env` **next to `compose.yaml`** for `${…}` substitution only — it does not inject it into containers.
- A leftover `docker run` container (outside the Compose project) kept port 8080 and served Atlas data; `lsof` showed `*:8080` instead of `127.0.0.1:8080`. `docker ps` shows everything, `docker compose ps` only its project.
- nginx contexts: `upstream`/`resolver` belong at the http level (top of `conf.d/default.conf`), not inside `server`. Test before deploying: `docker compose build web && docker compose run --rm --no-deps web nginx -t`.
- `add_header` in a location **replaces** (doesn't merge) inherited headers → use an included snippet. Browsers silently drop unparsable CSP parts — check the console for violations.

**Known limitations carried into the Kubernetes stage:**
- Single backend replica → a few seconds of 502 while the backend is recreated (fix: replicas + readiness-gated rolling updates).
- Rate-limiter counters are in memory, per process → with N replicas, attackers get N× attempts (fix: shared store, e.g. Redis).
- Slot accounting can still leak seats if the process is killed hard between `takeSeats` and the save (fix: MongoDB transactions — need a replica set — or a periodic reconciliation job).
- Mongo runs without authentication (only network isolation protects it); no HTTPS yet (then HSTS); frontend config is baked in at build time (one image per environment unless runtime config injection is added).

## 14. Deployment stage 2: Kubernetes (completed)

> Describes the cluster as it was at the end of that stage (one `backend` Deployment). Since §15, `20-backend.yaml` is replaced by `20-auth.yaml` + `25-reservations.yaml`, and the HTTPRoute routes the API directly.

**Cluster:** Docker Desktop's built-in Kubernetes (single node, kubeadm), context `docker-desktop`, namespace `amaken`. Images are built locally with explicit tags and are visible to the cluster (`imagePullPolicy: IfNotPresent`). Current tags: `amaken-backend:0.4.1`, `amaken-frontend:0.1.0`.

**Request path:** browser → Envoy Gateway (LoadBalancer on `localhost:80`) → Service `web` (nginx + React build, 2 replicas) → `/api/*` → Service `backend` (2 replicas) → Redis (rate limits) and `mongo-0` (replica set, transactions). Compose must be stopped (`docker compose down`) to free port 80.

**Manifests (`k8s/`):**

| File | Contents |
| --- | --- |
| `00-namespace.yaml` | Namespace `amaken` |
| `05-config.yaml` | ConfigMaps `backend-config`, `mongo-init` (creates `amaken_app` with `readWrite` on `amaken`) |
| `10-mongo.yaml` | Headless Service `mongo` (`publishNotReadyAddresses`) + StatefulSet `mongo` (`--replSet rs0 --keyFile`, keyfile initContainer, PVC 1Gi via `volumeClaimTemplates`, `db.hello()` readiness) |
| `15-redis.yaml` | Service + Deployment `redis` (password, no persistence, `maxmemory 64mb`, non-root, read-only) |
| `20-backend.yaml` | Service + Deployment `backend` (startup/liveness/readiness probes, resources, securityContext, RollingUpdate 1/0, `preStop` 5 s) |
| `30-web.yaml` | ConfigMap `web-nginx-conf` (Kubernetes nginx config, `/healthz`) + Service `web` (80 → 8080) + Deployment `web` |
| `40-gateway.yaml` | GatewayClass `eg`, Gateway `amaken` (HTTP :80), HTTPRoute `/` → `web` |
| `make-secrets.sh` | Generates `k8s/secrets/*.env` (refuses to overwrite) |
| `check-slots.sh` | Consistency check: each slot's `booked` = sum of its reservations' `people` |

**Secrets** (never in Git; created with `kubectl create secret generic … --from-env-file`): `mongo-credentials` (root + app user), `backend-secrets` (`JWT_SECRET`, `DB_URL`, `REDIS_URL`), `redis-credentials`, `mongo-keyfile`. Helm release: Envoy Gateway `v1.10.0` in `envoy-gateway-system`.

**What was done, step by step:**
1. **Core loop** — Pods, Deployments/ReplicaSets, labels and selectors, namespaces, reconciliation (`k8s/playground/hello.yaml`).
2. **Mongo with storage** — StatefulSet + headless Service + PVC; data survives Pod replacement and StatefulSet deletion.
3. **ConfigMaps and Secrets** — Mongo authentication, least-privilege app user, separate Secrets per consumer.
4. **Backend** — Service (stable ClusterIP), startup/liveness/readiness probes on `/health/live` and `/health/ready`, memory limit without CPU limit, enforced securityContext (`runAsUser: 1000` needed because `USER node` is a name).
5. **Frontend/nginx** — the Docker DNS resolver (`127.0.0.11`) doesn't exist in Kubernetes; Kubernetes uses its own nginx config from a ConfigMap (`subPath` mount) with a plain `proxy_pass http://backend:8080` (stable Service IP), plus `/healthz` that never depends on the backend.
6. **Gateway API** instead of Ingress (ingress-nginx retired March 2026); Envoy Gateway installed with Helm; `TRUST_PROXY` raised to 2.
7. **Zero-downtime rollouts** — `maxSurge: 1`, `maxUnavailable: 0`, `preStop` sleep against the endpoint-removal race, `change-cause` annotations, `rollout undo`.
8. **Remaining limitations**
   - 8.1 **Redis for rate limiting** — shared counters across replicas and rollouts; fail open (`disableOfflineQueue` + `passOnStoreError`); Redis not in readiness; startup log `Rate limiting store: redis|memory`.
   - 8.2 **Replica set + transactions** — single-member replica set (keyfile, member name `mongo-0.mongo.amaken.svc.cluster.local:27017`), `mongoose.connection.transaction()` around create, move and delete; `takeSeats` is one upsert whose `11000` means "slot full". Compose Mongo is also a replica set (healthcheck initiates it).

**Lessons / gotchas hit:** a PVC in `Terminating` was reused, so Mongo skipped initialization (wait for deletes); YAML indentation and per-document line numbers; selectors are required and immutable; `module.export` typo silently disabled Redis; malformed `REDIS_URL`; a deleted `require('mongoose')` broke graceful shutdown; a file with owner-only permissions crashed the non-root container (`EACCES`) — check images as UID 1000; BusyBox `find` lacks `-readable`; never reuse an image tag.

**Reference material:** command cheat sheet — https://claude.ai/artifact/VVsSxf81XtK6JTqV4Ax7u4 · Kubernetes study guide — https://claude.ai/artifact/DEcneVWX7wghh3JAmwaEk8

**Known limitations carried into the microservices stage:**
- Single-member replica set: transactions work, but no failover (3 members needed for high availability).
- Replica set initiation is a manual one-time step (an operator or a Job would automate it).
- No HTTPS yet (then HSTS, and `X-Forwarded-Proto` matters); real client IP behind a cloud load balancer needs `externalTrafficPolicy: Local` or the PROXY protocol.
- Two nginx configs (image for Compose, ConfigMap for Kubernetes) can drift — candidate for Kustomize/Helm.
- Optimistic concurrency on reservation edits (§7).

## 15. Microservices stage (completed)

**Split:** the monolith became **auth** (users, roles, tokens, admin user management) and **reservations** (reservations, slots). Each owns its data in its own database with its own Mongo user (`readWrite` on that database only) — ownership enforced by MongoDB, not convention. Transactions stay inside one database (reservations: `reservations` + `slots`).

**Request paths (Kubernetes):**
- Browser → Envoy Gateway (`localhost:80`) → HTTPRoute (longest prefix wins, PathPrefix matches whole segments):
  `/api/auth`, `/api/users` → Service `auth:8080` · `/api/reservation` → Service `reservations:8080` · `/` → Service `web:80` (nginx, static files only; any other `/api/*` reaching nginx → JSON 404).
- reservations → `http://auth:8081/internal/users/lookup` (Service port `internal`, in **no** route) with a service token.
- `TRUST_PROXY=1` on both services (only Envoy in front; it must equal the real hop count, otherwise clients can spoof `X-Forwarded-For` and dodge rate limits).

**Key distribution** (one key pair per environment):

| Key material | auth | reservations | Kubernetes object |
| --- | --- | --- | --- |
| user-token private key (signs access tokens) | ✅ | ❌ never | Secret `jwt-signing-key` |
| user-token public key | ✅ | ✅ | ConfigMap `jwt-public-key` |
| reservations service private key | ❌ | ✅ | Secret `svc-reservations-key` |
| reservations service public key | ✅ | ❌ | ConfigMap `svc-reservations-public-key` |

Private keys are mounted as files (Secret volume, `defaultMode: 0440` + Pod `fsGroup: 1000`, whole-directory mounts — no `subPath`, so updates propagate), never as env vars. Public keys live in ConfigMaps (they're not secret).

**What was done, step by step** (each explained: why → best practice → solution → test):
1. **Seam map** — grep for every reservations-side read of auth data: `verifyToken`'s user+roles query and `tokenVersion` check, and `populate('user')` in the staff list and admin view.
2. **Asymmetric signing (2a/2b)** — HS256 → **ES256** (`jsonwebtoken` v9; EdDSA would need `jose`); verifiers never hold the signing key. `algorithms` pinned (algorithm-confusion attack reproduced with a `forge.js` HS256 token signed with the public key → 401). `iss`/`aud` added. Keys parsed into `KeyObject`s at startup with a key-pair check. Keys delivered as files: Compose secrets; Kubernetes Secret/ConfigMap volumes.
3. **Self-contained tokens** — `roles` and `sub` in the access token; `verifyToken` is stateless (no DB, no model imports) and validates the claims' *shape*, not just the signature. Conscious staleness decision: role changes and `logoutAll` take effect at the next refresh (≤ 15 min). `signAccessToken` refuses an unpopulated `user.roles` (caught a real bug: `refresh` didn't populate roles).
4. **Display data** — `populate` replaced by a seam, `lookupUsers(ids) → Map` + `attachUsers` (branch by abstraction), batched (no N+1). Chosen: API composition (not write-time snapshots, not event replication). `ref: 'User'` removed from Reservation.
   - **4a** auth carved out as a trimmed copy (strangler fig: the monolith kept running); shared plumbing copied, not turned into a shared library.
   - **4b** auth's internal API: a *separate* Express app on port 8081; `requireService('reservations')` checks `Authorization: Bearer` service tokens (reservations' public key, pinned `iss`/`aud`, receiver-enforced `maxAge: 2m`, `clockTolerance`); input validated even from a trusted caller; minimal response fields.
   - **4c** reservations carved out; `lookupUsers` became `fetch` + fresh 60 s service token + `AbortSignal.timeout(2000)` + response-shape check. Downstream failures become **503, never 401** (a 401 would log the user out). The caller decides how to degrade: staff list returns `usersUnavailable: true`; single admin view → 503. Frontend shows "(unavailable)" vs "(deleted user)" (`StaffReservationsPage` type). Readiness never depends on auth.
   - **4d** one database + one Mongo user per service (Atlas), data copied with `mongodump --archive | mongorestore --nsInclude/--nsFrom/--nsTo` (piped, no dump file on disk; indexes come along). Cross-database read with the other service's user → `not authorized`.
   - **4e** Kubernetes: deploy first, release later — new Deployments ran alongside the monolith (no traffic), then a short planned downtime: scale `backend` to 0 → migrate in-cluster (`--drop` makes it repeatable) → verify counts, unique indexes, slot consistency → switch the HTTPRoute + nginx config (`rollout restart` because of the `subPath` mount) → smoke tests as the go/no-go point. Rollback plan written before the change (old database untouched). Then cleanup: Compose with two services (YAML anchor for shared settings; reservations doesn't `depends_on` auth), `make-secrets.sh` rewritten, Mongo init script creates both service users, `check-slots.sh` targets `amaken_reservations`, `server/` and the `backend` Deployment deleted.

**Lessons / gotchas hit:**
- `jwt.verify(token, privateKey)` "worked" with a PEM string (Node derives the public key) — the typed `KeyObject` exposed it; the `catch` hid the reason until the rejection reason was logged server-side. Never log tokens or keys.
- dotenv loaded in `server.js` was too late for `bin/www` → internal server silently on 8081 instead of 3101 (`curl` showed `[000]` = no HTTP response at all; use `-sS`).
- Atlas: `mongodb+srv` URIs can't contain a port (often an unencoded `/` in the password); server-selection timeout = network/IP access list (wrong password gives "bad auth" instead); local replica set member names must be resolvable from the client.
- `kubectl apply` "unknown field …securityContext.valume" — typo + wrong nesting; read the dotted path; use `kubectl diff` first.
- mongosh with a script on stdin behaves like a typed REPL: a line starting with `.` (chained call) is a REPL command → use `--eval "$(cat)"`.
- Heredoc vs commands: in `make-secrets.sh` the `openssl` lines sat *inside* `<<EOF` and were written into a file instead of run.
- Frontend `PUT /api/users/:id/roles` vs backend `/api/user/:id/roles` — found while writing the routing rules (strings aren't type-checked).

**Known limitations carried forward:**
- Service-to-service traffic is plain HTTP inside the cluster (authenticated, not encrypted) — mTLS/service mesh would fix it.
- Staleness window of ≤ 15 min for role changes and `logoutAll` (token TTL).
- No NetworkPolicy yet: any Pod in the cluster can *reach* port 8081 (it still needs a valid service token).
- Single-member replica set, manual replica set initiation, no HTTPS, two nginx configs that can drift (§14).
