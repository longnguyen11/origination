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
    // Payment and action come first in the page, so on a phone the button is reachable
    // without scrolling past the terms. On desktop the terms sit on the left.
    app.innerHTML = `
      <div class="loan-grid">
        <section class="card pay" aria-labelledby="est-h">
          <h2 id="est-h">Your personal loan estimate</h2>
          <p class="muted">Estimated monthly payment</p>
          <p class="big" data-testid="monthly-payment">${money(o.monthlyPayment)}</p>
          <button class="btn" id="review" type="button">Review application</button>
        </section>
        <section class="card terms" aria-label="Loan terms">
          <h2>Loan terms</h2>
          <dl>
            ${offerRows(o)}
            ${row('Total interest', money(o.totalInterest))}
            ${row('Total repayment', money(o.totalRepayment))}
          </dl>
        </section>
      </div>`;
    document.getElementById('review').addEventListener('click', renderReview);
    window.scrollTo(0, 0);
  }

  function renderReview() {
    const c = session.customer;
    const o = session.offer;
    app.innerHTML = `
      <h2 class="sec-title">Review your application</h2>
      <p class="muted">We used the information saved in your profile.</p>
      <div class="loan-grid">
        <section class="card terms" aria-labelledby="ap-h">
          <h2 id="ap-h">Applicant details</h2>
          <dl>
            ${row('Name', esc(c.firstName + ' ' + c.lastName))}
            ${row('Email', esc(c.email))}
            ${row('Phone', esc(c.phone))}
            ${row('Address', esc(c.address))}
            ${row('Employment', esc(c.employmentStatus + ', ' + c.employer))}
            ${row('Annual income', money(c.annualIncome, 0))}
          </dl>
        </section>
        <section class="card loansum" aria-labelledby="ls-h">
          <h2 id="ls-h">Loan summary</h2>
          <dl>
            ${offerRows(o)}
            ${row('Monthly payment', money(o.monthlyPayment))}
          </dl>
          <button class="btn" id="submit" type="button">Submit application</button>
          <p class="err" id="err" role="alert"></p>
        </section>
      </div>`;
    document.getElementById('submit').addEventListener('click', submit);
    window.scrollTo(0, 0);
  }

  function renderConfirmation(a) {
    const o = a.offer;
    app.innerHTML = `
      <section class="success" aria-labelledby="done-h">
        <span class="tick" aria-hidden="true"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10.5l4 4 8-9"/></svg></span>
        <div>
          <h2 id="done-h">Application received</h2>
          <p>Reference number</p>
          <p class="ref" data-testid="reference">${esc(a.reference)}</p>
        </div>
      </section>
      <section class="card" aria-label="Application summary">
        <dl>
          ${offerRows(o)}
          ${row('Monthly payment', money(o.monthlyPayment))}
          ${row('Submitted', esc(new Date(a.submittedAt).toLocaleString()))}
          ${row('Status', 'Received (demo)')}
        </dl>
        <p class="muted">This is a demo. No email is sent and no one reviews this application. It is saved only in this demo, for this browser, under the reference above. If you refresh, you will see this same confirmation and no second application is created.</p>
        <a class="btn secondary" href="/safe-to-buy">Next: see what you can safely spend (Safe to Buy)</a>
        <a class="btn secondary" href="/">Back to account</a>
      </section>`;
    window.scrollTo(0, 0);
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
    who.textContent = `Signed in as ${session.customer.firstName}. Two-tap demo.`;
    // Refresh or revisit after submit: show the existing application, never the form.
    if (session.application) renderConfirmation(session.application);
    else renderEstimate();
  }

  init().catch(() => { app.innerHTML = '<p class="err">Could not load. Please refresh.</p>'; });
})();
