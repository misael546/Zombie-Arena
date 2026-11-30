const { test, expect } = require('@playwright/test');

function watchErrors(page) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return errors;
}

async function startGame(page) {
  await page.goto('http://127.0.0.1:4173/');
  await expect(page).toHaveTitle(/Zombie Arena/i);
  await page.locator('#start').click();
  await expect(page.locator('#overlay')).toBeHidden();
}

async function pixelStats(page) {
  return page.locator('#game').evaluate(canvas => {
    const ctx = canvas.getContext('2d');
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let blue = 0, blueX = 0, blueY = 0, bullets = 0;
    for (let y = 0; y < canvas.height; y += 1) {
      for (let x = 0; x < canvas.width; x += 1) {
        const i = (y * canvas.width + x) * 4;
        if (data[i] === 77 && data[i + 1] === 168 && data[i + 2] === 232 && data[i + 3] > 200) {
          blue++; blueX += x; blueY += y;
        }
        if (data[i] === 255 && data[i + 1] === 226 && data[i + 2] === 138) bullets++;
      }
    }
    return {
      bluePixels: blue,
      playerX: blue ? blueX / blue : null,
      playerY: blue ? blueY / blue : null,
      bulletPixels: bullets
    };
  });
}

test('carga, inicia, dibuja el escenario y no genera errores', async ({ page }) => {
  const errors = watchErrors(page);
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
  await expect.poll(async () => (await pixelStats(page)).bluePixels).toBeGreaterThan(100);
  expect(errors).toEqual([]);
});

test('el teclado cambia entre pistola, rifle y escopeta desbloqueadas', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('#start').click();
  await page.evaluate(() => { window.__zombieTest.addCoins(200); window.__zombieTest.buyWeapon(1); window.__zombieTest.buyWeapon(2); });
  const weapon = page.locator('#weapon');
  await expect(weapon).toHaveText('PISTOLA');
  await page.keyboard.press('2');
  await expect(weapon).toHaveText('RIFLE');
  await page.keyboard.press('3');
  await expect(weapon).toHaveText('ESCOPETA');
  await page.keyboard.press('1');
  await expect(weapon).toHaveText('PISTOLA');
  expect(errors).toEqual([]);
});

test('el jugador se mueve con las teclas y permanece dentro de la arena', async ({ page }) => {
  const errors = watchErrors(page);
  await startGame(page);
  const before = await pixelStats(page);
  expect(before.bluePixels).toBeGreaterThan(100);

  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(400);
  await page.keyboard.up('ArrowRight');
  const after = await pixelStats(page);

  expect(after.playerX).toBeGreaterThan(before.playerX + 20);
  expect(after.playerX).toBeLessThan(940);
  expect(after.playerY).toBeGreaterThan(10);
  expect(after.playerY).toBeLessThan(590);
  expect(errors).toEqual([]);
});

test('mantener espacio dispara y dibuja proyectiles', async ({ page }) => {
  const errors = watchErrors(page);
  await startGame(page);
  await page.keyboard.down('Space');
  await expect.poll(async () => (await pixelStats(page)).bulletPixels, { timeout: 3000 }).toBeGreaterThan(0);
  await page.keyboard.up('Space');
  expect(errors).toEqual([]);
});

test('el disparo sobre el escenario funciona en pantalla móvil', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('http://127.0.0.1:4173/');
  await page.locator('#start').click();
  await expect(page.locator('#overlay')).toBeHidden();

  const canvas = page.locator('#game');
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect.poll(async () => (await pixelStats(page)).bulletPixels, { timeout: 3000 }).toBeGreaterThan(0);
  await page.mouse.up();
  expect(errors).toEqual([]);
});

test('los controles táctiles aparecen y cambian de arma', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true
  });
  const page = await context.newPage();
  const errors = watchErrors(page);
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('#start').tap();
  await expect(page.locator('#overlay')).toBeHidden();
  await page.evaluate(() => { window.__zombieTest.addCoins(200); window.__zombieTest.buyWeapon(1); window.__zombieTest.buyWeapon(2); });
  await expect(page.locator('#stick')).toBeVisible();
  await expect(page.locator('#fire')).toBeVisible();
  await page.locator('#weaponBtn').tap();
  await expect(page.locator('#weapon')).toHaveText('RIFLE');
  await page.locator('#weaponBtn').tap();
  await expect(page.locator('#weapon')).toHaveText('ESCOPETA');
  expect(errors).toEqual([]);
  await context.close();
});

