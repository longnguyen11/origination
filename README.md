# Nymbus take-home: personal loan origination demo

A small local web app with three flows: a **returning customer** who applies in two taps, a **new customer** who types or imports their details, and **Safe to Buy**, a savings calculator that helps someone decide how much to spend today.

Everything runs on your machine. No account, key or network call is needed for the default path.

## Who it is for
- A **returning customer** who is already signed in and has saved info. They want the loan without filling in a form.
- A **new customer** who must give their details once. They would rather import them than type them, and they need to trust what was imported.
- Anyone about to buy something with savings. They want to know how much they can spend and still keep an emergency goal.

## The problem
Loan forms lose people by asking for things the bank already knows. Imported data is often wrong (old address, no phone), and a failed or doubled submit can cause duplicate applications or a confirmation that is not real. And when people buy on a card, they rarely see what it does to their savings.

## Product choices and why they matter
| Choice | Why |
|---|---|
| Returning customer gets exactly two taps and zero typing, estimate to confirmation | The saved profile does the work. Fewer steps means fewer drop-offs. A test counts the taps and keystrokes, so it stays true |
| The server owns the customer data and the loan terms. The browser sends no personal data in the returning flow | A client cannot change terms or identity. Less data in the browser |
| Duplicate prevention in layers: button guard, one idempotency key per session, one application per customer and offer on the server, confirmation read from server state | A double tap, a retry or a refresh can never create a second application |
| A save is all-or-nothing: write a temp file, rename, then update memory | A failed save cannot show a false confirmation or wipe an earlier application. The customer can retry |
| Confirmation text says what the demo really does (no email, no review, nothing leaves this computer) | A confirmation must not promise things that will not happen |
| Typed values always win over imported values. Cancel and failure keep the draft and the quote | Nobody should lose work because a bank import failed |
| An imported address must be confirmed, and a missing phone must be entered | Imported data can be stale. The page says so and does not let it through unchecked |
| First name is required, Last name is optional | Some people have one name |
| Mock bank import needs no credentials. Plaid Sandbox is a separate optional choice | A reviewer can try every flow with nothing set up. Plaid is an extra, not a dependency |
| Plaid secrets, link token creation, token exchange and identity calls stay on the server | The browser gets only a link token to open Link, and the profile fields it needs to fill the form |
| Safe to Buy shows two lines (cash only, cash plus card) and says plainly when the low point is below, exactly at, or above the goal | The choice is a tradeoff. The page shows both sides with numbers, including the interest and the dip in savings |

## How the APIs serve the experience
| API | Serves |
|---|---|
| `GET /api/session` | Returning page: customer, default offer, and the existing application (so a refresh shows the confirmation) |
| `POST /api/applications` | The second tap. Idempotent. 201 first time, 200 with `duplicate: true` after. 500 on a failed save, safe to retry |
| `POST /api/mock-bank/import` | Mock bank outcomes: success (stale address, no phone), cancel, failure |
| `POST /api/new-applications` | New customer submit. Validates every field and the quote, recomputes the estimate on the server |
| `GET /api/plaid/status`, `POST /api/plaid/link-token`, `POST /api/plaid/import` | Optional Plaid Sandbox. 503 when not configured, 502 on Plaid errors, 400 on a bad public token |
| `GET /api/account` | Safe to Buy: the $7,000 shared demo balance |

## What I would change with more time
- Run the live Plaid checks in CI with a secret, cover more Link screens and test logins, and watch for Plaid screen changes that could break the Link script.
- Real sign-in and sessions instead of one fixed demo customer, and a real database instead of a JSON file.
- Real underwriting, a decision step, and a way to send the decision to the customer.
- Address verification for imported addresses, instead of asking the customer to confirm.
- Let Safe to Buy use the real account balance, goal and purchases, and let the card APR and growth rate be edited.
- Run the browser tests against Firefox and WebKit and real phones, test a real mobile keyboard, and add an accessibility audit.
- Continuous integration, and a hosted preview.

## Prerequisites
- **Node.js 22 or newer** (`engines` in `package.json`). Developed and tested on Node 24 only. The unit-test script uses a glob pattern, which needs Node 21 or newer. No other runtime dependencies.
- **npm** (comes with Node).
- **Chromium for Playwright**, used by the browser tests. After `npm install`, run `npx playwright install chromium` once. (Browser tests use Chromium for both the desktop and the mobile profile.)
- A modern browser to try the demo by hand.
- No account, API key or `.env` file is needed.

