'use strict';

// Shared by the browser (window.Applicant) and the server (require).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Applicant = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const TERMS = [12, 18, 24, 36, 48, 60];
  const AMOUNT_MIN = 1000;
  const AMOUNT_MAX = 50000;
  const NEW_APR = 12.9;

  const str = (v) => (typeof v === 'string' ? v.trim() : '');

  function validateQuote({ amount, termMonths } = {}) {
    const errors = {};
    const a = typeof amount === 'string' && amount.trim() !== '' ? Number(amount) : amount;
    if (typeof a !== 'number' || !Number.isInteger(a) || a < AMOUNT_MIN || a > AMOUNT_MAX) {
      errors.amount = `Enter a whole dollar amount from $${AMOUNT_MIN.toLocaleString('en-US')} to $${AMOUNT_MAX.toLocaleString('en-US')}.`;
    }
    const t = Number(termMonths);
    if (!TERMS.includes(t)) errors.termMonths = 'Choose a term from the list.';
    return { errors, value: { amount: a, termMonths: t } };
  }

  function validateApplicant(input = {}) {
    const v = {
      firstName: str(input.firstName),
      lastName: str(input.lastName), // optional
      email: str(input.email),
      phone: str(input.phone),
      street: str(input.street),
      city: str(input.city),
      state: str(input.state).toUpperCase(),
      zip: str(input.zip),
      annualIncome: typeof input.annualIncome === 'string' ? input.annualIncome.replace(/[$,\s]/g, '') : input.annualIncome,
    };
    const e = {};
    if (!v.firstName) e.firstName = 'Enter your first name.';
    else if (v.firstName.length > 60) e.firstName = 'First name is too long.';
    if (v.lastName.length > 60) e.lastName = 'Last name is too long.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) e.email = 'Enter an email like name@example.com.';
    const digits = v.phone.replace(/\D/g, '');
    if (!(digits.length === 10 || (digits.length === 11 && digits[0] === '1'))) e.phone = 'Enter a 10 digit phone number.';
    if (!v.street) e.street = 'Enter your street address.';
    if (!v.city) e.city = 'Enter your city.';
    if (!/^[A-Z]{2}$/.test(v.state)) e.state = 'Enter a 2 letter state, like TX.';
    if (!/^\d{5}$/.test(v.zip)) e.zip = 'Enter a 5 digit ZIP code.';
    const inc = v.annualIncome === '' || v.annualIncome == null ? NaN : Number(v.annualIncome);
    if (!(inc > 0 && inc <= 10000000)) e.annualIncome = 'Enter your yearly income before tax, like 60000.';
    v.annualIncome = inc;
    return { errors: e, value: v };
  }

  // Field order, used to focus the first problem.
  const FIELD_ORDER = ['firstName', 'lastName', 'email', 'phone', 'street', 'city', 'state', 'zip', 'annualIncome'];

  return { TERMS, AMOUNT_MIN, AMOUNT_MAX, NEW_APR, FIELD_ORDER, validateQuote, validateApplicant };
});
