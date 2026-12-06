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

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

// Shared code the browser loads straight from lib/, so page and server agree.
const SHARED = { '/loan.js': 'lib/loan.js', '/applicant.js': 'lib/applicant.js', '/safe.js': 'lib/safe.js' };
const PAGES = { '/': 'index.html', '/new': 'new.html', '/safe-to-buy': 'safe-to-buy.html' };

// `plaid` is optional. Without it (or when not configured) Plaid routes answer 503 and
// everything else keeps working.
function createServer({ store, staticDir, plaid }) {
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
      return send(res, 200, {
        customer: DEMO_CUSTOMER,
        offer: estimate(DEFAULT_OFFER),
        application: publicView(store.findForCustomer(DEMO_CUSTOMER.id)),
      });
    }

    if (req.method === 'GET' && url.pathname === '/api/account') {
      return send(res, 200, { account: DEMO_ACCOUNT });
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
          });
          send(res, created ? 201 : 200, { application: publicView(application), duplicate: !created });
        } catch {
          send(res, 500, { error: 'Could not save your application. Please try again.' });
        }
      });
    }

    if (req.method === 'POST' && url.pathname === '/api/applications') {
      // Request body is drained and ignored: personal data and terms come from the server.
      req.on('data', () => {});
      req.on('end', () => {
        try {
          const { application, created } = store.submit({
            customer: DEMO_CUSTOMER,
            offer: DEFAULT_OFFER,
            idempotencyKey: req.headers['idempotency-key'],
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

if (require.main === module) {
  const envInfo = loadEnvFile(path.join(__dirname, '.env')); // local config, git-ignored, never overrides real env vars
  const plaid = createPlaid(loadConfig());
  console.log(plaid.configured ? 'Plaid Sandbox: configured' : `Plaid Sandbox: off (${plaid.reason}; ${describeEnvFile(envInfo)}). Manual and mock import still work.`);
  const port = Number(process.env.PORT) || 3000;
  const store = createStore(process.env.DATA_FILE || path.join(__dirname, 'data', 'applications.json'));
  const dist = path.join(__dirname, 'dist');
  const staticDir = fs.existsSync(dist) ? dist : path.join(__dirname, 'public');
  createServer({ store, staticDir, plaid }).listen(port, '127.0.0.1', () => {
    console.log(`Origination demo on http://127.0.0.1:${port}`);
  });
}

module.exports = { createServer };
