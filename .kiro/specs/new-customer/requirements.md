# Requirements: New Customer Personal Loan Flow

## Introduction
A new (not signed-in) customer gets a quote, supplies personal details by typing them or by importing them from a mock bank, reviews, and submits. The returning customer flow is unchanged.

## Requirements

### N1. Editable quote
1. The quote screen SHALL default to $5,000, 24 months, 12.9% APR.
2. Loan amount (whole dollars, $1,000 to $50,000) and term (12, 18, 24, 36, 48, 60 months) SHALL be editable.
3. The monthly payment estimate SHALL update as either value changes, using the same formula as the returning flow (`lib/loan.js`).
4. Invalid amounts SHALL show an inline message and block Continue.
5. APR is fixed at 12.9% and not editable.

### N2. Manual entry
1. The details screen SHALL offer "Enter details manually".
2. WHEN the customer picks it THEN the form SHALL appear, **First name** SHALL receive focus, and SHALL be scrolled into view. This SHALL hold on mobile and desktop.
3. First name is a required field. Last name is optional and labelled "(optional)". A single-name customer SHALL be able to apply.
4. Other fields: email, phone, street, city, state, ZIP, annual income. All required.

### N3. Mock bank import (no credentials)
1. The details screen SHALL offer "Import from my bank (mock)". It SHALL need no credentials, keys or accounts.
2. The mock SHALL show three clearly labelled outcomes: Success, Cancel, Failure, each one tap away.
3. **Success** SHALL return a first name, last name, email, income, a **stale address** (last updated March 2019) and **no phone number**.
4. Imported values SHALL fill only empty fields. Anything the customer already typed SHALL be kept.
5. After a success with an imported address, the screen SHALL state that the address needs checking, mark the address fields, show that the phone number is missing, and require the customer to tick "I have checked this address and it is current" before review.
6. The customer SHALL be able to edit the address and enter a phone number.
7. **Cancel** and **Failure** SHALL leave every typed value, the loan amount, the term and the payment estimate unchanged and visible. Cancel shows a neutral message. Failure shows an error and the customer can retry or enter manually.

### N4. Review and submit
1. Review SHALL list the quote and all details, with "Edit details" that keeps all values.
2. Submit SHALL create one application, show a confirmation with a reference number, and use the server's own estimate.
3. Server SHALL validate every field and the quote, and reject invalid input with field errors (HTTP 400).
4. Duplicate protection from the returning flow (R5) and failed-save safety (R8) SHALL apply: a double tap, retry or refresh SHALL not create a second application, and a failed save SHALL leave no false confirmation.

5. Applications SHALL be scoped to the visitor's browser session, so two visitors with the same mock details each get their own application (see `hosted-demo` H4). Within one session the same email and quote returns the original.
6. The confirmation SHALL say what the demo does, and stay true when it is hosted: no email is sent, nobody reviews the application, it is saved only in this demo for this browser, a refresh shows the same confirmation. Status SHALL read "Received (demo)". A refresh SHALL show the saved confirmation and "Start a new application" SHALL clear it.

### N5. Responsive and accessible
1. Works on mobile (Pixel 7) and desktop (1280px).
2. Every input and button is at least 44px tall. Inputs use a 16px font. Every input has a visible label. Errors are announced (`role="alert"`) and tied to the field.

### N6. No regression
1. The returning customer flow SHALL still take exactly two taps and zero typing from its estimate.
2. Local credentials and `.kiro/collaboration-local/` stay git-ignored.

## Out of scope
Real bank connections, real address verification, identity checks, underwriting.

---

## Addendum: Plaid Sandbox import

### N7. Plaid Sandbox as a separate, optional bank import
1. The details screen SHALL offer "Import with Plaid (Sandbox)" as its own choice, next to manual entry and the mock bank.
2. Manual entry and the mock bank SHALL work with no Plaid credentials, and the app SHALL start and pass its tests with none configured.
3. Only the **Sandbox** environment is supported. Any other `PLAID_ENV` SHALL be treated as not configured.
4. These SHALL stay on the server: client ID, secret, link token creation, public token exchange, access token, identity requests. The access token SHALL never be sent to the browser, and SHALL be removed from Plaid after the profile is fetched (best effort).
5. The browser SHALL receive only: a link token (to open Link) and the profile fields needed to fill the form (first name, last name, email, phone, address, income if known). The browser sends the one-time public token back to the server.
6. Plaid Link's script SHALL load only when the customer picks Plaid.
7. Imported Plaid values follow the same merge rule as the mock: fill empty fields only. An imported address SHALL still require the customer to confirm it.
8. IF Plaid is not configured, the script cannot load, link token creation fails, the customer cancels, Link reports an error, or the exchange fails THEN the draft, loan amount, term and payment estimate SHALL stay unchanged and a clear message SHALL be shown. The customer can retry, use the mock, or enter details manually.
9. Setup instructions and an example config with placeholders SHALL be provided. Real keys SHALL be git-ignored. Placeholder values SHALL count as not configured.
10. Live Sandbox verification SHALL be reported as pending unless valid Sandbox keys were already configured for this project.
