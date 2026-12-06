'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const files = ['server.js', 'lib/loan.js', 'lib/customer.js', 'lib/store.js', 'lib/applicant.js', 'lib/mockbank.js', 'lib/plaid.js', 'lib/safe.js', 'lib/account.js', 'lib/env.js', 'lib/session.js', 'public/app.js', 'public/home.js', 'public/shell.js', 'public/new.js', 'public/safe-to-buy.js', 'scripts/plaid-live.js', 'scripts/plaid-link-check.js', 'scripts/build.js'];
for (const f of files) {
  execFileSync(process.execPath, ['--check', path.join(root, f)], { stdio: 'inherit' });
}

const dist = path.join(root, 'dist');
fs.rmSync(dist, { recursive: true, force: true });
fs.cpSync(path.join(root, 'public'), dist, { recursive: true });
console.log(`Build ok: ${files.length} files checked, public/ -> dist/`);
