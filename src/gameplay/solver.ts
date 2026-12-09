/**
 * Constructive solvability solver + real 2-slot transaction verifier + temporal planner.
 * Used by `npm run test:seeds` (1,000 seeds verification) and by the Autopilot.
 */

import { type NavGraph } from '../physics/navgraph';
import { type Vec3 } from '../physics/math';
import { type WorldBlueprint, buildPhysicsWorld } from '../world/dimensions';
import { type ExitRouteId, type ItemCategory } from './catalog';
import { type GeneratedSeedData } from './seedGenerator';
import { GameplayState, type KeypadTargetId } from './gameState';

export interface PlanStep {
  readonly kind: 'move_and_interact' | 'submit_keypad' | 'wait_gondola' | 'walk_exit';
  readonly targetId: string;
  readonly pos: Vec3;
  readonly holdDuration?: number;
  readonly targetSlot?: 0 | 1;
  readonly keypadTarget?: KeypadTargetId;
  readonly keypadCode?: string;
  readonly description: string;
  readonly needCrouch?: boolean;
}

export interface RoutePlan {
  readonly route: ExitRouteId;
  readonly solvable: boolean;
  readonly steps: PlanStep[];
  readonly estimatedDistance: number;
  readonly estimatedTimeSec: number;
  readonly error?: string;
}

const AVG_RUNNER_SPEED = 5.4; // blended walk/sprint m/s for approximate temporal planner

function findItemWorldPos(gs: GameplayState, cat: ItemCategory): Vec3 | null {
  const ent = gs.worldItems.find((w) => w.category === cat && w.inWorld && w.revealed);
  return ent ? { ...ent.pos } : null;
}

/**
 * Generates and constructively executes a full real-2-slot transaction plan
 * for the requested exit route on a fresh GameplayState copy!
 */
