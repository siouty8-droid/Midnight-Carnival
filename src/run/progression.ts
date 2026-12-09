/**
 * Progression system: Levels 1-40, 24 achievements (18 standard + 6 secret),
 * and local anti-farm XP caps.
 */

import { type ExitRouteId } from '../gameplay/catalog';
import { type DifficultyMode } from '../gameplay/director';
import { type ModifierId, type RunMode, computeModifierXpMultiplier } from './modes';

export const MAX_LEVEL = 40;

export interface AchievementSpec {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly secret: boolean;
  readonly xpReward: number;
}

export const ACHIEVEMENTS: readonly AchievementSpec[] = [
  // 18 Standard achievements
  { id: 'first_escape', title: 'Première aube', description: 'S’évader du parc en run classée, modifiée ou quotidienne.', secret: false, xpReward: 150 },
  { id: 'route_portal', title: 'Sous l’horloge', description: 'S’évader par le Portail du Parvis.', secret: false, xpReward: 120 },
  { id: 'route_cyclone', title: 'Express de minuit', description: 'S’évader par le Cyclone Express.', secret: false, xpReward: 120 },
  { id: 'route_wheel', title: 'Douze secondes au sommet', description: 'S’évader par la Nacelle de la Roue.', secret: false, xpReward: 120 },
  { id: 'all_three_routes', title: 'Maître des trois issues', description: 'Compléter les trois sorties différentes du parc.', secret: false, xpReward: 300 },
  { id: 'grade_a', title: 'Horloger précis', description: 'Obtenir un grade A ou supérieur.', secret: false, xpReward: 180 },
  { id: 'grade_s', title: 'Vitesse de minuit', description: 'Obtenir un grade S (moins de 3 minutes).', secret: false, xpReward: 350 },
  { id: 'cauchemar_win', title: 'Nuit de Cauchemar', description: 'S’évader en difficulté Cauchemar.', secret: false, xpReward: 320 },
  { id: 'daily_win', title: 'Rendez-vous UTC', description: 'Compléter une seed quotidienne.', secret: false, xpReward: 180 },
  { id: 'modified_win', title: 'Règles truquées', description: 'S’évader avec au moins deux modificateurs actifs.', secret: false, xpReward: 200 },
  { id: 'cassette_first', title: 'Voix sur bande', description: 'Récupérer une première cassette audio.', secret: false, xpReward: 80 },
  { id: 'cassette_all', title: 'Archiviste de la dernière nuit', description: 'Récupérer les 8 cassettes et débloquer l’épilogue.', secret: false, xpReward: 400 },
  { id: 'carousel_lure', title: 'Valse de diversion', description: 'Activer le Carrousel pendant une expédition.', secret: false, xpReward: 90 },
  { id: 'shortcuts_master', title: 'Coulisses et pompes', description: 'Ouvrir les miroirs, le théâtre ou les pompes de Laguna.', secret: false, xpReward: 100 },
  { id: 'shelter_hide', title: 'Sous les planches', description: 'Échapper à la vue du Directeur sous un abri bas.', secret: false, xpReward: 120 },
  { id: 'clean_pb', title: 'Nouveau record', description: 'Établir ou battre un Personal Best.', secret: false, xpReward: 120 },
  { id: 'level_10', title: 'Habitué du Parvis', description: 'Atteindre le niveau 10.', secret: false, xpReward: 150 },
  { id: 'level_25', title: 'Veilleur de minuit', description: 'Atteindre le niveau 25.', secret: false, xpReward: 250 },

  // 6 Secret achievements
  { id: 'secret_detour', title: 'Passage des rampants', description: 'Entrer dans l’atelier Cyclone par le détour accroupi sans ouvrir la porte azur.', secret: true, xpReward: 180 },
  { id: 'secret_backup_code', title: 'Sans clé ni serrure', description: 'Ouvrir le coffre des registres grâce au code de secours du Dispatch.', secret: true, xpReward: 180 },
  { id: 'secret_final_bell', title: 'Après la cloche', description: 'S’évader après le déclenchement de Final Bell (8:00+).', secret: true, xpReward: 240 },
  { id: 'secret_no_flash', title: 'Yeux de chouette', description: 'S’évader sans jamais allumer la lampe.', secret: true, xpReward: 260 },
  { id: 'secret_zero_noise', title: 'Ombre muette', description: 'S’évader sans activer aucune attraction bruyante.', secret: true, xpReward: 220 },
  { id: 'secret_cauchemar_s', title: 'Roi du Parc', description: 'Obtenir un grade S en difficulté Cauchemar.', secret: true, xpReward: 500 },
] as const;

export function xpForLevel(level: number): number {
  const lv = Math.max(1, Math.min(MAX_LEVEL, level));
  if (lv <= 1) return 0;
  // Smooth quadratic progression: level 40 ~ 48,000 XP
  return Math.round(120 * (lv - 1) + 28 * (lv - 1) * (lv - 1));
}

