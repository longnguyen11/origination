'use strict';

// Shared signed-in shell: the same sidebar (desktop) or compact header (phone) on every page.
// Each page has <aside id="side" data-current="home|loan|safe|two-tap"> and loads this script
// right after it, so the sidebar is in place before the page content is drawn.
(function () {
  const side = document.getElementById('side');
  if (!side) return;
  const LINKS = [
    { key: 'home', href: '/', label: 'Account home' },
    { key: 'loan', href: '/new', label: 'Personal Loan' },
    { key: 'safe', href: '/safe-to-buy', label: 'Safe to Buy' },
    { key: 'two-tap', href: '/returning', label: 'Two-tap demo' },
  ];
  const current = side.dataset.current;
  side.innerHTML = `
    <div class="brand">Nymbus Demo Bank</div>
    <div class="profile">
      <div class="avatar" id="avatar" aria-hidden="true"></div>
      <div>
        <p class="who-name" id="custName" data-testid="customer-name">Loading...</p>
        <span class="badge" data-testid="verified-badge">
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10.5l4 4 8-9"/></svg>
          Verified customer
        </span>
      </div>
    </div>
    <nav class="side-links" aria-label="Account links">
      ${LINKS.map((l) => `<a href="${l.href}"${l.key === current ? ' aria-current="page"' : ''}>${l.label}</a>`).join('')}
    </nav>
    <p class="side-foot">Demo account. Use fictional details.</p>`;

  // The customer name comes from GET /api/account (the same source as the balance). No cookie.
  async function load() {
    try {
      const res = await fetch('/api/account', { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      const c = data.customer;
      document.getElementById('custName').textContent = `${c.firstName} ${c.lastName}`.trim();
      document.getElementById('avatar').textContent = ((c.firstName[0] || '') + (c.lastName[0] || '')).toUpperCase();
      return data;
    } catch (e) {
      const el = document.getElementById('custName');
      if (el.textContent === 'Loading...') el.textContent = 'Demo customer';
      throw e;
    }
  }
  window.Shell = { load };
  load().catch(() => {});
})();
