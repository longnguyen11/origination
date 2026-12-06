'use strict';

// Fixed signed-in demo customer. No real authentication in this demo.
const DEMO_CUSTOMER = Object.freeze({
  id: 'cust_demo_001',
  firstName: 'Jordan',
  lastName: 'Rivera',
  email: 'jordan.rivera@example.com',
  phone: '(555) 014-2290',
  address: '482 Maple Street, Apt 3B, Austin, TX 78701',
  employer: 'Lone Star Logistics',
  employmentStatus: 'Full-time',
  annualIncome: 72000,
});

module.exports = { DEMO_CUSTOMER };
