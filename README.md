# Midnight Carnival — Le parc qui refuse de fermer

FPS d’horreur et de speedrun original, solo, procédural. **Livraison actuelle : lot 07, version 0.7.0 release candidate — optimisation du rendu et réception automatisée.** Douze catégories d’objets, coffres à clé/clavier/alimentation, indices conservés dans le carnet, fusibles et réparations installables un par un. Sept secteurs reliés, train Cyclone, transit de nacelle de 12 secondes, carrousel, théâtre, miroirs et pompes interactifs. Le Directeur patrouille en run classée, enquête sur les bruits et poursuit le joueur réellement visible. La visite libre reste sans monstre ; une intro de 30 secondes et trois fins de 8 secondes accompagnent les expéditions. Huit cassettes facultatives racontent la dernière nuit du parc.

Les trois presets, la résolution adaptative, la récupération graphique et le diagnostic sont décrits dans [le guide du lot 07](docs/LOT07_PLAYER_GUIDE.md). Les preuves et limites figurent dans [son rapport de réception](docs/LOT07_TEST_REPORT.md).

## Lancer

Prérequis : Node.js 22.12+ (Node.js 24 LTS recommandé, vérifié sur 24.19.0), npm, navigateur desktop avec WebGL2 et accélération graphique.

```bash
git clone https://github.com/siouty8-droid/Midnight-carnival.git
cd Midnight-carnival
npm install
npm run dev
```

Si les sources sont déjà extraites sur l'ordinateur, ouvrir le terminal dans le dossier qui contient `package.json`, puis lancer `npm install` et `npm run dev`. `npm ci` peut remplacer `npm install` pour reproduire exactement le lockfile.

Ouvrir l'adresse affichée par Vite, normalement `http://localhost:5173`. Internet sert uniquement à l'installation initiale des dépendances. Le jeu ne charge aucune ressource distante et n'a pas besoin de compte.

```bash
npm run build
npm run preview
```

Le dossier `dist/` est autonome et se sert avec n'importe quel serveur HTTP statique. Ne pas ouvrir `index.html` en `file://` : les modules JavaScript nécessitent HTTP. Après `npm run build`, le build peut aussi être servi avec `python -m http.server 8080 --directory dist`, puis `http://localhost:8080`.

## Jouer à ce chapitre

Choisir une seed, puis **Entrer dans le parc** (dix minutes, résultat et PB) ou **Visite libre** (objectifs identiques, sans limite ni record). Les records 0.6 et 0.7 utilisent les règles `replay-6` et la carte `park-6`, séparés des anciens prototypes.

- **Portail du Parvis** : badge cuivre → bureau des guichets → première moitié du code. Clé du guichet ou code de secours → coffre des registres → deuxième moitié. Installer les fusibles A et B au dispatch du niveau −1, saisir le code bureau puis registres sous l’horloge, franchir les vantaux.
- **Cyclone Express** : badge azur ou détour arrière → atelier. Lire le billet des Illusions et ouvrir le coffre à clavier pour la courroie. Installer manivelle et courroie dans le convoyeur ; récupérer le levier dans la salle des opérateurs. Démarrer un cycle, gravir le quai et suivre la galerie ouverte pendant 45 secondes. Abaisser le frein de secours, descendre vers la route.
- **Nacelle de la Roue** : ticket perforé → cabine du superviseur ; badge carmin ou code du panneau → autorisation. Installer batterie et bobine, provenant du coffre électrique du dispatch. Gravir le belvédère, embarquer pour 12 secondes, ouvrir la trappe du palier extérieur et descendre la passerelle.

Viser un objet ou une commande à moins de 2,25 m, puis **E** ; maintenir E pour les installations et les actions longues. **1 / 2 / molette** choisit l’emplacement, **G** pose l’objet, **J** ou **Tab** ouvre le carnet. Quand les deux emplacements sont pleins, ramasser échange l’objet sélectionné avec celui au sol. Les badges et clés sont réutilisables ; les pièces installées libèrent leur emplacement. La consultation des notes et des claviers laisse le chrono avancer ; Échap ferme leur panneau. La pause ordinaire fige toute la simulation.

