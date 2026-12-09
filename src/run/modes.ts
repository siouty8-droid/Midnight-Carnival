/**
 * Game modes, 8 combinable modifiers, and UTC daily seed helpers.
 * Ranked, modified, and daily runs keep separate personal-best tables.
 */

import { type DifficultyMode } from '../gameplay/director';
import { getUtcDailySeed } from '../core/prng';

export type RunMode = 'ranked' | 'explore' | 'modified' | 'daily' | 'autopilot' | 'test_room';
export type LeaderboardCategory = 'ranked' | 'modified' | 'daily' | 'test_room';

export type ModifierId =
  | 'blackout'
  | 'fragile_sprint'
  | 'keen_director'
  | 'early_bell'
  | 'minimal_hud'
  | 'swift_director'
  | 'no_quick_restart'
  | 'heavy_steps';

export interface ModifierSpec {
  readonly id: ModifierId;
  readonly name: string;
  readonly description: string;
  readonly xpBonusPct: number;
}

export const RUN_MODIFIERS: readonly ModifierSpec[] = [
  {
    id: 'blackout',
    name: 'Nuit sans lanternes',
    description: 'Éclairage ambiant réduit : la lampe devient indispensable.',
    xpBonusPct: 15,
  },
  {
    id: 'fragile_sprint',
    name: 'Souffle court',
    description: 'L’endurance de sprint s’épuise 40 % plus vite.',
    xpBonusPct: 15,
  },
  {
    id: 'keen_director',
    name: 'Ouïe aiguisée',
    description: 'Le Directeur perçoit les bruits 30 % plus loin.',
    xpBonusPct: 20,
  },
  {
    id: 'early_bell',
    name: 'Cloche avancée',
    description: 'Final Bell sonne dès 5:00 au lieu de 8:00.',
    xpBonusPct: 20,
  },
  {
    id: 'minimal_hud',
    name: 'HUD dépouillé',
    description: 'Masque la jauge d’endurance et les aides d’objectif.',
    xpBonusPct: 10,
  },
  {
    id: 'swift_director',
    name: 'Pas cadencé',
    description: 'Le Directeur patrouille et poursuit 12 % plus vite.',
    xpBonusPct: 25,
  },
  {
    id: 'no_quick_restart',
    name: 'Sans filet',
    description: 'Désactive le redémarrage rapide (maintien R).',
    xpBonusPct: 10,
  },
  {
    id: 'heavy_steps',
    name: 'Semelles de plomb',
    description: 'Vos pas résonnent davantage lors de la course.',
    xpBonusPct: 15,
  },
] as const;

export interface RunLaunchConfig {
  mode: RunMode;
  seed: string;
  difficulty: DifficultyMode;
  modifiers: ModifierId[];
  autopilotRoute?: 'portal' | 'cyclone' | 'wheel';
  autopilotStyle?: 'fast' | 'demo';
  skipIntro?: boolean;
}

export function resolveRunCategory(config: RunLaunchConfig): LeaderboardCategory | null {
  if (config.mode === 'explore' || config.mode === 'autopilot') return null;
  if (config.mode === 'test_room') return 'test_room';
  if (config.mode === 'daily') return 'daily';
  if (config.mode === 'modified' || config.modifiers.length > 0) return 'modified';
  return 'ranked';
}

export function createDailyRunConfig(difficulty: DifficultyMode = 'standard'): RunLaunchConfig {
  return {
    mode: 'daily',
    seed: getUtcDailySeed(),
    difficulty,
    modifiers: [],
  };
}

export function computeModifierXpMultiplier(modifiers: readonly ModifierId[]): number {
  let pct = 0;
  for (const id of modifiers) {
    const spec = RUN_MODIFIERS.find((m) => m.id === id);
    if (spec) pct += spec.xpBonusPct;
  }
  return 1 + pct / 100;
}
