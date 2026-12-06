const { test, expect } = require('@playwright/test');
const S = require('../../lib/safe');

const tap = (locator) => (test.info().project.use.hasTouch ? locator.tap() : locator.click());
const fmt = (n, d = 0) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: d, maximumFractionDigits: d });

const slider = (page) => page.getByLabel('Purchase amount');
const goal = (page) => page.getByLabel('Emergency savings goal ($)');
const tid = (page, id) => page.getByTestId(id);

async function open(page) {
  await page.goto('/safe-to-buy');
  await expect(page.getByRole('heading', { name: 'Safe to Buy' })).toBeVisible();
  await expect(tid(page, 'balance')).toHaveText('$7,000');
}

test('loads the $7,000 shared demo balance, $5,000 goal and a purchase slider', async ({ page, request }) => {
  const acct = await (await request.get('/api/account')).json();
  expect(acct.account.balance).toBe(7000);
  await open(page);
  await expect(page.getByText('Shared Demo Savings balance')).toBeVisible();
  await expect(goal(page)).toHaveValue('5000');
  await expect(tid(page, 'room')).toHaveText('$2,000');
  await expect(slider(page)).toHaveAttribute('type', 'range');
  await expect(slider(page)).toHaveAttribute('max', '10000');
  await expect(tid(page, 'purchase-out')).toHaveText('$3,000');
});

test('purchase that fits: lines match, no card, no gap', async ({ page }) => {
  await open(page);
  await slider(page).fill('1500');
  await expect(tid(page, 'purchase-out')).toHaveText('$1,500');
  const p = S.project({ balance: 7000, goal: 5000, purchase: 1500, years: 10 });
  await expect(tid(page, 'summary')).toContainText('fits in your spending room');
  await expect(tid(page, 'card-amount')).toHaveText('$0');
  await expect(tid(page, 'card-interest')).toHaveText('$0.00');
  await expect(tid(page, 'end-cash')).toHaveText(fmt(p.cashOnly.ending));
  await expect(tid(page, 'end-card')).toHaveText(fmt(p.cashOnly.ending));
  await expect(tid(page, 'lowest-cash')).toHaveText(await tid(page, 'lowest-card').textContent());
  await expect(tid(page, 'gap')).toContainText('$0 apart');
  // The chart draws the same path for both lines.
  const d1 = await tid(page, 'line-cash').getAttribute('d');
  const d2 = await tid(page, 'line-card').getAttribute('d');
  expect(d1).toBe(d2);
});

test('purchase over the room: card, interest, lowest balance and the gap match the math', async ({ page }) => {
  await open(page);
  const p = S.project({ balance: 7000, goal: 5000, purchase: 3000, years: 10 });
  await expect(tid(page, 'bought-cash')).toHaveText('$2,000');
  await expect(tid(page, 'bought-card')).toHaveText('$3,000');
  await expect(tid(page, 'card-amount')).toHaveText('$1,000');
  await expect(tid(page, 'card-payment')).toHaveText(fmt(p.payment, 2));
  await expect(tid(page, 'card-interest')).toHaveText(fmt(p.interest, 2));
  await expect(tid(page, 'card-interest')).toHaveText('$134.72');
  await expect(tid(page, 'lowest-cash')).toHaveText(fmt(p.cashOnly.lowest));
  await expect(tid(page, 'lowest-card')).toHaveText(fmt(p.withCard.lowest));
  await expect(tid(page, 'goalnote-card')).toContainText('below goal');
  await expect(tid(page, 'goalnote-cash')).toHaveText('exactly at goal'); // spent exactly the room: low point is the goal
  await expect(tid(page, 'end-cash')).toHaveText(fmt(p.cashOnly.ending));
  await expect(tid(page, 'end-card')).toHaveText(fmt(p.withCard.ending));
  await expect(tid(page, 'gap')).toContainText(`${fmt(p.gap)} apart`);
  await expect(tid(page, 'summary')).toContainText('$1,000 more than your spending room');
  const d1 = await tid(page, 'line-cash').getAttribute('d');
  const d2 = await tid(page, 'line-card').getAttribute('d');
  expect(d1).not.toBe(d2);
});

