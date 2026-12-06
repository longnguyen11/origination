'use strict';

// Loads in Node (require) and in the browser (window.Loan), so both use one formula.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Loan = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const DEFAULT_OFFER = Object.freeze({ amount: 5000, termMonths: 24, apr: 12.9 });

  const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

  function estimate({ amount, termMonths, apr } = DEFAULT_OFFER) {
    if (!(amount > 0) || !Number.isInteger(termMonths) || termMonths <= 0 || apr < 0) {
      throw new RangeError('Invalid loan terms');
    }
    const r = apr / 100 / 12;
    const raw = r === 0 ? amount / termMonths : (amount * r) / (1 - Math.pow(1 + r, -termMonths));
    const monthlyPayment = round2(raw);
    const totalRepayment = round2(monthlyPayment * termMonths);
    const totalInterest = round2(totalRepayment - amount);
    return { amount, termMonths, apr, monthlyPayment, totalRepayment, totalInterest };
  }

  return { DEFAULT_OFFER, estimate };
});
