'use strict';

(function () {
  const S = window.SafeToBuy;
  const $ = (id) => document.getElementById(id);
  const money = (n, d = 0) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: d, maximumFractionDigits: d });
  const money0 = (n) => money(n, 0);
  const money2 = (n) => money(n, 2);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const state = { balance: 0, goal: S.DEFAULT_GOAL, purchase: S.DEFAULT_PURCHASE, years: 10 };
  let model = null;

  // ---------- Chart ----------
  function compact(v) {
    const a = Math.abs(v);
    const sign = v < 0 ? '-' : '';
    if (a >= 1e6) return `${sign}$${+(a / 1e6).toFixed(1)}M`;
    if (a >= 1e3) return `${sign}$${+(a / 1e3).toFixed(1)}k`;
    return `${sign}$${Math.round(a)}`;
  }

  function niceTicks(min, max, count = 5) {
    const range = max - min || 1;
    const raw = range / (count - 1);
    const pow = Math.pow(10, Math.floor(Math.log10(raw)));
    const f = raw / pow;
    const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pow;
    const start = Math.floor(min / step) * step;
    const ticks = [];
    for (let v = start; v < max + step * 0.999; v += step) ticks.push(Math.round(v * 100) / 100);
    return ticks;
  }

  function renderChart() {
    const host = $('chart');
    if (!model) return;
    const w = Math.max(280, Math.floor(host.clientWidth || 320));
    const h = w < 520 ? 260 : 340;
    const m = { l: 52, r: 14, t: 14, b: 36 };
    const pw = w - m.l - m.r;
    const ph = h - m.t - m.b;
    const months = model.months;

    const all = [model.goal, ...model.cashOnly.series, ...model.withCard.series];
    const lo = Math.min(0, ...all);
    const hi = Math.max(...all);
    const ticks = niceTicks(lo, hi * 1.04);
    const yMin = ticks[0];
    const yMax = ticks[ticks.length - 1];
    const x = (t) => m.l + (t / months) * pw;
    const y = (v) => m.t + (1 - (v - yMin) / (yMax - yMin)) * ph;

    const path = (series) => series.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
    const xStep = model.years / 5;
    let grid = '';
    ticks.forEach((t) => {
      grid += `<line x1="${m.l}" x2="${w - m.r}" y1="${y(t)}" y2="${y(t)}" stroke="#e1e7f0"/>`;
      grid += `<text x="${m.l - 6}" y="${y(t) + 4}" text-anchor="end">${compact(t)}</text>`;
    });
    for (let i = 0; i <= 5; i++) {
      const yr = xStep * i;
      grid += `<text x="${x(yr * 12)}" y="${h - 12}" text-anchor="${i === 0 ? 'start' : i === 5 ? 'end' : 'middle'}">${Number.isInteger(yr) ? yr : yr.toFixed(1)}y</text>`;
    }
    const zero = yMin < 0 ? `<line x1="${m.l}" x2="${w - m.r}" y1="${y(0)}" y2="${y(0)}" stroke="#14233a" stroke-width="1.5"/>` : '';
    const goalLine = `<line x1="${m.l}" x2="${w - m.r}" y1="${y(model.goal)}" y2="${y(model.goal)}" stroke="#2e7d32" stroke-width="2" stroke-dasharray="2 4" data-testid="goal-line"/>`;
    const goalLabel = `<text x="${m.l + 6}" y="${y(model.goal) - 8}" text-anchor="start" style="fill:#1b5e20;font-weight:700;stroke:#fff;stroke-width:4px;paint-order:stroke">Goal ${compact(model.goal)}</text>`;
    const endC = model.cashOnly.series[months];
    const endD = model.withCard.series[months];

    const label = `Savings over ${model.years} years. Cash only ends at ${money0(model.cashOnly.ending)}. ` +
      `Cash plus card ends at ${money0(model.withCard.ending)}, with a low of ${money0(model.withCard.lowest)}. Goal ${money0(model.goal)}.`;

    host.innerHTML = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(label)}">
      <title>${esc(label)}</title>
      ${grid}${zero}${goalLine}
      <path d="${path(model.cashOnly.series)}" fill="none" stroke="#0b5cff" stroke-width="3.5" stroke-linejoin="round" data-testid="line-cash"/>
      <path d="${path(model.withCard.series)}" fill="none" stroke="#c2410c" stroke-width="3" stroke-dasharray="9 6" stroke-linejoin="round" data-testid="line-card"/>
      <circle cx="${x(months)}" cy="${y(endC)}" r="5" fill="#0b5cff" stroke="#fff" stroke-width="1.5"/>
      <rect x="${x(months) - 5}" y="${y(endD) - 5}" width="10" height="10" fill="#c2410c" stroke="#fff" stroke-width="1.5"/>
      ${goalLabel}
    </svg>`;
  }

  // ---------- Text ----------
  function renderSummary() {
    const p = model;
    let text;
    const lowStatus = p.withCard.goalStatus;
    if (p.purchase === 0) {
      text = `Your spending room is <strong>${money0(p.room)}</strong>. ` + (p.room === 0
        ? 'Your savings are at or below your goal, so any purchase here would need the card.'
        : 'Move the slider to try a purchase.');
    } else if (p.fits) {
      text = p.cashOnly.goalStatus === 'at'
        ? `A <strong>${money0(p.purchase)}</strong> purchase uses all of your ${money0(p.room)} spending room. Your savings drop to <strong>exactly your goal</strong> of ${money0(p.goal)}, then grow. Both lines match.`
        : `A <strong>${money0(p.purchase)}</strong> purchase fits in your spending room of ${money0(p.room)}. You pay it from savings, your savings stay above your goal (low point ${money0(p.cashOnly.lowest)}), and both lines match.`;
    } else {
      const lowText = lowStatus === 'below'
        ? `your savings dip to <strong>${money0(p.withCard.lowest)}</strong>, which is ${money0(p.withCard.shortfall)} below your goal`
        : lowStatus === 'at'
          ? `your savings never go below your goal: the low point is <strong>exactly</strong> ${money0(p.goal)}`
          : `your savings stay above your goal (low point ${money0(p.withCard.lowest)})`;
      text = `A <strong>${money0(p.purchase)}</strong> purchase is <strong>${money0(p.financed)}</strong> more than your spending room of ${money0(p.room)}. ` +
        `Cash only: you buy ${money0(p.cash)} now. Cash plus card: you buy all of it, pay about <strong>${money2(p.interest)}</strong> in card interest, and ${lowText}.`;
    }
    $('summary').innerHTML = text;
    $('summary').className = 'verdict ' + (p.purchase === 0 ? '' : p.fits ? 'fits' : 'over');
  }

  function goalNote(s) {
    if (s.goalStatus === 'below') return `${money0(s.shortfall)} below goal`;
    return s.goalStatus === 'at' ? 'exactly at goal' : 'above goal';
  }

  function renderTable() {
    const p = model;
    const row = (label, a, b, ids = []) =>
      `<tr><td>${label}</td><td${ids[0] ? ` data-testid="${ids[0]}"` : ''}>${a}</td><td${ids[1] ? ` data-testid="${ids[1]}"` : ''}>${b}</td></tr>`;
    $('cmp').innerHTML = `<thead><tr><th scope="col">&nbsp;</th><th scope="col">Cash only</th><th scope="col">Cash + card</th></tr></thead><tbody>` +
      row('Purchase you get today', money0(p.cash), money0(p.purchase), ['bought-cash', 'bought-card']) +
      row('Paid from savings today', money0(p.cash), money0(p.cash)) +
      row('Put on card (24% APR)', money0(0), money0(p.financed), ['', 'card-amount']) +
      row('Monthly card payment (12 months)', '--', p.financed > 0 ? money2(p.payment) : '--', ['', 'card-payment']) +
      row('Card interest paid', money2(0), money2(p.interest), ['', 'card-interest']) +
      row('Lowest projected balance', money0(p.cashOnly.lowest), money0(p.withCard.lowest), ['lowest-cash', 'lowest-card']) +
      row('Lowest vs your goal', goalNote(p.cashOnly), goalNote(p.withCard), ['goalnote-cash', 'goalnote-card']) +
      row(`Ending balance after ${p.years} years`, money0(p.cashOnly.ending), money0(p.withCard.ending), ['end-cash', 'end-card']) +
      '</tbody>';

    const gap = $('gap');
    if (p.fits) {
      gap.textContent = 'Ending balances are $0 apart. This purchase fits in your spending room, so both lines match.';
    } else {
      gap.textContent = `Ending balances are ${money0(p.gap)} apart after ${p.years} years. Cash only finishes higher.`;
    }
  }

  function renderYearTable() {
    const p = model;
    const years = [0, 1, 2, 5, 10, 25, 50].filter((y) => y <= p.years);
    $('yearTable').innerHTML = '<thead><tr><th scope="col">Year</th><th scope="col">Cash only</th><th scope="col">Cash + card</th></tr></thead><tbody>' +
      years.map((y) => `<tr><td>${y}</td><td>${money0(S.atYear(p.cashOnly, y))}</td><td>${money0(S.atYear(p.withCard, y))}</td></tr>`).join('') + '</tbody>';
  }

  function renderAssumptions() {
    $('assumptions').innerHTML = [
      `Starting balance: ${money0(state.balance)}, from the shared demo account.`,
      `Spending room = balance minus your goal, never below $0.`,
      `Cash only: you pay the smaller of your purchase and the spending room. Anything above that is not bought.`,
      `Cash + card: you pay the same cash up front. The rest goes on a card at an <strong>illustrative ${S.CARD_APR}% APR</strong> (${S.CARD_APR / 12}% a month), repaid in ${S.CARD_MONTHS} equal monthly payments taken from savings.`,
      `Positive savings grow ${Math.round(S.SAVINGS_RATE * 10000) / 100}% effective per year (about ${(S.monthlyGrowth() * 100).toFixed(3)}% a month).`,
      `Each month: growth first, then the month-end card payment. No growth while the balance is zero or negative. A negative balance is not charged extra.`,
      `No deposits, other withdrawals, taxes or fees. These numbers are illustrations, not advice or an offer.`,
    ].map((t) => `<li>${t}</li>`).join('');
  }

  // ---------- Update ----------
  function readGoal() {
    const raw = $('goal').value.trim();
    return raw === '' ? NaN : Number(raw);
  }

  function update() {
    const goal = readGoal();
    const errors = S.validate({ goal, purchase: state.purchase });
    $('goal-err').textContent = errors.goal || '';
    $('goal').setAttribute('aria-invalid', errors.goal ? 'true' : 'false');
    if (!errors.goal) state.goal = goal; // keep the last valid goal on screen otherwise

    model = S.project({ balance: state.balance, goal: state.goal, purchase: state.purchase, years: state.years });
    $('room').textContent = money0(model.room);
    $('purchaseOut').textContent = money0(state.purchase);
    $('purchase').setAttribute('aria-valuetext', money0(state.purchase));
    $('roomFill').style.width = Math.min(100, (model.room / S.PURCHASE_MAX) * 100) + '%';
    renderSummary();
    renderTable();
    renderYearTable();
    renderChart();
  }

  $('goal').addEventListener('input', update);
  $('purchase').addEventListener('input', () => {
    state.purchase = Number($('purchase').value);
    update();
  });
  document.querySelectorAll('[data-years]').forEach((b) => {
    b.addEventListener('click', () => {
      state.years = Number(b.dataset.years);
      document.querySelectorAll('[data-years]').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
      update();
    });
  });

  let lastWidth = 0;
  if (window.ResizeObserver) {
    new ResizeObserver(() => {
      const w = $('chart').clientWidth;
      if (model && w && w !== lastWidth) { lastWidth = w; renderChart(); }
    }).observe($('chart'));
  }

  // ---------- Load ----------
  async function load() {
    $('loadErr').hidden = true;
    try {
      const res = await fetch('/api/account', { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const { account } = await res.json();
      state.balance = account.balance;
      $('acctName').textContent = `${account.name} balance`;
      $('balance').textContent = money0(account.balance);
      $('goal').value = String(state.goal);
      $('purchase').value = String(state.purchase);
      renderAssumptions();
      $('app').hidden = false;
      update();
    } catch {
      $('app').hidden = true;
      $('loadErr').hidden = false;
    }
  }
  $('retry').addEventListener('click', load);
  load();
})();
