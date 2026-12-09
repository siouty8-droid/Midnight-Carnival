/**
 * Complete French UI renderer for Midnight Carnival:
 * - Main Menu (Classé, Visite libre, Pilote & fantômes, Modes, Archives, Progression, Personnaliser, Sauvegarde, Options)
 * - In-Game HUD (Reticle, 2.25m interact prompt + hold bar, 2-slot inventory, stamina, clock, splits, subtitles, ?layout=1 map)
 * - Non-pausing panels (Carnet, Keypad, Note viewer) + Freezing Pause modal
 * - Intro/Outro letterbox cinema overlay + Result screen with sampled trajectory SVG
 */

import {
  type ActionName,
  DIRECTOR_OUTFITS,
  FLASHLIGHT_TINTS,
  type GameSettings,
  formatKeyCodeLabel,
} from '../core/settings';
import { getUtcDailySeed } from '../core/prng';
import { type ExitRouteId, ITEM_CATALOG, LORE_CASSETTES, LORE_EPILOGUE } from '../gameplay/catalog';
import { type DifficultyMode, type DirectorState } from '../gameplay/director';
import { type GameplayState, type InteractableTarget, type KeypadTargetId } from '../gameplay/gameState';
import { type CapsuleState } from '../physics/capsule';
import { type Vec3 } from '../physics/math';
import { type AutopilotStatus, type AutopilotStyle } from '../player/autopilot';
import { type ModifierId, RUN_MODIFIERS, type RunLaunchConfig } from '../run/modes';
import { ACHIEVEMENTS, levelFromXp } from '../run/progression';
import {
  INTRO_DURATION_SEC,
  INTRO_SKIP_HOLD_SEC,
  OUTRO_DURATION_SEC,
  type RunManager,
  type RunResultSummary,
  formatTimeClock,
} from '../run/runManager';
import {
  type LoreDataV1,
  type SaveDataV1,
  exportSaveBundle,
  getUnlockedLevel,
} from '../run/storage';
import { type SectorSpec, type WorldBlueprint } from '../world/dimensions';

export type MenuTab =
  | 'play'
  | 'pilot'
  | 'modes'
  | 'archives'
  | 'progression'
  | 'customize'
  | 'save'
  | 'options';

export interface ActiveKeypadModal {
  target: KeypadTargetId;
  title: string;
  expectedLength: number;
  hint: string;
  value: string;
  feedback: string;
}

export interface ActiveNoteModal {
  title: string;
  body: string;
}

export interface UiHandlers {
  onLaunchRun: (cfg: RunLaunchConfig) => void;
  onResume: () => void;
  onRestartSameSeed: () => void;
  onQuitToMenu: () => void;
  onUpdateSettings: (next: GameSettings) => void;
  onSubmitKeypad: (target: KeypadTargetId, code: string) => { ok: boolean; message: string };
  onCloseModal: () => void;
  onImportSave: (json: string) => { ok: boolean; message: string };
  onPurgeGhosts: () => void;
  onResetXp: () => void;
  onPlayCassetteVoice: (text: string) => void;
  onStartRemap: (action: ActionName) => void;
  onComputePilotEstimate: (seed: string, route: ExitRouteId) => { solvable: boolean; timeSec: number; dist: number };
}

export class AppUi {
  private readonly root: HTMLElement;
  private readonly handlers: UiHandlers;

  menuTab: MenuTab = 'play';
  selectedSeed = 'MINUIT-07';
  selectedDifficulty: DifficultyMode = 'standard';
  selectedModifiers = new Set<ModifierId>();
  selectedPilotRoute: ExitRouteId = 'portal';
  selectedPilotStyle: AutopilotStyle = 'fast';

  journalOpen = false;
  keypadModal: ActiveKeypadModal | null = null;
  noteModal: ActiveNoteModal | null = null;
  remappingAction: ActionName | null = null;

  subtitleText = '';
  subtitleTimer = 0;
  saveStatusMessage = '';

  // Cached DOM containers to avoid rebuilding HUD 60 times/second
  private lastScreenKey = '';
  private hudRefs: Record<string, HTMLElement | null> = {};
  private layoutCanvas: HTMLCanvasElement | null = null;

  constructor(root: HTMLElement, handlers: UiHandlers) {
    this.root = root;
    this.handlers = handlers;
  }

  showSubtitle(text: string, durationSec = 3.2): void {
    this.subtitleText = text;
    this.subtitleTimer = durationSec;
  }

  tickSubtitle(dt: number): void {
    if (this.subtitleTimer > 0) {
      this.subtitleTimer = Math.max(0, this.subtitleTimer - dt);
      if (this.subtitleTimer === 0) this.subtitleText = '';
    }
  }

  applyAccessibilityClasses(settings: GameSettings): void {
    document.body.classList.toggle('mc-high-contrast', settings.highContrast);
    document.body.classList.toggle('mc-reduced-flashes', settings.reducedFlashes);
    document.body.classList.toggle('mc-text-large', settings.textSize === 'large');
    document.body.classList.toggle('mc-text-xl', settings.textSize === 'xl');
  }

  hasNonPausingModal(): boolean {
    return this.journalOpen || this.keypadModal !== null || this.noteModal !== null;
  }

  closeModals(): void {
    this.journalOpen = false;
    this.keypadModal = null;
    this.noteModal = null;
    this.lastScreenKey = '';
  }

  openKeypad(target: KeypadTargetId, title: string, expectedLength: number, hint: string): void {
    this.journalOpen = false;
    this.noteModal = null;
    this.keypadModal = { target, title, expectedLength, hint, value: '', feedback: '' };
    this.lastScreenKey = '';
  }

  openNote(title: string, body: string): void {
    this.journalOpen = false;
    this.keypadModal = null;
    this.noteModal = { title, body };
    this.lastScreenKey = '';
  }

  toggleJournal(): void {
    if (this.keypadModal || this.noteModal) {
      this.keypadModal = null;
      this.noteModal = null;
    }
    this.journalOpen = !this.journalOpen;
    this.lastScreenKey = '';
  }

  handleKeypadKey(key: string): boolean {
    if (!this.keypadModal) return false;
    if (/^[0-9]$/.test(key)) {
      if (this.keypadModal.value.length < this.keypadModal.expectedLength) {
        this.keypadModal.value += key;
        this.lastScreenKey = '';
      }
      return true;
    }
    if (key === 'Backspace') {
      this.keypadModal.value = this.keypadModal.value.slice(0, -1);
      this.lastScreenKey = '';
      return true;
    }
    if (key === 'Enter') {
      this.trySubmitKeypad();
      return true;
    }
    return false;
  }

  private trySubmitKeypad(): void {
    if (!this.keypadModal) return;
    const res = this.handlers.onSubmitKeypad(this.keypadModal.target, this.keypadModal.value);
    if (res.ok) {
      this.keypadModal = null;
      this.handlers.onCloseModal();
    } else {
      this.keypadModal.feedback = res.message;
      this.keypadModal.value = '';
    }
    this.lastScreenKey = '';
  }

  invalidate(): void {
    this.lastScreenKey = '';
  }

  render(state: {
    run: RunManager;
    settings: GameSettings;
    save: SaveDataV1;
    lore: LoreDataV1;
    gameplay: GameplayState;
    capsule: CapsuleState;
    sector: SectorSpec;
    director: DirectorState;
    target: InteractableTarget | null;
    autopilot: AutopilotStatus;
    quickRestartHold: number;
    flashlightOn: boolean;
    fps: number;
    frameMs: number;
    layoutOverlay: boolean;
    navOverlayPath: Vec3[];
    blueprint: WorldBlueprint;
  }): void {
    const { run } = state;

    if (run.phase === 'menu') {
      const key = `menu:${this.menuTab}:${this.selectedSeed}:${this.selectedDifficulty}:${this.selectedModifiers.size}:${this.selectedPilotRoute}:${this.selectedPilotStyle}:${this.remappingAction ?? ''}:${this.saveStatusMessage}:${state.save.xp}:${state.lore.collectedIds.length}:${state.settings.keyboardPreset}:${state.settings.qualityPreset}:${state.settings.directorOutfit}:${state.settings.flashlightTint}`;
      if (key !== this.lastScreenKey) {
        this.lastScreenKey = key;
        this.renderMainMenu(state.settings, state.save, state.lore);
      }
      return;
    }

    if (run.phase === 'intro' || run.phase === 'cinema_outro') {
      const key = `cinema:${run.phase}`;
      if (key !== this.lastScreenKey) {
        this.lastScreenKey = key;
        this.mountCinemaOverlay(run.phase, run.outroRoute);
      }
      this.updateCinemaOverlay(run);
      return;
    }

    if (run.phase === 'result' && run.lastResult) {
      const key = `result:${run.lastResult.elapsedSec}:${run.lastResult.outcome}`;
      if (key !== this.lastScreenKey) {
        this.lastScreenKey = key;
        this.renderResultScreen(run.lastResult, state.blueprint);
      }
      return;
    }

    if (run.phase === 'paused') {
      const key = `paused:${run.config.seed}`;
      if (key !== this.lastScreenKey) {
        this.lastScreenKey = key;
        this.renderPauseModal(run);
      }
      return;
    }

    // Playing phase: mount persistent HUD DOM once, then update lightweight values every frame!
    const modalTag = this.keypadModal
      ? `keypad:${this.keypadModal.value}:${this.keypadModal.feedback}`
      : this.noteModal
        ? `note:${this.noteModal.title}`
        : this.journalOpen
          ? `journal:${state.gameplay.notebook.length}`
          : 'none';
    const hudKey = `hud:${modalTag}:${state.layoutOverlay ? '1' : '0'}:${run.config.modifiers.includes('minimal_hud') ? 'min' : 'full'}`;

    if (hudKey !== this.lastScreenKey) {
      this.lastScreenKey = hudKey;
      this.mountPlayingHud(state.gameplay, state.settings, state.layoutOverlay, run.config.modifiers.includes('minimal_hud'));
    }

    this.updatePlayingHud(state);
  }

