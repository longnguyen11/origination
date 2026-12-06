# Tasks: Safe to Buy

Status key: [ ] not done, [x] done and verified by a passing run.
Final clean-copy run: build ok, 42 unit tests, 98 browser tests (49 per profile). This spec owns 15 unit tests and 34 browser tests (17 per profile).

- [x] 1. `lib/account.js` and `/api/account` (S1.1). Verified: unit test and browser test read $7,000 from the API.
- [x] 2. `lib/safe.js` math (S1, S2). Verified: 15 unit tests, including an independent month-by-month check at 10, 25 and 50 years.
- [x] 3. Page: balance, goal, slider, spending room (S1). Verified, both profiles.
- [x] 4. Summary, comparison table, assumptions, gap (S3, S6). Verified: every number is compared with the library.
- [x] 5. Chart with 10, 25, 50 year views and a text alternative (S3). Verified: both lines, solid vs dashed, goal line and label, aria-label, table by year.
- [x] 6. Shared nav and confirmation links (S4). Verified from the returning page, new customer page and both confirmations.
- [x] 7. Mobile and desktop layout (S5): no sideways scroll, chart fits, controls at least 44px, keyboard slider (arrows, Home, End), pointer slider. Verified, both profiles. Nav links fit on one row on mobile (fixed during handoff, they wrapped before).
- [x] 8. Low point exactly at the goal (S3.3). Found during handoff: the table said "above goal" at exactly the goal. Now `goalStatus` is below, at or above, compared in cents. Verified: unit test (1950 above, 2000 at, 2500 below for the card line, 2050 card line at, cents, balance equals goal, goal above balance) and browser test (table and summary text at $2,000, $1,950, $2,500, goal $7,000 with purchase $0).
- [x] 9. Goal label stays readable: moved to the left, drawn last with a white halo, so the 50 year card line no longer covers it (fixed during handoff). Verified: label stays inside the chart.
- [x] 10. Balance load failure shows a message and Try again works. Verified, both profiles.
- [x] 11. Build and suites. Clean copy: `npm run build` ok, `npm run test:unit` 42/42, `npm run test:e2e` 98/98.
