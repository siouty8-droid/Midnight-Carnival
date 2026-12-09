/**
 * Builds the entire Babylon.js 3D scene from `WorldBlueprint` dimensions:
 * - Upright world-meter UV-mapped walls (`wrap: true` + `faceUV`), sector-themed floors, ramps, shelters, doors
 * - Dynamic camera-proximity PointLight activation so every sector (A..G) is richly illuminated with minimal GPU cost
 * - Bespoke multi-part 3D models for all 12 item categories, 8 magnetic audio cassettes, and 20 reactive stations
 * - Fairground streetlamp posts, glowing festoon garlands, bobbing Carousel horses, double-rim Grande Roue, Cyclone coaster
 * - Smooth spring-lagged handheld flashlight mount for natural first-person motion
 */

import '@babylonjs/core/Culling/ray';
import '@babylonjs/core/Engines/Extensions/engine.dynamicTexture';
import '@babylonjs/core/Engines/Extensions/engine.renderTarget';
import '@babylonjs/core/Engines/Extensions/engine.renderTargetTexture';

import { type Scene } from '@babylonjs/core/scene';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { type Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { SpotLight } from '@babylonjs/core/Lights/spotLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { type FreeCamera } from '@babylonjs/core/Cameras/freeCamera';

import { createProceduralPalette, type MaterialPalette } from '../render/textures';
import { type MaterialStyle, type StationPropSpec, type WorldBlueprint } from './dimensions';
import { DirectorVisualRig } from './directorMesh';
import { type GameplayState } from '../gameplay/gameState';
import { type DirectorState } from '../gameplay/director';
import { ITEM_CATALOG, type ItemCategory } from '../gameplay/catalog';
import {
  FLASHLIGHT_TINTS,
  type DirectorOutfitId,
  type FlashlightTintId,
  type QualityPreset,
} from '../core/settings';
import { RENDER_PRESETS } from '../render/presets';
import { type GhostSample } from '../run/storage';
import { type Vec3 } from '../physics/math';

export interface SceneVisualController {
  readonly directorRig: DirectorVisualRig;
  readonly flashlight: SpotLight;
  setFlashlightEnabled(on: boolean): void;
  applyCosmetics(outfit: DirectorOutfitId, tint: FlashlightTintId): void;
  applyLighting(lightMode: 'night' | 'day', preset: QualityPreset, blackout: boolean): void;
  sync(
    gameplay: GameplayState,
    director: DirectorState,
    ghostSample: GhostSample | null,
    camera: FreeCamera,
    dt: number,
  ): void;
}

/**
 * Creates a box with `wrap: true` and world-meter `faceUV` so textures on ALL 4 vertical sides
 * (+Z, -Z, +X, -X) are strictly upright and tiled uniformly without stretching!
 */
function createWorldScaledBox(
  id: string,
  sx: number,
  sy: number,
  sz: number,
  tileU: number,
  tileV: number,
  scene: Scene,
): Mesh {
  const uX = Math.max(0.25, sx / tileU);
  const uZ = Math.max(0.25, sz / tileU);
  const vY = Math.max(0.25, sy / tileV);
  const faceUV = [
    new Vector4(0, 0, uX, vY), // +Z
    new Vector4(0, 0, uX, vY), // -Z
    new Vector4(0, 0, uZ, vY), // +X (upright!)
    new Vector4(0, 0, uZ, vY), // -X (upright!)
    new Vector4(0, 0, uX, Math.max(0.25, sz / tileU)), // +Y top
    new Vector4(0, 0, uX, Math.max(0.25, sz / tileU)), // -Y bottom
  ];
  return MeshBuilder.CreateBox(
    id,
    { width: sx, height: sy, depth: sz, wrap: true, faceUV },
    scene,
  );
}

function optimizeStaticMesh(mesh: Mesh): void {
  mesh.isPickable = false;
  mesh.cullingStrategy = AbstractMesh.CULLINGSTRATEGY_BOUNDINGSPHERE_ONLY;
  mesh.freezeWorldMatrix();
}

export function buildCarnivalScene(
  scene: Scene,
  _camera: FreeCamera,
  blueprint: WorldBlueprint,
  lightMode: 'night' | 'day',
  qualityPreset: QualityPreset,
  outfitId: DirectorOutfitId,
  tintId: FlashlightTintId,
): SceneVisualController {
  const palette: MaterialPalette = createProceduralPalette(scene);
  scene.skipPointerMovePicking = true;
  scene.blockMaterialDirtyMechanism = false;

  scene.clearColor =
    lightMode === 'day' ? new Color4(0.62, 0.74, 0.86, 1) : new Color4(0.035, 0.048, 0.082, 1);
  scene.fogColor =
    lightMode === 'day' ? new Color3(0.62, 0.74, 0.86) : new Color3(0.045, 0.06, 0.098);

  // Ambient nocturnal moonlight + warm bounce
  const hemi = new HemisphericLight('hemi_light', new Vector3(0.12, 1, 0.18), scene);
  hemi.diffuse = new Color3(0.56, 0.64, 0.82);
  hemi.groundColor = new Color3(0.22, 0.17, 0.14);
  hemi.intensity = lightMode === 'day' ? 1.15 : 0.48;

  const dirLight = new DirectionalLight('moon_light', new Vector3(-0.35, -0.85, 0.4), scene);
  dirLight.diffuse =
    lightMode === 'day' ? new Color3(1, 0.96, 0.88) : new Color3(0.48, 0.58, 0.8);
  dirLight.intensity = lightMode === 'day' ? 0.85 : 0.3;

  // Spring-lagged handheld flashlight pivot for natural wrist inertia!
  const flashlightMount = new TransformNode('flashlight_mount', scene);
  const flashlight = new SpotLight(
    'player_flashlight',
    new Vector3(0.14, -0.1, 0.12),
    new Vector3(0, 0, 1),
    Math.PI * 0.38,
    2.6,
    scene,
  );
  flashlight.parent = flashlightMount;
  flashlight.range = 38;
  flashlight.intensity = 2.65;

  // Shared accent materials for sculpted props & items (avoids material bloat!)
  const matCache = new Map<string, StandardMaterial>();
  const getEmissiveMat = (key: string, hex: string, glow = 0.55): StandardMaterial => {
    const id = `${key}_${hex}_${glow}`;
    const found = matCache.get(id);
    if (found) return found;
    const m = new StandardMaterial(`mat_${id}`, scene);
    const c = Color3.FromHexString(hex);
    m.diffuseColor = c;
    m.emissiveColor = c.scale(glow);
    m.specularColor = new Color3(0.5, 0.5, 0.52);
    m.specularPower = 48;
    m.maxSimultaneousLights = 6;
    matCache.set(id, m);
    return m;
  };

  // 1. Build Sector-Themed Floors with world-scaled UVs
  const floorStyleMap: Record<string, MaterialStyle> = {
    floor_A: 'cobble',
    floor_B: 'cobble',
    floor_F: 'cobble',
    floor_D: 'checker',
    floor_costumes: 'wood',
    floor_E: 'wood',
    floor_F_deck: 'wood',
    floor_C: 'concrete',
    floor_G: 'concrete',
    floor_C_upper: 'metal',
    floor_F_ext: 'metal',
    floor_E_water: 'water',
  };

  for (const f of blueprint.floors) {
    const w = f.maxX - f.minX;
    const d = f.maxZ - f.minZ;
    const thick = 0.24;
    const tileSize = f.surface === 'water' ? 6.0 : 4.0;
    const mesh = createWorldScaledBox(f.id, w, thick, d, tileSize, tileSize, scene);
    mesh.position.set((f.minX + f.maxX) * 0.5, f.y - thick * 0.5, (f.minZ + f.maxZ) * 0.5);
    const style: MaterialStyle =
      floorStyleMap[f.id] ??
      (f.surface === 'water'
        ? 'water'
        : f.surface === 'wood'
          ? 'wood'
          : f.surface === 'metal'
            ? 'metal'
            : f.surface === 'asphalt'
              ? 'cobble'
              : 'concrete');
    mesh.material = palette.materials[style];
    optimizeStaticMesh(mesh);
  }

  // 2. Build Sloped Ramps with side curb rails
  for (const r of blueprint.ramps) {
    const dx = r.maxX - r.minX;
    const dz = r.maxZ - r.minZ;
    const dy = r.yAtMax - r.yAtMin;
    const horizLen = r.axis === 'x' ? dx : dz;
    const slopeLen = Math.hypot(horizLen, dy);
    const angle = Math.atan2(dy, horizLen);

    const rampMesh = createWorldScaledBox(
      r.id,
      r.axis === 'x' ? slopeLen : dx,
      0.22,
      r.axis === 'z' ? slopeLen : dz,
      3.0,
      3.0,
      scene,
    );
    rampMesh.position.set(
      (r.minX + r.maxX) * 0.5,
      (r.yAtMin + r.yAtMax) * 0.5 - 0.11,
      (r.minZ + r.maxZ) * 0.5,
    );
    if (r.axis === 'x') rampMesh.rotation.z = angle;
    else rampMesh.rotation.x = -angle;
    rampMesh.material = palette.materials.metal;
    optimizeStaticMesh(rampMesh);
  }

  // 3. Build Upright World-Scaled Walls, Props, Shelters & Animated Doors
  const doorMeshes = new Map<string, { mesh: Mesh; closedY: number; height: number }>();

  for (const b of blueprint.boxes) {
    const tileU = b.style === 'stripes' ? 4.2 : b.style === 'brick' ? 3.2 : 3.6;
    const tileV = b.style === 'stripes' ? b.sy : 3.6; // full vertical cornice-to-wainscot fit on striped facades!
    const mesh = createWorldScaledBox(b.id, b.sx, b.sy, b.sz, tileU, tileV, scene);
    mesh.position.set(b.cx, b.cy, b.cz);
    mesh.material = palette.materials[b.style];
    mesh.isPickable = false;

    if (b.doorId) {
      doorMeshes.set(b.doorId, { mesh, closedY: b.cy, height: b.sy });
    } else {
      optimizeStaticMesh(mesh);
    }
  }

  // 4. Sector Marquee Signs, Cast-Iron Streetlamps & Dynamic Proximity Lanterns
  const parkLights: Array<{ light: PointLight; pos: Vector3; baseIntensity: number }> = [];
  let activeLightMode: 'night' | 'day' = lightMode;
  let activePreset: QualityPreset = qualityPreset;
  let activeBlackout = false;

  const addLantern = (
    name: string,
    x: number,
    y: number,
    z: number,
    color: Color3,
    range: number,
    intensity: number,
    withStreetPost = false,
  ) => {
    const hex = color.toHexString();
    const bulb = MeshBuilder.CreateSphere(`bulb_${name}`, { diameter: 0.36, segments: 8 }, scene);
    bulb.position.set(x, y, z);
    bulb.material = getEmissiveMat('lantern_bulb', hex, 0.95);
    optimizeStaticMesh(bulb);

    // Decorative brass lantern cap
    const cap = MeshBuilder.CreateCylinder(
      `cap_${name}`,
      { diameterTop: 0.1, diameterBottom: 0.52, height: 0.18, tessellation: 8 },
      scene,
    );
    cap.position.set(x, y + 0.2, z);
    cap.material = palette.materials.brass;
    optimizeStaticMesh(cap);

    if (withStreetPost) {
      const postH = Math.max(1.5, y - 0.1);
      const post = MeshBuilder.CreateCylinder(
        `post_${name}`,
        { diameterTop: 0.11, diameterBottom: 0.2, height: postH, tessellation: 8 },
        scene,
      );
      post.position.set(x, postH * 0.5, z);
      post.material = palette.materials.metal;
      optimizeStaticMesh(post);
    }

    const l = new PointLight(name, new Vector3(x, y - 0.22, z), scene);
    l.diffuse = color;
    l.specular = color.scale(0.65);
    l.range = range;
    l.intensity = intensity;
    parkLights.push({ light: l, pos: new Vector3(x, y, z), baseIntensity: intensity });
  };

  for (const sec of blueprint.sectors) {
    const sign = MeshBuilder.CreateBox(
      `sign_board_${sec.id}`,
      { width: 5.4, height: 1.55, depth: 0.26 },
      scene,
    );
    sign.position.set(sec.signPos.x, sec.signPos.y, sec.signPos.z);
    sign.material = palette.makeSignMaterial(
      sec.id,
      `SECTEUR ${sec.id}`,
      sec.shortName.toUpperCase(),
      sec.accentHex,
    );
    optimizeStaticMesh(sign);
  }

  // Iconic Landmarks & Reactive Station Visuals
  let carouselPivot: TransformNode | null = null;
  const carouselHorses: Mesh[] = [];
  let wheelSpokePivot: TransformNode | null = null;
  let gondolaCabin: TransformNode | null = null;
  let cycloneCar: TransformNode | null = null;
  let clockDisc: Mesh | null = null;

  interface ReactiveStationRefs {
    ledMat?: StandardMaterial;
    partA?: TransformNode;
    partB?: TransformNode;
  }
  const reactiveStations = new Map<string, ReactiveStationRefs>();

  if (blueprint.mapId === 'park-6') {
    // Rich sector lanterns (dynamically culled by camera distance so ALL 7 sectors shine!)
    addLantern('light_A_parvis', 0, 4.3, -26, new Color3(1.0, 0.8, 0.46), 28, 1.4, false);
    addLantern('light_A_portal', 0, 5.2, -39, new Color3(0.96, 0.68, 0.36), 24, 1.3, false);
    addLantern('light_B_carousel', 0, 5.8, -4.5, new Color3(1.0, 0.84, 0.5), 30, 1.55, false);
    addLantern('light_B_north', 0, 4.5, 11, new Color3(1.0, 0.78, 0.44), 26, 1.25, false);
    addLantern('light_C_atelier', -34, 3.8, 25.5, new Color3(0.96, 0.64, 0.38), 25, 1.3, false);
    addLantern('light_C_quai', -26, 6.2, 42, new Color3(1.0, 0.5, 0.34), 26, 1.35, false);
    addLantern('light_C_op', -20, 3.8, 30, new Color3(0.95, 0.76, 0.46), 22, 1.2, false);
    addLantern('light_D_mirrors', -31, 4.2, 8.5, new Color3(0.68, 0.88, 0.98), 26, 1.3, false);
    addLantern('light_D_theater', -31, 4.2, -8.5, new Color3(0.98, 0.4, 0.35), 26, 1.3, false);
    addLantern('light_E_laguna', 31, 4.4, 32, new Color3(0.45, 0.92, 0.86), 28, 1.4, false);
    addLantern('light_E_pumps', 21, 3.9, 21, new Color3(0.55, 0.86, 0.82), 22, 1.15, false);
    addLantern('light_F_wheel', 0, 7.0, 33, new Color3(1.0, 0.8, 0.44), 32, 1.5, false);
    addLantern('light_F_south', 0, 4.4, 21, new Color3(1.0, 0.76, 0.44), 24, 1.25, false);
    addLantern('light_F_ext', 0, 5.8, 44, new Color3(0.94, 0.78, 0.48), 20, 1.15, false);
    addLantern('light_G_dispatch_1', 30, -0.7, -6, new Color3(0.98, 0.42, 0.3), 24, 1.35, false);
    addLantern('light_G_dispatch_2', 39, -0.7, 3, new Color3(1.0, 0.72, 0.35), 24, 1.3, false);

    // Decorative overhead festoon carnival string bulbs across Parvis & Carrousel
    const festoonMat = getEmissiveMat('festoon_gold', '#ffdca4', 0.92);
    const festoonSpans: Array<[Vec3, Vec3, number]> = [
      [{ x: -14, y: 4.5, z: -32 }, { x: 14, y: 4.5, z: -32 }, 9],
      [{ x: -14, y: 4.5, z: -21 }, { x: 14, y: 4.5, z: -21 }, 9],
      [{ x: -14, y: 4.7, z: -9 }, { x: 14, y: 4.7, z: -9 }, 9],
      [{ x: -14, y: 4.7, z: 9 }, { x: 14, y: 4.7, z: 9 }, 9],
      [{ x: -14, y: 4.6, z: 22 }, { x: 14, y: 4.6, z: 22 }, 9],
    ];
    let fIdx = 0;
    for (const [a, b, count] of festoonSpans) {
      for (let i = 1; i < count; i++) {
        const t = i / count;
        const sag = Math.sin(t * Math.PI) * 0.55;
        const orb = MeshBuilder.CreateSphere(
          `festoon_${fIdx++}`,
          { diameter: 0.18, segments: 6 },
          scene,
        );
        orb.position.set(
          a.x + (b.x - a.x) * t,
          a.y + (b.y - a.y) * t - sag,
          a.z + (b.z - a.z) * t,
        );
        orb.material = festoonMat;
        optimizeStaticMesh(orb);
      }
    }

    // 4A. Parvis Clock Face (above main gate)
    clockDisc = MeshBuilder.CreateCylinder(
      'parvis_clock',
      { diameter: 3.2, height: 0.28, tessellation: 28 },
      scene,
    );
    clockDisc.position.set(0, 5.7, -41.05);
    clockDisc.rotation.x = Math.PI / 2;
    clockDisc.material = palette.makeClockMaterial();
    clockDisc.isPickable = false;

    // 4B. Ornate Spinning Central Carrousel with bobbing horses (Sector B)
    carouselPivot = new TransformNode('carousel_pivot', scene);
    carouselPivot.position.set(0, 0, 0);

    const deckPlinth = MeshBuilder.CreateCylinder(
      'carousel_plinth',
      { diameter: 9.2, height: 0.26, tessellation: 24 },
      scene,
    );
    deckPlinth.position.y = 0.13;
    deckPlinth.parent = carouselPivot;
    deckPlinth.material = palette.materials.wood;
    deckPlinth.isPickable = false;

    const canopy = MeshBuilder.CreateCylinder(
      'carousel_canopy',
      { diameterTop: 0.4, diameterBottom: 9.2, height: 2.3, tessellation: 20 },
      scene,
    );
    canopy.position.y = 4.75;
    canopy.parent = carouselPivot;
    canopy.material = palette.materials.stripes;
    canopy.isPickable = false;

    const crownRing = MeshBuilder.CreateTorus(
      'carousel_crown_ring',
      { diameter: 9.1, thickness: 0.22, tessellation: 24 },
      scene,
    );
    crownRing.position.y = 3.62;
    crownRing.parent = carouselPivot;
    crownRing.material = palette.materials.brass;
    crownRing.isPickable = false;

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const r = 3.45;
      const pole = MeshBuilder.CreateCylinder(
        `carousel_pole_${i}`,
        { diameter: 0.09, height: 3.5, tessellation: 8 },
        scene,
      );
      pole.position.set(Math.cos(a) * r, 1.95, Math.sin(a) * r);
      pole.parent = carouselPivot;
      pole.material = palette.materials.brass;
      pole.isPickable = false;

      // Sculpted fairground horse (body + neck/head + saddle)
      const horseBody = MeshBuilder.CreateCylinder(
        `carousel_horse_${i}`,
        { diameter: 0.42, height: 1.05, tessellation: 10 },
        scene,
      );
      horseBody.rotation.x = Math.PI / 2;
      horseBody.position.set(Math.cos(a) * r, 1.55, Math.sin(a) * r);
      horseBody.rotation.y = -a;
      horseBody.parent = carouselPivot;
      horseBody.material = i % 2 === 0 ? palette.materials.brass : palette.materials.copper;
      horseBody.isPickable = false;

      const horseNeck = MeshBuilder.CreateBox(
        `carousel_hneck_${i}`,
        { width: 0.22, height: 0.52, depth: 0.28 },
        scene,
      );
      horseNeck.parent = horseBody;
      horseNeck.position.set(0, 0.38, 0.22);
      horseNeck.rotation.x = -0.5;
      horseNeck.material = horseBody.material;
      horseNeck.isPickable = false;
      carouselHorses.push(horseBody);
    }

    // 4C. Double-Rim Towering Grande Roue (Sector F) + Windowed Gondola
    wheelSpokePivot = new TransformNode('ferris_wheel_pivot', scene);
    wheelSpokePivot.position.set(0, 12.2, 41.2);

    for (const zOff of [-0.65, 0.65]) {
      const rim = MeshBuilder.CreateTorus(
        `wheel_rim_${zOff}`,
        { diameter: 16.5, thickness: 0.36, tessellation: 32 },
        scene,
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.z = zOff;
      rim.parent = wheelSpokePivot;
      rim.material = palette.materials.brass;
      rim.isPickable = false;
    }

    const hubStar = MeshBuilder.CreateCylinder(
      'wheel_hub',
      { diameter: 1.8, height: 1.7, tessellation: 16 },
      scene,
    );
    hubStar.rotation.x = Math.PI / 2;
    hubStar.parent = wheelSpokePivot;
    hubStar.material = getEmissiveMat('wheel_hub_glow', '#f0bc68', 0.55);
    hubStar.isPickable = false;

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const spoke = MeshBuilder.CreateBox(
        `wheel_spoke_${i}`,
        { width: 0.18, height: 16.4, depth: 1.1 },
        scene,
      );
      spoke.rotation.z = a;
      spoke.parent = wheelSpokePivot;
      spoke.material = palette.materials.metal;
      spoke.isPickable = false;

      const pod = MeshBuilder.CreateBox(
        `wheel_pod_${i}`,
        { width: 1.45, height: 1.55, depth: 1.35 },
        scene,
      );
      pod.position.set(Math.cos(a) * 8.1, Math.sin(a) * 8.1, 0);
      pod.parent = wheelSpokePivot;
      pod.material = i % 2 === 0 ? palette.materials.stripes : palette.materials.copper;
      pod.isPickable = false;
    }

    for (const sx of [-5.2, 5.2]) {
      const leg = MeshBuilder.CreateBox(
        `wheel_leg_${sx}`,
        { width: 0.65, height: 13.5, depth: 0.85 },
        scene,
      );
      leg.position.set(sx, 6.4, 41.2);
      leg.rotation.z = sx < 0 ? -0.26 : 0.26;
      leg.material = palette.materials.metal;
      optimizeStaticMesh(leg);
    }

    // Detailed Boardable Gondola Cabin (floor, corner posts, waist rails, canopy, lantern!)
    gondolaCabin = new TransformNode('player_gondola', scene);
    gondolaCabin.position.set(0, 3.2, 38.5);
    const gFloor = MeshBuilder.CreateBox(
      'gondola_floor',
      { width: 2.3, height: 0.2, depth: 2.3 },
      scene,
    );
    gFloor.parent = gondolaCabin;
    gFloor.material = palette.materials.brass;
    gFloor.isPickable = false;

    const gRoof = MeshBuilder.CreateCylinder(
      'gondola_roof',
      { diameterTop: 0.5, diameterBottom: 2.8, height: 0.6, tessellation: 8 },
      scene,
    );
    gRoof.position.y = 2.55;
    gRoof.parent = gondolaCabin;
    gRoof.material = palette.materials.stripes;
    gRoof.isPickable = false;

    for (const px of [-1.02, 1.02]) {
      for (const pz of [-1.02, 1.02]) {
        const gPost = MeshBuilder.CreateCylinder(
          `gondola_post_${px}_${pz}`,
          { diameter: 0.08, height: 2.35, tessellation: 6 },
          scene,
        );
        gPost.position.set(px, 1.2, pz);
        gPost.parent = gondolaCabin;
        gPost.material = palette.materials.brass;
        gPost.isPickable = false;
      }
    }

    // 4D. Sculpted Cyclone Express Coaster Train & Rails (Sector C)
    for (const zRail of [44.05, 45.15]) {
      const rail = MeshBuilder.CreateBox(
        `cyclone_rail_${zRail}`,
        { width: 25, height: 0.16, depth: 0.16 },
        scene,
      );
      rail.position.set(-33, 3.35, zRail);
      rail.material = palette.materials.brass;
      optimizeStaticMesh(rail);
    }

    cycloneCar = new TransformNode('cyclone_car_node', scene);
    cycloneCar.position.set(-22, 3.9, 44.6);
    const carBody = MeshBuilder.CreateBox(
      'cyclone_car_body',
      { width: 3.3, height: 0.95, depth: 1.5 },
      scene,
    );
    carBody.parent = cycloneCar;
    carBody.material = palette.materials.stripes;
    carBody.isPickable = false;
    const carNose = MeshBuilder.CreateCylinder(
      'cyclone_car_nose',
      { diameterTop: 0.7, diameterBottom: 1.35, height: 0.9, tessellation: 10 },
      scene,
    );
    carNose.rotation.z = Math.PI / 2;
    carNose.position.set(-1.95, -0.05, 0);
    carNose.parent = cycloneCar;
    carNose.material = palette.materials.brass;
    carNose.isPickable = false;
    const carHeadlight = MeshBuilder.CreateSphere(
      'cyclone_headlight',
      { diameter: 0.32, segments: 8 },
      scene,
    );
    carHeadlight.position.set(-2.4, 0.05, 0);
    carHeadlight.parent = cycloneCar;
    carHeadlight.material = getEmissiveMat('cyclone_lamp', '#ffe4a0', 0.95);
    carHeadlight.isPickable = false;

    // 4E. Build Detailed Multi-Part 3D Stations from `blueprint.stations`!
    for (const st of blueprint.stations) {
      reactiveStations.set(st.id, buildDetailedStation(st, scene, palette, getEmissiveMat));
    }
  } else {
    addLantern('light_tr_1', 0, 3.5, 0, new Color3(1, 0.9, 0.75), 28, 1.4, false);
  }

  // 5. Bespoke Multi-Part 3D Item & Cassette Nodes (recycled across restarts!)
  const itemNodes = new Map<string, TransformNode>();
  const cassetteNodes = new Map<string, TransformNode>();

  const ensureItemNode = (uid: string, category: ItemCategory): TransformNode => {
    const existing = itemNodes.get(uid);
    if (existing) return existing;
    const node = buildSculptedItemNode(
      uid,
      category,
      ITEM_CATALOG[category].colorHex,
      scene,
      palette,
      getEmissiveMat,
    );
    itemNodes.set(uid, node);
    return node;
  };

  const ensureCassetteNode = (id: string): TransformNode => {
    const existing = cassetteNodes.get(id);
    if (existing) return existing;
    const node = buildSculptedCassetteNode(id, scene, palette, getEmissiveMat);
    cassetteNodes.set(id, node);
    return node;
  };

  // 6. Translucent PB Ghost Avatar (head + cape silhouette!)
  const ghostRoot = new TransformNode('pb_ghost_root', scene);
  const ghostMat = new StandardMaterial('mat_ghost', scene);
  ghostMat.diffuseColor = new Color3(0.68, 0.88, 0.96);
  ghostMat.emissiveColor = new Color3(0.35, 0.64, 0.78);
  ghostMat.alpha = 0.36;
  const ghostBody = MeshBuilder.CreateCylinder(
    'pb_ghost_body',
    { diameterTop: 0.44, diameterBottom: 0.68, height: 1.32, tessellation: 12 },
    scene,
  );
  ghostBody.position.y = 0.68;
  ghostBody.parent = ghostRoot;
  ghostBody.material = ghostMat;
  ghostBody.isPickable = false;
  const ghostHead = MeshBuilder.CreateSphere(
    'pb_ghost_head',
    { diameter: 0.32, segments: 10 },
    scene,
  );
  ghostHead.position.y = 1.52;
  ghostHead.parent = ghostRoot;
  ghostHead.material = ghostMat;
  ghostHead.isPickable = false;
  ghostRoot.setEnabled(false);

  // 7. Articulated 32-node Director Rig (3 LODs)
  const directorRig = new DirectorVisualRig(scene, outfitId);

  const applyCosmetics = (outfit: DirectorOutfitId, tint: FlashlightTintId) => {
    directorRig.applyOutfit(outfit);
    const tSpec = FLASHLIGHT_TINTS.find((t) => t.id === tint) ?? FLASHLIGHT_TINTS[0];
    flashlight.diffuse = new Color3(tSpec.rgb[0], tSpec.rgb[1], tSpec.rgb[2]);
  };

  const applyLighting = (mode: 'night' | 'day', preset: QualityPreset, blackout: boolean) => {
    activeLightMode = mode;
    activePreset = preset;
    activeBlackout = blackout;
    if (mode === 'day') {
      scene.clearColor = new Color4(0.64, 0.76, 0.88, 1);
      hemi.intensity = 1.25;
      dirLight.intensity = 0.9;
    } else {
      scene.clearColor = new Color4(0.032, 0.045, 0.078, 1);
      hemi.intensity = blackout ? 0.16 : 0.48;
      dirLight.intensity = blackout ? 0.1 : 0.3;
    }
  };

  applyCosmetics(outfitId, tintId);
  applyLighting(lightMode, qualityPreset, false);

  let animTime = 0;
  let flashYaw = 0;
  let flashPitch = 0;
  let flashInit = false;

  return {
    directorRig,
    flashlight,
    setFlashlightEnabled(on: boolean): void {
      flashlight.setEnabled(on);
    },
    applyCosmetics,
    applyLighting,
    sync(gameplay, director, ghostSample, cam, dt): void {
      animTime += dt;
      palette.scrollWater(dt);

      // Smooth spring-lagged handheld flashlight mount following camera
      flashlightMount.position.copyFrom(cam.position);
      if (!flashInit) {
        flashYaw = cam.rotation.y;
        flashPitch = cam.rotation.x;
        flashInit = true;
      } else {
        let dy = cam.rotation.y - flashYaw;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        const follow = Math.min(1, dt * 18);
        flashYaw += dy * follow;
        flashPitch += (cam.rotation.x - flashPitch) * follow;
      }
      flashlightMount.rotation.set(flashPitch, flashYaw, 0);

      // Dynamic camera-proximity PointLight activation so ALL 7 sectors are richly illuminated!
      const maxLights =
        activeLightMode === 'day'
          ? Math.min(3, RENDER_PRESETS[activePreset].maxPointLights)
          : RENDER_PRESETS[activePreset].maxPointLights;
      if (parkLights.length > 0) {
        const camPos = cam.position;
        const ranked = parkLights
          .map((entry, idx) => ({
            idx,
            dSq: Vector3.DistanceSquared(entry.pos, camPos),
          }))
          .sort((a, b) => a.dSq - b.dSq);

        for (let r = 0; r < ranked.length; r++) {
          const entry = parkLights[ranked[r].idx];
          const on = r < maxLights;
          entry.light.setEnabled(on);
          if (on) {
            const flicker =
              1 + Math.sin(animTime * 4.3 + ranked[r].idx * 1.7) * 0.035;
            const mult =
              activeLightMode === 'day' ? 0.5 : activeBlackout ? 0.38 : 1.05;
            entry.light.intensity = entry.baseIntensity * mult * flicker;
          }
        }
      }

      // Sync Doors (smooth vertical slide)
      for (const [doorId, entry] of doorMeshes.entries()) {
        const isOpen = Boolean(gameplay.doorsOpen[doorId]);
        const targetY = isOpen ? entry.closedY + entry.height + 0.2 : entry.closedY;
        entry.mesh.position.y += (targetY - entry.mesh.position.y) * Math.min(1, dt * 8);
        entry.mesh.setEnabled(entry.mesh.position.y < entry.closedY + entry.height);
      }

      // Sync Reactive Station Visuals (LEDs turning green + installed mechanical parts appearing!)
      const setLed = (id: string, ok: boolean) => {
        const ref = reactiveStations.get(id);
        if (ref?.ledMat) {
          ref.ledMat.emissiveColor = ok
            ? new Color3(0.28, 0.92, 0.48)
            : new Color3(0.92, 0.22, 0.18);
          ref.ledMat.diffuseColor = ref.ledMat.emissiveColor;
        }
      };
      setLed('st_records_safe', gameplay.recordsSafeOpen);
      setLed('st_workshop_safe', gameplay.workshopSafeOpen);
      setLed('st_electric_safe', gameplay.electricSafeOpen);
      setLed('st_dispatch_fuses', gameplay.fuseAInstalled && gameplay.fuseBInstalled);
      setLed('st_dispatch_power', gameplay.dispatchPowerOn);
      setLed('st_portal_keypad', gameplay.portalCodeEntered);
      setLed('st_conveyor', gameplay.crankInstalled && gameplay.beltInstalled);
      setLed('st_cyclone_console', gameplay.cycloneTimer > 0);
      setLed('st_wheel_auth', gameplay.wheelAuthorized);
      setLed('st_wheel_drive', gameplay.batteryInstalled && gameplay.coilInstalled);

      const fuseRefs = reactiveStations.get('st_dispatch_fuses');
      fuseRefs?.partA?.setEnabled(gameplay.fuseAInstalled);
      fuseRefs?.partB?.setEnabled(gameplay.fuseBInstalled);

      const convRefs = reactiveStations.get('st_conveyor');
      convRefs?.partA?.setEnabled(gameplay.crankInstalled);
      convRefs?.partB?.setEnabled(gameplay.beltInstalled);

      const cycRefs = reactiveStations.get('st_cyclone_console');
      cycRefs?.partA?.setEnabled(gameplay.leverInstalled);

      const whRefs = reactiveStations.get('st_wheel_drive');
      whRefs?.partA?.setEnabled(gameplay.batteryInstalled);
      whRefs?.partB?.setEnabled(gameplay.coilInstalled);

      // Sync Sculpted World Items
      const activeUids = new Set<string>();
      for (const it of gameplay.worldItems) {
        activeUids.add(it.uid);
        const node = ensureItemNode(it.uid, it.category);
        const show = it.inWorld && it.revealed;
        node.setEnabled(show);
        if (show) {
          node.position.set(
            it.pos.x,
            it.pos.y + 0.36 + Math.sin(animTime * 2.8 + it.pos.x) * 0.055,
            it.pos.z,
          );
          node.rotation.y = animTime * 1.25;
        }
      }
      for (const [uid, node] of itemNodes.entries()) {
        if (!activeUids.has(uid)) node.setEnabled(false);
      }

      // Sync Sculpted Lore Cassettes
      for (const cas of gameplay.cassettes) {
        const node = ensureCassetteNode(cas.id);
        node.setEnabled(!cas.collected);
        if (!cas.collected) {
          node.position.set(
            cas.pos.x,
            cas.pos.y + 0.38 + Math.sin(animTime * 2.5 + cas.index) * 0.05,
            cas.pos.z,
          );
          node.rotation.y = -animTime * 1.05;
        }
      }

      // Animate Landmarks
      if (carouselPivot) {
        const spinRate = gameplay.carouselTimer > 0 ? 1.15 : 0.1;
        carouselPivot.rotation.y += dt * spinRate;
        const bobSpeed = gameplay.carouselTimer > 0 ? 4.2 : 1.1;
        for (let i = 0; i < carouselHorses.length; i++) {
          carouselHorses[i].position.y = 1.55 + Math.sin(animTime * bobSpeed + i * 1.05) * 0.24;
        }
      }
      if (wheelSpokePivot) {
        const wheelRate = gameplay.gondola.active
          ? 0.55
          : gameplay.batteryInstalled && gameplay.coilInstalled
            ? 0.22
            : 0.045;
        wheelSpokePivot.rotation.z += dt * wheelRate;
      }
      if (gondolaCabin) {
        if (gameplay.gondola.active) {
          const t = Math.min(1, gameplay.gondola.elapsed / gameplay.gondola.duration);
          const arcY = Math.sin(t * Math.PI) * 7.5;
          gondolaCabin.position.set(
            gameplay.gondola.startPos.x +
              (gameplay.gondola.endPos.x - gameplay.gondola.startPos.x) * t,
            gameplay.gondola.startPos.y + arcY,
            gameplay.gondola.startPos.z +
              (gameplay.gondola.endPos.z - gameplay.gondola.startPos.z) * t,
          );
        } else if (gameplay.gondola.completed) {
          gondolaCabin.position.set(
            gameplay.gondola.endPos.x,
            gameplay.gondola.endPos.y,
            gameplay.gondola.endPos.z,
          );
        } else {
          gondolaCabin.position.set(
            gameplay.gondola.startPos.x,
            gameplay.gondola.startPos.y,
            gameplay.gondola.startPos.z,
          );
        }
      }
      if (cycloneCar) {
        if (gameplay.cycloneTimer > 0) {
          const cycleProgress = 1 - gameplay.cycloneTimer / 45;
          cycloneCar.position.x = -22 - Math.sin(cycleProgress * Math.PI * 2) * 18;
        } else {
          cycloneCar.position.x = -22;
        }
      }
      if (clockDisc) {
        clockDisc.rotation.y = Math.sin(animTime * 0.5) * 0.015;
      }

      // Sync PB Translucent Ghost
      if (ghostSample) {
        ghostRoot.setEnabled(true);
        ghostRoot.position.set(ghostSample.x, ghostSample.y, ghostSample.z);
        ghostRoot.rotation.y = ghostSample.yaw;
        ghostRoot.scaling.y = ghostSample.crouched ? 0.65 : 1.0;
      } else {
        ghostRoot.setEnabled(false);
      }

      // Sync Director 32-node articulated rig
      directorRig.update(director, cam.position, dt);
    },
  };
}