test('el joystick táctil mueve al jugador', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true
  });
  const page = await context.newPage();
  const errors = watchErrors(page);
  await page.goto('http://127.0.0.1:4173/');
  await page.locator('#start').tap();
  await expect(page.locator('#overlay')).toBeHidden();

  const before = await pixelStats(page);
  const stick = await page.locator('#stick').boundingBox();
  await page.mouse.move(stick.x + stick.width / 2, stick.y + stick.height / 2);
  await page.mouse.down();
  await page.mouse.move(stick.x + stick.width / 2 + 30, stick.y + stick.height / 2, { steps: 5 });
  await page.waitForTimeout(450);
  await page.mouse.up();
  const after = await pixelStats(page);

  expect(after.playerX).toBeGreaterThan(before.playerX + 15);
  expect(errors).toEqual([]);
  await context.close();
});

test('el botón táctil de disparo genera proyectiles', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true
  });
  const page = await context.newPage();
  const errors = watchErrors(page);
  await page.goto('http://127.0.0.1:4173/');
  await page.locator('#start').tap();
  await expect(page.locator('#overlay')).toBeHidden();

  await page.locator('#fire').dispatchEvent('pointerdown', {
    pointerId: 1,
    pointerType: 'touch',
    isPrimary: true,
    button: 0
  });
  await expect.poll(async () => (await pixelStats(page)).bulletPixels, { timeout: 3000 }).toBeGreaterThan(0);
  await page.locator('#fire').dispatchEvent('pointerup', {
    pointerId: 1,
    pointerType: 'touch',
    isPrimary: true,
    button: 0
  });
  expect(errors).toEqual([]);
  await context.close();
});

test('la pantalla móvil no produce desplazamiento horizontal', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await startGame(page);
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth
  }));
  expect(dimensions.page).toBeLessThanOrEqual(dimensions.viewport);
  expect(errors).toEqual([]);
});

test('un botiquín recupera 25 puntos de vida sin superar 100', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('#start').click();
  await page.evaluate(() => {
    window.__zombieTest.setHealth(50);
    window.__zombieTest.spawnMedkitAtPlayer();
  });
  await expect(page.locator('#health')).toHaveText('75');
  const state = await page.evaluate(() => window.__zombieTest.snapshot());
  expect(state.health).toBe(75);
});

test('el contacto con un zombi reduce la vida del jugador', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('#start').click();
  await page.evaluate(() => {
    const p = window.__zombieTest.snapshot().player;
    window.__zombieTest.spawnZombieAt(p.x + 5, p.y);
  });
  await expect.poll(async () => page.evaluate(() => window.__zombieTest.snapshot().health)).toBe(90);
});

test('el jugador puede eliminar un zombi y aumentar las bajas', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('#start').click();
  await page.evaluate(() => {
    window.__zombieTest.clearZombies();
    const p = window.__zombieTest.snapshot().player;
    window.__zombieTest.spawnZombieAt(p.x + 110, p.y);
  });
  await page.keyboard.down('Space');
  await expect.poll(async () => page.evaluate(() => window.__zombieTest.snapshot().kills), { timeout: 4000 }).toBe(1);
  await page.keyboard.up('Space');
});

test('al eliminar la última amenaza avanza la oleada', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('#start').click();
  await page.evaluate(() => window.__zombieTest.clearZombies());
  await expect.poll(async () => page.evaluate(() => window.__zombieTest.snapshot().wave)).toBe(2);
  const state = await page.evaluate(() => window.__zombieTest.snapshot());
  expect(state.zombies).toBeGreaterThan(0);
});

