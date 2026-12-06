'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { validateQuote, validateApplicant } = require('../../lib/applicant');
const { importFromBank, SUCCESS_PROFILE } = require('../../lib/mockbank');

const good = {
  firstName: 'Sam', lastName: '', email: 'sam@example.com', phone: '(512) 555-0100',
  street: '1 Main St', city: 'Austin', state: 'tx', zip: '78701', annualIncome: '$60,000',
};

test('valid applicant passes; last name is optional; state is upper-cased; income parsed', () => {
  const { errors, value } = validateApplicant(good);
  assert.deepEqual(errors, {});
  assert.equal(value.lastName, '');
  assert.equal(value.state, 'TX');
  assert.equal(value.annualIncome, 60000);
});

test('first name is required, last name is not', () => {
  assert.ok(validateApplicant({ ...good, firstName: '  ' }).errors.firstName);
  assert.equal(validateApplicant({ ...good, lastName: '' }).errors.lastName, undefined);
});

test('phone, email, state, zip and income rules', () => {
  const e = validateApplicant({ ...good, phone: '', email: 'nope', state: 'Texas', zip: '787', annualIncome: 'abc' }).errors;
  assert.ok(e.phone && e.email && e.state && e.zip && e.annualIncome);
});

test('quote limits: whole dollars 1,000 to 50,000 and listed terms', () => {
  assert.deepEqual(validateQuote({ amount: 5000, termMonths: 24 }).errors, {});
  assert.ok(validateQuote({ amount: 999, termMonths: 24 }).errors.amount);
  assert.ok(validateQuote({ amount: 50001, termMonths: 24 }).errors.amount);
  assert.ok(validateQuote({ amount: 5000.5, termMonths: 24 }).errors.amount);
  assert.ok(validateQuote({ amount: NaN, termMonths: 24 }).errors.amount);
  assert.ok(validateQuote({ amount: 5000, termMonths: 25 }).errors.termMonths);
});

test('mock bank: success has a stale address and no phone; cancel and fail behave', () => {
  const ok = importFromBank('success');
  assert.equal(ok.http, 200);
  assert.equal(ok.body.profile.phone, null);
  assert.equal(SUCCESS_PROFILE.address.lastUpdated, '2019-03');
  assert.equal(importFromBank('cancel').body.status, 'cancelled');
  assert.equal(importFromBank('fail').http, 502);
  assert.equal(importFromBank('nope').http, 400);
});