/**
 * Constructs a distinct, recognizable multi-part 3D object for each of the 12 item categories!
 */
function buildSculptedItemNode(
  uid: string,
  category: ItemCategory,
  colorHex: string,
  scene: Scene,
  palette: MaterialPalette,
  getEmissiveMat: (key: string, hex: string, glow?: number) => StandardMaterial,
): TransformNode {
  const root = new TransformNode(`item_node_${uid}`, scene);
  const accentMat = getEmissiveMat('item_accent', colorHex, 0.45);
  const haloMat = getEmissiveMat('item_halo', colorHex, 0.7);

  // Subtle brass/glow halo ring hovering slightly below the object for instant readability
  const halo = MeshBuilder.CreateTorus(
    `${uid}_halo`,
    { diameter: 0.52, thickness: 0.025, tessellation: 18 },
    scene,
  );
  halo.position.y = -0.18;
  halo.parent = root;
  halo.material = haloMat;
  halo.isPickable = false;

  const addPart = (mesh: Mesh, mat: StandardMaterial) => {
    mesh.parent = root;
    mesh.material = mat;
    mesh.isPickable = false;
  };

  if (
    category === 'badge_cuivre' ||
    category === 'badge_azur' ||
    category === 'badge_carmin'
  ) {
    // Octagonal metallic fairground badge with raised enamel emblem
    const rim = MeshBuilder.CreateCylinder(
      `${uid}_rim`,
      { diameter: 0.38, height: 0.06, tessellation: 8 },
      scene,
    );
    rim.rotation.x = Math.PI * 0.38;
    addPart(rim, category === 'badge_cuivre' ? palette.materials.copper : palette.materials.brass);

    const core = MeshBuilder.CreateCylinder(
      `${uid}_core`,
      { diameter: 0.28, height: 0.075, tessellation: 8 },
      scene,
    );
    core.rotation.x = Math.PI * 0.38;
    addPart(core, accentMat);
  } else if (category === 'cle_guichet') {
    // Ornate vintage skeleton key (bow torus + shaft + bit teeth)
    const bow = MeshBuilder.CreateTorus(
      `${uid}_bow`,
      { diameter: 0.18, thickness: 0.038, tessellation: 14 },
      scene,
    );
    bow.rotation.x = Math.PI / 2;
    bow.position.z = -0.14;
    addPart(bow, accentMat);

    const shaft = MeshBuilder.CreateCylinder(
      `${uid}_shaft`,
      { diameter: 0.042, height: 0.28, tessellation: 8 },
      scene,
    );
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = 0.06;
    addPart(shaft, palette.materials.brass);

    const bit = MeshBuilder.CreateBox(
      `${uid}_bit`,
      { width: 0.03, height: 0.1, depth: 0.09 },
      scene,
    );
    bit.position.set(0, -0.05, 0.14);
    addPart(bit, accentMat);
  } else if (category === 'ticket_perfore') {
    // Notched admission ticket with crimson band & punch holes
    const card = MeshBuilder.CreateBox(
      `${uid}_card`,
      { width: 0.42, height: 0.035, depth: 0.22 },
      scene,
    );
    card.rotation.z = 0.22;
    addPart(card, accentMat);

    const band = MeshBuilder.CreateBox(
      `${uid}_band`,
      { width: 0.12, height: 0.042, depth: 0.225 },
      scene,
    );
    band.rotation.z = 0.22;
    addPart(band, getEmissiveMat('ticket_band', '#c84b31', 0.4));
  } else if (category === 'fusible_a' || category === 'fusible_b') {
    // Industrial cartridge fuse (2 brass caps + glowing amber filament cylinder)
    const body = MeshBuilder.CreateCylinder(
      `${uid}_glass`,
      { diameter: 0.14, height: 0.24, tessellation: 12 },
      scene,
    );
    body.rotation.z = Math.PI / 2;
    addPart(body, haloMat);

    for (const sx of [-0.14, 0.14]) {
      const cap = MeshBuilder.CreateCylinder(
        `${uid}_cap_${sx}`,
        { diameter: 0.165, height: 0.07, tessellation: 12 },
        scene,
      );
      cap.rotation.z = Math.PI / 2;
      cap.position.x = sx;
      addPart(cap, palette.materials.brass);
    }
  } else if (category === 'manivelle') {
    // Steel crank arm + hub + wooden grip
    const hub = MeshBuilder.CreateCylinder(
      `${uid}_hub`,
      { diameter: 0.14, height: 0.12, tessellation: 10 },
      scene,
    );
    hub.position.x = -0.14;
    addPart(hub, palette.materials.metal);

    const arm = MeshBuilder.CreateBox(
      `${uid}_arm`,
      { width: 0.32, height: 0.055, depth: 0.08 },
      scene,
    );
    addPart(arm, accentMat);

    const grip = MeshBuilder.CreateCylinder(
      `${uid}_grip`,
      { diameter: 0.075, height: 0.18, tessellation: 10 },
      scene,
    );
    grip.position.set(0.15, 0.09, 0);
    addPart(grip, palette.materials.wood);
  } else if (category === 'courroie') {
    // Moulded rubber drive belt loop + brass tension clamp
    const belt = MeshBuilder.CreateTorus(
      `${uid}_belt`,
      { diameter: 0.42, thickness: 0.075, tessellation: 20 },
      scene,
    );
    belt.scaling.z = 0.65;
    belt.rotation.x = 0.35;
    addPart(belt, accentMat);

    const buckle = MeshBuilder.CreateBox(
      `${uid}_buckle`,
      { width: 0.1, height: 0.09, depth: 0.1 },
      scene,
    );
    buckle.position.set(0.2, 0, 0);
    addPart(buckle, palette.materials.brass);
  } else if (category === 'levier') {
    // Switchyard lever (steel clevis + chrome shaft + crimson ball knob)
    const clevis = MeshBuilder.CreateBox(
      `${uid}_clevis`,
      { width: 0.16, height: 0.1, depth: 0.16 },
      scene,
    );
    clevis.position.y = -0.12;
    addPart(clevis, palette.materials.metal);

    const rod = MeshBuilder.CreateCylinder(
      `${uid}_rod`,
      { diameter: 0.055, height: 0.38, tessellation: 8 },
      scene,
    );
    rod.rotation.z = -0.35;
    rod.position.set(0.06, 0.05, 0);
    addPart(rod, palette.materials.metal);

    const knob = MeshBuilder.CreateSphere(
      `${uid}_knob`,
      { diameter: 0.14, segments: 10 },
      scene,
    );
    knob.position.set(0.13, 0.23, 0);
    addPart(knob, haloMat);
  } else if (category === 'batterie') {
    // High-voltage accumulator case + charge band + +/- terminals
    const box = MeshBuilder.CreateBox(
      `${uid}_bat`,
      { width: 0.36, height: 0.26, depth: 0.24 },
      scene,
    );
    addPart(box, palette.materials.metal);

    const stripe = MeshBuilder.CreateBox(
      `${uid}_stripe`,
      { width: 0.37, height: 0.08, depth: 0.25 },
      scene,
    );
    addPart(stripe, haloMat);

    for (const tx of [-0.1, 0.1]) {
      const term = MeshBuilder.CreateCylinder(
        `${uid}_term_${tx}`,
        { diameter: 0.06, height: 0.08, tessellation: 8 },
        scene,
      );
      term.position.set(tx, 0.16, 0);
      addPart(term, tx < 0 ? palette.materials.copper : palette.materials.brass);
    }
  } else {
    // Bobine de traction (copper-wound spool with dual brass flanges)
    const winding = MeshBuilder.CreateCylinder(
      `${uid}_coil`,
      { diameter: 0.26, height: 0.24, tessellation: 14 },
      scene,
    );
    winding.rotation.z = Math.PI / 2;
    addPart(winding, palette.materials.copper);

    for (const fx of [-0.13, 0.13]) {
      const flange = MeshBuilder.CreateCylinder(
        `${uid}_flange_${fx}`,
        { diameter: 0.36, height: 0.035, tessellation: 14 },
        scene,
      );
      flange.rotation.z = Math.PI / 2;
      flange.position.x = fx;
      addPart(flange, accentMat);
    }
  }

  return root;
}

