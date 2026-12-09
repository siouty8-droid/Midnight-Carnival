import { expect, test } from '@playwright/test';

type PerfQa = {
  snapshot: () => {
    resetCount: number;
    render: { emaFrameMs: number; scalingLevel: number };
  };
};

test('perf: software Chromium QA frametime benchmark on testRoom + park 10 resets', async ({ page }) => {
  // 1. Validation room at reduced QA scale
  await page.goto('/?testRoom=1&debug=qa&renderScale=0.1');
  await expect(page.getByTestId('game-hud')).toBeVisible();
  await page.waitForTimeout(1200);
  const trMetrics = await page.evaluate(() => (window as unknown as { __MC_QA__: PerfQa }).__MC_QA__.snapshot().render);
  expect(trMetrics.emaFrameMs).toBeGreaterThan(0);
  expect(trMetrics.emaFrameMs).toBeLessThan(250);

  // 2. Full 7-sector park + 10 resets without leaking frame time
  await page.goto('/?debug=qa&explore=1&renderScale=0.1');
  await expect(page.getByTestId('game-hud')).toBeVisible();
  await page.waitForTimeout(800);

  for (let i = 0; i < 10; i++) {
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('pause-modal')).toBeVisible();
    await page.click('#mc-pause-restart');
    await expect(page.getByTestId('game-hud')).toBeVisible();
  }

  await page.waitForTimeout(800);
  const parkSnap = await page.evaluate(() => (window as unknown as { __MC_QA__: PerfQa }).__MC_QA__.snapshot());
  expect(parkSnap.resetCount).toBe(10);
  expect(parkSnap.render.emaFrameMs).toBeGreaterThan(0);
  expect(parkSnap.render.emaFrameMs).toBeLessThan(300);
});
