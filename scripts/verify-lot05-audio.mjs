/**
 * Lot 05/06 native Web Audio engine verification script.
 * Usage: MC_AUDIO_URL=http://localhost:5173 node scripts/verify-lot05-audio.mjs
 */

import { chromium } from '@playwright/test';

const url = process.env.MC_AUDIO_URL ?? 'http://127.0.0.1:4173';

const browser = await chromium.launch({
  headless: true,
  args: [
    '--autoplay-policy=no-user-gesture-required',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--no-sandbox',
  ],
});

try {
  const page = await browser.newPage();
  await page.goto(`${url}/?debug=qa&renderScale=0.15`, { waitUntil: 'networkidle' });
  await page.click('#mc-btn-explore');
  await page.keyboard.down('Space');
  await page.waitForSelector('[data-testid="game-hud"]', { timeout: 6000 });
  await page.keyboard.up('Space');

  // Toggle flashlight and open journal to trigger procedural audio recipes
  await page.keyboard.press('KeyF');
  await page.keyboard.press('KeyJ');
  await page.waitForTimeout(300);

  const audio = await page.evaluate(() => window.__MC_QA__.snapshot().audio);
  if (audio.recipeCount < 56) {
    throw new Error(`Expected >= 56 audio recipes, got ${audio.recipeCount}`);
  }
  if (Object.keys(audio.buses).length !== 6) {
    throw new Error(`Expected 6 audio buses, got ${Object.keys(audio.buses).length}`);
  }
  if (audio.playedCount < 2) {
    throw new Error(`Expected audio playback events, got ${audio.playedCount}`);
  }

  console.log(JSON.stringify({ status: 'OK', audio }, null, 2));
} finally {
  await browser.close();
}
