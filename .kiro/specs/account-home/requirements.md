# Requirements: Account Home and Shared Look

## User problem
The demo opened straight into a loan estimate with a row of demo tabs. A reviewer did not see a signed-in bank. They need one clear entry point that shows who is signed in, the balance, and the three things they can do, then pages that look like part of the same app on desktop and phone.

## Requirements
- **A1 Account home at `/`.**
  - A1.1 It shows the signed-in demo customer's name (Jordan Rivera) and a small "Verified customer" badge.
  - A1.2 It shows the shared $7,000 balance in a wide white card.
  - A1.3 It shows three rounded quick action cards in one row on desktop: **Personal Loan** (opens `/new`), **Safe to Buy** (opens `/safe-to-buy`) and a lightly tinted **Two-tap demo** (opens `/returning`). Each has an icon, a short description and a chevron.
  - A1.4 Only links that work are shown. No placeholder links.
  - A1.5 The balance comes from `GET /api/account`, the same source Safe to Buy uses. Home sets no cookie.
- **A2 Home layout.**
  - A2.1 Desktop (above 760px): a full-height indigo gradient sidebar holds the name, badge and account links. The main area holds the balance and the cards.
  - A2.2 Mobile (760px and below): the sidebar becomes a compact full-width profile header. The balance comes next, then the quick actions as full-width tap targets, then the account links.
  - A2.3 At 320px wide there is no horizontal scroll and no wrapped link text.
- **A3 Returning estimate has its own URL.** `/returning` shows the estimate, review and confirmation exactly as before. `/` no longer shows the estimate.
- **A4 Consistent page shell for loan and Safe to Buy** (`/returning`, `/new`, `/safe-to-buy`).
  - A4.1 Deep indigo title area with the page title and a clear **Account** back link to `/`.
  - A4.2 Light gray page, white rounded cards, dark text, one spacing scale.
  - A4.3 Back link is at least 44px tall, keyboard reachable, with a visible focus ring.
- **A5 Loan page layout.**
  - A5.1 Desktop: loan terms sit beside the monthly payment and the action.
  - A5.2 Review: applicant details and the loan summary are separate cards.
  - A5.3 Success: a clear green state with the reference number.
  - A5.4 Narrow screens: one column in reading order. The primary button is easy to reach and at least 44px tall.
- **A6 Safe to Buy layout.**
  - A6.1 Desktop (above 900px): purchase controls and the spending breakdown on the left, chart with the 10, 25 and 50 year controls on the right.
  - A6.2 Mobile: controls, then chart, then breakdown, then assumptions.
  - A6.3 The spending room, plain-language explanation, numbers and the two distinct chart lines are unchanged.
- **A7 Nothing else changes.** Loan defaults ($5,000, 24 months, 12.9% APR), signed-in demo data, exactly two taps and zero typing from the estimate, new customer manual and mock flows, First name focus, import cancel and failure recovery, optional Plaid Sandbox, per-session duplicate protection, direct URLs for `/new` and `/safe-to-buy`, keyboard navigation, visible focus and 44px touch targets.

## Data flow
`/` -> `GET /api/account` -> `{ account, customer: { firstName, lastName } }` -> home renders name and balance. Cards are plain links. `/returning` -> `GET /api/session` (sets the session cookie) as before.

## API and error states
- `GET /api/account` adds a `customer` object with first and last name only. No email, phone or address. It still sets no cookie.
- If `/api/account` fails, home shows an error with a **Try again** button. The quick action cards and account links still work, because they are plain links.
- `/returning` load failure keeps its existing message.

## Edge cases
- Long name or large text: the header wraps inside its box, with no horizontal scroll.
- 320px wide: all three pages have no horizontal scroll, and links do not wrap.
- Keyboard: Tab order follows reading order. Every link and button shows a focus ring.
- Direct visits to `/new`, `/safe-to-buy` and `/returning` work with no prior page.
- A visitor who already applied sees `/returning` as the confirmation, per session, as before.

## Update: one shell on every page (A8)
- A8.1 Desktop (above 760px): the same 280px indigo sidebar (name, verified badge, account links) is on Account, `/returning`, `/new` and Safe to Buy. Sidebar position and size, and the main column's left edge, are identical on every page.
- A8.2 The current section is highlighted (`aria-current="page"`): Account home, Two-tap demo, Personal Loan or Safe to Buy. It stays highlighted, and the sidebar stays in place, through estimate, details, review and confirmation.
- A8.3 Phone (760px and below): the compact profile header shows on every page. Inner pages have an **Account** back link (44px or taller). On desktop the sidebar replaces the back link.
- A8.4 The name comes from `GET /api/account` through one shared script (`public/shell.js`).