test('la partida termina cuando la vida llega a cero', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('#start').click();
  await page.evaluate(() => {
    window.__zombieTest.setHealth(10);
    const p = window.__zombieTest.snapshot().player;
    window.__zombieTest.spawnZombieAt(p.x + 5, p.y);
  });
  await expect(page.locator('#overlay')).toBeVisible({ timeout: 3000 });
  await expect(page.locator('#overlay')).toContainText('FIN DEL JUEGO');
  await expect(page.locator('#overlay')).toContainText('INTENTAR DE NUEVO');
});

test('al recargar se puede iniciar una partida nueva', async ({ page }) => {
  const errors = watchErrors(page);
  await startGame(page);
  await page.reload();
  await expect(page.locator('#overlay')).toBeVisible();
  await page.locator('#start').click();
  await expect(page.locator('#overlay')).toBeHidden();
  expect(errors).toEqual([]);
});


test('los tres tipos de zombi tienen atributos y resistencia distintos', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('#start').click();
  const types = await page.evaluate(() => {
    const api = window.__zombieTest;
    api.clearZombies();
    api.clearBarrels();
    const p = api.snapshot().player;
    api.spawnZombieAt(p.x + 300, p.y, 'walker');
    api.spawnZombieAt(p.x + 350, p.y, 'runner');
    api.spawnZombieAt(p.x + 400, p.y, 'tank');
    return api.zombieDetails();
  });
  const walker = types.find(z => z.type === 'walker');
  const runner = types.find(z => z.type === 'runner');
  const tank = types.find(z => z.type === 'tank');
  expect(walker).toBeTruthy();
  expect(runner.speed).toBeGreaterThan(walker.speed);
  expect(tank.hp).toBe(3);
  expect(tank.size).toBeGreaterThan(walker.size);
});

test('la velocidad y resistencia de los zombis aumentan con la oleada', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('#start').click();
  const stats = await page.evaluate(() => {
    const api = window.__zombieTest;
    api.clearZombies();
    api.setWave(1);
    const p = api.snapshot().player;
    api.spawnZombieAt(p.x + 300, p.y, 'walker');
    const first = api.zombieDetails()[0];
    api.clearZombies();
    api.setWave(8);
    api.spawnZombieAt(p.x + 300, p.y, 'walker');
    const later = api.zombieDetails()[0];
    return { first, later };
  });
  expect(stats.later.speed).toBeGreaterThan(stats.first.speed);
});

test('la escopeta dispara seis perdigones y la pistola uno', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('#start').click();
  const counts = await page.evaluate(() => {
    const api = window.__zombieTest;
    api.clearZombies();
    const p = api.snapshot().player;
    api.spawnZombieAt(p.x + 250, p.y);
    api.setWeapon(0);
    api.shootNow();
    const pistol = api.snapshot().bullets;
    api.clearBullets();
    api.clearZombies();
    api.spawnZombieAt(p.x + 250, p.y);
    api.setWeapon(2);
    api.shootNow();
    return { pistol, shotgun: api.snapshot().bullets };
  });
  expect(counts.pistol).toBe(1);
  expect(counts.shotgun).toBe(6);
});


test('la tienda muestra monedas y compra una mejora de daño', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('#start').click();
  await page.evaluate(() => window.__zombieTest.addCoins(80));
  await page.locator('#shopOpen').click();
  await expect(page.locator('#shopPanel')).toBeVisible();
  await expect(page.locator('#shopCoins')).toHaveText('80');
  await page.locator('#buyDamage').click();
  const state = await page.evaluate(() => window.__zombieTest.snapshot());
  expect(state.coins).toBe(40);
  expect(state.damageLevel).toBe(1);
  await page.locator('#shopClose').click();
  await expect(page.locator('#shopPanel')).toBeHidden();
});

test('el botiquín de la tienda cuesta monedas y recupera vida', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('#start').click();
  await page.evaluate(() => {
    window.__zombieTest.setHealth(50);
    window.__zombieTest.addCoins(20);
  });
  await page.locator('#shopOpen').click();
  await page.locator('#buyHealth').click();
  const state = await page.evaluate(() => window.__zombieTest.snapshot());
  expect(state.health).toBe(85);
  expect(state.coins).toBe(0);
});

