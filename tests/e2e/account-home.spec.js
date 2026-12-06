const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ request }) => {
  await request.post('/api/test/reset');
});

const tap = (locator) => (test.info().project.use.hasTouch ? locator.tap() : locator.click());
const isMobile = () => test.info().project.name === 'mobile';
const noSideScroll = async (page) => {
  const m = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, w: window.innerWidth }));
  expect(m.s).toBeLessThanOrEqual(m.w);
};

test('home shows the customer, a verified badge, the $7,000 balance and three working quick actions', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('customer-name')).toHaveText('Jordan Rivera');
  await expect(page.getByTestId('verified-badge')).toContainText('Verified customer');
  await expect(page.getByTestId('home-balance')).toHaveText('$7,000');
  const boxes = [];
  for (const id of ['action-loan', 'action-safe', 'action-two-tap']) {
    const a = page.getByTestId(id);
    await expect(a).toBeVisible();
    expect((await a.boundingBox()).height).toBeGreaterThanOrEqual(44);
    boxes.push(await a.boundingBox());
  }
  if (isMobile()) {
    // full-width, stacked
    expect(boxes[0].y).toBeLessThan(boxes[1].y);
    expect(boxes[1].y).toBeLessThan(boxes[2].y);
    expect(Math.abs(boxes[0].width - boxes[2].width)).toBeLessThan(2);
  } else {
    // three in one row
    expect(new Set(boxes.map((b) => Math.round(b.y))).size).toBe(1);
  }
});

test('every home link goes somewhere that works', async ({ page, request }) => {
  await page.goto('/');
  const hrefs = await page.locator('a:visible').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  expect(hrefs.length).toBeGreaterThanOrEqual(7);
  for (const h of new Set(hrefs)) {
    const res = await request.get(h);
    expect(res.status(), h).toBe(200);
  }
  expect(new Set(hrefs)).toEqual(new Set(['/', '/new', '/safe-to-buy', '/returning']));
});

test('desktop shows the sidebar; mobile shows a compact header with links below the actions', async ({ page }) => {
  await page.goto('/');
  const side = await page.locator('.side').boundingBox();
  const vw = page.viewportSize().width;
  if (isMobile()) {
    expect(side.width).toBeGreaterThan(vw - 2); // full width
    expect(side.height).toBeLessThan(160); // compact
    await expect(page.locator('.side-links')).toBeHidden();
    const links = await page.getByRole('navigation', { name: 'Account links (phone)' }).boundingBox();
    const last = await page.getByTestId('action-two-tap').boundingBox();
    expect(links.y).toBeGreaterThan(last.y + last.height - 1);
  } else {
    expect(side.x).toBe(0);
    expect(side.width).toBeGreaterThan(200);
    expect(side.width).toBeLessThan(400);
    expect(side.height).toBeGreaterThanOrEqual(page.viewportSize().height - 1); // full height
    await expect(page.getByRole('navigation', { name: 'Account links' })).toBeVisible();
    await expect(page.locator('.links-card')).toBeHidden();
  }
});

test('home uses the same balance as Safe to Buy', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('home-balance')).toHaveText('$7,000');
  await tap(page.getByTestId('action-safe'));
  await expect(page).toHaveURL(/\/safe-to-buy$/);
  await expect(page.getByTestId('balance')).toHaveText('$7,000');
});

test('Personal Loan opens the new customer flow with First name ready', async ({ page }) => {
  await page.goto('/');
  await tap(page.getByTestId('action-loan'));
  await expect(page).toHaveURL(/\/new$/);
  await expect(page.getByRole('heading', { name: 'Get your personal loan estimate' })).toBeVisible();
});

