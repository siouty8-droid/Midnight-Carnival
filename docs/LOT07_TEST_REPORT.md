# Rapport de réception — Lot 07 (v0.7.0-rc.1)

## Vérifications exécutées et validées
| Commande | Résultat | Détails mesurés |
|---|---|---|
| `npm run typecheck` | PASS | TypeScript 6.0.2 strict (`0` erreur) |
| `npm run build` | PASS | Vite 8.3.4 (`dist/` autonome, chunk Babylon séparé, `0` ressource distante) |
| `npm audit --omit=dev` | PASS | `0` vulnérabilité sur les dépendances de production |
| `npm test` | PASS | 12 tests (physique capsule/rampes/abris, inventaire 2 emplacements, IA Directeur, stockage JSON + **150 parcours réels du Pilote** sur 50 seeds × 3 sorties) |
| `npm run test:seeds` | PASS | **1 000 seeds** vérifiées : déterminisme 5 streams PRNG + solvabilité constructive des 3 sorties (`portal`, `cyclone`, `wheel`) |
| `npm run test:smoke` | PASS | Menu principal, WebGL2, intro skippable, Visite libre, `?debug=qa` (`snapshot`, `layout`, `pathTo`) — `0` erreur console |
| `npm run test:e2e` | PASS | 4 scénarios : Directeur (rig 32 nœuds) + Carnet + Pause + 10 resets, overlay `?layout=1&nav=E&light=day&spawn=B`, Pilote temps réel, salle `?testRoom=1` |
| `npm run test:perf` | PASS | Benchmark Chromium logiciel SwiftShader (`?renderScale=0.1`) salle + parc avec 10 resets consécutifs |
| `node scripts/verify-production.mjs` | PASS | `park-6` / `replay-6`, `emaFrameMs ≈ 44 ms` en rendu logiciel, `pathC = 82.6 m`, `pathG = 53.58 m` |
| `node scripts/verify-lot05-audio.mjs` | PASS | AudioContext `running`, 6 bus actifs, 56 recettes procédurales, spatialisation `HRTF` |
