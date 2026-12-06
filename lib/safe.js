'use strict';

// Safe to Buy math. Loads in Node (require) and in the browser (window.SafeToBuy).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SafeToBuy = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const CARD_APR = 24; // illustrative
  const CARD_MONTHS = 12;
  const SAVINGS_RATE = 0.07; // effective per year
  const DEFAULT_GOAL = 5000;
  const DEFAULT_PURCHASE = 3000;
  const PURCHASE_MAX = 10000;
  const PURCHASE_STEP = 50;
  const GOAL_MAX = 1000000;
  const HORIZONS = [10, 25, 50];

  const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

  const monthlyGrowth = () => Math.pow(1 + SAVINGS_RATE, 1 / 12) - 1;

  // Money above the goal. Never below zero.
  function spendingRoom(balance, goal) {
    return Math.max(0, round2(balance - goal));
  }

  // Equal monthly payment on a card balance (unrounded).
  function cardPayment(financed, apr = CARD_APR, months = CARD_MONTHS) {
    if (!(financed > 0)) return 0;
    const r = apr / 100 / 12;
    return r === 0 ? financed / months : (financed * r) / (1 - Math.pow(1 + r, -months));
  }

  // Month by month. Growth first (only if the balance is above zero), then the month-end payment.
  function simulate(start, months, payment = 0, paymentMonths = 0) {
    const g = monthlyGrowth();
    const series = [start];
    let bal = start;
    for (let t = 1; t <= months; t++) {
      if (bal > 0) bal *= 1 + g;
      if (t <= paymentMonths) bal -= payment;
      series.push(bal);
    }
    return series;
  }

  function summarize(series, goal) {
    const lowest = Math.min(...series);
    // Compare in whole cents so a low point exactly at the goal is reported as 'at'.
    const cents = (n) => Math.round(n * 100);
    const status = cents(lowest) < cents(goal) ? 'below' : cents(lowest) === cents(goal) ? 'at' : 'above';
    return {
      series,
      start: series[0],
      lowest,
      lowestMonth: series.indexOf(lowest),
      ending: series[series.length - 1],
      goalStatus: status, // 'below' | 'at' | 'above'
      belowGoal: status === 'below',
      shortfall: status === 'below' ? goal - lowest : 0,
    };
  }

  function validate({ goal, purchase }) {
    const errors = {};
    if (typeof goal !== 'number' || !Number.isFinite(goal) || goal < 0 || goal > GOAL_MAX) {
      errors.goal = 'Enter a goal from $0 to $1,000,000.';
    }
    if (typeof purchase !== 'number' || !Number.isFinite(purchase) || purchase < 0 || purchase > PURCHASE_MAX) {
      errors.purchase = 'Purchase must be from $0 to $10,000.';
    }
    return errors;
  }

  function project({ balance, goal, purchase, years }) {
    if (!(typeof balance === 'number' && Number.isFinite(balance) && balance >= 0)) throw new RangeError('Invalid balance');
    if (Object.keys(validate({ goal, purchase })).length) throw new RangeError('Invalid goal or purchase');
    if (!HORIZONS.includes(years)) throw new RangeError('Invalid years');

    const months = years * 12;
    const room = spendingRoom(balance, goal);
    const cash = round2(Math.min(purchase, room));
    const financed = round2(purchase - cash);
    const payment = cardPayment(financed);
    const interest = financed > 0 ? payment * CARD_MONTHS - financed : 0;
    const start = balance - cash;

    const cashOnly = summarize(simulate(start, months), goal);
    const withCard = summarize(simulate(start, months, payment, CARD_MONTHS), goal);

    return {
      balance, goal, purchase, years, months, room, cash, financed, payment, interest,
      fits: financed === 0,
      cashOnly, withCard,
      gap: cashOnly.ending - withCard.ending,
    };
  }

  // Balance at the end of year y for a summary (y = 0 is the start).
  const atYear = (summary, y) => summary.series[y * 12];

  return {
    CARD_APR, CARD_MONTHS, SAVINGS_RATE, DEFAULT_GOAL, DEFAULT_PURCHASE, PURCHASE_MAX, PURCHASE_STEP, GOAL_MAX, HORIZONS,
    monthlyGrowth, spendingRoom, cardPayment, simulate, validate, project, atYear,
  };
});
