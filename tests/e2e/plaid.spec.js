const { test, expect } = require('@playwright/test');
const { openDemoBank } = require('./helpers');
const { estimate } = require('../../lib/loan');

// The e2e server runs with NO Plaid keys. Tests of the "configured" paths stub Plaid Link's
// script and the server's /api/plaid/* answers in the browser. Live Sandbox is not run here.

test.beforeEach(async ({ request }) => {
  await request.post('/api/test/reset');
});

const count = async (request) => (await (await request.get('/api/test/count')).json()).count;
const tap = (locator) => (test.info().project.use.hasTouch ? locator.tap() : locator.click());

const LINK_SRC = '**/cdn.plaid.com/link/v2/stable/link-initialize.js';
const PROFILE = {
  firstName: 'Alberta', lastName: 'Charleson', email: 'alberta@example.com', phone: '(111) 555-3333',
  annualIncome: null,
  address: { street: '2992 Cameron Road', city: 'Malibu', state: 'CA', zip: '90265', lastUpdated: null },
};

// mode: success | cancel | error. Fake Plaid Link that ends the way the test asks.
async function stubLink(page, mode) {
  await page.route(LINK_SRC, (route) => route.fulfill({
    contentType: 'text/javascript',
    body: `window.Plaid = { create(cfg) { return { open() { setTimeout(() => {
      ${mode === 'success' ? "cfg.onSuccess('public-sandbox-test', {});" : mode === 'error' ? "cfg.onExit({ error_code: 'INTERNAL' }, {});" : 'cfg.onExit(null, {});'}
    }, 0); } }; } };`,
  }));
}
const stubLinkToken = (page, status = 200) => page.route('**/api/plaid/link-token', (route) => route.fulfill({
  status, contentType: 'application/json',
  body: JSON.stringify(status === 200 ? { status: 'ok', link_token: 'link-sandbox-test' } : { status: 'failed' }),
}));
const stubImport = (page, status = 200) => page.route('**/api/plaid/import', (route) => route.fulfill({
  status, contentType: 'application/json',
  body: JSON.stringify(status === 200 ? { status: 'success', profile: PROFILE } : { status: 'failed' }),
}));

const first = (page) => page.getByLabel('First name', { exact: true });
const email = (page) => page.getByLabel('Email');
const street = (page) => page.getByLabel('Street address');
const summary = (page) => page.locator('#details .summary');
const plaidBtn = (page) => page.getByRole('button', { name: 'Import with Plaid' });

// Quote 12,000 / 36 months, then a draft the customer has already typed.
async function draft(page) {
  await page.goto('/new');
  await page.getByLabel('Loan amount ($)').fill('12000');
  await page.getByLabel('Term').selectOption('36');
  await tap(page.getByRole('button', { name: 'Continue' }));
  await first(page).fill('Sam');
  await email(page).fill('sam@example.com');
  await street(page).fill('9 Pine Ave');
  return (await summary(page).textContent()).replace(/Edit quote/, '').trim();
}

async function expectPreserved(page, request, before) {
  await expect(first(page)).toHaveValue('Sam');
  await expect(email(page)).toHaveValue('sam@example.com');
  await expect(street(page)).toHaveValue('9 Pine Ave');
  await expect(page.getByLabel('Last name (optional)')).toHaveValue('');
  await expect(page.locator('#addrNotice')).toBeHidden();
  expect((await summary(page).textContent()).replace(/Edit quote/, '').trim()).toBe(before);
  await tap(page.locator('#details [data-edit-quote]'));
  await expect(page.getByLabel('Loan amount ($)')).toHaveValue('12000');
  await expect(page.getByLabel('Term')).toHaveValue('36');
  const pay = estimate({ amount: 12000, termMonths: 36, apr: 12.9 }).monthlyPayment;
  await expect(page.getByTestId('monthly-payment')).toHaveText(pay.toLocaleString('en-US', { style: 'currency', currency: 'USD' }));
  expect(await count(request)).toBe(0);
}

test.describe('no Plaid credentials (real server)', () => {
  test('status says disabled and the page explains it', async ({ page, request }) => {
    expect(await (await request.get('/api/plaid/status')).json()).toEqual({ enabled: false, env: 'sandbox' });
    await page.goto('/new');
    await tap(page.getByRole('button', { name: 'Continue' }));
    await expect(page.locator('#plaidNote')).toContainText('not available in this demo right now');
  });

  test('Plaid choice shows a message and keeps the draft and quote; Link script is never loaded', async ({ page, request }) => {
    let linkRequested = false;
    await page.route(LINK_SRC, (route) => { linkRequested = true; route.abort(); });
    const before = await draft(page);
    await tap(plaidBtn(page));
    await expect(page.locator('#banner')).toContainText('not available in this demo right now');
    await expect(plaidBtn(page)).toBeEnabled();
    expect(linkRequested).toBe(false);
    await expectPreserved(page, request, before);
  });

  test('manual entry and the mock import still work with no credentials', async ({ page }) => {
    await page.goto('/new');
    await tap(page.getByRole('button', { name: 'Continue' }));
    await expect(first(page)).toBeFocused();
    await openDemoBank(page);
    await tap(page.getByRole('button', { name: /^Success/ }));
    await expect(first(page)).toHaveValue('Alex');
    await expect(page.locator('#addrNotice')).toContainText('March 2019');
    await expect(page.locator('#banner')).toContainText('Imported from your demo bank');
  });

  test('Plaid is its own small button; the demo bank is a separate item in the menu, and the menu says Plaid is unavailable', async ({ page }) => {
    await page.goto('/new');
    await tap(page.getByRole('button', { name: 'Continue' }));
    for (const name of ['Import with Plaid', 'More import options']) {
      const b = page.getByRole('button', { name });
      await expect(b).toBeVisible();
      expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    await expect(page.getByRole('button', { name: 'Use demo bank' })).toBeHidden();
    await tap(page.getByRole('button', { name: 'More import options' }));
    await expect(page.getByRole('button', { name: 'More import options' })).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('button', { name: 'Use demo bank' })).toBeVisible();
    await expect(page.locator('#plaidNote')).toBeVisible();
    await expect(page.locator('#plaidNote')).toContainText('not available in this demo right now');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Use demo bank' })).toBeHidden();
  });
});

