# Avancement vérifié — Midnight Carnival (v0.7.0-rc.1)

- Architecture modulaire complète (`src/core`, `src/physics`, `src/world`, `src/render`, `src/gameplay`, `src/player`, `src/run`, `src/audio`, `src/ui`)
- Dépendances verrouillées (`@babylonjs/core@9.30.0`, `vite@8.3.4`, `typescript@6.0.2`, `vitest@4.1.11`, `@playwright/test@1.61.1`)
- Zéro vulnérabilité sur les dépendances de production (`npm audit --omit=dev`)
- Campagne 1 000 seeds × 3 sorties + 5 streams PRNG validée (`npm run test:seeds`)
- Campagne 150 parcours Pilote sur capsule physique réelle validée (`npm test`)
- Réception automatisée Playwright (`test:smoke`, `test:e2e`, `test:perf`) et scripts de vérification production/audio (`scripts/verify-production.mjs`, `scripts/verify-lot05-audio.mjs`, `scripts/verify-lot06-audio.mjs`)
