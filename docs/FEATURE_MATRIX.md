# Matrice des fonctionnalités — Midnight Carnival (v0.7.0-rc.1)

| Domaine | Détail vérifié | Source |
|---|---|---|
| Secteurs & Géométrie | 7 secteurs (A–G + Dispatch −1), 4 rampes, 7 abris bas, `?testRoom=1` | `src/world/dimensions.ts` |
| Physique | Capsule indépendante Babylon, endurance ~5,5 s / ~4,5 s, accroupi persistant sous plafond bas | `src/physics/capsule.ts` |
| Objets & Inventaire | 12 catégories, 2 emplacements avec échange, badges/clés réutilisables, pièces installables | `src/gameplay/catalog.ts`, `src/gameplay/inventory.ts` |
| Sorties & Coffres | Portail du Parvis, Cyclone Express (45 s), Nacelle de la Roue (12 s), 3 coffres (clé/secours, clavier, électrique) | `src/gameplay/gameState.ts` |
| Attractions bruyantes | Carrousel (20 s), Miroirs (coulisses), Théâtre (costumes), Pompes (corridor Laguna) | `src/gameplay/gameState.ts` |
| Le Directeur | Rig 32 nœuds, 3 LOD, bruit atténué par murs, Cauchemar prédiction 3 s observée, Final Bell 8:00 | `src/gameplay/director.ts`, `src/world/directorMesh.ts` |
| Audio & Lore | 6 bus, 56 recettes procédurales, HRTF/stéréo, voix FR + sous-titres, 8 cassettes + épilogue | `src/audio/audioEngine.ts` |
| Rejouabilité (Lot 06) | Pilote physique (150 parcours), fantômes PB + splits, Nv. 1–40, 24 succès (6 secrets), 8 modificateurs, quotidienne UTC, import/export JSON | `src/player/autopilot.ts`, `src/run/*` |
| Rendu & QA (Lot 07) | 3 presets, résolution adaptative, récupération WebGL2, `?debug=qa` (`snapshot`, `layout`, `pathTo`) | `src/render/presets.ts`, `src/core/gameApp.ts` |
