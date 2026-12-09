/**
 * Le Directeur — Procedural 32-node articulated 1929 Clockwork Ringmaster rig
 * with 3 LOD levels (High / Medium / Low), proper shoulder/elbow/hip/knee joint pivots,
 * glowing lantern optics, clockwork chest core, cosmetic conductor baton, and velocity-driven stride.
 */

import { type Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { type Mesh } from '@babylonjs/core/Meshes/mesh';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { DIRECTOR_OUTFITS, type DirectorOutfitId } from '../core/settings';
import { type DirectorState } from '../gameplay/director';

const BONE_NAMES: readonly string[] = [
  'root', 'pelvis', 'spine_1', 'spine_2', 'spine_3', 'neck', 'head', 'jaw',
  'hat_brim', 'hat_crown', 'eye_l', 'eye_r', 'clavicle_l', 'upper_arm_l', 'forearm_l', 'hand_l',
  'clavicle_r', 'upper_arm_r', 'forearm_r', 'hand_r', 'baton_hilt', 'baton_tip', 'hip_l', 'thigh_l',
  'shin_l', 'foot_l', 'hip_r', 'thigh_r', 'shin_r', 'foot_r', 'coattail_l', 'coattail_r',
];

export class DirectorVisualRig {
  readonly root: TransformNode;
  readonly bones = new Map<string, TransformNode>();
  readonly boneCount = BONE_NAMES.length; // 32 articulated rig nodes preserved!

  private readonly coatMat: StandardMaterial;
  private readonly trimMat: StandardMaterial;
  private readonly brassMat: StandardMaterial;
  private readonly maskMat: StandardMaterial;
  private readonly eyeMat: StandardMaterial;
  private readonly highMeshes: Mesh[] = [];
  private readonly medMeshes: Mesh[] = [];
  private readonly lowMeshes: Mesh[] = [];
  private currentLod: 0 | 1 | 2 = 0;
  private walkPhase = 0;
  private idleTime = 0;
  private strideBlend = 0;

  constructor(scene: Scene, outfitId: DirectorOutfitId = 'classic') {
    this.root = new TransformNode('director_root', scene);
    this.bones.set('root', this.root);

    this.coatMat = new StandardMaterial('dir_coat', scene);
    this.coatMat.maxSimultaneousLights = 6;
    this.trimMat = new StandardMaterial('dir_trim', scene);
    this.trimMat.maxSimultaneousLights = 6;
    this.brassMat = new StandardMaterial('dir_brass', scene);
    this.brassMat.diffuseColor = new Color3(0.76, 0.58, 0.26);
    this.brassMat.specularColor = new Color3(0.85, 0.7, 0.35);
    this.brassMat.specularPower = 56;
    this.brassMat.maxSimultaneousLights = 6;

    this.maskMat = new StandardMaterial('dir_mask', scene);
    this.maskMat.diffuseColor = new Color3(0.78, 0.74, 0.68);
    this.maskMat.specularColor = new Color3(0.4, 0.38, 0.35);
    this.maskMat.specularPower = 42;
    this.maskMat.maxSimultaneousLights = 6;

    this.eyeMat = new StandardMaterial('dir_eye', scene);
    this.eyeMat.disableLighting = true;
    this.applyOutfit(outfitId);

    const node = (name: string, parent: string, x: number, y: number, z: number): TransformNode => {
      const n = new TransformNode(`dir_bone_${name}`, scene);
      n.parent = this.bones.get(parent) ?? this.root;
      n.position.set(x, y, z);
      this.bones.set(name, n);
      return n;
    };

    // 32-bone hierarchy with anatomically accurate joint pivots!
    node('pelvis', 'root', 0, 0.98, 0);
    node('spine_1', 'pelvis', 0, 0.16, 0);
    node('spine_2', 'spine_1', 0, 0.24, 0);
    node('spine_3', 'spine_2', 0, 0.26, 0);
    node('neck', 'spine_3', 0, 0.16, 0);
    node('head', 'neck', 0, 0.16, 0);
    node('jaw', 'head', 0, -0.09, 0.06);
    node('hat_brim', 'head', 0, 0.15, 0);
    node('hat_crown', 'hat_brim', 0, 0.2, 0);
    node('eye_l', 'head', -0.065, 0.025, 0.135);
    node('eye_r', 'head', 0.065, 0.025, 0.135);

    // Arms pivoted directly at shoulder & elbow joints
    node('clavicle_l', 'spine_3', -0.22, 0.06, 0);
    node('upper_arm_l', 'clavicle_l', -0.08, 0, 0);
    node('forearm_l', 'upper_arm_l', 0, -0.36, 0);
    node('hand_l', 'forearm_l', 0, -0.32, 0);

    node('clavicle_r', 'spine_3', 0.22, 0.06, 0);
    node('upper_arm_r', 'clavicle_r', 0.08, 0, 0);
    node('forearm_r', 'upper_arm_r', 0, -0.36, 0);
    node('hand_r', 'forearm_r', 0, -0.32, 0);
    node('baton_hilt', 'hand_r', 0, -0.04, 0.06);
    node('baton_tip', 'baton_hilt', 0, 0, 0.56);

    // Legs pivoted directly at hip, knee & ankle joints
    node('hip_l', 'pelvis', -0.14, -0.04, 0);
    node('thigh_l', 'hip_l', 0, 0, 0);
    node('shin_l', 'thigh_l', 0, -0.46, 0);
    node('foot_l', 'shin_l', 0, -0.44, 0.05);

    node('hip_r', 'pelvis', 0.14, -0.04, 0);
    node('thigh_r', 'hip_r', 0, 0, 0);
    node('shin_r', 'thigh_r', 0, -0.46, 0);
    node('foot_r', 'shin_r', 0, -0.44, 0.05);

    node('coattail_l', 'pelvis', -0.15, -0.04, -0.14);
    node('coattail_r', 'pelvis', 0.15, -0.04, -0.14);

    const attach = (
      mesh: Mesh,
      boneName: string,
      mat: StandardMaterial,
      lod: 'all' | 'high' | 'med' | 'low',
    ): void => {
      mesh.parent = this.bones.get(boneName) ?? this.root;
      mesh.material = mat;
      mesh.isPickable = false;
      if (lod === 'high') this.highMeshes.push(mesh);
      else if (lod === 'med') this.medMeshes.push(mesh);
      else if (lod === 'low') this.lowMeshes.push(mesh);
    };

    // Tailored Ringmaster Torso (tapered waist + broad shoulders + waistcoat + glowing clockwork heart)
    const pelvisBox = MeshBuilder.CreateCylinder(
      'dir_pelvis_mesh',
      { diameterTop: 0.36, diameterBottom: 0.34, height: 0.24, tessellation: 10 },
      scene,
    );
    pelvisBox.position.y = 0.04;
    attach(pelvisBox, 'pelvis', this.coatMat, 'high');

    const chest = MeshBuilder.CreateCylinder(
      'dir_chest_h',
      { diameterTop: 0.52, diameterBottom: 0.36, height: 0.62, tessellation: 12 },
      scene,
    );
    chest.scaling.z = 0.66;
    chest.position.y = 0.08;
    attach(chest, 'spine_2', this.coatMat, 'high');

    const torsoMed = MeshBuilder.CreateBox('dir_torso_m', { width: 0.48, height: 0.72, depth: 0.28 }, scene);
    attach(torsoMed, 'spine_2', this.coatMat, 'med');

    // Crimson/Brass Waistcoat & Clockwork Core Slit
    const vest = MeshBuilder.CreateCylinder(
      'dir_vest',
      { diameterTop: 0.4, diameterBottom: 0.3, height: 0.54, tessellation: 10 },
      scene,
    );
    vest.scaling.z = 0.74;
    vest.position.set(0, 0.06, 0.025);
    attach(vest, 'spine_2', this.trimMat, 'high');

    const coreGlow = MeshBuilder.CreateCylinder(
      'dir_clockwork_core',
      { diameter: 0.11, height: 0.05, tessellation: 10 },
      scene,
    );
    coreGlow.rotation.x = Math.PI / 2;
    coreGlow.position.set(0, 0.14, 0.16);
    attach(coreGlow, 'spine_2', this.eyeMat, 'high');

    const collar = MeshBuilder.CreateCylinder(
      'dir_collar',
      { diameterTop: 0.24, diameterBottom: 0.3, height: 0.12, tessellation: 10 },
      scene,
    );
    attach(collar, 'neck', this.trimMat, 'high');

    // Porcelain Automaton Mask Head + Articulated Jaw + Silk Top Hat
    const cranium = MeshBuilder.CreateSphere('dir_head_h', { diameter: 0.29, segments: 12 }, scene);
    cranium.scaling.y = 1.12;
    attach(cranium, 'head', this.coatMat, 'high');

    const faceMask = MeshBuilder.CreateSphere('dir_face_mask', { diameter: 0.27, segments: 10 }, scene);
    faceMask.scaling.set(0.92, 1.05, 0.65);
    faceMask.position.set(0, 0, 0.055);
    attach(faceMask, 'head', this.maskMat, 'high');

    const jawMesh = MeshBuilder.CreateBox('dir_jaw_mesh', { width: 0.13, height: 0.08, depth: 0.12 }, scene);
    attach(jawMesh, 'jaw', this.brassMat, 'high');

    const headM = MeshBuilder.CreateSphere('dir_head_m', { diameter: 0.3, segments: 8 }, scene);
    attach(headM, 'head', this.coatMat, 'med');

    const brim = MeshBuilder.CreateCylinder(
      'dir_brim',
      { diameter: 0.54, height: 0.035, tessellation: 16 },
      scene,
    );
    attach(brim, 'hat_brim', this.coatMat, 'high');
    const crown = MeshBuilder.CreateCylinder(
      'dir_crown',
      { diameterTop: 0.38, diameterBottom: 0.31, height: 0.38, tessellation: 16 },
      scene,
    );
    attach(crown, 'hat_crown', this.coatMat, 'high');
    const hatBand = MeshBuilder.CreateCylinder(
      'dir_hatband',
      { diameter: 0.33, height: 0.065, tessellation: 16 },
      scene,
    );
    hatBand.position.y = -0.13;
    attach(hatBand, 'hat_crown', this.trimMat, 'high');

    // Glowing lantern optics (all LODs)
    const eyeL = MeshBuilder.CreateSphere('dir_eye_l', { diameter: 0.062, segments: 8 }, scene);
    attach(eyeL, 'eye_l', this.eyeMat, 'all');
    const eyeR = MeshBuilder.CreateSphere('dir_eye_r', { diameter: 0.062, segments: 8 }, scene);
    attach(eyeR, 'eye_r', this.eyeMat, 'all');

    // Properly offset limbs + brass joint spheres so limbs pivot cleanly at shoulders, elbows, hips, and knees!
    for (const side of ['l', 'r'] as const) {
      const ep = MeshBuilder.CreateSphere(`dir_ep_${side}`, { diameter: 0.17, segments: 8 }, scene);
      attach(ep, `upper_arm_${side}`, this.brassMat, 'high');

      const ua = MeshBuilder.CreateCylinder(
        `dir_ua_${side}`,
        { diameterTop: 0.13, diameterBottom: 0.11, height: 0.36, tessellation: 8 },
        scene,
      );
      ua.position.y = -0.18;
      attach(ua, `upper_arm_${side}`, this.coatMat, 'high');

      const elbow = MeshBuilder.CreateSphere(`dir_elb_${side}`, { diameter: 0.115, segments: 6 }, scene);
      attach(elbow, `forearm_${side}`, this.brassMat, 'high');

      const fa = MeshBuilder.CreateCylinder(
        `dir_fa_${side}`,
        { diameterTop: 0.11, diameterBottom: 0.09, height: 0.32, tessellation: 8 },
        scene,
      );
      fa.position.y = -0.16;
      attach(fa, `forearm_${side}`, this.coatMat, 'high');

      const glove = MeshBuilder.CreateSphere(`dir_hand_${side}`, { diameter: 0.11, segments: 6 }, scene);
      attach(glove, `hand_${side}`, this.maskMat, 'high');

      const th = MeshBuilder.CreateCylinder(
        `dir_th_${side}`,
        { diameterTop: 0.16, diameterBottom: 0.13, height: 0.46, tessellation: 8 },
        scene,
      );
      th.position.y = -0.23;
      attach(th, `thigh_${side}`, this.coatMat, 'high');

      const knee = MeshBuilder.CreateSphere(`dir_knee_${side}`, { diameter: 0.135, segments: 6 }, scene);
      attach(knee, `shin_${side}`, this.brassMat, 'high');

      const sh = MeshBuilder.CreateCylinder(
        `dir_sh_${side}`,
        { diameterTop: 0.125, diameterBottom: 0.095, height: 0.44, tessellation: 8 },
        scene,
      );
      sh.position.y = -0.22;
      attach(sh, `shin_${side}`, this.coatMat, 'high');

      const boot = MeshBuilder.CreateBox(
        `dir_boot_${side}`,
        { width: 0.12, height: 0.09, depth: 0.24 },
        scene,
      );
      boot.position.set(0, -0.02, 0.04);
      attach(boot, `foot_${side}`, this.coatMat, 'high');

      const ct = MeshBuilder.CreateBox(
        `dir_ct_${side}`,
        { width: 0.17, height: 0.62, depth: 0.045 },
        scene,
      );
      ct.position.y = -0.31;
      attach(ct, `coattail_${side}`, this.coatMat, 'high');

      // Medium LOD limbs (also properly top-pivoted!)
      const legM = MeshBuilder.CreateBox(`dir_leg_m_${side}`, { width: 0.15, height: 0.9, depth: 0.15 }, scene);
      legM.position.y = -0.45;
      attach(legM, `thigh_${side}`, this.coatMat, 'med');
      const armM = MeshBuilder.CreateBox(`dir_arm_m_${side}`, { width: 0.12, height: 0.68, depth: 0.12 }, scene);
      armM.position.y = -0.34;
      attach(armM, `upper_arm_${side}`, this.coatMat, 'med');
    }

    // Ornate Conductor Baton
    const hilt = MeshBuilder.CreateCylinder('dir_baton_hilt', { diameter: 0.055, height: 0.12, tessellation: 8 }, scene);
    hilt.rotation.x = Math.PI * 0.5;
    attach(hilt, 'baton_hilt', this.brassMat, 'high');

    const baton = MeshBuilder.CreateCylinder(
      'dir_baton',
      { diameterTop: 0.018, diameterBottom: 0.034, height: 0.56, tessellation: 8 },
      scene,
    );
    baton.rotation.x = Math.PI * 0.5;
    baton.position.z = 0.28;
    attach(baton, 'baton_hilt', this.trimMat, 'high');

    const batonTip = MeshBuilder.CreateSphere('dir_baton_tip', { diameter: 0.065, segments: 8 }, scene);
    attach(batonTip, 'baton_tip', this.eyeMat, 'high');

    // Low LOD silhouette
    const lowBody = MeshBuilder.CreateBox('dir_low_body', { width: 0.54, height: 2.08, depth: 0.32 }, scene);
    lowBody.position.y = 1.04;
    attach(lowBody, 'root', this.coatMat, 'low');
    const lowHat = MeshBuilder.CreateCylinder('dir_low_hat', { diameter: 0.38, height: 0.38, tessellation: 8 }, scene);
    lowHat.position.y = 2.28;
    attach(lowHat, 'root', this.trimMat, 'low');

    this.setLod(0);
  }

  applyOutfit(outfitId: DirectorOutfitId): void {
    const spec = DIRECTOR_OUTFITS.find((o) => o.id === outfitId) ?? DIRECTOR_OUTFITS[0];
    this.coatMat.diffuseColor = new Color3(spec.coatRgb[0], spec.coatRgb[1], spec.coatRgb[2]);
    this.coatMat.specularColor = new Color3(0.22, 0.22, 0.26);
    this.coatMat.specularPower = 36;
    this.trimMat.diffuseColor = new Color3(spec.trimRgb[0], spec.trimRgb[1], spec.trimRgb[2]);
    this.trimMat.emissiveColor = new Color3(
      spec.trimRgb[0] * 0.22,
      spec.trimRgb[1] * 0.22,
      spec.trimRgb[2] * 0.22,
    );
    this.eyeMat.emissiveColor = new Color3(spec.eyeRgb[0], spec.eyeRgb[1], spec.eyeRgb[2]);
  }

  private setLod(level: 0 | 1 | 2): void {
    this.currentLod = level;
    for (const m of this.highMeshes) m.setEnabled(level === 0);
    for (const m of this.medMeshes) m.setEnabled(level === 1);
    for (const m of this.lowMeshes) m.setEnabled(level === 2);
  }

  update(state: DirectorState, cameraPos: Vector3, dt: number): void {
    const visible = state.aiState !== 'disabled';
    this.root.setEnabled(visible);
    if (!visible) return;

    this.root.position.set(state.pos.x, state.pos.y, state.pos.z);
    this.root.rotation.y = state.yaw;

    const d = Vector3.Distance(this.root.position, cameraPos);
    const desiredLod: 0 | 1 | 2 = d < 22 ? 0 : d < 42 ? 1 : 2;
    if (desiredLod !== this.currentLod) {
      this.setLod(desiredLod);
    }

    this.idleTime += dt;

    // Velocity-driven gait animation (zero moonwalking when stationary!)
    const speed = state.currentSpeed ?? 0;
    const movingTarget = speed > 0.08 ? Math.min(1.25, speed / 4.2) : 0;
    this.strideBlend += (movingTarget - this.strideBlend) * Math.min(1, dt * 10);

    if (speed > 0.04) {
      this.walkPhase += dt * (1.85 * speed);
    }

    const sL = Math.sin(this.walkPhase);
    const cL = Math.cos(this.walkPhase);
    const amp = (state.aiState === 'chase' ? 0.68 : 0.48) * this.strideBlend;

    const pelvis = this.bones.get('pelvis');
    const thighL = this.bones.get('thigh_l');
    const thighR = this.bones.get('thigh_r');
    const shinL = this.bones.get('shin_l');
    const shinR = this.bones.get('shin_r');
    const armL = this.bones.get('upper_arm_l');
    const armR = this.bones.get('upper_arm_r');
    const forearmL = this.bones.get('forearm_l');
    const forearmR = this.bones.get('forearm_r');
    const spine = this.bones.get('spine_1');
    const head = this.bones.get('head');
    const jaw = this.bones.get('jaw');
    const tailL = this.bones.get('coattail_l');
    const tailR = this.bones.get('coattail_r');

    // Double-frequency vertical gait bob + subtle clockwork breathing
    if (pelvis) {
      const bob = Math.abs(Math.cos(this.walkPhase)) * 0.045 * this.strideBlend;
      const breath = Math.sin(this.idleTime * 2.2) * 0.008;
      pelvis.position.y = 0.98 + bob + breath;
      pelvis.rotation.z = sL * 0.035 * this.strideBlend;
    }

    // Thighs swing opposite; shins bend naturally backward at the knee during leg lift!
    if (thighL) thighL.rotation.x = -sL * amp;
    if (thighR) thighR.rotation.x = sL * amp;
    if (shinL) shinL.rotation.x = Math.max(0, cL) * 0.62 * this.strideBlend;
    if (shinR) shinR.rotation.x = Math.max(0, -cL) * 0.62 * this.strideBlend;

    // Arms & bent elbows + raised menacing baton during chase
    if (armL) armL.rotation.x = sL * amp * 0.78;
    if (forearmL) forearmL.rotation.x = -0.24 - Math.max(0, -sL) * 0.25 * this.strideBlend;

    if (armR) {
      armR.rotation.x =
        state.aiState === 'chase'
          ? -0.95 + sL * 0.28 * this.strideBlend
          : -sL * amp * 0.72 - 0.15;
    }
    if (forearmR) {
      forearmR.rotation.x =
        state.aiState === 'chase'
          ? -0.45 + Math.sin(this.idleTime * 7) * 0.12
          : -0.35 + Math.sin(this.idleTime * 2.4) * 0.06;
    }

    if (spine) {
      spine.rotation.x = state.aiState === 'chase' ? 0.2 : 0.05 + Math.sin(this.idleTime * 2.2) * 0.02;
      spine.rotation.y = -sL * 0.07 * this.strideBlend;
    }

    if (head) {
      const scan =
        state.aiState === 'search' || (state.aiState === 'investigate' && this.strideBlend < 0.2)
          ? Math.sin(this.idleTime * 2.5) * 0.58
          : Math.sin(this.idleTime * 1.1) * 0.1;
      head.rotation.y = scan;
      head.rotation.z = Math.sin(this.idleTime * 1.7) * 0.04;
    }

    if (jaw) {
      jaw.position.y =
        state.aiState === 'chase'
          ? -0.105 - Math.abs(Math.sin(this.idleTime * 8)) * 0.02
          : -0.09;
    }

    // Coattails flare backward with speed and flutter
    const flare = 0.12 + this.strideBlend * 0.34;
    if (tailL) tailL.rotation.x = flare + Math.sin(this.idleTime * 5 + 0.5) * 0.06;
    if (tailR) tailR.rotation.x = flare + Math.sin(this.idleTime * 5 + 1.4) * 0.06;
  }

  getLodLevel(): 0 | 1 | 2 {
    return this.currentLod;
  }
}