Les attractions optionnelles publient des événements de bruit ; le carrousel joue 20 secondes, les miroirs ouvrent les coulisses, le théâtre ouvre le passage des costumes et les pompes ouvrent le corridor de Laguna. Ces sons attirent maintenant le Directeur suivant leur distance et les murs. Voir [le guide du Directeur](docs/LOT04_PLAYER_GUIDE.md), [le rapport du lot 04](docs/LOT04_TEST_REPORT.md) et [le guide des routes](docs/LOT03_PLAYER_GUIDE.md) et [le rapport du lot 03](docs/LOT03_TEST_REPORT.md).

La salle du premier prototype reste disponible avec `?testRoom=1` pour les régressions de locomotion ; les portes d’essai ont disparu du parc principal.

## Commandes par défaut

| Action | AZERTY | QWERTY |
|---|---|---|
| Déplacement | Z Q S D | W A S D |
| Regard | Souris ; flèches en secours | Identique |
| Sprint | Maj gauche | Identique |
| Accroupir | Ctrl gauche | Identique |
| Saut | Espace | Identique |
| Interagir / maintenir une action | E | Identique |
| Sélectionner un objet | 1 / 2 / molette | Identique |
| Poser l’objet sélectionné | G | Identique |
| Carnet et indices | J / Tab | Identique |
| Lampe | F | Identique |
| Regarder derrière | C (maintenir) | Identique |
| Recommencer la même seed | R (maintenir 0,5 s) | Identique |
| Pause | Échap | Identique |

Le clavier utilise les **positions physiques `KeyboardEvent.code`**. Sélectionner son clavier dans Options adapte les libellés ; chaque action est remappable. Le sprint commence à jauge pleine, s'épuise en environ 5,5 s et récupère en environ 4,5 s. Sous un plafond bas, la posture reste accroupie même après relâchement de Ctrl.

Cliquer dans la scène capture la souris. Si le navigateur refuse le pointer lock, cliquer et glisser pour regarder, ou utiliser les flèches. La perte de focus ou du pointer lock met en pause. Le chrono soustrait les pauses.

## Options et données locales

Sensibilité, inversion Y, FOV 65–105°, réduction du mouvement caméra, six bus audio, spatialisation HRTF/stéréo, sous-titres, contraste, taille du texte, flashes réduits, trois presets de rendu et remapping sont persistants. Les cassettes utilisent `mc_lore_v1` ; leur écoute laisse le chrono avancer. Les réglages sont sous `mc_settings_v1`, les résultats sous `mc_save_v1`. Les runs d'entraînement ne créent aucun PB. Les PB du prototype utilisent `prototype-2` et `park-2`. La salle de diagnostic utilise `parvis-test-2` : ses temps restent séparés de ceux du parc et des versions futures.

## Vérifier

```bash
npx playwright install chromium
npm run typecheck
npm run build
npm test
npm run test:smoke
npm run test:e2e
npm run test:seeds
npm run test:perf
```

- `test:seeds` vérifie le déterminisme de 1 000 seeds sur cinq streams, les trois sorties sur 1 000 seeds et les plans exécutables dans les transactions réelles à deux emplacements. Le solveur de solvabilité reste constructif ; le lot 06 ajoute un planner temporel approximatif et 150 parcours du pilote avec la physique réelle.
- `test:e2e` vérifie les trois routes finales en visite libre, le Directeur en run classée et le parc ; il conserve les régressions de la salle du lot 01. Les parcours et loquets utilisent le vrai clavier ; l'API d'inspection calcule des chemins et lit les états.
- `test:perf` conserve le benchmark de la salle de validation. Le scénario de resets de `park.spec.ts` mesure le parc. Ces tests mesurent les frametimes en Chromium logiciel à résolution QA réduite et vérifient dix resets. Ces chiffres ne prouvent pas les performances sur GPU réel.
- La vérification du build compilé est reproductible avec `npm run preview -- --port 4173`, puis `node scripts/verify-production.mjs` dans un autre terminal.
- `npm run check` enchaîne les checks du lot actuel. Les preuves actuelles sont dans [docs/LOT06_TEST_REPORT.md](docs/LOT06_TEST_REPORT.md), celles du premier lot dans [docs/TEST_REPORT.md](docs/TEST_REPORT.md).