  private renderMainMenu(settings: GameSettings, save: SaveDataV1, lore: LoreDataV1): void {
    const lv = levelFromXp(save.xp);
    const dailySeed = getUtcDailySeed();

    this.root.innerHTML = `
      <div class="mc-menu-backdrop" data-testid="main-menu">
        <aside class="mc-menu-rail">
          <div>
            <div class="mc-brand-kicker">LOT 07 · v0.7.0 RC · PARK-6 / REPLAY-6</div>
            <h1 class="mc-brand-title">Midnight Carnival</h1>
            <p class="mc-brand-sub">Le parc qui refuse de fermer</p>
          </div>

          <div class="mc-seed-box">
            <div class="mc-section-label">Seed de la nuit</div>
            <div class="mc-seed-row">
              <input id="mc-seed-input" class="mc-input" value="${escapeHtml(this.selectedSeed)}" maxlength="32" aria-label="Seed" />
              <button id="mc-seed-rand" class="mc-btn mc-btn-small" type="button">Aléatoire</button>
            </div>
            <div class="mc-btn-row">
              <button id="mc-diff-std" class="mc-btn mc-btn-small ${this.selectedDifficulty === 'standard' ? 'mc-btn-active' : ''}" type="button">Standard</button>
              <button id="mc-diff-night" class="mc-btn mc-btn-small ${this.selectedDifficulty === 'cauchemar' ? 'mc-btn-active' : ''}" type="button">Cauchemar</button>
              <button id="mc-seed-daily" class="mc-btn mc-btn-small" type="button">Quotidienne (${dailySeed.slice(6)})</button>
            </div>
          </div>

          <div class="mc-btn-group">
            <button id="mc-btn-enter" class="mc-btn mc-btn-primary" type="button">
              <span>Entrer dans le parc</span>
              <span class="mc-mono" style="font-size:0.78rem">10:00 · Classé</span>
            </button>
            <button id="mc-btn-explore" class="mc-btn" type="button">
              <span>Visite libre</span>
              <span class="mc-muted">Sans monstre</span>
            </button>
          </div>

          <div class="mc-nav-grid">
            ${this.navBtn('pilot', 'Pilote & fantômes')}
            ${this.navBtn('modes', `Modes (${this.selectedModifiers.size})`)}
            ${this.navBtn('archives', `Archives (${lore.collectedIds.length}/8)`)}
            ${this.navBtn('progression', `Progression Nv.${lv.level}`)}
            ${this.navBtn('customize', 'Personnaliser')}
            ${this.navBtn('save', 'Sauvegarde')}
            ${this.navBtn('options', 'Options')}
            ${this.navBtn('play', 'Briefing')}
          </div>

          <div class="mc-muted" style="margin-top:auto;font-size:0.76rem">
            Clavier : ${settings.keyboardPreset.toUpperCase()} · Rendu : ${settings.qualityPreset} · WebGL2 local
          </div>
        </aside>

        <main class="mc-menu-detail" id="mc-menu-detail-pane">
          ${this.renderMenuDetailHtml(settings, save, lore)}
        </main>
      </div>
    `;

    // Bind rail controls
    const seedInput = this.root.querySelector<HTMLInputElement>('#mc-seed-input');
    seedInput?.addEventListener('input', () => {
      this.selectedSeed = seedInput.value.trim() || 'MINUIT-07';
    });

    this.root.querySelector('#mc-seed-rand')?.addEventListener('click', () => {
      const words = ['HORLOGE', 'CYCLONE', 'NACELLE', 'VALSE', 'MIROIR', 'LAGUNA', 'DISPATCH'];
      const w = words[Math.floor(Math.random() * words.length)];
      const n = Math.floor(10 + Math.random() * 89);
      this.selectedSeed = `${w}-${n}`;
      this.invalidate();
      this.renderMainMenu(settings, save, lore);
    });

    this.root.querySelector('#mc-seed-daily')?.addEventListener('click', () => {
      this.selectedSeed = dailySeed;
      this.handlers.onLaunchRun({
        mode: 'daily',
        seed: dailySeed,
        difficulty: this.selectedDifficulty,
        modifiers: [],
      });
    });

    this.root.querySelector('#mc-diff-std')?.addEventListener('click', () => {
      this.selectedDifficulty = 'standard';
      this.invalidate();
      this.renderMainMenu(settings, save, lore);
    });

    this.root.querySelector('#mc-diff-night')?.addEventListener('click', () => {
      this.selectedDifficulty = 'cauchemar';
      this.invalidate();
      this.renderMainMenu(settings, save, lore);
    });

    this.root.querySelector('#mc-btn-enter')?.addEventListener('click', () => {
      const mods = Array.from(this.selectedModifiers);
      this.handlers.onLaunchRun({
        mode: mods.length > 0 ? 'modified' : 'ranked',
        seed: this.selectedSeed,
        difficulty: this.selectedDifficulty,
        modifiers: mods,
      });
    });

    this.root.querySelector('#mc-btn-explore')?.addEventListener('click', () => {
      this.handlers.onLaunchRun({
        mode: 'explore',
        seed: this.selectedSeed,
        difficulty: 'standard',
        modifiers: [],
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.menuTab = btn.dataset.tab as MenuTab;
        this.remappingAction = null;
        this.invalidate();
        this.renderMainMenu(settings, save, lore);
      });
    });

    this.bindMenuDetailEvents(settings, save, lore);
  }

  private navBtn(tab: MenuTab, label: string): string {
    return `<button class="mc-btn mc-btn-small ${this.menuTab === tab ? 'mc-btn-active' : ''}" data-tab="${tab}" type="button">${label}</button>`;
  }

