'use strict';

// Opaque, server-generated demo session in one signed cookie.
// The id is random and carries no data. The signature proves the server made it.
// Nothing is stored per session: applications remember the session id.
const crypto = require('node:crypto');

const COOKIE = 'sid';
const MAX_AGE_SECONDS = 24 * 60 * 60;
const ID_PATTERN = /^[A-Za-z0-9_-]{32}$/;

function createSessions({ secret, maxAgeSeconds = MAX_AGE_SECONDS } = {}) {
  const usable = typeof secret === 'string' && secret.length >= 16;
  const key = usable ? secret : crypto.randomBytes(32).toString('hex');
  const sign = (id) => crypto.createHmac('sha256', key).update(id).digest('base64url');

  function parseCookies(header) {
    const out = {};
    for (const part of String(header || '').split(';')) {
      const i = part.indexOf('=');
      if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
    }
    return out;
  }

  // Returns the session id for a cookie value, or null if it is not one we made.
  function verify(value) {
    if (typeof value !== 'string') return null;
    const dot = value.indexOf('.');
    if (dot !== 32) return null;
    const id = value.slice(0, dot);
    if (!ID_PATTERN.test(id)) return null;
    const given = Buffer.from(value.slice(dot + 1));
    const expected = Buffer.from(sign(id));
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
    return id;
  }

  const sessionFrom = (req) => verify(parseCookies(req.headers.cookie)[COOKIE]);

  const isSecure = (req) =>
    !!(req.socket && req.socket.encrypted) || /(^|,)\s*https\s*(,|$)/i.test(String(req.headers['x-forwarded-proto'] || ''));

  function cookieFor(id, secure) {
    return `${COOKIE}=${id}.${sign(id)}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
  }

  // The visitor's session id. A missing or untrusted cookie gets a new session and a Set-Cookie header.
  function ensure(req, res) {
    let id = sessionFrom(req);
    if (!id) {
      id = crypto.randomBytes(24).toString('base64url');
      res.setHeader('Set-Cookie', cookieFor(id, isSecure(req)));
    }
    return id;
  }

  return { ensure, sessionFrom, cookieFor, isSecure, secretWasProvided: usable, cookieName: COOKIE };
}

module.exports = { createSessions };