export function solveRouteConstructively(
  seedData: GeneratedSeedData,
  blueprint: WorldBlueprint,
  nav: NavGraph,
  route: ExitRouteId,
): RoutePlan {
  const pw = buildPhysicsWorld(blueprint);
  const gs = new GameplayState(blueprint, pw, seedData);
  const steps: PlanStep[] = [];
  let cursor: Vec3 = { ...blueprint.defaultSpawn.pos };
  let totalDist = 0;
  let totalTime = 0;

  const canPassDoor = (doorId: string) => Boolean(gs.doorsOpen[doorId]);

  const walkTo = (dest: Vec3, allowCrouch = true): boolean => {
    const path = nav.findPath(cursor, dest, { canPassDoor, allowCrouch });
    if (!path.reachable) return false;
    totalDist += path.length;
    totalTime += path.length / AVG_RUNNER_SPEED;
    cursor = { ...dest };
    return true;
  };

  const pickupItem = (cat: ItemCategory, targetSlot?: 0 | 1): boolean => {
    const ent = gs.worldItems.find((w) => w.category === cat && w.inWorld && w.revealed);
    if (!ent) return false;
    if (!walkTo(ent.pos)) return false;
    if (targetSlot !== undefined) {
      gs.inventory.selectedSlot = targetSlot;
    }
    const ok = gs.executeInteract(ent.uid, cursor);
    if (!ok) return false;
    steps.push({
      kind: 'move_and_interact',
      targetId: ent.uid,
      pos: { ...ent.pos },
      targetSlot,
      description: `Ramasser ${cat}`,
    });
    totalTime += 0.35;
    return true;
  };

  const interactAt = (targetId: string, standPos: Vec3, holdSec: number, description: string): boolean => {
    if (!walkTo(standPos)) return false;
    const ok = gs.executeInteract(targetId, cursor);
    if (!ok) return false;
    steps.push({
      kind: 'move_and_interact',
      targetId,
      pos: { ...standPos },
      holdDuration: holdSec,
      description,
    });
    totalTime += holdSec + 0.3;
    return true;
  };

  const submitKeypadAt = (
    target: KeypadTargetId,
    standPos: Vec3,
    code: string,
    description: string,
  ): boolean => {
    if (!walkTo(standPos)) return false;
    const res = gs.submitKeypadCode(target, code);
    if (!res.ok) return false;
    steps.push({
      kind: 'submit_keypad',
      targetId: target,
      pos: { ...standPos },
      keypadTarget: target,
      keypadCode: code,
      description,
    });
    totalTime += 1.6;
    return true;
  };

  try {
    if (route === 'portal') {
      // 1. Copper badge + Ticket key (2 slots filled cleanly!)
      if (!pickupItem('badge_cuivre')) return failPlan(route, 'badge_cuivre unreachable');
      if (!pickupItem('cle_guichet')) return failPlan(route, 'cle_guichet unreachable');
      // 2. Open Ticket Office & read 1st half
      if (!interactAt('door_office', { x: -5.5, y: 0, z: -29 }, 0, 'Ouvrir bureau des guichets')) {
        return failPlan(route, 'door_office failed');
      }
      if (!interactAt('note_office', { x: -10.2, y: 0, z: -29 }, 0, 'Lire 1re moitié code Portail')) {
        return failPlan(route, 'note_office failed');
      }
      // 3. Open Records Safe with key (2nd half)
      if (!interactAt('safe_records', { x: 9.8, y: 0, z: -29 }, 0.6, 'Ouvrir coffre des registres')) {
        return failPlan(route, 'safe_records failed');
      }
      // 4. Pick up Fuse A (slot 0) & Fuse B (slot 1) via real 2-slot swaps!
      if (!pickupItem('fusible_a', 0)) return failPlan(route, 'fusible_a unreachable');
      if (!pickupItem('fusible_b', 1)) return failPlan(route, 'fusible_b unreachable');
      // 5. Go to Dispatch (-1) and install Fuse A & Fuse B one by one
      if (!interactAt('mech_dispatch_fuses', { x: 28, y: -4, z: -9.8 }, 1.1, 'Installer Fusible A')) {
        return failPlan(route, 'install fuse A failed');
      }
      if (!interactAt('mech_dispatch_fuses', { x: 28, y: -4, z: -9.8 }, 1.1, 'Installer Fusible B')) {
        return failPlan(route, 'install fuse B failed');
      }
      // 6. Enter full 6-digit code at Portal Clock Keypad
      if (
        !submitKeypadAt(
          'keypad_portal',
          { x: -1.8, y: 0, z: -38.3 },
          seedData.codes.portalFull,
          'Saisir code Portail du Parvis',
        )
      ) {
        return failPlan(route, 'keypad_portal failed');
      }
      // 7. Walk through open Portal double leaves
      const exitPos = { x: 0, y: 0, z: -44.5 };
      if (!walkTo(exitPos)) return failPlan(route, 'portal exit walk unreachable');
      steps.push({ kind: 'walk_exit', targetId: 'exit_portal', pos: exitPos, description: 'Franchir le Portail' });
      gs.step(0.05, exitPos);
      if (gs.escapedRoute !== 'portal') return failPlan(route, 'portal exit did not trigger');
    } else if (route === 'cyclone') {
      // 1. Pick up Azur badge + Manivelle (2 slots)
      if (!pickupItem('badge_azur')) return failPlan(route, 'badge_azur unreachable');
      if (!pickupItem('manivelle')) return failPlan(route, 'manivelle unreachable');
      // 2. Read Illusions Note in Sector D (code for Workshop Keypad Safe)
      if (!interactAt('note_illusions', { x: -36.1, y: 0, z: 8.5 }, 0, 'Lire billet des Illusions')) {
        return failPlan(route, 'note_illusions failed');
      }
      // 3. Open Atelier main door with Azur badge
      if (!interactAt('door_workshop', { x: -26.5, y: 0, z: 24.5 }, 0, 'Ouvrir atelier Cyclone')) {
        return failPlan(route, 'door_workshop failed');
      }
      // 4. Install Manivelle first (frees 1 slot!)
      if (!interactAt('mech_conveyor', { x: -34, y: 0, z: 28.4 }, 1.1, 'Installer Manivelle')) {
        return failPlan(route, 'install crank failed');
      }
      // 5. Open Workshop Keypad Safe with illusions code -> reveals Courroie
      if (
        !submitKeypadAt(
          'safe_workshop',
          { x: -39.5, y: 0, z: 28 },
          seedData.codes.illusionsWorkshop,
          'Ouvrir coffre à clavier atelier',
        )
      ) {
        return failPlan(route, 'safe_workshop failed');
      }
      // 6. Pick up Courroie & install into Conveyor
      if (!pickupItem('courroie')) return failPlan(route, 'courroie unreachable');
      if (!interactAt('mech_conveyor', { x: -34, y: 0, z: 28.4 }, 1.1, 'Installer Courroie')) {
        return failPlan(route, 'install belt failed');
      }
      // 7. Pick up Levier in Operator Room & start Cyclone cycle (45s open gallery!)
      if (!pickupItem('levier')) return failPlan(route, 'levier unreachable');
      if (
        !interactAt(
          'mech_cyclone_console',
          { x: -18.6, y: 0, z: 32.8 },
          0.9,
          'Installer Levier & lancer cycle Cyclone',
        )
      ) {
        return failPlan(route, 'cyclone launch failed');
      }
      // 8. Climb Cyclone ramp, cross 45s open gallery, pull Emergency Brake, walk to Road Exit
      if (!interactAt('mech_cyclone_brake', { x: -39.5, y: 3.2, z: 42.2 }, 0.85, 'Abaisser frein de secours')) {
        return failPlan(route, 'cyclone brake failed');
      }
      const exitPos = { x: -44, y: 3.2, z: 42.2 };
      if (!walkTo(exitPos)) return failPlan(route, 'cyclone exit walk unreachable');
      steps.push({ kind: 'walk_exit', targetId: 'exit_cyclone', pos: exitPos, description: 'Sortir par le Cyclone' });
      gs.step(0.05, exitPos);
      if (gs.escapedRoute !== 'cyclone') return failPlan(route, 'cyclone exit did not trigger');
    } else {
      // WHEEL ROUTE (Nacelle de la Roue)
      // 1. Pick up Ticket perforé + Badge carmin (2 slots)
      if (!pickupItem('ticket_perfore')) return failPlan(route, 'ticket_perfore unreachable');
      if (!pickupItem('badge_carmin')) return failPlan(route, 'badge_carmin unreachable');
      // 2. Open Supervisor Cabin with Ticket & Authorize with Badge carmin
      if (!interactAt('door_supervisor', { x: -4.5, y: 0, z: 22.5 }, 0, 'Ouvrir cabine superviseur')) {
        return failPlan(route, 'door_supervisor failed');
      }
      if (!interactAt('mech_wheel_auth', { x: -9.3, y: 0, z: 22.5 }, 0.6, 'Autoriser la Grande Roue')) {
        return failPlan(route, 'wheel auth failed');
      }
      // 3. Go to Dispatch (-1), flip power breaker, open Electrical Safe
      if (!interactAt('mech_dispatch_power', { x: 39.7, y: -4, z: -2 }, 0.9, 'Enclencher disjoncteur Dispatch')) {
        return failPlan(route, 'dispatch power failed');
      }
      if (!interactAt('safe_electric', { x: 39.7, y: -4, z: 4.8 }, 0.8, 'Ouvrir coffre électrique')) {
        return failPlan(route, 'safe_electric failed');
      }
      // 4. Pick up Batterie (slot 0) & Bobine (slot 1) via real 2-slot swaps!
      if (!pickupItem('batterie', 0)) return failPlan(route, 'batterie unreachable');
      if (!pickupItem('bobine', 1)) return failPlan(route, 'bobine unreachable');
      // 5. Return to Wheel Drive & install Batterie & Bobine one by one
      if (!interactAt('mech_wheel_drive', { x: 8.2, y: 0, z: 25.4 }, 1.1, 'Installer Batterie')) {
        return failPlan(route, 'install battery failed');
      }
      if (!interactAt('mech_wheel_drive', { x: 8.2, y: 0, z: 25.4 }, 1.1, 'Installer Bobine')) {
        return failPlan(route, 'install coil failed');
      }
      // 6. Climb Belvedere & board Gondola (12s transit)
      if (!interactAt('mech_wheel_gondola', { x: 0, y: 3.2, z: 37.5 }, 0.6, 'Embarquer dans la Nacelle')) {
        return failPlan(route, 'board gondola failed');
      }
      steps.push({
        kind: 'wait_gondola',
        targetId: 'mech_wheel_gondola',
        pos: { x: 0, y: 3.2, z: 42.6 },
        description: 'Transit Nacelle (12 s)',
      });
      // Advance 12s gondola transit
      for (let t = 0; t < 125; t++) {
        const res = gs.step(0.1, cursor);
        if (res.gondolaPlayerPos) cursor = { ...res.gondolaPlayerPos };
      }
      totalTime += 12.0;
      if (!gs.gondola.completed) return failPlan(route, 'gondola transit did not complete');

      // 7. Open exterior hatch & walk to Catwalk Exit
      if (!interactAt('mech_wheel_hatch', { x: 0, y: 3.2, z: 42.8 }, 0.9, 'Ouvrir trappe extérieure')) {
        return failPlan(route, 'wheel hatch failed');
      }
      const exitPos = { x: 0, y: 3.2, z: 45.8 };
      if (!walkTo(exitPos)) return failPlan(route, 'wheel exit walk unreachable');
      steps.push({ kind: 'walk_exit', targetId: 'exit_wheel', pos: exitPos, description: 'Sortir par la passerelle' });
      gs.step(0.05, exitPos);
      if (gs.escapedRoute !== 'wheel') return failPlan(route, 'wheel exit did not trigger');
    }
  } catch (err) {
    return failPlan(route, err instanceof Error ? err.message : String(err));
  }

  return {
    route,
    solvable: true,
    steps,
    estimatedDistance: Math.round(totalDist * 10) / 10,
    estimatedTimeSec: Math.round(totalTime * 10) / 10,
  };
}

function failPlan(route: ExitRouteId, error: string): RoutePlan {
  return {
    route,
    solvable: false,
    steps: [],
    estimatedDistance: 0,
    estimatedTimeSec: 0,
    error,
  };
}

export function verifyAllThreeExits(
  seedData: GeneratedSeedData,
  blueprint: WorldBlueprint,
  nav: NavGraph,
): Record<ExitRouteId, RoutePlan> {
  return {
    portal: solveRouteConstructively(seedData, blueprint, nav, 'portal'),
    cyclone: solveRouteConstructively(seedData, blueprint, nav, 'cyclone'),
    wheel: solveRouteConstructively(seedData, blueprint, nav, 'wheel'),
  };
}

export { findItemWorldPos };
