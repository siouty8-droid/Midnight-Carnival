/**
 * Persistent settings (mc_settings_v1): keybinds (KeyboardEvent.code),
 * camera/FOV, 6 audio buses, HRTF/stereo spatialization, accessibility,
 * rendering presets, and Lot 06 cosmetics (Director outfit & flashlight tints).
 */

export const SETTINGS_STORAGE_KEY = 'mc_settings_v1';

export type KeyboardPreset = 'azerty' | 'qwerty';
export type QualityPreset = 'low' | 'medium' | 'high';
export type SpatialMode = 'hrtf' | 'stereo';
export type TextSizePreset = 'normal' | 'large' | 'xl';
export type DirectorOutfitId = 'classic' | 'brass' | 'phantom';
export type FlashlightTintId = 'warm' | 'amber' | 'moon' | 'mint' | 'rose' | 'ivory';

export type ActionName =
  | 'forward'
  | 'backward'
  | 'left'
  | 'right'
  | 'sprint'
  | 'crouch'
  | 'jump'
  | 'interact'
  | 'slot1'
  | 'slot2'
  | 'drop'
  | 'journal'
  | 'flashlight'
  | 'lookBehind'
  | 'quickRestart'
  | 'pause';

export type KeyBindings = Record<ActionName, string>;

export interface AudioBusVolumes {
  master: number;
  ambience: number;
  sfx: number;
  voice: number;
  music: number;
  ui: number;
}

export interface GameSettings {
  version: number;
  keyboardPreset: KeyboardPreset;
  keybinds: KeyBindings;
  sensitivity: number;
  invertY: boolean;
  fovDeg: number;
  reducedCameraMotion: boolean;
  audio: AudioBusVolumes;
  spatialMode: SpatialMode;
  subtitles: boolean;
  highContrast: boolean;
  textSize: TextSizePreset;
  reducedFlashes: boolean;
  qualityPreset: QualityPreset;
  adaptiveResolution: boolean;
  directorOutfit: DirectorOutfitId;
  flashlightTint: FlashlightTintId;
}

/**
 * Physical KeyboardEvent.code bindings are identical on AZERTY and QWERTY:
 * 'KeyW' corresponds to physical Z on AZERTY and W on QWERTY.
 */
export const DEFAULT_KEYBINDS: KeyBindings = {
  forward: 'KeyW',
  backward: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  sprint: 'ShiftLeft',
  crouch: 'ControlLeft',
  jump: 'Space',
  interact: 'KeyE',
  slot1: 'Digit1',
  slot2: 'Digit2',
  drop: 'KeyG',
  journal: 'KeyJ',
  flashlight: 'KeyF',
  lookBehind: 'KeyC',
  quickRestart: 'KeyR',
  pause: 'Escape',
};

export interface FlashlightTintSpec {
  readonly id: FlashlightTintId;
  readonly label: string;
  readonly hex: string;
  /** RGB values normalized to matching perceived luminance (~0.88). */
  readonly rgb: readonly [number, number, number];
  readonly unlockLevel: number;
}

export const FLASHLIGHT_TINTS: readonly FlashlightTintSpec[] = [
  { id: 'warm', label: 'Tungstène classique', hex: '#f5dfbe', rgb: [0.96, 0.87, 0.74], unlockLevel: 1 },
  { id: 'ivory', label: 'Ivoire forain', hex: '#ebe7dc', rgb: [0.92, 0.90, 0.86], unlockLevel: 1 },
  { id: 'amber', label: 'Ambre lanterne', hex: '#f6d29a', rgb: [0.96, 0.83, 0.62], unlockLevel: 4 },
  { id: 'moon', label: 'Clair de lune', hex: '#d3e4f2', rgb: [0.83, 0.89, 0.95], unlockLevel: 8 },
  { id: 'mint', label: 'Menthe phosphore', hex: '#cde9dc', rgb: [0.80, 0.91, 0.86], unlockLevel: 14 },
  { id: 'rose', label: 'Poudre de théâtre', hex: '#f1d6dc', rgb: [0.95, 0.84, 0.86], unlockLevel: 20 },
] as const;

export interface DirectorOutfitSpec {
  readonly id: DirectorOutfitId;
  readonly label: string;
  readonly description: string;
  readonly coatRgb: readonly [number, number, number];
  readonly trimRgb: readonly [number, number, number];
  readonly eyeRgb: readonly [number, number, number];
  readonly unlockLevel: number;
}

export const DIRECTOR_OUTFITS: readonly DirectorOutfitSpec[] = [
  {
    id: 'classic',
    label: 'Habit de Gala (1929)',
    description: 'Queue-de-pie sombre, revers cramoisis et lanterne ambre.',
    coatRgb: [0.12, 0.1, 0.12],
    trimRgb: [0.68, 0.16, 0.14],
    eyeRgb: [0.98, 0.72, 0.28],
    unlockLevel: 1,
  },
  {
    id: 'brass',
    label: 'Automate de Cuivre',
    description: 'Gilet patiné, engrenages en laiton et optiques chaudes.',
    coatRgb: [0.22, 0.17, 0.12],
    trimRgb: [0.82, 0.64, 0.28],
    eyeRgb: [1.0, 0.82, 0.4],
    unlockLevel: 6,
  },
  {
    id: 'phantom',
    label: 'Manteau de Brume',
    description: 'Étoffe cendre délavée, boutons d’étain et lueur pâle.',
    coatRgb: [0.18, 0.21, 0.24],
    trimRgb: [0.64, 0.7, 0.76],
    eyeRgb: [0.82, 0.92, 0.98],
    unlockLevel: 12,
  },
] as const;

