'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { loadConfig, createPlaid, mapIdentity } = require('../../lib/plaid');
const { loadEnvFile } = require('../../lib/env');
const { createServer } = require('../../server');
const { createStore } = require('../../lib/store');

const SECRET = 'test-secret-do-not-leak-123';
const CLIENT = 'test-client-id-456';
const ACCESS = 'access-sandbox-abc-789';
const quiet = { error() {} };

const IDENTITY = {
  accounts: [{ owners: [{
    names: ['Alberta Bobbeth Charleson'],
    emails: [{ data: 'old@example.com', primary: false }, { data: 'alberta@example.com', primary: true }],
    phone_numbers: [{ data: '+1 111-555-3333', primary: true }],
    addresses: [{ primary: true, data: { street: '2992 Cameron Road', city: 'Malibu', region: 'CA', postal_code: '90265-1234', country: 'US' } }],
  }] }],
};

// A fake Plaid over real HTTP. Records every request body.
async function fakePlaid({ failPath } = {}) {
  const calls = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const body = JSON.parse(raw || '{}');
      calls.push({ path: req.url, body });
      const out = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
      if (req.url === failPath) return out(400, { error_code: 'INVALID_FIELD', error_message: `bad ${SECRET}` });
      if (body.client_id !== CLIENT || body.secret !== SECRET) return out(401, { error_code: 'INVALID_API_KEYS' });
      if (req.url === '/link/token/create') return out(200, { link_token: 'link-sandbox-xyz' });
      if (req.url === '/item/public_token/exchange') return out(200, { access_token: ACCESS, item_id: 'item-1' });
      if (req.url === '/identity/get') return out(200, IDENTITY);
      if (req.url === '/item/remove') return out(200, { request_id: 'r' });
      if (req.url === '/sandbox/public_token/create') return out(200, { public_token: 'public-sandbox-1' });
      out(404, {});
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, calls, url: `http://127.0.0.1:${server.address().port}` };
}

