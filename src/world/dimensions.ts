/**
 * Unified world geometry specifications for both `park-6` (7 sectors A..G)
 * and `parvis-test-2` (`?testRoom=1`).
 * Both `PhysicsWorld` colliders AND Babylon.js 3D meshes are constructed
 * from these exact dimensions so collision and visuals always match.
 */

import { type SectorId } from '../core/query';
import { type Vec3, aabbFromCenterSize } from '../physics/math';
import { PhysicsWorld, type FloorPlatform, type RampSurface } from '../physics/world';
import { NavGraph } from '../physics/navgraph';

export type MaterialStyle =
  | 'asphalt'
  | 'cobble'
  | 'wood'
  | 'concrete'
  | 'brick'
  | 'checker'
  | 'stripes'
  | 'metal'
  | 'water'
  | 'brass'
  | 'copper'
  | 'glass'
  | 'curtain'
  | 'gate'
  | 'shelter';

export interface BoxSpec {
  readonly id: string;
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  readonly sx: number;
  readonly sy: number;
  readonly sz: number;
  readonly style: MaterialStyle;
  readonly collider: boolean;
  readonly tag?: 'wall' | 'prop' | 'shelter_roof' | 'door';
  readonly doorId?: string;
  readonly blocksVision?: boolean;
  readonly blocksSound?: boolean;
  readonly label?: string;
}

export type StationVisualKind =
  | 'safe_key'
  | 'safe_keypad'
  | 'safe_electric'
  | 'fuse_panel'
  | 'power_breaker'
  | 'portal_keypad'
  | 'conveyor'
  | 'cyclone_console'
  | 'cyclone_brake'
  | 'wheel_auth'
  | 'wheel_drive'
  | 'wheel_hatch'
  | 'attr_carousel'
  | 'attr_mirrors'
  | 'attr_theater'
  | 'attr_pumps'
  | 'note_desk';

export interface StationPropSpec {
  readonly id: string;
  readonly kind: StationVisualKind;
  readonly cx: number;
  readonly baseY: number;
  readonly cz: number;
  readonly sx: number;
  readonly sy: number;
  readonly sz: number;
  readonly accentHex: string;
  readonly collider: boolean;
}

export interface SectorSpec {
  readonly id: SectorId;
  readonly name: string;
  readonly shortName: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly baseY: number;
  readonly spawnView1: { pos: Vec3; yaw: number };
  readonly spawnView2: { pos: Vec3; yaw: number };
  readonly signPos: Vec3;
  readonly accentHex: string;
  readonly floorStyle: MaterialStyle;
}

export interface SpawnPointSpec {
  readonly id: string;
  readonly sector: SectorId;
  readonly pos: Vec3;
  readonly pool: 'general' | 'operator' | 'workshop' | 'cassette' | 'dispatch';
}

export interface WorldBlueprint {
  readonly mapId: 'park-6' | 'parvis-test-2';
  readonly rulesId: 'replay-6' | 'prototype-2';
  readonly sectors: readonly SectorSpec[];
  readonly floors: readonly FloorPlatform[];
  readonly ramps: readonly RampSurface[];
  readonly boxes: readonly BoxSpec[];
  readonly stations: readonly StationPropSpec[];
  readonly shelters: readonly {
    id: string;
    sector: SectorId;
    cx: number;
    baseY: number;
    cz: number;
    sx: number;
    sz: number;
  }[];
  readonly itemSpawns: readonly SpawnPointSpec[];
  readonly defaultSpawn: { pos: Vec3; yaw: number };
  readonly directorSpawn: Vec3;
  readonly directorPatrolNodes: readonly string[];
}

export const PARK_SECTORS: readonly SectorSpec[] = [
  {
    id: 'A',
    name: 'Secteur A — Parvis & Portail',
    shortName: 'Parvis',
    minX: -16,
    maxX: 16,
    minZ: -42,
    maxZ: -16,
    baseY: 0,
    spawnView1: { pos: { x: 0, y: 0, z: -24 }, yaw: 0 },
    spawnView2: { pos: { x: 0, y: 0, z: -20 }, yaw: Math.PI },
    signPos: { x: 0, y: 4.8, z: -16.4 },
    accentHex: '#d4a359',
    floorStyle: 'cobble',
  },
  {
    id: 'B',
    name: 'Secteur B — Allée du Carrousel',
    shortName: 'Carrousel',
    minX: -16,
    maxX: 16,
    minZ: -16,
    maxZ: 16,
    baseY: 0,
    spawnView1: { pos: { x: 0, y: 0, z: -10 }, yaw: 0 },
    spawnView2: { pos: { x: 10, y: 0, z: 10 }, yaw: -2.35 },
    signPos: { x: 0, y: 5.8, z: 0 },
    accentHex: '#e2b66d',
    floorStyle: 'cobble',
  },
  {
    id: 'C',
    name: 'Secteur C — Atelier & Cyclone Express',
    shortName: 'Cyclone',
    minX: -46,
    maxX: -16,
    minZ: 16,
    maxZ: 46,
    baseY: 0,
    spawnView1: { pos: { x: -22, y: 0, z: 22 }, yaw: -0.7 },
    spawnView2: { pos: { x: -34, y: 0, z: 24 }, yaw: 0.4 },
    signPos: { x: -30, y: 5.2, z: 33 },
    accentHex: '#c85a3a',
    floorStyle: 'concrete',
  },
  {
    id: 'D',
    name: 'Secteur D — Palais des Miroirs & Théâtre',
    shortName: 'Miroirs & Théâtre',
    minX: -46,
    maxX: -16,
    minZ: -16,
    maxZ: 16,
    baseY: 0,
    spawnView1: { pos: { x: -22, y: 0, z: 0 }, yaw: -Math.PI / 2 },
    spawnView2: { pos: { x: -34, y: 0, z: -8 }, yaw: 0.3 },
    signPos: { x: -30, y: 4.8, z: 0 },
    accentHex: '#92b6c2',
    floorStyle: 'checker',
  },
  {
    id: 'E',
    name: 'Secteur E — Bassins de Laguna & Pompes',
    shortName: 'Laguna',
    minX: 16,
    maxX: 46,
    minZ: 16,
    maxZ: 46,
    baseY: 0,
    spawnView1: { pos: { x: 22, y: 0, z: 36 }, yaw: 2.2 },
    spawnView2: { pos: { x: 38, y: 0, z: 24 }, yaw: -0.6 },
    signPos: { x: 31, y: 4.6, z: 32 },
    accentHex: '#5ca39d',
    floorStyle: 'wood',
  },
  {
    id: 'F',
    name: 'Secteur F — Belvédère & Grande Roue',
    shortName: 'Grande Roue',
    minX: -16,
    maxX: 16,
    minZ: 16,
    maxZ: 46,
    baseY: 0,
    spawnView1: { pos: { x: 0, y: 0, z: 21 }, yaw: 0 },
    spawnView2: { pos: { x: 10, y: 0, z: 28 }, yaw: -0.9 },
    signPos: { x: 0, y: 6.2, z: 36 },
    accentHex: '#d9984a',
    floorStyle: 'cobble',
  },
  {
    id: 'G',
    name: 'Secteur G — Dispatch (Niveau −1)',
    shortName: 'Dispatch −1',
    minX: 22,
    maxX: 46,
    minZ: -16,
    maxZ: 10,
    baseY: -4,
    spawnView1: { pos: { x: 26, y: -4, z: 0 }, yaw: Math.PI / 2 },
    spawnView2: { pos: { x: 34, y: -4, z: -6 }, yaw: -0.4 },
    signPos: { x: 34, y: -0.6, z: -3 },
    accentHex: '#c94c3b',
    floorStyle: 'concrete',
  },
] as const;

