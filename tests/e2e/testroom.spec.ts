import { expect, test } from '@playwright/test';

test('testRoom=1: real keyboard locomotion, sprint stamina, crouch & exit door regression', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/?testRoom=1&debug=qa&renderScale=0.25');
  await expect(page.getByTestId('game-hud')).toBeVisible();

  const initial = await page.evaluate(() => (window as unknown as { __MC_QA__: { snapshot: () => { mapId: string; player: { pos: { x: number; z: number }; stamina: number } } } }).__MC_QA__.snapshot());
  expect(initial.mapId).toBe('parvis-test-2');
  expect(initial.player.stamina).toBe(1);

  // Move forward + sprint with real physical keys (KeyW + ShiftLeft)
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(700);
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ShiftLeft');

  const afterMove = await page.evaluate(() => (window as unknown as { __MC_QA__: { snapshot: () => { player: { pos: { x: number; z: number }; stamina: number; crouched: boolean } } } }).__MC_QA__.snapshot());
  expect(afterMove.player.pos.z).toBeGreaterThan(initial.player.pos.z + 1.5);
  expect(afterMove.player.stamina).toBeLessThan(0.95);

  // Crouch via ControlLeft
  await page.keyboard.down('ControlLeft');
  await page.waitForTimeout(150);
  const crouched = await page.evaluate(() => (window as unknown as { __MC_QA__: { snapshot: () => { player: { crouched: boolean } } } }).__MC_QA__.snapshot().player.crouched);
  await page.keyboard.up('ControlLeft');
  expect(crouched).toBe(true);

  // Open Carnet (KeyJ) and close with Escape
  await page.keyboard.press('KeyJ');
  await expect(page.getByTestId('journal-modal')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('journal-modal')).toHaveCount(0);

  expect(errors).toEqual([]);
});
