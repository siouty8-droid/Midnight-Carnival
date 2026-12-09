/**
 * Three rendering quality presets (low / medium / high), adaptive resolution scaler,
 * dynamic proximity light budget, and QA `?renderScale=...` override.
 */

import { type Engine } from '@babylonjs/core/Engines/engine';
import { type Scene } from '@babylonjs/core/scene';
import { type QualityPreset } from '../core/settings';

export interface RenderPresetProfile {
  readonly id: QualityPreset;
  readonly label: string;
  readonly baseScaling: number;
  readonly fogEnd: number;
  /** Number of closest sector PointLights dynamically active around the camera each frame. */
  readonly maxPointLights: number;
  readonly targetFrameMs: number;
}

export const RENDER_PRESETS: Record<QualityPreset, RenderPresetProfile> = {
  low: {
    id: 'low',
    label: 'Bas (Compatibilité)',
    baseScaling: 1.45,
    fogEnd: 52,
    maxPointLights: 3,
    targetFrameMs: 28,
  },
  medium: {
    id: 'medium',
    label: 'Moyen (Équilibré)',
    baseScaling: 1.1,
    fogEnd: 74,
    maxPointLights: 4,
    targetFrameMs: 22,
  },
  high: {
    id: 'high',
    label: 'Élevé (Atmosphère)',
    baseScaling: 1.0,
    fogEnd: 96,
    maxPointLights: 6,
    targetFrameMs: 18,
  },
};

export class AdaptiveResolutionController {
  private currentScaling = 1.1;
  private emaFrameMs = 16.6;
  private adjustCooldown = 0;

  applyPreset(
    engine: Engine,
    scene: Scene,
    preset: QualityPreset,
    forcedRenderScale: number | null,
    lightMode: 'night' | 'day',
    blackoutModifier: boolean,
  ): void {
    const profile = RENDER_PRESETS[preset];
    if (forcedRenderScale !== null) {
      this.currentScaling = Math.max(0.5, Math.min(12, 1 / forcedRenderScale));
    } else {
      this.currentScaling = profile.baseScaling;
    }
    engine.setHardwareScalingLevel(this.currentScaling);

    if (lightMode === 'day') {
      scene.fogMode = 0;
    } else {
      scene.fogMode = 3; // FOGMODE_LINEAR
      scene.fogStart = blackoutModifier ? 5 : 12;
      scene.fogEnd = blackoutModifier ? profile.fogEnd * 0.58 : profile.fogEnd;
    }
  }

  sampleFrame(
    frameMs: number,
    engine: Engine,
    preset: QualityPreset,
    adaptiveEnabled: boolean,
    forcedRenderScale: number | null,
  ): number {
    this.emaFrameMs = this.emaFrameMs * 0.9 + Math.min(120, frameMs) * 0.1;
    if (!adaptiveEnabled || forcedRenderScale !== null) {
      return this.currentScaling;
    }

    this.adjustCooldown -= frameMs / 1000;
    if (this.adjustCooldown > 0) return this.currentScaling;

    const profile = RENDER_PRESETS[preset];
    if (this.emaFrameMs > profile.targetFrameMs + 8 && this.currentScaling < 2.2) {
      this.currentScaling = Math.min(2.2, Math.round((this.currentScaling + 0.15) * 100) / 100);
      engine.setHardwareScalingLevel(this.currentScaling);
      this.adjustCooldown = 1.5;
    } else if (
      this.emaFrameMs < profile.targetFrameMs - 4 &&
      this.currentScaling > profile.baseScaling
    ) {
      this.currentScaling = Math.max(
        profile.baseScaling,
        Math.round((this.currentScaling - 0.1) * 100) / 100,
      );
      engine.setHardwareScalingLevel(this.currentScaling);
      this.adjustCooldown = 2.5;
    }

    return this.currentScaling;
  }

  getMetrics(): { emaFrameMs: number; scalingLevel: number } {
    return {
      emaFrameMs: Math.round(this.emaFrameMs * 100) / 100,
      scalingLevel: Math.round(this.currentScaling * 100) / 100,
    };
  }
}
