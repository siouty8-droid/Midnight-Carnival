/**
 * Persistent local storage (`mc_save_v1` and `mc_lore_v1`):
 * - Separated PB tables for rules `replay-6` / map `park-6` and `parvis-test-2`
 * - Separated ranked / modified / daily leaderboards
 * - Ghost recordings compatible by (seed, route, difficulty, mode, rulesId, mapId)
 * - Validated JSON export/import with automatic pre-import backup
 * - Independent ghost purge and XP reset without wiping PBs or options
 */

import { type ExitRouteId } from '../gameplay/catalog';
import { type DifficultyMode } from '../gameplay/director';
import { type LeaderboardCategory } from './modes';
import { type RunGrade, levelFromXp } from './progression';

export const SAVE_STORAGE_KEY = 'mc_save_v1';
export const SAVE_BACKUP_KEY = 'mc_save_backup_v1';
export const LORE_STORAGE_KEY = 'mc_lore_v1';

export interface SplitTimestamp {
  readonly id: string;
  readonly label: string;
  readonly timeSec: number;
}

export interface GhostSample {
  readonly t: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly crouched: boolean;
}

export interface GhostRecording {
  readonly key: string;
  readonly seed: string;
  readonly route: ExitRouteId;
  readonly difficulty: DifficultyMode;
  readonly category: LeaderboardCategory;
  readonly rulesId: string;
  readonly mapId: string;
  readonly totalTimeSec: number;
  readonly splits: SplitTimestamp[];
  readonly samples: GhostSample[];
  readonly recordedAt: string;
}

export interface PersonalBestEntry {
  readonly key: string;
  readonly seed: string;
  readonly route: ExitRouteId;
  readonly difficulty: DifficultyMode;
  readonly category: LeaderboardCategory;
  readonly rulesId: string;
  readonly mapId: string;
  readonly bestTimeSec: number;
  readonly grade: RunGrade;
  readonly splits: SplitTimestamp[];
  readonly achievedAt: string;
}

export interface SaveDataV1 {
  version: 1;
  rulesId: 'replay-6';
  mapId: 'park-6';
  xp: number;
  achievements: string[];
  completedRoutes: ExitRouteId[];
  personalBests: Record<string, PersonalBestEntry>;
  ghosts: Record<string, GhostRecording>;
  dailySeedCounter: Record<string, number>;
  recentRuns: Array<{
    seed: string;
    category: LeaderboardCategory | 'explore' | 'autopilot';
    route: ExitRouteId | null;
    elapsedSec: number;
    outcome: 'escaped' | 'captured' | 'timeout' | 'abandoned';
    grade: RunGrade;
    date: string;
  }>;
}

export interface LoreDataV1 {
  version: 1;
  collectedIds: string[];
}

export function makePbKey(
  rulesId: string,
  mapId: string,
  category: LeaderboardCategory,
  difficulty: DifficultyMode,
  route: ExitRouteId,
  seed: string,
): string {
  return `${rulesId}|${mapId}|${category}|${difficulty}|${route}|${seed}`;
}

export function createEmptySave(): SaveDataV1 {
  return {
    version: 1,
    rulesId: 'replay-6',
    mapId: 'park-6',
    xp: 0,
    achievements: [],
    completedRoutes: [],
    personalBests: {},
    ghosts: {},
    dailySeedCounter: {},
    recentRuns: [],
  };
}

export function createEmptyLore(): LoreDataV1 {
  return {
    version: 1,
    collectedIds: [],
  };
}

export function loadSaveData(): SaveDataV1 {
  try {
    if (typeof localStorage === 'undefined') return createEmptySave();
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return createEmptySave();
    const parsed = JSON.parse(raw);
    return validateSaveData(parsed) ?? createEmptySave();
  } catch {
    return createEmptySave();
  }
}

export function writeSaveData(save: SaveDataV1): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore quota errors
  }
}

export function loadLoreData(): LoreDataV1 {
  try {
    if (typeof localStorage === 'undefined') return createEmptyLore();
    const raw = localStorage.getItem(LORE_STORAGE_KEY);
    if (!raw) return createEmptyLore();
    const parsed = JSON.parse(raw) as Partial<LoreDataV1>;
    if (!parsed || !Array.isArray(parsed.collectedIds)) return createEmptyLore();
    const clean = Array.from(new Set(parsed.collectedIds.filter((s): s is string => typeof s === 'string')));
    return { version: 1, collectedIds: clean };
  } catch {
    return createEmptyLore();
  }
}

export function writeLoreData(lore: LoreDataV1): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LORE_STORAGE_KEY, JSON.stringify(lore));
  } catch {
    // Ignore quota errors
  }
}