## Debug et architecture

`?debug=qa` expose un diagnostic en lecture seule : `snapshot()`, `layout()` et `pathTo('C')`. Le dernier renvoie les points et la longueur d’un chemin marchable vers un secteur ; il ne déplace aucun personnage.

- `?explore=1` : démarrer directement en visite libre.
- `?debug=qa&explore=1&layout=1` : carte des secteurs, portails, rampes et position actuelle, avec compteur FPS.
- `?debug=qa&explore=1&spawn=B` : point de départ de diagnostic dans un secteur A à G ; `view=2` choisit un autre cadrage.
- `?debug=qa&explore=1&nav=E&layout=1` : afficher un chemin calculé vers Laguna sur la carte.
- `?debug=qa&explore=1&light=day` : éclairage de jour pour inspecter la géométrie.
- `?debug=qa&renderScale=0.1` : réduire le framebuffer pour les tests en rendu logiciel, sans modifier la simulation.
- `?testRoom=1` : ancienne salle de validation utilisée par les tests de locomotion et de sorties.

Les points de départ de diagnostic restent réservés à la visite libre avec `debug`. Une run classée démarre toujours à l’entrée. Les 28 captures de secteurs utilisent les cadrages de diagnostic avec le rendu normal du preset moyen, et ne constituent pas une preuve de progression gameplay. [Ouvrir la galerie du parc](docs/CAPTURES_LOT02.md) et [les vues du lot 03](docs/CAPTURES_LOT03.md).

`src/core` initialise le moteur et possède les listeners. `src/physics` reste indépendant de Babylon. `src/run` gère temps, états et records. `src/gameplay` possède le catalogue, les transactions d’objets et le solveur constructif. `src/world` construit meshes et colliders depuis les mêmes dimensions. `src/render` génère les textures Canvas. `src/player`, `src/audio` et `src/ui` consomment ces services. Le restart réinitialise les données sans recréer la scène ni les listeners.

Babylon **9.30.0**, Vite **8.3.4**, TypeScript **6.0.2**, Vitest **4.1.11**, Playwright **1.61.1** verrouillés dans `package-lock.json`. Imports Babylon explicites ; `Culling/ray` et les extensions Engine DynamicTexture/RenderTarget sont importés pour leurs enregistrements indispensables. WebGL2 est le seul chemin livré ; WebGPU est facultatif et non implémenté.

## Suite du projet

La découpe complète en sept lots et dix-huit phases est dans [docs/ROADMAP.md](docs/ROADMAP.md). L'avancement vérifié est dans [docs/PROGRESS.md](docs/PROGRESS.md), la matrice dans [docs/FEATURE_MATRIX.md](docs/FEATURE_MATRIX.md) et les simplifications dans [docs/COMPROMISES.md](docs/COMPROMISES.md).

Prochaine étape : lot 07, optimisation, compatibilité et réception finale (phases 17–18).

Projet initial : « Jeu midnight par ChatGPT et oam ».

## Lot 04 et dépendances corrigées

Le Directeur possède un rig de 32 os, trois LOD (9 012 / 4 644 / 1 744 triangles au lot 04 ; baguette cosmétique ajoutée au lot 06), des pas mécaniques directionnels, une détection progressive, une recherche limitée et des portes avec permissions. Sept abris physiques se traversent accroupi. En Cauchemar, l’interception utilise seulement une direction réellement observée, avec trois secondes de délai. À 8:00, Final Bell augmente la pression sans révéler votre position. Une capture termine la run sans grade ni PB.

