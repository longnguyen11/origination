# Local handoff

Status: published. The first commit is on `main` at https://github.com/longnguyen11/origination. Until then the project was local only. The commit hash is not written here, because a commit cannot contain its own hash. Run `git log -1` or look at the repository. The reflection and final disclosure are left for the author.

Latest change: pushed to `main` as commit `ae7f40e` (`ae7f40efcb94e253cbc4da18320dcf3c5065f850`) and deployed on Render at https://origination-8jwb.onrender.com/. It adds an account home at `/`, the returning estimate at `/returning`, the same sidebar on every page, and a details form that opens directly, with a small Import with Plaid button and a Use demo bank menu item. Remote `main` was checked to match the local commit. The history below describes earlier runs and earlier counts, and the `/` and nav bar references in it are from before this change. See `.kiro/specs/account-home/tasks.md`.

- **Local full run, before the commit:** build ok (19 files), 65 of 65 unit tests, 156 of 156 browser tests (78 desktop, 78 mobile).
- **Local Sandbox, full import (existing local `.env`):** `npm run plaid:live` exit 0 (3 of 3 steps ok). `npm run plaid:link` exit 0, 21 of 21 checks: the real Link window logged in with the public Sandbox test login, closed, and returned to the form with all 8 fields filled. It stopped there and submitted nothing. Output had no keys, tokens or imported values.
- **Hosted demo, `ae7f40e`:** the served `shell.js`, `home.js`, `home.html`, `new.html`, `new.js` and `styles.css` match the commit. A browser check passed for:
  - the account home and the same desktop sidebar on all four pages, with the current section highlighted;
  - the details form opening with First name focused, on desktop and phone;
  - the demo bank, with no credentials: cancel, failure and success.
- **Hosted Plaid:** at the first hosted check Plaid was off. Later the hosted status showed it on, and clicking **Import with Plaid** opened the real Link window. The hosted check stopped there. It did not log in or import, so the full Sandbox import is verified locally only.
- **No applications** were submitted on the hosted demo.
- **Still not covered:** other Sandbox logins, OAuth banks, Firefox, WebKit, a real phone.

## What changed in the handoff pass
Found by looking at the screens and checking the copy against what the demo does:

| Finding | Fix | Test |
|---|---|---|
| Confirmation said "We will email you with a decision" and status "Under review". The demo sends no email and nobody reviews. | Text now says it is a local demo: no email, no review, nothing leaves the computer, a refresh shows the same confirmation. Status is "Received (demo)". Both flows. | Returning and new customer browser tests check the text is present and "will email" is absent |
| Safe to Buy called a low point exactly at the goal "above goal". An existing test had the same wrong expectation. | Each line now has a status of below, exactly at, or above the goal, compared in whole cents. Table and summary sentence use it. | 1 new unit test and 1 new browser test. The old test expectation was corrected |
| Safe to Buy "Goal $5k" label could be covered by the card line at 50 years | Label moved to the left, drawn last with a white halo | Browser test: label sits inside the chart |
| On mobile the nav wrapped to two rows | Smaller padding under 560px | Browser test: all three links on one row |

Also done: README finished, the three Kiro specs rewritten so each has numbered testable requirements, a data flow, an API and error states table, and edge cases. Tasks are synced to the runs. `engines` set to Node 22 or newer in `package.json`. `docs/plaid-setup.md` status table updated (later updated again with the live Plaid results, see below).

## Clean copy
A separate copy was made with `robocopy`, excluding `.env` and other credential files, `node_modules`, `dist`, `data`, `test-results`, `playwright-report`, `.git` and the private capture folder. Checked in the copy: none of those exist. Two copies were run (one before the fixes, one final). The numbers below are from the final one.

## Commands run (in the clean copy unless noted)
| Command | Result |
|---|---|
| `npm ci` | ok, 0 vulnerabilities |
| `npm run build` | exit 0, 14 files checked, `public/` copied to `dist/` |
| `npm run test:unit` | exit 0, **42 of 42** passed |
| `npm run test:e2e` | exit 0, **98 of 98** passed (49 on desktop 1280px, 49 on mobile Pixel 7 with touch) |
| `npm run plaid:live` (clean copy, no `.env`) | exit **2**, skipped: "not configured; .env not found" |
| In the working project: build, unit and browser suites after each fix | passed on the last run (42 and 98) |
| `npm run plaid:live` (working project, keys in `.env`) | exit **0**, real Sandbox API, all 3 steps ok |
| `npm run plaid:link` (working project, keys in `.env`) | exit **0**, real Link window, 21 of 21 checks, stopped at the form |

Unit breakdown: loan 4, store 6, applicant and mock bank 5, Plaid 12, Safe to Buy 15.
Browser breakdown per profile: returning 7, new customer 13, Plaid 12, Safe to Buy 17.

