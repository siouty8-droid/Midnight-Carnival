# Limites et compromis techniques — Midnight Carnival (v0.7.0-rc.1)

- **Rendu 100 % WebGL2 sans WebGPU** : WebGL2 est l’unique chemin livré pour garantir une compatibilité maximale sur navigateurs desktop.
- **Actifs 100 % procéduraux** : toutes les textures sont générées sur HTML5 Canvas (`src/render/textures.ts`) et tous les sons synthétisés via Web Audio (`src/audio/audioEngine.ts`), sans aucun chargement réseau externe.
- **Voix française locale** : la synthèse vocale utilise `window.speechSynthesis` (`fr-FR`) si le système possède une voix installée ; les sous-titres restent systématiquement synchronisés pour les systèmes sans voix locale.
- **Benchmarks QA en rendu logiciel** : `npm run test:perf` mesure les frametimes sur Chromium SwiftShader à `?renderScale=0.1` afin de détecter les régressions et fuites après 10 resets ; ces chiffres ne remplacent pas un profilage sur GPU dédié.
- **Planner temporel du Pilote** : les temps théoriques annoncés dans *Pilote & fantômes* reposent sur le graphe marchable et les durées d’actions ; les 150 parcours de `tests/unit/autopilot.test.ts` valident l’exécution réelle sur la capsule physique.
