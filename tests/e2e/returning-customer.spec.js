const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ request }) => {
  await request.post('/api/test/reset');
});

const count = async (request) => (await (await request.get('/api/test/count')).json()).count;

// Counts real taps/clicks on buttons, keystrokes and input events, and application POSTs.
async function instrument(page) {
  await page.addInitScript(() => {
    window.__taps = 0;
    window.__keys = 0;
    window.__posts = 0;
    document.addEventListener('click', (e) => { if (e.target.closest('button, a')) window.__taps++; }, true);
    document.addEventListener('keydown', () => { window.__keys++; }, true);
    document.addEventListener('input', () => { window.__keys++; }, true);
    const f = window.fetch;
    window.fetch = (...a) => { if (String(a[0]).includes('/api/applications')) window.__posts++; return f(...a); };
  });
}

// Real touch tap on the mobile project, mouse click on desktop.
const tap = (locator) => (test.info().project.use.hasTouch ? locator.tap() : locator.click());

const reviewBtn = (page) => page.getByRole('button', { name: 'Review application' });
const submitBtn = (page) => page.getByRole('button', { name: 'Submit application' });

test('payment estimate: $5,000, 24 months, 12.9% APR -> $237.47', async ({ page }) => {
  await page.goto('/returning');
  await expect(page.getByTestId('monthly-payment')).toHaveText('$237.47');
  await expect(page.getByText('$5,000', { exact: true })).toBeVisible();
  await expect(page.getByText('24 months')).toBeVisible();
  await expect(page.getByText('12.9%')).toBeVisible();
  await expect(page.getByText('$699.28')).toBeVisible();
});

test('exactly two taps and zero typing from estimate to confirmation', async ({ page, request }) => {
  await instrument(page);
  await page.goto('/returning');
  await expect(page.getByTestId('monthly-payment')).toBeVisible();
  await expect(page.locator('input, textarea, select, [contenteditable]')).toHaveCount(0);

  await tap(reviewBtn(page));
  await expect(page.getByRole('heading', { name: 'Review your application' })).toBeVisible();
  await expect(page.locator('#app').getByText('Jordan Rivera')).toBeVisible();
  await expect(page.getByText('jordan.rivera@example.com')).toBeVisible();
  await expect(page.getByText('482 Maple Street, Apt 3B, Austin, TX 78701')).toBeVisible();
  await expect(page.locator('input, textarea, select, [contenteditable]')).toHaveCount(0);

  await tap(submitBtn(page));
  await expect(page.getByRole('heading', { name: 'Application received' })).toBeVisible();
  await expect(page.getByTestId('reference')).toHaveText(/^NYM-[0-9A-F]{8}$/);
  await expect(page.getByText('$237.47')).toBeVisible();

  // Confirmation copy says what the local demo really does.
  await expect(page.locator('#app')).toContainText('This is a demo. No email is sent');
  await expect(page.locator('#app')).not.toContainText('will email');
  await expect(page.locator('#app')).toContainText('Received (demo)');

  expect(await page.evaluate(() => window.__taps)).toBe(2);
  expect(await page.evaluate(() => window.__keys)).toBe(0);
  expect(await page.evaluate(() => window.__posts)).toBe(1);
  expect(await count(request)).toBe(1);
});

test('double tap on Submit creates one application', async ({ page, request }) => {
  await instrument(page);
  await page.goto('/returning');
  await tap(reviewBtn(page));
  // Two taps dispatched in the same task, before any response can arrive.
  await submitBtn(page).evaluate((b) => { b.click(); b.click(); });
  await expect(page.getByRole('heading', { name: 'Application received' })).toBeVisible();
  expect(await page.evaluate(() => window.__posts)).toBe(1);
  expect(await count(request)).toBe(1);
});

test('retry after a lost response returns the original application', async ({ page, request }) => {
  let calls = 0;
  const keys = [];
  await page.route('**/api/applications', async (route) => {
    calls++;
    keys.push(route.request().headers()['idempotency-key']);
    if (calls === 1) {
      await route.fetch(); // server creates the application
      await route.abort('failed'); // but the client never sees the answer
    } else {
      await route.continue();
    }
  });
  await page.goto('/returning');
  await tap(reviewBtn(page));
  await tap(submitBtn(page));
  await expect(page.getByRole('heading', { name: 'Application received' })).toBeVisible();
  expect(calls).toBe(2);
  expect(new Set(keys).size).toBe(1);
  expect(await count(request)).toBe(1);
});

test('tap targets are at least 44px on every screen', async ({ page }) => {
  const check = async (loc) => {
    const box = await loc.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
    const vw = page.viewportSize().width;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(vw); // fully on screen, no sideways scroll
  };
  await page.goto('/returning');
  await check(reviewBtn(page));
  await tap(reviewBtn(page));
  await check(submitBtn(page));
});

test('failed save shows an error, saves nothing, and the customer can retry', async ({ page, request }) => {
  await request.post('/api/test/fail-saves?n=3'); // first tap fails on all 3 client attempts
  await page.goto('/returning');
  await tap(reviewBtn(page));
  await tap(submitBtn(page));
  await expect(page.getByRole('alert')).toContainText('Nothing was submitted');
  await expect(page.getByRole('heading', { name: 'Application received' })).toHaveCount(0);
  await expect(submitBtn(page)).toBeEnabled();
  expect(await count(request)).toBe(0);
  expect((await (await request.get('/api/session')).json()).application).toBeNull();

  await page.reload(); // refresh after a failure: still no confirmation
  await expect(page.getByTestId('monthly-payment')).toBeVisible();

  await tap(reviewBtn(page));
  await tap(submitBtn(page)); // retry succeeds
  await expect(page.getByRole('heading', { name: 'Application received' })).toBeVisible();
  expect(await count(request)).toBe(1);
});

test('refresh and revisit show the existing confirmation, no second application', async ({ page, request }) => {
  await page.goto('/returning');
  await tap(reviewBtn(page));
  await tap(submitBtn(page));
  const ref = await page.getByTestId('reference').textContent();

  await page.reload();
  await expect(page.getByTestId('reference')).toHaveText(ref);
  await expect(page.getByRole('button')).toHaveCount(0);

  // Wipe browser storage (new key) and revisit: the server still blocks a second one.
  await page.evaluate(() => sessionStorage.clear());
  await page.goto('/returning');
  await expect(page.getByTestId('reference')).toHaveText(ref);
  await expect(reviewBtn(page)).toHaveCount(0);

  // Direct API retry with a brand new key, from the same browser session, returns the original.
  const res = await page.request.post('/api/applications', { headers: { 'Idempotency-Key': 'another-key' }, data: {} });
  const body = await res.json();
  expect(body.duplicate).toBe(true);
  expect(body.application.reference).toBe(ref);
  expect(await count(request)).toBe(1);
});