## Set up and run (default reviewer path, no credentials)
```
npm install
npx playwright install chromium
npm start
```
`npm start` builds, then serves on http://127.0.0.1:3000. The console says `Plaid Sandbox: off (...). Manual and mock import still work.` That is expected. Set `PORT` to use another port.

Data from the demo is saved in `data/applications.json` (git-ignored). To start over, stop the server and delete the `data` folder.

## Run the tests
```
npm run build
npm run test:unit
npm run test:e2e
npm test
```
- `npm run test:unit`: 42 tests with the built-in Node test runner.
- `npm run test:e2e`: 98 browser tests, 49 on a desktop profile (1280px) and 49 on a mobile profile (Pixel 7, touch). Playwright starts its own server on port 3100 with Plaid keys blanked, so your local `.env` cannot change the results.
- These counts are from the last clean-copy run, listed in `HANDOFF.md`.

## Try every flow
**1. Returning customer, two taps** (http://127.0.0.1:3000/)
1. See $5,000, 24 months, 12.9% APR, **$237.47** a month.
2. Tap **Review application**. See Jordan Rivera's saved info.
3. Tap **Submit application**. See the confirmation and reference number.
4. Refresh, or double tap earlier: still one application. To try again, stop the server and delete `data`.

**2. New customer, manual** (http://127.0.0.1:3000/new)
1. Change the amount or term and watch the payment change. Continue.
2. Tap **Enter details manually**. First name is focused and scrolled into view. Last name is optional.
3. Fill the form, review, submit. Try **Edit details** and **Edit quote**: nothing you typed is lost.

**3. New customer, mock bank**
1. Type a first name, then tap **Import from my bank (mock)**.
2. **Cancel** or **Failure**: a message appears and your typed name, the quote and the payment stay.
3. **Success**: empty fields fill (your typed name stays). The address is old (March 2019), flagged, and needs the "I have checked this address" box. The phone is empty and required. Correct the address, add a phone, review, submit.

**4. Plaid Sandbox (optional)**
The **Import with Plaid (Sandbox)** button is always there. With no keys it shows "not set up" and keeps your draft. To try it for real, see `docs/plaid-setup.md` (copy `.env.example` to `.env`, add Sandbox keys, `npm start`, log in with `user_good` / `pass_good`). Check the keys with `npm run plaid:live` (real API) and `npm run plaid:link` (real Link window, ends at the filled form, never submits). Both print yes/no lines only.

**5. Safe to Buy** (http://127.0.0.1:3000/safe-to-buy, or the nav bar on any page)
1. Balance $7,000, goal $5,000 (editable), spending room $2,000.
2. Move the purchase slider. At $2,000 or less both lines match. At exactly $2,000 the low point is exactly at the goal. At $3,000 the card line shows $134.72 interest and a dip below the goal.
3. Switch between 10, 25 and 50 years. Read the table, the gap and the assumptions.

## Plaid status
| Check | Status |
|---|---|
| No credentials: app starts, manual, mock and the Plaid button all behave | Ran and passed |
| Server integration against a fake Plaid server, no real keys | Ran and passed |
| Link behaviour in the browser with Link and server answers stubbed | Ran and passed |
| `npm run plaid:live` against the real Plaid Sandbox API | **Verified, passed** on 2026-12-06 with Sandbox keys in the local `.env`. Exit 0, all 3 steps ok |
| Real Plaid Link window with the Sandbox test login, back to the form (`npm run plaid:link`) | **Verified, passed** on 2026-12-06. Exit 0, 21 of 21 checks. All 8 fields filled, stopped at the form |

## Project layout
```
server.js          HTTP server and JSON API
lib/               loan math, applicant validation, store, mock bank, Plaid client, env loader, Safe to Buy math
public/            the three pages and their scripts, one stylesheet
tests/unit         Node tests
tests/e2e          Playwright tests (desktop and mobile)
scripts/           build, and the two live Plaid checks (`plaid:live`, `plaid:link`)
docs/              Plaid setup
.kiro/specs/       requirements, design and tasks for each flow
HANDOFF.md         what changed, what ran, what is pending
```

## Git hygiene
Ignored: `.env` and other credential files, `node_modules/`, `dist/`, `data/` (runtime data), `test-results/`, `playwright-report/`, and `.kiro/collaboration-local/` (the private local capture). `.env.example` is the placeholder file in the repo. It holds placeholders only, never real keys. The project is published at https://github.com/longnguyen11/origination (branch `main`).

## Disclaimer
Demo data only. The 24% card APR and the 7% growth in Safe to Buy are illustrations, not advice or an offer. No emails are sent and nothing is reviewed or underwritten.
