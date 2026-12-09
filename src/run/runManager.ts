/**
 * Run lifecycle manager:
 * - Phases: menu -> intro (30s, skippable via hold Space/Escape 0.65s; skipped on quick restart)
 *           -> playing (10-min ranked clock, pauses subtracted)
 *           -> cinema_outro (8s film AFTER timer stopped at physical exit trigger)
 *           -> result (trajectory map, splits, PB, XP, achievements)
 */

import { type ExitRouteId } from '../gameplay/catalog';
import { type Vec3 } from '../physics/math';
import { type RunLaunchConfig, resolveRunCategory } from './modes';
import {
  type AchievementSpec,
  type RunGrade,
  calculateXpAward,
  computeRunGrade,
  evaluateNewAchievements,
  levelFromXp,
} from './progression';
import {
  type GhostRecording,
  type GhostSample,
  type LoreDataV1,
  type SaveDataV1,
  type SplitTimestamp,
  findCompatibleGhost,
  makePbKey,
  writeSaveData,
} from './storage';

export type GamePhase = 'menu' | 'intro' | 'playing' | 'paused' | 'cinema_outro' | 'result';
export type RunOutcome = 'escaped' | 'captured' | 'timeout' | 'abandoned';

export const INTRO_DURATION_SEC = 30.0;
export const INTRO_SKIP_HOLD_SEC = 0.65;
export const OUTRO_DURATION_SEC = 8.0;
export const RANKED_TIME_LIMIT_SEC = 600.0;
export const DEFAULT_FINAL_BELL_SEC = 480.0;

export interface RunResultSummary {
  readonly outcome: RunOutcome;
  readonly route: ExitRouteId | null;
  readonly causeLabel: string;
  readonly elapsedSec: number;
  readonly grade: RunGrade;
  readonly isNewPb: boolean;
  readonly previousPbSec: number | null;
  readonly splits: SplitTimestamp[];
  readonly ghostSplitDeltas: Array<{ id: string; label: string; deltaSec: number | null }>;
  readonly trajectory: Array<{ x: number; z: number; y: number; t: number }>;
  readonly xpAwarded: number;
  readonly antiFarmFactor: number;
  readonly newAchievements: AchievementSpec[];
  readonly newLevel: number;
}

export class RunManager {
  phase: GamePhase = 'menu';
  config: RunLaunchConfig = {
    mode: 'ranked',
    seed: 'MINUIT-07',
    difficulty: 'standard',
    modifiers: [],
  };

  rulesId: 'replay-6' | 'prototype-2' = 'replay-6';
  mapId: 'park-6' | 'parvis-test-2' = 'park-6';

  introElapsed = 0;
  introSkipHold = 0;
  outroElapsed = 0;
  outroRoute: ExitRouteId = 'portal';
  cinemaPreviewOnly = false;

  /** Elapsed active gameplay seconds (pauses excluded; stops at physical exit trigger). */
  runElapsedSec = 0;
  finalBellAnnounced = false;
  outcome: RunOutcome | null = null;
  escapedRoute: ExitRouteId | null = null;

  splits: SplitTimestamp[] = [];
  trajectory: Array<{ x: number; z: number; y: number; t: number }> = [];
  private trajSampleAcc = 0;
  private ghostRecordSamples: GhostSample[] = [];
  private ghostSampleAcc = 0;
  activeGhost: GhostRecording | null = null;

  // Run telemetry flags for achievements
  usedFlashlight = false;
  usedAttractions = 0;
  usedCarousel = false;
  usedShortcuts = 0;
  usedWorkshopDetour = false;
  usedBackupCode = false;
  hidInShelter = false;

  lastResult: RunResultSummary | null = null;