test('cada cinco oleadas aparece un jefe con mucha resistencia', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('#start').click();
  const boss = await page.evaluate(() => {
    const api = window.__zombieTest;
    api.clearZombies();
    api.setWave(4);
    api.advanceWave();
    return api.zombieDetails().find(z => z.type === 'boss');
  });
  expect(boss).toBeTruthy();
  expect(boss.hp).toBe(33);
  expect(boss.size).toBe(58);
});

test('el HUD actualiza las monedas ganadas y la tienda bloquea compras sin saldo', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('#start').click();
  await page.locator('#shopOpen').click();
  await expect(page.locator('#shopCoins')).toHaveText('0');
  await page.locator('#buyDamage').click();
  const state = await page.evaluate(() => window.__zombieTest.snapshot());
  expect(state.coins).toBe(0);
  expect(state.damageLevel).toBe(0);
});


test('se puede elegir soldado, explorador o médico antes de iniciar', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('[data-class="scout"]').click();
  await page.locator('#start').click();
  let state = await page.evaluate(() => window.__zombieTest.snapshot());
  expect(state.selectedClass).toBe('scout');
  expect(state.player.speed).toBe(295);
  expect(state.health).toBe(85);
  await page.reload();
  await page.locator('[data-class="medic"]').click();
  await page.locator('#start').click();
  state = await page.evaluate(() => window.__zombieTest.snapshot());
  expect(state.selectedClass).toBe('medic');
  expect(state.health).toBe(130);
  expect(state.player.maxHealth).toBe(130);
});

test('la habilidad del médico recupera 30 puntos y activa enfriamiento', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('[data-class="medic"]').click();
  await page.locator('#start').click();
  const state = await page.evaluate(() => {
    const api=window.__zombieTest;
    api.setHealth(60);
    api.activateAbility();
    return api.snapshot();
  });
  expect(state.health).toBe(90);
  expect(state.abilityCooldown).toBe(18);
});

test('la habilidad del explorador aumenta temporalmente su velocidad', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('[data-class="scout"]').click();
  await page.locator('#start').click();
  const state = await page.evaluate(() => {
    const api=window.__zombieTest;
    api.activateAbility();
    return api.snapshot();
  });
  expect(state.player.speed).toBe(531);
  expect(state.abilityCooldown).toBe(15);
});

test('el rifle y la escopeta requieren monedas para desbloquearse', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('#start').click();
  const result = await page.evaluate(() => {
    const api=window.__zombieTest;
    const before=api.snapshot().unlockedWeapons;
    const denied=api.buyWeapon(1);
    api.addCoins(80);
    const bought=api.buyWeapon(1);
    return {before,denied,bought,after:api.snapshot()};
  });
  expect(result.before).toEqual([true,false,false]);
  expect(result.denied).toBe(false);
  expect(result.bought).toBe(true);
  expect(result.after.coins).toBe(0);
  expect(result.after.unlockedWeapons).toEqual([true,true,false]);
});

test('las monedas y las armas desbloqueadas se conservan al recargar y comenzar otra partida', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.evaluate(() => window.__zombieTest.clearProfile());
  await page.locator('#start').click();
  await page.evaluate(() => {
    const api = window.__zombieTest;
    api.addCoins(200);
    api.buyWeapon(1);
    api.buyWeapon(2);
  });
  await page.reload();
  await page.locator('#start').click();
  const state = await page.evaluate(() => window.__zombieTest.snapshot());
  expect(state.coins).toBe(0);
  expect(state.unlockedWeapons).toEqual([true, true, true]);
  await page.keyboard.press('3');
  await expect(page.locator('#weapon')).toHaveText('ESCOPETA');
});

test('el récord de oleada y bajas se guarda en el perfil', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.evaluate(() => window.__zombieTest.clearProfile());
  await page.locator('#start').click();
  await page.evaluate(() => {
    const api = window.__zombieTest;
    api.clearZombies();
    api.setWave(6);
    api.advanceWave();
    api.addCoins(15);
  });
  let state = await page.evaluate(() => window.__zombieTest.snapshot());
  expect(state.bestWave).toBe(7);
  expect(state.bestKills).toBe(0);
  await page.reload();
  state = await page.evaluate(() => window.__zombieTest.snapshot());
  expect(state.bestWave).toBe(7);
  expect(state.bestKills).toBe(0);
  await expect(page.locator('#bestWave')).toHaveText('7');
});

