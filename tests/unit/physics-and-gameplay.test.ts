import { describe, expect, it } from 'vitest';
import {
  createParkBlueprint,
  createTestRoomBlueprint,
  buildPhysicsWorld,
  buildNavGraph,
} from '../../src/world/dimensions';
import {
  CAPSULE_RADIUS,
  CROUCH_HEIGHT,
  STAND_HEIGHT,
  createCapsuleState,
  getEyePosition,
  stepCapsule,
} from '../../src/physics/capsule';
import { generateSeedData } from '../../src/gameplay/seedGenerator';
import { GameplayState } from '../../src/gameplay/gameState';
import { DirectorController } from '../../src/gameplay/director';
import { ALL_ITEM_CATEGORIES, LORE_CASSETTES } from '../../src/gameplay/catalog';
import {
  createEmptyLore,
  createEmptySave,
  exportSaveBundle,
  importSaveBundle,
  purgeGhosts,
  resetXp,
} from '../../src/run/storage';
import {
  ACHIEVEMENTS,
  MAX_LEVEL,
  evaluateNewAchievements,
  levelFromXp,
  xpForLevel,
} from '../../src/run/progression';
import { RUN_MODIFIERS } from '../../src/run/modes';
import { RunManager } from '../../src/run/runManager';

describe('PhysicsWorld & Capsule locomotion', () => {
  it('drains sprint stamina in ~5.5s and recovers in ~4.5s', () => {
    const bp = createTestRoomBlueprint();
    const pw = buildPhysicsWorld(bp);
    const cap = createCapsuleState({ x: 0, y: 0, z: -8 }, 0);
    expect(cap.stamina).toBe(1);

    // Sprint in place / forward for 5.6 seconds (turning back and forth inside test room)
    for (let i = 0; i < 280; i++) {
      cap.yaw = i % 80 < 40 ? 0 : Math.PI;
      stepCapsule(cap, { forward: 1, strafe: 0, sprint: true, crouch: false, jump: false }, pw, 0.02);
    }
    expect(cap.stamina).toBeLessThanOrEqual(0.05);
    expect(cap.exhausted).toBe(true);

    // Rest for 4.6 seconds -> should recover completely to 1.0
    for (let i = 0; i < 230; i++) {
      stepCapsule(cap, { forward: 0, strafe: 0, sprint: false, crouch: false, jump: false }, pw, 0.02);
    }
    expect(cap.stamina).toBeCloseTo(1.0, 2);
    expect(cap.exhausted).toBe(false);
  });

  it('keeps posture crouched under low ceiling shelter even after releasing Ctrl', () => {
    const bp = createTestRoomBlueprint();
    const pw = buildPhysicsWorld(bp);
    // Test room shelter is centered at (-6, 0, 0) with roof bottom at 1.32m
    const cap = createCapsuleState({ x: -6, y: 0, z: 0 }, 0);
    cap.crouched = true;
    cap.height = CROUCH_HEIGHT;

    // Release crouch while directly under low shelter roof
    for (let i = 0; i < 20; i++) {
      stepCapsule(cap, { forward: 0, strafe: 0, sprint: false, crouch: false, jump: false }, pw, 0.02);
    }
    expect(cap.crouched).toBe(true);
    expect(cap.forcedCrouch).toBe(true);
    expect(cap.height).toBe(CROUCH_HEIGHT);
    expect(cap.inShelterId).toBe('shelter_test');

    // Walk South out of the shelter -> automatically stands up!
    cap.yaw = Math.PI;
    for (let i = 0; i < 120; i++) {
      stepCapsule(cap, { forward: 1, strafe: 0, sprint: false, crouch: false, jump: false }, pw, 0.02);
    }
    expect(cap.inShelterId).toBeNull();
    expect(cap.crouched).toBe(false);
    expect(cap.height).toBe(STAND_HEIGHT);
  });

  it('traverses multi-level ramps cleanly (Dispatch -4m & Belvédère +3.2m)', () => {
    const bp = createParkBlueprint();
    const pw = buildPhysicsWorld(bp);

    // Ramp B -> G: X: 14 -> 22.5, Y: 0 -> -4
    const capDown = createCapsuleState({ x: 13.5, y: 0, z: 0 }, Math.PI / 2);
    for (let i = 0; i < 160; i++) {
      stepCapsule(capDown, { forward: 1, strafe: 0, sprint: false, crouch: false, jump: false }, pw, 0.02);
    }
    expect(capDown.pos.x).toBeGreaterThan(22);
    expect(capDown.pos.y).toBeCloseTo(-4.0, 1);

    // Ramp F -> Belvédère: Z: 27 -> 34.4, Y: 0 -> +3.2
    const capUp = createCapsuleState({ x: 0, y: 0, z: 26.5 }, 0);
    for (let i = 0; i < 140; i++) {
      stepCapsule(capUp, { forward: 1, strafe: 0, sprint: false, crouch: false, jump: false }, pw, 0.02);
    }
    expect(capUp.pos.z).toBeGreaterThan(34);
    expect(capUp.pos.y).toBeCloseTo(3.2, 1);
  });

  it('allows entering Atelier through rear crouch detour without Azur badge', () => {
    const bp = createParkBlueprint();
    const pw = buildPhysicsWorld(bp);
    // Stand in front of crouch detour lintel at (-38, 0, 17.5) facing +Z
    const standCap = createCapsuleState({ x: -38, y: 0, z: 17.5 }, 0);
    for (let i = 0; i < 60; i++) {
      stepCapsule(standCap, { forward: 1, strafe: 0, sprint: false, crouch: false, jump: false }, pw, 0.02);
    }
    // Standing player blocked by lintel at Z=19
    expect(standCap.pos.z).toBeLessThan(19 - CAPSULE_RADIUS + 0.15);

    // Crouched player slides cleanly under lintel into Atelier (Z > 20)!
    const crouchCap = createCapsuleState({ x: -38, y: 0, z: 17.5 }, 0);
    for (let i = 0; i < 120; i++) {
      stepCapsule(crouchCap, { forward: 1, strafe: 0, sprint: false, crouch: true, jump: false }, pw, 0.02);
    }
    expect(crouchCap.pos.z).toBeGreaterThan(20.0);
  });
});