export function createDefaultSettings(): GameSettings {
  return {
    version: 1,
    keyboardPreset: 'azerty',
    keybinds: { ...DEFAULT_KEYBINDS },
    sensitivity: 1.0,
    invertY: false,
    fovDeg: 80,
    reducedCameraMotion: false,
    audio: {
      master: 0.8,
      ambience: 0.7,
      sfx: 0.85,
      voice: 0.9,
      music: 0.65,
      ui: 0.7,
    },
    spatialMode: 'hrtf',
    subtitles: true,
    highContrast: false,
    textSize: 'normal',
    reducedFlashes: false,
    qualityPreset: 'medium',
    adaptiveResolution: true,
    directorOutfit: 'classic',
    flashlightTint: 'warm',
  };
}

const AZERTY_LABELS: Record<string, string> = {
  KeyW: 'Z',
  KeyA: 'Q',
  KeyS: 'S',
  KeyD: 'D',
  KeyQ: 'A',
  KeyZ: 'W',
  KeyM: ',',
  Semicolon: 'M',
  Digit1: '1',
  Digit2: '2',
  ShiftLeft: 'Maj G',
  ControlLeft: 'Ctrl G',
  Space: 'Espace',
  Escape: 'Échap',
  Tab: 'Tab',
};

const QWERTY_LABELS: Record<string, string> = {
  KeyW: 'W',
  KeyA: 'A',
  KeyS: 'S',
  KeyD: 'D',
  KeyQ: 'Q',
  KeyZ: 'Z',
  Digit1: '1',
  Digit2: '2',
  ShiftLeft: 'L-Shift',
  ControlLeft: 'L-Ctrl',
  Space: 'Space',
  Escape: 'Esc',
  Tab: 'Tab',
};

export function formatKeyCodeLabel(code: string, preset: KeyboardPreset): string {
  const table = preset === 'azerty' ? AZERTY_LABELS : QWERTY_LABELS;
  if (table[code]) return table[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function sanitizeSettings(raw: unknown): GameSettings {
  const def = createDefaultSettings();
  if (!raw || typeof raw !== 'object') return def;
  const obj = raw as Record<string, unknown>;

  const keyboardPreset: KeyboardPreset = obj.keyboardPreset === 'qwerty' ? 'qwerty' : 'azerty';
  const qualityPreset: QualityPreset =
    obj.qualityPreset === 'low' || obj.qualityPreset === 'high' ? obj.qualityPreset : 'medium';
  const spatialMode: SpatialMode = obj.spatialMode === 'stereo' ? 'stereo' : 'hrtf';
  const textSize: TextSizePreset =
    obj.textSize === 'large' || obj.textSize === 'xl' ? obj.textSize : 'normal';
  const directorOutfit: DirectorOutfitId =
    obj.directorOutfit === 'brass' || obj.directorOutfit === 'phantom'
      ? obj.directorOutfit
      : 'classic';
  const validTints = new Set<string>(FLASHLIGHT_TINTS.map((t) => t.id));
  const flashlightTint: FlashlightTintId =
    typeof obj.flashlightTint === 'string' && validTints.has(obj.flashlightTint)
      ? (obj.flashlightTint as FlashlightTintId)
      : 'warm';

  const keybinds: KeyBindings = { ...def.keybinds };
  if (obj.keybinds && typeof obj.keybinds === 'object') {
    const kb = obj.keybinds as Record<string, unknown>;
    for (const k of Object.keys(def.keybinds) as ActionName[]) {
      if (typeof kb[k] === 'string' && kb[k].length > 0 && kb[k].length <= 24) {
        keybinds[k] = kb[k];
      }
    }
  }

  const audio: AudioBusVolumes = { ...def.audio };
  if (obj.audio && typeof obj.audio === 'object') {
    const ab = obj.audio as Record<string, unknown>;
    for (const k of Object.keys(def.audio) as (keyof AudioBusVolumes)[]) {
      if (typeof ab[k] === 'number' && Number.isFinite(ab[k])) {
        audio[k] = clamp(ab[k], 0, 1);
      }
    }
  }

  return {
    version: 1,
    keyboardPreset,
    keybinds,
    sensitivity:
      typeof obj.sensitivity === 'number' && Number.isFinite(obj.sensitivity)
        ? clamp(obj.sensitivity, 0.2, 3.0)
        : def.sensitivity,
    invertY: Boolean(obj.invertY),
    fovDeg:
      typeof obj.fovDeg === 'number' && Number.isFinite(obj.fovDeg)
        ? clamp(Math.round(obj.fovDeg), 65, 105)
        : def.fovDeg,
    reducedCameraMotion: Boolean(obj.reducedCameraMotion),
    audio,
    spatialMode,
    subtitles: obj.subtitles !== undefined ? Boolean(obj.subtitles) : def.subtitles,
    highContrast: Boolean(obj.highContrast),
    textSize,
    reducedFlashes: Boolean(obj.reducedFlashes),
    qualityPreset,
    adaptiveResolution:
      obj.adaptiveResolution !== undefined ? Boolean(obj.adaptiveResolution) : def.adaptiveResolution,
    directorOutfit,
    flashlightTint,
  };
}

export function loadSettings(): GameSettings {
  try {
    if (typeof localStorage === 'undefined') return createDefaultSettings();
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return createDefaultSettings();
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return createDefaultSettings();
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(sanitizeSettings(settings)));
  } catch {
    // Ignore storage quota errors in restricted browsers.
  }
}
