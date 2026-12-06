'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { createSessions } = require('../../lib/session');
const { createStore } = require('../../lib/store');
const { createServer, resolveListen, startServer } = require('../../server');
const { DEMO_CUSTOMER } = require('../../lib/customer');
const { DEFAULT_OFFER } = require('../../lib/loan');

const SECRET = 'unit-test-secret-0123456789';

// ---------- HOST and PORT ----------
test('resolveListen: loopback and 3000 by default, HOST and PORT when set', () => {
  assert.deepEqual(resolveListen({}), { host: '127.0.0.1', port: 3000 });
  assert.deepEqual(resolveListen({ HOST: '', PORT: '' }), { host: '127.0.0.1', port: 3000 });
  assert.deepEqual(resolveListen({ HOST: '   ' }), { host: '127.0.0.1', port: 3000 });
  assert.deepEqual(resolveListen({ HOST: '0.0.0.0', PORT: '10000' }), { host: '0.0.0.0', port: 10000 });
  assert.deepEqual(resolveListen({ PORT: '8080' }), { host: '127.0.0.1', port: 8080 });
  assert.deepEqual(resolveListen({ PORT: '0' }), { host: '127.0.0.1', port: 0 });
  for (const bad of ['abc', '-1', '70000', '1.5', '3000x']) assert.equal(resolveListen({ PORT: bad }).port, 3000, bad);
});

async function boot(env) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'host-'));
  const logs = [];
  const server = await startServer(
    { PLAID_CLIENT_ID: '', PLAID_SECRET: '', DATA_FILE: path.join(dir, 'a.json'), ...env },
    { log: (m) => logs.push(m), root: path.join(__dirname, '../..') },
  );
  return { server, logs, port: server.address().port, address: server.address().address };
}

test('startServer: default binds loopback only, and says so', async () => {
  const { server, logs, address, port } = await boot({ PORT: '0' });
  try {
    assert.equal(address, '127.0.0.1');
    assert.match(logs[0], /127\.0\.0\.1:\d+/);
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/plaid/status`)).status, 200);
    assert.ok(logs.some((l) => /SESSION_SECRET not set/.test(l)));
  } finally { server.close(); }
});

test('startServer: HOST=0.0.0.0 binds every interface and PORT is honoured', async () => {
  const { server, logs, address, port } = await boot({ HOST: '0.0.0.0', PORT: '0', SESSION_SECRET: SECRET });
  try {
    assert.equal(address, '0.0.0.0');
    assert.match(logs[0], /0\.0\.0\.0:\d+/);
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/account`)).status, 200); // reachable on loopback too
    // Also reachable on this machine's own non-loopback address, which loopback-only binding would refuse.
    const lan = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal);
    if (lan) {
      const ok = await new Promise((resolve) => {
        const s = net.connect({ host: lan.address, port }, () => { s.end(); resolve(true); });
        s.setTimeout(3000, () => { s.destroy(); resolve(false); });
        s.on('error', () => resolve(false));
      });
      assert.equal(ok, true, 'reachable on a non-loopback address');
    }
    assert.ok(!logs.some((l) => /SESSION_SECRET not set/.test(l)));
  } finally { server.close(); }
});

test('startServer: a loopback bind is NOT reachable on the machine\'s other address', async () => {
  const lan = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal);
  if (!lan) return; // no non-loopback address on this machine, nothing to prove
  const { server, port } = await boot({ PORT: '0' });
  try {
    const reachable = await new Promise((resolve) => {
      const s = net.connect({ host: lan.address, port }, () => { s.end(); resolve(true); });
      s.setTimeout(3000, () => { s.destroy(); resolve(false); });
      s.on('error', () => resolve(false));
    });
    assert.equal(reachable, false);
  } finally { server.close(); }
});

// ---------- the session cookie ----------
const reqWith = (headers = {}) => ({ headers, socket: {} });
const resStub = () => { const h = {}; return { h, setHeader: (k, v) => { h[k] = v; } }; };