/**
 * Constructs a detailed magnetic audio cassette with visible dual reels & indicator lamp.
 */
function buildSculptedCassetteNode(
  id: string,
  scene: Scene,
  palette: MaterialPalette,
  getEmissiveMat: (key: string, hex: string, glow?: number) => StandardMaterial,
): TransformNode {
  const root = new TransformNode(`cas_node_${id}`, scene);

  const shell = MeshBuilder.CreateBox(
    `${id}_shell`,
    { width: 0.36, height: 0.06, depth: 0.23 },
    scene,
  );
  shell.rotation.x = 0.32;
  shell.parent = root;
  shell.material = palette.materials.metal;
  shell.isPickable = false;

  const label = MeshBuilder.CreateBox(
    `${id}_label`,
    { width: 0.3, height: 0.066, depth: 0.14 },
    scene,
  );
  label.rotation.x = 0.32;
  label.parent = root;
  label.material = getEmissiveMat('cas_label', '#e8c468', 0.45);
  label.isPickable = false;

  for (const rx of [-0.08, 0.08]) {
    const reel = MeshBuilder.CreateCylinder(
      `${id}_reel_${rx}`,
      { diameter: 0.065, height: 0.072, tessellation: 10 },
      scene,
    );
    reel.rotation.x = 0.32;
    reel.position.set(rx, 0, 0);
    reel.parent = root;
    reel.material = getEmissiveMat('cas_reel', '#221c18', 0.1);
    reel.isPickable = false;
  }

  return root;
}