  private renderMenuDetailHtml(settings: GameSettings, save: SaveDataV1, lore: LoreDataV1): string {
    if (this.menuTab === 'play') {
      return `
        <section class="mc-panel-card">
          <div class="mc-section-label">Les trois issues du parc</div>
          <h2>Survivre et s’évader avant la dixième minute</h2>
          <p>Sept secteurs reliés, douze catégories d’objets à gérer sur deux emplacements physiques, et un Directeur qui patrouille au bruit et à la ligne de vue réelle.</p>
          <div class="mc-list">
            <div class="mc-list-row">
              <div><strong>Portail du Parvis</strong><div class="mc-muted">Badge cuivre → Bureau (1re moitié) · Clé ou secours → Registres (2e moitié) · Fusibles A & B au Dispatch (−1) → Horloge.</div></div>
            </div>
            <div class="mc-list-row">
              <div><strong>Cyclone Express</strong><div class="mc-muted">Badge azur ou détour arrière accroupi → Atelier · Billet des Illusions → Coffre (Courroie) · Manivelle + Courroie → Levier → Galerie 45 s → Frein.</div></div>
            </div>
            <div class="mc-list-row">
              <div><strong>Nacelle de la Roue</strong><div class="mc-muted">Ticket perforé → Cabine (Carmin ou code) · Coffre électrique Dispatch → Batterie + Bobine → Transit Nacelle 12 s → Trappe extérieure.</div></div>
            </div>
          </div>
          <p class="mc-muted" style="margin-top:14px">
            Déplacement : <strong>${formatKeyCodeLabel(settings.keybinds.forward, settings.keyboardPreset)} ${formatKeyCodeLabel(settings.keybinds.left, settings.keyboardPreset)} ${formatKeyCodeLabel(settings.keybinds.backward, settings.keyboardPreset)} ${formatKeyCodeLabel(settings.keybinds.right, settings.keyboardPreset)}</strong> · Interagir : <strong>${formatKeyCodeLabel(settings.keybinds.interact, settings.keyboardPreset)}</strong> · Carnet : <strong>${formatKeyCodeLabel(settings.keybinds.journal, settings.keyboardPreset)} / Tab</strong> · Lampe : <strong>${formatKeyCodeLabel(settings.keybinds.flashlight, settings.keyboardPreset)}</strong> · Poser : <strong>${formatKeyCodeLabel(settings.keybinds.drop, settings.keyboardPreset)}</strong>
          </p>
        </section>
      `;
    }

    if (this.menuTab === 'pilot') {
      const est = this.handlers.onComputePilotEstimate(this.selectedSeed, this.selectedPilotRoute);
      const ghostCount = Object.keys(save.ghosts).length;
      return `
        <section class="mc-panel-card">
          <div class="mc-section-label">Lot 06 · Entraînement & Fantômes</div>
          <h2>Pilote automatique & Fantômes PB</h2>
          <p>Le pilote utilise la capsule physique réelle, vise les objets et exécute les vraies interactions. Une touche manuelle l’arrête ; Échap le met en pause. Aucun PB ni XP en entraînement.</p>
          <div class="mc-section-label">Sortie cible</div>
          <div class="mc-btn-row" style="margin-bottom:12px">
            <button class="mc-btn mc-btn-small ${this.selectedPilotRoute === 'portal' ? 'mc-btn-active' : ''}" data-pilot-route="portal" type="button">Portail du Parvis</button>
            <button class="mc-btn mc-btn-small ${this.selectedPilotRoute === 'cyclone' ? 'mc-btn-active' : ''}" data-pilot-route="cyclone" type="button">Cyclone Express</button>
            <button class="mc-btn mc-btn-small ${this.selectedPilotRoute === 'wheel' ? 'mc-btn-active' : ''}" data-pilot-route="wheel" type="button">Nacelle de la Roue</button>
          </div>
          <div class="mc-section-label">Allure</div>
          <div class="mc-btn-row" style="margin-bottom:14px">
            <button class="mc-btn mc-btn-small ${this.selectedPilotStyle === 'fast' ? 'mc-btn-active' : ''}" data-pilot-style="fast" type="button">Rapide (sprint)</button>
            <button class="mc-btn mc-btn-small ${this.selectedPilotStyle === 'demo' ? 'mc-btn-active' : ''}" data-pilot-style="demo" type="button">Démonstration (calme)</button>
          </div>
          <div class="mc-list-row" style="margin-bottom:16px">
            <span>Estimation théorique (seed <strong class="mc-mono">${escapeHtml(this.selectedSeed)}</strong>)</span>
            <strong class="mc-mono">${est.solvable ? `~${formatTimeClock(est.timeSec)} (${est.dist} m)` : 'Non résoluble'}</strong>
          </div>
          <button id="mc-launch-pilot" class="mc-btn mc-btn-primary" type="button">Lancer le Pilote en visite libre</button>
          <p class="mc-muted" style="margin-top:14px">Fantômes enregistrés localement : <strong>${ghostCount}</strong> (rejoués automatiquement sur vos runs classées compatibles).</p>
        </section>
      `;
    }

    if (this.menuTab === 'modes') {
      return `
        <section class="mc-panel-card">
          <div class="mc-section-label">Modificateurs & Quotidienne UTC</div>
          <h2>Composer une expédition modifiée</h2>
          <p>Combinez jusqu’à huit modificateurs pour augmenter votre gain d’XP. Les tableaux Classé, Modifié et Quotidien sont strictement séparés.</p>
          <div class="mc-list">
            ${RUN_MODIFIERS.map((m) => {
              const checked = this.selectedModifiers.has(m.id);
              return `
                <label class="mc-list-row" style="cursor:pointer">
                  <div>
                    <input type="checkbox" data-mod="${m.id}" ${checked ? 'checked' : ''} />
                    <strong style="margin-left:8px">${m.name}</strong>
                    <div class="mc-muted" style="margin-left:24px">${m.description}</div>
                  </div>
                  <span class="mc-mono" style="color:var(--accent-brass)">+${m.xpBonusPct}% XP</span>
                </label>
              `;
            }).join('')}
          </div>
        </section>
      `;
    }

    if (this.menuTab === 'archives') {
      const owned = new Set(lore.collectedIds);
      const complete = owned.size >= LORE_CASSETTES.length;
      return `
        <section class="mc-panel-card">
          <div class="mc-section-label">Lot 05 · Les voix de la dernière nuit (${owned.size}/8)</div>
          <h2>Archives sonores du parc</h2>
          <p>Huit cassettes facultatives sont disséminées dans les sept secteurs. Leur collecte complète débloque l’épilogue.</p>
          <div class="mc-list">
            ${LORE_CASSETTES.map((c) => {
              const has = owned.has(c.id);
              return `
                <div class="mc-list-row" style="align-items:flex-start">
                  <div>
                    <strong>${has ? c.title : `Bande 0${c.index} — Non trouvée (${c.sectorHint})`}</strong>
                    <div class="mc-muted">${has ? `${c.speaker} — ${c.transcript}` : 'Explorez le secteur indiqué pour récupérer cette bande.'}</div>
                  </div>
                  ${has ? `<button class="mc-btn mc-btn-small" data-speak="${escapeHtml(c.transcript)}" type="button">Écouter</button>` : ''}
                </div>
              `;
            }).join('')}
          </div>
          <div class="mc-list-row" style="margin-top:14px;border-color:var(--border-strong)">
            <div>
              <strong>${complete ? LORE_EPILOGUE.title : 'Épilogue verrouillé'}</strong>
              <div class="mc-muted">${complete ? LORE_EPILOGUE.text : `Récupérez les ${LORE_CASSETTES.length - owned.size} cassettes restantes pour débloquer l’épilogue.`}</div>
            </div>
          </div>
        </section>
      `;
    }

    if (this.menuTab === 'progression') {
      const lv = levelFromXp(save.xp);
      const unlocked = new Set(save.achievements);
      return `
        <section class="mc-panel-card">
          <div class="mc-section-label">Niveaux 1–40 & 24 Succès (dont 6 secrets)</div>
          <h2>Niveau ${lv.level} · <span class="mc-mono">${save.xp} XP</span></h2>
          <div class="mc-progress-track" style="height:8px;margin-bottom:16px">
            <div class="mc-progress-fill" style="width:${Math.round(lv.progress * 100)}%"></div>
          </div>
          <div class="mc-list">
            ${ACHIEVEMENTS.map((a) => {
              const has = unlocked.has(a.id);
              const title = !has && a.secret ? 'Succès secret' : a.title;
              const desc = !has && a.secret ? 'Condition cachée — découvrez-la en expédition.' : a.description;
              return `
                <div class="mc-list-row" style="opacity:${has ? 1 : 0.62}">
                  <div>
                    <strong>${has ? '✓ ' : ''}${title}</strong>
                    <div class="mc-muted">${desc}</div>
                  </div>
                  <span class="mc-mono" style="color:var(--accent-brass)">+${a.xpReward} XP</span>
                </div>
              `;
            }).join('')}
          </div>
        </section>
      `;
    }

    if (this.menuTab === 'customize') {
      const lv = getUnlockedLevel(save);
      return `
        <section class="mc-panel-card">
          <div class="mc-section-label">Cosmétiques locaux (aucun avantage physique)</div>
          <h2>Personnaliser le Directeur & la Lampe</h2>
          <p>Débloquez 3 tenues du Directeur et 6 teintes de lampe à luminance égale grâce à vos niveaux (niveau actuel : <strong>${lv}</strong>).</p>
          <div class="mc-section-label">Tenues du Directeur</div>
          <div class="mc-list" style="margin-bottom:16px">
            ${DIRECTOR_OUTFITS.map((o) => {
              const ok = lv >= o.unlockLevel;
              const active = settings.directorOutfit === o.id;
              return `
                <div class="mc-list-row">
                  <div>
                    <strong>${o.label}</strong>
                    <div class="mc-muted">${o.description} ${ok ? '' : `(Débloqué Nv.${o.unlockLevel})`}</div>
                  </div>
                  <button class="mc-btn mc-btn-small ${active ? 'mc-btn-active' : ''}" data-outfit="${o.id}" ${ok ? '' : 'disabled'} type="button">
                    ${active ? 'Équipée' : ok ? 'Choisir' : `Nv.${o.unlockLevel}`}
                  </button>
                </div>
              `;
            }).join('')}
          </div>
          <div class="mc-section-label">Teintes de lampe (luminance égale)</div>
          <div class="mc-list">
            ${FLASHLIGHT_TINTS.map((t) => {
              const ok = lv >= t.unlockLevel;
              const active = settings.flashlightTint === t.id;
              return `
                <div class="mc-list-row">
                  <div style="display:flex;align-items:center;gap:10px">
                    <span style="width:18px;height:18px;border-radius:50%;background:${t.hex};display:inline-block;border:1px solid rgba(255,255,255,0.4)"></span>
                    <strong>${t.label}</strong>
                  </div>
                  <button class="mc-btn mc-btn-small ${active ? 'mc-btn-active' : ''}" data-tint="${t.id}" ${ok ? '' : 'disabled'} type="button">
                    ${active ? 'Active' : ok ? 'Choisir' : `Nv.${t.unlockLevel}`}
                  </button>
                </div>
              `;
            }).join('')}
          </div>
        </section>
      `;
    }

    if (this.menuTab === 'save') {
      const pbs = Object.values(save.personalBests).sort((a, b) => a.bestTimeSec - b.bestTimeSec);
      return `
        <section class="mc-panel-card">
          <div class="mc-section-label">Records PB, Export/Import JSON & Maintenance</div>
          <h2>Sauvegarde locale</h2>
          ${this.saveStatusMessage ? `<p style="color:var(--accent-brass)">${escapeHtml(this.saveStatusMessage)}</p>` : ''}
          <div class="mc-section-label">Meilleurs temps (park-6 / replay-6)</div>
          <div class="mc-list" style="margin-bottom:14px">
            ${
              pbs.length === 0
                ? '<div class="mc-muted">Aucun record enregistré pour le moment.</div>'
                : pbs
                    .slice(0, 8)
                    .map(
                      (pb) => `
                  <div class="mc-list-row">
                    <span><strong>${pb.route.toUpperCase()}</strong> · ${pb.category} (${pb.difficulty}) · <span class="mc-mono">${escapeHtml(pb.seed)}</span></span>
                    <strong class="mc-mono">${formatTimeClock(pb.bestTimeSec)} (${pb.grade ?? '—'})</strong>
                  </div>
                `,
                    )
                    .join('')
            }
          </div>
          <div class="mc-btn-row" style="margin-bottom:12px">
            <button id="mc-export-btn" class="mc-btn mc-btn-small" type="button">Exporter JSON</button>
            <button id="mc-purge-ghosts" class="mc-btn mc-btn-small mc-btn-danger" type="button">Purger les fantômes (${Object.keys(save.ghosts).length})</button>
            <button id="mc-reset-xp" class="mc-btn mc-btn-small mc-btn-danger" type="button">Réinitialiser XP (${save.xp})</button>
          </div>
          <div class="mc-section-label">Importer une sauvegarde JSON (copie de secours automatique)</div>
          <textarea id="mc-import-area" class="mc-textarea" placeholder="Collez ici un export JSON midnight-carnival-export-v1..."></textarea>
          <div class="mc-btn-row" style="margin-top:8px">
            <button id="mc-import-btn" class="mc-btn mc-btn-small mc-btn-primary" type="button">Valider et importer</button>
          </div>
        </section>
      `;
    }

    // Options tab
    const actions: Array<{ id: ActionName; label: string }> = [
      { id: 'forward', label: 'Avancer' },
      { id: 'backward', label: 'Reculer' },
      { id: 'left', label: 'Gauche' },
      { id: 'right', label: 'Droite' },
      { id: 'sprint', label: 'Sprint' },
      { id: 'crouch', label: 'Accroupir' },
      { id: 'jump', label: 'Saut' },
      { id: 'interact', label: 'Interagir' },
      { id: 'drop', label: 'Poser objet' },
      { id: 'journal', label: 'Carnet' },
      { id: 'flashlight', label: 'Lampe' },
      { id: 'lookBehind', label: 'Regarder derrière' },
      { id: 'quickRestart', label: 'Recommencer (0,5 s)' },
    ];

    return `
      <section class="mc-panel-card">
        <div class="mc-section-label">Clavier, Caméra, Audio (6 bus), Confort & Rendu</div>
        <h2>Options persistantes</h2>
        <div class="mc-list">
          <div class="mc-list-row">
            <span>Disposition clavier (libellés)</span>
            <div class="mc-btn-row">
              <button class="mc-btn mc-btn-small ${settings.keyboardPreset === 'azerty' ? 'mc-btn-active' : ''}" data-opt-kb="azerty" type="button">AZERTY</button>
              <button class="mc-btn mc-btn-small ${settings.keyboardPreset === 'qwerty' ? 'mc-btn-active' : ''}" data-opt-kb="qwerty" type="button">QWERTY</button>
            </div>
          </div>

          <div class="mc-list-row">
            <span>Champ de vision (FOV : <strong class="mc-mono">${settings.fovDeg}°</strong>)</span>
            <input type="range" id="opt-fov" min="65" max="105" value="${settings.fovDeg}" />
          </div>
          <div class="mc-list-row">
            <span>Sensibilité souris (<strong class="mc-mono">${settings.sensitivity.toFixed(1)}</strong>)</span>
            <input type="range" id="opt-sens" min="0.2" max="2.5" step="0.1" value="${settings.sensitivity}" />
          </div>
          <div class="mc-list-row">
            <span>Inversion axe Y / Mouvement caméra réduit</span>
            <div class="mc-btn-row">
              <label><input type="checkbox" id="opt-inv-y" ${settings.invertY ? 'checked' : ''} /> Inverser Y</label>
              <label><input type="checkbox" id="opt-red-cam" ${settings.reducedCameraMotion ? 'checked' : ''} /> Caméra douce</label>
            </div>
          </div>

          <div class="mc-section-label" style="margin-top:8px">Mix Audio (6 bus) & Spatialisation</div>
          ${(['master', 'ambience', 'sfx', 'voice', 'music', 'ui'] as const)
            .map(
              (b) => `
            <div class="mc-list-row">
              <span style="text-transform:capitalize">${b} (<span class="mc-mono">${Math.round(settings.audio[b] * 100)}%</span>)</span>
              <input type="range" data-audio-bus="${b}" min="0" max="1" step="0.05" value="${settings.audio[b]}" />
            </div>
          `,
            )
            .join('')}
          <div class="mc-list-row">
            <span>Spatialisation</span>
            <div class="mc-btn-row">
              <button class="mc-btn mc-btn-small ${settings.spatialMode === 'hrtf' ? 'mc-btn-active' : ''}" data-opt-spatial="hrtf" type="button">HRTF</button>
              <button class="mc-btn mc-btn-small ${settings.spatialMode === 'stereo' ? 'mc-btn-active' : ''}" data-opt-spatial="stereo" type="button">Stéréo</button>
            </div>
          </div>

          <div class="mc-section-label" style="margin-top:8px">Confort, Accessibilité & Rendu</div>
          <div class="mc-list-row">
            <span>Accessibilité</span>
            <div class="mc-btn-row">
              <label><input type="checkbox" id="opt-sub" ${settings.subtitles ? 'checked' : ''} /> Sous-titres</label>
              <label><input type="checkbox" id="opt-hc" ${settings.highContrast ? 'checked' : ''} /> Contraste élevé</label>
              <label><input type="checkbox" id="opt-flashes" ${settings.reducedFlashes ? 'checked' : ''} /> Flashes réduits</label>
            </div>
          </div>
          <div class="mc-list-row">
            <span>Taille du texte</span>
            <div class="mc-btn-row">
              <button class="mc-btn mc-btn-small ${settings.textSize === 'normal' ? 'mc-btn-active' : ''}" data-opt-text="normal" type="button">Normal</button>
              <button class="mc-btn mc-btn-small ${settings.textSize === 'large' ? 'mc-btn-active' : ''}" data-opt-text="large" type="button">Grand</button>
              <button class="mc-btn mc-btn-small ${settings.textSize === 'xl' ? 'mc-btn-active' : ''}" data-opt-text="xl" type="button">Très grand</button>
            </div>
          </div>
          <div class="mc-list-row">
            <span>Preset de rendu & Résolution adaptative</span>
            <div class="mc-btn-row">
              <button class="mc-btn mc-btn-small ${settings.qualityPreset === 'low' ? 'mc-btn-active' : ''}" data-opt-qual="low" type="button">Bas</button>
              <button class="mc-btn mc-btn-small ${settings.qualityPreset === 'medium' ? 'mc-btn-active' : ''}" data-opt-qual="medium" type="button">Moyen</button>
              <button class="mc-btn mc-btn-small ${settings.qualityPreset === 'high' ? 'mc-btn-active' : ''}" data-opt-qual="high" type="button">Élevé</button>
              <label style="margin-left:6px"><input type="checkbox" id="opt-adapt" ${settings.adaptiveResolution ? 'checked' : ''} /> Adaptative</label>
            </div>
          </div>

          <div class="mc-section-label" style="margin-top:8px">Remapping des touches (KeyboardEvent.code)</div>
          <div class="mc-nav-grid">
            ${actions
              .map((a) => {
                const waiting = this.remappingAction === a.id;
                const keyLbl = formatKeyCodeLabel(settings.keybinds[a.id], settings.keyboardPreset);
                return `
                  <button class="mc-btn mc-btn-small ${waiting ? 'mc-btn-active' : ''}" data-remap="${a.id}" type="button">
                    <span>${a.label}</span>
                    <span class="mc-mono">${waiting ? 'Appuyez...' : keyLbl}</span>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>
      </section>
    `;
  }

  private bindMenuDetailEvents(settings: GameSettings, save: SaveDataV1, lore: LoreDataV1): void {
    // Pilot controls
    this.root.querySelectorAll<HTMLButtonElement>('[data-pilot-route]').forEach((b) => {
      b.addEventListener('click', () => {
        this.selectedPilotRoute = b.dataset.pilotRoute as ExitRouteId;
        this.invalidate();
        this.renderMainMenu(settings, save, lore);
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-pilot-style]').forEach((b) => {
      b.addEventListener('click', () => {
        this.selectedPilotStyle = b.dataset.pilotStyle as AutopilotStyle;
        this.invalidate();
        this.renderMainMenu(settings, save, lore);
      });
    });
    this.root.querySelector('#mc-launch-pilot')?.addEventListener('click', () => {
      this.handlers.onLaunchRun({
        mode: 'autopilot',
        seed: this.selectedSeed,
        difficulty: 'standard',
        modifiers: [],
        autopilotRoute: this.selectedPilotRoute,
        autopilotStyle: this.selectedPilotStyle,
        skipIntro: true,
      });
    });

    // Modifiers
    this.root.querySelectorAll<HTMLInputElement>('[data-mod]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const id = cb.dataset.mod as ModifierId;
        if (cb.checked) this.selectedModifiers.add(id);
        else this.selectedModifiers.delete(id);
        this.invalidate();
        this.renderMainMenu(settings, save, lore);
      });
    });

    // Archives voice playback
    this.root.querySelectorAll<HTMLButtonElement>('[data-speak]').forEach((b) => {
      b.addEventListener('click', () => {
        this.handlers.onPlayCassetteVoice(b.dataset.speak ?? '');
      });
    });

    // Cosmetics
    this.root.querySelectorAll<HTMLButtonElement>('[data-outfit]').forEach((b) => {
      b.addEventListener('click', () => {
        this.handlers.onUpdateSettings({
          ...settings,
          directorOutfit: b.dataset.outfit as GameSettings['directorOutfit'],
        });
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-tint]').forEach((b) => {
      b.addEventListener('click', () => {
        this.handlers.onUpdateSettings({
          ...settings,
          flashlightTint: b.dataset.tint as GameSettings['flashlightTint'],
        });
      });
    });

    // Save controls
    this.root.querySelector('#mc-export-btn')?.addEventListener('click', () => {
      const json = exportSaveBundle(save, lore);
      const area = this.root.querySelector<HTMLTextAreaElement>('#mc-import-area');
      if (area) area.value = json;
      this.saveStatusMessage = 'Export JSON généré dans la zone ci-dessous.';
      this.invalidate();
      this.renderMainMenu(settings, save, lore);
    });
    this.root.querySelector('#mc-import-btn')?.addEventListener('click', () => {
      const area = this.root.querySelector<HTMLTextAreaElement>('#mc-import-area');
      const res = this.handlers.onImportSave(area?.value ?? '');
      this.saveStatusMessage = res.message;
      this.invalidate();
    });
    this.root.querySelector('#mc-purge-ghosts')?.addEventListener('click', () => {
      this.handlers.onPurgeGhosts();
      this.saveStatusMessage = 'Fantômes purgés (records et options conservés).';
      this.invalidate();
    });
    this.root.querySelector('#mc-reset-xp')?.addEventListener('click', () => {
      this.handlers.onResetXp();
      this.saveStatusMessage = 'XP réinitialisée (records et options conservés).';
      this.invalidate();
    });

    // Options controls
    this.root.querySelectorAll<HTMLButtonElement>('[data-opt-kb]').forEach((b) => {
      b.addEventListener('click', () =>
        this.handlers.onUpdateSettings({
          ...settings,
          keyboardPreset: b.dataset.optKb as GameSettings['keyboardPreset'],
        }),
      );
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-opt-spatial]').forEach((b) => {
      b.addEventListener('click', () =>
        this.handlers.onUpdateSettings({
          ...settings,
          spatialMode: b.dataset.optSpatial as GameSettings['spatialMode'],
        }),
      );
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-opt-text]').forEach((b) => {
      b.addEventListener('click', () =>
        this.handlers.onUpdateSettings({
          ...settings,
          textSize: b.dataset.optText as GameSettings['textSize'],
        }),
      );
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-opt-qual]').forEach((b) => {
      b.addEventListener('click', () =>
        this.handlers.onUpdateSettings({
          ...settings,
          qualityPreset: b.dataset.optQual as GameSettings['qualityPreset'],
        }),
      );
    });

    this.root.querySelector<HTMLInputElement>('#opt-fov')?.addEventListener('input', (e) => {
      this.handlers.onUpdateSettings({ ...settings, fovDeg: Number((e.target as HTMLInputElement).value) });
    });
    this.root.querySelector<HTMLInputElement>('#opt-sens')?.addEventListener('input', (e) => {
      this.handlers.onUpdateSettings({ ...settings, sensitivity: Number((e.target as HTMLInputElement).value) });
    });
    this.root.querySelector<HTMLInputElement>('#opt-inv-y')?.addEventListener('change', (e) => {
      this.handlers.onUpdateSettings({ ...settings, invertY: (e.target as HTMLInputElement).checked });
    });
    this.root.querySelector<HTMLInputElement>('#opt-red-cam')?.addEventListener('change', (e) => {
      this.handlers.onUpdateSettings({ ...settings, reducedCameraMotion: (e.target as HTMLInputElement).checked });
    });
    this.root.querySelector<HTMLInputElement>('#opt-sub')?.addEventListener('change', (e) => {
      this.handlers.onUpdateSettings({ ...settings, subtitles: (e.target as HTMLInputElement).checked });
    });
    this.root.querySelector<HTMLInputElement>('#opt-hc')?.addEventListener('change', (e) => {
      this.handlers.onUpdateSettings({ ...settings, highContrast: (e.target as HTMLInputElement).checked });
    });
    this.root.querySelector<HTMLInputElement>('#opt-flashes')?.addEventListener('change', (e) => {
      this.handlers.onUpdateSettings({ ...settings, reducedFlashes: (e.target as HTMLInputElement).checked });
    });
    this.root.querySelector<HTMLInputElement>('#opt-adapt')?.addEventListener('change', (e) => {
      this.handlers.onUpdateSettings({ ...settings, adaptiveResolution: (e.target as HTMLInputElement).checked });
    });
    this.root.querySelectorAll<HTMLInputElement>('[data-audio-bus]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const bus = inp.dataset.audioBus as keyof GameSettings['audio'];
        this.handlers.onUpdateSettings({
          ...settings,
          audio: { ...settings.audio, [bus]: Number(inp.value) },
        });
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-remap]').forEach((b) => {
      b.addEventListener('click', () => {
        const action = b.dataset.remap as ActionName;
        this.remappingAction = action;
        this.handlers.onStartRemap(action);
        this.invalidate();
      });
    });
  }

  private mountPlayingHud(
    gameplay: GameplayState,
    settings: GameSettings,
    layoutOverlay: boolean,
    minimalHud: boolean,
  ): void {
    let modalHtml = '';
    if (this.keypadModal) {
      const km = this.keypadModal;
      modalHtml = `
        <div class="mc-modal-backdrop" data-testid="keypad-modal">
          <div class="mc-modal" style="width:min(380px,92vw)">
            <div class="mc-section-label">Clavier actif (le chrono continue)</div>
            <h2 style="margin:4px 0">${escapeHtml(km.title)}</h2>
            <div class="mc-muted">${escapeHtml(km.hint)}</div>
            <div class="mc-keypad-display" id="mc-kp-val">${escapeHtml(km.value.padEnd(km.expectedLength, '•'))}</div>
            ${km.feedback ? `<div style="color:#f07668;text-align:center;margin-bottom:8px">${escapeHtml(km.feedback)}</div>` : ''}
            <div class="mc-keypad-grid">
              ${['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'OK']
                .map((k) => `<button class="mc-btn mc-keypad-btn" data-kp="${k}" type="button">${k}</button>`)
                .join('')}
            </div>
            <div class="mc-btn-row" style="margin-top:12px;justify-content:flex-end">
              <button class="mc-btn mc-btn-small" id="mc-modal-close" type="button">Fermer (Échap)</button>
            </div>
          </div>
        </div>
      `;
    } else if (this.noteModal) {
      modalHtml = `
        <div class="mc-modal-backdrop" data-testid="note-modal">
          <div class="mc-modal">
            <div class="mc-section-label">Indice enregistré dans le carnet (le chrono continue)</div>
            <h2>${escapeHtml(this.noteModal.title)}</h2>
            <p style="font-family:var(--font-display);font-size:1.05rem;color:var(--ink-primary)">${escapeHtml(this.noteModal.body)}</p>
            <div class="mc-btn-row" style="justify-content:flex-end">
              <button class="mc-btn mc-btn-primary mc-btn-small" id="mc-modal-close" type="button">Fermer (Échap)</button>
            </div>
          </div>
        </div>
      `;
    } else if (this.journalOpen) {
      const objectives = gameplay.getObjectiveSummary();
      modalHtml = `
        <div class="mc-modal-backdrop" data-testid="journal-modal">
          <div class="mc-modal">
            <div class="mc-section-label">Carnet d’expédition (le chrono continue)</div>
            <h2>Indices & Objectifs</h2>
            <div class="mc-section-label">Notes & Codes relevés</div>
            <div class="mc-list" style="margin-bottom:16px">
              ${
                gameplay.notebook.length === 0
                  ? '<div class="mc-muted">Aucun indice relevé pour le moment.</div>'
                  : gameplay.notebook
                      .map(
                        (n) => `
                    <div class="mc-list-row" style="align-items:flex-start">
                      <div><strong>${escapeHtml(n.title)}</strong><div class="mc-muted">${escapeHtml(n.body)}</div></div>
                      ${n.code ? `<span class="mc-mono" style="color:var(--accent-brass);font-weight:700">${escapeHtml(n.code)}</span>` : ''}
                    </div>
                  `,
                      )
                      .join('')
              }
            </div>
            <div class="mc-section-label">Trois itinéraires d’évasion</div>
            <div class="mc-list">
              ${objectives
                .map(
                  (o) => `
                <div class="mc-list-row" style="flex-direction:column;align-items:flex-start">
                  <strong>${o.title}</strong>
                  ${o.steps.map((s) => `<div class="mc-muted" style="color:${s.done ? '#8dd0a3' : ''}">${s.done ? '✓' : '○'} ${s.label}</div>`).join('')}
                </div>
              `,
                )
                .join('')}
            </div>
            <div class="mc-btn-row" style="margin-top:14px;justify-content:flex-end">
              <button class="mc-btn mc-btn-small" id="mc-modal-close" type="button">Fermer (Échap / J)</button>
            </div>
          </div>
        </div>
      `;
    }

    this.root.innerHTML = `
      <div class="mc-hud" data-testid="game-hud">
        <div class="mc-alert-vignette" id="hud-vignette"></div>
        <div class="mc-hud-top">
          <div class="mc-hud-chip">
            <div class="mc-section-label" id="hud-mode-label">CLASSÉ</div>
            <div class="mc-clock-big" id="hud-clock">00:00.00</div>
            <div class="mc-muted" id="hud-sector">Secteur A — Parvis</div>
          </div>
          <div class="mc-hud-chip" id="hud-event-chip" style="display:none;text-align:right"></div>
        </div>

        <div class="mc-crosshair" id="hud-crosshair"></div>
        <div class="mc-prompt" id="hud-prompt" style="display:none">
          <div class="mc-prompt-title" id="hud-prompt-title"></div>
          <div class="mc-prompt-hint" id="hud-prompt-hint"></div>
          <div class="mc-progress-track" id="hud-hold-track" style="display:none">
            <div class="mc-progress-fill" id="hud-hold-fill" style="width:0%"></div>
          </div>
        </div>

        <div class="mc-subtitle-bar" id="hud-subtitle" style="display:none"></div>

        ${
          layoutOverlay
            ? `<div class="mc-layout-overlay" data-testid="layout-overlay">
                 <div class="mc-section-label" id="hud-qa-fps">QA LAYOUT · FPS</div>
                 <canvas id="mc-layout-canvas" width="230" height="230"></canvas>
               </div>`
            : ''
        }

        <div class="mc-hud-bottom">
          <div class="mc-inventory-bar">
            <div class="mc-slot" id="hud-slot-0">
              <div class="mc-muted">[1] Emplacement 1</div>
              <div id="hud-slot-0-name" style="font-weight:700">Vide</div>
            </div>
            <div class="mc-slot" id="hud-slot-1">
              <div class="mc-muted">[2] Emplacement 2</div>
              <div id="hud-slot-1-name" style="font-weight:700">Vide</div>
            </div>
          </div>

          <div style="display:flex;flex-direction:column;align-items:flex-end;gap:8px">
            <div class="mc-hud-chip" id="hud-status-chip" style="font-size:0.8rem;flex-direction:row;align-items:center;gap:8px">
              <span id="hud-posture">Debout</span><span class="mc-muted">·</span><span id="hud-flash">Lampe ON (${formatKeyCodeLabel(settings.keybinds.flashlight, settings.keyboardPreset)})</span>
            </div>
            ${
              minimalHud
                ? ''
                : `<div class="mc-stamina-wrap">
                     <div style="display:flex;justify-content:space-between;font-size:0.75rem">
                       <span class="mc-muted">ENDURANCE</span>
                       <span class="mc-mono" id="hud-stamina-pct">100%</span>
                     </div>
                     <div class="mc-progress-track"><div class="mc-progress-fill" id="hud-stamina-fill" style="width:100%"></div></div>
                   </div>`
            }
          </div>
        </div>
        ${modalHtml}
      </div>
    `;

    this.hudRefs = {
      vignette: this.root.querySelector('#hud-vignette'),
      modeLabel: this.root.querySelector('#hud-mode-label'),
      clock: this.root.querySelector('#hud-clock'),
      sector: this.root.querySelector('#hud-sector'),
      eventChip: this.root.querySelector('#hud-event-chip'),
      crosshair: this.root.querySelector('#hud-crosshair'),
      prompt: this.root.querySelector('#hud-prompt'),
      promptTitle: this.root.querySelector('#hud-prompt-title'),
      promptHint: this.root.querySelector('#hud-prompt-hint'),
      holdTrack: this.root.querySelector('#hud-hold-track'),
      holdFill: this.root.querySelector('#hud-hold-fill'),
      subtitle: this.root.querySelector('#hud-subtitle'),
      slot0: this.root.querySelector('#hud-slot-0'),
      slot0Name: this.root.querySelector('#hud-slot-0-name'),
      slot1: this.root.querySelector('#hud-slot-1'),
      slot1Name: this.root.querySelector('#hud-slot-1-name'),
      posture: this.root.querySelector('#hud-posture'),
      flash: this.root.querySelector('#hud-flash'),
      staminaPct: this.root.querySelector('#hud-stamina-pct'),
      staminaFill: this.root.querySelector('#hud-stamina-fill'),
      qaFps: this.root.querySelector('#hud-qa-fps'),
    };
    this.layoutCanvas = this.root.querySelector<HTMLCanvasElement>('#mc-layout-canvas');

    this.root.querySelector('#mc-modal-close')?.addEventListener('click', () => {
      this.closeModals();
      this.handlers.onCloseModal();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-kp]').forEach((b) => {
      b.addEventListener('click', () => {
        const k = b.dataset.kp!;
        if (!this.keypadModal) return;
        if (k === 'C') {
          this.keypadModal.value = '';
          this.lastScreenKey = '';
        } else if (k === 'OK') {
          this.trySubmitKeypad();
        } else {
          this.handleKeypadKey(k);
        }
      });
    });
  }

  private updatePlayingHud(state: {
    run: RunManager;
    settings: GameSettings;
    gameplay: GameplayState;
    capsule: CapsuleState;
    sector: SectorSpec;
    director: DirectorState;
    target: InteractableTarget | null;
    autopilot: AutopilotStatus;
    quickRestartHold: number;
    flashlightOn: boolean;
    fps: number;
    frameMs: number;
    layoutOverlay: boolean;
    navOverlayPath: Vec3[];
    blueprint: WorldBlueprint;
  }): void {
    const { run, gameplay, capsule, sector, director, target, autopilot, settings } = state;

    if (this.hudRefs.modeLabel) {
      const modeText =
        run.config.mode === 'explore'
          ? 'VISITE LIBRE'
          : run.config.mode === 'autopilot'
            ? `PILOTE (${autopilot.route.toUpperCase()})`
            : run.config.mode === 'daily'
              ? 'QUOTIDIENNE UTC'
              : run.config.mode === 'modified'
                ? 'MODIFIÉ'
                : run.config.mode === 'test_room'
                  ? 'SALLE VALIDATION'
                  : `CLASSÉ · ${run.config.difficulty.toUpperCase()}`;
      this.hudRefs.modeLabel.textContent = director.finalBellActive ? `${modeText} · FINAL BELL` : modeText;
    }

    if (this.hudRefs.clock) {
      const rem = run.getRemainingSeconds();
      this.hudRefs.clock.textContent =
        rem !== null
          ? `${formatTimeClock(run.runElapsedSec)}  (${formatTimeClock(rem)})`
          : formatTimeClock(run.runElapsedSec);
      this.hudRefs.clock.classList.toggle('mc-clock-bell', director.finalBellActive);
    }

    if (this.hudRefs.sector) {
      this.hudRefs.sector.textContent = sector.name;
    }

    // Event banner (Cyclone 45s / Gondola 12s / Carousel 20s / Autopilot / Quick restart)
    if (this.hudRefs.eventChip) {
      const lines: string[] = [];
      if (gameplay.cycloneTimer > 0 && !gameplay.cycloneBrakePulled) {
        lines.push(`Galerie Cyclone : ${Math.ceil(gameplay.cycloneTimer)} s`);
      }
      if (gameplay.gondola.active) {
        lines.push(`Transit Nacelle : ${Math.ceil(gameplay.gondola.duration - gameplay.gondola.elapsed)} s`);
      }
      if (gameplay.carouselTimer > 0) {
        lines.push(`Carrousel : ${Math.ceil(gameplay.carouselTimer)} s`);
      }
      if (autopilot.active) {
        lines.push(`Pilote [${autopilot.stepIndex + 1}/${autopilot.totalSteps}] : ${autopilot.currentLabel}`);
      }
      if (state.quickRestartHold > 0.05) {
        lines.push(`Redémarrage : ${Math.round((state.quickRestartHold / 0.5) * 100)}%`);
      }
      if (lines.length > 0) {
        this.hudRefs.eventChip.style.display = 'flex';
        this.hudRefs.eventChip.innerHTML = lines.map((l) => `<div>${escapeHtml(l)}</div>`).join('');
      } else {
        this.hudRefs.eventChip.style.display = 'none';
      }
    }

    // Crosshair & interaction prompt
    if (this.hudRefs.crosshair) {
      this.hudRefs.crosshair.classList.toggle('mc-aimed', target !== null && target.canInteract);
    }

    if (this.hudRefs.prompt && this.hudRefs.promptTitle && this.hudRefs.promptHint) {
      if (target && !this.hasNonPausingModal()) {
        const keyLbl = formatKeyCodeLabel(settings.keybinds.interact, settings.keyboardPreset);
        this.hudRefs.prompt.style.display = 'block';
        this.hudRefs.promptTitle.textContent = target.canInteract
          ? `[${keyLbl}] ${target.label}`
          : target.label;
        this.hudRefs.promptHint.textContent = target.hint;
        if (this.hudRefs.holdTrack && this.hudRefs.holdFill) {
          if (gameplay.activeHold && gameplay.activeHold.targetId === target.id) {
            this.hudRefs.holdTrack.style.display = 'block';
            const pct = Math.min(100, Math.round((gameplay.activeHold.elapsed / gameplay.activeHold.duration) * 100));
            this.hudRefs.holdFill.style.width = `${pct}%`;
          } else {
            this.hudRefs.holdTrack.style.display = 'none';
          }
        }
      } else {
        this.hudRefs.prompt.style.display = 'none';
      }
    }

    // Subtitles
    if (this.hudRefs.subtitle) {
      if (settings.subtitles && this.subtitleText) {
        this.hudRefs.subtitle.style.display = 'block';
        this.hudRefs.subtitle.textContent = this.subtitleText;
      } else {
        this.hudRefs.subtitle.style.display = 'none';
      }
    }

    // 2-slot inventory
    for (const idx of [0, 1] as const) {
      const slotEl = idx === 0 ? this.hudRefs.slot0 : this.hudRefs.slot1;
      const nameEl = idx === 0 ? this.hudRefs.slot0Name : this.hudRefs.slot1Name;
      const cat = gameplay.inventory.slots[idx];
      slotEl?.classList.toggle('mc-slot-active', gameplay.inventory.selectedSlot === idx);
      if (nameEl) {
        nameEl.textContent = cat ? ITEM_CATALOG[cat].name : 'Vide';
        nameEl.style.color = cat ? ITEM_CATALOG[cat].colorHex : 'var(--ink-muted)';
      }
    }

    // Posture, shelter & stamina
    if (this.hudRefs.posture) {
      this.hudRefs.posture.textContent = capsule.inShelterId
        ? 'Sous abri (Accroupi)'
        : capsule.crouched
          ? capsule.forcedCrouch
            ? 'Accroupi (plafond bas)'
            : 'Accroupi'
          : capsule.sprinting
            ? 'Sprint'
            : 'Debout';
    }
    if (this.hudRefs.flash) {
      const fKey = formatKeyCodeLabel(settings.keybinds.flashlight, settings.keyboardPreset);
      this.hudRefs.flash.textContent = state.flashlightOn ? `Lampe ON (${fKey})` : `Lampe OFF (${fKey})`;
    }
    if (this.hudRefs.staminaPct && this.hudRefs.staminaFill) {
      const pct = Math.round(capsule.stamina * 100);
      this.hudRefs.staminaPct.textContent = `${pct}%`;
      this.hudRefs.staminaFill.style.width = `${pct}%`;
      this.hudRefs.staminaFill.style.background = capsule.exhausted ? 'var(--accent-crimson)' : 'var(--accent-brass)';
    }

    // Director proximity/detection danger vignette
    if (this.hudRefs.vignette) {
      const danger =
        director.aiState === 'chase'
          ? 0.65
          : director.aiState !== 'disabled'
            ? Math.max(director.detectionMeter * 0.5, Math.max(0, 1 - director.distanceToPlayer / 16) * 0.35)
            : 0;
      this.hudRefs.vignette.style.boxShadow =
        danger > 0.04 ? `inset 0 0 95px rgba(194, 52, 42, ${danger.toFixed(2)})` : 'none';
    }

    // Optional ?layout=1 2D map overlay
    if (state.layoutOverlay && this.layoutCanvas) {
      if (this.hudRefs.qaFps) {
        this.hudRefs.qaFps.textContent = `QA LAYOUT · ${Math.round(state.fps)} FPS (${state.frameMs.toFixed(1)} ms)`;
      }
      this.drawLayoutOverlay(this.layoutCanvas, state.blueprint, gameplay, capsule, director, state.navOverlayPath);
    }
  }

  private drawLayoutOverlay(
    canvas: HTMLCanvasElement,
    blueprint: WorldBlueprint,
    gameplay: GameplayState,
    capsule: CapsuleState,
    director: DirectorState,
    navPath: Vec3[],
  ): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#090b10';
    ctx.fillRect(0, 0, w, h);

    // Map [-50, 50] -> [8, w-8] (North = +Z up)
    const tx = (x: number) => 8 + ((x + 50) / 100) * (w - 16);
    const ty = (z: number) => h - 8 - ((z + 50) / 100) * (h - 16);

    for (const s of blueprint.sectors) {
      ctx.fillStyle = 'rgba(212, 163, 89, 0.1)';
      ctx.strokeStyle = s.accentHex;
      ctx.lineWidth = 1.2;
      const x0 = tx(s.minX);
      const y0 = ty(s.maxZ);
      const sw = tx(s.maxX) - x0;
      const sh = ty(s.minZ) - y0;
      ctx.fillRect(x0, y0, sw, sh);
      ctx.strokeRect(x0, y0, sw, sh);
    }

    // Ramps
    ctx.fillStyle = 'rgba(130, 190, 210, 0.45)';
    for (const r of blueprint.ramps) {
      ctx.fillRect(tx(r.minX), ty(r.maxZ), tx(r.maxX) - tx(r.minX), ty(r.minZ) - ty(r.maxZ));
    }

    // Doors (red closed, green open)
    for (const b of blueprint.boxes) {
      if (!b.doorId) continue;
      ctx.fillStyle = gameplay.doorsOpen[b.doorId] ? '#58c486' : '#d9534f';
      ctx.fillRect(tx(b.cx) - 2.5, ty(b.cz) - 2.5, 5, 5);
    }

    // Sector ID labels drawn on top for unobstructed readability
    for (const s of blueprint.sectors) {
      const x0 = tx(s.minX);
      const y0 = ty(s.maxZ);
      ctx.fillStyle = 'rgba(9, 11, 16, 0.78)';
      ctx.fillRect(x0 + 2, y0 + 2, 14, 14);
      ctx.fillStyle = s.accentHex;
      ctx.font = 'bold 11px monospace';
      ctx.fillText(s.id, x0 + 5, y0 + 13);
    }

    // Nav path if `?nav=X` active
    if (navPath.length >= 2) {
      ctx.strokeStyle = '#6ce2d6';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tx(navPath[0].x), ty(navPath[0].z));
      for (let i = 1; i < navPath.length; i++) {
        ctx.lineTo(tx(navPath[i].x), ty(navPath[i].z));
      }
      ctx.stroke();
    }

    // Director dot
    if (director.aiState !== 'disabled') {
      ctx.fillStyle = '#e64c3c';
      ctx.beginPath();
      ctx.arc(tx(director.pos.x), ty(director.pos.z), 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player dot & heading
    const px = tx(capsule.pos.x);
    const py = ty(capsule.pos.z);
    ctx.fillStyle = '#f8e6bd';
    ctx.beginPath();
    ctx.arc(px, py, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f8e6bd';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + Math.sin(capsule.yaw) * 10, py - Math.cos(capsule.yaw) * 10);
    ctx.stroke();
  }

  private renderPauseModal(run: RunManager): void {
    const canQuick = !run.config.modifiers.includes('no_quick_restart');
    this.root.innerHTML = `
      <div class="mc-modal-backdrop" data-testid="pause-modal">
        <div class="mc-modal" style="width:min(420px,92vw)">
          <div class="mc-section-label">Simulation figée · Chrono en pause</div>
          <h2>Pause</h2>
          <p class="mc-muted">Seed : <strong class="mc-mono">${escapeHtml(run.config.seed)}</strong> · Temps : <strong class="mc-mono">${formatTimeClock(run.runElapsedSec)}</strong></p>
          <div class="mc-btn-group">
            <button id="mc-pause-resume" class="mc-btn mc-btn-primary" type="button">Reprendre</button>
            ${canQuick ? '<button id="mc-pause-restart" class="mc-btn" type="button">Recommencer même seed (saute l’intro)</button>' : ''}
            <button id="mc-pause-quit" class="mc-btn mc-btn-danger" type="button">Quitter vers le menu</button>
          </div>
        </div>
      </div>
    `;
    this.root.querySelector('#mc-pause-resume')?.addEventListener('click', () => this.handlers.onResume());
    this.root.querySelector('#mc-pause-restart')?.addEventListener('click', () => this.handlers.onRestartSameSeed());
    this.root.querySelector('#mc-pause-quit')?.addEventListener('click', () => this.handlers.onQuitToMenu());
  }

  private mountCinemaOverlay(phase: 'intro' | 'cinema_outro', route: ExitRouteId): void {
    const title =
      phase === 'intro'
        ? '23:59 — Ouverture du parc'
        : route === 'portal'
          ? 'Portail du Parvis franchi'
          : route === 'cyclone'
            ? 'Descente du Cyclone Express'
            : 'Passerelle de la Grande Roue';

    this.root.innerHTML = `
      <div class="mc-cinema-overlay" data-testid="cinema-overlay">
        <div class="mc-cinema-bar" style="border-bottom:1px solid var(--border-hairline)">
          <span class="mc-section-label" style="margin:0">${title}</span>
          <span class="mc-mono mc-muted" id="mc-cin-time">00:00</span>
        </div>
        <div style="margin-top:auto;display:flex;flex-direction:column;align-items:center">
          <div class="mc-cinema-caption" id="mc-cin-caption"></div>
        </div>
        <div class="mc-cinema-bar" style="border-top:1px solid var(--border-hairline)">
          <span class="mc-muted">Maintenir <strong>Espace</strong> ou <strong>Échap</strong> (0,65 s) pour passer</span>
          <div style="width:160px">
            <div class="mc-progress-track"><div class="mc-progress-fill" id="mc-cin-skip-fill" style="width:0%"></div></div>
          </div>
        </div>
      </div>
    `;
  }

  private updateCinemaOverlay(run: RunManager): void {
    const timeEl = this.root.querySelector('#mc-cin-time');
    const capEl = this.root.querySelector('#mc-cin-caption');
    const fillEl = this.root.querySelector<HTMLElement>('#mc-cin-skip-fill');

    if (fillEl) {
      fillEl.style.width = `${Math.min(100, Math.round((run.introSkipHold / INTRO_SKIP_HOLD_SEC) * 100))}%`;
    }

    if (run.phase === 'intro') {
      if (timeEl) timeEl.textContent = `${Math.ceil(INTRO_DURATION_SEC - run.introElapsed)} s`;
      const lines = [
        '« Minuit moins une. Les grilles du Midnight Carnival viennent de se refermer derrière vous. »',
        '« Trois sorties subsistent : le Portail du Parvis, le Cyclone Express et la Nacelle de la Grande Roue. »',
        '« Huit minutes avant la cloche finale. Le Directeur patrouille — écoutez ses pas et utilisez les abris bas. »',
      ];
      const idx = Math.min(lines.length - 1, Math.floor((run.introElapsed / INTRO_DURATION_SEC) * lines.length));
      if (capEl) capEl.textContent = lines[idx];
    } else {
      if (timeEl) timeEl.textContent = `${Math.ceil(OUTRO_DURATION_SEC - run.outroElapsed)} s`;
      const outroLines: Record<ExitRouteId, string> = {
        portal: 'Les lourds vantaux du Parvis cèdent enfin. L’air froid de la route dissipe la brume du parc derrière vous.',
        cyclone: 'Le frein de secours hurle sur les rails ; la galerie s’ouvre sur la route extérieure tandis que la sirène s’éloigne.',
        wheel: 'Depuis le palier extérieur de la Grande Roue, tout le parc scintille en contrebas — vous quittez enfin l’enceinte.',
      };
      if (capEl) capEl.textContent = outroLines[run.outroRoute];
    }
  }

  private renderResultScreen(result: RunResultSummary, blueprint: WorldBlueprint): void {
    const trajSvg = buildTrajectorySvg(result.trajectory, blueprint);
    this.root.innerHTML = `
      <div class="mc-modal-backdrop" data-testid="result-screen">
        <div class="mc-modal" style="width:min(740px,95vw)">
          <div class="mc-section-label">Bilan d’expédition</div>
          <div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px">
            <h2 style="margin:0">${escapeHtml(result.causeLabel)}</h2>
            <span class="mc-mono" style="font-size:2rem;color:var(--accent-brass);font-weight:700">${result.grade ?? '—'}</span>
          </div>
          <div class="mc-btn-row" style="margin:12px 0">
            <div class="mc-hud-chip">
              <span class="mc-muted">Temps final</span>
              <strong class="mc-mono" style="font-size:1.25rem">${formatTimeClock(result.elapsedSec)}</strong>
            </div>
            <div class="mc-hud-chip">
              <span class="mc-muted">Record</span>
              <strong>${result.isNewPb ? 'NOUVEAU PB !' : result.previousPbSec ? formatTimeClock(result.previousPbSec) : 'Hors classement'}</strong>
            </div>
            <div class="mc-hud-chip">
              <span class="mc-muted">Progression</span>
              <strong class="mc-mono">+${result.xpAwarded} XP (Nv.${result.newLevel})</strong>
            </div>
          </div>

          <div style="display:grid;grid-template-columns:220px 1fr;gap:16px;align-items:start;margin:14px 0">
            <div style="background:#080a0f;border:1px solid var(--border-hairline);border-radius:6px;padding:8px">
              <div class="mc-section-label">Trajet échantillonné</div>
              ${trajSvg}
            </div>
            <div>
              <div class="mc-section-label">Splits & Comparaison fantôme</div>
              <div class="mc-list">
                ${
                  result.splits.length === 0
                    ? '<div class="mc-muted">Aucun split enregistré.</div>'
                    : result.splits
                        .map((s) => {
                          const gd = result.ghostSplitDeltas.find((d) => d.id === s.id);
                          const deltaText =
                            gd && gd.deltaSec !== null
                              ? `${gd.deltaSec <= 0 ? '' : '+'}${gd.deltaSec.toFixed(2)}s`
                              : '';
                          return `
                          <div class="mc-list-row">
                            <span>${escapeHtml(s.label)}</span>
                            <span class="mc-mono">${formatTimeClock(s.timeSec)} <span style="color:${gd && gd.deltaSec !== null && gd.deltaSec <= 0 ? '#74d198' : '#e67c73'}">${deltaText}</span></span>
                          </div>`;
                        })
                        .join('')
                }
              </div>
              ${
                result.newAchievements.length > 0
                  ? `<div class="mc-section-label" style="margin-top:12px">Succès débloqués</div>
                     <div class="mc-list">${result.newAchievements.map((a) => `<div class="mc-list-row"><strong>✓ ${escapeHtml(a.title)}</strong><span class="mc-mono">+${a.xpReward} XP</span></div>`).join('')}</div>`
                  : ''
              }
            </div>
          </div>

          <div class="mc-btn-row" style="justify-content:flex-end;margin-top:14px">
            <button id="mc-res-retry" class="mc-btn mc-btn-primary" type="button">Rejouer cette seed</button>
            <button id="mc-res-menu" class="mc-btn" type="button">Retour au menu</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#mc-res-retry')?.addEventListener('click', () => this.handlers.onRestartSameSeed());
    this.root.querySelector('#mc-res-menu')?.addEventListener('click', () => this.handlers.onQuitToMenu());
  }
}

function buildTrajectorySvg(
  points: Array<{ x: number; z: number }>,
  blueprint: WorldBlueprint,
): string {
  const tx = (x: number) => Math.round(10 + ((x + 50) / 100) * 180);
  const ty = (z: number) => Math.round(190 - ((z + 50) / 100) * 180);
  const sectorRects = blueprint.sectors
    .map((s) => {
      const x = tx(s.minX);
      const y = ty(s.maxZ);
      const w = tx(s.maxX) - x;
      const h = ty(s.minZ) - y;
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="rgba(212,163,89,0.08)" stroke="${s.accentHex}" stroke-width="0.9"/>`;
    })
    .join('');

  const poly =
    points.length >= 2
      ? `<polyline fill="none" stroke="#efe6d5" stroke-width="2" points="${points.map((p) => `${tx(p.x)},${ty(p.z)}`).join(' ')}"/>`
      : '';

  const startDot =
    points.length > 0
      ? `<circle cx="${tx(points[0].x)}" cy="${ty(points[0].z)}" r="3.5" fill="#68c98a"/>`
      : '';
  const endDot =
    points.length > 0
      ? `<circle cx="${tx(points[points.length - 1].x)}" cy="${ty(points[points.length - 1].z)}" r="4" fill="#d4a359"/>`
      : '';

  return `<svg viewBox="0 0 200 200" width="200" height="200">${sectorRects}${poly}${startDot}${endDot}</svg>`;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
