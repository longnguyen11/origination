'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_OFFER, estimate } = require('../../lib/loan');

test('default offer is $5,000, 24 months, 12.9% APR', () => {
  assert.deepEqual({ ...DEFAULT_OFFER }, { amount: 5000, termMonths: 24, apr: 12.9 });
});

test('payment estimate for $5,000 / 24 mo / 12.9% is $237.47', () => {
  const q = estimate(DEFAULT_OFFER);
  assert.equal(q.monthlyPayment, 237.47);
  assert.equal(q.totalRepayment, 5699.28);
  assert.equal(q.totalInterest, 699.28);
});

test('zero APR splits evenly', () => {
  assert.equal(estimate({ amount: 2400, termMonths: 24, apr: 0 }).monthlyPayment, 100);
});

test('invalid terms are rejected', () => {
  assert.throws(() => estimate({ amount: 0, termMonths: 24, apr: 12.9 }), RangeError);
  assert.throws(() => estimate({ amount: 5000, termMonths: 0, apr: 12.9 }), RangeError);
});