function wall(
  id: string,
  x1: number,
  x2: number,
  z1: number,
  z2: number,
  yBottom: number,
  height: number,
  style: MaterialStyle = 'stripes',
): BoxSpec {
  return {
    id,
    cx: (x1 + x2) * 0.5,
    cy: yBottom + height * 0.5,
    cz: (z1 + z2) * 0.5,
    sx: Math.max(0.25, Math.abs(x2 - x1)),
    sy: height,
    sz: Math.max(0.25, Math.abs(z2 - z1)),
    style,
    collider: true,
    tag: 'wall',
    blocksVision: true,
    blocksSound: true,
  };
}

function doorBox(
  id: string,
  doorId: string,
  x1: number,
  x2: number,
  z1: number,
  z2: number,
  yBottom: number,
  height: number,
  style: MaterialStyle = 'gate',
): BoxSpec {
  return {
    id,
    doorId,
    cx: (x1 + x2) * 0.5,
    cy: yBottom + height * 0.5,
    cz: (z1 + z2) * 0.5,
    sx: Math.max(0.3, Math.abs(x2 - x1)),
    sy: height,
    sz: Math.max(0.3, Math.abs(z2 - z1)),
    style,
    collider: true,
    tag: 'door',
    blocksVision: true,
    blocksSound: true,
  };
}

function buildShelterBoxes(
  id: string,
  cx: number,
  baseY: number,
  cz: number,
  sx: number,
  sz: number,
): BoxSpec[] {
  // Low roof at Y = baseY + 1.32m (crouch height 1.05m fits cleanly, stand height 1.75m & Director 2.05m blocked)
  const roofBottom = baseY + 1.32;
  const roofThick = 0.36;
  const postW = 0.22;
  const postH = 1.32;
  const hx = sx * 0.5 - postW * 0.5;
  const hz = sz * 0.5 - postW * 0.5;
  return [
    {
      id: `${id}_roof`,
      cx,
      cy: roofBottom + roofThick * 0.5,
      cz,
      sx,
      sy: roofThick,
      sz,
      style: 'shelter',
      collider: true,
      tag: 'shelter_roof',
      blocksVision: true,
      blocksSound: false,
    },
    {
      id: `${id}_back`,
      cx,
      cy: baseY + postH * 0.5,
      cz: cz + hz,
      sx: sx - 0.1,
      sy: postH,
      sz: postW,
      style: 'wood',
      collider: true,
      tag: 'prop',
      blocksVision: true,
      blocksSound: false,
    },
    {
      id: `${id}_p1`,
      cx: cx - hx,
      cy: baseY + postH * 0.5,
      cz: cz - hz,
      sx: postW,
      sy: postH,
      sz: postW,
      style: 'wood',
      collider: true,
      tag: 'prop',
      blocksVision: false,
      blocksSound: false,
    },
    {
      id: `${id}_p2`,
      cx: cx + hx,
      cy: baseY + postH * 0.5,
      cz: cz - hz,
      sx: postW,
      sy: postH,
      sz: postW,
      style: 'wood',
      collider: true,
      tag: 'prop',
      blocksVision: false,
      blocksSound: false,
    },
  ];
}

