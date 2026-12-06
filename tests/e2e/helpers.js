const { test } = require('@playwright/test');

const tap = (locator) => (test.info().project.use.hasTouch ? locator.tap() : locator.click());

// The demo bank lives in the import menu next to "Import with Plaid".
async function openDemoBank(page) {
  await tap(page.getByRole('button', { name: 'More import options' }));
  await tap(page.getByRole('button', { name: 'Use demo bank' }));
}

module.exports = { openDemoBank };
