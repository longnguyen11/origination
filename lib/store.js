'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { estimate } = require('./loan');

// File backed store. All operations are synchronous, so concurrent requests
// serialize on the event loop and cannot interleave between check and write.
function createStore(file) {
  let apps = [];
  if (file && fs.existsSync(file)) {
    try {
      apps = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      // Unreadable file: keep it as a backup instead of overwriting it on the next save.
      fs.renameSync(file, `${file}.corrupt-${Date.now()}`);
      apps = [];
    }
  }

  let failSaves = 0; // test-only: make the next N saves fail

  // Writes the full list to a temp file, then renames it over the real file.
  // A failure leaves the old file intact. Callers update memory only after this returns.
  const persist = (list) => {
    if (failSaves > 0) {
      failSaves--;
      throw new Error('Simulated save failure');
    }
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(list, null, 2));
    fs.renameSync(tmp, file);
  };

  // Everything is scoped to a browser session, so one visitor never sees or blocks another.
  const needSession = (sessionId) => {
    if (typeof sessionId !== 'string' || !sessionId) throw new TypeError('sessionId is required');
  };
  const offerKey = (sessionId, customerId, o) => `${sessionId}|${customerId}|${o.amount}|${o.termMonths}|${o.apr}`;

  function findForCustomer(customerId, sessionId) {
    needSession(sessionId);
    return apps.find((a) => a.sessionId === sessionId && a.customerId === customerId) || null;
  }

  // Returns { application, created }. A second submit by the same customer in the same
  // session for the same offer, with any idempotency key, returns the original.
  function submit({ customer, offer, idempotencyKey, sessionId }) {
    needSession(sessionId);
    if (idempotencyKey) {
      const byKey = apps.find((a) => a.sessionId === sessionId && a.idempotencyKey === idempotencyKey && a.customerId === customer.id);
      if (byKey) return { application: byKey, created: false };
    }
    const key = offerKey(sessionId, customer.id, offer);
    const existing = apps.find((a) => a.offerKey === key);
    if (existing) return { application: existing, created: false };

    const quote = estimate(offer);
    const application = {
      reference: 'NYM-' + crypto.randomBytes(4).toString('hex').toUpperCase(),
      sessionId,
      customerId: customer.id,
      applicant: { ...customer },
      offer: quote,
      status: 'received',
      submittedAt: new Date().toISOString(),
      idempotencyKey: idempotencyKey || null,
      offerKey: key,
    };
    // Save first, remember second. If the save throws, memory is unchanged.
    const next = [...apps, application];
    persist(next);
    apps = next;
    return { application, created: true };
  }

  const count = () => apps.length;
  const reset = () => { failSaves = 0; persist([]); apps = []; };
  const failNextSaves = (n) => { failSaves = n; };
  return { submit, findForCustomer, count, reset, failNextSaves };
}

module.exports = { createStore };
