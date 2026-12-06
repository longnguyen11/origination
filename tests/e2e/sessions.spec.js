const { test, expect } = require('@playwright/test');

// Every Playwright test starts with a fresh browser context, so a fresh cookie jar.
// These tests open a SECOND context in the same project (desktop or mobile) to act as another visitor.

test.beforeEach(async ({ request }) => {
  await request.post('/api/test/reset');
});

const count = async (request) => (await (await request.get('/api/test/count')).json()).count;
const tap = (locator) => (test.info().project.use.hasTouch ? locator.tap() : locator.click());

// A new visitor with the same device settings as this project (desktop 1280px or Pixel 7 touch).
async function newVisitor(browser) {
  const u = test.info().project.use;
  const ctx = await browser.newContext({
    baseURL: u.baseURL || 'http://127.0.0.1:3100',
    viewport: u.viewport, userAgent: u.userAgent, deviceScaleFactor: u.deviceScaleFactor,
    isMobile: u.isMobile, hasTouch: u.hasTouch,
  });
  return { ctx, page: await ctx.newPage() };
}

// Counts taps, keystrokes and application POSTs, as in the returning-customer tests.
async function instrument(page) {
  await page.addInitScript(() => {
    window.__taps = 0; window.__keys = 0; window.__posts = 0;
    document.addEventListener('click', (e) => { if (e.target.closest('button, a')) window.__taps++; }, true);
    document.addEventListener('keydown', () => { window.__keys++; }, true);
    document.addEventListener('input', () => { window.__keys++; }, true);
    const f = window.fetch;
    window.fetch = (...a) => { if (String(a[0]).includes('/api/applications')) window.__posts++; return f(...a); };
  });
}

async function applyReturning(page) {
  await page.goto('/');
  await expect(page.getByTestId('monthly-payment')).toHaveText('$237.47');
  await tap(page.getByRole('button', { name: 'Review application' }));
  await tap(page.getByRole('button', { name: 'Submit application' }));
  await expect(page.getByRole('heading', { name: 'Application received' })).toBeVisible();
  return page.getByTestId('reference').textContent();
}

async function sidCookie(ctx) {
  return (await ctx.cookies()).find((c) => c.name === 'sid');
}

// New customer: mock bank success, then the details the mock leaves out.
async function applyNewWithMock(page) {
  await page.goto('/new');
  await tap(page.getByRole('button', { name: 'Continue' }));
  await tap(page.getByRole('button', { name: 'Import from my bank (mock)' }));
  await tap(page.getByRole('button', { name: /^Success/ }));
  await expect(page.getByLabel('First name', { exact: true })).toHaveValue('Alex');
  await page.getByLabel('Phone number').fill('(512) 555-0142');
  await page.getByLabel('I have checked this address and it is current').check();
  await tap(page.getByRole('button', { name: 'Review application' }));
  await tap(page.getByRole('button', { name: 'Submit application' }));
  await expect(page.getByRole('heading', { name: 'Application received' })).toBeVisible();
  return page.getByTestId('reference').textContent();
}

test('a fresh visitor sees the returning estimate after another session submitted, and gets two taps too', async ({ page, browser, request }) => {
  const refA = await applyReturning(page);
  expect(await count(request)).toBe(1);

  const B = await newVisitor(browser);
  try {
    if (test.info().project.use.hasTouch) {
      expect(await B.page.evaluate(() => navigator.maxTouchPoints)).toBeGreaterThan(0); // a real mobile visitor
    }
    await instrument(B.page);
    await B.page.goto('/');
    await expect(B.page.getByTestId('monthly-payment')).toHaveText('$237.47');
    await expect(B.page.getByRole('heading', { name: 'Application received' })).toHaveCount(0);
    await expect(B.page.getByText(refA)).toHaveCount(0);

    await tap(B.page.getByRole('button', { name: 'Review application' }));
    await tap(B.page.getByRole('button', { name: 'Submit application' }));
    await expect(B.page.getByRole('heading', { name: 'Application received' })).toBeVisible();
    const refB = await B.page.getByTestId('reference').textContent();
    expect(refB).not.toBe(refA);
    expect(await B.page.evaluate(() => window.__taps)).toBe(2);
    expect(await B.page.evaluate(() => window.__keys)).toBe(0);
    expect(await B.page.evaluate(() => window.__posts)).toBe(1);
    expect(await count(request)).toBe(2);

    // Each refresh shows only that visitor's own confirmation.
    await page.reload();
    await expect(page.getByTestId('reference')).toHaveText(refA);
    await B.page.reload();
    await expect(B.page.getByTestId('reference')).toHaveText(refB);
    expect((await sidCookie(page.context())).value).not.toBe((await sidCookie(B.ctx)).value);
  } finally { await B.ctx.close(); }
});

test('the same visitor keeps their confirmation across refresh, a new tab, cleared storage and API retries', async ({ page, request }) => {
  const ref = await applyReturning(page);
  await page.reload();
  await expect(page.getByTestId('reference')).toHaveText(ref);

  const tab = await page.context().newPage();
  await tab.goto('/');
  await expect(tab.getByTestId('reference')).toHaveText(ref);
  await tab.evaluate(() => sessionStorage.clear());
  await tab.reload();
  await expect(tab.getByTestId('reference')).toHaveText(ref);

  for (const key of ['retry-same-session', 'another-new-key']) {
    const res = await page.request.post('/api/applications', { headers: { 'Idempotency-Key': key }, data: {} });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.duplicate).toBe(true);
    expect(body.application.reference).toBe(ref);
  }
  expect(await count(request)).toBe(1);
});

