const { test, expect } = require('@playwright/test');

const tap = (locator) => (test.info().project.use.hasTouch ? locator.tap() : locator.click());
const isMobile = () => test.info().project.name === 'mobile';

async function openDetails(page) {
  await page.goto('/new');
  await tap(page.getByRole('button', { name: 'Continue' }));
  await expect(page.getByRole('heading', { name: 'Your details' })).toBeVisible();
}

test('details step: comfortable form width, short fields paired on desktop, one column on phones', async ({ page }) => {
  await openDetails(page);
  const vw = page.viewportSize().width;
  const card = await page.locator('.form-card').boundingBox();
  const first = await page.getByLabel('First name', { exact: true }).boundingBox();
  const last = await page.getByLabel('Last name (optional)').boundingBox();
  const email = await page.getByLabel('Email').boundingBox();
  const phone = await page.getByLabel('Phone number').boundingBox();
  const street = await page.getByLabel('Street address').boundingBox();
  if (isMobile()) {
    expect(first.y + first.height).toBeLessThan(last.y + 1); // one column
    expect(email.y + email.height).toBeLessThan(phone.y + 1);
    expect(first.width).toBeGreaterThan(vw - 80);
  } else {
    expect(card.width).toBeLessThanOrEqual(700); // not edge to edge
    expect(street.width).toBeLessThanOrEqual(680);
    expect(Math.abs(first.y - last.y)).toBeLessThan(2); // side by side
    expect(last.x).toBeGreaterThan(first.x + first.width - 1);
    expect(Math.abs(email.y - phone.y)).toBeLessThan(2);
  }
});

test('details step: the quote stays visible in its own smaller card on desktop, above the form on phones', async ({ page }) => {
  await openDetails(page);
  const q = await page.locator('.quote-card').boundingBox();
  const f = await page.locator('.form-card').boundingBox();
  await expect(page.locator('.quote-card')).toContainText('$237.47');
  if (isMobile()) {
    expect(q.y + q.height).toBeLessThanOrEqual(f.y + 1);
  } else {
    expect(q.x).toBeGreaterThan(f.x + f.width - 1);
    expect(q.width).toBeLessThan(f.width);
    expect(Math.abs(q.y - f.y)).toBeLessThan(2);
  }
});

test('details step: no big buttons, a small Plaid button at the top right of Your details, First name focused and in view', async ({ page }) => {
  await openDetails(page);
  await expect(page.getByRole('button', { name: 'Enter details manually' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Import from my bank/ })).toHaveCount(0);
  const heading = await page.getByRole('heading', { name: 'Your details' }).boundingBox();
  const plaid = await page.getByRole('button', { name: 'Import with Plaid' }).boundingBox();
  const card = await page.locator('.form-card').boundingBox();
  expect(plaid.width).toBeLessThan(220); // small, not full width
  expect(plaid.height).toBeGreaterThanOrEqual(44);
  expect(plaid.x).toBeGreaterThan(heading.x + heading.width); // to the right of the heading
  expect(Math.abs(plaid.y - heading.y)).toBeLessThan(40); // on the heading row
  expect(plaid.x + plaid.width).toBeGreaterThan(card.x + card.width - 140); // at the right edge of the card
  const first = page.getByLabel('First name', { exact: true });
  await expect(first).toBeFocused();
  const box = await first.boundingBox();
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize().height);
  const m = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, w: innerWidth }));
  expect(m.s).toBeLessThanOrEqual(m.w);
});

test('with Plaid off, the page uses plain wording with no setup details', async ({ page }) => {
  await openDetails(page);
  await tap(page.getByRole('button', { name: 'More import options' }));
  const note = page.locator('#plaidNote');
  await expect(note).toContainText('not available in this demo right now');
  await expect(note).not.toContainText(/server|docs|\.env|credential|key/i);
  await page.keyboard.press('Escape');
  await tap(page.getByRole('button', { name: 'Import with Plaid' }));
  const banner = page.locator('#banner');
  await expect(banner).toContainText('not available in this demo right now');
  await expect(banner).not.toContainText(/server|docs|\.env|credential|key/i);
});