export function createParkBlueprint(): WorldBlueprint {
  const floors: FloorPlatform[] = [
    // Sector A (Parvis + Portal Exit Apron)
    { id: 'floor_A', minX: -16, maxX: 16, minZ: -47, maxZ: -16, y: 0, surface: 'asphalt' },
    // Sector A/D Passage des Costumes apron
    { id: 'floor_costumes', minX: -24, maxX: -16, minZ: -26, maxZ: -16, y: 0, surface: 'wood' },
    // Sector B (Allée du Carrousel)
    { id: 'floor_B', minX: -16, maxX: 16, minZ: -16, maxZ: 16, y: 0, surface: 'asphalt' },
    // Sector D (Palais des Miroirs & Théâtre)
    { id: 'floor_D', minX: -46, maxX: -16, minZ: -16, maxZ: 16, y: 0, surface: 'wood' },
    // Sector C (Atelier & Cyclone ground)
    { id: 'floor_C', minX: -46, maxX: -16, minZ: 16, maxZ: 46, y: 0, surface: 'concrete' },
    // Sector C elevated Cyclone platform & gallery (Y = +3.2)
    { id: 'floor_C_upper', minX: -46, maxX: -18, minZ: 39.5, maxZ: 45.5, y: 3.2, surface: 'metal' },
    // Sector F (Belvédère & Grande Roue ground)
    { id: 'floor_F', minX: -16, maxX: 16, minZ: 16, maxZ: 46, y: 0, surface: 'asphalt' },
    // Sector F elevated Belvédère boarding deck (Y = +3.2)
    { id: 'floor_F_deck', minX: -7, maxX: 7, minZ: 34, maxZ: 40.2, y: 3.2, surface: 'wood' },
    // Sector F elevated Exterior Platform & Catwalk (reached via 12s Gondola transit!)
    { id: 'floor_F_ext', minX: -6, maxX: 6, minZ: 41.2, maxZ: 46.8, y: 3.2, surface: 'metal' },
    // Sector E (Bassins de Laguna)
    { id: 'floor_E', minX: 16, maxX: 46, minZ: 16, maxZ: 46, y: 0, surface: 'wood' },
    { id: 'floor_E_water', minX: 25, maxX: 37, minZ: 28, maxZ: 37, y: -0.15, surface: 'water' },
    // Sector G (Dispatch Niveau -1, Y = -4.0)
    { id: 'floor_G', minX: 22, maxX: 46, minZ: -16, maxZ: 10, y: -4, surface: 'concrete' },
  ];

  const ramps: RampSurface[] = [
    { id: 'ramp_BG', minX: 15.8, maxX: 22.2, minZ: -3, maxZ: 3, axis: 'x', yAtMin: 0, yAtMax: -4 },
    { id: 'ramp_EG', minX: 29, maxX: 35, minZ: 9.8, maxZ: 16.2, axis: 'z', yAtMin: -4, yAtMax: 0 },
    { id: 'ramp_C_quai', minX: -26, maxX: -20, minZ: 32.5, maxZ: 40, axis: 'z', yAtMin: 0, yAtMax: 3.2 },
    { id: 'ramp_F_belv', minX: -3, maxX: 3, minZ: 27, maxZ: 34.4, axis: 'z', yAtMin: 0, yAtMax: 3.2 },
  ];

  const boxes: BoxSpec[] = [
    // ================= OUTER PARK PERIMETER =================
    // South wall of Sector A with brick & brass Portal Arch X: [-3.5, +3.5]
    wall('perim_A_s1', -16, -3.5, -42, -41.4, 0, 5.5, 'brick'),
    wall('perim_A_s2', 3.5, 16, -42, -41.4, 0, 5.5, 'brick'),
    wall('portal_pillar_w', -4.4, -3.4, -42.3, -41.1, 0, 6.6, 'brick'),
    wall('portal_pillar_e', 3.4, 4.4, -42.3, -41.1, 0, 6.6, 'brick'),
    wall('perim_A_exit_w', -4.2, -3.5, -47, -41.4, 0, 4.5, 'brick'),
    wall('perim_A_exit_e', 3.5, 4.2, -47, -41.4, 0, 4.5, 'brick'),
    wall('perim_A_exit_s', -4.2, 4.2, -47.4, -46.8, 0, 4.5, 'brick'),
    wall('portal_clock_lintel', -4.2, 4.2, -42.2, -41.2, 4.0, 3.2, 'brass'),

    // East & West walls of Sector A
    wall('perim_A_e', 15.6, 16.4, -42, -16, 0, 5.0, 'stripes'),
    wall('perim_A_w1', -16.4, -15.6, -42, -24, 0, 5.0, 'stripes'),
    wall('perim_A_w2', -16.4, -15.6, -20, -16, 0, 5.0, 'stripes'),
    wall('costumes_w', -24.4, -23.6, -26, -16, 0, 4.2, 'wood'),
    wall('costumes_s', -24, -16, -26.4, -25.6, 0, 4.2, 'wood'),

    // Outer West walls (Sector D & Sector C, X=-46)
    wall('perim_D_w', -46.4, -45.6, -16, 16, 0, 5.2, 'stripes'),
    wall('perim_C_w', -46.4, -45.6, 16, 46, 0, 7.2, 'brick'),
    // Outer North walls (C, F, E at Z=+46)
    wall('perim_C_n', -46, -16, 45.6, 46.4, 0, 7.2, 'brick'),
    wall('perim_F_n1', -16, -6, 45.6, 46.4, 0, 6.5, 'stripes'),
    wall('perim_F_n2', 6, 16, 45.6, 46.4, 0, 6.5, 'stripes'),
    wall('perim_F_ext_n', -6, 6, 46.6, 47.2, 3.2, 3.5, 'metal'),
    wall('perim_E_n', 16, 46, 45.6, 46.4, 0, 5.0, 'stripes'),
    // Outer East walls (Sector E & Sector G, X=+46)
    wall('perim_E_e', 45.6, 46.4, 16, 46, 0, 5.0, 'stripes'),
    wall('perim_G_e', 45.6, 46.4, -16, 16, -4, 6.0, 'concrete'),
    // South wall of Sector D (with Costumes door gap X: [-22, -18])
    wall('perim_D_s1', -46, -22, -16.4, -15.6, 0, 5.0, 'stripes'),
    wall('perim_D_s2', -18, -16, -16.4, -15.6, 0, 5.0, 'stripes'),
    // Dispatch walls & ceiling (Y=-4)
    wall('perim_G_s', 22, 46, -16.4, -15.6, -4, 5.2, 'concrete'),
    wall('perim_G_w1', 21.6, 22.4, -16, -3, -4, 5.2, 'concrete'),
    wall('perim_G_w2', 21.6, 22.4, 3, 10, -4, 5.2, 'concrete'),
    wall('perim_G_n1', 22, 29, 9.6, 10.4, -4, 5.2, 'concrete'),
    wall('perim_G_n2', 35, 46, 9.6, 10.4, -4, 5.2, 'concrete'),
    wall('dispatch_ceil_1', 22, 46, -16, 10, -0.1, 0.5, 'concrete'),
    // Ramp tunnel side walls
    wall('ramp_BG_s', 15.6, 22.4, -3.4, -3.0, -4, 6.2, 'concrete'),
    wall('ramp_BG_n', 15.6, 22.4, 3.0, 3.4, -4, 6.2, 'concrete'),
    wall('ramp_EG_w', 28.6, 29.0, 10, 16.4, -4, 6.2, 'concrete'),
    wall('ramp_EG_e', 35.0, 35.4, 10, 16.4, -4, 6.2, 'concrete'),
    // South wall of Sector E
    wall('perim_E_s1', 16, 29, 15.6, 16.4, 0, 4.8, 'stripes'),
    wall('perim_E_s2', 35, 46, 15.6, 16.4, 0, 4.8, 'stripes'),

    // ================= INTERNAL SECTOR DIVIDERS =================
    wall('div_AB_w', -16, -5, -16.3, -15.7, 0, 4.8, 'stripes'),
    wall('div_AB_e', 5, 16, -16.3, -15.7, 0, 4.8, 'stripes'),
    // Archway pillars between Parvis & Carrousel
    wall('arch_AB_p1', -5.4, -4.6, -16.6, -15.4, 0, 5.4, 'brick'),
    wall('arch_AB_p2', 4.6, 5.4, -16.6, -15.4, 0, 5.4, 'brick'),

    wall('div_BD_s', -16.3, -15.7, -16, -4, 0, 4.8, 'stripes'),
    wall('div_BD_n', -16.3, -15.7, 4, 16, 0, 4.8, 'stripes'),
    wall('div_BG_s', 15.7, 16.3, -16, -3, 0, 4.8, 'stripes'),
    wall('div_BG_n', 15.7, 16.3, 3, 16, 0, 4.8, 'stripes'),
    wall('div_BF_w', -16, -5, 15.7, 16.3, 0, 4.8, 'stripes'),
    wall('div_BF_e', 5, 16, 15.7, 16.3, 0, 4.8, 'stripes'),
    wall('div_DC_w', -46, -32, 15.7, 16.3, 0, 4.8, 'stripes'),
    wall('div_DC_e', -28, -16, 15.7, 16.3, 0, 4.8, 'stripes'),
    wall('div_FC_s', -16.3, -15.7, 16, 28, 0, 4.8, 'stripes'),
    wall('div_FC_n', -16.3, -15.7, 34, 46, 0, 5.5, 'stripes'),
    wall('div_FE_s', 15.7, 16.3, 16, 20, 0, 4.8, 'stripes'),
    wall('div_FE_m', 15.7, 16.3, 24, 34, 0, 4.8, 'stripes'),
    wall('div_FE_n', 15.7, 16.3, 40, 46, 0, 4.8, 'stripes'),

    // ================= LOCKED ROOMS & LANDMARKS =================
    // Sector A: Bureau des Guichets (X: [-14, -7], Z: [-34, -24])
    wall('office_n', -14, -7, -24.3, -23.7, 0, 3.6, 'wood'),
    wall('office_s', -14, -7, -34.3, -33.7, 0, 3.6, 'wood'),
    wall('office_w', -14.3, -13.7, -34, -24, 0, 3.6, 'wood'),
    wall('office_e1', -7.3, -6.7, -34, -30.5, 0, 3.6, 'wood'),
    wall('office_e2', -7.3, -6.7, -27.5, -24, 0, 3.6, 'wood'),
    wall('office_roof', -14.2, -6.8, -34.2, -23.8, 3.6, 0.3, 'wood'),

    // Sector B: Central Carousel core drum
    {
      id: 'carousel_core',
      cx: 0,
      cy: 1.6,
      cz: 0,
      sx: 5.2,
      sy: 3.2,
      sz: 5.2,
      style: 'brass',
      collider: true,
      tag: 'prop',
      blocksVision: true,
      blocksSound: false,
    },

    // Sector C: Atelier (X: [-44, -28], Z: [19, 32] -> leaves wide 2.7m South corridor at Z: [16.3, 18.7]!)
    wall('atelier_n', -44, -28, 31.7, 32.3, 0, 4.0, 'brick'),
    wall('atelier_w', -44.3, -43.7, 19, 32, 0, 4.0, 'brick'),
    wall('atelier_e1', -28.3, -27.7, 19, 23, 0, 4.0, 'brick'),
    wall('atelier_e2', -28.3, -27.7, 26, 32, 0, 4.0, 'brick'),
    wall('atelier_s1', -44, -40, 18.7, 19.3, 0, 4.0, 'brick'),
    wall('atelier_s2', -36, -28, 18.7, 19.3, 0, 4.0, 'brick'),
    // Low crouch detour lintel (bottom Y=1.30m -> stand blocked, crouch 1.05m passes!)
    {
      id: 'atelier_detour_lintel',
      cx: -38,
      cy: 2.65,
      cz: 19,
      sx: 4.0,
      sy: 2.7,
      sz: 0.7,
      style: 'metal',
      collider: true,
      tag: 'shelter_roof',
      blocksVision: true,
      blocksSound: false,
    },
    // Cyclone upper gallery guard rail
    wall('cyclone_rail_w', -46, -26, 39.2, 39.7, 3.2, 1.4, 'metal'),
    wall('cyclone_rail_e', -20, -18, 39.2, 39.7, 3.2, 1.4, 'metal'),
    wall('cyclone_under_wall', -46, -26.5, 39.2, 39.7, 0, 3.2, 'brick'),

    // Sector D: Partition between Palais des Miroirs (North) and Théâtre (South)
    wall('div_D_mid_w', -46, -34, -0.3, 0.3, 0, 4.2, 'curtain'),
    wall('mirror_pillar_1', -39, -37.5, 5.5, 7.0, 0, 3.6, 'glass'),
    wall('mirror_pillar_2', -34, -32.5, 9.5, 11.0, 0, 3.6, 'glass'),
    wall('mirror_frame_e', -22, -20.5, 4.5, 6.0, 0, 3.6, 'glass'),

    // Sector F: Cabine du Superviseur (X: [-14, -6], Z: [19, 26])
    wall('sup_n', -14, -6, 25.7, 26.3, 0, 3.6, 'wood'),
    wall('sup_s', -14, -6, 18.7, 19.3, 0, 3.6, 'wood'),
    wall('sup_w', -14.3, -13.7, 19, 26, 0, 3.6, 'wood'),
    wall('sup_e1', -6.3, -5.7, 19, 21, 0, 3.6, 'wood'),
    wall('sup_e2', -6.3, -5.7, 24, 26, 0, 3.6, 'wood'),
    wall('sup_roof', -14.2, -5.8, 18.8, 26.2, 3.6, 0.3, 'wood'),

    // Sector F: Belvédère deck barrier
    wall('wheel_barrier', -7, 7, 40.3, 41.1, 3.2, 3.2, 'metal'),
    wall('wheel_ext_w', -6.3, -5.8, 41.0, 46.8, 3.2, 2.2, 'metal'),
    wall('wheel_ext_e', 5.8, 6.3, 41.0, 46.8, 3.2, 2.2, 'metal'),
    wall('wheel_deck_w', -7.3, -6.8, 34, 40.4, 3.2, 1.4, 'metal'),
    wall('wheel_deck_e', 6.8, 7.3, 34, 40.4, 3.2, 1.4, 'metal'),

    // ================= PHYSICAL DOORS =================
    doorBox('mesh_door_office', 'door_office', -7.2, -6.8, -30.5, -27.5, 0, 3.2, 'brass'),
    doorBox('mesh_door_portal', 'door_portal', -3.5, 3.5, -41.9, -41.5, 0, 4.0, 'gate'),
    doorBox('mesh_door_workshop', 'door_workshop', -28.2, -27.8, 23, 26, 0, 3.4, 'metal'),
    doorBox('mesh_door_cyclone_gallery', 'door_cyclone_gallery', -27.2, -26.8, 39.7, 45.5, 3.2, 3.2, 'gate'),
    doorBox('mesh_door_cyclone_exit', 'door_cyclone_exit', -42.2, -41.8, 39.7, 45.5, 3.2, 3.2, 'gate'),
    doorBox('mesh_door_supervisor', 'door_supervisor', -6.2, -5.8, 21, 24, 0, 3.2, 'brass'),
    doorBox('mesh_door_wheel_exit', 'door_wheel_exit', -2.5, 2.5, 44.3, 44.7, 3.2, 2.6, 'gate'),
    doorBox('mesh_door_coulisses', 'door_coulisses', -32, -28, 15.8, 16.2, 0, 3.5, 'curtain'),
    doorBox('mesh_door_costumes', 'door_costumes', -22, -18, -16.2, -15.8, 0, 3.5, 'curtain'),
    doorBox('mesh_door_laguna', 'door_laguna', 15.8, 16.2, 20, 24, 0, 3.5, 'gate'),
  ];

  // ================= 20 SOLID INTERACTABLE STATION PROPS =================
  // Unified dimensions for both physical colliders and detailed multi-part 3D station models!
  const stations: StationPropSpec[] = [
    { id: 'st_records_safe', kind: 'safe_key', cx: 11.4, baseY: 0, cz: -29, sx: 1.0, sy: 1.45, sz: 0.9, accentHex: '#d4a359', collider: true },
    { id: 'st_workshop_safe', kind: 'safe_keypad', cx: -41.2, baseY: 0, cz: 28, sx: 1.0, sy: 1.45, sz: 0.9, accentHex: '#4b9cd3', collider: true },
    { id: 'st_electric_safe', kind: 'safe_electric', cx: 41.4, baseY: -4, cz: 5, sx: 1.1, sy: 1.55, sz: 1.0, accentHex: '#5ca370', collider: true },
    { id: 'st_dispatch_fuses', kind: 'fuse_panel', cx: 28.0, baseY: -4, cz: -11.3, sx: 1.5, sy: 1.6, sz: 0.45, accentHex: '#e69f45', collider: true },
    { id: 'st_dispatch_power', kind: 'power_breaker', cx: 41.4, baseY: -4, cz: -2, sx: 0.85, sy: 1.5, sz: 0.45, accentHex: '#c94c3b', collider: true },
    { id: 'st_portal_keypad', kind: 'portal_keypad', cx: -2.4, baseY: 0, cz: -39.7, sx: 0.55, sy: 1.45, sz: 0.45, accentHex: '#d4a359', collider: true },
    { id: 'st_conveyor', kind: 'conveyor', cx: -34.0, baseY: 0, cz: 30.1, sx: 2.6, sy: 1.15, sz: 1.0, accentHex: '#a8b0b8', collider: true },
    { id: 'st_cyclone_console', kind: 'cyclone_console', cx: -18.4, baseY: 0, cz: 34.2, sx: 1.1, sy: 1.35, sz: 0.75, accentHex: '#c84b31', collider: true },
    { id: 'st_cyclone_brake', kind: 'cyclone_brake', cx: -39.5, baseY: 3.2, cz: 43.8, sx: 0.65, sy: 1.35, sz: 0.65, accentHex: '#e03e2d', collider: true },
    { id: 'st_wheel_auth', kind: 'wheel_auth', cx: -10.8, baseY: 0, cz: 22.5, sx: 0.9, sy: 1.35, sz: 0.6, accentHex: '#c43e3e', collider: true },
    { id: 'st_wheel_drive', kind: 'wheel_drive', cx: 9.8, baseY: 0, cz: 26.2, sx: 1.5, sy: 1.45, sz: 1.1, accentHex: '#5ca370', collider: true },
    { id: 'st_wheel_hatch', kind: 'wheel_hatch', cx: 0, baseY: 3.2, cz: 43.8, sx: 1.4, sy: 0.5, sz: 0.9, accentHex: '#d4a359', collider: false },
    { id: 'st_carousel_btn', kind: 'attr_carousel', cx: 0, baseY: 0, cz: -5.5, sx: 0.65, sy: 1.25, sz: 0.65, accentHex: '#e2b66d', collider: true },
    { id: 'st_mirrors_ctrl', kind: 'attr_mirrors', cx: -28.2, baseY: 0, cz: 11.2, sx: 0.75, sy: 1.35, sz: 0.7, accentHex: '#92b6c2', collider: true },
    { id: 'st_theater_ctrl', kind: 'attr_theater', cx: -28.0, baseY: 0, cz: -10.3, sx: 0.75, sy: 1.35, sz: 0.7, accentHex: '#c24236', collider: true },
    { id: 'st_pumps_ctrl', kind: 'attr_pumps', cx: 22.0, baseY: 0, cz: 19.8, sx: 1.0, sy: 1.35, sz: 0.85, accentHex: '#5ca39d', collider: true },
    { id: 'st_note_office', kind: 'note_desk', cx: -11.7, baseY: 0, cz: -29.0, sx: 0.85, sy: 0.95, sz: 0.7, accentHex: '#efe3c6', collider: true },
    { id: 'st_note_backup', kind: 'note_desk', cx: 28.4, baseY: -4, cz: 4.0, sx: 0.85, sy: 0.95, sz: 0.7, accentHex: '#efe3c6', collider: true },
    { id: 'st_note_illusions', kind: 'note_desk', cx: -37.7, baseY: 0, cz: 8.5, sx: 0.85, sy: 0.95, sz: 0.7, accentHex: '#efe3c6', collider: true },
    { id: 'st_note_wheel', kind: 'note_desk', cx: 40.3, baseY: 0, cz: 37.3, sx: 0.85, sy: 0.95, sz: 0.7, accentHex: '#efe3c6', collider: true },
  ];

  // ================= 7 PHYSICAL CROUCH SHELTERS =================
  const shelters = [
    { id: 'shelter_A', sector: 'A' as SectorId, cx: 10, baseY: 0, cz: -20, sx: 3.4, sz: 2.8 },
    { id: 'shelter_B', sector: 'B' as SectorId, cx: -11, baseY: 0, cz: -11, sx: 3.4, sz: 2.8 },
    { id: 'shelter_C', sector: 'C' as SectorId, cx: -32, baseY: 0, cz: 22.2, sx: 3.2, sz: 2.6 },
    { id: 'shelter_D', sector: 'D' as SectorId, cx: -40, baseY: 0, cz: -10, sx: 3.4, sz: 2.8 },
    { id: 'shelter_E', sector: 'E' as SectorId, cx: 40, baseY: 0, cz: 22, sx: 3.4, sz: 2.8 },
    { id: 'shelter_F', sector: 'F' as SectorId, cx: 11, baseY: 0, cz: 34, sx: 3.4, sz: 2.8 },
    { id: 'shelter_G', sector: 'G' as SectorId, cx: 38, baseY: -4, cz: -11, sx: 3.4, sz: 2.8 },
  ];

  for (const s of shelters) {
    boxes.push(...buildShelterBoxes(s.id, s.cx, s.baseY, s.cz, s.sx, s.sz));
  }

  // ================= ITEM & CASSETTE SPAWN POINTS =================
  const itemSpawns: SpawnPointSpec[] = [
    { id: 'sp_A_bench', sector: 'A', pos: { x: 6, y: 0, z: -26 }, pool: 'general' },
    { id: 'sp_A_west', sector: 'A', pos: { x: -4.5, y: 0, z: -34 }, pool: 'general' },
    { id: 'sp_B_north', sector: 'B', pos: { x: 6, y: 0, z: 9 }, pool: 'general' },
    { id: 'sp_B_west', sector: 'B', pos: { x: -9, y: 0, z: 5 }, pool: 'general' },
    { id: 'sp_B_south', sector: 'B', pos: { x: 9, y: 0, z: -8 }, pool: 'general' },
    { id: 'sp_D_mirror', sector: 'D', pos: { x: -24, y: 0, z: 10 }, pool: 'general' },
    { id: 'sp_D_theater', sector: 'D', pos: { x: -34, y: 0, z: -5 }, pool: 'general' },
    { id: 'sp_C_yard', sector: 'C', pos: { x: -21, y: 0, z: 19 }, pool: 'general' },
    { id: 'sp_E_pier_n', sector: 'E', pos: { x: 24, y: 0, z: 40 }, pool: 'general' },
    { id: 'sp_E_pier_e', sector: 'E', pos: { x: 40, y: 0, z: 32 }, pool: 'general' },
    { id: 'sp_F_east', sector: 'F', pos: { x: 10, y: 0, z: 20 }, pool: 'general' },
    { id: 'sp_F_west', sector: 'F', pos: { x: -10, y: 0, z: 31 }, pool: 'general' },
    { id: 'sp_G_desk', sector: 'G', pos: { x: 26, y: -4, z: -6 }, pool: 'general' },
    { id: 'sp_G_rack', sector: 'G', pos: { x: 35, y: -4, z: 4 }, pool: 'general' },

    { id: 'sp_C_operator_1', sector: 'C', pos: { x: -20, y: 0, z: 27 }, pool: 'operator' },
    { id: 'sp_C_operator_2', sector: 'C', pos: { x: -23, y: 0, z: 28 }, pool: 'operator' },

    { id: 'cas_1', sector: 'A', pos: { x: -10, y: 0, z: -19 }, pool: 'cassette' },
    { id: 'cas_2', sector: 'B', pos: { x: 8, y: 0, z: 0 }, pool: 'cassette' },
    { id: 'cas_3', sector: 'D', pos: { x: -41, y: 0, z: 12 }, pool: 'cassette' },
    { id: 'cas_4', sector: 'D', pos: { x: -22, y: 0, z: -12 }, pool: 'cassette' },
    { id: 'cas_5', sector: 'C', pos: { x: -41, y: 0, z: 23 }, pool: 'cassette' },
    { id: 'cas_6', sector: 'F', pos: { x: -4, y: 3.2, z: 36 }, pool: 'cassette' },
    { id: 'cas_7', sector: 'E', pos: { x: 20, y: 0, z: 32 }, pool: 'cassette' },
    { id: 'cas_8', sector: 'G', pos: { x: 34, y: -4, z: -12 }, pool: 'cassette' },
  ];

  return {
    mapId: 'park-6',
    rulesId: 'replay-6',
    sectors: PARK_SECTORS,
    floors,
    ramps,
    boxes,
    stations,
    shelters,
    itemSpawns,
    defaultSpawn: { pos: { x: 0, y: 0, z: -24 }, yaw: 0 },
    directorSpawn: { x: 0, y: 0, z: 12 },
    directorPatrolNodes: [
      'B_south',
      'A_center',
      'B_center_w',
      'D_center',
      'B_north',
      'F_center',
      'C_yard',
      'E_west',
      'E_center',
      'G_center',
    ],
  };
}

