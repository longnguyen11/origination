# Tasks: Returning Customer Flow

Status key: [ ] not done, [x] done and verified by a passing run.
Final clean-copy run: build ok, 42 unit tests, 98 browser tests (49 per profile). This spec owns 10 unit tests and 14 browser tests (7 per profile).

- [x] 1. Project setup, `.gitignore` (R7). Verified: `git check-ignore` matches `.kiro/collaboration-local/`, `.env`, credential files.
- [x] 2. Payment math `lib/loan.js` (R1). Verified: 4 unit tests.
- [x] 3. Demo customer `lib/customer.js` (R3). Verified: browser tests show saved data on review.
- [x] 4. Idempotent store `lib/store.js` (R5, R8). Verified: 6 unit tests (same key, new key, restart, failed save, leftover and corrupt files, 5 parallel POSTs).
- [x] 5. Server and API `server.js` (R3, R4, R5, R8). Verified: browser tests, both profiles.
- [x] 6. Front end: estimate, review, confirmation (R1-R4, R6). Verified: desktop 1280px and mobile Pixel 7.
- [x] 7. Client duplicate guards (R5). Verified: double tap, lost-response retry, refresh.
- [x] 8. Two taps, zero typing (R2): counts real taps, keystrokes and POSTs. Verified: exactly 2 taps, 0 keystrokes, 1 POST, no input elements, both profiles.
- [x] 9. 44px tap targets (R6.2). Verified, both profiles.
- [x] 10. Failed save safety (R8). Verified: unit tests and browser test (error shown, nothing saved, refresh shows no confirmation, retry succeeds).
- [x] 11. Confirmation copy matches the local demo (R4.2). Changed during handoff: the old text said "We will email ... with a decision" and status "Under review", which the demo does not do. Now says no email is sent, nobody reviews, nothing leaves this computer. Status is "Received (demo)". Verified by browser test (text present, "will email" absent).
- [x] 12. Navigation (R9). Verified: links from every page and the confirmation, and the two-tap test still passes.
- [x] 13. Build and suites. Clean copy: `npm run build` ok, `npm run test:unit` 42/42, `npm run test:e2e` 98/98.
- [x] 14. Per-session duplicate protection (R5.6, `hosted-demo` H3). Confirmation copy updated for hosting (R4.2): "This is a demo. No email is sent and no one reviews this application. It is saved only in this demo, for this browser...". Verified in the hosted-demo run: build ok, unit 63/63, browser 116/116 (58 per profile). Existing returning tests pass unchanged except the direct API retry, which now uses the page's own session (`page.request`).
