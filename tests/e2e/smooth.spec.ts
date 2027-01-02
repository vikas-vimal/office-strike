import { expect, test, type Page } from '@playwright/test';

/**
 * A shader built in mid-match stops the picture for up to half a second. Everything a match can show is
 * drawn once before the first frame, so playing must not build a single one. A new thing that does is
 * caught here: add it to the warm-up (`src/client/scene/warmUp.ts`).
 */
const built = (page: Page) => page.evaluate(() => (window as unknown as { __built: number }).__built);
type State = { myId: string; snap?: { players: { id: string; alive: boolean; deaths: number }[]; bags: unknown[] } };
const me = (page: Page) => page.evaluate(() => {
  const s = (window as unknown as { __state?: () => State }).__state?.();
  return s?.snap?.players.find((p) => p.id === s.myId);
});

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

test('no shader is built while a match is played', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 640, height: 360 } });
  const page = await context.newPage();
  await page.addInitScript(() => {
    localStorage.setItem('fps.settings', '{"quality":"high"}'); // shadows, reflections: the dearest shaders
    const w = window as unknown as { __built: number };
    w.__built = 0;
    const gl = WebGL2RenderingContext.prototype;
    const link = gl.linkProgram;
    gl.linkProgram = function (program) {
      w.__built++;
      return link.call(this, program);
    };
  });
  await page.goto('/');
  await page.click('[data-open="play"]');
  await page.click('#tabCreate');
  await page.fill('[data-form="create"] [data-player-name]', 'Hana');
  await page.selectOption('#bots', '');
  await page.click('#create');
  await expect(page.locator('#weapon')).toHaveText('Assault Rifle', { timeout: 600_000 });
  await page.click('#resume');
  await expect(page.locator('#menu')).toBeHidden();
  await page.waitForTimeout(3000);
  const loaded = await built(page);

  const press = async (key: string, ms = 1500) => {
    await page.keyboard.down(key);
    await page.waitForTimeout(ms);
    await page.keyboard.up(key);
    await page.waitForTimeout(ms);
  };
  const shoot = async () => {
    await page.mouse.down();
    await page.waitForTimeout(1500);
    await page.mouse.up();
    await page.waitForTimeout(1500);
  };
  for (const gun of ['Digit1', 'Digit2', 'Digit3']) {
    await press(gun, 700);
    await shoot();
  }
  await press('Digit2', 700);
  await press('KeyQ', 2000); // the scope
  await press('Digit4', 700); // a grenade in hand
  await press('KeyF', 2000); // a flash
  // look at the floor and throw: the blast, then my own death and the bag it leaves
  await page.evaluate(() => (window as unknown as { __face: (yaw: number) => void }).__face(0));
  await page.evaluate(() => window.dispatchEvent(new MouseEvent('mousemove', { movementY: 4000 })));
  for (let i = 0; i < 2; i++) {
    await press('KeyG', 1500);
    await page.waitForTimeout(3000);
  }
  await expect.poll(async () => (await me(page))?.deaths, { timeout: 120_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(3000);

  expect(await built(page) - loaded).toBe(0);
});