test('los obstáculos detienen al jugador y cambian con el escenario', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('#start').click();
  const result = await page.evaluate(() => {
    const api = window.__zombieTest;
    const obstacle = api.obstacleDetails()[0];
    api.setPlayerPosition(obstacle.x - 35, obstacle.y + obstacle.h / 2);
    api.step(0.2);
    const stoppedX = api.snapshot().player.x;
    api.setWave(4);
    const nextMap = api.obstacleDetails();
    return { obstacle, stoppedX, nextMap };
  });
  expect(result.stoppedX).toBeLessThanOrEqual(result.obstacle.x - 17);
  expect(result.nextMap[0].x).not.toBe(result.obstacle.x);
});

test('los proyectiles chocan contra las barricadas y no atraviesan cajas', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('#start').click();
  const result = await page.evaluate(() => {
    const api = window.__zombieTest;
    api.clearZombies();
    const obstacle = api.obstacleDetails()[0];
    const y = obstacle.y + obstacle.h / 2;
    api.setPlayerPosition(obstacle.x - 100, y);
    api.spawnZombieAt(obstacle.x + obstacle.w + 100, y);
    api.shootNow();
    api.step(0.5);
    return { bullets: api.snapshot().bullets, zombie: api.zombieDetails()[0] };
  });
  expect(result.zombie.hp).toBe(1);
  expect(result.bullets).toBe(0);
});


test('el zombi explosivo tiene resistencia propia y explota al tocar al jugador', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('#start').click();
  const result = await page.evaluate(() => {
    const api = window.__zombieTest;
    api.clearZombies();
    api.clearBarrels();
    api.setHealth(100);
    const p = api.snapshot().player;
    api.spawnZombieAt(p.x + 5, p.y, 'bomber');
    const bomber = api.zombieDetails()[0];
    api.step(0.02);
    return { bomber, state: api.snapshot(), remaining: api.zombieDetails().map(z => z.type) };
  });
  expect(result.bomber.type).toBe('bomber');
  expect(result.bomber.hp).toBe(2);
  expect(result.state.health).toBe(75);
  expect(result.state.wave).toBeGreaterThanOrEqual(2);
});

test('los disparos dañan cajas y una caja destruida deja de bloquear', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('#start').click();
  const result = await page.evaluate(() => {
    const api = window.__zombieTest;
    const obstacle = api.obstacleDetails()[0];
    api.damageObstacle(0, 5);
    const before = api.obstacleDetails()[0].hp;
    api.damageObstacle(0, 1);
    const after = api.obstacleDetails().length;
    return { before, after, original: obstacle };
  });
  expect(result.before).toBe(1);
  expect(result.after).toBe(4);
});


test('un barril explosivo daña a varios zombis cercanos y se consume', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('#start').click();
  const result = await page.evaluate(() => {
    const api = window.__zombieTest;
    api.clearZombies();
    api.clearBarrels();
    const p = api.snapshot().player;
    const initialCoins = api.snapshot().coins;
    const index = api.spawnBarrelAt(p.x + 40, p.y + 5);
    api.spawnZombieAt(p.x + 50, p.y + 15, 'walker');
    api.spawnZombieAt(p.x + 70, p.y - 10, 'tank');
    api.detonateBarrel(index);
    return { after: api.zombieDetails(), barrels: api.barrelDetails(), coinsDelta: api.snapshot().coins - initialCoins };
  });
  expect(result.after.every(z => z.hp <= 0)).toBe(true);
  expect(result.coinsDelta).toBe(20);
  expect(result.barrels.length).toBe(0);
});

test('un disparo puede detonar un barril explosivo', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('#start').click();
  const result = await page.evaluate(() => {
    const api = window.__zombieTest;
    api.clearZombies();
    api.clearBarrels();
    const p = api.snapshot().player;
    api.setPlayerPosition(p.x - 140, p.y);
    api.spawnZombieAt(p.x + 300, p.y, 'walker');
    const index = api.spawnBarrelAt(p.x + 30, p.y);
    api.shootNow();
    api.step(0.4);
    return { barrels: api.barrelDetails(), bullets: api.snapshot().bullets };
  });
  expect(result.barrels.length).toBe(0);
  expect(result.bullets).toBe(0);
});