export function createTestRoomBlueprint(): WorldBlueprint {
  const sectors: SectorSpec[] = [
    {
      id: 'A',
      name: 'Salle de validation — Parvis Test 2',
      shortName: 'Test Room',
      minX: -12,
      maxX: 12,
      minZ: -12,
      maxZ: 12,
      baseY: 0,
      spawnView1: { pos: { x: 0, y: 0, z: -8 }, yaw: 0 },
      spawnView2: { pos: { x: 6, y: 0, z: -6 }, yaw: -0.7 },
      signPos: { x: 0, y: 3.8, z: 10 },
      accentHex: '#d4a359',
      floorStyle: 'concrete',
    },
  ];

  const floors: FloorPlatform[] = [
    { id: 'tr_floor', minX: -12, maxX: 12, minZ: -12, maxZ: 14, y: 0, surface: 'concrete' },
  ];

  const boxes: BoxSpec[] = [
    wall('tr_n1', -12, -2, 11.7, 12.3, 0, 4.0, 'concrete'),
    wall('tr_n2', 2, 12, 11.7, 12.3, 0, 4.0, 'concrete'),
    wall('tr_s', -12, 12, -12.3, -11.7, 0, 4.0, 'concrete'),
    wall('tr_w', -12.3, -11.7, -12, 12, 0, 4.0, 'concrete'),
    wall('tr_e', 11.7, 12.3, -12, 12, 0, 4.0, 'concrete'),
    doorBox('tr_exit_door', 'door_test_exit', -2, 2, 11.8, 12.2, 0, 3.2, 'gate'),
    ...buildShelterBoxes('shelter_test', -6, 0, 0, 4.0, 4.0),
  ];

  return {
    mapId: 'parvis-test-2',
    rulesId: 'prototype-2',
    sectors,
    floors,
    ramps: [],
    boxes,
    stations: [],
    shelters: [{ id: 'shelter_test', sector: 'A', cx: -6, baseY: 0, cz: 0, sx: 4.0, sz: 4.0 }],
    itemSpawns: [{ id: 'tr_key', sector: 'A', pos: { x: 4, y: 0, z: -2 }, pool: 'general' }],
    defaultSpawn: { pos: { x: 0, y: 0, z: -8 }, yaw: 0 },
    directorSpawn: { x: 0, y: 0, z: 100 },
    directorPatrolNodes: ['A_center'],
  };
}

