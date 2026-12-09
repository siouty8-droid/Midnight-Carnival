import { expect, test } from '@playwright/test';

test('smoke: loads production menu, WebGL2 canvas, and launches Visite libre with QA API', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });

  await page.goto('/?debug=qa&renderScale=0.2');
  await expect(page.getByTestId('main-menu')).toBeVisible();
  await expect(page.locator('#render-canvas')).toBeVisible();

  // Launch Visite libre
  await page.click('#mc-btn-explore');
  await expect(page.getByTestId('cinema-overlay')).toBeVisible();

  // Skip intro via holding Space (0.65s) until HUD appears
  await page.keyboard.down('Space');
  await expect(page.getByTestId('game-hud')).toBeVisible({ timeout: 6000 });
  await page.keyboard.up('Space');

  const qa = await page.evaluate(() => {
    const api = (window as unknown as { __MC_QA__: { snapshot: () => Record<string, unknown>; layout: () => Record<string, unknown>; pathTo: (s: string) => { reachable: boolean; length: number } } }).__MC_QA__;
    return {
      snap: api.snapshot(),
      layout: api.layout(),
      pathE: api.pathTo('E'),
    };
  });

  expect(qa.snap.mapId).toBe('park-6');
  expect(qa.snap.mode).toBe('explore');
  expect((qa.snap.director as { aiState: string }).aiState).toBe('disabled');
  expect((qa.layout.sectors as unknown[]).length).toBe(7);
  expect(qa.pathE.reachable).toBe(true);
  expect(qa.pathE.length).toBeGreaterThan(20);
  expect(errors).toEqual([]);
});
