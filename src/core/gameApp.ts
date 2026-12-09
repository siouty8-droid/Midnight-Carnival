/**
 * Core Game Application Orchestrator (`src/core/gameApp.ts`):
 * - Owns Babylon.js WebGL2 Engine, Scene, FreeCamera, and DOM/Window listeners
 * - Coordinates physics capsule, gameplay state, Director AI, Autopilot, procedural audio, and UI
 * - Supports zero-recreation restarts (resets data without recreating scene or listeners!)
 * - Exposes read-only `?debug=qa` diagnostic API (`window.__MC_QA__`) with `snapshot()`, `layout()`, `pathTo(sector)`
 * - Handles WebGL context lost / restored recovery cleanly
 */

import '@babylonjs/core/Culling/ray';
import '@babylonjs/core/Engines/Extensions/engine.dynamicTexture';
import '@babylonjs/core/Engines/Extensions/engine.renderTarget';
import '@babylonjs/core/Engines/Extensions/engine.renderTargetTexture';

import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { parseQueryConfig, type QueryConfig, type SectorId } from './query';
import {
  type ActionName,
  type GameSettings,
  loadSettings,
  saveSettings,
} from './settings';
import { normalizeSeed } from './prng';
import {
  type WorldBlueprint,
  buildNavGraph,
  buildPhysicsWorld,
  createParkBlueprint,
  createTestRoomBlueprint,
  getSectorAtPoint,
} from '../world/dimensions';
import { buildCarnivalScene, type SceneVisualController } from '../world/sceneBuilder';
import {
  type CapsuleState,
  createCapsuleState,
  getEyePosition,
  stepCapsule,
} from '../physics/capsule';
import { type PhysicsWorld } from '../physics/world';
import { type NavGraph } from '../physics/navgraph';
import { type Vec3, clamp } from '../physics/math';
import { generateSeedData } from '../gameplay/seedGenerator';
import { GameplayState, type InteractableTarget } from '../gameplay/gameState';
import { DirectorController } from '../gameplay/director';
import { solveRouteConstructively } from '../gameplay/solver';
import { AudioEngine } from '../audio/audioEngine';
import { AdaptiveResolutionController } from '../render/presets';
import { InputController } from '../player/input';
import { AutopilotRunner } from '../player/autopilot';
import { DEFAULT_FINAL_BELL_SEC, RunManager } from '../run/runManager';
import { type RunLaunchConfig } from '../run/modes';
import {
  type LoreDataV1,
  type SaveDataV1,
  importSaveBundle,
  loadLoreData,
  loadSaveData,
  purgeGhosts,
  resetXp,
  sampleGhostAtTime,
  writeLoreData,
} from '../run/storage';
import { AppUi } from '../ui/appUi';
import { type ExitRouteId } from '../gameplay/catalog';
import { cycleSlot, selectSlot } from '../gameplay/inventory';

export interface QaApi {
  snapshot(): Record<string, unknown>;
  layout(): Record<string, unknown>;
  pathTo(sector: SectorId): { reachable: boolean; points: Vec3[]; length: number };
}

declare global {
  interface Window {
    __MC_QA__?: QaApi;
    mcDebug?: QaApi;
  }
}

export class MidnightCarnivalApp {
  private readonly query: QueryConfig;
  private readonly engine: Engine;
  private readonly scene: Scene;
  private readonly camera: FreeCamera;

  private readonly blueprint: WorldBlueprint;
  private readonly physics: PhysicsWorld;
  private readonly nav: NavGraph;
  private readonly gameplay: GameplayState;
  private readonly director: DirectorController;
  private readonly visuals: SceneVisualController;
  private readonly audio: AudioEngine;
  private readonly adaptiveRes: AdaptiveResolutionController;
  private readonly input: InputController;
  private readonly autopilot: AutopilotRunner;
  private readonly run: RunManager;
  private readonly ui: AppUi;

  private settings: GameSettings;
  private save: SaveDataV1;
  private lore: LoreDataV1;
  private capsule: CapsuleState;

  private flashlightOn = true;
  private quickRestartHold = 0;
  private remappingAction: ActionName | null = null;
  private resetCount = 0;
  private contextLostCount = 0;
  private frameTimesMs: number[] = [];
  private lastFrameTs = performance.now();
  private navOverlayPath: Vec3[] = [];
  private cameraOrbitAngle = 0;
  private cameraBobPhase = 0;
  private cameraBobOffsetY = 0;
  private cameraBobOffsetX = 0;
  private cameraLandingDip = 0;
  private cameraLandingVel = 0;
  private cameraRoll = 0;
  private cameraDynamicFovDeg = 75;
  private stepToggle = false;
  private directorStepToggle = false;
  private directorWhirCooldown = 0;
  private resizeHandler: () => void;
  private keydownKeypadHandler: (e: KeyboardEvent) => void;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.query = parseQueryConfig();
    this.settings = loadSettings();
    this.save = loadSaveData();
    this.lore = loadLoreData();
    this.cameraDynamicFovDeg = this.settings.fovDeg;

    // Initialize WebGL2-only Babylon Engine (gracefully handles software SwiftShader!)
    this.engine = new Engine(canvas, this.settings.qualityPreset === 'high', {
      preserveDrawingBuffer: false,
      stencil: true,
      disableWebGL2Support: false,
      powerPreference: 'high-performance',
    });

