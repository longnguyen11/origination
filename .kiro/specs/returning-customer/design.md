# Design: Returning Customer Personal Loan Flow

## Stack
Node 24 with no runtime dependencies (built-in `http`, `node:test`). Vanilla JS front end in `public/`. Playwright for browser tests with a `desktop` (1280x800) and a `mobile` (Pixel 7, touch) project.

## Files
| File | Role |
|---|---|
| `server.js` | HTTP server: static files, shared scripts, JSON API |
| `lib/loan.js` | Payment math. Pure. Loads in Node and the browser |
| `lib/customer.js` | The signed-in demo customer (saved info) |
| `lib/store.js` | Idempotent, file-backed application store |
| `public/index.html`, `app.js`, `styles.css` | The returning flow |

## Data flow
```
page load  -> GET /api/session -> {customer, offer, application|null}
                 application present? -> render confirmation (never the form)
                 else render estimate
tap 1      -> client-side screen change (no request)
tap 2      -> POST /api/applications  (Idempotency-Key, body ignored)
                 server: store.submit(DEMO_CUSTOMER, DEFAULT_OFFER, key)
                 -> 201 {application, duplicate:false}   first time
                 -> 200 {application, duplicate:true}    any repeat
confirmation rendered from the response
```
The browser never sends personal data or loan terms. The server owns both.

## API and error states
| Request | Result | Client behaviour |
|---|---|---|
| `GET /api/session` | 200 with customer, offer, existing application or null | Failure shows "Could not load. Please refresh." |
| `POST /api/applications` first | 201 | Show confirmation |
| `POST /api/applications` repeat (same or new key) | 200, `duplicate: true`, original reference | Show the same confirmation |
| `POST /api/applications` save fails | 500 `{error}` | Retry up to 2 more times with the same key, then show "Nothing was submitted. Tap Submit again", re-enable the button |
| Network error or lost response | none | Same retry path. The server may already have saved, so the retry returns the original |
| Unknown route | 404 | n/a |

## Duplicate prevention (defense in depth)
1. Client guard: the button is disabled on the first tap and a flag blocks re-entry.
2. Client key: one idempotency key per session, reused by every retry.
3. Server: one application per customer and offer, whatever key arrives. Writes are synchronous so parallel requests serialize.
4. Refresh: the page reads server state and shows the confirmation.

## Failed-save safety
`store.submit` builds the new list, writes it to `<file>.tmp`, renames it over the real file, and only then updates memory. A throw before the rename leaves memory and disk unchanged. An unreadable data file is renamed to `*.corrupt-<time>` on load.

## Edge cases
- Double tap before the first response arrives: one POST, one application.
- Response lost after the server saved: retry with the same key returns the original.
- Browser storage cleared (new key) after a submit: server still returns the original.
- Submit fails 3 times: error shown, button enabled, no confirmation, nothing saved. Next tap succeeds.
- Half-written temp file or corrupt data file on start: earlier applications are not lost.
- Five parallel POSTs: one 201, four 200.
- Mobile touch tap versus mouse click: both tested; the tap count is counted on real `click` events.

## Testing
- Unit (10): payment estimate (4); store idempotency, restart, parallel HTTP requests, failed save, leftover and corrupt files (6).
- Browser, desktop and mobile (7 tests each): estimate; two taps and zero typing with confirmation copy; double tap; lost-response retry; 44px targets; failed save then retry; refresh and revisit.
