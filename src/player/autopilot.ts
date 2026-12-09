/**
 * Pilote & fantômes — Real-physics Autopilot Controller.
 * Walks with the real player capsule (`stepCapsule`), aims at interactables,
 * executes real E / hold-E interactions and keypads for any of the 3 routes
 * (`portal`, `cyclone`, `wheel`) in `fast` (Rapide) or `demo` (Démonstration) style.
 * Manual input cancels autopilot; Escape pauses it; never records PB or XP.
 */

import { type CapsuleState, type MoveInput, stepCapsule } from '../physics/capsule';
import { type Vec3, dist3, distXZ } from '../physics/math';
import { type NavGraph } from '../physics/navgraph';
import { type PhysicsWorld } from '../physics/world';
import { type ExitRouteId } from '../gameplay/catalog';
import { type GameplayState } from '../gameplay/gameState';
import { type PlanStep, type RoutePlan, solveRouteConstructively } from '../gameplay/solver';

export type AutopilotStyle = 'fast' | 'demo';

export interface AutopilotStatus {
  active: boolean;
  route: ExitRouteId;
  style: AutopilotStyle;
  stepIndex: number;
  totalSteps: number;
  currentLabel: string;
  estimatedTimeSec: number;
  completed: boolean;
  failedReason: string | null;
}

export class AutopilotRunner {
  active = false;
  route: ExitRouteId = 'portal';
  style: AutopilotStyle = 'fast';
  plan: RoutePlan | null = null;
  stepIndex = 0;
  waypoints: Vec3[] = [];
  wpIndex = 0;
  holdElapsed = 0;
  stuckTimer = 0;
  lastProgressPos: Vec3 = { x: 0, y: 0, z: 0 };
  completed = false;
  failedReason: string | null = null;

  start(
    route: ExitRouteId,
    style: AutopilotStyle,
    gameplay: GameplayState,
    nav: NavGraph,
    capsule: CapsuleState,
  ): boolean {
    this.route = route;
    this.style = style;
    this.plan = solveRouteConstructively(gameplay.seedData, gameplay.blueprint, nav, route);
    this.stepIndex = 0;
    this.waypoints = [];
    this.wpIndex = 0;
    this.holdElapsed = 0;
    this.stuckTimer = 0;
    this.lastProgressPos = { ...capsule.pos };
    this.completed = false;
    this.failedReason = null;

    if (!this.plan.solvable || this.plan.steps.length === 0) {
      this.active = false;
      this.failedReason = this.plan.error ?? 'Plan introuvable';
      return false;
    }

    this.active = true;
    this.computeWaypointsForCurrentStep(capsule.pos, gameplay, nav);
    return true;
  }

  stop(reason?: string): void {
    this.active = false;
    if (reason) this.failedReason = reason;
  }

  getStatus(): AutopilotStatus {
    const step = this.plan?.steps[this.stepIndex];
    return {
      active: this.active,
      route: this.route,
      style: this.style,
      stepIndex: this.stepIndex,
      totalSteps: this.plan?.steps.length ?? 0,
      currentLabel: this.completed
        ? 'Évasion réussie'
        : step?.description ?? (this.failedReason ?? 'Inactif'),
      estimatedTimeSec: this.plan?.estimatedTimeSec ?? 0,
      completed: this.completed,
      failedReason: this.failedReason,
    };
  }

  private computeWaypointsForCurrentStep(
    pos: Vec3,
    gameplay: GameplayState,
    nav: NavGraph,
  ): void {
    const step = this.plan?.steps[this.stepIndex];
    if (!step) {
      this.waypoints = [];
      this.wpIndex = 0;
      return;
    }
    const canPassDoor = (id: string) => Boolean(gameplay.doorsOpen[id]);
    const res = nav.findPath(pos, step.pos, {
      canPassDoor,
      allowCrouch: true,
      canShortcut: (a, b) =>
        gameplay.physics.hasWalkableCorridor(a, b, 0.36, step.needCrouch ? 1.05 : 1.75, canPassDoor),
    });
    if (res.reachable && res.points.length > 0) {
      this.waypoints = res.points;
      this.wpIndex = res.points.length > 1 ? 1 : 0;
    } else {
      this.waypoints = [{ ...step.pos }];
      this.wpIndex = 0;
    }
  }

