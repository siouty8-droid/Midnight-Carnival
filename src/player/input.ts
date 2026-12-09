/**
 * First-person keyboard & mouse input handler owned by `src/core`:
 * - Uses physical `KeyboardEvent.code` so AZERTY & QWERTY work identically
 * - Supports Pointer Lock + click-drag fallback + arrow-key look fallback
 * - Detects focus/pointer-lock loss for automatic pause
 * - Zero listener duplication on restart!
 */

import { type ActionName, type GameSettings } from '../core/settings';
import { type MoveInput } from '../physics/capsule';

export interface InputCallbacks {
  onActionPress: (action: ActionName) => void;
  onWheelCycle: (delta: number) => void;
  onManualInputDuringAutopilot: () => void;
  onPointerLockLost: () => void;
  onWindowBlur: () => void;
  onKeyCaptureForRemap?: (code: string) => boolean;
}

export class InputController {
  private readonly canvas: HTMLCanvasElement;
  private settings: GameSettings;
  private readonly callbacks: InputCallbacks;

  private readonly keysDown = new Set<string>();
  private skipHoldStartMs: number | null = null;
  private draggingLook = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private pendingLookX = 0;
  private pendingLookY = 0;
  pointerLocked = false;
  enabled = false;
  modalOpen = false;

  // Bound listener references so we can cleanly dispose if ever needed
  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onMouseDownBound: (e: MouseEvent) => void;
  private readonly onMouseUpBound: () => void;
  private readonly onMouseMoveBound: (e: MouseEvent) => void;
  private readonly onWheelBound: (e: WheelEvent) => void;
  private readonly onPointerLockChangeBound: () => void;
  private readonly onBlurBound: () => void;

  constructor(canvas: HTMLCanvasElement, settings: GameSettings, callbacks: InputCallbacks) {
    this.canvas = canvas;
    this.settings = settings;
    this.callbacks = callbacks;

    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onKeyUpBound = (e) => this.handleKeyUp(e);
    this.onMouseDownBound = (e) => this.handleMouseDown(e);
    this.onMouseUpBound = () => {
      this.draggingLook = false;
    };
    this.onMouseMoveBound = (e) => this.handleMouseMove(e);
    this.onWheelBound = (e) => this.handleWheel(e);
    this.onPointerLockChangeBound = () => this.handlePointerLockChange();
    this.onBlurBound = () => this.handleBlur();

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    this.canvas.addEventListener('mousedown', this.onMouseDownBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    window.addEventListener('wheel', this.onWheelBound, { passive: true });
    document.addEventListener('pointerlockchange', this.onPointerLockChangeBound);
    window.addEventListener('blur', this.onBlurBound);
  }

  updateSettings(settings: GameSettings): void {
    this.settings = settings;
  }

  clearKeys(): void {
    this.keysDown.clear();
    this.skipHoldStartMs = null;
    this.draggingLook = false;
    this.pendingLookX = 0;
    this.pendingLookY = 0;
  }

  requestPointerLock(): void {
    try {
      if (document.pointerLockElement !== this.canvas && this.canvas.requestPointerLock) {
        const res = this.canvas.requestPointerLock() as unknown;
        if (res && typeof (res as Promise<void>).catch === 'function') {
          (res as Promise<void>).catch(() => {
            // Browser refused pointer lock: drag & arrow keys remain available!
          });
        }
      }
    } catch {
      // Fallback look remains active
    }
  }

  exitPointerLock(): void {
    try {
      if (document.pointerLockElement && document.exitPointerLock) {
        document.exitPointerLock();
      }
    } catch {
      // ignore
    }
  }

  isActionHeld(action: ActionName): boolean {
    const code = this.settings.keybinds[action];
    if (action === 'journal' && this.keysDown.has('Tab')) return true;
    return this.keysDown.has(code);
  }

  isSkipCinemaHeld(): boolean {
    return this.keysDown.has('Space') || this.keysDown.has('Escape');
  }

  getSkipCinemaHeldSec(): number {
    if (this.skipHoldStartMs === null || !this.isSkipCinemaHeld()) return 0;
    return Math.max(0, (performance.now() - this.skipHoldStartMs) / 1000);
  }

  sampleMoveInput(): MoveInput {
    if (!this.enabled || this.modalOpen) {
      return { forward: 0, strafe: 0, sprint: false, crouch: false, jump: false };
    }
    const forward = (this.isActionHeld('forward') ? 1 : 0) - (this.isActionHeld('backward') ? 1 : 0);
    const strafe = (this.isActionHeld('right') ? 1 : 0) - (this.isActionHeld('left') ? 1 : 0);
    return {
      forward,
      strafe,
      sprint: this.isActionHeld('sprint'),
      crouch: this.isActionHeld('crouch'),
      jump: this.isActionHeld('jump'),
    };
  }

  consumeLookDelta(dt: number): { dYaw: number; dPitch: number } {
    if (!this.enabled || this.modalOpen) {
      this.pendingLookX = 0;
      this.pendingLookY = 0;
      return { dYaw: 0, dPitch: 0 };
    }

    const sens = 0.0022 * this.settings.sensitivity;
    const inv = this.settings.invertY ? -1 : 1;

    let dYaw = this.pendingLookX * sens;
    let dPitch = this.pendingLookY * sens * inv;
    this.pendingLookX = 0;
    this.pendingLookY = 0;

    // Arrow key fallback look
    const arrowSpeed = 1.9 * this.settings.sensitivity;
    if (this.keysDown.has('ArrowLeft')) dYaw -= arrowSpeed * dt;
    if (this.keysDown.has('ArrowRight')) dYaw += arrowSpeed * dt;
    if (this.keysDown.has('ArrowUp')) dPitch -= arrowSpeed * 0.75 * dt * inv;
    if (this.keysDown.has('ArrowDown')) dPitch += arrowSpeed * 0.75 * dt * inv;

    return { dYaw, dPitch };
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.callbacks.onKeyCaptureForRemap && this.callbacks.onKeyCaptureForRemap(e.code)) {
      e.preventDefault();
      return;
    }

    // Ignore typing inside input fields (seed box, import textarea, etc.)
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      if (e.code === 'Escape') {
        (e.target as HTMLElement).blur();
      }
      return;
    }