test('Two-tap demo card opens the estimate, then review and submit is exactly two taps with zero typing', async ({ page }) => {
  await page.goto('/');
  await tap(page.getByTestId('action-two-tap'));
  await expect(page).toHaveURL(/\/returning$/);
  await expect(page.getByTestId('monthly-payment')).toHaveText('$237.47');
  await page.evaluate(() => {
    window.__taps = 0; window.__keys = 0;
    document.addEventListener('click', (e) => { if (e.target.closest('button, a')) window.__taps++; }, true);
    document.addEventListener('keydown', () => { window.__keys++; }, true);
    document.addEventListener('input', () => { window.__keys++; }, true);
  });
  await tap(page.getByRole('button', { name: 'Review application' }));
  await tap(page.getByRole('button', { name: 'Submit application' }));
  await expect(page.getByTestId('reference')).toHaveText(/^NYM-[0-9A-F]{8}$/);
  expect(await page.evaluate(() => [window.__taps, window.__keys])).toEqual([2, 0]);
  await expect(page.locator('.success')).toBeVisible();
});

test('loan and Safe to Buy pages have an indigo title area and a working Account back link', async ({ page }) => {
  for (const url of ['/returning', '/new', '/safe-to-buy']) {
    await page.goto(url);
    const back = page.getByRole('link', { name: 'Account' });
    await expect(back).toBeVisible();
    expect((await back.boundingBox()).height).toBeGreaterThanOrEqual(44);
    const bg = await page.locator('.hero').evaluate((e) => getComputedStyle(e).backgroundImage);
    expect(bg).toContain('gradient');
    await tap(back);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId('customer-name')).toHaveText('Jordan Rivera');
  }
});

test('keyboard: the back link and home cards show a focus ring', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('action-loan').focus();
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('action-safe')).toBeFocused();
  const outline = await page.getByTestId('action-safe').evaluate((e) => getComputedStyle(e).outlineStyle);
  expect(outline).not.toBe('none');
  await page.goto('/safe-to-buy');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Account' })).toBeFocused();
  expect(await page.getByRole('link', { name: 'Account' }).evaluate((e) => getComputedStyle(e).outlineStyle)).not.toBe('none');
});

test('home still has links when the balance cannot load, and Try again recovers', async ({ page }) => {
  let fail = true;
  await page.route('**/api/account', (route) => (fail ? route.fulfill({ status: 500, body: '{}' }) : route.continue()));
  await page.goto('/');
  await expect(page.getByRole('alert').filter({ hasText: 'could not load your balance' })).toBeVisible();
  await expect(page.getByTestId('action-safe')).toBeVisible();
  fail = false;
  await tap(page.getByRole('button', { name: 'Try again' }));
  await expect(page.getByTestId('home-balance')).toHaveText('$7,000');
  await expect(page.getByTestId('customer-name')).toHaveText('Jordan Rivera');
});

test('no sideways scroll at 320px on home, loan, review, confirmation and Safe to Buy', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await expect(page.getByTestId('home-balance')).toHaveText('$7,000');
  await noSideScroll(page);
  // nothing in the links list wraps to two lines
  for (const a of await page.locator('.links-card a').all()) expect((await a.boundingBox()).height).toBeLessThan(60);
  await page.goto('/returning');
  await expect(page.getByTestId('monthly-payment')).toBeVisible();
  await noSideScroll(page);
  await page.getByRole('button', { name: 'Review application' }).click();
  await expect(page.getByRole('button', { name: 'Submit application' })).toBeVisible();
  await noSideScroll(page);
  await page.getByRole('button', { name: 'Submit application' }).click();
  await expect(page.getByTestId('reference')).toBeVisible();
  await noSideScroll(page);
  await page.goto('/new');
  await noSideScroll(page);
  await page.goto('/safe-to-buy');
  await expect(page.getByTestId('balance')).toHaveText('$7,000');
  await noSideScroll(page);
  // the 10/25/50 year buttons stay on one row
  const ys = [];
  for (const y of [10, 25, 50]) ys.push(Math.round((await page.getByRole('button', { name: `${y} years` }).boundingBox()).y));
  expect(new Set(ys).size).toBe(1);
});

