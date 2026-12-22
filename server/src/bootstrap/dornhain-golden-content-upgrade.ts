/**
 * dornhain-golden-content-upgrade — idempotent Golden content upgrade for existing worlds.
 * Location: server/src/bootstrap/dornhain-golden-content-upgrade.ts
 *
 * ATL3-V01 round 3 (#1295): worlds bootstrapped before the committed Dungeon-Forge Krypta /
 * Dornhain heightfield keep their old Golden canvas until a world reset. On every ensure the
 * Golden hierarchy seed asks {@link isUntouchedLegacyGoldenCanvas}: only a canvas whose
 * content is byte-for-byte (after canonical normalisation) one of the shipped legacy Golden
 * canvases is upgraded. Any user edit changes the signature → the map is never touched.
 * Pure: no DB access (the seed owns the UPDATE).
 */
import { createHash } from 'node:crypto';

type Rec = Record<string, unknown>;

const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1e4) / 1e4 : null;
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const list = (v: unknown): Rec[] => (Array.isArray(v) ? v.filter(isRec) : []);
const byId = (a: unknown[], b: unknown[]) => String(a[0]).localeCompare(String(b[0]));

/**
 * Canonical content signature of a stored `unifiedCanvas` (rooms, walls, doors, objects, strokes,
 * heightfield). Invariant under the product re-persist (`serializeUnifiedCanvasDoc`: key order,
 * `angle: 0`, empty `doors`, layers/locks/demoSeed) — those are not content.
 */
export function goldenCanvasContentSignature(canvas: unknown): string | null {
  if (!isRec(canvas)) return null;
  const rooms = list(canvas.rooms)
    .map((r) => [str(r.id), num(r.x), num(r.y), num(r.w), num(r.h), str(r.material), r.secret === true])
    .sort(byId);
  const walls = list(canvas.walls)
    .map((w) => [str(w.id), num(w.x1), num(w.y1), num(w.x2), num(w.y2), num(w.width)])
    .sort(byId);
  const doors = list(canvas.doors)
    .map((d) => [str(d.id), str(d.wallId), num(d.t), num(d.width)])
    .sort(byId);
  const objects = list(canvas.objects)
    .map((o) => [
      str(o.id),
      str(o.type),
      num(o.x),
      num(o.y),
      num(o.size),
      num(o.height) && (num(o.height) as number) > 0 ? num(o.height) : null,
      num(o.angle) ?? 0,
      num(o.z),
      o.secret === true,
    ])
    .sort(byId);
  const strokes = list(canvas.strokes)
    .map((s) => [
      str(s.id),
      str(s.material),
      num(s.width),
      Array.isArray(s.points)
        ? s.points.map((p) => (Array.isArray(p) ? [num(p[0]), num(p[1])] : null))
        : [],
    ])
    .sort(byId);
  const hf = isRec(canvas.heightfield) ? canvas.heightfield : null;
  const heightfield = hf
    ? [
        num(hf.originX),
        num(hf.originZ),
        num(hf.cellSize),
        num(hf.cols),
        num(hf.rows),
        num(hf.waterLevel),
        Array.isArray(hf.heights) ? hf.heights.map(num) : [],
      ]
    : null;
  const body = JSON.stringify({ rooms, walls, doors, objects, strokes, heightfield });
  return createHash('sha256').update(body).digest('hex').slice(0, 32);
}

/** Pre-V01 Golden Krypta (main before ATL3-V01, ATL2-A03 seed) — kept verbatim for the upgrade check. */
export const DORNHAIN_GOLDEN_CRYPT_V1_CANVAS = {
  rooms: [
    { id: 'g.crypt.hall', material: 'stein', x: 240, y: 240, w: 360, h: 280 },
    { id: 'g.crypt.vault', material: 'erde', x: 320, y: 560, w: 200, h: 160 },
  ],
  walls: [
    { id: 'g.crypt.w1', x1: 240, y1: 240, x2: 600, y2: 240, width: 10 },
    { id: 'g.crypt.w2', x1: 240, y1: 240, x2: 240, y2: 520, width: 10 },
    { id: 'g.crypt.w3', x1: 600, y1: 240, x2: 600, y2: 520, width: 10 },
  ],
  objects: [
    { id: 'g.crypt.relic', type: 'kiste', x: 400, y: 360, size: 0.5 },
    { id: 'g.crypt.lamp', type: 'lampe', x: 300, y: 300, size: 0.35 },
  ],
  strokes: [],
} as const;

/**
 * Signatures of shipped-but-superseded Golden canvases that are not reproducible from current
 * code. `crypt-v01-round2`: forge crypt of PR #1302 round 2 (centerline `dcorr-*` wall bars,
 * normalised prop sizes) — only dev/CI worlds of that branch can carry it.
 */
export const DORNHAIN_GOLDEN_LEGACY_SIGNATURES: Readonly<Record<string, readonly string[]>> = {
  'dornhain.map.loc.crypt': [
    'bccaf84b4a1049ee145cf5230d306207',
    'bc8f7f644657b47e557a3fa14753024a',
  ],
  'dornhain.map.place.dornhain': [
    'f5667b14668bea4e04f1c2e2e1a9c322',
    '2b71e7db36f16f1ab8677141812c236e',
  ],
};

