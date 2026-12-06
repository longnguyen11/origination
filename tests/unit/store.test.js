'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');
const { createStore } = require('../../lib/store');
const { createServer } = require('../../server');
const { DEMO_CUSTOMER } = require('../../lib/customer');
const { DEFAULT_OFFER } = require('../../lib/loan');

const args = (key) => ({ customer: DEMO_CUSTOMER, offer: DEFAULT_OFFER, idempotencyKey: key });

test('same idempotency key returns the original application', () => {
  const s = createStore(null);
  const a = s.submit(args('k1'));
  const b = s.submit(args('k1'));
  assert.equal(a.created, true);
  assert.equal(b.created, false);
  assert.equal(a.application.reference, b.application.reference);
  assert.equal(s.count(), 1);
});

test('a different key for the same customer and offer still creates only one', () => {
  const s = createStore(null);
  s.submit(args('k1'));
  const b = s.submit(args('k2'));
  assert.equal(b.created, false);
  assert.equal(s.count(), 1);
});

test('duplicate prevention survives a restart', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'orig-')), 'apps.json');
  const first = createStore(file).submit(args('k1'));
  const again = createStore(file).submit(args('k9'));
  assert.equal(again.created, false);
  assert.equal(again.application.reference, first.application.reference);
});

test('failed save: no false confirmation in memory, earlier application kept, retry works', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'orig-')), 'apps.json');
  const s = createStore(file);
  const other = { ...DEMO_CUSTOMER, id: 'cust_other' };
  const earlier = s.submit({ customer: other, offer: DEFAULT_OFFER, idempotencyKey: 'a' });
  const before = fs.readFileSync(file, 'utf8');

  s.failNextSaves(1);
  assert.throws(() => s.submit(args('k1')), /Simulated save failure/);
  assert.equal(s.count(), 1, 'memory unchanged');
  assert.equal(s.findForCustomer(DEMO_CUSTOMER.id), null, 'no false confirmation');
  assert.equal(fs.readFileSync(file, 'utf8'), before, 'file on disk unchanged');

  const retry = s.submit(args('k1')); // same key
  assert.equal(retry.created, true);
  assert.equal(s.count(), 2);

  const reloaded = createStore(file);
  assert.equal(reloaded.count(), 2);
  assert.equal(reloaded.findForCustomer('cust_other').reference, earlier.application.reference);
});

test('leftover temp file and corrupt main file never wipe saved data', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orig-'));
  const file = path.join(dir, 'apps.json');
  const ref = createStore(file).submit(args('k1')).application.reference;
  fs.writeFileSync(file + '.tmp', '{ half written'); // crash mid-save
  assert.equal(createStore(file).findForCustomer(DEMO_CUSTOMER.id).reference, ref);

  fs.writeFileSync(file, '{ corrupt');
  assert.equal(createStore(file).count(), 0);
  assert.ok(fs.readdirSync(dir).some((f) => f.startsWith('apps.json.corrupt-')), 'corrupt file kept as backup');
});

test('parallel POSTs over HTTP create exactly one application', async () => {
  const store = createStore(null);
  const server = createServer({ store, staticDir: path.join(__dirname, '../../public') });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const post = () => new Promise((resolve, reject) => {
    const req = http.request({ port, host: '127.0.0.1', path: '/api/applications', method: 'POST', headers: { 'Idempotency-Key': 'x' } }, (res) => {
      let d = ''; res.on('data', (c) => (d += c)); res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(d) }));
    });
    req.on('error', reject); req.end('{}');
  });
  const results = await Promise.all([post(), post(), post(), post(), post()]);
  server.close();
  assert.equal(store.count(), 1);
  assert.equal(results.filter((r) => r.status === 201).length, 1);
  assert.equal(new Set(results.map((r) => r.body.application.reference)).size, 1);
});