  startRun(
    config: RunLaunchConfig,
    rulesId: 'replay-6' | 'prototype-2',
    mapId: 'park-6' | 'parvis-test-2',
    save: SaveDataV1,
  ): void {
    this.config = { ...config, modifiers: config.modifiers.slice() };
    this.rulesId = rulesId;
    this.mapId = mapId;
    this.cinemaPreviewOnly = false;

    this.introElapsed = 0;
    this.introSkipHold = 0;
    this.outroElapsed = 0;
    this.runElapsedSec = 0;
    this.finalBellAnnounced = false;
    this.outcome = null;
    this.escapedRoute = null;
    this.splits = [];
    this.trajectory = [];
    this.trajSampleAcc = 0;
    this.ghostRecordSamples = [];
    this.ghostSampleAcc = 0;
    this.lastResult = null;

    this.usedFlashlight = false;
    this.usedAttractions = 0;
    this.usedCarousel = false;
    this.usedShortcuts = 0;
    this.usedWorkshopDetour = false;
    this.usedBackupCode = false;
    this.hidInShelter = false;

    const category = resolveRunCategory(config);
    this.activeGhost = findCompatibleGhost(
      save,
      rulesId,
      mapId,
      category,
      config.difficulty,
      config.seed,
      config.autopilotRoute,
    );

    if (config.skipIntro || config.mode === 'test_room' || config.mode === 'autopilot') {
      this.phase = 'playing';
    } else {
      this.phase = 'intro';
    }
  }

  startCinemaPreview(kind: 'intro' | ExitRouteId): void {
    this.cinemaPreviewOnly = true;
    this.introElapsed = 0;
    this.introSkipHold = 0;
    this.outroElapsed = 0;
    if (kind === 'intro') {
      this.phase = 'intro';
    } else {
      this.outroRoute = kind;
      this.phase = 'cinema_outro';
    }
  }

  stepIntro(
    dt: number,
    skipKeyHeld: boolean,
    explicitHeldSec?: number,
  ): { finished: boolean; enteredPlaying: boolean } {
    this.introElapsed += dt;
    if (skipKeyHeld) {
      this.introSkipHold =
        explicitHeldSec !== undefined
          ? Math.max(this.introSkipHold + dt, explicitHeldSec)
          : this.introSkipHold + dt;
    } else {
      this.introSkipHold = Math.max(0, this.introSkipHold - dt * 2);
    }

    if (this.introElapsed >= INTRO_DURATION_SEC || this.introSkipHold >= INTRO_SKIP_HOLD_SEC) {
      this.introSkipHold = 0;
      if (this.cinemaPreviewOnly) {
        this.cinemaPreviewOnly = false;
        this.phase = 'menu';
        return { finished: true, enteredPlaying: false };
      }
      this.phase = 'playing';
      return { finished: true, enteredPlaying: true };
    }
    return { finished: false, enteredPlaying: false };
  }

  stepPlaying(dt: number, playerPos: Vec3, playerYaw: number, crouched: boolean): { finalBellJustRang: boolean; timedOut: boolean } {
    if (this.phase !== 'playing') return { finalBellJustRang: false, timedOut: false };

    this.runElapsedSec += dt;

    // Sample trajectory every 0.35s for result screen map
    this.trajSampleAcc += dt;
    if (this.trajSampleAcc >= 0.35 || this.trajectory.length === 0) {
      this.trajSampleAcc = 0;
      this.trajectory.push({
        x: Math.round(playerPos.x * 100) / 100,
        y: Math.round(playerPos.y * 100) / 100,
        z: Math.round(playerPos.z * 100) / 100,
        t: Math.round(this.runElapsedSec * 100) / 100,
      });
    }

    // Sample ghost frame every 0.15s
    this.ghostSampleAcc += dt;
    if (this.ghostSampleAcc >= 0.15 || this.ghostRecordSamples.length === 0) {
      this.ghostSampleAcc = 0;
      this.ghostRecordSamples.push({
        t: Math.round(this.runElapsedSec * 100) / 100,
        x: Math.round(playerPos.x * 100) / 100,
        y: Math.round(playerPos.y * 100) / 100,
        z: Math.round(playerPos.z * 100) / 100,
        yaw: Math.round(playerYaw * 1000) / 1000,
        crouched,
      });
    }

    const bellTime = this.config.modifiers.includes('early_bell') ? 300 : DEFAULT_FINAL_BELL_SEC;
    let finalBellJustRang = false;
    if (
      !this.finalBellAnnounced &&
      this.config.mode !== 'explore' &&
      this.config.mode !== 'autopilot' &&
      this.config.mode !== 'test_room' &&
      this.runElapsedSec >= bellTime
    ) {
      this.finalBellAnnounced = true;
      finalBellJustRang = true;
    }

    const hasLimit =
      this.config.mode === 'ranked' || this.config.mode === 'modified' || this.config.mode === 'daily';
    const timedOut = hasLimit && this.runElapsedSec >= RANKED_TIME_LIMIT_SEC;
    return { finalBellJustRang, timedOut };
  }

