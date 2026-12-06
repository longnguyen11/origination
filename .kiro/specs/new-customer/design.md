# Design: New Customer Flow (manual entry, mock bank, Plaid Sandbox)

## Files
| File | Role |
|---|---|
| `public/new.html`, `new.js` | The page at `/new`. One page, four sections toggled with `hidden`, so typed values stay in the DOM |
| `lib/applicant.js` | Field and quote validation, shared by browser and server (served at `/applicant.js`) |
| `lib/loan.js` | Payment math, shared (served at `/loan.js`) |
| `lib/mockbank.js` | Mock bank scenarios. No credentials |
| `lib/plaid.js`, `lib/env.js` | Plaid Sandbox client and `.env` loader. Server only |
| `.env.example`, `docs/plaid-setup.md` | Placeholder config and setup steps |

## Data flow
```
Quote (amount, term, fixed 12.9%) -> Continue -> Details
Details: pick one (or several, in any order)
   manual   -> form shown, First name focused and scrolled into view
   mock     -> panel with Success / Cancel / Failure -> POST /api/mock-bank/import
   plaid    -> POST /api/plaid/link-token -> Plaid Link (browser) -> POST /api/plaid/import
   result   -> shared handler: success fills EMPTY fields only; cancel, failure,
               unavailable change nothing and show a message
Review (client validation, same rules as the server) -> Submit
   -> POST /api/new-applications {amount, termMonths, applicant, addressImported, addressConfirmed}
   -> 201 or 200 -> confirmation (kept in sessionStorage so a refresh shows it)
```
Typed values, the quote and the summary live in the DOM and are never re-rendered, so they survive Cancel, Failure, Edit details and Edit quote.

## API and error states
| Request | Result | Client behaviour |
|---|---|---|
| `POST /api/mock-bank/import` `{scenario}` | success 200 profile; cancel 200 `{status:"cancelled"}`; fail 502; unknown 400 | Shared handler. Failure and cancel keep the draft |
| `GET /api/plaid/status` | 200 `{enabled, env:"sandbox"}` | Not enabled: note under the Plaid button |
| `POST /api/plaid/link-token` | 200 `{link_token}`; 503 unavailable; 502 Plaid error | 503: "not set up" message; 502: failure message. Draft kept |
| `POST /api/plaid/import` `{public_token}` | 200 `{profile}`; 400 bad token; 503; 502 | Same. The access token never leaves the server |
| `POST /api/new-applications` | 201 new; 200 duplicate; 400 `{errors}`; 500 save failed | 400: "Edit details" message, no retry. 500 or network: retry 2 times with the same key, then "Nothing was submitted", button re-enabled |
| Plaid Link script fails to load | none | Failure message, draft kept |
| Link exits with an error / without one | none | Failure / cancelled message, draft kept |

Plaid errors reach the browser as a generic message. Details go only to the server log, and only the Plaid error code.

## Merge and address rules
- Import fills a field only if it is empty. Typed values win.
- If any address field came from an import: show the notice, the confirm checkbox, flag the group, and block review until the box is ticked. The mock says "last updated March 2019". Plaid says "came from your bank import".
- Phone is always required. After an import with no phone, a note says so and the phone field gets focus.
- The server re-checks `addressImported` and `addressConfirmed`.

## Plaid on the server
```
browser                       server                              Plaid Sandbox
POST /api/plaid/link-token -> /link/token/create (id + secret)  -> link_token
Link opens in the browser (customer logs in, test login user_good / pass_good)
POST /api/plaid/import     -> /item/public_token/exchange        -> access_token (server only)
                           -> /identity/get -> mapIdentity()
                           -> /item/remove (best effort)
   <- {profile}   name, email, phone, address only
```
Only `PLAID_ENV=sandbox` is accepted. Blank values and the placeholder text count as not configured. The Link script loads only when the customer picks Plaid.

## Edge cases
- Single-name customer: Last name is optional end to end.
- Imported value vs typed value: typed wins, even for the address.
- No phone from the bank, or a phone already typed: note shown only when needed.
- Import twice (failure then success): second one fills what is still empty.
- Quote below $1,000, above $50,000, non-integer or blank: message, no estimate, Continue blocked.
- Term outside the list: rejected by validation.
- Double tap on Submit, refresh after submit, failed save then retry: one application at most, no false confirmation.
- Link token request while Plaid is off: 503, not a crash. Plaid unreachable: 502.
- Bad or oversized public token: 400 before any Plaid call. Request body over 20 KB is cut off.
- `.env` missing, empty, UTF-16 or with a BOM: reason shown at startup, no values printed.

## Testing
- Unit: applicant and mock bank (5); Plaid config, env loader, mapping, fake Plaid server integration, errors, bad tokens, no credentials, no secrets in browser files (12).
- Browser (both profiles): new customer 13 tests, Plaid 12 tests. The configured-Plaid paths use a stubbed Link script and stubbed `/api/plaid/*` answers. No real Plaid traffic.
- Live Plaid: not run. See `tasks.md`.

## Update: details step layout
`#details` is `.details-grid`: `.quote-card` (the `.summary` and "Edit quote") and `.form-card` (choices, mock panel, banner, form). Desktop: columns `minmax(0,680px) 300px`, quote card sticky. Phone: one column, quote first. `.pair` wraps First/Last and Email/Phone, two columns above 760px. Plaid-off copy is set in `public/new.js` (`#plaidNote` and the unavailable banner).
