/**
 * `npm run test:seeds`:
 * Verifies determinism of 1,000 seeds across 5 isolated PRNG streams,
 * constructive solvability of ALL THREE exits (Portail, Cyclone, Roue)
 * using real 2-slot inventory transactions, and temporal planner bounds.
 */

import { describe, expect, it } from 'vitest';
import { buildNavGraph, createParkBlueprint } from '../../src/world/dimensions';
import { generateSeedData } from '../../src/gameplay/seedGenerator';
import { verifyAllThreeExits } from '../../src/gameplay/solver';
import { PRNG_STREAMS, createFiveStreamRng } from '../../src/core/prng';

describe('Seed determinism & constructive solvability (1,000 seeds × 3 exits)', () => {
  const blueprint = createParkBlueprint();
  const nav = buildNavGraph(blueprint);

  it('produces identical 5-stream output across repeated runs for 1,000 seeds', () => {
    const fingerprints = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      const seed = `MC-SEED-${String(i).padStart(4, '0')}`;
      const r1 = createFiveStreamRng(seed);
      const r2 = createFiveStreamRng(seed);
      expect(r1.fingerprint()).toBe(r2.fingerprint());
      for (const streamName of PRNG_STREAMS) {
        expect(r1.streams[streamName].int(0, 1_000_000)).toBe(
          r2.streams[streamName].int(0, 1_000_000),
        );
      }
      fingerprints.add(r1.fingerprint());
    }
    expect(fingerprints.size).toBe(1000);
  });

  it('proves all 3 escape routes solvable with real 2-slot transactions on 1,000 seeds', () => {
    let portalTimes = 0;
    let cycloneTimes = 0;
    let wheelTimes = 0;

    for (let i = 0; i < 1000; i++) {
      const seed = `MC-SEED-${String(i).padStart(4, '0')}`;
      const data = generateSeedData(seed, blueprint);
      const result = verifyAllThreeExits(data, blueprint, nav);

      expect(result.portal.solvable, `${seed} portal: ${result.portal.error}`).toBe(true);
      expect(result.cyclone.solvable, `${seed} cyclone: ${result.cyclone.error}`).toBe(true);
      expect(result.wheel.solvable, `${seed} wheel: ${result.wheel.error}`).toBe(true);

      // Every plan must fit comfortably within the 10-minute (600s) ranked time limit!
      expect(result.portal.estimatedTimeSec).toBeLessThan(300);
      expect(result.cyclone.estimatedTimeSec).toBeLessThan(300);
      expect(result.wheel.estimatedTimeSec).toBeLessThan(300);

      portalTimes += result.portal.estimatedTimeSec;
      cycloneTimes += result.cyclone.estimatedTimeSec;
      wheelTimes += result.wheel.estimatedTimeSec;
    }

    expect(portalTimes / 1000).toBeGreaterThan(20);
    expect(cycloneTimes / 1000).toBeGreaterThan(20);
    expect(wheelTimes / 1000).toBeGreaterThan(30);
  });
});
