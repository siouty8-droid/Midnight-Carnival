/**
 * Reproducible production build verification against `npm run preview -- --port 4173`.
 * Usage: node scripts/verify-production.mjs
 */

import { chromium } from '@playwright/test';

const url = process.env.MC_PROD_URL ?? 'http://127.0.0.1:4173';

const browser = await chromium.launch({
  headless: true,
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--no-sandbox',
  ],
});

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });

  await page.goto(`${url}/?debug=qa&explore=1&renderScale=0.2`, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid="game-hud"]', { timeout: 15000 });

  const info = await page.evaluate(() => {
    const api = window.__MC_QA__;
    return {
      snap: api.snapshot(),
      pathC: api.pathTo('C'),
      pathG: api.pathTo('G'),
    };
  });

  if (errors.length > 0) {
    throw new Error(`Console/page errors detected:\n${errors.join('\n')}`);
  }
  if (!info.pathC.reachable || !info.pathG.reachable) {
    throw new Error('Expected sectors C and G to be reachable from Parvis spawn');
  }

  console.log(
    JSON.stringify(
      {
        status: 'OK',
        url,
        mapId: info.snap.mapId,
        rulesId: info.snap.rulesId,
        render: info.snap.render,
        pathC: info.pathC.length,
        pathG: info.pathG.length,
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