async function startApp(plaid) {
  const app = createServer({ store: createStore(null), staticDir: path.join(__dirname, '../../public'), plaid });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.address().port}`;
  const post = async (p, body) => {
    const res = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    return { status: res.status, text: await res.text() };
  };
  return { app, base, post };
}

test('config: sandbox only, blanks and placeholders are not configured', () => {
  assert.equal(loadConfig({}).configured, false);
  assert.equal(loadConfig({ PLAID_CLIENT_ID: 'a', PLAID_SECRET: '' }).configured, false);
  assert.equal(loadConfig({ PLAID_CLIENT_ID: 'your_sandbox_client_id', PLAID_SECRET: 'your_sandbox_secret' }).configured, false);
  assert.equal(loadConfig({ PLAID_CLIENT_ID: 'a', PLAID_SECRET: 'b', PLAID_ENV: 'production' }).configured, false);
  assert.equal(loadConfig({ PLAID_CLIENT_ID: 'a', PLAID_SECRET: 'b' }).configured, true);
});

test('env loader reads .env but never overrides existing variables, even empty ones', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'env-')), '.env');
  fs.writeFileSync(file, '# c\nPLAID_CLIENT_ID=from-file\nPLAID_SECRET="quoted"\nOTHER=1\n');
  const env = { PLAID_CLIENT_ID: '' };
  loadEnvFile(file, env);
  assert.equal(env.PLAID_CLIENT_ID, '');
  assert.equal(env.PLAID_SECRET, 'quoted');
  assert.equal(env.OTHER, '1');
});

test('env loader reads UTF-8 BOM, UTF-16 LE, "export" lines, and explains empty files without values', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'env-'));
  const body = 'PLAID_CLIENT_ID=abc\r\nexport PLAID_SECRET=def\r\n';
  const cases = {
    bom8: Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(body)]),
    utf16: Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(body, 'utf16le')]),
  };
  for (const [name, buf] of Object.entries(cases)) {
    const file = path.join(dir, name);
    fs.writeFileSync(file, buf);
    const env = {};
    const info = loadEnvFile(file, env);
    assert.deepEqual(env, { PLAID_CLIENT_ID: 'abc', PLAID_SECRET: 'def' }, name);
    assert.deepEqual(info.names, ['PLAID_CLIENT_ID', 'PLAID_SECRET']);
  }
  const empty = path.join(dir, 'empty');
  fs.writeFileSync(empty, '');
  const { describeEnvFile } = require('../../lib/env');
  assert.match(describeEnvFile(loadEnvFile(empty, {})), /empty \(0 bytes\)/);
  assert.match(describeEnvFile(loadEnvFile(path.join(dir, 'missing'), {})), /not found/);
});

test('mapIdentity picks primary email, formats phone, trims ZIP, splits name', () => {
  const p = mapIdentity(IDENTITY);
  assert.deepEqual(p, {
    firstName: 'Alberta', lastName: 'Charleson', email: 'alberta@example.com', phone: '(111) 555-3333',
    annualIncome: null,
    address: { street: '2992 Cameron Road', city: 'Malibu', state: 'CA', zip: '90265', lastUpdated: null },
  });
  assert.equal(mapIdentity({}).firstName, '');
  assert.equal(mapIdentity({ accounts: [{ owners: [{ names: ['Cher'] }] }] }).lastName, '');
});

test('server integration: link token and import work, secrets stay server side', async () => {
  const fp = await fakePlaid();
  const plaid = createPlaid({ configured: true, clientId: CLIENT, secret: SECRET }, { baseUrl: fp.url, log: quiet });
  const { app, post } = await startApp(plaid);
  try {
    const lt = await post('/api/plaid/link-token');
    assert.equal(lt.status, 200);
    assert.deepEqual(Object.keys(JSON.parse(lt.text)).sort(), ['link_token', 'status']);

    const imp = await post('/api/plaid/import', { public_token: 'public-sandbox-123' });
    assert.equal(imp.status, 200);
    const body = JSON.parse(imp.text);
    assert.equal(body.profile.email, 'alberta@example.com');
    assert.deepEqual(Object.keys(body).sort(), ['profile', 'status']);

    // Nothing sensitive reached the browser.
    for (const secretValue of [SECRET, CLIENT, ACCESS, 'item-1']) {
      assert.ok(!lt.text.includes(secretValue) && !imp.text.includes(secretValue), `leaked ${secretValue}`);
    }

    // The server did the Plaid work with credentials.
    await new Promise((r) => setTimeout(r, 50)); // best-effort item/remove
    const paths = fp.calls.map((c) => c.path);
    assert.deepEqual(paths, ['/link/token/create', '/item/public_token/exchange', '/identity/get', '/item/remove']);
    assert.ok(fp.calls.every((c) => c.body.secret === SECRET && c.body.client_id === CLIENT));
    assert.deepEqual(fp.calls[0].body.products, ['identity']);
    assert.equal(fp.calls[2].body.access_token, ACCESS);
  } finally { app.close(); fp.server.close(); }
});

test('server integration: Plaid errors become generic 502s with no details', async () => {
  const fp = await fakePlaid({ failPath: '/identity/get' });
  const plaid = createPlaid({ configured: true, clientId: CLIENT, secret: SECRET }, { baseUrl: fp.url, log: quiet });
  const { app, post } = await startApp(plaid);
  try {
    const imp = await post('/api/plaid/import', { public_token: 'public-sandbox-123' });
    assert.equal(imp.status, 502);
    assert.equal(JSON.parse(imp.text).status, 'failed');
    assert.ok(!imp.text.includes(SECRET) && !imp.text.includes('INVALID_FIELD'));
  } finally { app.close(); fp.server.close(); }
});

test('server integration: wrong keys give 502 and an unreachable Plaid gives 502', async () => {
  const fp = await fakePlaid();
  const bad = createPlaid({ configured: true, clientId: CLIENT, secret: 'wrong' }, { baseUrl: fp.url, log: quiet });
  let s = await startApp(bad);
  assert.equal((await s.post('/api/plaid/link-token')).status, 502);
  s.app.close(); fp.server.close();

  const down = createPlaid({ configured: true, clientId: CLIENT, secret: SECRET }, { baseUrl: 'http://127.0.0.1:1', log: quiet });
  s = await startApp(down);
  assert.equal((await s.post('/api/plaid/link-token')).status, 502);
  s.app.close();
});

test('server integration: bad public tokens are rejected before calling Plaid', async () => {
  const fp = await fakePlaid();
  const plaid = createPlaid({ configured: true, clientId: CLIENT, secret: SECRET }, { baseUrl: fp.url, log: quiet });
  const { app, post } = await startApp(plaid);
  try {
    for (const t of [undefined, '', 'access-sandbox-1', 'public-', 'public-' + 'a'.repeat(300), { x: 1 }]) {
      assert.equal((await post('/api/plaid/import', { public_token: t })).status, 400);
    }
    assert.equal(fp.calls.length, 0);
  } finally { app.close(); fp.server.close(); }
});

test('no credentials: status is disabled, Plaid routes give 503, rest of the app works', async () => {
  const plaid = createPlaid(loadConfig({}), { log: quiet });
  for (const p of [plaid, undefined]) {
    const { app, base, post } = await startApp(p);
    try {
      assert.deepEqual(await (await fetch(base + '/api/plaid/status')).json(), { enabled: false, env: 'sandbox' });
      assert.equal((await post('/api/plaid/link-token')).status, 503);
      assert.equal((await post('/api/plaid/import', { public_token: 'public-sandbox-1' })).status, 503);
      assert.equal(JSON.parse((await post('/api/plaid/link-token')).text).status, 'unavailable');
      assert.equal((await post('/api/mock-bank/import', { scenario: 'success' })).status, 200);
      assert.equal((await fetch(base + '/new')).status, 200);
    } finally { app.close(); }
  }
});

test('sandbox shortcut used by the live check script calls the sandbox endpoint', async () => {
  const fp = await fakePlaid();
  const plaid = createPlaid({ configured: true, clientId: CLIENT, secret: SECRET }, { baseUrl: fp.url, log: quiet });
  assert.equal(await plaid.sandboxPublicToken(), 'public-sandbox-1');
  assert.equal(fp.calls[0].body.institution_id, 'ins_109508');
  fp.server.close();
});

test('browser files never reference Plaid secrets or access tokens', () => {
  for (const f of ['public/new.js', 'public/new.html', 'public/app.js', 'lib/applicant.js', 'lib/loan.js']) {
    const text = fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
    assert.ok(!/PLAID_SECRET|PLAID_CLIENT_ID|access_token|client_secret|require\(['"]\.\/plaid/.test(text.replace(/public_token/g, '')), `${f} mentions a server only value`);
  }
});

test('example config holds placeholders only and counts as not configured', () => {
  const text = fs.readFileSync(path.join(__dirname, '../../.env.example'), 'utf8');
  const env = {};
  loadEnvFile(path.join(__dirname, '../../.env.example'), env);
  assert.equal(loadConfig(env).configured, false);
  assert.match(text, /your_sandbox_secret/);
});