/** Legacy Golden canvases for `seedKey`, derived from pinned hashes and legacy V1 fixtures. */
export function legacyGoldenCanvasSignatures(seedKey: string, _currentCanvas: unknown): readonly string[] {
  const out = [...(DORNHAIN_GOLDEN_LEGACY_SIGNATURES[seedKey] ?? [])];
  if (seedKey === 'dornhain.map.loc.crypt') {
    const v1 = goldenCanvasContentSignature(DORNHAIN_GOLDEN_CRYPT_V1_CANVAS);
    if (v1) out.push(v1);
  }
  return out;
}

/**
 * True when `canvas` carries user-authored state that is intentionally omitted from
 * {@link goldenCanvasContentSignature} (tokens, Fog-of-War, wall/door/stroke secrecy flags,
 * custom room polygons, non-zero floorLevel, or biome-sculpt masks). Any such customization
 * MUST block automatic Golden replacement (IV-07 hidden-information & user-edit safety).
 */
function hasUserAuthoredNonSignatureState(canvas: unknown): boolean {
  if (!isRec(canvas)) return false;
  if (Array.isArray(canvas.tokens) && canvas.tokens.length > 0) return true;
  if (canvas.fogOfWar !== undefined && canvas.fogOfWar !== null) {
    if (Array.isArray(canvas.fogOfWar)) {
      if (canvas.fogOfWar.length > 0) return true;
    } else if (isRec(canvas.fogOfWar)) {
      const hasContent = Object.values(canvas.fogOfWar).some((v) => {
        if (v === undefined || v === null || v === false) return false;
        if (Array.isArray(v)) return v.length > 0;
        if (isRec(v)) return Object.keys(v).length > 0;
        return true;
      });
      if (hasContent) return true;
    } else if (canvas.fogOfWar !== false) {
      return true;
    }
  }
  const hasSecret = (items: unknown): boolean => list(items).some((it) => it.secret === true);
  if (
    hasSecret(canvas.rooms) ||
    hasSecret(canvas.walls) ||
    hasSecret(canvas.doors) ||
    hasSecret(canvas.objects) ||
    hasSecret(canvas.strokes)
  ) {
    return true;
  }
  const hasCustomElementState = (
    items: unknown,
    opts: { readonly checkPoints: boolean; readonly checkHeight: boolean; readonly checkOpenings: boolean },
  ): boolean =>
    list(items).some((it) => {
      if (opts.checkPoints && Array.isArray(it.points) && it.points.length > 0) return true;
      if (typeof it.floorLevel === 'number' && Number.isFinite(it.floorLevel) && it.floorLevel !== 0) {
        return true;
      }
      if (opts.checkHeight && typeof it.height === 'number' && Number.isFinite(it.height) && it.height !== 0) {
        return true;
      }
      if (opts.checkOpenings && typeof it.openingKind === 'string' && it.openingKind.length > 0) {
        return true;
      }
      if (opts.checkOpenings && typeof it.doorState === 'string' && it.doorState.length > 0) {
        return true;
      }
      if (typeof it.buildingId === 'string' && it.buildingId.length > 0) return true;
      if (typeof it.prefab === 'string' && it.prefab.length > 0) return true;
      return false;
    });
  if (hasCustomElementState(canvas.rooms, { checkPoints: true, checkHeight: true, checkOpenings: false })) {
    return true;
  }
  if (
    hasCustomElementState(canvas.walls, { checkPoints: false, checkHeight: true, checkOpenings: true }) ||
    hasCustomElementState(canvas.doors, { checkPoints: false, checkHeight: true, checkOpenings: true }) ||
    // Note: objects.height is already included in goldenCanvasContentSignature (untouched forge
    // Krypta objects carry normalised non-zero height values).
    hasCustomElementState(canvas.objects, { checkPoints: false, checkHeight: false, checkOpenings: true }) ||
    hasCustomElementState(canvas.strokes, { checkPoints: false, checkHeight: true, checkOpenings: true })
  ) {
    return true;
  }
  if (isRec(canvas.heightfield)) {
    if (canvas.heightfield.biomeOnly === true) return true;
    if (Array.isArray(canvas.heightfield.biomeMask) && canvas.heightfield.biomeMask.length > 0) {
      return true;
    }
  }
  return false;
}

/**
 * True when the stored canvas is an untouched superseded Golden canvas for `seedKey` (safe to
 * replace). False for the current Golden canvas (idempotent) and for any user-edited canvas
 * (including edits to tokens, Fog-of-War, secrecy flags, custom polygons, or biome masks).
 */
export function isUntouchedLegacyGoldenCanvas(seedKey: string, storedCanvas: unknown, currentCanvas: unknown): boolean {
  if (hasUserAuthoredNonSignatureState(storedCanvas)) return false;
  const stored = goldenCanvasContentSignature(storedCanvas);
  if (!stored) return false;
  if (stored === goldenCanvasContentSignature(currentCanvas)) return false;
  return legacyGoldenCanvasSignatures(seedKey, currentCanvas).includes(stored);
}