describe('Gameplay catalog, 2-slot inventory & alternate routes', () => {
  it('defines 12 item categories, 8 cassettes, 7 shelters, 8 modifiers, and 24 achievements (6 secret)', () => {
    const bp = createParkBlueprint();
    expect(ALL_ITEM_CATEGORIES).toHaveLength(12);
    expect(LORE_CASSETTES).toHaveLength(8);
    expect(bp.sectors).toHaveLength(7);
    expect(bp.shelters).toHaveLength(7);
    expect(RUN_MODIFIERS).toHaveLength(8);
    expect(ACHIEVEMENTS).toHaveLength(24);
    expect(ACHIEVEMENTS.filter((a) => a.secret)).toHaveLength(6);
  });

  it('swaps selected slot when picking up a 3rd item and frees slot when installing parts', () => {
    const bp = createParkBlueprint();
    const pw = buildPhysicsWorld(bp);
    const seed = generateSeedData('INV-TEST-1', bp);
    const gs = new GameplayState(bp, pw, seed);

    const a = gs.worldItems.find((w) => w.category === 'badge_cuivre')!;
    const b = gs.worldItems.find((w) => w.category === 'fusible_a')!;
    const c = gs.worldItems.find((w) => w.category === 'fusible_b')!;

    expect(gs.executeInteract(a.uid, a.pos)).toBe(true);
    expect(gs.executeInteract(b.uid, b.pos)).toBe(true);
    expect(gs.inventory.slots).toEqual(['badge_cuivre', 'fusible_a']);

    // Select slot 0 (badge_cuivre) and pick up fusible_b -> swaps badge_cuivre to ground!
    gs.inventory.selectedSlot = 0;
    expect(gs.executeInteract(c.uid, { x: 1, y: 0, z: 1 })).toBe(true);
    expect(gs.inventory.slots).toEqual(['fusible_b', 'fusible_a']);
    const droppedCopper = gs.worldItems.find((w) => w.category === 'badge_cuivre')!;
    expect(droppedCopper.inWorld).toBe(true);

    // Install Fuse A & Fuse B one by one -> frees both slots!
    expect(gs.executeInteract('mech_dispatch_fuses', { x: 28, y: -4, z: -10 })).toBe(true);
    expect(gs.fuseAInstalled).toBe(true);
    expect(gs.executeInteract('mech_dispatch_fuses', { x: 28, y: -4, z: -10 })).toBe(true);
    expect(gs.fuseBInstalled).toBe(true);
    expect(gs.inventory.slots).toEqual([null, null]);
  });

  it('supports alternate codes (backup Records Safe code & Wheel Panel code)', () => {
    const bp = createParkBlueprint();
    const pw = buildPhysicsWorld(bp);
    const seed = generateSeedData('ALT-CODES-42', bp);
    const gs = new GameplayState(bp, pw, seed);

    expect(gs.submitKeypadCode('safe_records', '0000').ok).toBe(false);
    expect(gs.submitKeypadCode('safe_records', seed.codes.recordsBackup).ok).toBe(true);
    expect(gs.recordsSafeOpen).toBe(true);

    expect(gs.submitKeypadCode('mech_wheel_auth', seed.codes.wheelPanel).ok).toBe(true);
    expect(gs.wheelAuthorized).toBe(true);
  });
});

