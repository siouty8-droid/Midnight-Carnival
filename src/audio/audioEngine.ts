/**
 * 100% Procedural Web Audio Engine:
 * - 6 independent buses (master, ambience, sfx, voice, music, ui)
 * - 56 named procedural audio recipes
 * - HRTF / stereo spatialization with distance & wall-obstacle low-pass attenuation
 * - Adaptive proximity / chase / Final Bell tension layer + 3/4 Carousel waltz
 * - Optional local French Web Speech synthesis (always backed by subtitles)
 */

import { type AudioBusVolumes, type SpatialMode } from '../core/settings';
import { type Vec3 } from '../physics/math';
import { type PhysicsWorld } from '../physics/world';

export type AudioBusName = keyof AudioBusVolumes;

/** Complete registry of 56 procedural recipes (Lot 05/06 specification). */
export const PROCEDURAL_RECIPES: readonly string[] = [
  'step_asphalt_1', 'step_asphalt_2', 'step_wood_1', 'step_wood_2',
  'step_metal_1', 'step_metal_2', 'step_concrete_1', 'step_concrete_2',
  'step_water_1', 'step_water_2', 'step_crouch_1', 'step_sprint_1',
  'jump_launch', 'jump_land', 'stamina_gasp', 'crouch_cloth',
  'director_step_l', 'director_step_r', 'director_gear_whir', 'director_alert',
  'director_chase_sting', 'director_search_hum', 'director_baton_tap', 'director_capture',
  'pickup', 'drop', 'swap_item', 'slot_select',
  'paper', 'cassette', 'cassette_hiss', 'notebook_open',
  'door_unlock', 'door_locked', 'safe_open', 'safe_click',
  'gate_open', 'gate_close', 'keypad_beep', 'keypad_ok',
  'keypad_err', 'install_electric', 'install_mech', 'power_on',
  'flashlight_on', 'flashlight_off', 'cyclone_start', 'brake_pull',
  'gondola_start', 'gondola_arrive', 'carousel_waltz', 'mirrors_chime',
  'theater_bell', 'pumps_rumble', 'final_bell', 'ui_click',
] as const;

export interface AudioStats {
  initialized: boolean;
  state: string;
  recipeCount: number;
  playedCount: number;
  spatialMode: SpatialMode;
  buses: AudioBusVolumes;
  tensionLevel: number;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private buses: Partial<Record<AudioBusName, GainNode>> = {};
  private volumes: AudioBusVolumes = {
    master: 0.8,
    ambience: 0.7,
    sfx: 0.85,
    voice: 0.9,
    music: 0.65,
    ui: 0.7,
  };
  private spatialMode: SpatialMode = 'hrtf';
  private listenerPos: Vec3 = { x: 0, y: 1.6, z: 0 };
  private playedCount = 0;

  // Continuous ambience & tension oscillators + shared zero-GC noise buffer
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private tensionOsc: OscillatorNode | null = null;
  private tensionGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private currentTension = 0;
  private heartbeatAcc = 0;
  private waltzAcc = 0;
  private waltzBeat = 0;