test('loan layout: terms beside the payment on desktop, payment first in one column on phones', async ({ page }) => {
  await page.goto('/returning');
  const terms = await page.locator('.terms').boundingBox();
  const pay = await page.locator('.pay').boundingBox();
  const btn = await page.getByRole('button', { name: 'Review application' }).boundingBox();
  if (isMobile()) {
    expect(pay.y).toBeLessThan(terms.y);
    expect(btn.y + btn.height).toBeLessThan(page.viewportSize().height); // button visible without scrolling
  } else {
    expect(Math.abs(terms.y - pay.y)).toBeLessThan(2);
    expect(pay.x).toBeGreaterThan(terms.x + terms.width - 1);
  }
  await tap(page.getByRole('button', { name: 'Review application' }));
  const ap = await page.locator('.terms').boundingBox();
  const ls = await page.locator('.loansum').boundingBox();
  if (isMobile()) expect(ls.y).toBeGreaterThan(ap.y + ap.height - 1);
  else expect(ls.x).toBeGreaterThan(ap.x + ap.width - 1);
  await expect(page.getByRole('heading', { name: 'Applicant details' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Loan summary' })).toBeVisible();
});

test('success state is green and shows the reference', async ({ page }) => {
  await page.goto('/returning');
  await tap(page.getByRole('button', { name: 'Review application' }));
  await tap(page.getByRole('button', { name: 'Submit application' }));
  await expect(page.getByTestId('reference')).toHaveText(/^NYM-/);
  const rgb = await page.locator('.success').evaluate((e) => getComputedStyle(e).borderTopColor);
  const [r, g, b] = rgb.match(/\d+/g).map(Number);
  expect(g).toBeGreaterThan(r);
  expect(g).toBeGreaterThan(b);
});

test('Safe to Buy layout: controls and breakdown left, chart right on desktop; stacked on mobile', async ({ page }) => {
  await page.goto('/safe-to-buy');
  await expect(page.getByTestId('balance')).toHaveText('$7,000');
  const c = await page.locator('.stb-controls').boundingBox();
  const ch = await page.locator('.stb-chart').boundingBox();
  const br = await page.locator('.stb-breakdown').boundingBox();
  const as = await page.locator('.stb-assume').boundingBox();
  if (isMobile()) {
    expect(c.y + c.height).toBeLessThanOrEqual(ch.y + 1);
    expect(ch.y + ch.height).toBeLessThanOrEqual(br.y + 1);
    expect(br.y + br.height).toBeLessThanOrEqual(as.y + 1);
  } else {
    expect(ch.x).toBeGreaterThan(c.x + c.width - 1);
    expect(Math.abs(br.x - c.x)).toBeLessThan(2);
    expect(br.y).toBeGreaterThan(c.y);
    expect(as.y).toBeGreaterThan(Math.max(br.y + br.height, ch.y + ch.height) - 2);
  }
  // both chart lines are still there and distinct
  await expect(page.getByTestId('line-cash')).toHaveAttribute('stroke', '#0b5cff');
  await expect(page.getByTestId('line-card')).toHaveAttribute('stroke', '#c2410c');
});

// ---------- the same shell on every page ----------
const current = (page) => page.locator('.side-links a[aria-current=page]');
const shellBox = async (page) => {
  const side = await page.locator('.side').boundingBox();
  const hero = await page.locator('.hero').boundingBox(); // null on the phone home page, where the title card is hidden
  const main = await page.locator('.home-main').boundingBox();
  return { side: [side.x, side.y, side.width, side.height].map(Math.round), heroX: hero ? Math.round(hero.x) : null, heroW: hero ? Math.round(hero.width) : null, mainX: Math.round(main.x) };
};

test('the shell is identical on Account, Two-tap demo, Personal Loan and Safe to Buy', async ({ page }) => {
  const seen = [];
  for (const url of ['/', '/returning', '/new', '/safe-to-buy']) {
    await page.goto(url);
    await expect(page.getByTestId('customer-name')).toHaveText('Jordan Rivera');
    seen.push(await shellBox(page));
    if (isMobile()) {
      const b = seen[seen.length - 1];
      expect(b.side[2]).toBeGreaterThan(page.viewportSize().width - 2); // full width
      expect(b.side[3]).toBeLessThan(160); // compact header
    } else {
      await expect(page.locator('.side-links')).toBeVisible();
      await expect(page.getByTestId('verified-badge')).toBeVisible();
    }
  }
  // Same sidebar position and size, and the same content left edge and width.
  for (const s of seen) {
    expect(s.side).toEqual(seen[0].side);
    expect(s.mainX).toBe(seen[0].mainX);
    if (s.heroX !== null && seen[1].heroX !== null) expect(s.heroX).toBe(seen[1].heroX);
  }
  expect(new Set(seen.map((s) => s.heroW).filter((w) => w !== null)).size).toBe(1);
});

test('desktop: the current section is highlighted on each page', async ({ page }) => {
  test.skip(isMobile(), 'the sidebar link list is desktop only');
  const want = { '/': 'Account home', '/returning': 'Two-tap demo', '/new': 'Personal Loan', '/safe-to-buy': 'Safe to Buy' };
  for (const [url, label] of Object.entries(want)) {
    await page.goto(url);
    await expect(current(page)).toHaveCount(1);
    await expect(current(page)).toHaveText(label);
  }
});

test('desktop: the sidebar stays put and highlighted through estimate, review and confirmation', async ({ page }) => {
  test.skip(isMobile(), 'the sidebar link list is desktop only');
  await page.goto('/returning');
  const before = await shellBox(page);
  await page.getByRole('button', { name: 'Review application' }).click();
  await expect(page.getByRole('heading', { name: 'Applicant details' })).toBeVisible();
  expect(await shellBox(page)).toEqual(before);
  await expect(current(page)).toHaveText('Two-tap demo');
  await page.getByRole('button', { name: 'Submit application' }).click();
  await expect(page.getByTestId('reference')).toBeVisible();
  expect(await shellBox(page)).toEqual(before);
  await expect(current(page)).toHaveText('Two-tap demo');
});

test('desktop: the sidebar stays put and highlighted through quote, details, review and confirmation of a new application', async ({ page }) => {
  test.skip(isMobile(), 'the sidebar link list is desktop only');
  await page.goto('/new');
  const before = await shellBox(page);
  await expect(current(page)).toHaveText('Personal Loan');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByLabel('First name', { exact: true })).toBeFocused();
  expect(await shellBox(page)).toEqual(before);
  await expect(current(page)).toHaveText('Personal Loan');
  await page.getByLabel('First name', { exact: true }).fill('Sam');
  await page.getByLabel('Email').fill('sam@example.com');
  await page.getByLabel('Phone number').fill('(512) 555-0100');
  await page.getByLabel('Street address').fill('1 Main St');
  await page.getByLabel('City').fill('Austin');
  await page.getByLabel('State').fill('TX');
  await page.getByLabel('ZIP code').fill('78701');
  await page.getByLabel('Annual income before tax ($)').fill('60000');
  await page.getByRole('button', { name: 'Review application' }).click();
  await expect(page.getByRole('heading', { name: 'Applicant details' })).toBeVisible();
  expect(await shellBox(page)).toEqual(before);
  await page.getByRole('button', { name: 'Submit application' }).click();
  await expect(page.getByTestId('reference')).toBeVisible();
  expect(await shellBox(page)).toEqual(before);
  await expect(current(page)).toHaveText('Personal Loan');
});

test('phone: every inner page keeps the compact header and a clear way back to Account', async ({ page }) => {
  test.skip(!isMobile(), 'phone only');
  for (const url of ['/returning', '/new', '/safe-to-buy']) {
    await page.goto(url);
    await expect(page.getByTestId('customer-name')).toHaveText('Jordan Rivera');
    const back = page.getByRole('link', { name: 'Account' });
    await expect(back).toBeVisible();
    expect((await back.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await tap(back);
    await expect(page).toHaveURL(/\/$/);
  }
});