describe('Director AI fairness, noise attraction & Final Bell', () => {
  it('investigates Carousel noise event and cannot see player crouched inside a shelter', () => {
    const bp = createParkBlueprint();
    const pw = buildPhysicsWorld(bp);
    const nav = buildNavGraph(bp);
    const seed = generateSeedData('DIR-TEST-7', bp);
    const dir = new DirectorController(bp.directorSpawn, seed.directorPatrolOrder, pw, nav, {
      enabled: true,
      difficulty: 'cauchemar',
      hearingMultiplier: 1,
      speedMultiplier: 1,
      finalBellTimeSec: 480,
    });

    // Trigger Carousel noise at (0, 1.5, 0)
    const heard = dir.notifyNoise(
      { id: 1, source: 'carousel', pos: { x: 0, y: 1.5, z: 0 }, radius: 48, intensity: 1, time: 1 },
      () => false,
    );
    expect(heard).toBe(true);
    expect(dir.state.aiState).toBe('investigate');

    // Place player crouched inside Shelter A (+10, 0, -20) with Director nearby at (+6, 0, -20)
    dir.state.pos = { x: 6, y: 0, z: -20 };
    dir.state.yaw = Math.PI / 2;
    const cap = createCapsuleState({ x: 10, y: 0, z: -20 }, 0);
    cap.crouched = true;
    cap.inShelterId = 'shelter_A';

    dir.step(0.05, 500, cap.pos, getEyePosition(cap), true, true, false, false, false, () => false);
    expect(dir.state.playerVisible).toBe(false);
    expect(dir.state.finalBellActive).toBe(true);
  });
});

