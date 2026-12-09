# Avancement vérifié — Midnight Carnival (v0.7.0-rc.1)

- Architecture modulaire complète (`src/core`, `src/physics`, `src/world`, `src/render`, `src/gameplay`, `src/player`, `src/run`, `src/audio`, `src/ui`)
- Dépendances verrouillées (`@babylonjs/core@9.30.0`, `vite@8.3.4`, `typescript@6.0.2`, `vitest@4.1.11`, `@playwright/test@1.61.1`)
- Zéro vulnérabilité sur les dépendances de production (`npm audit --omit=dev`)
- Campagne 1 000 seeds × 3 sorties + 5 streams PRNG validée (`npm run test:seeds`)
- Campagne 150 parcours Pilote sur capsule physique réelle validée (`npm test`)
- Réception automatisée Playwright (`test:smoke`, `test:e2e`, `test:perf`) et scripts de vérification production/audio (`scripts/verify-production.mjs`, `scripts/verify-lot05-audio.mjs`, `scripts/verify-lot06-audio.mjs`)
- Correctifs majeurs : résolution complète du blocage du Directeur (deadlock `0.25..0.45 m`, collisions cylindriques, string-pulling anti-retour, approche des zones verrouillées), synchronisation horloge unique physique/IA/chrono, correction auto-skip outro, blocage interactions/dépôts en vol Nacelle, ligne de vue des interactions
- Améliorations visuelles, audio et sensations : 15 matériaux procéduraux + normal maps (`bumpTexture`), murs UV droits à l'échelle métrique (`wrap: true` + `faceUV`), éclairage dynamique par proximité caméra (secteurs A..G tous éclairés), 12 modèles 3D d'objets + 8 cassettes + 20 stations réactives, rig Directeur 32 nœuds articulé à foulée dynamique, caméra fluide (head-bob continu, ressort d'atterrissage, roulis latéral, FOV sprint), audio procédural zéro-GC (56 recettes distinctes)