test('assumptions are shown', async ({ page }) => {
  await open(page);
  const a = page.locator('#assumptions');
  await expect(a).toContainText('$7,000');
  await expect(a).toContainText('illustrative 24% APR');
  await expect(a).toContainText('12 equal monthly payments');
  await expect(a).toContainText('7% effective per year');
  await expect(a).toContainText('growth first, then the month-end card payment');
  await expect(a).toContainText('No growth while the balance is zero or negative');
});

test('editing the goal changes the spending room and the results', async ({ page }) => {
  await open(page);
  await goal(page).fill('6000');
  await expect(tid(page, 'room')).toHaveText('$1,000');
  let p = S.project({ balance: 7000, goal: 6000, purchase: 3000, years: 10 });
  await expect(tid(page, 'card-amount')).toHaveText('$2,000');
  await expect(tid(page, 'end-card')).toHaveText(fmt(p.withCard.ending));
  await goal(page).fill('8000');
  await expect(tid(page, 'room')).toHaveText('$0');
  await expect(tid(page, 'card-amount')).toHaveText('$3,000');
  await goal(page).fill('0');
  await expect(tid(page, 'room')).toHaveText('$7,000');
  await expect(tid(page, 'gap')).toContainText('$0 apart');
  p = S.project({ balance: 7000, goal: 0, purchase: 3000, years: 10 });
  await expect(tid(page, 'end-cash')).toHaveText(fmt(p.cashOnly.ending));
});

test('an invalid goal shows a message and keeps the last good result', async ({ page }) => {
  await open(page);
  await goal(page).fill('6000');
  await expect(tid(page, 'room')).toHaveText('$1,000');
  await goal(page).fill('-5');
  await expect(page.getByRole('alert').filter({ hasText: 'Enter a goal from $0 to $1,000,000.' })).toBeVisible();
  await expect(tid(page, 'room')).toHaveText('$1,000');
  await goal(page).fill('');
  await expect(page.getByRole('alert').filter({ hasText: 'Enter a goal' })).toBeVisible();
  await goal(page).fill('5500');
  await expect(page.getByRole('alert').filter({ hasText: 'Enter a goal' })).toHaveCount(0);
  await expect(tid(page, 'room')).toHaveText('$1,500');
});

test('10, 25 and 50 year views change the chart and the ending balances', async ({ page }) => {
  await open(page);
  const btn = (y) => page.getByRole('button', { name: `${y} years` });
  await expect(btn(10)).toHaveAttribute('aria-pressed', 'true');
  for (const years of [25, 50, 10]) {
    await tap(btn(years));
    await expect(btn(years)).toHaveAttribute('aria-pressed', 'true');
    for (const other of [10, 25, 50].filter((y) => y !== years)) await expect(btn(other)).toHaveAttribute('aria-pressed', 'false');
    const p = S.project({ balance: 7000, goal: 5000, purchase: 3000, years });
    await expect(tid(page, 'end-cash')).toHaveText(fmt(p.cashOnly.ending));
    await expect(tid(page, 'end-card')).toHaveText(fmt(p.withCard.ending));
    await expect(tid(page, 'gap')).toContainText(`after ${years} years`);
    await expect(page.locator('#chart svg')).toHaveAttribute('aria-label', new RegExp(`over ${years} years`));
    await expect(page.locator('#chart svg text', { hasText: `${years}y` })).toBeVisible();
  }
});

test('chart has both lines, a goal line, and a text alternative with a table by year', async ({ page }) => {
  await open(page);
  await expect(page.locator('#chart svg')).toHaveAttribute('role', 'img');
  await expect(tid(page, 'line-cash')).toBeVisible();
  await expect(tid(page, 'line-card')).toHaveAttribute('stroke-dasharray', /.+/); // dashed, not colour alone
  await expect(tid(page, 'line-cash')).not.toHaveAttribute('stroke-dasharray', /.+/);
  await expect(page.getByTestId('goal-line')).toBeAttached(); // a flat line has no height, so check the label too
  await expect(page.locator('#chart svg text', { hasText: 'Goal $5k' })).toBeVisible();
  await page.getByText('Show the numbers by year').click();
  await expect(page.locator('#yearTable')).toContainText('Year');
  const p = S.project({ balance: 7000, goal: 5000, purchase: 3000, years: 10 });
  await expect(page.locator('#yearTable')).toContainText(fmt(S.atYear(p.withCard, 1)));
});