Failures seen on the way, all fixed and rerun:
- First run after the at-goal change: 2 browser failures (1 test, 2 profiles). The old test expected "above goal" at exactly the goal. That expectation was wrong.
- Earlier phases (from the capture): the first unit-test command failed on Node 24 until the script used a glob; one Plaid browser test checked a button after the page had moved; two Safe to Buy tests failed on a floating point display bug ("7.000000000000001%") and on a flat goal line counted as hidden.

## Checks the task asked for
- **Returning customer, two taps, zero typing:** passed in both profiles. The test counts real taps (2), keystrokes (0), application requests (1), and asserts no input elements exist.
- **Mock import from a clean setup:** passed in both profiles in the clean copy. Covers the stale address (March 2019), missing phone, address confirmation required, typed values kept, and draft, quote and payment kept on cancel and on failure, plus a retry after failure.
- **Screens looked at:** screenshots of the returning estimate, review and confirmation, the new customer mock panel and after a mock success, and Safe to Buy at the goal and at a $6,000 purchase, on mobile (Pixel 7) and desktop (1280px). Layout problems found were the nav wrap and the goal label, both fixed. Not looked at again after the last two fixes: a screenshot. They are covered by browser tests only.
- **Confirmation copy and the at-goal wording:** fixed as above.

## Plaid: what actually ran
| Check | Ran? |
|---|---|
| No credentials: app runs, manual entry, mock import, Plaid button explains it is not set up and keeps the draft | Yes, passed (browser, both profiles) |
| Server integration against a fake Plaid server over HTTP (no secrets or tokens in responses, generic 502s, 400 on bad token, 503 with no keys) | Yes, passed (unit) |
| Link success, cancel, Link error, token failure, exchange failure, script failure with Link and `/api/plaid/*` stubbed in the browser | Yes, passed (browser, both profiles). These are stubs, not real Plaid |
| `.env` loader: UTF-8, BOM, UTF-16, empty file | Yes, passed (unit) |
| `npm run plaid:live` in the clean copy (no `.env`) | Ran, skipped (exit 2, "not configured; .env not found"). Expected |

### Live Plaid Sandbox, added after the keys were saved (2026-12-06)
Run from the working project, where the Sandbox keys are in `.env`. The clean copy has no `.env` by design, so these were not run there. Output of both scripts is yes/no or pass/fail only. No keys, tokens or imported values appear in it or in this note.

**Real API: `npm run plaid:live`: passed, exit 0.**
- link token create: ok
- sandbox public token create: ok
- public token exchange + identity get + item remove: ok
- the profile had first name, last name, email, phone, street, city, state and ZIP (presence only)

**Real Plaid Link window: `npm run plaid:link`: passed, exit 0, 21 of 21 checks.** Chromium, headless, Sandbox only, public Sandbox test login. It stopped at the form and did not submit.
- Link window opened; consent screen; standard First Platypus Bank entry; test login; accounts screen; "Finish without saving"; window closed
- page back on the new customer form, banner "Imported from Plaid Sandbox"
- all 8 fields filled (first name, last name, email, phone, street, city, state, ZIP), checked as yes or no
- the First name typed before the import was kept
- address notice shown, loan amount, term and payment unchanged, application not submitted

**What went wrong on the way (fixed in the new script, not the app):**
- First attempt: the script clicked Plaid's Sandbox hint bar instead of a bank, so Link did not advance. It now searches for the bank and picks the standard entry (not the two OAuth entries).
- First full run: 20 of 21 checks passed. The "window closed" check looked for the iframe being gone, but Plaid leaves a hidden iframe. It now checks visibility. Rerun: 21 of 21.
- During exploration the window advanced from "Connect faster next time" by itself after about 30 seconds. The final script clicks "Finish without saving".
- Throwaway exploration scripts and screenshots in `test-results/` (git-ignored) were deleted. The Link screenshots were not kept.

**Suites after the live runs, with the keys present in `.env`:** `npm run build` ok (16 files), `npm run test:unit` 42 of 42, `npm run test:e2e` 98 of 98. The browser suite blanks the Plaid variables, so keys do not change its results.

**Not verified:** other Sandbox test logins, the OAuth entries, Plaid's phone-number sign-in path, Firefox or WebKit, a real phone, anything outside Sandbox. `npm run plaid:link` depends on Plaid's screens and may need updates if they change.

New files for this step: `scripts/plaid-link-check.js` and the `plaid:link` entry in `package.json`. `scripts/build.js` now syntax-checks both Plaid scripts. Updated: `README.md`, `docs/plaid-setup.md`, `.kiro/specs/new-customer/tasks.md`.

## Still pending or not done
- Reflection and final disclosure: the author's to write.
- Publishing: published on `main` at `origin`. The first commit held the app, tests, specs, README, this note, setup docs and `.env.example`. A later commit added the hosted-demo changes (`HOST`, per-browser sessions, Render notes, see `.kiro/specs/hosted-demo/`). The raw capture, `.env`, runtime data and generated files were never committed.
- Only Chromium was used for browser tests. No Firefox, WebKit or real phone, and no real mobile keyboard.
- No accessibility audit beyond the labels, roles and keyboard checks in the tests.

