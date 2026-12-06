'use strict';

(function () {
  const app = document.getElementById('app');
  const who = document.getElementById('who');
  const money = (n, d = 2) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: d, maximumFractionDigits: d });
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const row = (k, v) => `<div class="row"><dt>${esc(k)}</dt><dd>${v}</dd></div>`;

  let session;
  let submitting = false;

  // One idempotency key per offer, reused by every retry and every tap.
  function idempotencyKey() {
    let key = sessionStorage.getItem('idem-key');
    if (!key) {
      key = (crypto.randomUUID && crypto.randomUUID()) || String(Date.now()) + Math.random();
      sessionStorage.setItem('idem-key', key);
    }
    return key;
  }

  function offerRows(o) {
    return row('Loan amount', money(o.amount, 0)) + row('Term', `${o.termMonths} months`) + row('APR', `${o.apr}%`);
  }

  function renderEstimate() {
    const o = session.offer;
    app.innerHTML = `
      <h1>Your personal loan estimate</h1>
      <p class="muted">Estimated monthly payment</p>
      <p class="big" data-testid="monthly-payment">${money(o.monthlyPayment)}</p>
      <dl>
        ${offerRows(o)}
        ${row('Total interest', money(o.totalInterest))}
        ${row('Total repayment', money(o.totalRepayment))}
      </dl>
      <button class="btn" id="review" type="button">Review application</button>`;
    document.getElementById('review').addEventListener('click', renderReview);
  }

  function renderReview() {
    const c = session.customer;
    const o = session.offer;
    app.innerHTML = `
      <h1>Review your application</h1>
      <p class="muted">We used the information saved in your profile.</p>
      <dl>
        ${row('Name', esc(c.firstName + ' ' + c.lastName))}
        ${row('Email', esc(c.email))}
        ${row('Phone', esc(c.phone))}
        ${row('Address', esc(c.address))}
        ${row('Employment', esc(c.employmentStatus + ', ' + c.employer))}
        ${row('Annual income', money(c.annualIncome, 0))}
        ${offerRows(o)}
        ${row('Monthly payment', money(o.monthlyPayment))}
      </dl>
      <button class="btn" id="submit" type="button">Submit application</button>
      <p class="err" id="err" role="alert"></p>`;
    document.getElementById('submit').addEventListener('click', submit);
  }

  function renderConfirmation(a) {
    const o = a.offer;
    app.innerHTML = `
      <h1 class="ok">Application received</h1>
      <p class="muted">Reference number</p>
      <p class="ref" data-testid="reference">${esc(a.reference)}</p>
      <dl>
        ${offerRows(o)}
        ${row('Monthly payment', money(o.monthlyPayment))}
        ${row('Submitted', esc(new Date(a.submittedAt).toLocaleString()))}
        ${row('Status', 'Received (demo)')}
      </dl>
      <p class="muted">This is a demo. No email is sent and no one reviews this application. It is saved only in this demo, for this browser, under the reference above. If you refresh, you will see this same confirmation and no second application is created.</p>
      <a class="btn secondary" href="/safe-to-buy">Next: see what you can safely spend (Safe to Buy)</a>`;
  }

  async function post(attempt) {
    try {
      const res = await fetch('/api/applications', {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey(), 'Content-Type': 'application/json' },
        body: '{}',
      });
      // 428: the server saved nothing and sent a new session cookie. Retry with the same key.
      if (res.status === 428) await fetch('/api/session', { cache: 'no-store' }).catch(() => {});
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (e) {
      // Same key on every retry, so the server returns the original application.
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
        return post(attempt + 1);
      }
      throw e;
    }
  }

  async function submit() {
    if (submitting) return; // double tap guard
    submitting = true;
    const btn = document.getElementById('submit');
    btn.disabled = true;
    btn.textContent = 'Submitting...';
    try {
      const { application } = await post(0);
      session.application = application;
      renderConfirmation(application);
    } catch {
      submitting = false;
      btn.disabled = false;
      btn.textContent = 'Submit application';
      document.getElementById('err').textContent = 'We could not save your application. Nothing was submitted. Tap Submit again. You will not apply twice.';
    }
  }

  async function init() {
    const res = await fetch('/api/session', { cache: 'no-store' });
    session = await res.json();
    who.textContent = `Signed in as ${session.customer.firstName}`;
    // Refresh or revisit after submit: show the existing application, never the form.
    if (session.application) renderConfirmation(session.application);
    else renderEstimate();
  }

  init().catch(() => { app.innerHTML = '<p class="err">Could not load. Please refresh.</p>'; });
})();
