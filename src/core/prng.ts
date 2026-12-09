/**
 * Deterministic PRNG with 5 isolated streams per seed.
 * Ensures reproducible generation for layout, items, codes, director, and lore.
 */

export type PrngStreamName = 'layout' | 'items' | 'codes' | 'director' | 'lore';

export const PRNG_STREAMS: readonly PrngStreamName[] = [
  'layout',
  'items',
  'codes',
  'director',
  'lore',
] as const;

export function hashString32(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export class SeededRng {
  private state: number;

  constructor(seedInt: number) {
    this.state = (seedInt >>> 0) || 0x9e3779b9;
  }

  /** Returns a deterministic float in [0, 1). */
  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns an integer in [min, max] inclusive. */
  int(min: number, max: number): number {
    if (max <= min) return min;
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** Picks a random element from a non-empty readonly array. */
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new Error('SeededRng.pick called with empty array');
    }
    return items[this.int(0, items.length - 1)];
  }

  /** Returns a new shuffled copy of an array using Fisher-Yates. */
  shuffle<T>(items: readonly T[]): T[] {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = this.int(0, i);
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  /** Generates a zero-padded numeric code of `digits` length. */
  digits(count: number): string {
    let code = '';
    for (let i = 0; i < count; i++) {
      code += String(this.int(0, 9));
    }
    return code;
  }
}

export interface FiveStreamRng {
  readonly seed: string;
  readonly streams: Record<PrngStreamName, SeededRng>;
  fingerprint(): string;
}

export function normalizeSeed(raw: string): string {
  const cleaned = raw.trim().slice(0, 64);
  return cleaned.length > 0 ? cleaned : 'MINUIT-07';
}

export function createFiveStreamRng(rawSeed: string): FiveStreamRng {
  const seed = normalizeSeed(rawSeed);
  const streams = {} as Record<PrngStreamName, SeededRng>;
  for (const name of PRNG_STREAMS) {
    streams[name] = new SeededRng(hashString32(`mc:replay-6:park-6:${seed}:${name}`));
  }
  return {
    seed,
    streams,
    fingerprint(): string {
      const probe = PRNG_STREAMS.map((name) => {
        const clone = new SeededRng(hashString32(`mc:replay-6:park-6:${seed}:${name}`));
        return clone.int(100000, 999999);
      });
      return `${seed}#${probe.join('-')}`;
    },
  };
}

export function getUtcDailySeed(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `DAILY-${y}${m}${d}`;
}