## Git hygiene
Ignored: `.env` files (`.env.example` is the placeholder file to include in the repo), key and credential files, `node_modules/`, `dist/`, `data/`, `test-results/`, `playwright-report/`, `.kiro/collaboration-local/`. The raw capture stays private in that folder and is not copied here. Only the short excerpts below are.

## Capture excerpts (reviewer-safe)
Source: the prompts and replies captured in this session, in order. The capture has no per-entry timestamps, so entries carry a turn number, not a date. The only verifiable date is that the capture files were last modified on 2026-12-06 (local time).

Omissions and redactions:
- `[...]` in the middle of a quote, and a leading `...` at the start of one, mark text that was left out to keep the excerpt short. It is trimmed, not redacted.
- Redactions: none were needed inside the quoted text. Local paths, folder names, the session key and the hook metadata in the capture were left out entirely and are not shown.
- The kept words are exactly as captured. Nothing was reworded. Markdown bold markers and list bullets from the replies are dropped, and the words are kept.
- Turn numbers count the prompts in the capture (turn 1 was a readiness check and is skipped).

### Turn 2: returning customer (decision: server enforces one application)
Prompt:
> "...a returning customer gets exactly two taps with zero typing: review, then submit. use the signed-in demo customer's saved info, show a real confirmation, and prevent a second application if they double tap, retry, or refresh."

Reply:
> "A double tap, a retry or a refresh never creates a second application. The server enforces this, not only the page."

Reply, on the first failure of the phase:
> "Two tests failed on the first run, not the e2e ones. The unit run failed because Node 24 couldn't find the test folder. I changed the script to use a glob pattern and reran it."

Note: the wording is as captured. What failed was the whole unit-test command, not two tests.

### Turn 3: failed save (decision: save first, remember second)
Prompt:
> "make sure a failed save can't leave a false confirmation in memory or wipe out an earlier application, and that the customer can retry. keep it simple for this local demo."

Reply:
> "Before: the application was added to memory first, then written to disk. A failed write left a false confirmation in memory. A half-written file could also have wiped earlier applications on the next restart."
>
> "The write goes to a temp file and is renamed over the real file only when it succeeds. Memory updates only after that." [...] "The page shows "Nothing was submitted" and re-enables Submit. A retry uses the same key and works."

### Turn 4: new customer (decision: typed values win)
Prompt:
> "the mock should return a stale address and no phone number. make it clear that the address needs checking and let the customer correct it and enter a phone number." [...] "keep everything already typed and keep the loan amount, term and payment estimate on cancel or failure."

Reply:
> "It only fills empty fields, so anything already typed is kept." [...] "Cancel and Failure keep everything typed, plus the amount, term and payment, and show a message."

### Turn 5: Plaid (decision: report live checks honestly)
Historical: turns 5 and 6 show the state at that time. Live Sandbox has since been verified, see the Plaid section above.

Prompt:
> "use valid Sandbox keys only if they're already configured for this project. if they aren't, mark live Plaid verification pending."

Reply:
> "Plaid Sandbox is added as its own optional import choice, but live Sandbox did not run. There are no Plaid keys in this project or its environment, so live verification is pending."

### Turn 6: Plaid live check
Prompt:
> "the Sandbox values are now saved in this project's .env. please run the real Sandbox check again." [...] "keep the keys, tokens and imported values out of the output."

Reply:
> "The live Sandbox check did not run. `npm run plaid:live` exited with status 2 (skipped, not configured), and no Plaid request was made."
>
> "`.env` exists in the project root, but it is 0 bytes. It is most likely unsaved in your editor."

### Turn 7: Safe to Buy (a bug found by the test run)
Prompt:
> "apply monthly growth before the month-end payment and no growth while the balance is zero or negative. both lines should match when the purchase fits in the spending room."

Reply:
> "The first browser run had two failures. The assumptions text showed "7.000000000000001%", which was a real display bug, and I fixed it."

### Turn 8: this handoff
The prompt asked to check that Safe to Buy "describes a low point exactly at the goal accurately". This turn's reply is not in the capture yet. The result is in the table at the top of this note.

### Turn 15: shared sidebar and the new-customer form (a later iteration)
Feedback (prompt):
> "keep the same desktop sidebar on every page. right now it’s on Account, then it disappears when you open Personal Loan or Safe to Buy and the whole layout shifts." [...] "remove the three big buttons. focus First name as soon as the form opens"

What changed (reply):
> "Its size, place and the content edge match on all four. The current section is highlighted and stays put through the estimate, details, review and confirmation steps." [...] "...every field shows as soon as it opens, and First name is focused. The three big buttons are gone."

What was verified (reply):
> "the sidebar is the same on every page and doesn't move between steps;" [...] "the form shows all fields with First name focused and in view, on mobile too;" [...] "...exit 0, 21 of 21 checks. It returned to the filled form and did not submit."

Note: the last quote is the `npm run plaid:link` result. This change was later pushed to `main` and checked on the live demo.
