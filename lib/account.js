'use strict';

// Shared demo savings account. Used by Safe to Buy. Fixed data, no real accounts.
const DEMO_ACCOUNT = Object.freeze({
  id: 'acct_demo_savings',
  name: 'Shared Demo Savings',
  balance: 7000,
  currency: 'USD',
});

module.exports = { DEMO_ACCOUNT };