export function buildPhysicsWorld(blueprint: WorldBlueprint): PhysicsWorld {
  const pw = new PhysicsWorld();
  for (const f of blueprint.floors) pw.addFloor(f);
  for (const r of blueprint.ramps) pw.addRamp(r);
  for (const b of blueprint.boxes) {
    if (!b.collider) continue;
    pw.addCollider({
      id: b.id,
      box: aabbFromCenterSize(b.cx, b.cy, b.cz, b.sx, b.sy, b.sz),
      tag: b.tag ?? 'wall',
      doorId: b.doorId,
      blocksVision: b.blocksVision ?? true,
      blocksSound: b.blocksSound ?? true,
      enabled: true,
    });
  }
  for (const st of blueprint.stations) {
    if (!st.collider) continue;
    pw.addCollider({
      id: st.id,
      box: aabbFromCenterSize(st.cx, st.baseY + st.sy * 0.5, st.cz, st.sx, st.sy, st.sz),
      tag: 'prop',
      blocksVision: false,
      blocksSound: false,
      enabled: true,
    });
  }
  for (const s of blueprint.shelters) {
    pw.addShelter({
      id: s.id,
      sector: s.sector,
      box: {
        minX: s.cx - s.sx * 0.5,
        maxX: s.cx + s.sx * 0.5,
        minY: s.baseY,
        maxY: s.baseY + 1.32,
        minZ: s.cz - s.sz * 0.5,
        maxZ: s.cz + s.sz * 0.5,
      },
    });
  }
  return pw;
}

