# Design: Safe to Buy

## Files
| File | Role |
|---|---|
| `lib/account.js` | Shared demo account: `Shared Demo Savings`, $7,000. |
| `lib/safe.js` | Pure math. Loads in Node and the browser (`window.SafeToBuy`, served at `/safe.js`). |
| `public/safe-to-buy.html`, `safe.js` | The page at `/safe-to-buy`. Controls, summary, chart, table. |
| `server.js` | `GET /api/account`, page and shared script routes. |
| all pages | Shared `nav` bar with Returning customer, New customer, Safe to Buy. |

## Model (`lib/safe.js`)
```
room      = max(0, balance - goal)
cash      = min(purchase, room)
financed  = purchase - cash
r         = 24% / 12 = 2% a month
payment   = financed * r / (1 - (1 + r)^-12)        (0 when financed = 0)
interest  = 12 * payment - financed
g         = 1.07^(1/12) - 1

month t = 1..N:
  if balance > 0: balance = balance * (1 + g)       growth first
  if t <= 12 (card line only): balance = balance - payment   month-end payment
```
- Cash only: start = balance - cash, no payments.
- Cash plus card: same start, with payments.
- Monthly series, N = 12 x years (120, 300, 600). Lowest = min over months 0..N. Ending = month N. Gap = cash-only ending - card ending.
- Math is unrounded. Display rounds. Both lines run the same loop, so they are identical when `payment = 0`.

## Page
1. Account card: balance, goal input, spending room.
2. Slider with a bar showing how much of the range fits in the room.
3. Summary sentence (`aria-live`).
4. View buttons (10, 25, 50 years, `aria-pressed`).
5. SVG chart drawn by hand, re-drawn on resize. Cash only: solid blue. Cash plus card: dashed orange, drawn on top. Goal: dotted line. Zero line when the chart goes below zero. End markers differ in shape.
6. Comparison table, gap line, assumptions list, details with a yearly table.

## Mobile
Chart width follows its container (min 280px). Height 260px under 520px wide, else 340px. Slider thumb is 44px. Table text wraps, no horizontal scroll.

## Navigation
`nav.tabs` on each page. Confirmation screens (returning and new) get a "Safe to Buy" link styled as a button (a link, not a form control, so the returning flow tap count is unchanged).

## Goal status
`summarize()` compares `round(lowest*100)` with `round(goal*100)` and returns `goalStatus` = `below`, `at` or `above` (and a shortfall only for `below`). The page uses it for the table cell and the summary sentence. Example at the default goal: purchase $1,950 is above, $2,000 is exactly at, and $2,500 puts the card line below.

A tiny card balance can be repaid by growth alone (monthly growth on $5,000 is larger than a $4.72 payment), so the card line's low point can be its start, exactly at the goal. The sentence for that case says the savings never go below the goal and the low point is exactly the goal.

## Data flow
```
page load -> GET /api/account -> {account:{name, balance:7000}}
   ok    -> show app: goal = 5000, purchase = 3000, years = 10 -> update()
   error -> message "could not load your balance" + Try again (retries the same request)
input (goal / slider / years) -> update():
   validate goal (0 to 1,000,000) -> invalid: message, keep last valid result
   project({balance, goal, purchase, years}) -> room, cash, financed, payment, interest,
        cashOnly and withCard series, lowest, ending, goalStatus, gap
   render summary, table, year table, chart (chart also re-renders on resize)
```
No server call after the balance loads. All math runs in the browser from `lib/safe.js`, the same file the unit tests load.

## API and error states
| Request | Result | Client behaviour |
|---|---|---|
| `GET /api/account` | 200 `{account}` | Show the page |
| `GET /api/account` fails (non-200 or network) | none | Page hidden, alert with "Try again" |
| Goal blank, negative, over $1,000,000 or not a number | n/a | Inline alert, `aria-invalid`, last valid result stays |
| Slider | always valid ($0 to $10,000, step $50) | n/a |

## Edge cases
- Goal above the balance: room is $0, everything is financed, even cash-only starts below the goal.
- Goal $0: all savings are room.
- Purchase $0: lines equal, text explains the room (and says any purchase needs the card when the room is $0).
- Purchase equal to the room: both lines identical, low point exactly at the goal.
- Large purchase: card line goes below zero, stays flat after month 12 (no growth, no interest on a negative balance), the table shows a negative low point.
- Tiny financed amount: growth outruns the payment, low point is the start.
- Cents in the goal: compared in whole cents, so float noise cannot turn "at" into "below".
- 50 year view: card line hugs the bottom of the chart. The numbers table and year table carry the detail.
- Narrow screens: chart and nav fit, table wraps, no sideways scroll.

## Tests
- Unit: room floor, card payment, growth rate, growth before payment, no growth at or below zero, lines match when it fits, lowest and gap, horizon lengths, input validation.
- Browser, mobile and desktop: data load, defaults, goal edit, slider, fits case (lines match), card case (numbers equal the library), horizons, chart lines present, overflow and 44px, keyboard slider, navigation from the loan pages, balance load failure and retry.
