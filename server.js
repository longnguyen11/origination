'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { DEFAULT_OFFER, estimate } = require('./lib/loan');
const { DEMO_CUSTOMER } = require('./lib/customer');
const { createStore } = require('./lib/store');
const { DEMO_ACCOUNT } = require('./lib/account');
const { importFromBank } = require('./lib/mockbank');
const { loadEnvFile, describeEnvFile } = require('./lib/env');
const { loadConfig, createPlaid } = require('./lib/plaid');
const { NEW_APR, validateQuote, validateApplicant } = require('./lib/applicant');
const { createSessions } = require('./lib/session');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

// Shared code the browser loads straight from lib/, so page and server agree.
const SHARED = { '/loan.js': 'lib/loan.js', '/applicant.js': 'lib/applicant.js', '/safe.js': 'lib/safe.js' };
const PAGES = { '/': 'home.html', '/returning': 'index.html', '/new': 'new.html', '/safe-to-buy': 'safe-to-buy.html' };

// `plaid` is optional. Without it (or when not configured) Plaid routes answer 503 and
// everything else keeps working.
// `sessions` gives each browser its own demo session (a signed opaque cookie). Only the three
// application endpoints use it, so static pages and other routes never set a cookie.
function createServer({ store, staticDir, plaid, sessions = createSessions() }) {
  const send = (res, status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };

  const publicView = (a) => a && {
    reference: a.reference,
    status: a.status,
    submittedAt: a.submittedAt,
    offer: a.offer,
  };

  // Application POSTs need a session the browser already holds. Without one, nothing is saved:
  // the reply is 428 with a new cookie, and the page retries with the same idempotency key.
  // So a lost response can never leave an application under a cookie the browser never got.
  function requireSession(req, res) {
    const sessionId = sessions.sessionFrom(req);
    if (sessionId) return sessionId;
    req.resume();
    sessions.ensure(req, res);
    send(res, 428, { error: 'session_required', message: 'Your demo session was not ready. Please try again.' });
    return null;
  }

  function readJson(req, res, next) {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 20000) { req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      let body = {};
      const raw = Buffer.concat(chunks).toString('utf8');
      if (raw.trim()) {
        try { body = JSON.parse(raw); } catch { return send(res, 400, { error: 'Invalid JSON.' }); }
      }
      next(body && typeof body === 'object' ? body : {});
    });
  }

  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');

    if (req.method === 'GET' && url.pathname === '/api/session') {
      const sessionId = sessions.ensure(req, res);
      return send(res, 200, {
        customer: DEMO_CUSTOMER,
        offer: estimate(DEFAULT_OFFER),
        application: publicView(store.findForCustomer(DEMO_CUSTOMER.id, sessionId)),
      });
    }

    if (req.method === 'GET' && url.pathname === '/api/account') {
      // Name only for the home page. No contact details, and still no cookie.
      return send(res, 200, { account: DEMO_ACCOUNT, customer: { firstName: DEMO_CUSTOMER.firstName, lastName: DEMO_CUSTOMER.lastName } });
    }

    // Test-only hooks, off unless TEST_HOOKS=1 (set by the Playwright config only).
    if (process.env.TEST_HOOKS === '1' && url.pathname === '/api/test/reset' && req.method === 'POST') {
      store.reset();
      return send(res, 200, { ok: true });
    }
    if (process.env.TEST_HOOKS === '1' && url.pathname === '/api/test/fail-saves' && req.method === 'POST') {
      store.failNextSaves(Number(url.searchParams.get('n')) || 1);
      return send(res, 200, { ok: true });
    }
    if (process.env.TEST_HOOKS === '1' && url.pathname === '/api/test/count' && req.method === 'GET') {
      return send(res, 200, { count: store.count() });
    }

    if (req.method === 'POST' && url.pathname === '/api/mock-bank/import') {
      return readJson(req, res, (body) => {
        const { http: status, body: out } = importFromBank(body.scenario);
        send(res, status, out);
      });
    }

    // ---- Plaid Sandbox (all secrets and tokens stay in this process) ----
    const plaidOn = !!(plaid && plaid.configured);
    const unavailable = (res) => send(res, 503, {
      status: 'unavailable',
      error: 'Plaid Sandbox is not set up on this server.',
    });

    if (req.method === 'GET' && url.pathname === '/api/plaid/status') {
      return send(res, 200, { enabled: plaidOn, env: 'sandbox' });
    }

    if (req.method === 'POST' && url.pathname === '/api/plaid/link-token') {
      req.resume();
      if (!plaidOn) return unavailable(res);
      return req.on('end', async () => {
        try {
          send(res, 200, { status: 'ok', link_token: await plaid.createLinkToken() });
        } catch {
          send(res, 502, { status: 'failed', error: 'Plaid is not responding.' });
        }
      });
    }

    if (req.method === 'POST' && url.pathname === '/api/plaid/import') {
      return readJson(req, res, async (body) => {
        if (!plaidOn) return unavailable(res);
        const token = body.public_token;
        if (typeof token !== 'string' || !/^public-[A-Za-z0-9-]{1,200}$/.test(token)) {
          return send(res, 400, { status: 'failed', error: 'Invalid public token.' });
        }
        try {
          send(res, 200, { status: 'success', profile: await plaid.importProfile(token) });
        } catch {
          send(res, 502, { status: 'failed', error: 'Plaid could not return your information.' });
        }
      });
    }

    if (req.method === 'POST' && url.pathname === '/api/new-applications') {
      const sessionId = requireSession(req, res);
      if (!sessionId) return;
      return readJson(req, res, (body) => {
        const q = validateQuote(body);
        const a = validateApplicant(body.applicant);
        const errors = { ...q.errors, ...a.errors };
        if (body.addressImported === true && body.addressConfirmed !== true) {
          errors.addressOk = 'Please confirm your address is current.';
        }
        if (Object.keys(errors).length) return send(res, 400, { errors });

        const offer = { amount: q.value.amount, termMonths: q.value.termMonths, apr: NEW_APR };
        const v = a.value;
        const customer = {
          id: 'new:' + v.email.toLowerCase(),
          firstName: v.firstName,
          lastName: v.lastName,
          email: v.email,
          phone: v.phone,
          address: `${v.street}, ${v.city}, ${v.state} ${v.zip}`,
          annualIncome: v.annualIncome,
        };
        try {
          const { application, created } = store.submit({
            customer,
            offer,
            idempotencyKey: req.headers['idempotency-key'],
            sessionId,
          });
          send(res, created ? 201 : 200, { application: publicView(application), duplicate: !created });
        } catch {
          send(res, 500, { error: 'Could not save your application. Please try again.' });
        }
      });
    }

    if (req.method === 'POST' && url.pathname === '/api/applications') {
      const sessionId = requireSession(req, res);
      if (!sessionId) return;
      // Request body is drained and ignored: personal data and terms come from the server.
      req.on('data', () => {});
      req.on('end', () => {
        try {
          const { application, created } = store.submit({
            customer: DEMO_CUSTOMER,
            offer: DEFAULT_OFFER,
            idempotencyKey: req.headers['idempotency-key'],
            sessionId,
          });
          send(res, created ? 201 : 200, { application: publicView(application), duplicate: !created });
        } catch {
          // Nothing was saved, so the client may safely retry with the same key.
          send(res, 500, { error: 'Could not save your application. Please try again.' });
        }
      });
      return;
    }

    if (req.method === 'GET') {
      const serve = (file) => {
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
        fs.createReadStream(file).pipe(res);
      };
      if (SHARED[url.pathname]) return serve(path.join(__dirname, SHARED[url.pathname]));
      const rel = PAGES[url.pathname] || url.pathname.slice(1);
      const file = path.join(staticDir, rel);
      if (file.startsWith(staticDir) && fs.existsSync(file) && fs.statSync(file).isFile()) return serve(file);
    }
    send(res, 404, { error: 'Not found' });
  });
}

