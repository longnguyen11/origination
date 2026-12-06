# Tasks: New Customer Flow

Status key: [ ] not done, [x] done and verified by a passing run.
Final clean-copy run: build ok, 42 unit tests, 98 browser tests (49 per profile). This spec owns 17 unit tests (applicant and mock bank 5, Plaid 12) and 50 browser tests (new customer 13 + Plaid 12, per profile, x2 = 50).

## Manual entry, mock bank, review (N1 to N6)
- [x] 1. `lib/applicant.js` shared validation, `lib/loan.js` loads in the browser (N1, N4.3). Verified: 5 unit tests.
- [x] 2. `lib/mockbank.js` and `/api/mock-bank/import` (N3). Verified: unit test and browser API test.
- [x] 3. `/api/new-applications` with validation and the idempotent store (N4). Verified: browser tests (400 on bad input, 201 on good).
- [x] 4. Quote screen with editable amount and term (N1). Verified, both profiles.
- [x] 5. Manual entry focuses First name and scrolls it into view (N2). Verified: focus and in-viewport, both profiles.
- [x] 6. Mock bank: success, cancel, failure, merge, stale address, missing phone (N3). Verified, both profiles. Also verified from a clean copy (no `.env`, no `node_modules`, no `dist`, no data).
- [x] 7. Review and confirmation; duplicate and failed-save safety (N4). Verified: double tap, refresh, failed save then retry, Edit details keeps values.
- [x] 8. Styles, labels, 44px targets (N5). Verified, both profiles.
- [x] 9. Confirmation copy matches the local demo (N4.5). Verified: "No email is sent" present, "will email" absent. Fixed during handoff.
- [x] 10. Returning flow regression (N6): two taps, zero typing still passes.
- [x] 10a. Per-session new-customer applications (N4.5, `hosted-demo` H4). The `/new` page takes its session cookie on load and again before the first POST; the server answers 428 and saves nothing to a POST without a session. Verified in the hosted-demo run (unit 63/63, browser 116/116): two visitors with the same mock details get two applications; a direct `/new` visit holds a session before the first POST; a lost response retries with the same session and key and returns the original; a cookie dropped before submit gets 428 then a 201 with the same key.

## Plaid Sandbox (N7)
- [x] 11. `lib/env.js`, `.env.example` (placeholders only), `.gitignore`. Verified: unit tests, `git check-ignore`.
- [x] 12. `lib/plaid.js` server client. Verified: unit tests against a fake Plaid server over HTTP (credentials only go to Plaid, responses carry no secrets or tokens).
- [x] 13. Routes `/api/plaid/status|link-token|import`. Verified: 503 with no keys, 502 on Plaid errors, 400 on bad public token.
- [x] 14. Client: separate Plaid choice, lazy Link script, draft and quote preserved. Verified: 12 browser tests per profile (no credentials on the real server; success, cancel, Link error, token failure, exchange failure, script failure with Plaid stubbed).
- [x] 15. `docs/plaid-setup.md`, `npm run plaid:live` and `npm run plaid:link`. Both scripts ran with real Sandbox keys, see 17 and 18.
- [x] 16. `.env` loader reads UTF-8, UTF-8 BOM, UTF-16 and `export` lines. Startup and `plaid:live` explain why Plaid is off with no values printed. Verified: unit tests.
- [x] 17. LIVE Plaid Sandbox API check (N7.10): **verified, passed** on 2026-12-06. `npm run plaid:live` with Sandbox keys saved in the project `.env`: exit 0. Link token create ok. Sandbox public token create ok. Public token exchange + identity get + item remove ok. The mapped profile had first name, last name, email, phone, street, city, state and ZIP (presence only, no values printed).
- [x] 18. LIVE Plaid Link window, Sandbox only, back to the filled form: **verified, passed** on 2026-12-06. `npm run plaid:link` (new script `scripts/plaid-link-check.js`): exit 0, 21 of 21 checks. Real Link window opened, consent, standard First Platypus Bank, public test login, accounts, "Finish without saving", window closed, page back on the new customer form with the Plaid banner, all 8 fields filled, address notice shown, typed First name kept, loan amount, term and payment unchanged, application not submitted. Run in Chromium, headless, Node 24, Windows. Two things went wrong on the way and were fixed in the script, not the app: the first search result click hit Plaid's Sandbox hint bar, so the script now searches and picks the standard bank entry; and the "closed" check looked for the iframe's absence, but Plaid leaves a hidden iframe, so it now checks visibility.
- [x] 19. After the live runs: `npm run build` ok (16 files checked), `npm run test:unit` 42/42, `npm run test:e2e` 98/98 with the real keys present in `.env`. The browser suite blanks the Plaid variables, so keys do not change its results.

Not verified: other Sandbox test logins, the OAuth entries, Plaid's phone-number sign-in path, Firefox or WebKit, a real phone, anything outside Sandbox. The Plaid browser tests in the main suite still stub Link and the server's answers. The live check is a separate script because it needs keys and the network.

- [x] 20. Details step polish (N8). Verified by 4 new browser tests per profile in `tests/e2e/new-details-layout.spec.js`: form card at most 680px and not edge to edge, First/Last and Email/Phone paired on desktop and one column on phones, quote in its own smaller card (beside on desktop, above on phones), all three choices kept with 44px targets, manual entry focuses First name inside the viewport, no sideways scroll, plain Plaid-off wording with no setup terms. Plaid browser tests updated for the new wording.
- [x] 21. Rerun after the polish, 2026-12-06: `npm run build` ok (18 files), `npm run test:unit` 65/65, `npm run test:e2e` 150/150 (75 desktop, 75 mobile). `npm run plaid:live` exit 0 (link token, sandbox public token, exchange + identity + remove all ok). `npm run plaid:link` exit 0, 21 of 21 checks, back on the filled form and not submitted. No keys, tokens or imported values were printed.

- [x] 22. Details form opens directly (N9). Verified in both profiles: every field visible on open, no big buttons, First name focused and in view, small Plaid button on the heading row at the card's right, menu with Use demo bank and the Plaid-unavailable note, Escape closes it, demo bank success, cancel and failure keep typed values and the quote. `scripts/plaid-link-check.js` updated for the new button.
- [x] 23. Live Plaid with the existing local `.env`, 2026-12-06, after this change: `npm run plaid:live` exit 0 (3 of 3 steps). `npm run plaid:link` exit 0, 21 of 21 checks, back on the filled form, not submitted. Real Link also opened on the local preview. No keys, tokens or imported values printed.