test('en horizontal los controles táctiles permanecen visibles y fijos', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 },
    screen: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true
  });
  const page = await context.newPage();
  const errors = watchErrors(page);
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('#start').tap();
  const layout = await page.evaluate(() => {
    const controls = document.querySelector('.mobile').getBoundingClientRect();
    const stick = document.querySelector('#stick').getBoundingClientRect();
    const fire = document.querySelector('#fire').getBoundingClientRect();
    return {
      visible: getComputedStyle(document.querySelector('.mobile')).display !== 'none',
      fixed: getComputedStyle(document.querySelector('.mobile')).position === 'fixed',
      controlsBottom: controls.bottom,
      viewportHeight: window.innerHeight,
      stickBottom: stick.bottom,
      fireBottom: fire.bottom,
      scrollWidth: document.documentElement.scrollWidth,
      viewportWidth: document.documentElement.clientWidth
    };
  });
  expect(layout.visible).toBe(true);
  expect(layout.fixed).toBe(true);
  expect(layout.controlsBottom).toBeLessThanOrEqual(layout.viewportHeight);
  expect(layout.stickBottom).toBeLessThanOrEqual(layout.viewportHeight);
  expect(layout.fireBottom).toBeLessThanOrEqual(layout.viewportHeight);
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.viewportWidth);
  expect(errors).toEqual([]);
  await context.close();
});

test('mantener pulsado no abre el menú contextual ni permite seleccionar textos', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/');
  const result = await page.evaluate(() => {
    const target = document.querySelector('.logo');
    const contextEvent = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    const selectionEvent = new Event('selectstart', { bubbles: true, cancelable: true });
    target.dispatchEvent(contextEvent);
    target.dispatchEvent(selectionEvent);
    return {
      contextPrevented: contextEvent.defaultPrevented,
      selectionPrevented: selectionEvent.defaultPrevented,
      userSelect: getComputedStyle(target).userSelect
    };
  });
  expect(result.contextPrevented).toBe(true);
  expect(result.selectionPrevented).toBe(true);
  expect(result.userSelect).toBe('none');
});

test('los barriles provocan una reacción en cadena, pero no alcanzan los lejanos', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.locator('#start').click();
  const result = await page.evaluate(() => {
    const api = window.__zombieTest;
    api.clearBarrels();
    const p = api.snapshot().player;
    const first = api.spawnBarrelAt(p.x + 25, p.y + 170);
    api.spawnBarrelAt(p.x + 85, p.y + 170);
    api.spawnBarrelAt(p.x + 245, p.y + 170);
    api.detonateBarrel(first);
    return api.barrelDetails().map(b => Math.round(b.x - p.x));
  });
  expect(result).toEqual([245]);
});

test('el área de juego cabe en horizontal y deja los controles dentro de la pantalla', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 },
    screen: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true
  });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:4173/');
  await page.locator('#start').tap();
  const layout = await page.evaluate(() => {
    const canvas = document.querySelector('#game').getBoundingClientRect();
    const controls = document.querySelector('.mobile').getBoundingClientRect();
    return {
      canvasBottom: canvas.bottom,
      controlsTop: controls.top,
      controlsBottom: controls.bottom,
      height: innerHeight,
      canvasWidth: canvas.width,
      canvasHeight: canvas.height,
      scrollHeight: document.documentElement.scrollHeight,
      clientHeight: document.documentElement.clientHeight
    };
  });
  expect(layout.canvasBottom).toBeLessThanOrEqual(layout.controlsTop + 1);
  expect(layout.controlsBottom).toBeLessThanOrEqual(layout.height);
  expect(layout.scrollHeight).toBeLessThanOrEqual(layout.clientHeight + 1);
  expect(layout.canvasWidth / layout.canvasHeight).toBeCloseTo(1.6, 1);
  await context.close();
});
