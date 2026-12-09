/**
 * Le Directeur — Procedural 32-node articulated rig with 3 LOD levels (High / Medium / Low),
 * glowing lantern optics, cosmetic conductor baton (Lot 06), and 3 switchable outfits.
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
  readonly boneCount = BONE_NAMES.length; // 32 articulated rig nodes!

  private readonly coatMat: StandardMaterial;
  private readonly trimMat: StandardMaterial;
  private readonly eyeMat: StandardMaterial;
  private readonly highMeshes: Mesh[] = [];
  private readonly medMeshes: Mesh[] = [];
  private readonly lowMeshes: Mesh[] = [];
  private currentLod: 0 | 1 | 2 = 0;
  private walkPhase = 0;

  constructor(scene: Scene, outfitId: DirectorOutfitId = 'classic') {
    this.root = new TransformNode('director_root', scene);
    this.bones.set('root', this.root);

    this.coatMat = new StandardMaterial('dir_coat', scene);
    this.trimMat = new StandardMaterial('dir_trim', scene);
    this.eyeMat = new StandardMaterial('dir_eye', scene);
    this.eyeMat.disableLighting = true;
    this.applyOutfit(outfitId);

    // Build 32-node articulated hierarchy
    const node = (name: string, parent: string, x: number, y: number, z: number): TransformNode => {
      const n = new TransformNode(`dir_bone_${name}`, scene);
      n.parent = this.bones.get(parent) ?? this.root;
      n.position.set(x, y, z);
      this.bones.set(name, n);
      return n;
    };

    node('pelvis', 'root', 0, 1.05, 0);
    node('spine_1', 'pelvis', 0, 0.22, 0);
    node('spine_2', 'spine_1', 0, 0.24, 0);
    node('spine_3', 'spine_2', 0, 0.24, 0);
    node('neck', 'spine_3', 0, 0.16, 0);
    node('head', 'neck', 0, 0.18, 0);
    node('jaw', 'head', 0, -0.08, 0.08);
    node('hat_brim', 'head', 0, 0.16, 0);
    node('hat_crown', 'hat_brim', 0, 0.18, 0);
    node('eye_l', 'head', -0.07, 0.03, 0.13);
    node('eye_r', 'head', 0.07, 0.03, 0.13);

    node('clavicle_l', 'spine_3', -0.26, 0.06, 0);
    node('upper_arm_l', 'clavicle_l', -0.08, -0.22, 0);
    node('forearm_l', 'upper_arm_l', 0, -0.34, 0.04);
    node('hand_l', 'forearm_l', 0, -0.24, 0.04);

    node('clavicle_r', 'spine_3', 0.26, 0.06, 0);
    node('upper_arm_r', 'clavicle_r', 0.08, -0.22, 0);
    node('forearm_r', 'upper_arm_r', 0, -0.34, 0.08);
    node('hand_r', 'forearm_r', 0, -0.24, 0.06);
    node('baton_hilt', 'hand_r', 0, -0.04, 0.12);
    node('baton_tip', 'baton_hilt', 0, 0, 0.56);

    node('hip_l', 'pelvis', -0.15, -0.05, 0);
    node('thigh_l', 'hip_l', 0, -0.26, 0);
    node('shin_l', 'thigh_l', 0, -0.44, 0);
    node('foot_l', 'shin_l', 0, -0.26, 0.06);

    node('hip_r', 'pelvis', 0.15, -0.05, 0);
    node('thigh_r', 'hip_r', 0, -0.26, 0);
    node('shin_r', 'thigh_r', 0, -0.44, 0);
    node('foot_r', 'shin_r', 0, -0.26, 0.06);

    node('coattail_l', 'pelvis', -0.16, -0.25, -0.16);
    node('coattail_r', 'pelvis', 0.16, -0.25, -0.16);

    // Helper to attach mesh to bone & LOD bucket
    const attach = (mesh: Mesh, boneName: string, mat: StandardMaterial, lod: 'all' | 'high' | 'med' | 'low'): void => {
      mesh.parent = this.bones.get(boneName) ?? this.root;
      mesh.material = mat;
      mesh.isPickable = false;
      if (lod === 'high') this.highMeshes.push(mesh);
      else if (lod === 'med') this.medMeshes.push(mesh);
      else if (lod === 'low') this.lowMeshes.push(mesh);
    };

    // Shared silhouette core (always visible at LOD0 & LOD1)
    const torso = MeshBuilder.CreateBox('dir_torso', { width: 0.52, height: 0.72, depth: 0.3 }, scene);
    attach(torso, 'spine_2', this.coatMat, 'high');
    const torsoMed = MeshBuilder.CreateBox('dir_torso_m', { width: 0.5, height: 0.72, depth: 0.28 }, scene);
    attach(torsoMed, 'spine_2', this.coatMat, 'med');

    // High detail lapels, head, top hat, articulated limbs, coattails, cosmetic baton
    const lapel = MeshBuilder.CreateBox('dir_lapel', { width: 0.22, height: 0.56, depth: 0.32 }, scene);
    attach(lapel, 'spine_2', this.trimMat, 'high');

    const head = MeshBuilder.CreateSphere('dir_head_h', { diameter: 0.32, segments: 12 }, scene);
    attach(head, 'head', this.coatMat, 'high');
    const headM = MeshBuilder.CreateSphere('dir_head_m', { diameter: 0.32, segments: 6 }, scene);
    attach(headM, 'head', this.coatMat, 'med');

    const brim = MeshBuilder.CreateCylinder('dir_brim', { diameter: 0.54, height: 0.04, tessellation: 14 }, scene);
    attach(brim, 'hat_brim', this.coatMat, 'high');
    const crown = MeshBuilder.CreateCylinder('dir_crown', { diameterTop: 0.36, diameterBottom: 0.3, height: 0.34, tessellation: 14 }, scene);
    attach(crown, 'hat_crown', this.coatMat, 'high');
    const hatBand = MeshBuilder.CreateCylinder('dir_hatband', { diameter: 0.33, height: 0.06, tessellation: 14 }, scene);
    hatBand.position.y = -0.11;
    attach(hatBand, 'hat_crown', this.trimMat, 'high');

    // Glowing lantern eyes (visible at all LODs!)
    const eyeL = MeshBuilder.CreateSphere('dir_eye_l', { diameter: 0.065, segments: 6 }, scene);
    attach(eyeL, 'eye_l', this.eyeMat, 'all');
    const eyeR = MeshBuilder.CreateSphere('dir_eye_r', { diameter: 0.065, segments: 6 }, scene);
    attach(eyeR, 'eye_r', this.eyeMat, 'all');

    // Limbs (High + Med)
    for (const side of ['l', 'r'] as const) {
      const ua = MeshBuilder.CreateCylinder(`dir_ua_${side}`, { diameter: 0.13, height: 0.42, tessellation: 8 }, scene);
      attach(ua, `upper_arm_${side}`, this.coatMat, 'high');
      const fa = MeshBuilder.CreateCylinder(`dir_fa_${side}`, { diameter: 0.11, height: 0.36, tessellation: 8 }, scene);
      attach(fa, `forearm_${side}`, this.coatMat, 'high');
      const th = MeshBuilder.CreateCylinder(`dir_th_${side}`, { diameter: 0.16, height: 0.48, tessellation: 8 }, scene);
      attach(th, `thigh_${side}`, this.coatMat, 'high');
      const sh = MeshBuilder.CreateCylinder(`dir_sh_${side}`, { diameter: 0.13, height: 0.46, tessellation: 8 }, scene);
      attach(sh, `shin_${side}`, this.coatMat, 'high');
      const ct = MeshBuilder.CreateBox(`dir_ct_${side}`, { width: 0.18, height: 0.56, depth: 0.06 }, scene);
      attach(ct, `coattail_${side}`, this.coatMat, 'high');

      const legM = MeshBuilder.CreateBox(`dir_leg_m_${side}`, { width: 0.16, height: 0.96, depth: 0.16 }, scene);
      legM.position.y = -0.22;
      attach(legM, `thigh_${side}`, this.coatMat, 'med');
      const armM = MeshBuilder.CreateBox(`dir_arm_m_${side}`, { width: 0.13, height: 0.72, depth: 0.13 }, scene);
      armM.position.y = -0.15;
      attach(armM, `upper_arm_${side}`, this.coatMat, 'med');
    }

    // Cosmetic conductor baton (Lot 06)
    const baton = MeshBuilder.CreateCylinder('dir_baton', { diameter: 0.032, height: 0.62, tessellation: 8 }, scene);
    baton.rotation.x = Math.PI * 0.42;
    baton.position.z = 0.24;
    attach(baton, 'baton_hilt', this.trimMat, 'high');
    const batonTip = MeshBuilder.CreateSphere('dir_baton_tip', { diameter: 0.06, segments: 6 }, scene);
    attach(batonTip, 'baton_tip', this.eyeMat, 'high');

    // Low LOD silhouette (minimal triangles for distant viewing)
    const lowBody = MeshBuilder.CreateBox('dir_low_body', { width: 0.58, height: 2.15, depth: 0.34 }, scene);
    lowBody.position.y = 1.1;
    attach(lowBody, 'root', this.coatMat, 'low');
    const lowHat = MeshBuilder.CreateBox('dir_low_hat', { width: 0.42, height: 0.36, depth: 0.42 }, scene);
    lowHat.position.y = 2.34;
    attach(lowHat, 'root', this.trimMat, 'low');

    this.setLod(0);
  }

  applyOutfit(outfitId: DirectorOutfitId): void {
    const spec = DIRECTOR_OUTFITS.find((o) => o.id === outfitId) ?? DIRECTOR_OUTFITS[0];
    this.coatMat.diffuseColor = new Color3(spec.coatRgb[0], spec.coatRgb[1], spec.coatRgb[2]);
    this.coatMat.specularColor = new Color3(0.15, 0.15, 0.18);
    this.trimMat.diffuseColor = new Color3(spec.trimRgb[0], spec.trimRgb[1], spec.trimRgb[2]);
    this.trimMat.emissiveColor = new Color3(spec.trimRgb[0] * 0.25, spec.trimRgb[1] * 0.25, spec.trimRgb[2] * 0.25);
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

    // Distance-based 3-tier LOD selection
    const d = Vector3.Distance(this.root.position, cameraPos);
    const desiredLod: 0 | 1 | 2 = d < 20 ? 0 : d < 38 ? 1 : 2;
    if (desiredLod !== this.currentLod) {
      this.setLod(desiredLod);
    }

    // Procedural mechanical walk animation across the 32-node rig
    const pace = state.aiState === 'chase' ? 9.5 : state.aiState === 'patrol' ? 5.2 : 6.8;
    this.walkPhase += dt * pace;
    const swing = Math.sin(this.walkPhase) * (state.aiState === 'chase' ? 0.65 : 0.4);

    const thighL = this.bones.get('thigh_l');
    const thighR = this.bones.get('thigh_r');
    const armL = this.bones.get('upper_arm_l');
    const armR = this.bones.get('upper_arm_r');
    const spine = this.bones.get('spine_1');
    const head = this.bones.get('head');

    if (thighL) thighL.rotation.x = swing;
    if (thighR) thighR.rotation.x = -swing;
    if (armL) armL.rotation.x = -swing * 0.8;
    if (armR) armR.rotation.x = state.aiState === 'chase' ? -0.9 + swing * 0.35 : swing * 0.7;
    if (spine) spine.rotation.x = state.aiState === 'chase' ? 0.22 : 0.05;
    if (head) {
      head.rotation.y =
        state.aiState === 'search' ? Math.sin(this.walkPhase * 0.45) * 0.55 : 0;
    }
  }

  getLodLevel(): 0 | 1 | 2 {
    return this.currentLod;
  }
}
