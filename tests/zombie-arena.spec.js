const { test, expect } = require('@playwright/test');

test('el juego carga, dibuja el escenario y comienza', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto('http://127.0.0.1:4173/');
  await expect(page).toHaveTitle(/Zombie Arena/i);
  await expect(page.locator('#overlay')).toBeVisible();
  await expect(page.locator('#start')).toHaveText('COMENZAR');

  const canvasInfo = await page.locator('#game').evaluate(canvas => {
    const ctx = canvas.getContext('2d');
    return { width: canvas.width, height: canvas.height, hasContext: !!ctx };
  });
  expect(canvasInfo).toEqual({ width: 960, height: 600, hasContext: true });

  await page.locator('#start').click();
  await expect(page.locator('#overlay')).toBeHidden();
  await page.waitForTimeout(200);
  expect(pageErrors).toEqual([]);
  const colors = await page.locator('#game').evaluate(canvas => {
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    const samples = new Set();
    for (let i = 0; i < data.length; i += 4 * 400) {
      samples.add(data[i] + ',' + data[i + 1] + ',' + data[i + 2]);
    }
    return samples.size;
  });
  expect(colors).toBeGreaterThan(3);
  expect(pageErrors).toEqual([]);
});

test('el teclado cambia entre pistola, rifle y escopeta', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/');
  await page.locator('#start').click();
  const weapon = page.locator('#weapon');
  await expect(weapon).toHaveText('PISTOLA');
  await page.keyboard.press('2');
  await expect(weapon).toHaveText('RIFLE');
  await page.keyboard.press('3');
  await expect(weapon).toHaveText('ESCOPETA');
  await page.keyboard.press('1');
  await expect(weapon).toHaveText('PISTOLA');
});

test('los controles táctiles están disponibles y responden', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true
  });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:4173/');
  await page.locator('#start').tap();
  await expect(page.locator('#overlay')).toBeHidden();
  await expect(page.locator('#stick')).toBeVisible();
  await expect(page.locator('#fire')).toBeVisible();
  await page.locator('#weaponBtn').tap();
  await expect(page.locator('#weapon')).toHaveText('RIFLE');
  await context.close();
});
