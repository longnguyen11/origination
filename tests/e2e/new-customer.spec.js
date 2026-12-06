const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const { estimate } = require('../../lib/loan');

const DATA_FILE = 'test-results/e2e-applications.json';

test.beforeEach(async ({ request }) => {
  await request.post('/api/test/reset');
});

const count = async (request) => (await (await request.get('/api/test/count')).json()).count;
const tap = (locator) => (test.info().project.use.hasTouch ? locator.tap() : locator.click());

async function toDetails(page, { amount, term } = {}) {
  await page.goto('/new');
  if (amount) await page.getByLabel('Loan amount ($)').fill(String(amount));
  if (term) await page.getByLabel('Term').selectOption(String(term));
  await tap(page.getByRole('button', { name: 'Continue' }));
  await expect(page.getByRole('heading', { name: 'Your details' })).toBeVisible();
}

const first = (page) => page.getByLabel('First name', { exact: true });
const last = (page) => page.getByLabel('Last name (optional)');
const email = (page) => page.getByLabel('Email');
const phone = (page) => page.getByLabel('Phone number');
const street = (page) => page.getByLabel('Street address');
const summary = (page) => page.locator('#details .summary');

async function inViewport(page, locator) {
  const box = await locator.boundingBox();
  const vp = page.viewportSize();
  expect(box).not.toBeNull();
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
}

async function fillRest(page) {
  await email(page).fill('sam@example.com');
  await phone(page).fill('(512) 555-0100');
  await street(page).fill('1 Main St');
  await page.getByLabel('City').fill('Austin');
  await page.getByLabel('State').fill('TX');
  await page.getByLabel('ZIP code').fill('78701');
  await page.getByLabel('Annual income before tax ($)').fill('60000');
}

test('amount and term are editable and the estimate follows', async ({ page }) => {
  await page.goto('/new');
  await expect(page.getByTestId('monthly-payment')).toHaveText('$237.47');
  await page.getByLabel('Loan amount ($)').fill('12000');
  await page.getByLabel('Term').selectOption('36');
  const q = estimate({ amount: 12000, termMonths: 36, apr: 12.9 });
  await expect(page.getByTestId('monthly-payment')).toHaveText(
    q.monthlyPayment.toLocaleString('en-US', { style: 'currency', currency: 'USD' }));
  await page.getByLabel('Loan amount ($)').fill('500');
  await expect(page.getByRole('alert').filter({ hasText: 'whole dollar amount' })).toBeVisible();
  await expect(page.getByTestId('monthly-payment')).toHaveText('--');
  await tap(page.getByRole('button', { name: 'Continue' }));
  await expect(page.getByRole('heading', { name: 'Get your personal loan estimate' })).toBeVisible();
});

test('picking manual entry focuses First name and scrolls it into view', async ({ page }) => {
  await toDetails(page);
  await expect(page.locator('#form')).toBeHidden();
  await tap(page.getByRole('button', { name: 'Enter details manually' }));
  await expect(first(page)).toBeFocused();
  await expect.poll(async () => {
    const box = await first(page).boundingBox();
    const vp = page.viewportSize();
    return box && box.y >= 0 && box.y + box.height <= vp.height;
  }).toBe(true);
  await inViewport(page, first(page));
  await expect(page.getByText('Last name (optional)')).toBeVisible();
});

test('manual entry with no last name can be reviewed and submitted', async ({ page, request }) => {
  await toDetails(page, { amount: 8000, term: 36 });
  await tap(page.getByRole('button', { name: 'Enter details manually' }));
  await first(page).fill('Cher');
  await fillRest(page);
  await tap(page.getByRole('button', { name: 'Review application' }));
  await expect(page.getByRole('heading', { name: 'Review your application' })).toBeVisible();
  await expect(page.locator('#reviewList')).toContainText('Cher');
  await expect(page.locator('#reviewList')).toContainText('$8,000');
  await tap(page.getByRole('button', { name: 'Submit application' }));
  await expect(page.getByRole('heading', { name: 'Application received' })).toBeVisible();
  await expect(page.getByTestId('reference')).toHaveText(/^NYM-[0-9A-F]{8}$/);
  await expect(page.locator('#doneNote')).toContainText('This is a demo. No email is sent');
  await expect(page.locator('#done')).not.toContainText('will email');
  expect(await count(request)).toBe(1);
  const apps = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  expect(apps[0].offer.amount).toBe(8000);
  expect(apps[0].offer.termMonths).toBe(36);
  expect(apps[0].applicant.lastName).toBe('');
});