    const firstPress = !this.keysDown.has(e.code);
    this.keysDown.add(e.code);
    if ((e.code === 'Space' || e.code === 'Escape') && this.skipHoldStartMs === null) {
      this.skipHoldStartMs = performance.now();
    }

    if (e.code === 'Tab' && this.enabled) {
      e.preventDefault();
    }
    if (e.code === 'Space' && this.enabled && !this.modalOpen) {
      e.preventDefault();
    }

    if (!firstPress) return;

    // Match physical keybinds
    const binds = this.settings.keybinds;
    if (e.code === 'Tab' && this.enabled) {
      this.callbacks.onActionPress('journal');
      return;
    }

    for (const action of Object.keys(binds) as ActionName[]) {
      if (binds[action] === e.code) {
        if (
          action === 'forward' ||
          action === 'backward' ||
          action === 'left' ||
          action === 'right' ||
          action === 'interact' ||
          action === 'jump'
        ) {
          this.callbacks.onManualInputDuringAutopilot();
        }
        this.callbacks.onActionPress(action);
        return;
      }
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keysDown.delete(e.code);
    if (!this.isSkipCinemaHeld()) {
      this.skipHoldStartMs = null;
    }
  }

  private handleMouseDown(e: MouseEvent): void {
    if (!this.enabled || this.modalOpen) return;
    if (e.button === 0) {
      this.draggingLook = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.requestPointerLock();
    }
  }

  private handleMouseMove(e: MouseEvent): void {
    if (!this.enabled || this.modalOpen) return;
    if (this.pointerLocked) {
      this.pendingLookX += e.movementX;
      this.pendingLookY += e.movementY;
    } else if (this.draggingLook) {
      this.pendingLookX += e.clientX - this.lastMouseX;
      this.pendingLookY += e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    }
  }

  private handleWheel(e: WheelEvent): void {
    if (!this.enabled || this.modalOpen) return;
    if (Math.abs(e.deltaY) > 4) {
      this.callbacks.onWheelCycle(e.deltaY > 0 ? 1 : -1);
    }
  }

  private handlePointerLockChange(): void {
    const nowLocked = document.pointerLockElement === this.canvas;
    const wasLocked = this.pointerLocked;
    this.pointerLocked = nowLocked;
    if (wasLocked && !nowLocked && this.enabled && !this.modalOpen) {
      this.callbacks.onPointerLockLost();
    }
  }

  private handleBlur(): void {
    this.clearKeys();
    if (this.enabled && !this.modalOpen) {
      this.callbacks.onWindowBlur();
    }
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    this.canvas.removeEventListener('mousedown', this.onMouseDownBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    window.removeEventListener('wheel', this.onWheelBound);
    document.removeEventListener('pointerlockchange', this.onPointerLockChangeBound);
    window.removeEventListener('blur', this.onBlurBound);
  }
}