describe('Storage export/import, purge & progression levels', () => {
  it('validates export/import, preserves PBs when purging ghosts or resetting XP, and scales to level 40', () => {
    const save = createEmptySave();
    save.xp = xpForLevel(MAX_LEVEL);
    save.personalBests['k1'] = {
      key: 'k1',
      seed: 'MINUIT-07',
      route: 'portal',
      difficulty: 'standard',
      category: 'ranked',
      rulesId: 'replay-6',
      mapId: 'park-6',
      bestTimeSec: 142.5,
      grade: 'S',
      splits: [],
      achievedAt: new Date().toISOString(),
    };
    save.ghosts['k1'] = {
      key: 'k1',
      seed: 'MINUIT-07',
      route: 'portal',
      difficulty: 'standard',
      category: 'ranked',
      rulesId: 'replay-6',
      mapId: 'park-6',
      totalTimeSec: 142.5,
      splits: [],
      samples: [{ t: 0, x: 0, y: 0, z: -24, yaw: 0, crouched: false }],
      recordedAt: new Date().toISOString(),
    };

    expect(levelFromXp(save.xp).level).toBe(40);

    const lore = createEmptyLore();
    lore.collectedIds = ['cassette_1', 'cassette_2'];

    const json = exportSaveBundle(save, lore);
    const imported = importSaveBundle(json, createEmptySave(), createEmptyLore());
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.save.xp).toBe(save.xp);
      expect(imported.lore.collectedIds).toEqual(['cassette_1', 'cassette_2']);
    }

    // Invalid JSON cleanly rejected
    expect(importSaveBundle('{bad json', save, lore).ok).toBe(false);

    // Purge ghosts keeps PBs & XP
    const afterPurge = purgeGhosts(save);
    expect(Object.keys(afterPurge.ghosts)).toHaveLength(0);
    expect(afterPurge.personalBests['k1'].bestTimeSec).toBe(142.5);
    expect(afterPurge.xp).toBe(save.xp);

    // Reset XP keeps PBs
    const afterResetXp = resetXp(afterPurge);
    expect(afterResetXp.xp).toBe(0);
    expect(afterResetXp.personalBests['k1'].bestTimeSec).toBe(142.5);
  });

  it('does not auto-skip the 8s outro cinematic after skipping the intro, and separates carousel vs shortcuts achievements', () => {
    const save = createEmptySave();
    const lore = createEmptyLore();
    const rm = new RunManager();
    rm.startRun(
      { mode: 'ranked', seed: 'MINUIT-07', difficulty: 'standard', modifiers: [], skipIntro: false },
      'replay-6',
      'park-6',
      save,
    );
    expect(rm.phase).toBe('intro');
    const introRes = rm.stepIntro(0.05, true, 0.75);
    expect(introRes.enteredPlaying).toBe(true);
    expect(rm.phase).toBe('playing');
    expect(rm.introSkipHold).toBe(0);

    rm.triggerEscape('portal', save, lore);
    expect(rm.phase).toBe('cinema_outro');
    // Frame 1 without holding Space must NOT immediately finish the outro!
    const outroFrame1 = rm.stepOutro(0.05, false, 0);
    expect(outroFrame1.finished).toBe(false);
    expect(rm.phase).toBe('cinema_outro');

    // Carousel alone unlocks carousel_lure without unlocking shortcuts_master
    const carouselOnly = evaluateNewAchievements(
      {
        mode: 'ranked',
        seed: 'MINUIT-07',
        difficulty: 'standard',
        modifiers: [],
        escaped: false,
        route: null,
        elapsedSec: 20,
        grade: null,
        isNewPb: false,
        finalBellTriggered: false,
        usedFlashlight: true,
        usedAttractions: 1,
        usedCarousel: true,
        usedShortcuts: 0,
        usedWorkshopDetour: false,
        usedBackupCode: false,
        hidInShelter: false,
        cassettesOwnedCount: 0,
        completedRoutesHistory: [],
        sameSeedRunsToday: 1,
      },
      new Set(),
      1,
    );
    expect(carouselOnly.map((a) => a.id)).toContain('carousel_lure');
    expect(carouselOnly.map((a) => a.id)).not.toContain('shortcuts_master');
  });
});

