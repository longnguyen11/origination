# Requirements: Returning Customer Personal Loan Flow

## Introduction
A signed-in returning customer applies for a personal loan using information already saved on file. Default offer: $5,000 over 24 months at 12.9% APR. Each requirement below has a test that proves it (see `tasks.md`).

## Requirements

### R1. Payment estimate
1. WHEN the estimate screen loads THEN it SHALL show amount $5,000, term 24 months, APR 12.9%.
2. The monthly payment SHALL be computed with `P*r/(1-(1+r)^-n)`, `r = APR/12`, rounded to cents. For the default offer it SHALL be $237.47.
3. The screen SHALL show total interest ($699.28) and total repayment ($5,699.28).

### R2. Two taps, zero typing
1. From the estimate screen, the customer SHALL reach a confirmation using exactly two taps: "Review application", then "Submit application".
2. The flow SHALL need zero keystrokes and have no input, textarea, select or editable element.
3. The two taps SHALL send exactly one application request.

### R3. Saved information
1. The review screen SHALL show the demo customer's saved name, email, phone, address, employment and income, read from the server.
2. The client SHALL NOT send personal data. The server SHALL use its own copy of the customer and the offer.

### R4. Confirmation
1. After submit, the customer SHALL see a reference number (`NYM-` plus 8 hex characters), amount, term, APR, monthly payment, submit time and status "Received (demo)".
2. The confirmation text SHALL say what the demo does, and stay true when it is hosted: no email is sent, nobody reviews the application, it is saved only in this demo for this browser, and a refresh shows the same confirmation. It SHALL NOT claim that nothing leaves the computer.
3. A refresh or a later visit SHALL show the confirmation from server state.

### R5. Duplicate prevention
1. A double tap on Submit SHALL create exactly one application.
2. A retry of the same request (for example after a lost response) SHALL return the original application.
3. After a submit, revisiting the page SHALL NOT offer the form again, even with cleared browser storage.
4. The server SHALL enforce this with an idempotency key plus one application per customer and offer. A request with a different key SHALL return the original and `duplicate: true`.
5. Five parallel requests from one browser session SHALL create one application.
6. Duplicate protection SHALL be per browser session, not global: another visitor's application SHALL NOT block or appear for this visitor (see `hosted-demo` H2 and H3). Items 1 to 5 hold within one session.

### R6. Responsive and usable
1. The full flow SHALL work on mobile (Pixel 7 profile, touch) and desktop (1280px).
2. Buttons and inputs SHALL be at least 44px tall and fully on screen.

### R7. Repository hygiene
1. `.kiro/collaboration-local/`, `.env` files, key files, credential files, runtime data (`data/`), build output (`dist/`) and test output SHALL be git-ignored.

### R8. Failed save
1. IF saving fails THEN the system SHALL NOT show or remember a confirmation, SHALL keep every earlier application intact, and SHALL return an error (HTTP 500).
2. The customer SHALL be able to tap Submit again with the same key and succeed.
3. A save SHALL be all-or-nothing (temp file, then rename). An unreadable data file SHALL be kept as a backup, never overwritten. A leftover temp file SHALL NOT affect loading.

### R9. Navigation
1. Every demo page SHALL link to the other demo pages (nav bar). The confirmation SHALL link to Safe to Buy. These links SHALL NOT add a tap or a field to R2.

## Out of scope
New-customer flow, real authentication, real underwriting, real payments, real email.

## Update: account home
The estimate now lives at /returning (the Two-tap demo card on the home page / opens it). Review and submit from the estimate is still exactly two taps with zero typing. See .kiro/specs/account-home/.
