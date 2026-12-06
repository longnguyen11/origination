# Design: Hosted Demo (Render)

## Files
| File | Change |
|---|---|
| `server.js` | `resolveListen(env)`, `startServer(env)`, session use on three endpoints, `SESSION_SECRET` |
| `lib/session.js` (new) | Signed opaque session cookie: create, read, verify, flags |
| `lib/store.js` | Every application is scoped by `sessionId`. `submit` and `findForCustomer` take it and refuse to run without one |
| `playwright.config.js` | Fixed test `SESSION_SECRET`, `HOST` left at the default |
| `README.md` | Render settings, fictional-details reminder |

## Bind address
```
resolveListen(env): host = env.HOST trimmed, or "127.0.0.1" when blank
                    port = whole number 0..65535 from env.PORT, or 3000
```
`startServer` listens on that pair and logs the address the OS gave back. `server.js` calls it only when run directly, so tests can import `createServer` or call `startServer` with their own env.

## Session cookie
```
id     = 24 random bytes, base64url (32 characters)
sig    = HMAC-SHA256(secret, id), base64url
cookie = sid=<id>.<sig>; Path=/; Max-Age=86400; HttpOnly; SameSite=Lax[; Secure]
```
- The id is random and carries nothing. Nothing is stored on the server for a session: a valid signature is the proof. Applications hold the `sessionId`.
- Verification checks the format, then compares the signature with `timingSafeEqual`. Anything else means "no session" and a new cookie is issued.
- `Secure` is added when `X-Forwarded-Proto` says https or the socket is TLS. On plain `http://127.0.0.1` it is left off, so local runs and tests work.
- Secret: `SESSION_SECRET` when it is 16 characters or longer, otherwise random per process. A restart then drops every session, so visitors start fresh. The data file on Render's free disk is also temporary.

## Session before the first POST
`requireSession(req, res)` runs first on both application POSTs. With a valid cookie it returns the id. Without one it drains the body, sets a new cookie and answers 428 `session_required`, and the store is never touched.

The pages make sure a cookie exists before they POST:
- Returning page: it always loads `GET /api/session` before the Submit button exists.
- `/new`: `ensureSession()` calls `GET /api/session` on page load and is awaited again before every POST. A failed attempt is forgotten, so the next submit tries again.
- On a 428, both pages fetch `/api/session` again (the 428 also carried a cookie) and retry with the same idempotency key, inside the existing retry budget (3 attempts).

Why: if the server created a session and saved an application in the same response, and that response was lost, the browser would retry without the cookie and get a new, empty session. The first application would be stranded and the retry would make a second one. With `requireSession`, the session always exists in the browser before anything is saved.

## Data flow
```
browser V  GET /new  -> page loads, ensureSession() -> GET /api/session -> Set-Cookie sid=V
browser V  POST /api/new-applications (cookie V, key k)  -> 201, application under V
   reply lost -> retry (cookie V, key k)                   -> 200 duplicate:true, same application
browser W  POST /api/new-applications (no cookie)          -> 428 + Set-Cookie sid=W, nothing saved
   retry (cookie W, same key)                              -> 201
```
```
browser A  GET /api/session            (no cookie)  -> new session A, Set-Cookie, application: null
browser A  POST /api/applications (key)             -> 201, application A
browser B  GET /api/session            (no cookie)  -> new session B, application: null
browser B  POST /api/applications                   -> 201, application B (a different reference)
browser A  GET /api/session (cookie A)              -> application A
browser A  POST /api/applications (any key)         -> 200 duplicate:true, application A
```
Store keys: duplicate by idempotency key = same key, same customer, same session. Duplicate by offer = same session, same customer, same offer.

## API and error states
| Request | Result |
|---|---|
| `GET /api/session` | 200. Sets `sid` if the request had no valid one |
| `POST /api/applications` | 201 or 200 duplicate. 500 when saving fails (nothing saved, retry is safe). No valid cookie: 428 `session_required` with a new cookie, nothing saved |
| `POST /api/new-applications` | 201, 200 duplicate, 400 field errors, 500. No valid cookie: 428 with a new cookie, checked before validation, nothing saved |
| Forged or tampered `sid` | Treated as no session: a new cookie is issued, the forged session sees nothing, and a POST with it gets 428 |
| Any other route, static page | No `Set-Cookie` |
| `HOST` or `PORT` invalid | Falls back to `127.0.0.1` and 3000 |

## Edge cases
- Cookies blocked: every application POST gets 428, so nothing is ever saved and the page shows "could not save, nothing was submitted". The demo needs cookies. Documented limit.
- Direct visit to `/new`: the cookie arrives on page load. If that load request fails, the first submit fetches it before posting.
- Cookie dropped between page load and submit: 428, nothing saved, the page retries with the same key and the new cookie.
- Lost response after a save: the retry carries the same cookie and key and gets the original (200 duplicate).
- Two tabs, one browser: same session, so the second tab shows the first tab's confirmation. New customer: a different `sessionStorage` key is sent, the server still returns the original for the same email and quote.
- Two browsers, same mock details: two applications, two references.
- Cleared cookies: a new visitor. The old application stays in the data file, unreachable.
- Server restart with no `SESSION_SECRET`: all sessions reset. With a secret, cookies stay valid, and the data file decides what they see.
- A cookie signed with another secret (another deploy): replaced.
- Old data file entries with no `sessionId`: never match a session.
- `TEST_HOOKS` reset, count and fail-saves stay global and are off unless `TEST_HOOKS=1`.

## Render
Build `npm ci --omit=dev && npm run build`. Start `node server.js`. `HOST=0.0.0.0`. Node 22 or newer. `PORT` is set by Render. Health check path `/api/account`. No Plaid variables needed.

## Tests
- Unit: `resolveListen`, a real listen on loopback and on `0.0.0.0`, session cookie flags and opaqueness, tamper and wrong-secret rejection, store isolation, HTTP isolation between sessions, no cookie on static or unrelated routes, new customer same details in two sessions.
- Browser, both profiles: second visitor after the first has applied, fresh mobile and fresh desktop visitors, own confirmation survives refresh, retry and a new key, cleared cookies, cookie flags seen from the browser, same mock details in two sessions.
