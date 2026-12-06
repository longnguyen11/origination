'use strict';

// Mock bank. Needs no credentials, keys or network. Scenarios are picked by the caller.
const SUCCESS_PROFILE = Object.freeze({
  firstName: 'Alex',
  lastName: 'Morgan',
  email: 'alex.morgan@example.com',
  phone: null, // the bank has no phone number on file
  annualIncome: 64000,
  address: Object.freeze({
    street: '17 Old Mill Road',
    city: 'Springfield',
    state: 'IL',
    zip: '62701',
    lastUpdated: '2019-03', // stale on purpose
  }),
});

function importFromBank(scenario) {
  switch (scenario) {
    case 'success':
      return { http: 200, body: { status: 'success', profile: SUCCESS_PROFILE } };
    case 'cancel':
      return { http: 200, body: { status: 'cancelled' } };
    case 'fail':
      return { http: 502, body: { status: 'failed', error: 'The mock bank is not responding.' } };
    default:
      return { http: 400, body: { status: 'failed', error: 'Unknown scenario.' } };
  }
}

module.exports = { importFromBank, SUCCESS_PROFILE };
