'use strict';

// Plaid Sandbox client. SERVER ONLY. Holds the client id, secret, link token creation,
// public token exchange, access token and identity requests. Never required by public/.
const crypto = require('node:crypto');

const SANDBOX_URL = 'https://sandbox.plaid.com';
const PLACEHOLDER = /^(your[-_]|<|changeme|xxx|replace)/i;

class PlaidError extends Error {
  constructor(message, { code, status } = {}) {
    super(message);
    this.code = code || 'PLAID_ERROR';
    this.status = status || 0;
  }
}

function loadConfig(env = process.env) {
  const clientId = (env.PLAID_CLIENT_ID || '').trim();
  const secret = (env.PLAID_SECRET || '').trim();
  const plaidEnv = (env.PLAID_ENV || 'sandbox').trim().toLowerCase();
  if (plaidEnv !== 'sandbox') return { configured: false, reason: 'PLAID_ENV must be "sandbox"' };
  if (!clientId || !secret) return { configured: false, reason: 'PLAID_CLIENT_ID and PLAID_SECRET are not set' };
  if (PLACEHOLDER.test(clientId) || PLACEHOLDER.test(secret)) {
    return { configured: false, reason: 'PLAID_CLIENT_ID or PLAID_SECRET still holds a placeholder' };
  }
  return { configured: true, clientId, secret, env: 'sandbox' };
}

function formatPhone(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.length === 11 && d[0] === '1') d = d.slice(1);
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : '';
}

// Plaid /identity/get response -> the small profile the browser needs. No ids or tokens.
function mapIdentity(resp) {
  const owners = ((resp && resp.accounts) || []).flatMap((a) => a.owners || []);
  const owner = owners[0] || {};
  const pick = (list) => (list || []).find((x) => x.primary) || (list || [])[0] || null;

  const fullName = ((owner.names || [])[0] || '').trim();
  const parts = fullName.split(/\s+/).filter(Boolean);
  const firstName = parts[0] || '';
  const lastName = parts.length > 1 ? parts[parts.length - 1] : '';

  const addr = pick(owner.addresses);
  const a = (addr && addr.data) || {};
  const region = String(a.region || '').trim();

  return {
    firstName: firstName,
    lastName: lastName,
    email: (pick(owner.emails) || {}).data || '',
    phone: formatPhone((pick(owner.phone_numbers) || {}).data),
    annualIncome: null,
    address: {
      street: String(a.street || '').trim(),
      city: String(a.city || '').trim(),
      state: /^[A-Za-z]{2}$/.test(region) ? region.toUpperCase() : '',
      zip: String(a.postal_code || '').trim().slice(0, 5),
      lastUpdated: null,
    },
  };
}

function createPlaid(config, { fetchImpl = globalThis.fetch, baseUrl = SANDBOX_URL, log = console } = {}) {
  const configured = !!(config && config.configured);

  async function call(path, body) {
    let res;
    try {
      res = await fetchImpl(baseUrl + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_id: config.clientId, secret: config.secret, ...body }),
        signal: AbortSignal.timeout(15000),
      });
    } catch (e) {
      throw new PlaidError('Could not reach Plaid', { code: 'NETWORK' });
    }
    let data = {};
    try { data = await res.json(); } catch { /* non-JSON body */ }
    if (!res.ok) {
      // Log the Plaid error code only. Never log the request body (it holds the secret).
      log.error(`[plaid] ${path} failed: HTTP ${res.status} ${data.error_code || ''}`);
      throw new PlaidError('Plaid request failed', { code: data.error_code, status: res.status });
    }
    return data;
  }

  async function createLinkToken() {
    const data = await call('/link/token/create', {
      client_name: 'Nymbus Demo Bank',
      language: 'en',
      country_codes: ['US'],
      products: ['identity'],
      user: { client_user_id: crypto.randomUUID() },
    });
    if (!data.link_token) throw new PlaidError('No link token returned');
    return data.link_token;
  }

  // Exchange the one-time public token, read identity, then drop the sandbox item.
  // The access token lives only inside this function.
  async function importProfile(publicToken) {
    const { access_token: accessToken } = await call('/item/public_token/exchange', { public_token: publicToken });
    if (!accessToken) throw new PlaidError('No access token returned');
    try {
      const identity = await call('/identity/get', { access_token: accessToken });
      return mapIdentity(identity);
    } finally {
      call('/item/remove', { access_token: accessToken }).catch(() => {}); // best effort cleanup
    }
  }

  // Sandbox-only shortcut used by the plaid:live script: makes a public token with no Link UI.
  async function sandboxPublicToken() {
    const data = await call('/sandbox/public_token/create', { institution_id: 'ins_109508', initial_products: ['identity'] });
    return data.public_token;
  }

  return { configured, reason: config && config.reason, createLinkToken, importProfile, sandboxPublicToken };
}

module.exports = { loadConfig, createPlaid, mapIdentity, PlaidError, SANDBOX_URL };