  /**
   * Advances one simulation frame using the real player capsule physics & real gameplay actions.
   */
  step(
    dt: number,
    capsule: CapsuleState,
    world: PhysicsWorld,
    gameplay: GameplayState,
    nav: NavGraph,
  ): void {
    if (!this.active || !this.plan) return;
    if (gameplay.escapedRoute) {
      this.completed = true;
      this.active = false;
      return;
    }

    const currentStep: PlanStep | undefined = this.plan.steps[this.stepIndex];
    if (!currentStep) {
      this.active = false;
      return;
    }

    // Waiting inside 12-second gondola transit
    if (currentStep.kind === 'wait_gondola') {
      if (gameplay.gondola.completed) {
        this.advanceStep(capsule.pos, gameplay, nav);
      }
      return;
    }

    // Compute distance to step goal
    const dGoalXZ = distXZ(capsule.pos, currentStep.pos);
    const dGoalY = Math.abs(capsule.pos.y - currentStep.pos.y);
    const arriveDist = currentStep.kind === 'walk_exit' ? 0.55 : 1.35;

    if (dGoalXZ <= arriveDist && dGoalY <= 1.2) {
      // Aim toward target and execute real interaction / hold!
      const dx = currentStep.pos.x - capsule.pos.x;
      const dz = currentStep.pos.z - capsule.pos.z;
      if (Math.hypot(dx, dz) > 0.05) {
        capsule.yaw = Math.atan2(dx, dz);
      }
      capsule.pitch = 0;

      // Stand still while interacting
      stepCapsule(
        capsule,
        { forward: 0, strafe: 0, sprint: false, crouch: false, jump: false },
        world,
        dt,
      );

      if (currentStep.kind === 'walk_exit') {
        // Keep nudging straight into exit volume
        this.advanceStep(capsule.pos, gameplay, nav);
        return;
      }

      if (currentStep.kind === 'submit_keypad' && currentStep.keypadTarget && currentStep.keypadCode) {
        const res = gameplay.submitKeypadCode(currentStep.keypadTarget, currentStep.keypadCode);
        if (res.ok) {
          this.advanceStep(capsule.pos, gameplay, nav);
        } else {
          this.stop(`Échec clavier ${currentStep.keypadTarget}: ${res.message}`);
        }
        return;
      }

      if (currentStep.kind === 'move_and_interact') {
        const neededHold = currentStep.holdDuration ?? 0;
        this.holdElapsed += dt;
        if (this.holdElapsed >= neededHold) {
          if (currentStep.targetSlot !== undefined) {
            gameplay.inventory.selectedSlot = currentStep.targetSlot;
          }
          const ok = gameplay.executeInteract(currentStep.targetId, capsule.pos);
          if (ok) {
            this.holdElapsed = 0;
            this.advanceStep(capsule.pos, gameplay, nav);
          } else {
            this.stop(`Échec interaction ${currentStep.targetId}`);
          }
        }
        return;
      }
    }

    // Otherwise navigate along waypoints using real capsule physics!
    if (this.wpIndex >= this.waypoints.length) {
      this.computeWaypointsForCurrentStep(capsule.pos, gameplay, nav);
    }

    let wp = this.waypoints[this.wpIndex] ?? currentStep.pos;
    while (this.wpIndex < this.waypoints.length - 1 && distXZ(capsule.pos, wp) < 0.65 && Math.abs(capsule.pos.y - wp.y) < 1.2) {
      this.wpIndex++;
      wp = this.waypoints[this.wpIndex];
    }

    const dx = wp.x - capsule.pos.x;
    const dz = wp.z - capsule.pos.z;
    const targetYaw = Math.atan2(dx, dz);

    // Smooth look turn in Demo mode, crisp turn in Fast mode
    if (this.style === 'demo') {
      let diff = targetYaw - capsule.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      capsule.yaw += diff * Math.min(1, dt * 8);
    } else {
      capsule.yaw = targetYaw;
    }
    capsule.pitch = 0;

    // Sprint in Fast mode when stamina > 25%, calm walk in Demo mode
    const wantsSprint = this.style === 'fast' && !capsule.exhausted && capsule.stamina > 0.25;
    const move: MoveInput = {
      forward: 1,
      strafe: 0,
      sprint: wantsSprint,
      crouch: Boolean(currentStep.needCrouch),
      jump: false,
    };

    stepCapsule(capsule, move, world, dt);

    // Anti-stuck recovery (re-query NavGraph if blocked on a corner)
    if (dist3(capsule.pos, this.lastProgressPos) > 0.35) {
      this.lastProgressPos = { ...capsule.pos };
      this.stuckTimer = 0;
    } else {
      this.stuckTimer += dt;
      if (this.stuckTimer > 1.2) {
        this.stuckTimer = 0;
        this.computeWaypointsForCurrentStep(capsule.pos, gameplay, nav);
      }
    }
  }

  private advanceStep(pos: Vec3, gameplay: GameplayState, nav: NavGraph): void {
    this.stepIndex++;
    this.holdElapsed = 0;
    this.stuckTimer = 0;
    if (!this.plan || this.stepIndex >= this.plan.steps.length) {
      this.completed = Boolean(gameplay.escapedRoute);
      if (this.completed) this.active = false;
      return;
    }
    this.computeWaypointsForCurrentStep(pos, gameplay, nav);
  }
}
