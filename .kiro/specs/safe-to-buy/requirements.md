# Requirements: Safe to Buy

## User problem
Someone with $7,000 in savings wants to buy something today. They also want to keep an emergency savings goal (start: $5,000). They do not know how much they can spend without putting that goal at risk, or what it costs them if they buy more than that and put the rest on a card.

**Safe to Buy** helps them decide how much to spend today while the emergency goal stays in view.

## The two tradeoffs
1. **Stay inside the spending room (cash only).** Spend only the money above the goal. The goal stays whole, there is no card interest, and the savings keep growing. The cost: the purchase is capped, so they do not get the part that does not fit.
2. **Buy it all, finance the rest (cash plus card).** Pay the same cash up front, put the rest on a card at an illustrative 24% APR, and repay it from savings over 12 months. The benefit: they get the whole purchase today. The cost: card interest, a dip in savings that can fall below the goal or below zero, and lost growth for years.

When the purchase fits in the spending room, the two choices are the same.

## Requirements

### S1. Starting data
1. The balance SHALL come from the shared demo account on the server (`/api/account`), $7,000.
2. The emergency savings goal SHALL start at $5,000 and be editable ($0 to $1,000,000). Invalid values SHALL show a message and leave the last valid result on screen.
3. A purchase slider SHALL run from $0 to $10,000 in $50 steps.
4. Spending room = max(0, balance - goal).

### S2. Two savings lines
1. **Cash only:** cash paid = min(purchase, spending room). Start balance = balance - cash paid.
2. **Cash plus card:** pay the same cash up front. Finance (purchase - cash paid) at 24% APR (2% a month) in 12 equal monthly payments taken from savings.
3. Positive savings SHALL grow at 7% effective per year (monthly rate 1.07^(1/12) - 1).
4. Each month: apply growth first, then the month-end card payment. No growth while the balance at the start of the month is zero or negative. Negative balances do not earn or charge anything.
5. WHEN the purchase fits in the spending room THEN both lines SHALL be identical.

### S3. Views and outputs
1. The chart SHALL offer 10, 25 and 50 year views, 10 by default.
2. The screen SHALL show the assumptions, total card interest, monthly card payment, lowest projected balance for each line (and whether it is above the goal), ending balance for each line, and how far apart the ending balances are.
3. Each line's lowest balance SHALL be compared with the goal in whole cents and described as one of three states: "below goal" (with the shortfall), "exactly at goal", or "above goal". A low point exactly at the goal SHALL never be called above or below it, in the table or in the summary sentence. Example: a purchase equal to the spending room leaves the cash-only line exactly at the goal.
4. The goal SHALL be drawn on the chart, with its label kept readable over the lines. Lines SHALL differ by style (solid and dashed), not by colour alone.
5. A text alternative (summary sentence and a table by year) SHALL be available.

### S4. Getting there
1. Every demo page SHALL link to Safe to Buy in a shared navigation bar.
2. The returning and new customer confirmations SHALL link to Safe to Buy.
3. These links SHALL NOT change the returning flow: still exactly two taps and zero typing from its estimate.

### S5. Mobile and desktop
1. The chart, slider, goal field and view buttons SHALL work on mobile (Pixel 7) and desktop (1280px) with no sideways scrolling.
2. Controls are at least 44px tall. The slider works by touch and by keyboard (arrow keys).

### S6. Honesty
1. The page SHALL state that the numbers are illustrations, not advice or an offer, and that the 24% APR is illustrative.

## Out of scope
Real accounts, deposits and withdrawals, taxes, fees, credit checks, advice.

## Update: account home
Safe to Buy is reached from the Safe to Buy card on / or directly at /safe-to-buy, and has an Account back link instead of the old nav bar. At desktop width the controls and breakdown are on the left and the chart on the right; on a phone they stack. The balance still comes from GET /api/account, shared with the home page. See .kiro/specs/account-home/.
