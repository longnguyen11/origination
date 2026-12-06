'use strict';

// Live Plaid Sandbox check. Needs real Sandbox keys in .env or the environment.
// Runs the same server code the app uses. Prints the mapped profile, never secrets or tokens.
const path = require('node:path');
const { loadEnvFile, describeEnvFile } = require('../lib/env');
const { loadConfig, createPlaid } = require('../lib/plaid');

(async () => {
  const envInfo = loadEnvFile(path.join(__dirname, '..', '.env'));
  const plaid = createPlaid(loadConfig());
  if (!plaid.configured) {
    console.log(`SKIPPED: Plaid Sandbox is not configured (${plaid.reason}; ${describeEnvFile(envInfo)}). See docs/plaid-setup.md.`);
    process.exit(2);
  }
  // Each step reports pass or fail only. No keys, tokens or imported values are printed.
  const steps = [];
  const step = async (name, fn) => {
    try {
      const out = await fn();
      steps.push([name, 'ok']);
      console.log(`step ${name}: ok`);
      return out;
    } catch (e) {
      steps.push([name, 'FAILED']);
      console.log(`step ${name}: FAILED (${e.code || 'error'}${e.status ? ', HTTP ' + e.status : ''})`);
      throw e;
    }
  };
  try {
    await step('link token create', () => plaid.createLinkToken());
    const publicToken = await step('sandbox public token create', () => plaid.sandboxPublicToken());
    const profile = await step('public token exchange + identity get + item remove', () => plaid.importProfile(publicToken));
    const fields = ['firstName', 'lastName', 'email', 'phone'].filter((f) => profile[f]);
    const addr = Object.entries(profile.address).filter(([k, v]) => k !== 'lastUpdated' && v).map(([k]) => k);
    console.log(`profile fields present: ${fields.join(', ') || 'none'}; address parts present: ${addr.join(', ') || 'none'}`);
    console.log('LIVE SANDBOX OK');
  } catch {
    console.log('LIVE SANDBOX FAILED');
    process.exit(1);
  }
})();