  recordSplit(id: string, label: string): void {
    if (this.splits.some((s) => s.id === id)) return;
    this.splits.push({
      id,
      label,
      timeSec: Math.round(this.runElapsedSec * 100) / 100,
    });
  }

  /** Called the instant the player triggers a physical exit: stops clock BEFORE 8s outro film. */
  triggerEscape(route: ExitRouteId, save: SaveDataV1, lore: LoreDataV1): RunResultSummary {
    this.escapedRoute = route;
    this.outcome = 'escaped';
    this.outroRoute = route;
    this.outroElapsed = 0;
    this.introSkipHold = 0;

    const summary = this.finalizeResult('escaped', route, save, lore);
    if (this.config.mode === 'test_room' || this.config.mode === 'autopilot') {
      this.phase = 'result';
    } else {
      this.phase = 'cinema_outro';
    }
    return summary;
  }

  stepOutro(
    dt: number,
    skipKeyHeld: boolean,
    explicitHeldSec?: number,
  ): { finished: boolean } {
    this.outroElapsed += dt;
    if (skipKeyHeld) {
      this.introSkipHold =
        explicitHeldSec !== undefined
          ? Math.max(this.introSkipHold + dt, explicitHeldSec)
          : this.introSkipHold + dt;
    } else {
      this.introSkipHold = Math.max(0, this.introSkipHold - dt * 2);
    }

    if (this.outroElapsed >= OUTRO_DURATION_SEC || this.introSkipHold >= INTRO_SKIP_HOLD_SEC) {
      this.introSkipHold = 0;
      if (this.cinemaPreviewOnly) {
        this.cinemaPreviewOnly = false;
        this.phase = 'menu';
      } else {
        this.phase = 'result';
      }
      return { finished: true };
    }
    return { finished: false };
  }

  triggerFailure(reason: 'captured' | 'timeout', save: SaveDataV1, lore: LoreDataV1): RunResultSummary {
    this.outcome = reason;
    const summary = this.finalizeResult(reason, null, save, lore);
    this.phase = 'result';
    return summary;
  }

