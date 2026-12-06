'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../../lib/safe');
const { DEMO_ACCOUNT } = require('../../lib/account');

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);
const base = { balance: 7000, goal: 5000, purchase: 3000, years: 10 };

test('shared demo account holds $7,000 and defaults are $5,000 goal', () => {
  assert.equal(DEMO_ACCOUNT.balance, 7000);
  assert.equal(S.DEFAULT_GOAL, 5000);
  assert.equal(S.PURCHASE_MAX, 10000);
  assert.deepEqual(S.HORIZONS, [10, 25, 50]);
});

test('spending room is balance minus goal and never below zero', () => {
  assert.equal(S.spendingRoom(7000, 5000), 2000);
  assert.equal(S.spendingRoom(7000, 7000), 0);
  assert.equal(S.spendingRoom(7000, 9000), 0);
  assert.equal(S.spendingRoom(7000, 0), 7000);
});

test('card payment: $1,000 at 24% APR over 12 months', () => {
  const pmt = S.cardPayment(1000);
  near(pmt, 94.5596, 1e-3);
  near(pmt * 12 - 1000, 134.7152, 1e-2);
  assert.equal(S.cardPayment(0), 0);
});

test('savings grow 7% effective per year', () => {
  const m = S.monthlyGrowth();
  near(m, 0.005654145, 1e-8);
  near(S.simulate(1000, 12)[12], 1070, 1e-9);
  near(S.simulate(5000, 120)[120], 5000 * Math.pow(1.07, 10), 1e-6);
  near(S.simulate(5000, 120)[120], 9835.757, 1e-2);
});

test('growth is applied before the month-end payment', () => {
  const m = S.monthlyGrowth();
  const s = S.simulate(1000, 2, 100, 1);
  near(s[1], 1000 * (1 + m) - 100); // growth then payment
  assert.notEqual(Math.round(s[1] * 1e6), Math.round((1000 - 100) * (1 + m) * 1e6)); // not payment then growth
  near(s[2], s[1] * (1 + m)); // no payment in month 2
});

test('no growth while the balance is zero or negative', () => {
  assert.deepEqual(S.simulate(0, 3), [0, 0, 0, 0]);
  assert.deepEqual(S.simulate(-500, 3), [-500, -500, -500, -500]);
  // Starts at 0, pays 10 a month for 3 months: goes negative and stays flat, no interest.
  assert.deepEqual(S.simulate(0, 5, 10, 3), [0, -10, -20, -30, -30, -30]);
  // Growth is decided from the balance at the start of the month.
  const m = S.monthlyGrowth();
  const s = S.simulate(100, 2, 200, 1);
  near(s[1], 100 * (1 + m) - 200);
  assert.ok(s[1] < 0);
  assert.equal(s[2], s[1]); // negative: no growth
});

test('both lines match when the purchase fits in the spending room', () => {
  for (const purchase of [0, 500, 1500, 2000]) {
    const p = S.project({ ...base, purchase });
    assert.equal(p.fits, true);
    assert.equal(p.financed, 0);
    assert.equal(p.payment, 0);
    assert.equal(p.interest, 0);
    assert.deepEqual(p.cashOnly.series, p.withCard.series);
    assert.equal(p.gap, 0);
    assert.equal(p.cashOnly.lowest, p.withCard.lowest);
  }
});

test('over the room: cash is capped at the room and the rest is financed', () => {
  const p = S.project({ ...base, purchase: 3000 });
  assert.equal(p.room, 2000);
  assert.equal(p.cash, 2000);
  assert.equal(p.financed, 1000);
  assert.equal(p.fits, false);
  near(p.payment, 94.5596, 1e-3);
  near(p.interest, 134.7152, 1e-2);
  assert.equal(p.cashOnly.start, 5000);
  assert.equal(p.withCard.start, 5000);
});

test('over the room: independent month by month check of both lines at 10, 25 and 50 years', () => {
  const g = Math.pow(1.07, 1 / 12) - 1;
  const pmt = (1000 * 0.02) / (1 - Math.pow(1.02, -12));
  for (const years of [10, 25, 50]) {
    let a = 5000;
    let b = 5000;
    for (let t = 1; t <= years * 12; t++) {
      if (a > 0) a *= 1 + g;
      if (b > 0) b *= 1 + g;
      if (t <= 12) b -= pmt;
    }
    const p = S.project({ ...base, years });
    near(p.cashOnly.ending, a, 1e-6);
    near(p.withCard.ending, b, 1e-6);
    near(p.gap, a - b, 1e-6);
    assert.equal(p.cashOnly.series.length, years * 12 + 1);
  }
  near(S.project(base).cashOnly.ending, 9835.757, 1e-2);
});

