# Tasks: Account Home and Shared Look

Status key: [ ] not done, [x] done and verified by a passing run.
Final run (Node 24, Windows): `npm run build` ok (18 files), `npm run test:unit` 65/65 (2 new), `npm run test:e2e` 142/142 at that point, 150/150 after the details-step polish (75 per profile; 13 new tests per profile in `account-home.spec.js`, plus edits to existing specs).

- [x] 1. `/api/account` adds the customer name only (A1.5). Verified: unit test for the exact body and no cookie.
- [x] 2. Routes: `/` is home, `/returning` is the estimate (A3). Verified: unit test (both 200, no cookie) and browser tests. Existing returning, session and Safe to Buy specs now open `/returning`.
- [x] 3. Account home (A1, A2). Verified in both profiles: name, badge, balance, three working quick actions (desktop in one row, phone stacked, all at least 44px), every visible link answers 200, desktop sidebar is full height, phone header is compact and the links list sits below the quick actions, balance equals Safe to Buy's, load failure keeps the links and Try again recovers.
- [x] 4. Page shell: indigo title area and Account back link on `/returning`, `/new`, `/safe-to-buy` (A4). Verified: back link at least 44px, gradient title area, link returns to home, keyboard focus ring.
- [x] 5. Loan layout (A5). Verified: terms beside the payment on desktop, payment and button first on a phone with the button inside the first screen, applicant details and loan summary are separate cards, green success state with the reference.
- [x] 6. Safe to Buy layout (A6). Verified: desktop has controls and breakdown on the left and the chart on the right with assumptions below; phone order is controls, chart, breakdown, assumptions; both chart lines keep their distinct colours. The Safe to Buy math tests are unchanged and pass.
- [x] 7. Existing tests moved from `/` to `/returning`; the old nav tests were replaced by back-link and home-card tests. New customer review test checks the loan amount in `#loanList`.
- [x] 8. Exactly two taps and zero typing from the estimate, also when reached through the Two-tap demo card. Verified in both profiles (taps 2, keystrokes 0).
- [x] 9. README, and requirements/tasks for the new entry point.
- [x] 10. Build, unit suite, both browser profiles. Passed as listed above. No sideways scroll at 320px on home, estimate, review, confirmation, `/new` and Safe to Buy; the 10, 25 and 50 year buttons stay on one row.

Looked at by eye (screenshots, headless Chromium, 1280px, 412px and 320px): home, estimate, review, new customer quote and details, Safe to Buy. Found and fixed: the content column did not line up with the title area on desktop, and the 50 years button wrapped to a second row at 320px.

Not verified: Firefox, WebKit and a real phone; screenshots after the final test run (the CSS did not change after the last look).

- [x] 11. Shared shell (A8). `public/shell.js` draws the sidebar on all four pages. Verified by 5 browser tests in `account-home.spec.js`: identical sidebar box and content edge on all four pages (both profiles); current section highlighted on each page; sidebar unchanged and still highlighted through estimate, review and confirmation (returning) and quote, details, review and confirmation (new customer); phone has the compact header and an Account back link on every inner page.
- [x] 12. Run 2026-12-06: `npm run build` ok (18 files), `npm run test:unit` 65/65, `npm run test:e2e` 156/156 (78 desktop, 78 mobile). Screens looked at: home, estimate, review, new customer quote and details, Safe to Buy at 1280, 412 and 320px, no sideways scroll on any.
