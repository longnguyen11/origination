'use strict';

// Real Plaid Link window check. SANDBOX ONLY. Needs Sandbox keys in .env (see docs/plaid-setup.md).
// Starts the app on a free local port, opens /new in Chromium, picks the Plaid import, logs in to
// Plaid's public Sandbox test bank with the public Sandbox test login, and stops at the filled form.
// It never submits the application. Output is yes/no only: no keys, tokens or imported values.
//
// Exit codes: 0 passed, 1 failed, 2 skipped (not configured).
// Set PLAID_LINK_HEADED=1 to watch the window.
const path = require('node:path');
const { chromium } = require('@playwright/test');
const { loadEnvFile, describeEnvFile } = require('../lib/env');
const { loadConfig, createPlaid } = require('../lib/plaid');
const { createStore } = require('../lib/store');
const { createServer } = require('../server');

const SANDBOX_USER = 'user_good'; // public Plaid Sandbox test login
const SANDBOX_PASS = 'pass_good';
const FIELDS = ['firstName', 'lastName', 'email', 'phone', 'street', 'city', 'state', 'zip'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const envInfo = loadEnvFile(path.join(__dirname, '..', '.env'));
  const plaid = createPlaid(loadConfig());
  if (!plaid.configured) {
    console.log(`SKIPPED: Plaid Sandbox is not configured (${plaid.reason}; ${describeEnvFile(envInfo)}).`);
    return 2;
  }

  const app = createServer({ store: createStore(null), staticDir: path.join(__dirname, '..', 'public'), plaid });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.address().port}`;
  const browser = await chromium.launch({ headless: process.env.PLAID_LINK_HEADED !== '1' });
  const checks = [];
  const check = (name, ok) => { checks.push([name, ok]); console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}`); return ok; };

  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    await page.goto(base + '/new');
    await page.getByLabel('Loan amount ($)').fill('12000');
    await page.getByLabel('Term').selectOption('36');
    const quote = async () => (await page.locator('#details .summary').first().innerText()).replace(/Edit quote/, '').replace(/\s+/g, ' ').trim();
    await page.getByRole('button', { name: 'Continue' }).click();
    const quoteBefore = await quote();
    await page.getByRole('button', { name: 'Enter details manually' }).click();
    await page.getByLabel('First name', { exact: true }).fill('Sam'); // a typed value that must survive
    await page.getByRole('button', { name: 'Import with Plaid (Sandbox)' }).click();

    await page.waitForSelector('iframe[id^="plaid-link-iframe"]', { timeout: 30000 });
    check('Plaid Link window opened', true);
    const frame = page.frameLocator('iframe[id^="plaid-link-iframe"]');
    // Plaid leaves a hidden iframe in the page after it closes, so test visibility, not presence.
    const linkOpen = async () => page.locator('iframe[id^="plaid-link-iframe"]').first().isVisible().catch(() => false);

    const seen = new Set();
    for (let i = 0; i < 40 && (await linkOpen()); i++) {
      await sleep(1500);
      const heading = ((await frame.locator('h1, h2').first().innerText({ timeout: 2500 }).catch(() => '')) || '').replace(/\s+/g, ' ').trim();
      const buttons = await frame.locator('button').evaluateAll((els) => els.filter((e) => e.offsetParent !== null).map((e) => (e.innerText || '').trim()).filter(Boolean)).catch(() => []);
      const inputs = await frame.locator('input').evaluateAll((els) => els.filter((e) => e.offsetParent !== null).map((e) => e.type)).catch(() => []);
      const click = (name) => frame.getByRole('button', { name }).first().click({ timeout: 5000 });
      try {
        if (inputs.includes('password')) {
          await frame.locator('input[type=text]:visible').first().fill(SANDBOX_USER);
          await frame.locator('input[type=password]:visible').first().fill(SANDBOX_PASS);
          await click(/^submit/i);
          seen.add('logged in with the public Sandbox test login');
        } else if (buttons.includes('Continue without phone number')) {
          await click('Continue without phone number');
          seen.add('consent screen');
        } else if (buttons.some((t) => /OAuth App2App/.test(t))) {
          await frame.getByRole('button', { name: 'First Platypus Bank', exact: true }).first().click({ timeout: 5000 });
          seen.add('chose the standard (non-OAuth) Sandbox bank');
        } else if (/select your institution/i.test(heading)) {
          const box = frame.getByPlaceholder(/search/i).first();
          if (!(await box.inputValue().catch(() => '')).includes('Platypus')) await box.fill('First Platypus Bank');
          else await frame.locator('li button, [role=listitem] button, [role=option]').first().click({ timeout: 5000 });
        } else if (buttons.includes('Finish without saving')) {
          await click('Finish without saving');
          seen.add('declined saving a Plaid profile');
        } else if (buttons.some((t) => /^(continue|get started|allow|done)$/i.test(t))) {
          await click(/^(continue|get started|allow|done)$/i);
          seen.add('accounts screen continued');
        }
      } catch { /* the screen moved on while we were clicking; look again */ }
    }
    for (const s of seen) check(`Link step: ${s}`, true);
    check('Link window closed by itself (success path)', !(await linkOpen()));

    await page.locator('#banner', { hasText: 'Imported from Plaid Sandbox' }).waitFor({ timeout: 20000 }).catch(() => {});
    check('page is back on the new customer form', await page.locator('#form').isVisible());
    check('banner says the import came from Plaid Sandbox', /Imported from Plaid Sandbox/.test((await page.locator('#banner').textContent()) || ''));
    const filled = {};
    for (const f of FIELDS) filled[f] = ((await page.locator('#' + f).inputValue().catch(() => '')) || '').length > 0;
    for (const f of FIELDS) check(`field "${f}" is filled`, filled[f]);
    check('typed First name was kept', (await page.locator('#firstName').inputValue()) === 'Sam');
    check('address needs checking notice is shown', await page.locator('#addrNotice').isVisible());
    check('loan amount, term and payment are unchanged', (await quote()) === quoteBefore);
    check('stopped at the form (application not submitted)', await page.locator('#done').isHidden());
  } catch (e) {
    check(`unexpected error: ${String(e.message).split('\n')[0].slice(0, 120)}`, false);
  } finally {
    await browser.close();
    app.close();
  }
  const failed = checks.filter(([, ok]) => !ok).length;
  console.log(failed ? `LINK CHECK FAILED (${failed} failed)` : 'LINK CHECK OK');
  return failed ? 1 : 0;
}

main().then((code) => process.exit(code), () => { console.log('LINK CHECK FAILED'); process.exit(1); });