test('lowest projected balance and goal shortfall', () => {
  const p = S.project(base);
  assert.equal(p.withCard.lowestMonth, 12); // after the last payment, growth wins afterwards
  assert.equal(p.withCard.lowest, p.withCard.series[12]);
  assert.ok(p.withCard.lowest < 5000);
  assert.equal(p.withCard.belowGoal, true);
  near(p.withCard.shortfall, 5000 - p.withCard.lowest, 1e-9);
  assert.equal(p.cashOnly.lowest, 5000); // start, then only grows
  assert.equal(p.cashOnly.lowestMonth, 0);
  assert.equal(p.cashOnly.belowGoal, false);
});

test('a low point exactly at the goal is "at", not above or below', () => {
  // Spend exactly the room: the cash-only line starts at the goal and only grows.
  const exact = S.project({ ...base, purchase: 2000 });
  assert.equal(exact.cashOnly.lowest, 5000);
  assert.equal(exact.cashOnly.goalStatus, 'at');
  assert.equal(exact.withCard.goalStatus, 'at');
  assert.equal(exact.cashOnly.belowGoal, false);
  assert.equal(exact.cashOnly.shortfall, 0);
  // One slider step less is above, one step more (card) dips below.
  assert.equal(S.project({ ...base, purchase: 1950 }).cashOnly.goalStatus, 'above');
  assert.equal(S.project({ ...base, purchase: 2500 }).withCard.goalStatus, 'below');
  assert.equal(S.project({ ...base, purchase: 2500 }).cashOnly.goalStatus, 'at');
  // A tiny card balance is repaid by growth, so the card line's low point is its start: exactly the goal.
  assert.equal(S.project({ ...base, purchase: 2050 }).withCard.goalStatus, 'at');
  // Balance equal to the goal with no purchase.
  assert.equal(S.project({ ...base, goal: 7000, purchase: 0 }).cashOnly.goalStatus, 'at');
  // Cents: float noise does not turn "at" into "below".
  const cents = S.project({ balance: 7000, goal: 4999.99, purchase: 2000.01, years: 10 });
  assert.equal(cents.cashOnly.goalStatus, 'at');
  // Goal above the balance is below from the start.
  assert.equal(S.project({ ...base, goal: 8000, purchase: 0 }).cashOnly.goalStatus, 'below');
});

test('a big purchase can push savings below zero, and then it stays flat', () => {
  const p = S.project({ ...base, purchase: 10000 });
  assert.equal(p.financed, 8000);
  assert.ok(p.withCard.lowest < 0);
  near(p.withCard.ending, p.withCard.series[12], 1e-9);
  assert.equal(p.withCard.series[600 > p.months ? p.months : 600], p.withCard.series[12]);
  assert.ok(p.gap > 0);
});

test('goal above the balance: room is zero, everything is financed', () => {
  const p = S.project({ ...base, goal: 8000, purchase: 1000 });
  assert.equal(p.room, 0);
  assert.equal(p.cash, 0);
  assert.equal(p.financed, 1000);
  assert.equal(p.cashOnly.start, 7000);
  assert.equal(p.cashOnly.belowGoal, true);
});

test('goal of zero: all savings are spending room', () => {
  const p = S.project({ ...base, goal: 0, purchase: 7000 });
  assert.equal(p.room, 7000);
  assert.equal(p.financed, 0);
  assert.equal(p.cashOnly.start, 0);
  assert.deepEqual(p.cashOnly.series.slice(0, 3), [0, 0, 0]);
});

test('validation and bad input', () => {
  assert.deepEqual(S.validate({ goal: 5000, purchase: 3000 }), {});
  assert.ok(S.validate({ goal: -1, purchase: 0 }).goal);
  assert.ok(S.validate({ goal: NaN, purchase: 0 }).goal);
  assert.ok(S.validate({ goal: 1e7, purchase: 0 }).goal);
  assert.ok(S.validate({ goal: 5000, purchase: 10001 }).purchase);
  assert.throws(() => S.project({ ...base, years: 5 }), RangeError);
  assert.throws(() => S.project({ ...base, goal: -5 }), RangeError);
  assert.throws(() => S.project({ ...base, balance: -1 }), RangeError);
});