/**
 * Builds detailed multi-part station furniture (safes, fuse boards, conveyor, consoles, note desks)
 * matching `StationPropSpec` collider dimensions and exposing reactive LEDs & installed sub-parts.
 */
function buildDetailedStation(
  st: StationPropSpec,
  scene: Scene,
  palette: MaterialPalette,
  getEmissiveMat: (key: string, hex: string, glow?: number) => StandardMaterial,
): { ledMat?: StandardMaterial; partA?: TransformNode; partB?: TransformNode } {
  const root = new TransformNode(`station_${st.id}`, scene);
  root.position.set(st.cx, st.baseY, st.cz);

  const add = (mesh: Mesh, mat: StandardMaterial) => {
    mesh.parent = root;
    mesh.material = mat;
    mesh.isPickable = false;
  };

  if (st.kind === 'note_desk') {
    // Wooden lectern / desk with glowing parchment sheet!
    const stand = MeshBuilder.CreateBox(
      `${st.id}_desk`,
      { width: st.sx, height: st.sy * 0.92, depth: st.sz },
      scene,
    );
    stand.position.y = st.sy * 0.46;
    add(stand, palette.materials.wood);

    const top = MeshBuilder.CreateBox(
      `${st.id}_top`,
      { width: st.sx + 0.08, height: 0.06, depth: st.sz + 0.08 },
      scene,
    );
    top.position.y = st.sy * 0.94;
    add(top, palette.materials.brass);

    const paper = MeshBuilder.CreateBox(
      `${st.id}_paper`,
      { width: 0.42, height: 0.02, depth: 0.32 },
      scene,
    );
    paper.position.y = st.sy * 0.98;
    paper.rotation.y = 0.18;
    add(paper, getEmissiveMat('note_paper', '#f5ead0', 0.6));
    return {};
  }

  // Main industrial/brass cabinet body
  const baseMat =
    st.kind === 'safe_key' || st.kind === 'attr_carousel' || st.kind === 'portal_keypad'
      ? palette.materials.brass
      : st.kind === 'attr_pumps'
        ? palette.materials.copper
        : palette.materials.metal;

  const body = MeshBuilder.CreateBox(
    `${st.id}_body`,
    { width: st.sx, height: st.sy, depth: st.sz },
    scene,
  );
  body.position.y = st.sy * 0.5;
  add(body, baseMat);

  // Accent bezel / trim plate
  const trim = MeshBuilder.CreateBox(
    `${st.id}_trim`,
    { width: st.sx * 0.82, height: st.sy * 0.66, depth: st.sz + 0.05 },
    scene,
  );
  trim.position.y = st.sy * 0.54;
  add(trim, getEmissiveMat(`trim_${st.id}`, st.accentHex, 0.22));

  // Status indicator LED sphere on top corner
  const ledMat = new StandardMaterial(`led_mat_${st.id}`, scene);
  ledMat.emissiveColor = new Color3(0.92, 0.22, 0.18);
  ledMat.diffuseColor = ledMat.emissiveColor;
  const led = MeshBuilder.CreateSphere(
    `${st.id}_led`,
    { diameter: 0.13, segments: 8 },
    scene,
  );
  led.position.set(0, st.sy + 0.08, 0);
  add(led, ledMat);

  if (st.kind === 'safe_key' || st.kind === 'safe_keypad' || st.kind === 'safe_electric') {
    const wheel = MeshBuilder.CreateTorus(
      `${st.id}_wheel`,
      { diameter: 0.34, thickness: 0.045, tessellation: 14 },
      scene,
    );
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(-st.sx * 0.52, st.sy * 0.55, 0);
    add(wheel, palette.materials.brass);
    return { ledMat };
  }

  if (st.kind === 'fuse_panel') {
    const pA = new TransformNode(`${st.id}_fuseA`, scene);
    pA.parent = root;
    const fA = MeshBuilder.CreateCylinder(
      `${st.id}_fAm`,
      { diameter: 0.13, height: 0.32, tessellation: 10 },
      scene,
    );
    fA.position.set(-0.32, st.sy * 0.55, st.sz * 0.55);
    fA.parent = pA;
    fA.material = getEmissiveMat('installed_fuseA', '#e69f45', 0.8);
    fA.isPickable = false;

    const pB = new TransformNode(`${st.id}_fuseB`, scene);
    pB.parent = root;
    const fB = MeshBuilder.CreateCylinder(
      `${st.id}_fBm`,
      { diameter: 0.13, height: 0.32, tessellation: 10 },
      scene,
    );
    fB.position.set(0.32, st.sy * 0.55, st.sz * 0.55);
    fB.parent = pB;
    fB.material = getEmissiveMat('installed_fuseB', '#f0b85a', 0.8);
    fB.isPickable = false;

    pA.setEnabled(false);
    pB.setEnabled(false);
    return { ledMat, partA: pA, partB: pB };
  }

  if (st.kind === 'conveyor') {
    for (const rx of [-0.85, 0, 0.85]) {
      const roller = MeshBuilder.CreateCylinder(
        `${st.id}_roller_${rx}`,
        { diameter: 0.28, height: st.sz + 0.12, tessellation: 12 },
        scene,
      );
      roller.rotation.x = Math.PI / 2;
      roller.position.set(rx, st.sy + 0.04, 0);
      add(roller, palette.materials.brass);
    }

    const pCrank = new TransformNode(`${st.id}_crank`, scene);
    pCrank.parent = root;
    const cArm = MeshBuilder.CreateBox(
      `${st.id}_cArm`,
      { width: 0.08, height: 0.42, depth: 0.08 },
      scene,
    );
    cArm.position.set(-st.sx * 0.54, st.sy * 0.72, -0.2);
    cArm.parent = pCrank;
    cArm.material = palette.materials.brass;
    cArm.isPickable = false;

    const pBelt = new TransformNode(`${st.id}_belt`, scene);
    pBelt.parent = root;
    const beltMesh = MeshBuilder.CreateTorus(
      `${st.id}_beltM`,
      { diameter: 1.5, thickness: 0.11, tessellation: 18 },
      scene,
    );
    beltMesh.scaling.y = 0.35;
    beltMesh.position.set(0, st.sy + 0.06, -st.sz * 0.54);
    beltMesh.parent = pBelt;
    beltMesh.material = getEmissiveMat('installed_belt', '#9c826a', 0.35);
    beltMesh.isPickable = false;

    pCrank.setEnabled(false);
    pBelt.setEnabled(false);
    return { ledMat, partA: pCrank, partB: pBelt };
  }

  if (st.kind === 'cyclone_console') {
    const pLever = new TransformNode(`${st.id}_lever`, scene);
    pLever.parent = root;
    const shaft = MeshBuilder.CreateCylinder(
      `${st.id}_lShaft`,
      { diameter: 0.06, height: 0.5, tessellation: 8 },
      scene,
    );
    shaft.position.set(0, st.sy + 0.22, 0);
    shaft.rotation.x = -0.35;
    shaft.parent = pLever;
    shaft.material = getEmissiveMat('installed_lever', '#e04832', 0.65);
    shaft.isPickable = false;
    pLever.setEnabled(false);
    return { ledMat, partA: pLever };
  }

  if (st.kind === 'wheel_drive') {
    const pBat = new TransformNode(`${st.id}_bat`, scene);
    pBat.parent = root;
    const batM = MeshBuilder.CreateBox(
      `${st.id}_batM`,
      { width: 0.42, height: 0.32, depth: 0.3 },
      scene,
    );
    batM.position.set(-0.36, st.sy + 0.16, 0);
    batM.parent = pBat;
    batM.material = getEmissiveMat('installed_bat', '#5ca370', 0.55);
    batM.isPickable = false;

    const pCoil = new TransformNode(`${st.id}_coil`, scene);
    pCoil.parent = root;
    const coilM = MeshBuilder.CreateCylinder(
      `${st.id}_coilM`,
      { diameter: 0.36, height: 0.34, tessellation: 12 },
      scene,
    );
    coilM.rotation.z = Math.PI / 2;
    coilM.position.set(0.36, st.sy + 0.18, 0);
    coilM.parent = pCoil;
    coilM.material = palette.materials.copper;
    coilM.isPickable = false;

    pBat.setEnabled(false);
    pCoil.setEnabled(false);
    return { ledMat, partA: pBat, partB: pCoil };
  }

  return { ledMat };
}
