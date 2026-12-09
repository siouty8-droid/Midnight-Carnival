/**
 * Builds the entire Babylon.js 3D scene from `WorldBlueprint` dimensions:
 * - Walls, floors, ramps, shelters, doors (animated slide/open!)
 * - Iconic carnival landmarks: Rotating Grande Roue + moving Gondola, spinning Carrousel,
 *   Cyclone Express coaster track & train, Parvis Clock Arch, Palais des Miroirs,
 *   Théâtre crimson curtain, Laguna luminous basin & pumps, Dispatch basement lights
 * - 12 item meshes + 8 glowing lore cassettes + translucent PB Ghost avatar
 * - Reusable across restarts (`sync()` resets transforms/visibility without recreating meshes!)
 */

import '@babylonjs/core/Culling/ray';
import '@babylonjs/core/Engines/Extensions/engine.dynamicTexture';
import '@babylonjs/core/Engines/Extensions/engine.renderTarget';
import '@babylonjs/core/Engines/Extensions/engine.renderTargetTexture';

import { type Scene } from '@babylonjs/core/scene';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { type Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { SpotLight } from '@babylonjs/core/Lights/spotLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { type FreeCamera } from '@babylonjs/core/Cameras/freeCamera';

import { createProceduralPalette, type MaterialPalette } from '../render/textures';
import { type WorldBlueprint } from './dimensions';
import { DirectorVisualRig } from './directorMesh';
import { type GameplayState } from '../gameplay/gameState';
import { type DirectorState } from '../gameplay/director';
import { ITEM_CATALOG } from '../gameplay/catalog';
import { FLASHLIGHT_TINTS, type DirectorOutfitId, type FlashlightTintId, type QualityPreset } from '../core/settings';
import { RENDER_PRESETS } from '../render/presets';
import { type GhostSample } from '../run/storage';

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

export function buildCarnivalScene(
  scene: Scene,
  camera: FreeCamera,
  blueprint: WorldBlueprint,
  lightMode: 'night' | 'day',
  qualityPreset: QualityPreset,
  outfitId: DirectorOutfitId,
  tintId: FlashlightTintId,
): SceneVisualController {
  const palette: MaterialPalette = createProceduralPalette(scene);
  scene.skipPointerMovePicking = true;

  // Sky & Fog setup
  scene.clearColor =
    lightMode === 'day' ? new Color4(0.62, 0.74, 0.86, 1) : new Color4(0.04, 0.055, 0.09, 1);
  scene.fogColor =
    lightMode === 'day' ? new Color3(0.62, 0.74, 0.86) : new Color3(0.05, 0.065, 0.1);

  // Base hemispheric ambient light
  const hemi = new HemisphericLight('hemi_light', new Vector3(0.1, 1, 0.15), scene);
  hemi.diffuse = new Color3(0.55, 0.62, 0.78);
  hemi.groundColor = new Color3(0.18, 0.14, 0.12);
  hemi.intensity = lightMode === 'day' ? 1.1 : 0.42;

  // Moon / Sun directional light
  const dirLight = new DirectionalLight('moon_light', new Vector3(-0.35, -0.85, 0.4), scene);
  dirLight.diffuse = lightMode === 'day' ? new Color3(1, 0.96, 0.88) : new Color3(0.45, 0.55, 0.75);
  dirLight.intensity = lightMode === 'day' ? 0.85 : 0.25;

  // Player handheld flashlight attached to camera
  const flashlight = new SpotLight(
    'player_flashlight',
    new Vector3(0, -0.05, 0.1),
    new Vector3(0, 0, 1),
    Math.PI * 0.34,
    3.2,
    scene,
  );
  flashlight.parent = camera;
  flashlight.range = 34;
  flashlight.intensity = 2.4;

  // 1. Build Floors from exact WorldBlueprint coordinates
  for (const f of blueprint.floors) {
    const w = f.maxX - f.minX;
    const d = f.maxZ - f.minZ;
    const thick = 0.24;
    const mesh = MeshBuilder.CreateBox(f.id, { width: w, height: thick, depth: d }, scene);
    mesh.position.set((f.minX + f.maxX) * 0.5, f.y - thick * 0.5, (f.minZ + f.maxZ) * 0.5);
    const matKey = f.surface === 'water' ? 'water' : f.surface === 'asphalt' ? 'asphalt' : f.surface === 'wood' ? 'wood' : f.surface === 'metal' ? 'metal' : 'concrete';
    mesh.material = palette.materials[matKey];
    mesh.isPickable = false;
    mesh.freezeWorldMatrix();
  }

  // 2. Build Sloped Ramps from exact WorldBlueprint coordinates
  for (const r of blueprint.ramps) {
    const dx = r.maxX - r.minX;
    const dz = r.maxZ - r.minZ;
    const dy = r.yAtMax - r.yAtMin;
    const horizLen = r.axis === 'x' ? dx : dz;
    const slopeLen = Math.hypot(horizLen, dy);
    const angle = Math.atan2(dy, horizLen);

    const rampMesh = MeshBuilder.CreateBox(
      r.id,
      {
        width: r.axis === 'x' ? slopeLen : dx,
        height: 0.22,
        depth: r.axis === 'z' ? slopeLen : dz,
      },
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
    rampMesh.isPickable = false;
    rampMesh.freezeWorldMatrix();
  }

  // 3. Build Walls, Props, Shelters, and Animated Doors from exact blueprint boxes
  const doorMeshes = new Map<string, { mesh: Mesh; closedY: number; height: number }>();

  for (const b of blueprint.boxes) {
    const mesh = MeshBuilder.CreateBox(b.id, { width: b.sx, height: b.sy, depth: b.sz }, scene);
    mesh.position.set(b.cx, b.cy, b.cz);
    mesh.material = palette.materials[b.style];
    mesh.isPickable = false;

    if (b.doorId) {
      doorMeshes.set(b.doorId, { mesh, closedY: b.cy, height: b.sy });
    } else {
      mesh.freezeWorldMatrix();
    }
  }

  // 4. Sector Marquee Signs & Warm Carnival Point Lights
  const parkLights: PointLight[] = [];
  const addLantern = (
    name: string,
    x: number,
    y: number,
    z: number,
    color: Color3,
    range: number,
    intensity: number,
    showBulb = true,
  ) => {
    if (showBulb) {
      const bulb = MeshBuilder.CreateSphere(`bulb_${name}`, { diameter: 0.34, segments: 6 }, scene);
      bulb.position.set(x, y, z);
      const bMat = new StandardMaterial(`mat_bulb_${name}`, scene);
      bMat.emissiveColor = color;
      bMat.disableLighting = true;
      bulb.material = bMat;
      bulb.isPickable = false;
    }
    const l = new PointLight(name, new Vector3(x, y - 0.25, z), scene);
    l.diffuse = color;
    l.range = range;
    l.intensity = intensity;
    parkLights.push(l);
  };

  for (const sec of blueprint.sectors) {
    const sign = MeshBuilder.CreateBox(`sign_board_${sec.id}`, { width: 5.2, height: 1.5, depth: 0.25 }, scene);
    sign.position.set(sec.signPos.x, sec.signPos.y, sec.signPos.z);
    sign.material = palette.makeSignMaterial(sec.id, `SECTEUR ${sec.id}`, sec.shortName.toUpperCase(), sec.accentHex);
    sign.isPickable = false;
  }

  // Iconic Landmarks for Park-6
  let carouselPivot: TransformNode | null = null;
  let wheelSpokePivot: TransformNode | null = null;
  let gondolaCabin: TransformNode | null = null;
  let cycloneCar: Mesh | null = null;
  let clockDisc: Mesh | null = null;

  if (blueprint.mapId === 'park-6') {
    // Lanterns distributed across all 7 sectors (warm carnival amber, lagoon teal, dispatch crimson)
    addLantern('light_A_parvis', 0, 4.4, -26, new Color3(1.0, 0.78, 0.45), 26, 1.3);
    addLantern('light_A_portal', 0, 5.2, -39, new Color3(0.95, 0.65, 0.35), 22, 1.2);
    addLantern('light_B_carousel', 0, 5.8, -5, new Color3(1.0, 0.82, 0.48), 28, 1.45);
    addLantern('light_B_north', 0, 4.6, 10, new Color3(1.0, 0.76, 0.42), 24, 1.1);
    addLantern('light_C_atelier', -34, 3.8, 25, new Color3(0.95, 0.62, 0.36), 24, 1.15);
    addLantern('light_C_quai', -26, 6.2, 42, new Color3(1.0, 0.46, 0.32), 24, 1.2);
    addLantern('light_D_mirrors', -32, 4.2, 8, new Color3(0.68, 0.86, 0.96), 24, 1.15);
    addLantern('light_D_theater', -32, 4.2, -9, new Color3(0.95, 0.36, 0.32), 24, 1.15);
    addLantern('light_E_laguna', 31, 4.4, 32, new Color3(0.45, 0.88, 0.84), 26, 1.25);
    addLantern('light_F_wheel', 0, 7.2, 34, new Color3(1.0, 0.78, 0.42), 30, 1.35);
    addLantern('light_F_ext', 0, 5.8, 44, new Color3(0.92, 0.75, 0.45), 18, 1.0);
    addLantern('light_G_dispatch_1', 30, -0.7, -6, new Color3(0.96, 0.38, 0.28), 22, 1.25);
    addLantern('light_G_dispatch_2', 39, -0.7, 3, new Color3(1.0, 0.68, 0.32), 22, 1.2);
    addLantern('light_C_op', -21, 3.6, 29, new Color3(0.92, 0.74, 0.45), 18, 1.0);

    // 4A. Parvis Clock Face (above main gate)
    clockDisc = MeshBuilder.CreateCylinder('parvis_clock', { diameter: 3.1, height: 0.24, tessellation: 24 }, scene);
    clockDisc.position.set(0, 5.7, -41.1);
    clockDisc.rotation.x = Math.PI / 2;
    clockDisc.material = palette.makeClockMaterial();

    // 4B. Spinning Central Carrousel (Sector B)
    carouselPivot = new TransformNode('carousel_pivot', scene);
    carouselPivot.position.set(0, 0, 0);

    const canopy = MeshBuilder.CreateCylinder(
      'carousel_canopy',
      { diameterTop: 0.4, diameterBottom: 8.6, height: 2.2, tessellation: 16 },
      scene,
    );
    canopy.position.y = 4.6;
    canopy.parent = carouselPivot;
    canopy.material = palette.materials.stripes;

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const r = 3.2;
      const pole = MeshBuilder.CreateCylinder(`carousel_pole_${i}`, { diameter: 0.1, height: 3.6, tessellation: 8 }, scene);
      pole.position.set(Math.cos(a) * r, 2.0, Math.sin(a) * r);
      pole.parent = carouselPivot;
      pole.material = palette.materials.brass;

      const horse = MeshBuilder.CreateBox(`carousel_horse_${i}`, { width: 0.42, height: 0.62, depth: 1.05 }, scene);
      horse.position.set(Math.cos(a) * r, 1.55 + (i % 2) * 0.35, Math.sin(a) * r);
      horse.rotation.y = -a;
      horse.parent = carouselPivot;
      horse.material = i % 2 === 0 ? palette.materials.wood : palette.materials.brass;
    }

    // 4C. Towering Grande Roue (Sector F) + Animated Player Gondola
    wheelSpokePivot = new TransformNode('ferris_wheel_pivot', scene);
    wheelSpokePivot.position.set(0, 12.2, 41.2);

    const rim = MeshBuilder.CreateTorus('wheel_rim', { diameter: 16.5, thickness: 0.45, tessellation: 28 }, scene);
    rim.parent = wheelSpokePivot;
    rim.material = palette.materials.brass;

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const spoke = MeshBuilder.CreateBox(`wheel_spoke_${i}`, { width: 0.22, height: 16.4, depth: 0.22 }, scene);
      spoke.rotation.z = a;
      spoke.parent = wheelSpokePivot;
      spoke.material = palette.materials.metal;

      const pod = MeshBuilder.CreateBox(`wheel_pod_${i}`, { width: 1.5, height: 1.6, depth: 1.4 }, scene);
      pod.position.set(Math.cos(a) * 8.1, Math.sin(a) * 8.1, 0);
      pod.parent = wheelSpokePivot;
      pod.material = palette.materials.stripes;
    }

    // Support A-frame legs
    for (const sx of [-5.2, 5.2]) {
      const leg = MeshBuilder.CreateBox(`wheel_leg_${sx}`, { width: 0.65, height: 13.5, depth: 0.65 }, scene);
      leg.position.set(sx, 6.4, 41.2);
      leg.rotation.z = sx < 0 ? -0.26 : 0.26;
      leg.material = palette.materials.metal;
    }

    // Player boardable Gondola Cabin
    gondolaCabin = new TransformNode('player_gondola', scene);
    gondolaCabin.position.set(0, 3.2, 38.5);
    const gFloor = MeshBuilder.CreateBox('gondola_floor', { width: 2.2, height: 0.2, depth: 2.2 }, scene);
    gFloor.parent = gondolaCabin;
    gFloor.material = palette.materials.brass;
    const gRoof = MeshBuilder.CreateBox('gondola_roof', { width: 2.2, height: 0.16, depth: 2.2 }, scene);
    gRoof.position.y = 2.4;
    gRoof.parent = gondolaCabin;
    gRoof.material = palette.materials.stripes;

    // 4D. Cyclone Express Coaster Car & Track Beams (Sector C)
    const track = MeshBuilder.CreateBox('cyclone_track', { width: 24, height: 0.3, depth: 1.2 }, scene);
    track.position.set(-33, 3.25, 44.6);
    track.material = palette.materials.brass;
    cycloneCar = MeshBuilder.CreateBox('cyclone_car', { width: 3.4, height: 1.25, depth: 1.6 }, scene);
    cycloneCar.position.set(-22, 4.1, 44.2);
    cycloneCar.material = palette.materials.stripes;

    // 4E. Interactable Station Pedestals (safes, consoles, fuse panel, notes)
    const mkStation = (name: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, color: Color3) => {
      const box = MeshBuilder.CreateBox(name, { width: sx, height: sy, depth: sz }, scene);
      box.position.set(x, y, z);
      const m = new StandardMaterial(`mat_${name}`, scene);
      m.diffuseColor = color;
      m.emissiveColor = color.scale(0.35);
      box.material = m;
      box.isPickable = false;
    };

    mkStation('st_records_safe', 11.2, 0.7, -29, 1.1, 1.4, 0.9, new Color3(0.65, 0.5, 0.25));
    mkStation('st_workshop_safe', -41.0, 0.7, 28, 1.1, 1.4, 0.9, new Color3(0.32, 0.56, 0.72));
    mkStation('st_electric_safe', 41.2, -3.3, 5, 1.2, 1.5, 1.0, new Color3(0.32, 0.68, 0.45));
    mkStation('st_dispatch_fuses', 28.0, -2.7, -11, 1.6, 1.3, 0.4, new Color3(0.85, 0.48, 0.2));
    mkStation('st_dispatch_power', 41.2, -2.7, -2, 0.8, 1.2, 0.4, new Color3(0.86, 0.25, 0.22));
    mkStation('st_portal_keypad', -2.2, 1.2, -39.5, 0.55, 0.8, 0.3, new Color3(0.92, 0.72, 0.34));
    mkStation('st_conveyor', -34.0, 0.7, 29.8, 2.8, 1.2, 1.1, new Color3(0.52, 0.56, 0.6));
    mkStation('st_cyclone_console', -21.5, 0.85, 30.8, 1.4, 1.5, 0.8, new Color3(0.82, 0.32, 0.24));
    mkStation('st_cyclone_brake', -39.5, 4.0, 42.5, 0.7, 1.4, 0.7, new Color3(0.92, 0.24, 0.2));
    mkStation('st_wheel_auth', -10.5, 0.95, 22.5, 1.1, 1.3, 0.6, new Color3(0.82, 0.26, 0.32));
    mkStation('st_wheel_drive', 9.2, 0.85, 25.0, 1.8, 1.5, 1.2, new Color3(0.45, 0.72, 0.52));
    mkStation('st_wheel_hatch', 0, 3.6, 43.6, 1.6, 0.6, 1.2, new Color3(0.82, 0.65, 0.3));
    mkStation('st_carousel_btn', 0, 0.75, -5.4, 0.7, 1.3, 0.7, new Color3(0.94, 0.76, 0.34));
    mkStation('st_mirrors_ctrl', -30, 0.85, 11, 0.8, 1.4, 0.7, new Color3(0.65, 0.85, 0.95));
    mkStation('st_theater_ctrl', -28, 0.85, -10, 0.8, 1.4, 0.7, new Color3(0.85, 0.26, 0.26));
    mkStation('st_pumps_ctrl', 22, 0.85, 22, 1.1, 1.4, 0.9, new Color3(0.32, 0.78, 0.74));

    // Glowing paper note desks
    mkStation('st_note_office', -11.5, 0.75, -29, 0.9, 0.9, 0.7, new Color3(0.92, 0.86, 0.68));
    mkStation('st_note_backup', 30, -3.3, 4, 0.9, 0.9, 0.7, new Color3(0.92, 0.86, 0.68));
    mkStation('st_note_illusions', -37.5, 0.75, 8.5, 0.9, 0.9, 0.7, new Color3(0.92, 0.86, 0.68));
    mkStation('st_note_wheel', 40, 0.75, 37, 0.9, 0.9, 0.7, new Color3(0.92, 0.86, 0.68));
  } else {
    // Test room lighting
    addLantern('light_tr_1', 0, 3.5, 0, new Color3(1, 0.9, 0.75), 28, 1.4);
  }

  // 5. Dynamic Item & Cassette Meshes (created lazily & recycled across restarts!)
  const itemMeshes = new Map<string, Mesh>();
  const cassetteMeshes = new Map<string, Mesh>();

  const ensureItemMesh = (uid: string, colorHex: string): Mesh => {
    const existing = itemMeshes.get(uid);
    if (existing) return existing;
    const mesh = MeshBuilder.CreateBox(`mesh_${uid}`, { width: 0.42, height: 0.28, depth: 0.42 }, scene);
    const mat = new StandardMaterial(`mat_${uid}`, scene);
    const col = Color3.FromHexString(colorHex);
    mat.diffuseColor = col;
    mat.emissiveColor = col.scale(0.55);
    mesh.material = mat;
    mesh.isPickable = false;
    itemMeshes.set(uid, mesh);
    return mesh;
  };

  const ensureCassetteMesh = (id: string): Mesh => {
    const existing = cassetteMeshes.get(id);
    if (existing) return existing;
    const mesh = MeshBuilder.CreateBox(`mesh_${id}`, { width: 0.38, height: 0.14, depth: 0.26 }, scene);
    const mat = new StandardMaterial(`mat_${id}`, scene);
    mat.diffuseColor = new Color3(0.86, 0.68, 0.34);
    mat.emissiveColor = new Color3(0.62, 0.44, 0.16);
    mesh.material = mat;
    mesh.isPickable = false;
    cassetteMeshes.set(id, mesh);
    return mesh;
  };

  // 6. Translucent PB Ghost Mesh (Lot 06)
  const ghostRoot = new TransformNode('pb_ghost_root', scene);
  const ghostBody = MeshBuilder.CreateCylinder('pb_ghost_body', { diameter: 0.65, height: 1.65, tessellation: 12 }, scene);
  ghostBody.position.y = 0.85;
  ghostBody.parent = ghostRoot;
  const ghostMat = new StandardMaterial('mat_ghost', scene);
  ghostMat.diffuseColor = new Color3(0.68, 0.88, 0.96);
  ghostMat.emissiveColor = new Color3(0.35, 0.62, 0.74);
  ghostMat.alpha = 0.38;
  ghostBody.material = ghostMat;
  ghostRoot.setEnabled(false);

  // 7. Articulated 32-node Director Rig (3 LODs)
  const directorRig = new DirectorVisualRig(scene, outfitId);

  // Helper to apply cosmetics & lighting
  const applyCosmetics = (outfit: DirectorOutfitId, tint: FlashlightTintId) => {
    directorRig.applyOutfit(outfit);
    const tSpec = FLASHLIGHT_TINTS.find((t) => t.id === tint) ?? FLASHLIGHT_TINTS[0];
    flashlight.diffuse = new Color3(tSpec.rgb[0], tSpec.rgb[1], tSpec.rgb[2]);
  };

  const applyLighting = (mode: 'night' | 'day', preset: QualityPreset, blackout: boolean) => {
    const maxLights = RENDER_PRESETS[preset].maxPointLights;
    if (mode === 'day') {
      scene.clearColor = new Color4(0.64, 0.76, 0.88, 1);
      hemi.intensity = 1.25;
      dirLight.intensity = 0.9;
      for (let i = 0; i < parkLights.length; i++) {
        parkLights[i].setEnabled(i < Math.min(4, maxLights));
        parkLights[i].intensity = 0.6;
      }
    } else {
      scene.clearColor = new Color4(0.035, 0.048, 0.08, 1);
      hemi.intensity = blackout ? 0.14 : 0.42;
      dirLight.intensity = blackout ? 0.08 : 0.25;
      for (let i = 0; i < parkLights.length; i++) {
        parkLights[i].setEnabled(i < maxLights);
        parkLights[i].intensity = blackout ? 0.45 : 1.25;
      }
    }
  };

  applyCosmetics(outfitId, tintId);
  applyLighting(lightMode, qualityPreset, false);

  let animTime = 0;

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

      // Sync Doors (smoothly slide up when open!)
      for (const [doorId, entry] of doorMeshes.entries()) {
        const isOpen = Boolean(gameplay.doorsOpen[doorId]);
        const targetY = isOpen ? entry.closedY + entry.height + 0.2 : entry.closedY;
        entry.mesh.position.y += (targetY - entry.mesh.position.y) * Math.min(1, dt * 8);
        entry.mesh.setEnabled(entry.mesh.position.y < entry.closedY + entry.height);
      }

      // Sync World Items (gentle bob + spin)
      const activeUids = new Set<string>();
      for (const it of gameplay.worldItems) {
        activeUids.add(it.uid);
        const mesh = ensureItemMesh(it.uid, ITEM_CATALOG[it.category].colorHex);
        const show = it.inWorld && it.revealed;
        mesh.setEnabled(show);
        if (show) {
          mesh.position.set(it.pos.x, it.pos.y + 0.45 + Math.sin(animTime * 3 + it.pos.x) * 0.07, it.pos.z);
          mesh.rotation.y = animTime * 1.4;
        }
      }
      for (const [uid, mesh] of itemMeshes.entries()) {
        if (!activeUids.has(uid)) mesh.setEnabled(false);
      }

      // Sync Lore Cassettes
      for (const cas of gameplay.cassettes) {
        const mesh = ensureCassetteMesh(cas.id);
        mesh.setEnabled(!cas.collected);
        if (!cas.collected) {
          mesh.position.set(cas.pos.x, cas.pos.y + 0.48 + Math.sin(animTime * 2.6 + cas.index) * 0.06, cas.pos.z);
          mesh.rotation.y = -animTime * 1.1;
        }
      }

      // Animate Landmarks
      if (carouselPivot) {
        const spinRate = gameplay.carouselTimer > 0 ? 1.15 : 0.08;
        carouselPivot.rotation.y += dt * spinRate;
      }
      if (wheelSpokePivot) {
        const wheelRate = gameplay.gondola.active ? 0.55 : gameplay.batteryInstalled && gameplay.coilInstalled ? 0.22 : 0.04;
        wheelSpokePivot.rotation.z += dt * wheelRate;
      }
      if (gondolaCabin) {
        if (gameplay.gondola.active) {
          const t = Math.min(1, gameplay.gondola.elapsed / gameplay.gondola.duration);
          const arcY = Math.sin(t * Math.PI) * 7.5;
          gondolaCabin.position.set(
            gameplay.gondola.startPos.x + (gameplay.gondola.endPos.x - gameplay.gondola.startPos.x) * t,
            gameplay.gondola.startPos.y + arcY,
            gameplay.gondola.startPos.z + (gameplay.gondola.endPos.z - gameplay.gondola.startPos.z) * t,
          );
        } else if (gameplay.gondola.completed) {
          gondolaCabin.position.set(gameplay.gondola.endPos.x, gameplay.gondola.endPos.y, gameplay.gondola.endPos.z);
        } else {
          gondolaCabin.position.set(gameplay.gondola.startPos.x, gameplay.gondola.startPos.y, gameplay.gondola.startPos.z);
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
        clockDisc.rotation.y = Math.sin(animTime * 0.5) * 0.02;
      }

      // Sync PB Translucent Ghost
      if (ghostSample) {
        ghostRoot.setEnabled(true);
        ghostRoot.position.set(ghostSample.x, ghostSample.y, ghostSample.z);
        ghostRoot.rotation.y = ghostSample.yaw;
        ghostBody.scaling.y = ghostSample.crouched ? 0.65 : 1.0;
      } else {
        ghostRoot.setEnabled(false);
      }

      // Sync Director 32-node articulated rig
      directorRig.update(director, cam.position, dt);
    },
  };
}