    this.scene = new Scene(this.engine);
    this.camera = new FreeCamera('player_camera', new Vector3(0, 1.6, -24), this.scene);
    this.camera.minZ = 0.12;
    this.camera.maxZ = 180;
    this.camera.fov = (this.settings.fovDeg * Math.PI) / 180;

    // WebGL context lost / restored recovery
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLostCount++;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.adaptiveRes.applyPreset(
        this.engine,
        this.scene,
        this.settings.qualityPreset,
        this.query.renderScale,
        this.query.lightMode,
        this.run.config.modifiers.includes('blackout'),
      );
    });

    // Build unified world blueprint -> PhysicsWorld + NavGraph + 3D Scene
    this.blueprint = this.query.testRoom ? createTestRoomBlueprint() : createParkBlueprint();
    this.physics = buildPhysicsWorld(this.blueprint);
    this.nav = buildNavGraph(this.blueprint);
    const initialSeed = normalizeSeed(this.query.seed ?? 'MINUIT-07');
    const seedData = generateSeedData(initialSeed, this.blueprint);

    this.audio = new AudioEngine();
    this.audio.applySettings(this.settings.audio, this.settings.spatialMode);

    this.adaptiveRes = new AdaptiveResolutionController();
    this.run = new RunManager();
    this.autopilot = new AutopilotRunner();

    this.capsule = createCapsuleState(
      this.blueprint.defaultSpawn.pos,
      this.blueprint.defaultSpawn.yaw,
    );

    this.director = new DirectorController(
      this.blueprint.directorSpawn,
      seedData.directorPatrolOrder,
      this.physics,
      this.nav,
      {
        enabled: false,
        difficulty: 'standard',
        hearingMultiplier: 1,
        speedMultiplier: 1,
        finalBellTimeSec: DEFAULT_FINAL_BELL_SEC,
      },
    );

    this.gameplay = new GameplayState(this.blueprint, this.physics, seedData, {
      onNoise: (ev) => {
        if (ev.source === 'carousel') {
          this.run.usedAttractions++;
          this.run.usedCarousel = true;
        } else if (ev.source === 'mirrors' || ev.source === 'theater' || ev.source === 'pumps') {
          this.run.usedAttractions++;
          this.run.usedShortcuts++;
        }
        this.director.notifyNoise(ev, (id) => Boolean(this.gameplay.doorsOpen[id]));
      },
      onSound: (recipe, pos) => this.audio.play(recipe, pos, this.physics),
      onSubtitle: (text, dur) => this.ui.showSubtitle(text, dur),
      onOpenKeypad: (target, title, len, hint) => {
        this.input.exitPointerLock();
        this.input.modalOpen = true;
        this.ui.openKeypad(target, title, len, hint);
      },
      onOpenNote: (title, body) => {
        this.input.exitPointerLock();
        this.input.modalOpen = true;
        this.ui.openNote(title, body);
      },
      onCassetteCollected: (id) => {
        if (!this.lore.collectedIds.includes(id)) {
          this.lore.collectedIds.push(id);
          writeLoreData(this.lore);
        }
      },
      onExitTriggered: (route) => {
        this.audio.play('gondola_arrive');
        this.input.exitPointerLock();
        this.input.clearKeys();
        this.input.enabled = false;
        this.autopilot.stop();
        this.run.triggerEscape(route, this.save, this.lore);
        this.ui.invalidate();
      },
      onSplit: (id, label) => this.run.recordSplit(id, label),
    });

    this.visuals = buildCarnivalScene(
      this.scene,
      this.camera,
      this.blueprint,
      this.query.lightMode,
      this.settings.qualityPreset,
      this.settings.directorOutfit,
      this.settings.flashlightTint,
    );

    this.adaptiveRes.applyPreset(
      this.engine,
      this.scene,
      this.settings.qualityPreset,
      this.query.renderScale,
      this.query.lightMode,
      false,
    );

    this.ui = new AppUi(uiRoot, {
      onLaunchRun: (cfg) => this.launchRun(cfg),
      onResume: () => this.resumeFromPause(),
      onRestartSameSeed: () => this.restartCurrentSeed(),
      onQuitToMenu: () => this.returnToMenu(),
      onUpdateSettings: (next) => this.applyNewSettings(next),
      onSubmitKeypad: (target, code) => {
        const res = this.gameplay.submitKeypadCode(target, code);
        if (res.ok) {
          this.audio.play('keypad_ok');
          if (target === 'safe_records') this.run.usedBackupCode = true;
        }
        return res;
      },
      onCloseModal: () => {
        this.input.modalOpen = false;
        this.ui.closeModals();
      },
      onImportSave: (json) => {
        const res = importSaveBundle(json, this.save, this.lore);
        if (res.ok) {
          this.save = res.save;
          this.lore = res.lore;
          return { ok: true, message: 'Sauvegarde importée (copie de secours conservée).' };
        }
        return { ok: false, message: res.error };
      },
      onPurgeGhosts: () => {
        this.save = purgeGhosts(this.save);
      },
      onResetXp: () => {
        this.save = resetXp(this.save);
      },
      onPlayCassetteVoice: (text) => {
        this.audio.ensureStarted();
        this.audio.play('cassette_hiss');
        this.audio.speakFrench(text);
      },
      onStartRemap: (action) => {
        this.remappingAction = action;
      },
      onComputePilotEstimate: (seed, route) => {
        const sData = generateSeedData(seed, this.blueprint);
        const plan = solveRouteConstructively(sData, this.blueprint, this.nav, route);
        return {
          solvable: plan.solvable,
          timeSec: plan.estimatedTimeSec,
          dist: plan.estimatedDistance,
        };
      },
    });
    this.ui.selectedSeed = initialSeed;
    this.ui.applyAccessibilityClasses(this.settings);

    this.input = new InputController(canvas, this.settings, {
      onActionPress: (action) => this.handleActionPress(action),
      onWheelCycle: () => {
        cycleSlot(this.gameplay.inventory);
        this.audio.play('slot_select');
      },
      onManualInputDuringAutopilot: () => {
        if (this.autopilot.active) {
          this.autopilot.stop('Reprise manuelle');
          this.ui.showSubtitle('Pilote arrêté : contrôle manuel repris.', 2.5);
        }
      },
      onPointerLockLost: () => {
        if (this.run.phase === 'playing' && !this.ui.hasNonPausingModal() && !this.query.debugQa) {
          this.pauseGame();
        }
      },
      onWindowBlur: () => {
        if (this.run.phase === 'playing' && !this.query.debugQa) {
          this.pauseGame();
        }
      },
      onKeyCaptureForRemap: (code) => {
        if (!this.remappingAction) return false;
        const next: GameSettings = {
          ...this.settings,
          keybinds: { ...this.settings.keybinds, [this.remappingAction]: code },
        };
        this.remappingAction = null;
        this.ui.remappingAction = null;
        this.applyNewSettings(next);
        return true;
      },
    });

    // Direct digit typing when keypad modal is open
    this.keydownKeypadHandler = (e: KeyboardEvent) => {
      if (this.ui.keypadModal) {
        if (e.key === 'Escape') {
          this.ui.closeModals();
          this.input.modalOpen = false;
          e.preventDefault();
          return;
        }
        if (this.ui.handleKeypadKey(e.key)) {
          this.audio.play('keypad_beep');
          e.preventDefault();
        }
      }
    };
    window.addEventListener('keydown', this.keydownKeypadHandler);

    this.resizeHandler = () => this.engine.resize();
    window.addEventListener('resize', this.resizeHandler);

    // Expose Read-Only QA Diagnostic API when ?debug=qa
    if (this.query.debugQa) {
      const api: QaApi = {
        snapshot: () => this.buildQaSnapshot(),
        layout: () => this.buildQaLayout(),
        pathTo: (sector: SectorId) => this.computeReadOnlyPathTo(sector),
      };
      window.__MC_QA__ = api;
      window.mcDebug = api;
    }

    // Handle URL auto-launch flags (?explore=1, ?testRoom=1, ?cinemaPreview=...)
    if (this.query.cinemaPreview) {
      this.run.startCinemaPreview(this.query.cinemaPreview);
    } else if (this.query.testRoom) {
      this.launchRun({
        mode: 'test_room',
        seed: initialSeed,
        difficulty: 'standard',
        modifiers: [],
        skipIntro: true,
      });
    } else if (this.query.explore) {
      this.launchRun({
        mode: 'explore',
        seed: initialSeed,
        difficulty: 'standard',
        modifiers: [],
        skipIntro: this.query.skipIntro,
      });
    }

    // Start fixed-step + render loop
    this.engine.runRenderLoop(() => this.tick());
  }

  /** Launches or resets a run WITHOUT recreating the Babylon scene or DOM listeners. */
  launchRun(config: RunLaunchConfig): void {
    this.audio.ensureStarted();
    this.audio.stopSpeech();

    const cleanSeed = normalizeSeed(config.seed);
    const seedData = generateSeedData(cleanSeed, this.blueprint);
    this.gameplay.reset(seedData);
    this.autopilot.stop();
    this.ui.closeModals();
    this.input.modalOpen = false;
    this.input.clearKeys();
    this.quickRestartHold = 0;

    // Determine spawn point (diagnostic ?spawn=B only allowed in debug+explore!)
    let spawnPos = { ...this.blueprint.defaultSpawn.pos };
    let spawnYaw = this.blueprint.defaultSpawn.yaw;
    if (this.query.spawnSector && config.mode === 'explore') {
      const sec = this.blueprint.sectors.find((s) => s.id === this.query.spawnSector);
      if (sec) {
        const chosen = this.query.viewVariant === 2 ? sec.spawnView2 : sec.spawnView1;
        spawnPos = { ...chosen.pos };
        spawnYaw = chosen.yaw;
      }
    }

    this.capsule = createCapsuleState(spawnPos, spawnYaw);
    this.cameraBobPhase = 0;
    this.cameraBobOffsetY = 0;
    this.cameraBobOffsetX = 0;
    this.cameraLandingDip = 0;
    this.cameraLandingVel = 0;
    this.cameraRoll = 0;
    this.cameraDynamicFovDeg = this.settings.fovDeg;
    this.camera.fov = (this.settings.fovDeg * Math.PI) / 180;
    this.directorWhirCooldown = 0;
    this.flashlightOn = true;
    this.visuals.setFlashlightEnabled(true);

    const hasMonster =
      config.mode === 'ranked' || config.mode === 'modified' || config.mode === 'daily';
    this.director.reset(this.blueprint.directorSpawn, seedData.directorPatrolOrder, {
      enabled: hasMonster,
      difficulty: config.difficulty,
      hearingMultiplier: config.modifiers.includes('keen_director') ? 1.3 : 1.0,
      speedMultiplier: config.modifiers.includes('swift_director') ? 1.12 : 1.0,
      finalBellTimeSec: config.modifiers.includes('early_bell') ? 300 : DEFAULT_FINAL_BELL_SEC,
    });

    const blackout = config.modifiers.includes('blackout');
    this.visuals.applyLighting(this.query.lightMode, this.settings.qualityPreset, blackout);
    this.adaptiveRes.applyPreset(
      this.engine,
      this.scene,
      this.settings.qualityPreset,
      this.query.renderScale,
      this.query.lightMode,
      blackout,
    );

    this.run.startRun(
      { ...config, seed: cleanSeed },
      this.blueprint.rulesId,
      this.blueprint.mapId,
      this.save,
    );

    if (config.mode === 'autopilot' && config.autopilotRoute) {
      this.autopilot.start(
        config.autopilotRoute,
        config.autopilotStyle ?? 'fast',
        this.gameplay,
        this.nav,
        this.capsule,
      );
    }

    if (this.query.navTarget) {
      this.navOverlayPath = this.computeReadOnlyPathTo(this.query.navTarget).points;
    } else {
      this.navOverlayPath = [];
    }

    this.input.enabled = this.run.phase === 'playing';
    this.ui.invalidate();
  }

  /** Quick restart on the exact same seed: skips intro and reuses existing scene/listeners! */
  restartCurrentSeed(): void {
    this.resetCount++;
    this.launchRun({
      ...this.run.config,
      skipIntro: true,
    });
  }

  private pauseGame(): void {
    if (this.run.phase !== 'playing') return;
    this.run.phase = 'paused';
    this.input.enabled = false;
    this.input.clearKeys();
    this.input.exitPointerLock();
    this.ui.invalidate();
  }

  private resumeFromPause(): void {
    if (this.run.phase !== 'paused') return;
    this.run.phase = 'playing';
    this.input.enabled = true;
    this.ui.invalidate();
  }

  private returnToMenu(): void {
    this.autopilot.stop();
    this.audio.stopSpeech();
    this.ui.closeModals();
    this.input.modalOpen = false;
    this.input.enabled = false;
    this.input.exitPointerLock();
    this.run.phase = 'menu';
    this.ui.invalidate();
  }

  private applyNewSettings(next: GameSettings): void {
    this.settings = next;
    saveSettings(next);
    this.cameraDynamicFovDeg = next.fovDeg;
    this.camera.fov = (next.fovDeg * Math.PI) / 180;
    this.audio.applySettings(next.audio, next.spatialMode);
    this.input.updateSettings(next);
    this.visuals.applyCosmetics(next.directorOutfit, next.flashlightTint);
    const blackout = this.run.config.modifiers.includes('blackout');
    this.visuals.applyLighting(this.query.lightMode, next.qualityPreset, blackout);
    this.adaptiveRes.applyPreset(
      this.engine,
      this.scene,
      next.qualityPreset,
      this.query.renderScale,
      this.query.lightMode,
      blackout,
    );
    this.ui.applyAccessibilityClasses(next);
    this.ui.invalidate();
  }

  private handleActionPress(action: ActionName): void {
    this.audio.ensureStarted();

    if (action === 'pause') {
      if (this.ui.hasNonPausingModal()) {
        this.ui.closeModals();
        this.input.modalOpen = false;
        return;
      }
      if (this.run.phase === 'playing') {
        this.pauseGame();
        return;
      }
      if (this.run.phase === 'paused') {
        this.resumeFromPause();
        return;
      }
      return;
    }

    if (this.run.phase !== 'playing') return;

    if (action === 'journal') {
      this.ui.toggleJournal();
      this.input.modalOpen = this.ui.hasNonPausingModal();
      if (this.input.modalOpen) this.input.exitPointerLock();
      this.audio.play('notebook_open');
      return;
    }

    if (this.ui.hasNonPausingModal()) return;

    if (action === 'slot1') {
      selectSlot(this.gameplay.inventory, 0);
      this.audio.play('slot_select');
    } else if (action === 'slot2') {
      selectSlot(this.gameplay.inventory, 1);
      this.audio.play('slot_select');
    } else if (action === 'drop') {
      this.gameplay.dropSelected(this.capsule.pos);
    } else if (action === 'flashlight') {
      this.flashlightOn = !this.flashlightOn;
      if (this.flashlightOn) this.run.usedFlashlight = true;
      this.visuals.setFlashlightEnabled(this.flashlightOn);
      this.audio.play(this.flashlightOn ? 'flashlight_on' : 'flashlight_off');
    } else if (action === 'interact') {
      const target = this.getCurrentLookTarget();
      if (target) {
        if (target.canInteract && target.holdDuration === 0) {
          this.gameplay.executeInteract(target.id, this.capsule.pos);
        } else if (!target.canInteract) {
          this.audio.play('door_locked', target.pos, this.physics);
          this.ui.showSubtitle(target.hint, 2.2);
        }
      }
    }
  }

  private getLookDirection(): Vec3 {
    const yaw = this.capsule.yaw + (this.input.isActionHeld('lookBehind') ? Math.PI : 0);
    const pitch = this.capsule.pitch;
    const cosP = Math.cos(pitch);
    return {
      x: Math.sin(yaw) * cosP,
      y: -Math.sin(pitch),
      z: Math.cos(yaw) * cosP,
    };
  }

  private getCurrentLookTarget(): InteractableTarget | null {
    return this.gameplay.findTargetedInteractable(
      getEyePosition(this.capsule),
      this.getLookDirection(),
    );
  }

  private tick(): void {
    const now = performance.now();
    const rawFrameMs = now - this.lastFrameTs;
    this.lastFrameTs = now;
    const realDt = clamp(rawFrameMs / 1000, 0.001, 0.25);

    this.frameTimesMs.push(rawFrameMs);
    if (this.frameTimesMs.length > 60) this.frameTimesMs.shift();
    const avgFrameMs =
      this.frameTimesMs.reduce((a, b) => a + b, 0) / Math.max(1, this.frameTimesMs.length);
    const fps = avgFrameMs > 0 ? 1000 / avgFrameMs : 60;

    this.adaptiveRes.sampleFrame(
      rawFrameMs,
      this.engine,
      this.settings.qualityPreset,
      this.settings.adaptiveResolution,
      this.query.renderScale,
    );

    this.ui.tickSubtitle(realDt);

    let activeTarget: InteractableTarget | null = null;
    let ghostSample = null;

    if (this.run.phase === 'menu') {
      // Atmospheric slow sweeping camera over the illuminated nocturnal Carousel & Parvis
      this.cameraOrbitAngle += realDt * 0.12;
      this.camera.fov = (this.settings.fovDeg * Math.PI) / 180;
      this.camera.position.set(
        Math.sin(this.cameraOrbitAngle) * 18,
        8.5,
        Math.cos(this.cameraOrbitAngle) * 18 - 10,
      );
      this.camera.setTarget(new Vector3(0, 2.2, 0));
      this.visuals.sync(this.gameplay, this.director.state, null, this.camera, realDt);
    } else if (this.run.phase === 'intro') {
      const { enteredPlaying } = this.run.stepIntro(
        realDt,
        this.input.isSkipCinemaHeld(),
        this.input.getSkipCinemaHeldSec(),
      );
      // Dramatic crane sweep down from Clock Arch to Parvis spawn
      const t = clamp(this.run.introElapsed / 30, 0, 1);
      this.camera.fov = (this.settings.fovDeg * Math.PI) / 180;
      this.camera.position.set(Math.sin(t * Math.PI) * 5, 7.5 - t * 5.9, -36 + t * 12);
      this.camera.setTarget(new Vector3(0, 2.0, 4));
      this.visuals.sync(this.gameplay, this.director.state, null, this.camera, realDt);
      if (enteredPlaying) {
        this.input.clearKeys();
        this.input.enabled = true;
        this.ui.invalidate();
      }
    } else if (this.run.phase === 'cinema_outro') {
      const { finished } = this.run.stepOutro(
        realDt,
        this.input.isSkipCinemaHeld(),
        this.input.getSkipCinemaHeldSec(),
      );
      const t = clamp(this.run.outroElapsed / 8, 0, 1);
      this.camera.fov = (this.settings.fovDeg * Math.PI) / 180;
      if (this.run.outroRoute === 'portal') {
        this.camera.position.set(0, 2.4 + t * 3.2, -43 - t * 6);
        this.camera.setTarget(new Vector3(0, 3.5, -36));
      } else if (this.run.outroRoute === 'cyclone') {
        this.camera.position.set(-44 - t * 5, 4.8 + t * 2.4, 42.5);
        this.camera.setTarget(new Vector3(-32, 3.8, 42.5));
      } else {
        this.camera.position.set(0, 5.5 + t * 4.5, 45 + t * 4);
        this.camera.setTarget(new Vector3(0, 8, 36));
      }
      this.visuals.sync(this.gameplay, this.director.state, null, this.camera, realDt);
      if (finished) {
        this.input.clearKeys();
        this.ui.invalidate();
      }
    } else if (this.run.phase === 'playing') {
      if (this.flashlightOn && this.run.runElapsedSec > 0.5) {
        this.run.usedFlashlight = true;
      }

      // Quick restart hold R (0.5s) unless disabled by modifier
      if (
        !this.ui.hasNonPausingModal() &&
        !this.run.config.modifiers.includes('no_quick_restart') &&
        this.input.isActionHeld('quickRestart')
      ) {
        this.quickRestartHold += realDt;
        if (this.quickRestartHold >= 0.5) {
          this.quickRestartHold = 0;
          this.restartCurrentSeed();
          return;
        }
      } else {
        this.quickRestartHold = 0;
      }

      // Sub-step physics, gameplay & Director AI on ONE unified simulation clock so low-FPS stays 100% synced
      const simTotal = clamp(rawFrameMs / 1000, 0.001, 0.15);
      const subSteps = Math.max(1, Math.ceil(simTotal / 0.04));
      const subDt = simTotal / subSteps;

      const { dYaw, dPitch } = this.input.consumeLookDelta(simTotal);
      if (!this.autopilot.active) {
        this.capsule.yaw += dYaw;
        this.capsule.pitch = clamp(this.capsule.pitch + dPitch, -1.42, 1.42);
      }
      const move = this.input.sampleMoveInput();
      let steppedThisFrame = false;
      let jumpedThisFrame = false;
      let landedThisFrame = false;
      let landingImpactMax = 0;
      let exhaustedThisFrame = false;
      let crouchToggledThisFrame = false;
      let directorSteppedThisFrame = false;
      const prevAi = this.director.state.aiState;
      const heavySteps = this.run.config.modifiers.includes('heavy_steps');

      for (let s = 0; s < subSteps; s++) {
        if (this.run.phase !== 'playing') break;
        const { gondolaPlayerPos } = this.gameplay.step(subDt, this.capsule.pos);
        if (gondolaPlayerPos) {
          this.capsule.pos = { ...gondolaPlayerPos };
          this.capsule.velX = 0;
          this.capsule.velY = 0;
          this.capsule.velZ = 0;
          this.capsule.horizontalSpeed = 0;
          this.capsule.grounded = true;
          this.capsule.justStepped = false;
          this.capsule.justJumped = false;
          this.capsule.justLanded = false;
          this.capsule.justExhausted = false;
          this.capsule.justCrouchToggled = false;
        } else if (this.autopilot.active) {
          this.autopilot.step(subDt, this.capsule, this.physics, this.gameplay, this.nav);
        } else {
          stepCapsule(this.capsule, move, this.physics, subDt, {
            staminaDrainMultiplier: this.run.config.modifiers.includes('fragile_sprint') ? 1.4 : 1.0,
          });
        }
        if (this.capsule.justStepped) steppedThisFrame = true;
        if (this.capsule.justJumped) jumpedThisFrame = true;
        if (this.capsule.justLanded) {
          landedThisFrame = true;
          landingImpactMax = Math.max(landingImpactMax, this.capsule.landingImpact);
        }
        if (this.capsule.justExhausted) exhaustedThisFrame = true;
        if (this.capsule.justCrouchToggled) crouchToggledThisFrame = true;

        // Step Director AI at the exact same fixed sub-step as the player capsule
        const subEye = getEyePosition(this.capsule);
        this.director.step(
          subDt,
          this.run.runElapsedSec + (s + 1) * subDt,
          this.capsule.pos,
          subEye,
          this.capsule.crouched,
          this.capsule.inShelterId !== null,
          this.capsule.sprinting || heavySteps,
          this.capsule.justStepped,
          this.flashlightOn,
          (doorId) => Boolean(this.gameplay.doorsOpen[doorId]),
        );
        if (this.director.state.justStepped) directorSteppedThisFrame = true;
        if (this.director.state.capturedPlayer) break;
      }

      this.capsule.justStepped = steppedThisFrame;
      this.capsule.justJumped = jumpedThisFrame;
      this.capsule.justLanded = landedThisFrame;
      this.capsule.landingImpact = landingImpactMax;
      this.capsule.justExhausted = exhaustedThisFrame;
      this.capsule.justCrouchToggled = crouchToggledThisFrame;
      this.director.state.justStepped = directorSteppedThisFrame;

      // Track secret achievement flags (detour tunnel & shelter hide)
      if (
        !this.gameplay.doorsOpen['door_workshop'] &&
        this.capsule.pos.x < -29 &&
        this.capsule.pos.z > 19 &&
        this.capsule.pos.z < 31
      ) {
        this.run.usedWorkshopDetour = true;
      }
      if (this.capsule.inShelterId && this.director.state.distanceToPlayer < 12) {
        this.run.hidInShelter = true;
      }

      // Tactile locomotion SFX (footsteps, jump, land, crouch cloth, stamina exhaustion)
      if (this.capsule.justStepped) {
        this.stepToggle = !this.stepToggle;
        if (this.capsule.crouched) {
          this.audio.play('step_crouch_1', this.capsule.pos, this.physics);
        } else if (this.capsule.sprinting && this.capsule.surface === 'asphalt') {
          this.audio.play('step_sprint_1', this.capsule.pos, this.physics);
        } else {
          const surf = this.capsule.surface;
          this.audio.play(`step_${surf}_${this.stepToggle ? 1 : 2}`, this.capsule.pos, this.physics);
        }
      }
      if (this.capsule.justJumped) {
        this.audio.play('jump_launch', this.capsule.pos, this.physics);
      }
      if (this.capsule.justLanded) {
        this.audio.play('jump_land', this.capsule.pos, this.physics);
        if (!this.settings.reducedCameraMotion) {
          this.cameraLandingVel -= 0.72 * this.capsule.landingImpact;
        }
      }
      if (this.capsule.justExhausted) {
        this.audio.play('stamina_gasp');
      }
      if (this.capsule.justCrouchToggled) {
        this.audio.play('crouch_cloth');
      }

      // Hold-to-interact handling (within 2.25 m)
      activeTarget = this.getCurrentLookTarget();
      if (
        !this.ui.hasNonPausingModal() &&
        !this.autopilot.active &&
        activeTarget &&
        activeTarget.canInteract &&
        activeTarget.holdDuration > 0 &&
        this.input.isActionHeld('interact')
      ) {
        if (!this.gameplay.activeHold || this.gameplay.activeHold.targetId !== activeTarget.id) {
          this.gameplay.activeHold = {
            targetId: activeTarget.id,
            label: activeTarget.label,
            elapsed: 0,
            duration: activeTarget.holdDuration,
          };
        }
        this.gameplay.activeHold.elapsed += simTotal;
        if (this.gameplay.activeHold.elapsed >= this.gameplay.activeHold.duration) {
          const tid = activeTarget.id;
          this.gameplay.activeHold = null;
          this.gameplay.executeInteract(tid, this.capsule.pos);
        }
      } else {
        this.gameplay.activeHold = null;
      }

      // Step Run clock & trajectory/ghost recording (same simTotal clock!)
      const { finalBellJustRang, timedOut } = this.run.stepPlaying(
        simTotal,
        this.capsule.pos,
        this.capsule.yaw,
        this.capsule.crouched,
      );
      if (finalBellJustRang) {
        this.audio.play('final_bell');
        this.ui.showSubtitle('FINAL BELL — 8:00 écoulées ! Le Directeur accélère sa ronde !', 5);
      }
      if (timedOut && this.run.phase === 'playing') {
        this.input.exitPointerLock();
        this.input.enabled = false;
        this.run.triggerFailure('timeout', this.save, this.lore);
        this.ui.invalidate();
      }

      // Director spatial audio cues (heavy steps, clockwork whir, chase sting, capture)
      if (this.director.state.justStepped) {
        this.directorStepToggle = !this.directorStepToggle;
        this.audio.play(
          this.directorStepToggle ? 'director_step_l' : 'director_step_r',
          this.director.state.pos,
          this.physics,
        );
      }
      this.directorWhirCooldown = Math.max(0, this.directorWhirCooldown - simTotal);
      if (
        this.director.state.aiState !== 'disabled' &&
        this.director.state.distanceToPlayer < 16 &&
        this.director.state.currentSpeed > 0.6 &&
        this.directorWhirCooldown <= 0
      ) {
        this.directorWhirCooldown = this.director.state.aiState === 'chase' ? 2.4 : 4.8;
        this.audio.play('director_gear_whir', this.director.state.pos, this.physics);
      }
      if (prevAi !== 'chase' && this.director.state.aiState === 'chase') {
        this.audio.play('director_chase_sting');
        this.ui.showSubtitle('Le Directeur vous a repéré !', 2.5);
      }
      if (this.director.state.capturedPlayer && this.run.phase === 'playing') {
        this.audio.play('director_capture');
        this.input.exitPointerLock();
        this.input.clearKeys();
        this.input.enabled = false;
        this.run.triggerFailure('captured', this.save, this.lore);
        this.ui.invalidate();
      }

      // Update first-person camera: smooth continuous head-bob, landing knee spring, strafe roll & sprint FOV
      const eye = getEyePosition(this.capsule);
      const lookYaw = this.capsule.yaw + (this.input.isActionHeld('lookBehind') ? Math.PI : 0);
      const smoothRate = Math.min(1, simTotal * 12);

      if (!this.settings.reducedCameraMotion) {
        const movingOnGround = this.capsule.grounded && this.capsule.horizontalSpeed > 0.35;
        if (movingOnGround) {
          const cadence = this.capsule.sprinting ? 12.2 : this.capsule.crouched ? 6.4 : 8.8;
          this.cameraBobPhase += simTotal * cadence;
          const ampY = this.capsule.sprinting ? 0.044 : this.capsule.crouched ? 0.018 : 0.028;
          const ampX = this.capsule.sprinting ? 0.022 : this.capsule.crouched ? 0.008 : 0.013;
          const speedScale = clamp(this.capsule.horizontalSpeed / 4.5, 0.35, 1.35);
          const targetBobY = Math.sin(this.cameraBobPhase * 2) * ampY * speedScale;
          const targetBobX = Math.cos(this.cameraBobPhase) * ampX * speedScale;
          this.cameraBobOffsetY += (targetBobY - this.cameraBobOffsetY) * smoothRate;
          this.cameraBobOffsetX += (targetBobX - this.cameraBobOffsetX) * smoothRate;
        } else {
          this.cameraBobOffsetY += (0 - this.cameraBobOffsetY) * Math.min(1, simTotal * 10);
          this.cameraBobOffsetX += (0 - this.cameraBobOffsetX) * Math.min(1, simTotal * 10);
        }

        // Critically-damped spring for landing knee dip
        const springK = 140;
        const springD = 22;
        this.cameraLandingVel += (-springK * this.cameraLandingDip - springD * this.cameraLandingVel) * simTotal;
        this.cameraLandingDip = clamp(this.cameraLandingDip + this.cameraLandingVel * simTotal, -0.14, 0.04);

        // Subtle camera roll when strafing left/right
        const targetRoll = !this.autopilot.active ? -move.strafe * 0.014 : 0;
        this.cameraRoll += (targetRoll - this.cameraRoll) * Math.min(1, simTotal * 10);

        // Dynamic sprint FOV kick (+4.5 deg smoothly interpolated)
        const targetFovDeg = this.settings.fovDeg + (this.capsule.sprinting ? 4.5 : 0);
        this.cameraDynamicFovDeg += (targetFovDeg - this.cameraDynamicFovDeg) * Math.min(1, simTotal * 8);
      } else {
        this.cameraBobOffsetY = 0;
        this.cameraBobOffsetX = 0;
        this.cameraLandingDip = 0;
        this.cameraLandingVel = 0;
        this.cameraRoll = 0;
        this.cameraDynamicFovDeg = this.settings.fovDeg;
      }

      this.camera.fov = (this.cameraDynamicFovDeg * Math.PI) / 180;
      const rightX = Math.cos(lookYaw);
      const rightZ = -Math.sin(lookYaw);
      this.camera.position.set(
        eye.x + rightX * this.cameraBobOffsetX,
        eye.y + this.cameraBobOffsetY + this.cameraLandingDip,
        eye.z + rightZ * this.cameraBobOffsetX,
      );
      this.camera.rotation.set(this.capsule.pitch, lookYaw, this.cameraRoll);

      // Update spatial audio listener & dynamic music
      this.audio.updateListener(eye, lookYaw);
      this.audio.stepMusic(
        simTotal,
        this.director.state.distanceToPlayer,
        this.director.state.aiState === 'chase',
        this.director.state.finalBellActive,
        this.gameplay.carouselTimer,
        this.physics,
      );

      // Update compatible PB Ghost playback
      if (this.run.activeGhost) {
        ghostSample = sampleGhostAtTime(this.run.activeGhost, this.run.runElapsedSec);
      }

      this.visuals.sync(this.gameplay, this.director.state, ghostSample, this.camera, simTotal);
    }

    this.scene.render();

    const currentSector = getSectorAtPoint(this.capsule.pos, this.blueprint);
    this.ui.render({
      run: this.run,
      settings: this.settings,
      save: this.save,
      lore: this.lore,
      gameplay: this.gameplay,
      capsule: this.capsule,
      sector: currentSector,
      director: this.director.state,
      target: activeTarget,
      autopilot: this.autopilot.getStatus(),
      quickRestartHold: this.quickRestartHold,
      flashlightOn: this.flashlightOn,
      fps,
      frameMs: avgFrameMs,
      layoutOverlay: this.query.layoutOverlay,
      navOverlayPath: this.navOverlayPath,
      blueprint: this.blueprint,
    });
  }

  private buildQaSnapshot(): Record<string, unknown> {
    const sector = getSectorAtPoint(this.capsule.pos, this.blueprint);
    return {
      mapId: this.blueprint.mapId,
      rulesId: this.blueprint.rulesId,
      seed: this.gameplay.seedData.seed,
      fingerprint: this.gameplay.seedData.fingerprint,
      phase: this.run.phase,
      mode: this.run.config.mode,
      elapsedSec: Math.round(this.run.runElapsedSec * 100) / 100,
      resetCount: this.resetCount,
      contextLostCount: this.contextLostCount,
      player: {
        pos: { ...this.capsule.pos },
        yaw: Math.round(this.capsule.yaw * 1000) / 1000,
        crouched: this.capsule.crouched,
        forcedCrouch: this.capsule.forcedCrouch,
        stamina: Math.round(this.capsule.stamina * 1000) / 1000,
        inShelterId: this.capsule.inShelterId,
        sector: sector.id,
        inventory: [...this.gameplay.inventory.slots],
        selectedSlot: this.gameplay.inventory.selectedSlot,
      },
      puzzle: {
        doorsOpen: { ...this.gameplay.doorsOpen },
        fuseA: this.gameplay.fuseAInstalled,
        fuseB: this.gameplay.fuseBInstalled,
        crank: this.gameplay.crankInstalled,
        belt: this.gameplay.beltInstalled,
        lever: this.gameplay.leverInstalled,
        cycloneTimer: Math.round(this.gameplay.cycloneTimer * 10) / 10,
        wheelAuth: this.gameplay.wheelAuthorized,
        battery: this.gameplay.batteryInstalled,
        coil: this.gameplay.coilInstalled,
        gondolaCompleted: this.gameplay.gondola.completed,
        carouselTimer: Math.round(this.gameplay.carouselTimer * 10) / 10,
        escapedRoute: this.gameplay.escapedRoute,
        codes: { ...this.gameplay.seedData.codes },
      },
      director: {
        aiState: this.director.state.aiState,
        pos: { ...this.director.state.pos },
        detectionMeter: Math.round(this.director.state.detectionMeter * 100) / 100,
        finalBellActive: this.director.state.finalBellActive,
        boneCount: this.visuals.directorRig.boneCount,
        lodLevel: this.visuals.directorRig.getLodLevel(),
      },
      audio: this.audio.getStats(),
      render: this.adaptiveRes.getMetrics(),
      autopilot: this.autopilot.getStatus(),
      itemsInWorld: this.gameplay.worldItems
        .filter((i) => i.inWorld && i.revealed)
        .map((i) => ({ uid: i.uid, category: i.category, pos: { ...i.pos } })),
    };
  }

  private buildQaLayout(): Record<string, unknown> {
    return {
      mapId: this.blueprint.mapId,
      sectors: this.blueprint.sectors.map((s) => ({
        id: s.id,
        name: s.name,
        bounds: { minX: s.minX, maxX: s.maxX, minZ: s.minZ, maxZ: s.maxZ, baseY: s.baseY },
      })),
      ramps: this.blueprint.ramps,
      shelters: this.blueprint.shelters,
      doors: Object.keys(this.gameplay.doorsOpen),
      navNodeCount: this.nav.nodes.size,
    };
  }

  private computeReadOnlyPathTo(sectorId: SectorId): { reachable: boolean; points: Vec3[]; length: number } {
    const target = this.nav.getSectorCenterNode(sectorId);
    if (!target) return { reachable: false, points: [], length: 0 };
    const res = this.nav.findPath(this.capsule.pos, target.pos, {
      canPassDoor: (id) => Boolean(this.gameplay.doorsOpen[id]),
      allowCrouch: true,
    });
    return { reachable: res.reachable, points: res.points, length: res.length };
  }

  dispose(): void {
    window.removeEventListener('resize', this.resizeHandler);
    window.removeEventListener('keydown', this.keydownKeypadHandler);
    this.input.dispose();
    this.scene.dispose();
    this.engine.dispose();
  }
}

export type { ExitRouteId };