test('a new visitor gets an opaque, signed cookie with the right flags', () => {
  const s = createSessions({ secret: SECRET });
  const res = resStub();
  const id = s.ensure(reqWith(), res);
  const cookie = res.h['Set-Cookie'];
  assert.match(cookie, /^sid=[A-Za-z0-9_-]{32}\.[A-Za-z0-9_-]{43};/);
  assert.match(cookie, /; Path=\//);
  assert.match(cookie, /; Max-Age=86400/);
  assert.match(cookie, /; HttpOnly/);
  assert.match(cookie, /; SameSite=Lax/);
  assert.ok(!/Secure/.test(cookie), 'no Secure flag over plain http');
  assert.ok(cookie.includes(id));
  // Nothing about the customer is in it.
  assert.ok(!/jordan|rivera|demo|@/i.test(cookie));
});

test('cookie is Secure over https, direct or behind a proxy', () => {
  const s = createSessions({ secret: SECRET });
  const proxied = resStub();
  s.ensure(reqWith({ 'x-forwarded-proto': 'https' }), proxied);
  assert.match(proxied.h['Set-Cookie'], /; Secure/);
  const chained = resStub();
  s.ensure(reqWith({ 'x-forwarded-proto': 'https, http' }), chained);
  assert.match(chained.h['Set-Cookie'], /; Secure/);
  const tls = resStub();
  s.ensure({ headers: {}, socket: { encrypted: true } }, tls);
  assert.match(tls.h['Set-Cookie'], /; Secure/);
  const plain = resStub();
  s.ensure(reqWith({ 'x-forwarded-proto': 'http' }), plain);
  assert.ok(!/Secure/.test(plain.h['Set-Cookie']));
});

test('a valid cookie keeps its session and sets no new cookie; ids are unique', () => {
  const s = createSessions({ secret: SECRET });
  const first = resStub();
  const id = s.ensure(reqWith(), first);
  const value = first.h['Set-Cookie'].split(';')[0].slice('sid='.length);
  const again = resStub();
  assert.equal(s.ensure(reqWith({ cookie: `other=1; sid=${value}; x=2` }), again), id);
  assert.equal(again.h['Set-Cookie'], undefined);
  const ids = new Set();
  for (let i = 0; i < 50; i++) ids.add(s.ensure(reqWith(), resStub()));
  assert.equal(ids.size, 50);
});

test('tampered, forged, wrongly signed or malformed cookies are replaced', () => {
  const s = createSessions({ secret: SECRET });
  const first = resStub();
  const id = s.ensure(reqWith(), first);
  const value = first.h['Set-Cookie'].split(';')[0].slice('sid='.length);
  const [vid, sig] = value.split('.');
  const flipped = sig.slice(0, -1) + (sig.endsWith('A') ? 'B' : 'A');
  const other = createSessions({ secret: 'a-different-secret-9876543210' });
  const otherRes = resStub();
  other.ensure(reqWith(), otherRes);
  const foreign = otherRes.h['Set-Cookie'].split(';')[0].slice('sid='.length);
  const cases = [
    `${vid}.${flipped}`, // bad signature
    `${'A'.repeat(32)}.${sig}`, // chosen id, signature of another
    `${vid}`, // no signature
    `${vid}.`, // empty signature
    `short.${sig}`,
    foreign, // signed by another server secret
    '', 'garbage', '..', `${vid}.${sig}.extra`,
  ];
  for (const c of cases) {
    const res = resStub();
    const got = s.ensure(reqWith({ cookie: `sid=${c}` }), res);
    assert.notEqual(got, id, `case: ${c.slice(0, 20)}`);
    assert.ok(res.h['Set-Cookie'], `new cookie issued for: ${c.slice(0, 20)}`);
  }
});

test('without SESSION_SECRET each server makes its own secret, so cookies do not carry over', () => {
  const a = createSessions({});
  const b = createSessions({});
  assert.equal(a.secretWasProvided, false);
  assert.equal(createSessions({ secret: 'short' }).secretWasProvided, false);
  assert.equal(createSessions({ secret: SECRET }).secretWasProvided, true);
  const res = resStub();
  a.ensure(reqWith(), res);
  const value = res.h['Set-Cookie'].split(';')[0].slice(4);
  assert.equal(b.sessionFrom(reqWith({ cookie: `sid=${value}` })), null);
});

// ---------- store isolation ----------
const args = (sessionId, key, customer = DEMO_CUSTOMER) => ({ customer, offer: DEFAULT_OFFER, idempotencyKey: key, sessionId });

test('store: two sessions never see or block each other', () => {
  const s = createStore(null);
  const a = s.submit(args('A', 'k1'));
  assert.equal(s.findForCustomer(DEMO_CUSTOMER.id, 'B'), null);
  const b = s.submit(args('B', 'k1')); // even the same idempotency key
  assert.equal(b.created, true);
  assert.notEqual(a.application.reference, b.application.reference);
  assert.equal(s.count(), 2);
  assert.equal(s.submit(args('A', 'zzz')).application.reference, a.application.reference);
  assert.equal(s.findForCustomer(DEMO_CUSTOMER.id, 'B').reference, b.application.reference);
});

test('store: same mock details in two sessions both succeed; same session returns the original', () => {
  const s = createStore(null);
  const mock = { ...DEMO_CUSTOMER, id: 'new:alex.morgan@example.com' };
  const a = s.submit(args('A', 'k1', mock));
  const b = s.submit(args('B', 'k2', mock));
  assert.equal(a.created && b.created, true);
  assert.equal(s.submit(args('A', 'k3', mock)).created, false);
  assert.equal(s.count(), 2);
});

test('store: a session id is required, and old data without one never matches', () => {
  const s = createStore(null);
  assert.throws(() => s.submit({ customer: DEMO_CUSTOMER, offer: DEFAULT_OFFER }), TypeError);
  assert.throws(() => s.findForCustomer(DEMO_CUSTOMER.id), TypeError);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'old-'));
  const file = path.join(dir, 'old.json');
  fs.writeFileSync(file, JSON.stringify([{ reference: 'NYM-OLD00001', customerId: DEMO_CUSTOMER.id, offerKey: `${DEMO_CUSTOMER.id}|5000|24|12.9`, idempotencyKey: 'k1' }]));
  const old = createStore(file);
  assert.equal(old.findForCustomer(DEMO_CUSTOMER.id, 'A'), null);
  assert.equal(old.submit(args('A', 'k1')).created, true);
});

