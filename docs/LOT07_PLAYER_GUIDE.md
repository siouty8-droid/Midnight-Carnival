# Guide du Lot 07 — Rendu, Diagnostics et Récupération

## Presets de rendu
- **Bas (Compatibilité)** : mise à l’échelle matérielle `1.5`, 4 lanternes actives, brouillard rapproché (`46 m`), budget `28 ms/frame`.
- **Moyen (Équilibré)** : mise à l’échelle `1.15`, 8 lanternes actives, brouillard `68 m`, budget `22 ms/frame`.
- **Élevé (Atmosphère)** : résolution native (`1.0`), 14 lanternes actives sur les 7 secteurs, brouillard `92 m`, budget `18 ms/frame`.

## Résolution adaptative et récupération WebGL2
- La résolution adaptative ajuste automatiquement `hardwareScalingLevel` entre le niveau du preset et `2.2` si le temps de trame dépasse la cible.
- En cas de perte de contexte (`webglcontextlost`), la scène conserve son état et réapplique automatiquement le preset lors de `webglcontextrestored`.
- Le paramètre QA `?debug=qa&renderScale=0.1` force une résolution fixe sans altérer la simulation physique.

## Diagnostic en lecture seule (`?debug=qa`)
`window.__MC_QA__` expose trois méthodes en lecture seule :
- `snapshot()` : état complet joueur, inventaire, portes, énigmes, Directeur (32 nœuds / 3 LOD), audio (6 bus, 56 recettes), rendu et compteur de resets.
- `layout()` : secteurs A–G, rampes, 7 abris bas et graphe de navigation.
- `pathTo('E')` : calcule un chemin marchable A* vers un secteur sans déplacer aucun personnage.