test('the session cookie is opaque, HttpOnly, SameSite=Lax and lasts a day; JavaScript cannot read it', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('monthly-payment')).toBeVisible();
  const sid = await sidCookie(page.context());
  expect(sid).toBeTruthy();
  expect(sid.value).toMatch(/^[A-Za-z0-9_-]{32}\.[A-Za-z0-9_-]{43}$/);
  expect(sid.httpOnly).toBe(true);
  expect(sid.sameSite).toBe('Lax');
  expect(sid.secure).toBe(false); // plain http on 127.0.0.1; Secure is added over https
  expect(sid.path).toBe('/');
  const hours = (sid.expires - Date.now() / 1000) / 3600;
  expect(hours).toBeGreaterThan(23);
  expect(hours).toBeLessThanOrEqual(24.1);
  expect(await page.evaluate(() => document.cookie)).not.toContain('sid=');
  expect(sid.value.toLowerCase()).not.toContain('jordan');
});

test('cleared cookies make a new visitor who sees the estimate again', async ({ page }) => {
  await applyReturning(page);
  await page.context().clearCookies();
  await page.reload();
  await expect(page.getByTestId('monthly-payment')).toHaveText('$237.47');
  await expect(page.getByRole('heading', { name: 'Application received' })).toHaveCount(0);
});

test('a visitor who starts directly at /new holds a session before the first application POST', async ({ browser, request }) => {
  const V = await newVisitor(browser);
  try {
    const sent = [];
    V.page.on('request', (r) => { if (r.url().endsWith('/api/new-applications')) sent.push(r); });
    await V.page.goto('/new');
    // The cookie arrives on page load, long before any submit.
    await expect.poll(async () => !!(await sidCookie(V.ctx))).toBe(true);
    const sidBefore = (await sidCookie(V.ctx)).value;
    expect(sent).toHaveLength(0);

    await applyNewWithMock(V.page);
    expect(sent).toHaveLength(1);
    expect(await sent[0].headerValue('cookie')).toContain(`sid=${sidBefore}`);
    expect((await sent[0].response()).status()).toBe(201);
    expect((await sidCookie(V.ctx)).value).toBe(sidBefore);
    expect(await count(request)).toBe(1);
  } finally { await V.ctx.close(); }
});

test('direct /new visit, lost response: the retry uses the same session and key and returns the original', async ({ browser, request }) => {
  const V = await newVisitor(browser);
  try {
    const seen = [];
    let calls = 0;
    await V.page.route('**/api/new-applications', async (route) => {
      calls++;
      const h = route.request().headers();
      seen.push({ key: h['idempotency-key'], cookie: h.cookie || '' });
      if (calls === 1) {
        const r = await route.fetch(); // the server saves the application
        expect(r.status()).toBe(201);
        await route.abort('failed'); // but the browser never sees the reply
      } else {
        await route.continue();
      }
    });
    await V.page.goto('/new');
    await expect.poll(async () => !!(await sidCookie(V.ctx))).toBe(true);
    const ref = await applyNewWithMock(V.page);
    expect(calls).toBe(2);
    expect(seen[0].key).toBe(seen[1].key);
    expect(seen[0].cookie).toContain('sid=');
    expect(seen[1].cookie).toBe(seen[0].cookie);
    expect(await count(request)).toBe(1);
    await V.page.reload();
    await expect(V.page.getByTestId('reference')).toHaveText(ref);
  } finally { await V.ctx.close(); }
});

test('cookie lost before submit on /new: the server saves nothing (428), the page retries with the same key', async ({ page, request }) => {
  const statuses = [];
  const keys = [];
  page.on('response', (r) => {
    if (r.url().endsWith('/api/new-applications')) { statuses.push(r.status()); keys.push(r.request().headers()['idempotency-key']); }
  });
  await page.goto('/new');
  await expect.poll(async () => !!(await sidCookie(page.context()))).toBe(true);
  await tap(page.getByRole('button', { name: 'Continue' }));
  await tap(page.getByRole('button', { name: 'Import from my bank (mock)' }));
  await tap(page.getByRole('button', { name: /^Success/ }));
  await page.getByLabel('Phone number').fill('(512) 555-0142');
  await page.getByLabel('I have checked this address and it is current').check();
  await tap(page.getByRole('button', { name: 'Review application' }));
  await page.context().clearCookies(); // the browser drops the cookie just before submit
  await tap(page.getByRole('button', { name: 'Submit application' }));
  await expect(page.getByRole('heading', { name: 'Application received' })).toBeVisible();
  expect(statuses[0]).toBe(428);
  expect(statuses[statuses.length - 1]).toBe(201);
  expect(new Set(keys).size).toBe(1);
  expect(await count(request)).toBe(1);
});

test('two visitors using the same mock details each get their own application', async ({ page, browser, request }) => {
  const refA = await applyNewWithMock(page);
  const B = await newVisitor(browser);
  try {
    const refB = await applyNewWithMock(B.page);
    expect(refB).not.toBe(refA);
    expect(await count(request)).toBe(2);
    await B.page.reload();
    await expect(B.page.getByTestId('reference')).toHaveText(refB);
  } finally { await B.ctx.close(); }
});

test('the shared demo account is the same for every visitor', async ({ page, browser }) => {
  await page.goto('/safe-to-buy');
  await expect(page.getByTestId('balance')).toHaveText('$7,000');
  const B = await newVisitor(browser);
  try {
    await B.page.goto('/safe-to-buy');
    await expect(B.page.getByTestId('balance')).toHaveText('$7,000');
    expect(await sidCookie(B.ctx)).toBeUndefined(); // Safe to Buy needs no session
  } finally { await B.ctx.close(); }
});
