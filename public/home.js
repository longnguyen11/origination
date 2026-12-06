'use strict';

(function () {
  const $ = (id) => document.getElementById(id);
  const money = (n) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 0 });

  // Same source as Safe to Buy: GET /api/account (shell.js reads it for the name). Sets no cookie.
  async function load() {
    $('loadErr').hidden = true;
    try {
      const { account } = await window.Shell.load();
      $('balance').textContent = money(account.balance);
      $('acctName').textContent = account.name;
    } catch {
      $('balance').textContent = '--';
      $('loadErr').hidden = false;
    }
  }
  $('retry').addEventListener('click', load);
  load();
})();
