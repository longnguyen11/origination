'use strict';

(function () {
  const $ = (id) => document.getElementById(id);
  const money = (n, d = 2) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: d, maximumFractionDigits: d });
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const row = (k, v) => `<div class="row"><dt>${esc(k)}</dt><dd>${v}</dd></div>`;

  const SCREENS = ['quote', 'details', 'review', 'done'];
  const FIELDS = Applicant.FIELD_ORDER;
  const ADDRESS_FIELDS = ['street', 'city', 'state', 'zip'];

  let est = null; // current quote estimate
  let addressImported = false;
  let submitting = false;

  function show(name) {
    SCREENS.forEach((s) => { $(s).hidden = s !== name; });
    window.scrollTo(0, 0);
    // The details form is fully open as soon as the step shows. First name is ready to type.
    if (name === 'details') focusField('firstName');
  }

  function focusField(id) {
    const el = $(id);
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'center', behavior: 'auto' });
  }

  // ---------- Quote ----------
  function readQuote() {
    const raw = $('amount').value.trim();
    return { amount: raw === '' ? NaN : Number(raw), termMonths: Number($('term').value) };
  }

  function updateEstimate() {
    const { errors, value } = Applicant.validateQuote(readQuote());
    $('amount-err').textContent = errors.amount || '';
    $('amount').setAttribute('aria-invalid', errors.amount ? 'true' : 'false');
    if (errors.amount || errors.termMonths) {
      est = null;
      $('payment').textContent = '--';
      $('totals').textContent = '';
      return null;
    }
    est = Loan.estimate({ amount: value.amount, termMonths: value.termMonths, apr: Applicant.NEW_APR });
    $('payment').textContent = money(est.monthlyPayment);
    $('totals').textContent = `Total interest ${money(est.totalInterest)}. Total repayment ${money(est.totalRepayment)}.`;
    return est;
  }

  function renderSummaries() {
    document.querySelectorAll('.summary').forEach((el) => {
      el.innerHTML = `<div><strong>${money(est.amount, 0)}</strong> over <strong>${est.termMonths} months</strong> at <strong>${est.apr}% APR</strong></div>
        <div>Estimated payment <strong>${money(est.monthlyPayment)}</strong> a month</div>
        <button type="button" class="link" data-edit-quote>Edit quote</button>`;
    });
  }

  $('amount').addEventListener('input', updateEstimate);
  $('term').addEventListener('change', updateEstimate);
  $('continue').addEventListener('click', () => {
    if (!updateEstimate()) { focusField('amount'); return; }
    renderSummaries();
    show('details');
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-edit-quote]')) show('quote');
  });

  // ---------- Details: import menu ----------
  const menuBtn = $('importMenuBtn');
  const menu = $('importMenu');
  function setMenu(open) {
    menu.hidden = !open;
    menuBtn.setAttribute('aria-expanded', String(open));
  }
  menuBtn.addEventListener('click', () => {
    setMenu(menu.hidden);
    if (!menu.hidden) $('bank').focus();
  });
  document.addEventListener('click', (e) => {
    if (!menu.hidden && !e.target.closest('.import-actions')) setMenu(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !menu.hidden) { setMenu(false); menuBtn.focus(); }
  });

  // ---------- Details: mock bank ----------
  function setBanner(text, kind) {
    const b = $('banner');
    b.hidden = !text;
    b.textContent = text || '';
    b.className = 'notice' + (kind ? ' ' + kind : '');
    b.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  }

  $('bank').addEventListener('click', () => {
    setMenu(false);
    setBanner('');
    $('bankPanel').hidden = false;
    $('bankPanel').scrollIntoView({ block: 'center' });
  });

  document.querySelectorAll('[data-scenario]').forEach((btn) => {
    btn.addEventListener('click', () => runImport(btn.dataset.scenario));
  });

  async function runImport(scenario) {
    const buttons = document.querySelectorAll('[data-scenario]');
    buttons.forEach((b) => { b.disabled = true; });
    let result;
    try {
      const res = await fetch('/api/mock-bank/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario }),
      });
      result = res.ok ? await res.json() : { status: 'failed' };
    } catch {
      result = { status: 'failed' };
    }
    buttons.forEach((b) => { b.disabled = false; });
    $('bankPanel').hidden = true;
    finishImport(result, { label: 'your demo bank', name: 'your demo bank', failText: 'mock failure', focusId: 'importMenuBtn' });
  }

  // Shared by the mock bank and Plaid. Cancel, failure and unavailable change nothing:
  // typed values, amount, term and estimate all stay.
  function finishImport(result, { label, name, failText, focusId }) {
    if (result.status === 'cancelled') {
      setBanner('Bank import cancelled. Nothing was changed. Your quote and anything you typed are still here.', 'info');
      $(focusId).focus();
      return;
    }
    if (result.status === 'unavailable') {
      setBanner('Plaid is not available in this demo right now, so nothing was imported. Your quote and anything you typed are still here. Use the demo bank from the menu next to Import with Plaid, or keep typing your details.', 'info');
      $(focusId).focus();
      return;
    }
    if (result.status !== 'success') {
      setBanner(`We could not reach ${name} (${failText}). Nothing was changed. Your quote and anything you typed are still here. Try the import again, or keep typing your details.`, 'error');
      $(focusId).focus();
      return;
    }
    applyImport(result.profile, label);
  }

  // ---------- Details: Plaid Sandbox (optional) ----------
  const PLAID_LINK_SRC = 'https://cdn.plaid.com/link/v2/stable/link-initialize.js';

  function loadPlaidLink() {
    if (window.Plaid) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = PLAID_LINK_SRC;
      s.onload = () => (window.Plaid ? resolve() : reject(new Error('no Plaid')));
      s.onerror = () => reject(new Error('Plaid Link did not load'));
      document.head.appendChild(s);
    });
  }

  async function postJson(url, body) {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    let data = {};
    try { data = await res.json(); } catch { /* ignore */ }
    return { ok: res.ok, status: res.status, data };
  }

  const plaidOpts = { label: 'Plaid Sandbox', name: 'Plaid', failText: 'Plaid problem', focusId: 'plaid' };
  let plaidBusy = false;

  async function runPlaid() {
    if (plaidBusy) return;
    plaidBusy = true;
    $('plaid').disabled = true;
    setMenu(false);
    $('bankPanel').hidden = true;
    setBanner('Opening Plaid...', 'info');
    const done = (result) => { plaidBusy = false; $('plaid').disabled = false; finishImport(result, plaidOpts); };
    try {
      // The server creates the link token. The browser only receives the token to open Link.
      const lt = await postJson('/api/plaid/link-token');
      if (lt.status === 503) return done({ status: 'unavailable' });
      if (!lt.ok || !lt.data.link_token) return done({ status: 'failed' });
      await loadPlaidLink();
      let finished = false;
      const handler = window.Plaid.create({
        token: lt.data.link_token,
        onSuccess: async (publicToken) => {
          if (finished) return;
          finished = true;
          try {
            // The server swaps the public token for data. The access token never reaches here.
            const r = await postJson('/api/plaid/import', { public_token: publicToken });
            done(r.ok && r.data.status === 'success' ? r.data : { status: 'failed' });
          } catch {
            done({ status: 'failed' });
          }
        },
        onExit: (err) => {
          if (finished) return;
          finished = true;
          done({ status: err ? 'failed' : 'cancelled' });
        },
      });
      handler.open();
    } catch {
      done({ status: 'failed' });
    }
  }
  $('plaid').addEventListener('click', runPlaid);

  fetch('/api/plaid/status').then((r) => r.json()).then((s) => {
    if (!s.enabled) $('plaidNote').textContent = 'Plaid is not available in this demo right now. The demo bank below still works, and so does typing your details.';
  }).catch(() => {});

  // Typed values win: imported values only fill empty fields.
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function niceMonth(ym) {
    const m = /^(\d{4})-(\d{2})$/.exec(ym || '');
    return m ? `${MONTHS[Number(m[2]) - 1]} ${m[1]}` : '';
  }

  function applyImport(p, label) {
    const fill = (id, v) => {
      const el = $(id);
      if (v != null && v !== '' && !el.value.trim()) { el.value = v; return true; }
      return false;
    };
    fill('firstName', p.firstName);
    fill('lastName', p.lastName);
    fill('email', p.email);
    fill('phone', p.phone);
    fill('annualIncome', p.annualIncome);
    const a = p.address || {};
    let addrFilled = false;
    ADDRESS_FIELDS.forEach((f) => { addrFilled = fill(f, a[f]) || addrFilled; });
    if (addrFilled) {
      addressImported = true;
      const when = niceMonth(a.lastUpdated);
      $('addrNoticeText').textContent = (when
        ? `Your bank last updated it in ${when}, so it may be out of date.`
        : 'It came from your bank import, so it may be out of date.') + ' Fix anything that is wrong, then confirm below.';
    }

    refreshFlags();
    const notes = [`Imported from ${label}.`];
    if (addressImported) notes.push('Please check your address.');
    if (!$('phone').value.trim()) notes.push('Please add a phone number.');
    setBanner(notes.join(' '), 'success');
    focusField(!$('phone').value.trim() ? 'phone' : addressImported ? 'street' : 'firstName');
  }

  function refreshFlags() {
    const needsCheck = addressImported && !$('addrOk').checked;
    $('addrNotice').hidden = !addressImported;
    $('addrOkWrap').hidden = !addressImported;
    $('address').classList.toggle('flagged', needsCheck);
    $('phoneNote').hidden = !(addressImported && !$('phone').value.trim());
  }
  $('addrOk').addEventListener('change', refreshFlags);
  $('phone').addEventListener('input', refreshFlags);

  // ---------- Validate and review ----------
  function readApplicant() {
    const o = {};
    FIELDS.forEach((f) => { o[f] = $(f).value; });
    return o;
  }

  function showErrors(errors) {
    [...FIELDS, 'addrOk'].forEach((f) => {
      const msg = errors[f] || (f === 'addrOk' ? errors.addressOk : '') || '';
      $(f + '-err').textContent = msg;
      $(f).setAttribute('aria-invalid', msg ? 'true' : 'false');
    });
  }

  $('form').addEventListener('submit', (e) => {
    e.preventDefault();
    const { errors, value } = Applicant.validateApplicant(readApplicant());
    if (addressImported && !$('addrOk').checked) errors.addressOk = 'Please confirm your address is current.';
    showErrors(errors);
    const first = [...FIELDS, 'addrOk'].find((f) => errors[f] || (f === 'addrOk' && errors.addressOk));
    if (first) { focusField(first); return; }
    renderReview(value);
    show('review');
  });

  let reviewed = null;
  function renderReview(v) {
    reviewed = v;
    $('reviewList').innerHTML =
      row('Name', esc((v.firstName + ' ' + v.lastName).trim())) +
      row('Email', esc(v.email)) +
      row('Phone', esc(v.phone)) +
      row('Address', esc(`${v.street}, ${v.city}, ${v.state} ${v.zip}`)) +
      row('Annual income', money(v.annualIncome, 0));
    $('loanList').innerHTML =
      row('Loan amount', money(est.amount, 0)) +
      row('Term', `${est.termMonths} months`) +
      row('APR', `${est.apr}%`) +
      row('Monthly payment', money(est.monthlyPayment));
    $('submitErr').textContent = '';
  }

  $('edit').addEventListener('click', () => show('details'));

  // ---------- Submit ----------
  function idempotencyKey() {
    let key = sessionStorage.getItem('new-key');
    if (!key) {
      key = (crypto.randomUUID && crypto.randomUUID()) || String(Date.now()) + Math.random();
      sessionStorage.setItem('new-key', key);
    }
    return key;
  }

  // One shared promise. A failed attempt is forgotten so the next call tries again.
  let sessionReady = null;
  function ensureSession() {
    if (!sessionReady) {
      sessionReady = fetch('/api/session', { cache: 'no-store' })
        .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); })
        .catch((e) => { sessionReady = null; throw e; });
    }
    return sessionReady;
  }

  async function post(attempt) {
    const payload = {
      amount: est.amount,
      termMonths: est.termMonths,
      applicant: reviewed,
      addressImported,
      addressConfirmed: $('addrOk').checked,
    };
    try {
      await ensureSession(); // never POST before the browser holds its session cookie
      const res = await fetch('/api/new-applications', {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey(), 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      // 428: the server saved nothing and sent a fresh session cookie. Retry with the same key.
      if (res.status === 428) {
        sessionReady = null;
        throw new Error('HTTP 428');
      }
      if (res.status >= 400 && res.status < 500) {
        const err = new Error('Rejected');
        err.rejected = true;
        throw err;
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (e) {
      // Retry network errors and 5xx with the same key. Never retry a rejection.
      if (!e.rejected && attempt < 2) {
        await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
        return post(attempt + 1);
      }
      throw e;
    }
  }

  $('submit').addEventListener('click', async () => {
    if (submitting) return; // double tap guard
    submitting = true;
    const btn = $('submit');
    btn.disabled = true;
    btn.textContent = 'Submitting...';
    try {
      const { application } = await post(0);
      const name = (reviewed.firstName + ' ' + reviewed.lastName).trim();
      sessionStorage.setItem('new-app', JSON.stringify({ application, name, email: reviewed.email }));
      renderDone({ application, name, email: reviewed.email });
    } catch (e) {
      submitting = false;
      btn.disabled = false;
      btn.textContent = 'Submit application';
      $('submitErr').textContent = e.rejected
        ? 'Some details were not accepted. Tap Edit details and check them.'
        : 'We could not save your application. Nothing was submitted. Tap Submit again. You will not apply twice.';
    }
  });

  function renderDone({ application: a, name }) {
    $('ref').textContent = a.reference;
    $('doneList').innerHTML =
      row('Name', esc(name)) +
      row('Loan amount', money(a.offer.amount, 0)) +
      row('Term', `${a.offer.termMonths} months`) +
      row('APR', `${a.offer.apr}%`) +
      row('Monthly payment', money(a.offer.monthlyPayment)) +
      row('Submitted', esc(new Date(a.submittedAt).toLocaleString())) +
      row('Status', 'Received (demo)');
    $('doneNote').textContent = `This is a demo. No email is sent and no one reviews this application. It is saved only in this demo, for this browser, under the reference above. If you refresh, you will see this same confirmation and no second application is created.`;
    show('done');
  }

  $('again').addEventListener('click', () => {
    sessionStorage.removeItem('new-app');
    sessionStorage.removeItem('new-key');
    location.reload();
  });

  // ---------- Init ----------
  // A visitor can start here directly. Get the demo session cookie now, long before the first
  // application POST, so the server never saves an application under a cookie we did not receive.
  ensureSession().catch(() => {}); // a failure here is retried by the first submit
  updateEstimate();
  const saved = sessionStorage.getItem('new-app');
  if (saved) {
    try { renderDone(JSON.parse(saved)); } catch { sessionStorage.removeItem('new-app'); }
  }
})();
