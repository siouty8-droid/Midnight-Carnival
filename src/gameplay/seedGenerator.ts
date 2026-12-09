/**
 * Seeded world state generator using the 5 isolated PRNG streams:
 * - `layout`: patrol & attraction ambiance variations
 * - `items`: placement of free-roaming items across valid reachable sector spawns
 * - `codes`: deterministic generation of all keypad codes
 * - `director`: patrol route permutation & starting phase
 * - `lore`: cassette order / tape pitch variations
 */

import { createFiveStreamRng } from '../core/prng';
import { type WorldBlueprint } from '../world/dimensions';
import { type ItemCategory, LORE_CASSETTES } from './catalog';
import { type Vec3 } from '../physics/math';

export interface SeedCodes {
  readonly officeHalf: string; // 3 digits
  readonly recordsHalf: string; // 3 digits
  readonly portalFull: string; // 6 digits = officeHalf + recordsHalf
  readonly recordsBackup: string; // 4 digits (found in Dispatch)
  readonly illusionsWorkshop: string; // 4 digits (found in Palais des Miroirs)
  readonly wheelPanel: string; // 4 digits (found in Laguna)
}

export interface GeneratedItemPlacement {
  readonly category: ItemCategory;
  readonly spawnId: string;
  readonly pos: Vec3;
  readonly container: 'world' | 'safe_workshop' | 'safe_electric';
}

export interface GeneratedCassettePlacement {
  readonly id: string;
  readonly index: number;
  readonly pos: Vec3;
}

export interface GeneratedSeedData {
  readonly seed: string;
  readonly fingerprint: string;
  readonly codes: SeedCodes;
  readonly items: readonly GeneratedItemPlacement[];
  readonly cassettes: readonly GeneratedCassettePlacement[];
  readonly directorPatrolOrder: readonly string[];
  readonly layoutVariant: number;
}

/** Loose items distributed across general reachable spawns (never soft-locked behind own locks). */
const GENERAL_LOOSE_ITEMS: readonly ItemCategory[] = [
  'badge_cuivre',
  'badge_azur',
  'badge_carmin',
  'cle_guichet',
  'ticket_perfore',
  'fusible_a',
  'fusible_b',
  'manivelle',
];

export function generateSeedData(rawSeed: string, blueprint: WorldBlueprint): GeneratedSeedData {
  const rng = createFiveStreamRng(rawSeed);

  // Stream 1: layout
  const layoutVariant = rng.streams.layout.int(0, 9999);

  // Stream 3: codes
  const officeHalf = rng.streams.codes.digits(3);
  const recordsHalf = rng.streams.codes.digits(3);
  const recordsBackup = rng.streams.codes.digits(4);
  const illusionsWorkshop = rng.streams.codes.digits(4);
  const wheelPanel = rng.streams.codes.digits(4);
  const codes: SeedCodes = {
    officeHalf,
    recordsHalf,
    portalFull: `${officeHalf}${recordsHalf}`,
    recordsBackup,
    illusionsWorkshop,
    wheelPanel,
  };

  // Stream 2: items
  const items: GeneratedItemPlacement[] = [];
  if (blueprint.mapId === 'parvis-test-2') {
    const sp = blueprint.itemSpawns[0];
    items.push({
      category: 'badge_cuivre',
      spawnId: sp.id,
      pos: { ...sp.pos },
      container: 'world',
    });
  } else {
    const generalSpawns = rng.streams.items.shuffle(
      blueprint.itemSpawns.filter((s) => s.pool === 'general'),
    );
    const operatorSpawns = blueprint.itemSpawns.filter((s) => s.pool === 'operator');

    for (let i = 0; i < GENERAL_LOOSE_ITEMS.length; i++) {
      const sp = generalSpawns[i];
      items.push({
        category: GENERAL_LOOSE_ITEMS[i],
        spawnId: sp.id,
        pos: { ...sp.pos },
        container: 'world',
      });
    }

    // Levier is always placed in the Operator Room (Sector C)
    const opSpawn = rng.streams.items.pick(operatorSpawns);
    items.push({
      category: 'levier',
      spawnId: opSpawn.id,
      pos: { ...opSpawn.pos },
      container: 'world',
    });

    // Courroie is inside Workshop Keypad Safe (Sector C Atelier)
    items.push({
      category: 'courroie',
      spawnId: 'safe_workshop_out',
      pos: { x: -39.5, y: 0, z: 28.0 },
      container: 'safe_workshop',
    });

    // Batterie & Bobine are inside Powered Electrical Safe in Dispatch (Sector G)
    items.push({
      category: 'batterie',
      spawnId: 'safe_electric_bat',
      pos: { x: 39.8, y: -4, z: 4.3 },
      container: 'safe_electric',
    });
    items.push({
      category: 'bobine',
      spawnId: 'safe_electric_coil',
      pos: { x: 39.8, y: -4, z: 5.5 },
      container: 'safe_electric',
    });
  }

  // Stream 4: director patrol order
  const directorPatrolOrder = rng.streams.director.shuffle(blueprint.directorPatrolNodes);

  // Stream 5: lore cassettes
  const cassettes: GeneratedCassettePlacement[] = [];
  if (blueprint.mapId === 'park-6') {
    const casSpawns = blueprint.itemSpawns.filter((s) => s.pool === 'cassette');
    // Deterministic slight offset jitter (kept safely inside room) via lore stream
    for (let i = 0; i < LORE_CASSETTES.length && i < casSpawns.length; i++) {
      const jx = (rng.streams.lore.next() - 0.5) * 0.4;
      const jz = (rng.streams.lore.next() - 0.5) * 0.4;
      cassettes.push({
        id: LORE_CASSETTES[i].id,
        index: LORE_CASSETTES[i].index,
        pos: {
          x: Math.round((casSpawns[i].pos.x + jx) * 100) / 100,
          y: casSpawns[i].pos.y,
          z: Math.round((casSpawns[i].pos.z + jz) * 100) / 100,
        },
      });
    }
  }

  return {
    seed: rng.seed,
    fingerprint: rng.fingerprint(),
    codes,
    items,
    cassettes,
    directorPatrolOrder,
    layoutVariant,
  };
}
