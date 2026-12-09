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
import { ACHIEVEMENTS, MAX_LEVEL, levelFromXp, xpForLevel } from '../../src/run/progression';
import { RUN_MODIFIERS } from '../../src/run/modes';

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
    // Stand in front of crouch detour lintel at (-38, 0, 17.0) facing +Z
    const standCap = createCapsuleState({ x: -38, y: 0, z: 16.8 }, 0);
    for (let i = 0; i < 60; i++) {
      stepCapsule(standCap, { forward: 1, strafe: 0, sprint: false, crouch: false, jump: false }, pw, 0.02);
    }
    // Standing player blocked by lintel at Z=18
    expect(standCap.pos.z).toBeLessThan(18 - CAPSULE_RADIUS + 0.15);

    // Crouched player slides cleanly under lintel into Atelier (Z > 19)!
    const crouchCap = createCapsuleState({ x: -38, y: 0, z: 16.8 }, 0);
    for (let i = 0; i < 120; i++) {
      stepCapsule(crouchCap, { forward: 1, strafe: 0, sprint: false, crouch: true, jump: false }, pw, 0.02);
    }
    expect(crouchCap.pos.z).toBeGreaterThan(19.5);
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
});
