const { test, expect } = require('@playwright/test');

test('el juego carga, dibuja el escenario y comienza', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto('http://127.0.0.1:4173/');
  await expect(page).toHaveTitle(/Zombie Arena/i);
  await expect(page.locator('#overlay')).toBeVisible();
  await expect(page.locator('#start')).toHaveText('COMENZAR');

  const canvasInfo = await page.locator('#game').evaluate(canvas => ({
    width: canvas.width,
    height: canvas.height,
    hasContext: !!canvas.getContext('2d')
  }));
  expect(canvasInfo).toEqual({ width: 960, height: 600, hasContext: true });

  await page.locator('#start').click();
  await expect(page.locator('#overlay')).toBeHidden();
  await page.waitForTimeout(150);
  const image = await page.locator('#game').evaluate(canvas => canvas.toDataURL());
  expect(image).not.toContain('AAAA'); // la escena debe producir un lienzo no vacío
  expect(pageErrors).toEqual([]);
});

test('el cambio de armas recorre pistola, rifle y escopeta', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/');
  await page.locator('#start').click();
  const weapon = page.locator('#weapon');
  await expect(weapon).toHaveText('PISTOLA');
  await page.locator('#weaponBtn').click();
  await expect(weapon).toHaveText('RIFLE');
  await page.locator('#weaponBtn').click();
  await expect(weapon).toHaveText('ESCOPETA');
  await page.locator('#weaponBtn').click();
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