test.describe('Plaid configured (stubbed Link and server answers)', () => {
  test('success fills empty fields, keeps typed ones, flags the address, then submits', async ({ page, request }) => {
    await stubLinkToken(page);
    await stubImport(page);
    await stubLink(page, 'success');
    await draft(page);
    await tap(plaidBtn(page));

    await expect(page.locator('#banner')).toContainText('Imported from Plaid Sandbox');
    await expect(first(page)).toHaveValue('Sam'); // typed wins
    await expect(email(page)).toHaveValue('sam@example.com');
    await expect(street(page)).toHaveValue('9 Pine Ave'); // typed address wins
    await expect(page.getByLabel('Last name (optional)')).toHaveValue('Charleson');
    await expect(page.getByLabel('Phone number')).toHaveValue('(111) 555-3333');
    await expect(page.getByLabel('City')).toHaveValue('Malibu');
    await expect(page.locator('#addrNotice')).toContainText('came from your bank import');
    await expect(summary(page)).toContainText('$12,000');

    await tap(page.getByRole('button', { name: 'Review application' }));
    await expect(page.getByRole('alert').filter({ hasText: 'Enter your yearly income' })).toBeVisible();
    await page.getByLabel('Annual income before tax ($)').fill('70000');
    await page.getByLabel('State').fill('CA');
    await page.getByLabel('ZIP code').fill('90265');
    await tap(page.getByRole('button', { name: 'Review application' }));
    await expect(page.getByRole('alert').filter({ hasText: 'confirm your address is current' })).toBeVisible();
    await page.getByLabel('I have checked this address and it is current').check();
    await tap(page.getByRole('button', { name: 'Review application' }));
    await tap(page.getByRole('button', { name: 'Submit application' }));
    await expect(page.getByRole('heading', { name: 'Application received' })).toBeVisible();
    expect(await count(request)).toBe(1);
  });

  test('empty form: Plaid fills everything it knows, including the first name', async ({ page }) => {
    await stubLinkToken(page);
    await stubImport(page);
    await stubLink(page, 'success');
    await page.goto('/new');
    await tap(page.getByRole('button', { name: 'Continue' }));
    await tap(plaidBtn(page));
    await expect(first(page)).toHaveValue('Alberta');
    await expect(street(page)).toHaveValue('2992 Cameron Road');
    await expect(page.locator('#form')).toBeVisible();
  });

  test('cancel in Link keeps the draft and quote', async ({ page, request }) => {
    await stubLinkToken(page);
    await stubLink(page, 'cancel');
    const before = await draft(page);
    await tap(plaidBtn(page));
    await expect(page.locator('#banner')).toContainText('cancelled');
    await expect(plaidBtn(page)).toBeEnabled();
    await expectPreserved(page, request, before);
  });

  test('Link error keeps the draft and quote and leaves Plaid ready to retry', async ({ page, request }) => {
    await stubLinkToken(page);
    await stubLink(page, 'error');
    const before = await draft(page);
    await tap(plaidBtn(page));
    await expect(page.locator('#banner')).toContainText('Plaid problem');
    await expect(plaidBtn(page)).toBeEnabled();
    await expectPreserved(page, request, before);
  });

  test('link token failure keeps the draft and quote', async ({ page, request }) => {
    await stubLinkToken(page, 502);
    const before = await draft(page);
    await tap(plaidBtn(page));
    await expect(page.locator('#banner')).toContainText('Plaid problem');
    await expectPreserved(page, request, before);
  });

  test('exchange failure keeps the draft and quote', async ({ page, request }) => {
    await stubLinkToken(page);
    await stubImport(page, 502);
    await stubLink(page, 'success');
    const before = await draft(page);
    await tap(plaidBtn(page));
    await expect(page.locator('#banner')).toContainText('Plaid problem');
    await expectPreserved(page, request, before);
  });

  test('Link script that cannot load keeps the draft and quote', async ({ page, request }) => {
    await stubLinkToken(page);
    await page.route(LINK_SRC, (route) => route.abort());
    const before = await draft(page);
    await tap(plaidBtn(page));
    await expect(page.locator('#banner')).toContainText('Plaid problem');
    await expectPreserved(page, request, before);
  });

  test('the browser never sends or receives anything but a link token, a public token and a profile', async ({ page }) => {
    const seen = [];
    page.on('request', (r) => { if (r.url().includes('/api/plaid/')) seen.push({ url: r.url(), body: r.postData() || '' }); });
    await stubLinkToken(page);
    await stubImport(page);
    await stubLink(page, 'success');
    await page.goto('/new');
    await tap(page.getByRole('button', { name: 'Continue' }));
    await tap(plaidBtn(page));
    await expect(first(page)).toHaveValue('Alberta');
    const importCall = seen.find((s) => s.url.endsWith('/api/plaid/import'));
    expect(JSON.parse(importCall.body)).toEqual({ public_token: 'public-sandbox-test' });
    expect(seen.find((s) => s.url.endsWith('/api/plaid/link-token')).body).toBe('{}');
  });
});