describe('Geometry clearance, Director anti-stall & Gondola safeguards', () => {
  it('has zero NavNode, thick NavEdge, or item/cassette spawn collisions in park-6', () => {
    const bp = createParkBlueprint();
    const pw = buildPhysicsWorld(bp);
    // Open all doors to validate walkable corridors when unlocked
    for (const b of bp.boxes) {
      if (b.doorId) pw.setDoorOpen(b.doorId, true);
    }

    const nav = buildNavGraph(bp);
    const blockedNodes: string[] = [];
    for (const [id, node] of nav.nodes) {
      const probe = { ...node.pos };
      const hit = pw.resolveHorizontalCylinder(probe, 0.34, 1.7);
      if (Math.hypot(probe.x - node.pos.x, probe.z - node.pos.z) > 0.05 || hit) {
        blockedNodes.push(id);
      }
    }
    expect(blockedNodes).toEqual([]);

    const blockedEdges: string[] = [];
    for (const edge of nav.getEdges()) {
      if (edge.crouchOnly) continue;
      const a = nav.nodes.get(edge.from)!;
      const b = nav.nodes.get(edge.to)!;
      if (Math.abs(a.pos.y - b.pos.y) > 0.6) continue;
      if (!pw.hasWalkableCorridor(a.pos, b.pos, 0.32, 1.65)) {
        blockedEdges.push(`${edge.from}->${edge.to}`);
      }
    }
    expect(blockedEdges).toEqual([]);

    const blockedSpawns: string[] = [];
    for (const sp of bp.itemSpawns) {
      const probe = { ...sp.pos };
      const hit = pw.resolveHorizontalCylinder(probe, 0.2, 0.6);
      if (hit) blockedSpawns.push(sp.id);
    }
    expect(blockedSpawns).toEqual([]);
  });

  it('Director never freezes during 180s continuous patrol, near-node chase, or locked-room noise', () => {
    const bp = createParkBlueprint();
    const pw = buildPhysicsWorld(bp);
    const nav = buildNavGraph(bp);
    const seed = generateSeedData('ANTI-STALL-99', bp);
    const dir = new DirectorController(bp.directorSpawn, seed.directorPatrolOrder, pw, nav, {
      enabled: true,
      difficulty: 'standard',
      hearingMultiplier: 1,
      speedMultiplier: 1,
      finalBellTimeSec: 480,
    });

    // 1. Reproduce the exact 0.25m..0.45m NavNode deadlock near B_north (0, 0, 10)
    dir.state.pos = { x: 0, y: 0, z: 10.44 };
    const playerPos = { x: 0, y: 0, z: -24 };
    const playerEye = { x: 0, y: 1.6, z: -24 };
    for (let i = 0; i < 60; i++) {
      dir.step(0.05, i * 0.05, playerPos, playerEye, false, false, true, i % 4 === 0, true, () => false);
    }
    const movedFromNode = Math.hypot(dir.state.pos.x - 0, dir.state.pos.z - 10.44);
    expect(movedFromNode).toBeGreaterThan(2.5);

    // 2. Noise inside locked Atelier (-34, 0, 25) -> Director in Sector C hears through wall & approaches closest reachable node
    dir.reset({ x: -18, y: 0, z: 24 }, seed.directorPatrolOrder, {
      enabled: true,
      difficulty: 'standard',
      hearingMultiplier: 1,
      speedMultiplier: 1,
      finalBellTimeSec: 480,
    });
    const heardLocked = dir.notifyNoise(
      { id: 99, source: 'carousel', pos: { x: -34, y: 1, z: 25 }, radius: 36, intensity: 1, time: 1 },
      () => false,
    );
    expect(heardLocked).toBe(true);
    const startLocked = { ...dir.state.pos };
    for (let i = 0; i < 60; i++) {
      dir.step(0.05, 5 + i * 0.05, { x: 25, y: -4, z: 0 }, { x: 25, y: -2.4, z: 0 }, true, true, false, false, false, () => false);
    }
    expect(Math.hypot(dir.state.pos.x - startLocked.x, dir.state.pos.z - startLocked.z)).toBeGreaterThan(4);

    // 3. 180s continuous patrol: max stationary stretch stays well below 3.5s
    dir.reset(bp.directorSpawn, seed.directorPatrolOrder, {
      enabled: true,
      difficulty: 'standard',
      hearingMultiplier: 1,
      speedMultiplier: 1,
      finalBellTimeSec: 480,
    });
    let maxStationary = 0;
    let stationaryAcc = 0;
    let totalDistance = 0;
    for (let i = 0; i < 3600; i++) {
      const prev = { ...dir.state.pos };
      dir.step(
        0.05,
        i * 0.05,
        { x: 28, y: -4, z: 10 },
        { x: 28, y: -2.4, z: 10 },
        true,
        true,
        false,
        false,
        false,
        () => false,
      );
      const d = Math.hypot(dir.state.pos.x - prev.x, dir.state.pos.z - prev.z);
      totalDistance += d;
      if (d < 0.005) {
        stationaryAcc += 0.05;
        if (stationaryAcc > maxStationary) maxStationary = stationaryAcc;
      } else {
        stationaryAcc = 0;
      }
    }
    expect(totalDistance).toBeGreaterThan(250);
    expect(maxStationary).toBeLessThan(3.5);
  });

  it('prevents mid-air item drops or interactions while riding the Wheel Gondola', () => {
    const bp = createParkBlueprint();
    const pw = buildPhysicsWorld(bp);
    const seed = generateSeedData('GONDOLA-LOCK-1', bp);
    const gs = new GameplayState(bp, pw, seed);
    const item = gs.worldItems.find((w) => w.inWorld && w.revealed)!;
    expect(gs.executeInteract(item.uid, item.pos)).toBe(true);

    gs.gondola.active = true;
    expect(gs.dropSelected({ x: 0, y: 10, z: 40 })).toBeNull();
    expect(gs.executeInteract('note_office', { x: 0, y: 10, z: 40 })).toBe(false);
  });
});