  private finalizeResult(
    outcome: RunOutcome,
    route: ExitRouteId | null,
    save: SaveDataV1,
    lore: LoreDataV1,
  ): RunResultSummary {
    const elapsedSec = Math.round(this.runElapsedSec * 100) / 100;
    const escaped = outcome === 'escaped' && route !== null;
    const category = resolveRunCategory(this.config);
    const grade = category && escaped ? computeRunGrade(elapsedSec, true) : null;

    let isNewPb = false;
    let previousPbSec: number | null = null;

    if (category && escaped && route) {
      const key = makePbKey(
        this.rulesId,
        this.mapId,
        category,
        this.config.difficulty,
        route,
        this.config.seed,
      );
      const existing = save.personalBests[key];
      previousPbSec = existing ? existing.bestTimeSec : null;
      if (!existing || elapsedSec < existing.bestTimeSec) {
        isNewPb = true;
        save.personalBests[key] = {
          key,
          seed: this.config.seed,
          route,
          difficulty: this.config.difficulty,
          category,
          rulesId: this.rulesId,
          mapId: this.mapId,
          bestTimeSec: elapsedSec,
          grade,
          splits: this.splits.slice(),
          achievedAt: new Date().toISOString(),
        };
        // Save compatible translucent ghost on new PB!
        save.ghosts[key] = {
          key,
          seed: this.config.seed,
          route,
          difficulty: this.config.difficulty,
          category,
          rulesId: this.rulesId,
          mapId: this.mapId,
          totalTimeSec: elapsedSec,
          splits: this.splits.slice(),
          samples: this.ghostRecordSamples.slice(),
          recordedAt: new Date().toISOString(),
        };
      }
      if (!save.completedRoutes.includes(route)) {
        save.completedRoutes.push(route);
      }
    }

    // Track same-seed runs today for local anti-farm
    const todayKey = `${new Date().toISOString().slice(0, 10)}:${this.config.seed}`;
    const prevCount = save.dailySeedCounter[todayKey] ?? 0;
    const sameSeedRunsToday = prevCount + 1;
    if (category && category !== 'test_room') {
      save.dailySeedCounter[todayKey] = sameSeedRunsToday;
    }

    const telemetry = {
      mode: this.config.mode,
      seed: this.config.seed,
      difficulty: this.config.difficulty,
      modifiers: this.config.modifiers,
      escaped,
      route,
      elapsedSec,
      grade,
      isNewPb,
      finalBellTriggered: this.finalBellAnnounced,
      usedFlashlight: this.usedFlashlight,
      usedAttractions: this.usedAttractions,
      usedCarousel: this.usedCarousel,
      usedShortcuts: this.usedShortcuts,
      usedWorkshopDetour: this.usedWorkshopDetour,
      usedBackupCode: this.usedBackupCode,
      hidInShelter: this.hidInShelter,
      cassettesOwnedCount: lore.collectedIds.length,
      completedRoutesHistory: save.completedRoutes,
      sameSeedRunsToday,
    };

    const { xp, antiFarmFactor } = calculateXpAward(telemetry);
    save.xp += xp;
    let newLevel = levelFromXp(save.xp).level;

    const unlockedSet = new Set(save.achievements);
    const newAchievements = evaluateNewAchievements(telemetry, unlockedSet, newLevel);
    let achXp = 0;
    for (const a of newAchievements) {
      save.achievements.push(a.id);
      achXp += a.xpReward;
    }
    save.xp += achXp;
    newLevel = levelFromXp(save.xp).level;

    // Record recent run
    save.recentRuns.unshift({
      seed: this.config.seed,
      category: category ?? (this.config.mode === 'autopilot' ? 'autopilot' : 'explore'),
      route,
      elapsedSec,
      outcome,
      grade,
      date: new Date().toISOString(),
    });
    save.recentRuns = save.recentRuns.slice(0, 30);

    writeSaveData(save);

    // Split comparison vs active ghost
    const ghostSplitDeltas = this.splits.map((s) => {
      const ghostMatch = this.activeGhost?.splits.find((gs) => gs.id === s.id);
      return {
        id: s.id,
        label: s.label,
        deltaSec: ghostMatch ? Math.round((s.timeSec - ghostMatch.timeSec) * 100) / 100 : null,
      };
    });

    const causeLabel =
      outcome === 'escaped'
        ? route === 'portal'
          ? 'Évasion par le Portail du Parvis'
          : route === 'cyclone'
            ? 'Évasion par le Cyclone Express'
            : 'Évasion par la Nacelle de la Roue'
        : outcome === 'captured'
          ? 'Capturé par le Directeur (aucun grade ni PB)'
          : outcome === 'timeout'
            ? 'Limite des 10 minutes dépassée — le parc s’est refermé'
            : 'Expédition interrompue';

    const summary: RunResultSummary = {
      outcome,
      route,
      causeLabel,
      elapsedSec,
      grade,
      isNewPb,
      previousPbSec,
      splits: this.splits.slice(),
      ghostSplitDeltas,
      trajectory: this.trajectory.slice(),
      xpAwarded: xp + achXp,
      antiFarmFactor,
      newAchievements,
      newLevel,
    };

    this.lastResult = summary;
    return summary;
  }

  getRemainingSeconds(): number | null {
    if (
      this.config.mode === 'explore' ||
      this.config.mode === 'autopilot' ||
      this.config.mode === 'test_room'
    ) {
      return null;
    }
    return Math.max(0, RANKED_TIME_LIMIT_SEC - this.runElapsedSec);
  }
}

export function formatTimeClock(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const whole = Math.floor(rem);
  const hundredths = Math.floor((rem - whole) * 100);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}