test('a low point exactly at the goal is described as exactly at the goal', async ({ page }) => {
  await open(page);
  await slider(page).fill('2000'); // equals the spending room
  await expect(tid(page, 'goalnote-cash')).toHaveText('exactly at goal');
  await expect(tid(page, 'goalnote-card')).toHaveText('exactly at goal');
  await expect(tid(page, 'lowest-cash')).toHaveText('$5,000');
  await expect(tid(page, 'summary')).toContainText('uses all of your $2,000 spending room');
  await expect(tid(page, 'summary')).toContainText('exactly your goal');
  await expect(tid(page, 'summary')).not.toContainText('above your goal');
  await expect(tid(page, 'summary')).not.toContainText('below your goal');
  await slider(page).fill('1950');
  await expect(tid(page, 'goalnote-cash')).toHaveText('above goal');
  await expect(tid(page, 'summary')).toContainText('stay above your goal');
  await slider(page).fill('2500');
  await expect(tid(page, 'goalnote-cash')).toHaveText('exactly at goal');
  await expect(tid(page, 'goalnote-card')).toContainText('below goal');
  // Goal equals the balance and nothing is bought: still exactly at the goal.
  await goal(page).fill('7000');
  await slider(page).fill('0');
  await expect(tid(page, 'goalnote-cash')).toHaveText('exactly at goal');
  await expect(tid(page, 'summary')).toContainText('any purchase here would need the card');
});

test('a purchase that drives savings below zero shows a negative low point', async ({ page }) => {
  await open(page);
  await slider(page).fill('10000');
  const p = S.project({ balance: 7000, goal: 5000, purchase: 10000, years: 10 });
  expect(p.withCard.lowest).toBeLessThan(0);
  await expect(tid(page, 'lowest-card')).toHaveText(fmt(p.withCard.lowest));
  await expect(tid(page, 'lowest-card')).toContainText('-');
  await expect(tid(page, 'summary')).toContainText('below your goal');
});