export function levelFromXp(totalXp: number): { level: number; currentXp: number; nextLevelXp: number; progress: number } {
  const safeXp = Math.max(0, Math.floor(totalXp));
  let level = 1;
  for (let lv = 2; lv <= MAX_LEVEL; lv++) {
    if (safeXp >= xpForLevel(lv)) {
      level = lv;
    } else {
      break;
    }
  }
  if (level >= MAX_LEVEL) {
    return { level: MAX_LEVEL, currentXp: safeXp, nextLevelXp: xpForLevel(MAX_LEVEL), progress: 1 };
  }
  const base = xpForLevel(level);
  const next = xpForLevel(level + 1);
  return {
    level,
    currentXp: safeXp - base,
    nextLevelXp: next - base,
    progress: Math.max(0, Math.min(1, (safeXp - base) / Math.max(1, next - base))),
  };
}

export type RunGrade = 'S' | 'A' | 'B' | 'C' | null;

export function computeRunGrade(elapsedSec: number, escaped: boolean): RunGrade {
  if (!escaped || elapsedSec > 600) return null;
  if (elapsedSec <= 180) return 'S';
  if (elapsedSec <= 300) return 'A';
  if (elapsedSec <= 450) return 'B';
  return 'C';
}

export interface RunTelemetryForProgression {
  mode: RunMode;
  seed: string;
  difficulty: DifficultyMode;
  modifiers: ModifierId[];
  escaped: boolean;
  route: ExitRouteId | null;
  elapsedSec: number;
  grade: RunGrade;
  isNewPb: boolean;
  finalBellTriggered: boolean;
  usedFlashlight: boolean;
  usedAttractions: number;
  usedCarousel?: boolean;
  usedShortcuts?: number;
  usedWorkshopDetour: boolean;
  usedBackupCode: boolean;
  hidInShelter: boolean;
  cassettesOwnedCount: number;
  completedRoutesHistory: ExitRouteId[];
  sameSeedRunsToday: number;
}

export function calculateXpAward(t: RunTelemetryForProgression): { xp: number; antiFarmFactor: number } {
  // Training / explore / autopilot / test_room award 0 XP
  if (t.mode === 'explore' || t.mode === 'autopilot' || t.mode === 'test_room') {
    return { xp: 0, antiFarmFactor: 0 };
  }
  if (!t.escaped) {
    // Small survival consolation capped by anti-farm
    const survival = Math.min(40, Math.floor(t.elapsedSec / 12));
    const factor = t.sameSeedRunsToday >= 3 ? 0.25 : 1;
    return { xp: Math.round(survival * factor), antiFarmFactor: factor };
  }

  let base = 160;
  if (t.grade === 'S') base += 160;
  else if (t.grade === 'A') base += 100;
  else if (t.grade === 'B') base += 50;

  if (t.difficulty === 'cauchemar') base = Math.round(base * 1.35);
  if (t.mode === 'daily') base += 80;
  base = Math.round(base * computeModifierXpMultiplier(t.modifiers));

  // Local anti-farm: repeating the exact same seed diminishes XP after 2 wins/day
  const antiFarmFactor =
    t.sameSeedRunsToday <= 1 ? 1.0 : t.sameSeedRunsToday === 2 ? 0.6 : t.sameSeedRunsToday === 3 ? 0.3 : 0.1;

  return { xp: Math.round(base * antiFarmFactor), antiFarmFactor };
}

export function evaluateNewAchievements(
  t: RunTelemetryForProgression,
  alreadyUnlocked: ReadonlySet<string>,
  newLevel: number,
): AchievementSpec[] {
  if (t.mode === 'autopilot' || t.mode === 'test_room') return [];

  const earned: AchievementSpec[] = [];
  const check = (id: string, cond: boolean) => {
    if (!cond || alreadyUnlocked.has(id)) return;
    const spec = ACHIEVEMENTS.find((a) => a.id === id);
    if (spec) earned.push(spec);
  };

  const competitive = t.mode === 'ranked' || t.mode === 'modified' || t.mode === 'daily';

  check('cassette_first', t.cassettesOwnedCount >= 1);
  check('cassette_all', t.cassettesOwnedCount >= 8);
  check('carousel_lure', t.usedCarousel ?? t.usedAttractions > 0);
  check('shortcuts_master', (t.usedShortcuts ?? t.usedAttractions) > 0);
  check('shelter_hide', t.hidInShelter);

  if (competitive && t.escaped && t.route) {
    check('first_escape', true);
    check('route_portal', t.route === 'portal');
    check('route_cyclone', t.route === 'cyclone');
    check('route_wheel', t.route === 'wheel');
    const routeSet = new Set<ExitRouteId>([...t.completedRoutesHistory, t.route]);
    check('all_three_routes', routeSet.size >= 3);
    check('grade_a', t.grade === 'A' || t.grade === 'S');
    check('grade_s', t.grade === 'S');
    check('cauchemar_win', t.difficulty === 'cauchemar');
    check('daily_win', t.mode === 'daily');
    check('modified_win', t.modifiers.length >= 2);
    check('clean_pb', t.isNewPb);

    // Secrets
    check('secret_detour', t.usedWorkshopDetour);
    check('secret_backup_code', t.usedBackupCode);
    check('secret_final_bell', t.finalBellTriggered);
    check('secret_no_flash', !t.usedFlashlight);
    check('secret_zero_noise', t.usedAttractions === 0);
    check('secret_cauchemar_s', t.difficulty === 'cauchemar' && t.grade === 'S');
  }

  check('level_10', newLevel >= 10);
  check('level_25', newLevel >= 25);

  return earned;
}
