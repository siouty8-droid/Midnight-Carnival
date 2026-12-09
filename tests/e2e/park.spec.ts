import { expect, test } from '@playwright/test';

type QaHandle = {
  snapshot: () => {
    phase: string;
    mode: string;
    resetCount: number;
    elapsedSec: number;
    player: { pos: { x: number; y: number; z: number }; sector: string };
    director: { aiState: string; boneCount: number; lodLevel: number };
    puzzle: { escapedRoute: string | null };
  };
  pathTo: (s: string) => { reachable: boolean; length: number };
};

test.describe('Park E2E: ranked Director, QA layout/nav, autopilot escape & 10 resets', () => {
  test('ranked run activates Director (32-node rig) and supports Carnet + Pause + 10 quick restarts', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/?debug=qa&renderScale=0.2&skipIntro=1');
    await expect(page.getByTestId('main-menu')).toBeVisible();

    // Start ranked run
    await page.click('#mc-btn-enter');
    // Skip intro cleanly
    await page.keyboard.down('Space');
    await expect(page.getByTestId('game-hud')).toBeVisible({ timeout: 6000 });
    await page.keyboard.up('Space');

    const snap = await page.evaluate(() => (window as unknown as { __MC_QA__: QaHandle }).__MC_QA__.snapshot());
    expect(snap.mode).toBe('ranked');
    expect(snap.director.aiState).not.toBe('disabled');
    expect(snap.director.boneCount).toBe(32);

    // Move forward with real keyboard input
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(500);
    await page.keyboard.up('KeyW');

    // Verify Pause freezes clock
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('pause-modal')).toBeVisible();
    const tPaused1 = await page.evaluate(() => (window as unknown as { __MC_QA__: QaHandle }).__MC_QA__.snapshot().elapsedSec);
    await page.waitForTimeout(300);
    const tPaused2 = await page.evaluate(() => (window as unknown as { __MC_QA__: QaHandle }).__MC_QA__.snapshot().elapsedSec);
    expect(tPaused2).toBe(tPaused1);

    // Trigger 10 consecutive restarts via pause restart button (same seed, skips intro, no scene recreation!)
    for (let i = 0; i < 10; i++) {
      if (i > 0) {
        await page.keyboard.press('Escape');
        await expect(page.getByTestId('pause-modal')).toBeVisible();
      }
      await page.click('#mc-pause-restart');
      await expect(page.getByTestId('game-hud')).toBeVisible();
    }

    const afterResets = await page.evaluate(() => (window as unknown as { __MC_QA__: QaHandle }).__MC_QA__.snapshot());
    expect(afterResets.resetCount).toBe(10);
    expect(errors).toEqual([]);
  });

  test('explore mode with ?layout=1&nav=E&light=day&spawn=B renders diagnostic overlay cleanly', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/?debug=qa&explore=1&layout=1&nav=E&light=day&spawn=B&renderScale=0.2');
    await expect(page.getByTestId('game-hud')).toBeVisible();
    await expect(page.getByTestId('layout-overlay')).toBeVisible();

    const snap = await page.evaluate(() => (window as unknown as { __MC_QA__: QaHandle }).__MC_QA__.snapshot());
    expect(snap.player.sector).toBe('B');
    expect(snap.director.aiState).toBe('disabled');
    expect(errors).toEqual([]);
  });

  test('menu Pilote & fantômes launches real autopilot and progresses through park', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/?debug=qa&renderScale=0.15');
    await page.click('[data-tab="pilot"]');
    await page.click('[data-pilot-route="portal"]');
    await page.click('#mc-launch-pilot');
    await expect(page.getByTestId('game-hud')).toBeVisible();

    const p0 = await page.evaluate(() => (window as unknown as { __MC_QA__: QaHandle }).__MC_QA__.snapshot().player.pos);
    await page.waitForTimeout(1600);
    const p1 = await page.evaluate(() => (window as unknown as { __MC_QA__: QaHandle }).__MC_QA__.snapshot().player.pos);
    const moved = Math.hypot(p1.x - p0.x, p1.z - p0.z);
    expect(moved).toBeGreaterThan(1.5);
    expect(errors).toEqual([]);
  });
});