// ---------- over HTTP ----------
async function app() {
  const store = createStore(null);
  const server = createServer({ store, staticDir: path.join(__dirname, '../../public'), sessions: createSessions({ secret: SECRET }) });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  // A tiny "browser": remembers its own cookie.
  const visitor = () => {
    let cookie = '';
    return async (method, p, body, headers = {}) => {
      const res = await fetch(`http://127.0.0.1:${port}${p}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...headers },
        body: body ? JSON.stringify(body) : undefined,
      });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      return { status: res.status, setCookie: set, json: text.startsWith('{') ? JSON.parse(text) : null, cookie };
    };
  };
  return { store, server, port, visitor };
}

const person = (email) => ({
  firstName: 'Alex', lastName: 'Morgan', email, phone: '(512) 555-0100',
  street: '1 Main St', city: 'Austin', state: 'TX', zip: '78701', annualIncome: 64000,
});

test('HTTP: a fresh visitor sees the estimate after another visitor applied; each keeps their own', async () => {
  const { server, visitor } = await app();
  try {
    const A = visitor();
    const B = visitor();
    assert.equal((await A('GET', '/api/session')).json.application, null);
    const a1 = await A('POST', '/api/applications', {}, { 'Idempotency-Key': 'ka' });
    assert.equal(a1.status, 201);

    const fresh = await B('GET', '/api/session');
    assert.equal(fresh.json.application, null, 'fresh visitor sees the estimate');
    assert.equal(fresh.json.offer.monthlyPayment, 237.47);

    const b1 = await B('POST', '/api/applications', {}, { 'Idempotency-Key': 'ka' }); // same key as A on purpose
    assert.equal(b1.status, 201);
    assert.notEqual(b1.json.application.reference, a1.json.application.reference);

    // A's refresh, retry and new key all return A's own application.
    assert.equal((await A('GET', '/api/session')).json.application.reference, a1.json.application.reference);
    const retry = await A('POST', '/api/applications', {}, { 'Idempotency-Key': 'ka' });
    const newKey = await A('POST', '/api/applications', {}, { 'Idempotency-Key': 'kz' });
    for (const r of [retry, newKey]) {
      assert.equal(r.status, 200);
      assert.equal(r.json.duplicate, true);
      assert.equal(r.json.application.reference, a1.json.application.reference);
    }
    // B too.
    assert.equal((await B('GET', '/api/session')).json.application.reference, b1.json.application.reference);
  } finally { server.close(); }
});

test('HTTP: the response never carries the session id or other visitors\' data', async () => {
  const { server, visitor } = await app();
  try {
    const A = visitor();
    await A('GET', '/api/session');
    const r = await A('POST', '/api/applications', {}, { 'Idempotency-Key': 'ka' });
    const id = r.cookie.slice(4).split('.')[0];
    assert.ok(!JSON.stringify(r.json).includes(id));
    assert.equal(r.json.application.sessionId, undefined);
  } finally { server.close(); }
});

test('HTTP: forged cookie becomes a fresh visitor with nothing to see', async () => {
  const { server, visitor, port } = await app();
  try {
    const A = visitor();
    await A('GET', '/api/session');
    await A('POST', '/api/applications', {}, { 'Idempotency-Key': 'ka' });
    const res = await fetch(`http://127.0.0.1:${port}/api/session`, { headers: { Cookie: `sid=${'A'.repeat(32)}.${'B'.repeat(43)}` } });
    const body = await res.json();
    assert.equal(body.application, null);
    assert.ok(res.headers.get('set-cookie'), 'replaced with a new session');
  } finally { server.close(); }
});

test('HTTP: new customers in two sessions can use the same details; one session cannot apply twice', async () => {
  const { server, visitor, store } = await app();
  try {
    const A = visitor();
    const B = visitor();
    await A('GET', '/api/session');
    await B('GET', '/api/session');
    const body = { amount: 5000, termMonths: 24, applicant: person('same@example.com') };
    const a = await A('POST', '/api/new-applications', body, { 'Idempotency-Key': 'ka' });
    const b = await B('POST', '/api/new-applications', body, { 'Idempotency-Key': 'ka' });
    assert.equal(a.status, 201);
    assert.equal(b.status, 201);
    assert.notEqual(a.json.application.reference, b.json.application.reference);
    const again = await A('POST', '/api/new-applications', body, { 'Idempotency-Key': 'new-key' });
    assert.equal(again.status, 200);
    assert.equal(again.json.duplicate, true);
    assert.equal(again.json.application.reference, a.json.application.reference);
    assert.equal(store.count(), 2);
  } finally { server.close(); }
});

test('HTTP: cookie only on the three application endpoints, never on pages or other API routes', async () => {
  const { server, visitor, port } = await app();
  try {
    for (const p of ['/', '/new', '/safe-to-buy', '/app.js', '/loan.js', '/api/account', '/api/plaid/status', '/nope']) {
      const res = await fetch(`http://127.0.0.1:${port}${p}`);
      assert.equal(res.headers.get('set-cookie'), null, p);
    }
    const mock = await fetch(`http://127.0.0.1:${port}/api/mock-bank/import`, { method: 'POST', body: JSON.stringify({ scenario: 'success' }) });
    assert.equal(mock.headers.get('set-cookie'), null);
    const A = visitor();
    assert.ok((await A('GET', '/api/session')).setCookie);
    const noSession = await visitor()('POST', '/api/applications', {});
    assert.equal(noSession.status, 428);
    assert.ok(noSession.setCookie, 'a POST with no session gets a cookie and saves nothing');
    const bad = await visitor()('POST', '/api/new-applications', { applicant: {} });
    assert.equal(bad.status, 428);
    assert.ok(bad.setCookie);
  } finally { server.close(); }
});

test('HTTP: Secure flag appears behind an https proxy', async () => {
  const { server, port } = await app();
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/session`, { headers: { 'X-Forwarded-Proto': 'https' } });
    assert.match(res.headers.get('set-cookie'), /; Secure/);
    const plain = await fetch(`http://127.0.0.1:${port}/api/session`);
    assert.ok(!/Secure/.test(plain.headers.get('set-cookie')));
  } finally { server.close(); }
});