export function buildNavGraph(blueprint: WorldBlueprint): NavGraph {
  const nav = new NavGraph();
  if (blueprint.mapId === 'parvis-test-2') {
    nav.addNode({ id: 'A_center', sector: 'A', pos: { x: 0, y: 0, z: -4 } });
    nav.addNode({ id: 'A_key', sector: 'A', pos: { x: 4, y: 0, z: -2 } });
    nav.addNode({ id: 'A_exit_pre', sector: 'A', pos: { x: 0, y: 0, z: 9 } });
    nav.addNode({ id: 'A_exit', sector: 'A', pos: { x: 0, y: 0, z: 13 } });
    nav.addEdge({ from: 'A_center', to: 'A_key' });
    nav.addEdge({ from: 'A_center', to: 'A_exit_pre' });
    nav.addEdge({ from: 'A_key', to: 'A_exit_pre' });
    nav.addEdge({ from: 'A_exit_pre', to: 'A_exit', doorId: 'door_test_exit' });
    return nav;
  }

  // Park-6 collision-verified walkable navgraph covering all 7 sectors, ramps, rooms, shortcuts, and exits
  const nodes: Array<{ id: string; sector: SectorId; pos: Vec3; crouchOnly?: boolean }> = [
    // Sector A (Parvis)
    { id: 'A_center', sector: 'A', pos: { x: 0, y: 0, z: -25 } },
    { id: 'A_north', sector: 'A', pos: { x: 0, y: 0, z: -18.5 } },
    { id: 'A_nw', sector: 'A', pos: { x: -11, y: 0, z: -21.5 } },
    { id: 'A_office_out', sector: 'A', pos: { x: -4.8, y: 0, z: -29 } },
    { id: 'A_office_in', sector: 'A', pos: { x: -10.2, y: 0, z: -29 } },
    { id: 'A_records', sector: 'A', pos: { x: 9.5, y: 0, z: -29 } },
    { id: 'A_portal_pre', sector: 'A', pos: { x: 0, y: 0, z: -38.2 } },
    { id: 'A_portal_exit', sector: 'A', pos: { x: 0, y: 0, z: -44.5 } },
    { id: 'A_costumes', sector: 'A', pos: { x: -20, y: 0, z: -22 } },

    // Sector B (Carrousel — routes cleanly around central drum + button)
    { id: 'B_south', sector: 'B', pos: { x: 0, y: 0, z: -11 } },
    { id: 'B_center', sector: 'B', pos: { x: 0, y: 0, z: -7.5 } },
    { id: 'B_center_w', sector: 'B', pos: { x: -8, y: 0, z: 0 } },
    { id: 'B_center_e', sector: 'B', pos: { x: 8, y: 0, z: 0 } },
    { id: 'B_north', sector: 'B', pos: { x: 0, y: 0, z: 10 } },
    { id: 'B_ramp_top', sector: 'B', pos: { x: 13.5, y: 0, z: 0 } },

    // Sector D (Miroirs & Théâtre)
    { id: 'D_east', sector: 'D', pos: { x: -18, y: 0, z: 0 } },
    { id: 'D_center', sector: 'D', pos: { x: -28, y: 0, z: 0 } },
    { id: 'D_mirrors', sector: 'D', pos: { x: -30, y: 0, z: 8.5 } },
    { id: 'D_illusions', sector: 'D', pos: { x: -35.8, y: 0, z: 8.5 } },
    { id: 'D_coulisses_s', sector: 'D', pos: { x: -30, y: 0, z: 14 } },
    { id: 'D_theater', sector: 'D', pos: { x: -28, y: 0, z: -8.2 } },
    { id: 'D_costumes_n', sector: 'D', pos: { x: -20, y: 0, z: -13.5 } },

    // Sector C (Atelier & Cyclone — C_se wraps cleanly around Atelier SE corner!)
    { id: 'C_pass', sector: 'C', pos: { x: -18.5, y: 0, z: 30.5 } },
    { id: 'C_center', sector: 'C', pos: { x: -23, y: 0, z: 24 } },
    { id: 'C_se', sector: 'C', pos: { x: -25.2, y: 0, z: 17.5 } },
    { id: 'C_yard', sector: 'C', pos: { x: -30.5, y: 0, z: 17.5 } },
    { id: 'C_detour_s', sector: 'C', pos: { x: -38, y: 0, z: 17.5 }, crouchOnly: true },
    { id: 'C_detour_n', sector: 'C', pos: { x: -38, y: 0, z: 20.8 }, crouchOnly: true },
    { id: 'C_atelier_door_out', sector: 'C', pos: { x: -26.2, y: 0, z: 24.5 } },
    { id: 'C_atelier_in', sector: 'C', pos: { x: -35.5, y: 0, z: 25.5 } },
    { id: 'C_atelier_safe', sector: 'C', pos: { x: -39.4, y: 0, z: 28 } },
    { id: 'C_atelier_conv', sector: 'C', pos: { x: -34, y: 0, z: 28.2 } },
    { id: 'C_operator', sector: 'C', pos: { x: -21.5, y: 0, z: 29 } },
    { id: 'C_ramp_bot', sector: 'C', pos: { x: -23, y: 0, z: 32.5 } },
    { id: 'C_ramp_top', sector: 'C', pos: { x: -23, y: 3.2, z: 42 } },
    { id: 'C_gallery_mid', sector: 'C', pos: { x: -33, y: 3.2, z: 42.2 } },
    { id: 'C_brake', sector: 'C', pos: { x: -39.5, y: 3.2, z: 42.2 } },
    { id: 'C_exit', sector: 'C', pos: { x: -44, y: 3.2, z: 42.2 } },

    // Sector F (Belvédère & Grande Roue — F_nw placed East & North of Supervisor Cabin!)
    { id: 'F_south', sector: 'F', pos: { x: 0, y: 0, z: 19 } },
    { id: 'F_center', sector: 'F', pos: { x: 0, y: 0, z: 24 } },
    { id: 'F_nw', sector: 'F', pos: { x: -4.2, y: 0, z: 28.5 } },
    { id: 'F_west_pass', sector: 'F', pos: { x: -14, y: 0, z: 30.5 } },
    { id: 'F_sup_out', sector: 'F', pos: { x: -4.2, y: 0, z: 22.5 } },
    { id: 'F_sup_in', sector: 'F', pos: { x: -9.0, y: 0, z: 22.5 } },
    { id: 'F_drive', sector: 'F', pos: { x: 8.0, y: 0, z: 23.8 } },
    { id: 'F_ne', sector: 'F', pos: { x: 7.5, y: 0, z: 36 } },
    { id: 'F_laguna_w', sector: 'F', pos: { x: 13.5, y: 0, z: 22 } },
    { id: 'F_east_pass', sector: 'F', pos: { x: 13.5, y: 0, z: 38 } },
    { id: 'F_ramp_bot', sector: 'F', pos: { x: 0, y: 0, z: 26.8 } },
    { id: 'F_deck', sector: 'F', pos: { x: 0, y: 3.2, z: 36.8 } },
    { id: 'F_ext_hatch', sector: 'F', pos: { x: 0, y: 3.2, z: 42.6 } },
    { id: 'F_exit', sector: 'F', pos: { x: 0, y: 3.2, z: 45.8 } },

    // Sector E (Laguna)
    { id: 'E_west', sector: 'E', pos: { x: 19, y: 0, z: 38 } },
    { id: 'E_laguna_e', sector: 'E', pos: { x: 19, y: 0, z: 22 } },
    { id: 'E_pumps', sector: 'E', pos: { x: 24, y: 0, z: 22 } },
    { id: 'E_center', sector: 'E', pos: { x: 32, y: 0, z: 23 } },
    { id: 'E_north', sector: 'E', pos: { x: 32, y: 0, z: 41 } },
    { id: 'E_east', sector: 'E', pos: { x: 38.8, y: 0, z: 36 } },
    { id: 'E_ramp_top', sector: 'E', pos: { x: 32, y: 0, z: 18 } },

    // Sector G (Dispatch -1, Y = -4)
    { id: 'G_west_bot', sector: 'G', pos: { x: 24, y: -4, z: 0 } },
    { id: 'G_center', sector: 'G', pos: { x: 32, y: -4, z: -2 } },
    { id: 'G_north_bot', sector: 'G', pos: { x: 32, y: -4, z: 8 } },
    { id: 'G_fuses', sector: 'G', pos: { x: 28, y: -4, z: -9.5 } },
    { id: 'G_power', sector: 'G', pos: { x: 39.5, y: -4, z: -2 } },
    { id: 'G_safe', sector: 'G', pos: { x: 39.5, y: -4, z: 4.5 } },
    { id: 'G_note', sector: 'G', pos: { x: 30, y: -4, z: 2.6 } },
  ];

  for (const n of nodes) nav.addNode(n);

  const edges: Array<{
    from: string;
    to: string;
    doorId?: string;
    crouchOnly?: boolean;
    directorAllowed?: boolean;
  }> = [
    // Sector A internal & A <-> B
    { from: 'A_center', to: 'A_north' },
    { from: 'A_center', to: 'A_office_out' },
    { from: 'A_office_out', to: 'A_office_in', doorId: 'door_office' },
    { from: 'A_center', to: 'A_records' },
    { from: 'A_center', to: 'A_portal_pre' },
    { from: 'A_office_out', to: 'A_portal_pre' },
    { from: 'A_records', to: 'A_portal_pre' },
    { from: 'A_portal_pre', to: 'A_portal_exit', doorId: 'door_portal', directorAllowed: false },
    { from: 'A_north', to: 'A_nw' },
    { from: 'A_nw', to: 'A_costumes' },
    { from: 'A_north', to: 'B_south' },

    // Sector B internal
    { from: 'B_south', to: 'B_center' },
    { from: 'B_south', to: 'B_center_w' },
    { from: 'B_south', to: 'B_center_e' },
    { from: 'B_center', to: 'B_center_w' },
    { from: 'B_center', to: 'B_center_e' },
    { from: 'B_center_w', to: 'B_north' },
    { from: 'B_center_e', to: 'B_north' },
    { from: 'B_center_e', to: 'B_ramp_top' },

    // B <-> D & Sector D internal
    { from: 'B_center_w', to: 'D_east' },
    { from: 'D_east', to: 'D_center' },
    { from: 'D_center', to: 'D_mirrors' },
    { from: 'D_mirrors', to: 'D_illusions' },
    { from: 'D_mirrors', to: 'D_coulisses_s' },
    { from: 'D_center', to: 'D_theater' },
    { from: 'D_east', to: 'D_costumes_n' },
    { from: 'D_theater', to: 'D_costumes_n' },
    { from: 'D_costumes_n', to: 'A_costumes', doorId: 'door_costumes' },
    { from: 'D_coulisses_s', to: 'C_yard', doorId: 'door_coulisses' },

    // B <-> F & Sector F internal
    { from: 'B_north', to: 'F_south' },
    { from: 'F_south', to: 'F_center' },
    { from: 'F_south', to: 'F_sup_out' },
    { from: 'F_center', to: 'F_sup_out' },
    { from: 'F_sup_out', to: 'F_sup_in', doorId: 'door_supervisor' },
    { from: 'F_sup_out', to: 'F_nw' },
    { from: 'F_nw', to: 'F_west_pass' },
    { from: 'F_center', to: 'F_drive' },
    { from: 'F_drive', to: 'F_laguna_w' },
    { from: 'F_drive', to: 'F_ne' },
    { from: 'F_ne', to: 'F_east_pass' },
    { from: 'F_center', to: 'F_ramp_bot' },
    { from: 'F_ramp_bot', to: 'F_deck' },
    { from: 'F_ext_hatch', to: 'F_exit', doorId: 'door_wheel_exit', directorAllowed: false },

    // F <-> C
    { from: 'F_west_pass', to: 'C_pass' },

    // Sector C internal (collision-free corner wrap via C_se!)
    { from: 'C_pass', to: 'C_operator' },
    { from: 'C_pass', to: 'C_center' },
    { from: 'C_center', to: 'C_se' },
    { from: 'C_se', to: 'C_yard' },
    { from: 'C_center', to: 'C_atelier_door_out' },
    { from: 'C_center', to: 'C_operator' },
    { from: 'C_yard', to: 'C_detour_s', crouchOnly: true, directorAllowed: false },
    { from: 'C_detour_s', to: 'C_detour_n', crouchOnly: true, directorAllowed: false },
    { from: 'C_detour_n', to: 'C_atelier_in', crouchOnly: true, directorAllowed: false },
    { from: 'C_atelier_door_out', to: 'C_atelier_in', doorId: 'door_workshop' },
    { from: 'C_atelier_in', to: 'C_atelier_safe' },
    { from: 'C_atelier_in', to: 'C_atelier_conv' },
    { from: 'C_atelier_safe', to: 'C_atelier_conv' },
    { from: 'C_operator', to: 'C_ramp_bot' },
    { from: 'C_center', to: 'C_ramp_bot' },
    { from: 'C_ramp_bot', to: 'C_ramp_top' },
    {
      from: 'C_ramp_top',
      to: 'C_gallery_mid',
      doorId: 'door_cyclone_gallery',
      directorAllowed: false,
    },
    { from: 'C_gallery_mid', to: 'C_brake', directorAllowed: false },
    { from: 'C_brake', to: 'C_exit', doorId: 'door_cyclone_exit', directorAllowed: false },

    // F <-> E & Sector E internal
    { from: 'F_east_pass', to: 'E_west' },
    { from: 'F_laguna_w', to: 'E_laguna_e', doorId: 'door_laguna' },
    { from: 'E_west', to: 'E_north' },
    { from: 'E_west', to: 'E_laguna_e' },
    { from: 'E_laguna_e', to: 'E_pumps' },
    { from: 'E_pumps', to: 'E_center' },
    { from: 'E_north', to: 'E_east' },
    { from: 'E_east', to: 'E_center' },
    { from: 'E_center', to: 'E_ramp_top' },

    // Ramps to Dispatch (Sector G)
    { from: 'B_ramp_top', to: 'G_west_bot' },
    { from: 'E_ramp_top', to: 'G_north_bot' },

    // Sector G internal
    { from: 'G_west_bot', to: 'G_center' },
    { from: 'G_north_bot', to: 'G_center' },
    { from: 'G_center', to: 'G_fuses' },
    { from: 'G_center', to: 'G_power' },
    { from: 'G_center', to: 'G_note' },
    { from: 'G_power', to: 'G_safe' },
    { from: 'G_note', to: 'G_safe' },
    { from: 'G_north_bot', to: 'G_note' },
  ];

  for (const e of edges) nav.addEdge(e);
  return nav;
}

export function getSectorAtPoint(pos: Vec3, blueprint: WorldBlueprint): SectorSpec {
  for (const s of blueprint.sectors) {
    if (pos.x >= s.minX && pos.x <= s.maxX && pos.z >= s.minZ && pos.z <= s.maxZ) {
      return s;
    }
  }
  return blueprint.sectors[0];
}