export function validateSaveData(raw: unknown): SaveDataV1 | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (o.version !== 1) return null;

  const base = createEmptySave();
  if (typeof o.xp === 'number' && Number.isFinite(o.xp) && o.xp >= 0) {
    base.xp = Math.floor(o.xp);
  }
  if (Array.isArray(o.achievements)) {
    base.achievements = Array.from(
      new Set(o.achievements.filter((x): x is string => typeof x === 'string')),
    );
  }
  if (Array.isArray(o.completedRoutes)) {
    base.completedRoutes = Array.from(
      new Set(
        o.completedRoutes.filter(
          (x): x is ExitRouteId => x === 'portal' || x === 'cyclone' || x === 'wheel',
        ),
      ),
    );
  }
  if (o.personalBests && typeof o.personalBests === 'object') {
    for (const [k, v] of Object.entries(o.personalBests as Record<string, unknown>)) {
      if (!v || typeof v !== 'object') continue;
      const e = v as Record<string, unknown>;
      if (typeof e.bestTimeSec === 'number' && Number.isFinite(e.bestTimeSec) && typeof e.seed === 'string') {
        base.personalBests[k] = e as unknown as PersonalBestEntry;
      }
    }
  }
  if (o.ghosts && typeof o.ghosts === 'object') {
    for (const [k, v] of Object.entries(o.ghosts as Record<string, unknown>)) {
      if (!v || typeof v !== 'object') continue;
      const g = v as Record<string, unknown>;
      if (Array.isArray(g.samples) && typeof g.totalTimeSec === 'number') {
        base.ghosts[k] = g as unknown as GhostRecording;
      }
    }
  }
  if (o.dailySeedCounter && typeof o.dailySeedCounter === 'object') {
    for (const [k, v] of Object.entries(o.dailySeedCounter as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v)) base.dailySeedCounter[k] = Math.floor(v);
    }
  }
  if (Array.isArray(o.recentRuns)) {
    base.recentRuns = (o.recentRuns as SaveDataV1['recentRuns']).slice(0, 30);
  }
  return base;
}

export interface ExportBundle {
  readonly schema: 'midnight-carnival-export-v1';
  readonly exportedAt: string;
  readonly save: SaveDataV1;
  readonly lore: LoreDataV1;
}

export function exportSaveBundle(save: SaveDataV1, lore: LoreDataV1): string {
  const bundle: ExportBundle = {
    schema: 'midnight-carnival-export-v1',
    exportedAt: new Date().toISOString(),
    save,
    lore,
  };
  return JSON.stringify(bundle, null, 2);
}

/**
 * Validates and imports a JSON save bundle, saving a backup copy first.
 */
export function importSaveBundle(
  jsonText: string,
  currentSave: SaveDataV1,
  currentLore: LoreDataV1,
): { ok: true; save: SaveDataV1; lore: LoreDataV1 } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'JSON invalide : impossible d’analyser le fichier.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Structure de sauvegarde invalide.' };
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.schema !== 'midnight-carnival-export-v1') {
    return { ok: false, error: 'Schéma non reconnu (attendu : midnight-carnival-export-v1).' };
  }

  const validSave = validateSaveData(obj.save);
  if (!validSave) {
    return { ok: false, error: 'Données de records/XP corrompues ou version incompatible.' };
  }

  const rawLore = obj.lore as Partial<LoreDataV1> | undefined;
  const validLore: LoreDataV1 = {
    version: 1,
    collectedIds: Array.isArray(rawLore?.collectedIds)
      ? Array.from(new Set(rawLore.collectedIds.filter((s): s is string => typeof s === 'string')))
      : [],
  };

  // Create pre-import backup copy
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(
        SAVE_BACKUP_KEY,
        exportSaveBundle(currentSave, currentLore),
      );
    }
  } catch {
    // Ignore backup quota error
  }

  writeSaveData(validSave);
  writeLoreData(validLore);
  return { ok: true, save: validSave, lore: validLore };
}

/** Separate action: purges recorded ghosts without touching PBs, XP, lore, or options. */
export function purgeGhosts(save: SaveDataV1): SaveDataV1 {
  const next: SaveDataV1 = { ...save, ghosts: {} };
  writeSaveData(next);
  return next;
}

/** Separate action: resets XP/level without touching PBs, ghosts, lore, or options. */
export function resetXp(save: SaveDataV1): SaveDataV1 {
  const next: SaveDataV1 = { ...save, xp: 0, dailySeedCounter: {} };
  writeSaveData(next);
  return next;
}

export function getUnlockedLevel(save: SaveDataV1): number {
  return levelFromXp(save.xp).level;
}

export function findCompatibleGhost(
  save: SaveDataV1,
  rulesId: string,
  mapId: string,
  category: LeaderboardCategory | null,
  difficulty: DifficultyMode,
  seed: string,
  preferredRoute?: ExitRouteId,
): GhostRecording | null {
  if (!category) return null;
  if (preferredRoute) {
    const exact = save.ghosts[makePbKey(rulesId, mapId, category, difficulty, preferredRoute, seed)];
    if (exact) return exact;
  }
  // Pick fastest compatible ghost on this exact seed/category/difficulty/rules/map
  let best: GhostRecording | null = null;
  for (const g of Object.values(save.ghosts)) {
    if (
      g.rulesId === rulesId &&
      g.mapId === mapId &&
      g.category === category &&
      g.difficulty === difficulty &&
      g.seed === seed
    ) {
      if (!best || g.totalTimeSec < best.totalTimeSec) best = g;
    }
  }
  return best;
}

export function sampleGhostAtTime(ghost: GhostRecording, timeSec: number): GhostSample | null {
  const arr = ghost.samples;
  if (arr.length === 0) return null;
  if (timeSec <= arr[0].t) return arr[0];
  if (timeSec >= arr[arr.length - 1].t) return arr[arr.length - 1];

  // Binary search
  let lo = 0;
  let hi = arr.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid].t <= timeSec) lo = mid;
    else hi = mid;
  }
  const a = arr[lo];
  const b = arr[hi];
  const span = Math.max(0.0001, b.t - a.t);
  const f = (timeSec - a.t) / span;
  return {
    t: timeSec,
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    z: a.z + (b.z - a.z) * f,
    yaw: a.yaw + (b.yaw - a.yaw) * f,
    crouched: f < 0.5 ? a.crouched : b.crouched,
  };
}
