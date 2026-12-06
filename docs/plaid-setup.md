# Plaid Sandbox setup (optional)

Manual entry and the mock bank import need nothing here. Do this only to try the "Import with Plaid (Sandbox)" button.

## 1. Get Sandbox keys
1. Create a free account at [dashboard.plaid.com](https://dashboard.plaid.com/signup).
2. Open **Developers > Keys** and copy your **client_id** and the **Sandbox** secret.
3. Make sure the Identity product is available to your account (it is in Sandbox by default).

## 2. Configure this project
```
copy .env.example .env
```
Edit `.env`:
```
PLAID_CLIENT_ID=<your client_id>
PLAID_SECRET=<your sandbox secret>
PLAID_ENV=sandbox
```
- `.env` is git-ignored. Do not commit it or paste keys into code or chat.
- Only `sandbox` works. Any other `PLAID_ENV`, blank values, or the placeholder text from `.env.example` mean "not configured".
- Variables already set in your shell win over `.env`.

## 3. Run
```
npm start
```
The console prints `Plaid Sandbox: configured` or `Plaid Sandbox: off (reason)`.

Open http://127.0.0.1:3000/new, choose a quote, continue, then pick **Import with Plaid (Sandbox)**.

## 4. Sandbox login
In Plaid Link pick any bank, then use:
- username `user_good`
- password `pass_good`
- if asked for a code, `1234`

Expected result: the form fills from Plaid Identity data, the address is flagged for checking (you must tick the confirmation box), and you can edit anything before review.

## What stays on the server
Client ID, secret, link token creation, public token exchange, the access token, and the identity request. The browser gets a link token to open Link, sends back the one-time public token, and receives only name, email, phone and address. The server removes the sandbox item after reading identity.

## If Plaid is off, cancelled or fails
The page keeps what you typed, plus the loan amount, term and payment estimate, and shows a message. You can retry, use the mock bank, or type your details.

## Verify with your keys
Two scripts, Sandbox only. Both print yes/no or pass/fail lines. Neither prints keys, tokens or imported values.

**1. The real API** (no browser)
```
npm run plaid:live
```
Steps: link token create, sandbox public token create, public token exchange + identity get + item remove. Exit codes: `0` all steps passed, `1` a step failed, `2` skipped because Plaid is not configured. The skip message says why (missing file, empty file, missing variable name) without showing values.

**2. The real Link window** (Chromium, headless by default)
```
npm run plaid:link
```
It starts the app on a free port, opens `/new`, types a First name, taps **Import with Plaid (Sandbox)**, and drives the real Plaid Link window with the public Sandbox test login. It stops at the filled form and never submits. It checks that Link opened and closed, the page is back on the form, the Plaid banner shows, each field is filled (yes/no only), the typed First name was kept, the address notice shows, and the quote is unchanged. Exit codes are the same as above. Set `PLAID_LINK_HEADED=1` to watch it.

Link screens seen in Sandbox, in order: consent (with an optional phone number, use "Continue without phone number"), search for First Platypus Bank, pick the standard entry (not the two OAuth entries), log in with `user_good` / `pass_good`, accounts (Continue), "Connect faster next time" (Finish without saving), then Link closes. Plaid can change these screens. If the script cannot find a screen, it fails and says which check failed. You can always do the same steps by hand with `npm start`.

## .env troubleshooting
- File name must be exactly `.env` in the project root (not `.env.txt`).
- Save the file. An unsaved editor tab leaves a 0 byte file.
- Names must be exactly `PLAID_CLIENT_ID` and `PLAID_SECRET`. `PLAID_ENV` must be `sandbox` or absent.
- UTF-8, UTF-8 with BOM and UTF-16 (what PowerShell `>` writes) are all read. `export NAME=value` lines work.
- Restart `npm start` after editing. The console prints the reason Plaid is off.

## Verification status

Verified on 2026-12-06 with Sandbox keys saved in the project `.env`, on Node 24, Chromium, Windows.

| Check | Status | Detail |
|---|---|---|
| Real Plaid Sandbox API: `npm run plaid:live` | **Verified, passed** | Exit 0. Link token create ok. Sandbox public token create ok. Exchange + identity get + item remove ok. The profile had first name, last name, email, phone, street, city, state and ZIP |
| Real Plaid Link window, back to the new customer form: `npm run plaid:link` | **Verified, passed** (rerun on 2026-12-06 after the details-step restyle, same result) | Exit 0, 21 of 21 checks. Link opened, consent, standard Sandbox bank, public test login, accounts, closed. Back on the form with all 8 fields filled, address notice shown, typed First name kept, quote unchanged, nothing submitted |
| App side: no keys, stubbed Link, fake Plaid server over HTTP | passed | Part of the full suites: 63 unit tests (12 for Plaid) and 116 browser tests (24 for Plaid, 12 per profile), as of the hosted-demo change. The browser suite blanks the Plaid variables, so it behaves the same with or without a `.env` |
| `npm run plaid:live` in a clean copy with no `.env` | skipped, exit 2 | "not configured; .env not found". Expected. Seen in the earlier clean-copy run |

Not verified: other Sandbox test logins, the OAuth entries, Plaid's phone-number sign-in path, Firefox or WebKit, a phone, and anything outside Sandbox.
