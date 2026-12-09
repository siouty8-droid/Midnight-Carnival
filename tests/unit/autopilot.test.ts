/**
 * Lot 06: 150 real-physics Autopilot runs (50 distinct seeds × 3 escape routes:
 * Portail du Parvis, Cyclone Express, Nacelle de la Roue) executing with the
 * real CapsuleState + PhysicsWorld + GameplayState transaction loop.
 */

import { describe, expect, it } from 'vitest';
import {
  buildNavGraph,
  buildPhysicsWorld,
  createParkBlueprint,
} from '../../src/world/dimensions';
import { createCapsuleState } from '../../src/physics/capsule';
import { generateSeedData } from '../../src/gameplay/seedGenerator';
import { GameplayState } from '../../src/gameplay/gameState';
import { AutopilotRunner } from '../../src/player/autopilot';
import { type ExitRouteId } from '../../src/gameplay/catalog';

const ROUTES: readonly ExitRouteId[] = ['portal', 'cyclone', 'wheel'] as const;

describe('Autopilot real-physics campaign (150 runs = 50 seeds × 3 routes)', () => {
  const blueprint = createParkBlueprint();
  const nav = buildNavGraph(blueprint);

  it('completes 150 full runs using real capsule locomotion and 2-slot interactions', () => {
    const physics = buildPhysicsWorld(blueprint);
    const dummySeed = generateSeedData('PILOT-0', blueprint);
    const gameplay = new GameplayState(blueprint, physics, dummySeed);
    const pilot = new AutopilotRunner();

    let completedCount = 0;
    const maxSimSteps = 3200; // 3200 * 0.05s = 160s virtual budget per run
    const dt = 0.05;

    for (let s = 1; s <= 50; s++) {
      const seedStr = `LOT06-PILOT-${String(s).padStart(3, '0')}`;
      const seedData = generateSeedData(seedStr, blueprint);

      for (const route of ROUTES) {
        gameplay.reset(seedData);
        const capsule = createCapsuleState(
          blueprint.defaultSpawn.pos,
          blueprint.defaultSpawn.yaw,
        );

        const started = pilot.start(route, 'fast', gameplay, nav, capsule);
        expect(started, `${seedStr} ${route} failed to plan`).toBe(true);

        for (let step = 0; step < maxSimSteps && !gameplay.escapedRoute; step++) {
          const { gondolaPlayerPos } = gameplay.step(dt, capsule.pos);
          if (gondolaPlayerPos) {
            capsule.pos = { ...gondolaPlayerPos };
          } else {
            pilot.step(dt, capsule, physics, gameplay, nav);
          }
          if (!pilot.active && !gameplay.escapedRoute) break;
        }

        expect(
          gameplay.escapedRoute,
          `${seedStr} route=${route} failed at step=${pilot.stepIndex}/${pilot.plan?.steps.length} pos=(${capsule.pos.x.toFixed(1)},${capsule.pos.y.toFixed(1)},${capsule.pos.z.toFixed(1)}) reason=${pilot.failedReason}`,
        ).toBe(route);
        completedCount++;
      }
    }

    expect(completedCount).toBe(150);
  });
});
