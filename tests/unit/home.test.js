'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { startServer } = require('../../server');

async function boot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'home-test-'));
  const server = await startServer({ PORT: '0', DATA_FILE: path.join(dir, 'a.json'), SESSION_SECRET: 'unit-test-secret-0123456789', PLAID_CLIENT_ID: '', PLAID_SECRET: '' }, { log: () => {} });
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

test('/api/account gives the balance and only the customer name, and sets no cookie', async () => {
  const { server, base } = await boot();
  try {
    const res = await fetch(`${base}/api/account`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('set-cookie'), null);
    const body = await res.json();
    assert.equal(body.account.balance, 7000);
    assert.deepEqual(body.customer, { firstName: 'Jordan', lastName: 'Rivera' });
  } finally { server.close(); }
});

test('/ is the account home and /returning is the estimate page; both set no cookie', async () => {
  const { server, base } = await boot();
  try {
    const home = await fetch(`${base}/`);
    const returning = await fetch(`${base}/returning`);
    assert.equal(home.status, 200);
    assert.equal(returning.status, 200);
    assert.equal(home.headers.get('set-cookie'), null);
    assert.equal(returning.headers.get('set-cookie'), null);
    assert.match(await home.text(), /data-testid="home-balance"/);
    assert.match(await returning.text(), /id="app"/);
    for (const p of ['/new', '/safe-to-buy']) assert.equal((await fetch(base + p)).status, 200, p);
  } finally { server.close(); }
});