test('empty form shows errors and focuses the first problem', async ({ page }) => {
  await toDetails(page);
  await tap(page.getByRole('button', { name: 'Enter details manually' }));
  await tap(page.getByRole('button', { name: 'Review application' }));
  await expect(page.getByRole('alert').filter({ hasText: 'Enter your first name.' })).toBeVisible();
  await expect(first(page)).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Review your application' })).toBeHidden();
});

test('mock bank success: stale address flagged, no phone, typed values kept, then correct and submit', async ({ page, request }) => {
  await toDetails(page, { amount: 12000, term: 36 });
  await tap(page.getByRole('button', { name: 'Enter details manually' }));
  await first(page).fill('Sam'); // typed before the import
  await email(page).fill('sam@example.com');

  await tap(page.getByRole('button', { name: 'Import from my bank (mock)' }));
  await tap(page.getByRole('button', { name: /^Success/ }));

  await expect(first(page)).toHaveValue('Sam'); // typed value kept
  await expect(email(page)).toHaveValue('sam@example.com');
  await expect(last(page)).toHaveValue('Morgan'); // empty field filled
  await expect(street(page)).toHaveValue('17 Old Mill Road'); // stale address
  await expect(page.getByLabel('City')).toHaveValue('Springfield');
  await expect(phone(page)).toHaveValue(''); // no phone from the bank
  await expect(page.locator('#addrNotice')).toContainText('Please check this address');
  await expect(page.locator('#addrNotice')).toContainText('March 2019');
  await expect(page.locator('#phoneNote')).toBeVisible();
  await expect(phone(page)).toBeFocused();
  await expect(summary(page)).toContainText('$12,000');

  // Cannot continue without a phone number or an address confirmation.
  await tap(page.getByRole('button', { name: 'Review application' }));
  await expect(page.getByRole('alert').filter({ hasText: 'Enter a 10 digit phone number.' })).toBeVisible();
  await phone(page).fill('512-555-0142');
  await tap(page.getByRole('button', { name: 'Review application' }));
  await expect(page.getByRole('alert').filter({ hasText: 'confirm your address is current' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Review your application' })).toBeHidden();

  // Correct the address and confirm it.
  await street(page).fill('482 Maple Street');
  await page.getByLabel('City').fill('Austin');
  await page.getByLabel('State').fill('TX');
  await page.getByLabel('ZIP code').fill('78701');
  await page.getByLabel('I have checked this address and it is current').check();
  await tap(page.getByRole('button', { name: 'Review application' }));
  await expect(page.locator('#reviewList')).toContainText('Sam Morgan');
  await expect(page.locator('#reviewList')).toContainText('482 Maple Street, Austin, TX 78701');
  await expect(page.locator('#reviewList')).toContainText('512-555-0142');
  await tap(page.getByRole('button', { name: 'Submit application' }));
  await expect(page.getByRole('heading', { name: 'Application received' })).toBeVisible();

  const apps = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  expect(apps).toHaveLength(1);
  expect(apps[0].applicant.address).toBe('482 Maple Street, Austin, TX 78701');
  expect(apps[0].applicant.phone).toBe('512-555-0142');
  expect(apps[0].offer.amount).toBe(12000);
  expect(await count(request)).toBe(1);
});

for (const [name, button, message] of [
  ['cancel', /^Cancel/, 'Bank import cancelled'],
  ['failure', /^Failure/, 'mock failure'],
]) {
  test(`mock bank ${name} keeps typed values, amount, term and estimate`, async ({ page, request }) => {
    await toDetails(page, { amount: 12000, term: 36 });
    const before = (await summary(page).textContent()).replace(/Edit quote/, '').trim();
    const payment = estimate({ amount: 12000, termMonths: 36, apr: 12.9 }).monthlyPayment;
    expect(before).toContain('$12,000');
    expect(before).toContain('36 months');

    await tap(page.getByRole('button', { name: 'Enter details manually' }));
    await first(page).fill('Sam');
    await last(page).fill('Lee');
    await email(page).fill('sam@example.com');
    await street(page).fill('9 Pine Ave');

    await tap(page.getByRole('button', { name: 'Import from my bank (mock)' }));
    await tap(page.getByRole('button', { name: button }));
    await expect(page.locator('#banner')).toContainText(message);
    await expect(page.locator('#bankPanel')).toBeHidden();

    // Everything typed is still there, and nothing imported leaked in.
    await expect(first(page)).toHaveValue('Sam');
    await expect(last(page)).toHaveValue('Lee');
    await expect(email(page)).toHaveValue('sam@example.com');
    await expect(street(page)).toHaveValue('9 Pine Ave');
    await expect(page.locator('#addrNotice')).toBeHidden();

    // Quote preserved on the summary and in the quote inputs.
    expect((await summary(page).textContent()).replace(/Edit quote/, '').trim()).toBe(before);
    await tap(page.locator('#details [data-edit-quote]'));
    await expect(page.getByLabel('Loan amount ($)')).toHaveValue('12000');
    await expect(page.getByLabel('Term')).toHaveValue('36');
    await expect(page.getByTestId('monthly-payment')).toHaveText(
      payment.toLocaleString('en-US', { style: 'currency', currency: 'USD' }));
    expect(await count(request)).toBe(0);
  });
}

test('after a mock failure the customer can try the import again and succeed', async ({ page }) => {
  await toDetails(page);
  await tap(page.getByRole('button', { name: 'Import from my bank (mock)' }));
  await tap(page.getByRole('button', { name: /^Failure/ }));
  await expect(page.locator('#banner')).toContainText('mock failure');
  await tap(page.getByRole('button', { name: 'Import from my bank (mock)' }));
  await tap(page.getByRole('button', { name: /^Success/ }));
  await expect(first(page)).toHaveValue('Alex');
  await expect(page.locator('#addrNotice')).toBeVisible();
});

test('edit details from review keeps every value', async ({ page }) => {
  await toDetails(page);
  await tap(page.getByRole('button', { name: 'Enter details manually' }));
  await first(page).fill('Sam');
  await fillRest(page);
  await tap(page.getByRole('button', { name: 'Review application' }));
  await tap(page.getByRole('button', { name: 'Edit details' }));
  await expect(first(page)).toHaveValue('Sam');
  await expect(street(page)).toHaveValue('1 Main St');
});

test('double tap on submit and a refresh create only one new application', async ({ page, request }) => {
  await toDetails(page);
  await tap(page.getByRole('button', { name: 'Enter details manually' }));
  await first(page).fill('Sam');
  await fillRest(page);
  await tap(page.getByRole('button', { name: 'Review application' }));
  await page.getByRole('button', { name: 'Submit application' }).evaluate((b) => { b.click(); b.click(); });
  await expect(page.getByRole('heading', { name: 'Application received' })).toBeVisible();
  const ref = await page.getByTestId('reference').textContent();
  expect(await count(request)).toBe(1);
  await page.reload();
  await expect(page.getByTestId('reference')).toHaveText(ref);
  expect(await count(request)).toBe(1);
});

test('failed save for a new customer: error, nothing saved, retry works', async ({ page, request }) => {
  await request.post('/api/test/fail-saves?n=3');
  await toDetails(page);
  await tap(page.getByRole('button', { name: 'Enter details manually' }));
  await first(page).fill('Sam');
  await fillRest(page);
  await tap(page.getByRole('button', { name: 'Review application' }));
  await tap(page.getByRole('button', { name: 'Submit application' }));
  await expect(page.locator('#submitErr')).toContainText('Nothing was submitted');
  await expect(page.getByRole('heading', { name: 'Application received' })).toBeHidden();
  expect(await count(request)).toBe(0);
  await tap(page.getByRole('button', { name: 'Submit application' }));
  await expect(page.getByRole('heading', { name: 'Application received' })).toBeVisible();
  expect(await count(request)).toBe(1);
});

test('server rejects invalid new applications and serves mock outcomes', async ({ request }) => {
  await request.get('/api/session'); // the API client takes its session cookie first, as the page does
  const bad = await request.post('/api/new-applications', { data: { amount: 5000, termMonths: 24, applicant: { firstName: '' } } });
  expect(bad.status()).toBe(400);
  expect(Object.keys((await bad.json()).errors)).toEqual(expect.arrayContaining(['firstName', 'email', 'phone']));
  expect(await count(request)).toBe(0);

  const ok = await (await request.post('/api/mock-bank/import', { data: { scenario: 'success' } })).json();
  expect(ok.profile.phone).toBeNull();
  expect((await request.post('/api/mock-bank/import', { data: { scenario: 'fail' } })).status()).toBe(502);
  expect((await (await request.post('/api/mock-bank/import', { data: { scenario: 'cancel' } })).json()).status).toBe('cancelled');
});

test('new customer inputs and buttons are at least 44px tall', async ({ page }) => {
  await page.goto('/new');
  for (const l of [page.getByLabel('Loan amount ($)'), page.getByLabel('Term'), page.getByRole('button', { name: 'Continue' })]) {
    expect((await l.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
  await tap(page.getByRole('button', { name: 'Continue' }));
  await tap(page.getByRole('button', { name: 'Enter details manually' }));
  for (const l of [first(page), last(page), email(page), phone(page), street(page), page.getByRole('button', { name: 'Review application' }),
    page.getByRole('button', { name: 'Import from my bank (mock)' })]) {
    expect((await l.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
});