Vite **8.3.4** et Vitest **4.1.11** corrigent les trois alertes npm (deux modérées, une élevée). Le lockfile est mis à jour. Après récupération du dépôt, exécuter `npm install`, puis `npm audit` et `npm run dev`. Ne pas lancer `npm audit fix --force` : les versions corrigées sont déjà verrouillées.

Les mesures d’IA sur géométrie réelle sont des simulations CPU accélérées ; les essais Chromium utilisent les vraies entrées. Le lot 05 ajoute le mix et les cinématiques. Une voix française locale du système est utilisée si disponible ; les textes restent accessibles sur les systèmes sans voix locale. Voir [l’architecture](docs/LOT04_ARCHITECTURE.md), [les limites](docs/COMPROMISES.md) et les captures du vrai moteur.

## Lot 05 — Les voix de la dernière nuit

L’intro se passe en maintenant Espace ou Échap 0,65 seconde ; le redémarrage rapide la saute. Le chrono démarre au contrôle du joueur et s’arrête au déclenchement physique de la sortie, avant son film. Les huit cassettes sont visibles et ramassables dans le parc ; Archives donne accès à leurs transcriptions et à un épilogue quand la collection est complète.

Le mix comprend six bus, 56 recettes procédurales, HRTF/stéréo, atténuation par distance et obstacle, musique de proximité/poursuite/Final Bell et accents de carrousel en trois temps. Options contient les réglages de confort. Les réglages de confort restent dans Options ; Personnaliser propose maintenant les tenues et couleurs de lampe du lot 06. Le résultat affiche le trajet échantillonné de la partie et la cause de sa fin.

Voir [le guide](docs/LOT05_PLAYER_GUIDE.md), [l’architecture](docs/LOT05_ARCHITECTURE.md), [les captures](docs/CAPTURES_LOT05.md) et [les limites](docs/COMPROMISES.md). La vérification audio native est reproductible contre un serveur Vite sur 5185 avec `node scripts/verify-lot05-audio.mjs`.

Le diagnostic `?debug=qa&cinemaPreview=intro` (ou `portal`, `cyclone`, `wheel`) prévisualise une scène hors run, sans record. Les preuves des évasions utilisent séparément les vraies interactions et les sorties physiques.

## Lot 06 — Apprendre et rejouer

**Pilote & fantômes** lance une visite libre Rapide ou Démonstration vers le Portail, le Cyclone ou la Nacelle. Le pilote marche avec la capsule du joueur, vise et utilise les vraies interactions ; une entrée manuelle l’arrête et Échap le met en pause. Son temps théorique suit les chemins marchables et les mécanismes, avec une recherche annoncée approximative. Le mode entraînement ne donne aucun PB ni XP.

Les nouveaux PB enregistrent un fantôme translucide compatible avec la seed, sortie, difficulté, mode et versions ; comparaison globale et par split. **Sauvegarde** exporte/importe les records, fantômes, XP et archives en JSON validé, avec copie de secours avant import. Purge des fantômes et remise à zéro XP sont séparées des records/options.

**Progression** donne les niveaux 1–40 et 24 succès, dont six secrets. **Personnaliser** propose trois tenues du Directeur et six teintes de lampe à luminance égale, sans avantage physique. Les déblocages et l’anti-farm sont locaux. **Modes** combine huit modificateurs ou lance une seed quotidienne UTC ; classé, modifié et quotidien ont des tableaux séparés.

Voir [le guide](docs/LOT06_PLAYER_GUIDE.md), [l’architecture et les limites](docs/LOT06_ARCHITECTURE.md) et [les captures](docs/CAPTURES_LOT06.md). Les tests physiques de 150 parcours peuvent durer longtemps ; pour la logique courante : `npx vitest run --exclude tests/unit/autopilot.test.ts`. La campagne complète reste incluse dans `npm test`. Audio natif : `MC_AUDIO_URL=http://localhost:5173 node scripts/verify-lot06-audio.mjs`.
