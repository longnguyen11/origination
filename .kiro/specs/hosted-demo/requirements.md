# Requirements: Hosted Demo (Render)

## Problem
The take-home must run as a public demo on Render. Two things stop that today:
1. The server only listens on `127.0.0.1`, so a host cannot reach it.
2. Everything is shared. The first visitor who applies uses up the single returning-customer application, and every later visitor sees that visitor's confirmation. Two people who type the same mock details collide.

## Requirements

### H1. Configurable bind address
1. The server SHALL listen on `HOST` and `PORT`.
2. WHEN `HOST` is unset or blank THEN it SHALL listen on `127.0.0.1`. Local runs stay loopback only.
3. WHEN `PORT` is unset, blank or invalid THEN it SHALL use 3000. A valid whole number from 0 to 65535 SHALL be used as given (0 means "any free port", used by tests).
4. Render will set `HOST=0.0.0.0` and its own `PORT`.
5. The startup message SHALL print the host and port actually used.

### H2. One demo session per browser
1. The server SHALL give each browser its own demo session, carried in one cookie named `sid`.
2. The cookie value SHALL be opaque: random and server-generated, signed by the server, with no customer data in it.
3. Flags SHALL be: `HttpOnly`, `SameSite=Lax`, `Path=/`, a `Max-Age` of 24 hours, and `Secure` whenever the request came over HTTPS (directly or through a proxy that sends `X-Forwarded-Proto: https`).
4. A missing, malformed, tampered or wrongly signed cookie SHALL be replaced with a new session. It SHALL never be trusted.
5. The server SHALL set the cookie only on the three endpoints that need it: `GET /api/session`, `POST /api/applications`, `POST /api/new-applications`. Static pages and other API routes SHALL NOT set it.
7. An application POST (`/api/applications`, `/api/new-applications`) SHALL be accepted only with a valid session cookie the browser already holds. IF it has none THEN the server SHALL save nothing, issue a new cookie, and answer 428 `session_required`. So a lost response can never leave a saved application under a cookie the browser never received.
8. A visitor who starts directly at `/new` SHALL get a session when the page loads, and the page SHALL make sure it has one before its first application POST. On a 428 the page SHALL retry with the same idempotency key, so a retry in the same session returns the original and never makes a second application.
9. The demo needs cookies. With cookies blocked, application POSTs keep getting 428 and the page shows its "could not save, nothing was submitted" message. Nothing is saved.
6. `SESSION_SECRET` (16 characters or more) SHALL sign the cookie. IF it is not set THEN the server SHALL make a random secret for this run, and sessions SHALL reset when the server restarts. The startup message SHALL say so.

### H3. Returning customer, per session
1. A fresh visitor SHALL see the returning estimate even after another visitor has applied.
2. The same visitor SHALL keep their confirmation and duplicate protection across refreshes, retries, a new tab, and cleared `sessionStorage`.
3. Another visitor's application SHALL never appear in `GET /api/session` or in a duplicate response.
4. The returning flow SHALL still take exactly two taps and zero typing from its estimate.

### H4. New customer, per session
1. New-customer applications SHALL be scoped to the visitor's session. Two visitors who submit the same mock details SHALL each get their own application and reference.
2. Within one session, the same email and quote SHALL still return the original application, and the same idempotency key SHALL still return the original.

### H5. Unchanged behaviour
1. The shared demo account (`$7,000`) stays shared. It is read only.
2. The mock bank stays credential-free. Plaid stays optional and off without keys.
3. The hosted demo SHALL work with no Plaid keys and no `.env`.
4. Failed-save safety, validation and error states are unchanged.

### H6. Hosting notes
1. The README SHALL give the Render settings (build and start commands, `HOST`, Node version, optional `SESSION_SECRET`, health check path).
2. The README SHALL remind people to use fictional details in the hosted demo.
3. Credentials, `.env`, raw logs, runtime data and test output stay out of Git.

## Out of scope
Real sign-in, accounts, a database, durable storage on Render's free disk, rate limiting, multi-instance sessions.
