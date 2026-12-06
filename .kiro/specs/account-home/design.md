# Design: Account Home and Shared Look

## Routes
| Path | Page | Notes |
|---|---|---|
| `/` | `public/home.html` + `home.js` | Account home. Loads `/api/account`. |
| `/returning` | `public/index.html` + `app.js` | Returning estimate, review, confirmation. Same code as before. |
| `/new` | `public/new.html` | New customer. |
| `/safe-to-buy` | `public/safe-to-buy.html` | Safe to Buy. |

`PAGES` in `server.js` maps `/` to `home.html` and `/returning` to `index.html`. `scripts/build.js` checks `home.js`.

## Styling
One stylesheet, `public/styles.css`. Design tokens on `:root`: indigo (`--indigo-900`, `--indigo-700`), gray page (`--page`), white card, dark text, radius, spacing. Existing class names stay so scripts and tests keep working.
- **Page shell:** `.hero` (deep indigo title area) with `.back` link and `h1`, then `main`.
- **Loan page:** `.loan-grid` is two columns above 760px (terms | payment and action), one column below. Review uses two `.card` blocks. `.success` is the green state.
- **Safe to Buy:** `.stb-grid` is two columns above 900px (left: savings, slider, breakdown; right: chart). Mobile source order is controls, chart, breakdown, assumptions. On desktop, grid areas place the breakdown under the controls and the assumptions under the chart.
- **Home:** `.home` is a grid of a 280px sidebar and the main area above 760px. Below that, the sidebar is a header, then main, with the account links moved below the quick actions (the links list is in the main column on mobile and in the sidebar on desktop; one list in the DOM, placed with grid areas).

## Focus and touch
`:focus-visible` outline on links and buttons. Links used as controls are at least 44px tall.

## Tests
Browser tests (both profiles): home content and links, desktop sidebar versus mobile header, balance equals Safe to Buy's, all three quick actions work, back links, no horizontal scroll at 320px on all pages, focus visible, 44px targets, desktop two-column layouts. Existing tests that opened `/` for the estimate now open `/returning`.