test('layout: no sideways scroll, chart fits, controls are at least 44px', async ({ page }) => {
  await open(page);
  for (const years of [10, 25, 50]) {
    await tap(page.getByRole('button', { name: `${years} years` }));
    const m = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      inner: window.innerWidth,
      svg: document.querySelector('#chart svg').getBoundingClientRect().width,
      host: document.getElementById('chart').getBoundingClientRect().width,
    }));
    expect(m.scroll).toBeLessThanOrEqual(m.inner);
    expect(m.svg).toBeLessThanOrEqual(m.host + 1);
    expect(m.svg).toBeGreaterThan(250);
  }
  for (const loc of [slider(page), goal(page), page.getByRole('button', { name: '10 years' }), page.getByRole('button', { name: '25 years' }),
    page.getByRole('button', { name: '50 years' }), page.getByRole('link', { name: 'Safe to Buy' })]) {
    expect((await loc.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
  // Table stays inside the screen.
  const t = await page.locator('#cmp').boundingBox();
  expect(t.x + t.width).toBeLessThanOrEqual(page.viewportSize().width + 1);
});

test('slider works with the keyboard and by touch or mouse', async ({ page }) => {
  await open(page);
  await slider(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect(tid(page, 'purchase-out')).toHaveText('$3,050');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(tid(page, 'purchase-out')).toHaveText('$2,950');
  await page.keyboard.press('Home');
  await expect(tid(page, 'purchase-out')).toHaveText('$0');
  await page.keyboard.press('End');
  await expect(tid(page, 'purchase-out')).toHaveText('$10,000');
  // Pointer: tap the middle of the slider.
  const box = await slider(page).boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const v = Number(await slider(page).inputValue());
  expect(v).toBeGreaterThan(3500);
  expect(v).toBeLessThan(6500);
  await expect(tid(page, 'purchase-out')).toHaveText(fmt(v));
});

test('the three nav links fit on one row and the goal label sits on the chart', async ({ page }) => {
  await open(page);
  const ys = [];
  for (const name of ['Returning customer', 'New customer', 'Safe to Buy']) {
    const box = await page.getByRole('navigation', { name: 'Demo pages' }).getByRole('link', { name }).boundingBox();
    ys.push(Math.round(box.y));
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width);
  }
  expect(new Set(ys).size).toBe(1);
  const label = await page.locator('#chart svg text', { hasText: 'Goal $5k' }).boundingBox();
  const svg = await page.locator('#chart svg').boundingBox();
  expect(label.x).toBeGreaterThanOrEqual(svg.x);
  expect(label.x + label.width).toBeLessThanOrEqual(svg.x + svg.width);
});

test('every demo page links to Safe to Buy', async ({ page }) => {
  for (const url of ['/', '/new']) {
    await page.goto(url);
    await tap(page.getByRole('navigation', { name: 'Demo pages' }).getByRole('link', { name: 'Safe to Buy' }));
    await expect(page).toHaveURL(/\/safe-to-buy$/);
    await expect(page.getByRole('heading', { name: 'Safe to Buy' })).toBeVisible();
  }
  await expect(page.getByRole('navigation', { name: 'Demo pages' }).getByRole('link', { name: 'Safe to Buy' })).toHaveAttribute('aria-current', 'page');
});

test('the returning confirmation links to Safe to Buy', async ({ page, request }) => {
  await request.post('/api/test/reset');
  await page.goto('/');
  await tap(page.getByRole('button', { name: 'Review application' }));
  await tap(page.getByRole('button', { name: 'Submit application' }));
  await expect(page.getByRole('heading', { name: 'Application received' })).toBeVisible();
  await tap(page.getByRole('link', { name: /Safe to Buy/ }).last());
  await expect(page).toHaveURL(/\/safe-to-buy$/);
  await request.post('/api/test/reset');
});

test('the new customer confirmation links to Safe to Buy', async ({ page, request }) => {
  await request.post('/api/test/reset');
  await page.goto('/new');
  await tap(page.getByRole('button', { name: 'Continue' }));
  await tap(page.getByRole('button', { name: 'Enter details manually' }));
  await page.getByLabel('First name', { exact: true }).fill('Sam');
  await page.getByLabel('Email').fill('sam@example.com');
  await page.getByLabel('Phone number').fill('(512) 555-0100');
  await page.getByLabel('Street address').fill('1 Main St');
  await page.getByLabel('City').fill('Austin');
  await page.getByLabel('State').fill('TX');
  await page.getByLabel('ZIP code').fill('78701');
  await page.getByLabel('Annual income before tax ($)').fill('60000');
  await tap(page.getByRole('button', { name: 'Review application' }));
  await tap(page.getByRole('button', { name: 'Submit application' }));
  await expect(page.getByRole('heading', { name: 'Application received' })).toBeVisible();
  await tap(page.getByRole('link', { name: /Next: see what you can safely spend/ }));
  await expect(page).toHaveURL(/\/safe-to-buy$/);
  await request.post('/api/test/reset');
});

test('if the balance cannot load, a message and a retry appear', async ({ page }) => {
  let fail = true;
  await page.route('**/api/account', (route) => (fail ? route.fulfill({ status: 500, body: '{}' }) : route.continue()));
  await page.goto('/safe-to-buy');
  await expect(page.getByRole('alert').filter({ hasText: 'could not load your balance' })).toBeVisible();
  await expect(page.locator('#app')).toBeHidden();
  fail = false;
  await tap(page.getByRole('button', { name: 'Try again' }));
  await expect(tid(page, 'balance')).toHaveText('$7,000');
  await expect(page.getByRole('alert').filter({ hasText: 'could not load' })).toBeHidden();
});