  ensureStarted(): boolean {
    if (typeof window === 'undefined') return false;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
        const master = this.ctx.createGain();
        master.gain.value = this.volumes.master;
        master.connect(this.ctx.destination);
        this.buses.master = master;

        const subBuses: AudioBusName[] = ['ambience', 'sfx', 'voice', 'music', 'ui'];
        for (const name of subBuses) {
          const g = this.ctx.createGain();
          g.gain.value = this.volumes[name];
          g.connect(master);
          this.buses[name] = g;
        }

        this.setupContinuousBeds();
      } catch {
        this.ctx = null;
        return false;
      }
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return true;
  }

  private setupContinuousBeds(): void {
    if (!this.ctx || !this.buses.music || !this.buses.ambience) return;

    // Reusable 2-second white noise buffer for zero-allocation footsteps & SFX bursts
    const whiteLen = this.ctx.sampleRate * 2;
    const whiteBuf = this.ctx.createBuffer(1, whiteLen, this.ctx.sampleRate);
    const whiteData = whiteBuf.getChannelData(0);
    for (let i = 0; i < whiteLen; i++) {
      whiteData[i] = Math.random() * 2 - 1;
    }
    this.whiteNoiseBuffer = whiteBuf;

    // Subtle low tension drone modulated by Director proximity/chase/Final Bell
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = 55;
    filter.type = 'lowpass';
    filter.frequency.value = 140;
    gain.gain.value = 0.0001;
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.buses.music);
    osc.start();
    this.tensionOsc = osc;
    this.tensionGain = gain;

    // Soft nocturnal breeze noise bed
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = whiteData[i];
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 1.4;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 260;
    windFilter.Q.value = 0.7;
    const windGain = this.ctx.createGain();
    windGain.gain.value = 0.06;
    noise.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(this.buses.ambience);
    noise.start();
    this.windGain = windGain;
  }

  applySettings(volumes: AudioBusVolumes, spatialMode: SpatialMode): void {
    this.volumes = { ...volumes };
    this.spatialMode = spatialMode;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const name of Object.keys(this.volumes) as AudioBusName[]) {
      const node = this.buses[name];
      if (node) {
        node.gain.setTargetAtTime(this.volumes[name], now, 0.03);
      }
    }
  }

  updateListener(pos: Vec3, yaw: number): void {
    this.listenerPos = { ...pos };
    if (!this.ctx) return;
    const listener = this.ctx.listener;
    const now = this.ctx.currentTime;
    if (listener.positionX) {
      listener.positionX.setTargetAtTime(pos.x, now, 0.02);
      listener.positionY.setTargetAtTime(pos.y, now, 0.02);
      listener.positionZ.setTargetAtTime(pos.z, now, 0.02);
      listener.forwardX.setTargetAtTime(Math.sin(yaw), now, 0.02);
      listener.forwardY.setTargetAtTime(0, now, 0.02);
      listener.forwardZ.setTargetAtTime(Math.cos(yaw), now, 0.02);
      listener.upX.setValueAtTime(0, now);
      listener.upY.setValueAtTime(1, now);
      listener.upZ.setValueAtTime(0, now);
    }
  }

  /**
   * Drives dynamic proximity/chase/Final Bell tension music and the 3/4 Carousel waltz.
   */
  stepMusic(
    dt: number,
    directorDist: number,
    directorChasing: boolean,
    finalBellActive: boolean,
    carouselTimer: number,
    physics?: PhysicsWorld,
  ): void {
    if (!this.ctx || this.ctx.state !== 'running') return;

    const prox = Math.max(0, Math.min(1, 1 - directorDist / 26));
    const targetTension = Math.max(
      directorChasing ? 0.95 : prox * 0.7,
      finalBellActive ? 0.55 : 0,
    );
    this.currentTension += (targetTension - this.currentTension) * Math.min(1, dt * 3);

    const now = this.ctx.currentTime;
    if (this.tensionGain && this.tensionOsc) {
      this.tensionGain.gain.setTargetAtTime(0.0001 + this.currentTension * 0.14, now, 0.08);
      this.tensionOsc.frequency.setTargetAtTime(52 + this.currentTension * 28, now, 0.1);
    }
    if (this.windGain) {
      this.windGain.gain.setTargetAtTime(0.05 + (finalBellActive ? 0.04 : 0), now, 0.2);
    }

    // Heartbeat / rhythmic tension pulse when Director is close or Final Bell active
    if (this.currentTension > 0.25) {
      const interval = Math.max(0.38, 1.05 - this.currentTension * 0.62);
      this.heartbeatAcc += dt;
      if (this.heartbeatAcc >= interval) {
        this.heartbeatAcc = 0;
        this.playTone(58, 0.14, 'sine', 0.14 * this.currentTension, 'music');
      }
    }

    // Carousel 3/4 waltz melody (plays at (0, 2, 0) while active!)
    if (carouselTimer > 0) {
      this.waltzAcc += dt;
      const beatSec = 0.34;
      if (this.waltzAcc >= beatSec) {
        this.waltzAcc -= beatSec;
        // Haunting minor carnival waltz in 3/4 time (oom-pah-pah)
        const melody = [392, 466.16, 523.25, 587.33, 523.25, 466.16, 440, 392, 349.23];
        const freq = melody[this.waltzBeat % melody.length];
        const isDownbeat = this.waltzBeat % 3 === 0;
        this.playSpatialTone(
          isDownbeat ? freq * 0.5 : freq,
          0.26,
          isDownbeat ? 'triangle' : 'sine',
          isDownbeat ? 0.18 : 0.12,
          'music',
          { x: 0, y: 2.2, z: 0 },
          physics,
        );
        this.waltzBeat++;
      }
    }
  }

  /** Plays a named procedural recipe (optionally spatialized with obstacle attenuation). */
  play(recipe: string, pos?: Vec3, physics?: PhysicsWorld): void {
    this.playedCount++;
    if (!this.ctx || this.ctx.state !== 'running') return;

    switch (recipe) {
      case 'step_asphalt_1':
      case 'step_concrete_1':
        this.playNoiseBurst(0.055, 510, 0.12, 'sfx', pos, physics);
        break;
      case 'step_asphalt_2':
      case 'step_concrete_2':
        this.playNoiseBurst(0.055, 575, 0.115, 'sfx', pos, physics);
        break;
      case 'step_wood_1':
        this.playTone(132, 0.06, 'triangle', 0.14, 'sfx', pos, physics);
        this.playNoiseBurst(0.035, 720, 0.05, 'sfx', pos, physics);
        break;
      case 'step_wood_2':
        this.playTone(144, 0.06, 'triangle', 0.14, 'sfx', pos, physics);
        this.playNoiseBurst(0.035, 780, 0.05, 'sfx', pos, physics);
        break;
      case 'step_metal_1':
      case 'step_metal_2':
        this.playTone(recipe === 'step_metal_1' ? 332 : 356, 0.08, 'square', 0.08, 'sfx', pos, physics);
        this.playNoiseBurst(0.05, 1420, 0.09, 'sfx', pos, physics);
        break;
      case 'step_water_1':
      case 'step_water_2':
        this.playNoiseBurst(0.11, recipe === 'step_water_1' ? 1060 : 1210, 0.16, 'sfx', pos, physics);
        break;
      case 'step_crouch_1':
        this.playNoiseBurst(0.045, 340, 0.055, 'sfx', pos, physics);
        break;
      case 'step_sprint_1':
        this.playTone(92, 0.055, 'sine', 0.13, 'sfx', pos, physics);
        this.playNoiseBurst(0.06, 640, 0.15, 'sfx', pos, physics);
        break;
      case 'jump_launch':
        this.playTone(112, 0.07, 'triangle', 0.11, 'sfx', pos, physics);
        this.playTone(176, 0.08, 'sine', 0.09, 'sfx', pos, physics, 0.025);
        this.playNoiseBurst(0.06, 620, 0.08, 'sfx', pos, physics);
        break;
      case 'jump_land':
        this.playTone(76, 0.09, 'sine', 0.16, 'sfx', pos, physics);
        this.playNoiseBurst(0.08, 460, 0.14, 'sfx', pos, physics);
        break;
      case 'stamina_gasp':
        this.playNoiseBurst(0.22, 740, 0.09, 'voice');
        this.playNoiseBurst(0.28, 490, 0.07, 'voice', undefined, undefined, 0.24);
        break;
      case 'crouch_cloth':
        this.playNoiseBurst(0.075, 1320, 0.055, 'sfx');
        break;
      case 'director_step_l':
      case 'director_step_r':
        this.playSpatialTone(recipe === 'director_step_l' ? 78 : 84, 0.14, 'sawtooth', 0.24, 'sfx', pos ?? this.listenerPos, physics);
        this.playNoiseBurst(0.08, 680, 0.16, 'sfx', pos, physics);
        break;
      case 'director_gear_whir':
        this.playTone(285, 0.11, 'sawtooth', 0.09, 'sfx', pos, physics);
        this.playTone(430, 0.09, 'triangle', 0.08, 'sfx', pos, physics, 0.06);
        this.playNoiseBurst(0.14, 1850, 0.07, 'sfx', pos, physics);
        break;
      case 'director_alert':
        this.playTone(220, 0.32, 'sawtooth', 0.19, 'music');
        this.playTone(233.08, 0.38, 'sawtooth', 0.15, 'music');
        break;
      case 'director_chase_sting':
        this.playTone(55, 0.45, 'sine', 0.24, 'music');
        this.playTone(220, 0.35, 'sawtooth', 0.2, 'music');
        this.playTone(311.13, 0.42, 'sawtooth', 0.17, 'music', undefined, undefined, 0.03);
        break;
      case 'director_search_hum':
        this.playTone(116.54, 0.32, 'triangle', 0.12, 'sfx', pos, physics);
        this.playTone(174.61, 0.28, 'sine', 0.09, 'sfx', pos, physics, 0.05);
        break;
      case 'director_baton_tap':
        this.playTone(1240, 0.05, 'triangle', 0.14, 'sfx', pos, physics);
        this.playTone(2080, 0.035, 'sine', 0.1, 'sfx', pos, physics, 0.015);
        break;
      case 'director_capture':
        this.playTone(65.41, 0.65, 'sawtooth', 0.28, 'music');
        this.playTone(92.5, 0.55, 'sawtooth', 0.22, 'music');
        this.playNoiseBurst(0.32, 420, 0.22, 'sfx');
        break;
      case 'pickup':
        this.playTone(520, 0.09, 'triangle', 0.16, 'sfx', pos, physics);
        this.playTone(760, 0.12, 'sine', 0.14, 'sfx', pos, physics, 0.05);
        break;
      case 'drop':
        this.playTone(190, 0.09, 'triangle', 0.16, 'sfx', pos, physics);
        this.playNoiseBurst(0.06, 390, 0.09, 'sfx', pos, physics);
        break;
      case 'swap_item':
        this.playTone(340, 0.07, 'triangle', 0.14, 'sfx', pos, physics);
        this.playTone(660, 0.1, 'sine', 0.14, 'sfx', pos, physics, 0.055);
        this.playNoiseBurst(0.06, 1100, 0.07, 'sfx', pos, physics);
        break;
      case 'slot_select':
        this.playTone(740, 0.035, 'sine', 0.085, 'ui');
        break;
      case 'paper':
      case 'notebook_open':
        this.playNoiseBurst(recipe === 'notebook_open' ? 0.16 : 0.14, recipe === 'notebook_open' ? 1520 : 1800, 0.11, 'sfx');
        break;
      case 'cassette':
        this.playTone(640, 0.12, 'sine', 0.16, 'sfx', pos, physics);
        this.playTone(880, 0.18, 'triangle', 0.14, 'sfx', pos, physics, 0.08);
        break;
      case 'cassette_hiss':
        this.playNoiseBurst(0.35, 2400, 0.05, 'voice');
        break;
      case 'door_unlock':
      case 'safe_open':
        this.playTone(280, 0.11, 'square', 0.12, 'sfx', pos, physics);
        this.playTone(440, 0.16, 'triangle', 0.15, 'sfx', pos, physics, 0.09);
        break;
      case 'safe_click':
        this.playTone(960, 0.03, 'square', 0.09, 'sfx', pos, physics);
        break;
      case 'door_locked':
        this.playTone(148, 0.065, 'square', 0.12, 'sfx', pos, physics);
        this.playTone(134, 0.075, 'square', 0.11, 'sfx', pos, physics, 0.08);
        break;
      case 'gate_open':
      case 'gate_close':
        this.playTone(recipe === 'gate_open' ? 110 : 92, 0.55, 'sawtooth', 0.18, 'sfx', pos, physics);
        this.playNoiseBurst(0.35, 380, 0.16, 'sfx', pos, physics);
        break;
      case 'install_electric':
      case 'power_on':
        this.playTone(160, 0.24, 'sawtooth', 0.18, 'sfx', pos, physics);
        this.playTone(480, 0.2, 'sine', 0.12, 'sfx', pos, physics, 0.1);
        break;
      case 'install_mech':
      case 'brake_pull':
        this.playTone(210, 0.18, 'square', 0.14, 'sfx', pos, physics);
        this.playNoiseBurst(0.16, 900, 0.16, 'sfx', pos, physics);
        break;
      case 'cyclone_start':
        this.playTone(95, 0.7, 'sawtooth', 0.22, 'sfx', pos, physics);
        this.playTone(190, 0.6, 'triangle', 0.18, 'sfx', pos, physics, 0.15);
        break;
      case 'gondola_start':
      case 'gondola_arrive':
        this.playTone(320, 0.35, 'triangle', 0.18, 'sfx', pos, physics);
        this.playTone(480, 0.4, 'sine', 0.15, 'sfx', pos, physics, 0.16);
        break;
      case 'carousel_waltz':
        this.playTone(392, 0.25, 'sine', 0.2, 'music', pos, physics);
        this.playTone(587.33, 0.3, 'triangle', 0.18, 'music', pos, physics, 0.14);
        break;
      case 'mirrors_chime':
        this.playTone(880, 0.35, 'sine', 0.18, 'sfx', pos, physics);
        this.playTone(1174, 0.4, 'sine', 0.14, 'sfx', pos, physics, 0.1);
        break;
      case 'theater_bell':
      case 'final_bell': {
        const base = recipe === 'final_bell' ? 146.83 : 293.66;
        this.playTone(base, 1.4, 'sine', 0.28, 'music', pos, physics);
        this.playTone(base * 2.02, 0.9, 'triangle', 0.15, 'music', pos, physics);
        break;
      }
      case 'pumps_rumble':
        this.playTone(68, 0.85, 'sawtooth', 0.22, 'sfx', pos, physics);
        this.playNoiseBurst(0.6, 300, 0.18, 'sfx', pos, physics);
        break;
      case 'flashlight_on':
      case 'flashlight_off':
        this.playTone(recipe === 'flashlight_on' ? 920 : 620, 0.04, 'square', 0.09, 'sfx');
        break;
      case 'keypad_ok':
        this.playTone(587.33, 0.08, 'sine', 0.13, 'ui');
        this.playTone(880, 0.12, 'triangle', 0.13, 'ui', undefined, undefined, 0.07);
        break;
      case 'keypad_err':
        this.playTone(170, 0.2, 'sawtooth', 0.15, 'ui');
        break;
      case 'keypad_beep':
        this.playTone(680, 0.045, 'sine', 0.1, 'ui');
        break;
      case 'ui_click':
      default:
        this.playTone(580, 0.055, 'sine', 0.11, 'ui');
        break;
    }
  }

  /** Speaks French text using local Web Speech API if available; silent no-op otherwise. */
  speakFrench(text: string): void {
    try {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      if (this.volumes.master * this.volumes.voice <= 0.02) return;
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'fr-FR';
      utter.volume = Math.max(0, Math.min(1, this.volumes.master * this.volumes.voice));
      utter.rate = 0.96;
      const voices = window.speechSynthesis.getVoices();
      const fr = voices.find((v) => v.lang.toLowerCase().startsWith('fr'));
      if (fr) utter.voice = fr;
      window.speechSynthesis.speak(utter);
    } catch {
      // Headless / unsupported browser: subtitles handle accessibility.
    }
  }

  stopSpeech(): void {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore
    }
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    bus: AudioBusName,
    pos?: Vec3,
    physics?: PhysicsWorld,
    delaySec = 0,
  ): void {
    if (pos) {
      this.playSpatialTone(freq, duration, type, volume, bus, pos, physics, delaySec);
      return;
    }
    if (!this.ctx || !this.buses[bus]) return;
    const now = this.ctx.currentTime + delaySec;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, volume), now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(this.buses[bus]!);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playSpatialTone(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    bus: AudioBusName,
    pos: Vec3,
    physics?: PhysicsWorld,
    delaySec = 0,
  ): void {
    if (!this.ctx || !this.buses[bus]) return;
    const now = this.ctx.currentTime + delaySec;
    const walls = physics ? physics.countSoundObstacles(this.listenerPos, pos) : 0;
    const wallAtten = Math.pow(0.68, walls);

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.max(320, 4800 * Math.pow(0.5, walls)), now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, volume * wallAtten), now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    const panner = this.ctx.createPanner();
    panner.panningModel = this.spatialMode === 'hrtf' ? 'HRTF' : 'equalpower';
    panner.distanceModel = 'inverse';
    panner.refDistance = 3.5;
    panner.maxDistance = 55;
    panner.rolloffFactor = 1.2;
    panner.positionX.setValueAtTime(pos.x, now);
    panner.positionY.setValueAtTime(pos.y, now);
    panner.positionZ.setValueAtTime(pos.z, now);

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.connect(filter);
    filter.connect(g);
    g.connect(panner);
    panner.connect(this.buses[bus]!);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  private playNoiseBurst(
    duration: number,
    centerFreq: number,
    volume: number,
    bus: AudioBusName,
    pos?: Vec3,
    physics?: PhysicsWorld,
    delaySec = 0,
  ): void {
    if (!this.ctx || !this.buses[bus] || !this.whiteNoiseBuffer) return;
    const now = this.ctx.currentTime + delaySec;

    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const bufDur = this.whiteNoiseBuffer.duration;
    const sliceLen = duration + 0.02;
    let offset = 0;
    if (sliceLen < bufDur - 0.05) {
      offset = Math.random() * (bufDur - sliceLen - 0.02);
    } else {
      src.loop = true;
    }

    const walls = pos && physics ? physics.countSoundObstacles(this.listenerPos, pos) : 0;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(Math.max(240, centerFreq * Math.pow(0.65, walls)), now);

    const g = this.ctx.createGain();
    const atten = Math.pow(0.7, walls);
    g.gain.setValueAtTime(Math.max(0.001, volume * atten), now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(g);

    if (pos) {
      const panner = this.ctx.createPanner();
      panner.panningModel = this.spatialMode === 'hrtf' ? 'HRTF' : 'equalpower';
      panner.refDistance = 3;
      panner.maxDistance = 45;
      panner.positionX.setValueAtTime(pos.x, now);
      panner.positionY.setValueAtTime(pos.y, now);
      panner.positionZ.setValueAtTime(pos.z, now);
      g.connect(panner);
      panner.connect(this.buses[bus]!);
    } else {
      g.connect(this.buses[bus]!);
    }

    src.start(now, offset);
    src.stop(now + sliceLen);
  }

  getStats(): AudioStats {
    return {
      initialized: this.ctx !== null,
      state: this.ctx ? this.ctx.state : 'uninitialized',
      recipeCount: PROCEDURAL_RECIPES.length,
      playedCount: this.playedCount,
      spatialMode: this.spatialMode,
      buses: { ...this.volumes },
      tensionLevel: Math.round(this.currentTension * 100) / 100,
    };
  }
}
