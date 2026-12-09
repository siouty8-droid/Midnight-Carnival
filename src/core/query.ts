/**
 * URL query flags supporting QA diagnostics, free-roam launch, test room,
 * lighting inspection, reduced render scale, and cinema previews.
 */

export type SectorId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
export type CinemaPreviewKind = 'intro' | 'portal' | 'cyclone' | 'wheel';

export interface QueryConfig {
  debugQa: boolean;
  explore: boolean;
  layoutOverlay: boolean;
  spawnSector: SectorId | null;
  viewVariant: 1 | 2;
  navTarget: SectorId | null;
  lightMode: 'night' | 'day';
  renderScale: number | null;
  testRoom: boolean;
  cinemaPreview: CinemaPreviewKind | null;
  seed: string | null;
  skipIntro: boolean;
  autoStart: boolean;
}

const VALID_SECTORS = new Set<string>(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
const VALID_CINEMAS = new Set<string>(['intro', 'portal', 'cyclone', 'wheel']);

export function parseQueryConfig(search: string = typeof window !== 'undefined' ? window.location.search : ''): QueryConfig {
  const params = new URLSearchParams(search);
  const debugQa = params.get('debug') === 'qa';
  const explore = params.get('explore') === '1';
  const testRoom = params.get('testRoom') === '1';

  const rawSpawn = params.get('spawn')?.toUpperCase() ?? '';
  // Diagnostic spawns are strictly reserved for explore + debug=qa.
  const spawnSector: SectorId | null =
    debugQa && explore && VALID_SECTORS.has(rawSpawn) ? (rawSpawn as SectorId) : null;

  const rawNav = params.get('nav')?.toUpperCase() ?? '';
  const navTarget: SectorId | null =
    debugQa && VALID_SECTORS.has(rawNav) ? (rawNav as SectorId) : null;

  const rawCinema = params.get('cinemaPreview')?.toLowerCase() ?? '';
  const cinemaPreview: CinemaPreviewKind | null =
    debugQa && VALID_CINEMAS.has(rawCinema) ? (rawCinema as CinemaPreviewKind) : null;

  const rawScale = params.get('renderScale');
  let renderScale: number | null = null;
  if (debugQa && rawScale !== null) {
    const parsed = Number.parseFloat(rawScale);
    if (Number.isFinite(parsed) && parsed >= 0.05 && parsed <= 2.0) {
      renderScale = parsed;
    }
  }

  const lightMode: 'night' | 'day' =
    debugQa && explore && params.get('light') === 'day' ? 'day' : 'night';

  const layoutOverlay = debugQa && params.get('layout') === '1';
  const viewVariant: 1 | 2 = params.get('view') === '2' ? 2 : 1;
  const seed = params.get('seed');
  const skipIntro = params.get('skipIntro') === '1' || (debugQa && (explore || testRoom));
  const autoStart = explore || testRoom || cinemaPreview !== null;

  return {
    debugQa,
    explore,
    layoutOverlay,
    spawnSector,
    viewVariant,
    navTarget,
    lightMode,
    renderScale,
    testRoom,
    cinemaPreview,
    seed,
    skipIntro,
    autoStart,
  };
}