// HOST defaults to loopback so a local run is not exposed. Render sets HOST=0.0.0.0.
// PORT defaults to 3000. A whole number from 0 to 65535 is used as given (0 = any free port).
function resolveListen(env = process.env) {
  const host = String(env.HOST || '').trim() || '127.0.0.1';
  const raw = String(env.PORT || '').trim();
  const n = Number(raw);
  const port = raw !== '' && Number.isInteger(n) && n >= 0 && n <= 65535 ? n : 3000;
  return { host, port };
}

// Builds everything from env and starts listening. Returns the server once it is listening.
function startServer(env = process.env, { log = console.log, root = __dirname } = {}) {
  const plaid = createPlaid(loadConfig(env));
  const sessions = createSessions({ secret: env.SESSION_SECRET });
  const store = createStore(env.DATA_FILE || path.join(root, 'data', 'applications.json'));
  const dist = path.join(root, 'dist');
  const staticDir = fs.existsSync(dist) ? dist : path.join(root, 'public');
  const { host, port } = resolveListen(env);
  const server = createServer({ store, staticDir, plaid, sessions });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const a = server.address();
      log(`Origination demo listening on ${a.address}:${a.port}`);
      log(plaid.configured ? 'Plaid Sandbox: configured' : `Plaid Sandbox: off (${plaid.reason}). Manual and mock import still work.`);
      if (!sessions.secretWasProvided) log('SESSION_SECRET not set: demo sessions reset when the server restarts.');
      resolve(server);
    });
  });
}

if (require.main === module) {
  const envInfo = loadEnvFile(path.join(__dirname, '.env')); // local config, git-ignored, never overrides real env vars
  if (!createPlaid(loadConfig()).configured) console.log(`Local .env: ${describeEnvFile(envInfo)}`);
  startServer().catch((e) => { console.error(`Could not start: ${e.code || e.message}`); process.exit(1); });
}

module.exports = { createServer, resolveListen, startServer };