// ---------- application POSTs need a session the browser already holds ----------
for (const [route, body] of [
  ['/api/applications', {}],
  ['/api/new-applications', { amount: 5000, termMonths: 24, applicant: person('direct@example.com') }],
]) {
  test(`HTTP ${route}: no session -> 428, nothing saved, then the retry with the same key succeeds once`, async () => {
    const { server, visitor, store } = await app();
    try {
      const V = visitor();
      // First POST with no cookie: the reply could be lost on the way back and nothing would be orphaned.
      const first = await V('POST', route, body, { 'Idempotency-Key': 'k-direct' });
      assert.equal(first.status, 428);
      assert.equal(first.json.error, 'session_required');
      assert.ok(first.setCookie, 'a session cookie is issued');
      assert.equal(store.count(), 0, 'nothing saved without a session');
      // Retry with the same key, now carrying the cookie.
      const retry = await V('POST', route, body, { 'Idempotency-Key': 'k-direct' });
      assert.equal(retry.status, 201);
      assert.equal(retry.setCookie, null, 'the same session is kept');
      // A lost-response retry: same session, same key -> the original, no second application.
      const again = await V('POST', route, body, { 'Idempotency-Key': 'k-direct' });
      assert.equal(again.status, 200);
      assert.equal(again.json.duplicate, true);
      assert.equal(again.json.application.reference, retry.json.application.reference);
      assert.equal(store.count(), 1);
    } finally { server.close(); }
  });
}

test('HTTP: a forged cookie on an application POST saves nothing', async () => {
  const { server, store, port } = await app();
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/applications`, {
      method: 'POST',
      headers: { Cookie: `sid=${'A'.repeat(32)}.${'B'.repeat(43)}`, 'Idempotency-Key': 'k' },
      body: '{}',
    });
    assert.equal(res.status, 428);
    assert.ok(res.headers.get('set-cookie'));
    assert.equal(store.count(), 0);
  } finally { server.close(); }
});
