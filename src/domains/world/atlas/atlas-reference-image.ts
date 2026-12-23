/**
 * atlas-reference-image — ATL2-P01 (#1238) optional non-canonical reference map image layer.
 * Location: src/domains/world/atlas/atlas-reference-image.ts
 *
 * Pure domain contract (NO React, NO HTTP, NO Three.js).
 * - Strictly non-canonical (`authority: 'reference_non_canonical'`).
 * - Never mutates 2D/3D canonical geometry or synthetic satellite views.
 * - Defaults to `playerVisible: false` so GM reference/AI concept art never leaks to players.
 */

export const ATLAS_REFERENCE_IMAGE_AUTHORITY = 'reference_non_canonical' as const;
export const ATLAS_REFERENCE_IMAGE_MAX_BYTES = 10 * 1024 * 1024; // 10 MB
export const ATLAS_REFERENCE_IMAGE_ALLOWED_MIMES: readonly string[] = [
  'image/png',
  'image/jpeg',
  'image/webp',
];

const ALLOWED_MIME_SET = new Set(ATLAS_REFERENCE_IMAGE_ALLOWED_MIMES);
const SAFE_STORAGE_PATH_RE = /^[a-zA-Z0-9._:/-]+$/;
const STORAGE_PATH_MAX_LEN = 256;
const SOURCE_TEXT_MAX_LEN = 160;
const LICENSE_TEXT_MAX_LEN = 240;

export type AtlasReferenceImageSourceKind = 'hand_drawn' | 'ai_generated' | 'licensed_asset' | 'other';

export type AtlasReferenceImageLayer = {
  readonly authority: typeof ATLAS_REFERENCE_IMAGE_AUTHORITY;
  readonly storagePath: string;
  readonly mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  readonly fileName: string;
  readonly visible: boolean;
  readonly playerVisible: boolean;
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly rotationDeg: number;
  readonly opacity: number;
  readonly sourceKind: AtlasReferenceImageSourceKind;
  readonly sourceNote: string;
  readonly licenseNote: string;
  readonly consentConfirmed: boolean;
};

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replaceAll(/[\x00-\x1f\x7f]+/g, ' ').replaceAll(/\s+/g, ' ').slice(0, maxLen);
}

export function isAllowedAtlasReferenceImageSourceKind(
  raw: unknown,
): raw is AtlasReferenceImageSourceKind {
  return (
    raw === 'hand_drawn' ||
    raw === 'ai_generated' ||
    raw === 'licensed_asset' ||
    raw === 'other'
  );
}

export function isAllowedReferenceImageMime(
  mimeType: string,
): mimeType is 'image/png' | 'image/jpeg' | 'image/webp' {
  return ALLOWED_MIME_SET.has(mimeType.trim().toLowerCase());
}

export function isSafeReferenceStoragePath(storagePath: string): boolean {
  const trimmed = storagePath.trim();
  if (!trimmed || trimmed.length > STORAGE_PATH_MAX_LEN) return false;
  if (trimmed.includes('..') || trimmed.includes('\\')) return false;
  if (trimmed.startsWith('/')) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    // Allow canonical opaque host asset URI (`asset://<id>` without nested path separators).
    if (!/^asset:\/\/[a-zA-Z0-9._-]+$/.test(trimmed)) return false;
    return true;
  }
  return SAFE_STORAGE_PATH_RE.test(trimmed) && !trimmed.includes(':');
}

export function validateReferenceImageFile(file: {
  readonly type: string;
  readonly size: number;
}): { readonly ok: true } | { readonly ok: false; readonly reasonDe: string } {
  if (!isAllowedReferenceImageMime(file.type)) {
    return {
      ok: false,
      reasonDe: 'Nur PNG, JPEG oder WebP sind als Referenzbild erlaubt.',
    };
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, reasonDe: 'Bilddatei ist leer.' };
  }
  if (file.size > ATLAS_REFERENCE_IMAGE_MAX_BYTES) {
    return { ok: false, reasonDe: 'Referenzbild zu groß (Maximum 10 MB).' };
  }
  return { ok: true };
}

export function defaultAtlasReferenceImageLayer(input: {
  readonly storagePath: string;
  readonly mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  readonly fileName: string;
  readonly sourceKind?: AtlasReferenceImageSourceKind;
  readonly sourceNote?: string;
  readonly licenseNote?: string;
  readonly consentConfirmed?: boolean;
}): AtlasReferenceImageLayer {
  return {
    authority: ATLAS_REFERENCE_IMAGE_AUTHORITY,
    storagePath: input.storagePath.trim(),
    mimeType: input.mimeType,
    fileName: cleanText(input.fileName, 120) || 'referenzkarte',
    visible: true,
    playerVisible: false, // Fail-closed default: GM-only until explicitly revealed.
    x: 500,
    y: 500,
    scale: 1,
    rotationDeg: 0,
    opacity: 0.45,
    sourceKind: input.sourceKind ?? 'other',
    sourceNote: cleanText(input.sourceNote ?? '', SOURCE_TEXT_MAX_LEN),
    licenseNote: cleanText(input.licenseNote ?? '', LICENSE_TEXT_MAX_LEN),
    consentConfirmed: input.consentConfirmed === true,
  };
}

export function normalizeAtlasReferenceImage(
  raw: AtlasReferenceImageLayer,
): AtlasReferenceImageLayer {
  const storagePath = isSafeReferenceStoragePath(raw.storagePath) ? raw.storagePath.trim() : '';
  const mimeType = isAllowedReferenceImageMime(raw.mimeType) ? raw.mimeType : 'image/png';
  return {
    authority: ATLAS_REFERENCE_IMAGE_AUTHORITY,
    storagePath,
    mimeType,
    fileName: cleanText(raw.fileName, 120) || 'referenzkarte',
    visible: raw.visible === true,
    playerVisible: raw.playerVisible === true,
    x: clamp(isFiniteNum(raw.x) ? raw.x : 500, -1000, 2000),
    y: clamp(isFiniteNum(raw.y) ? raw.y : 500, -1000, 2000),
    scale: clamp(isFiniteNum(raw.scale) ? raw.scale : 1, 0.1, 8),
    rotationDeg: clamp(isFiniteNum(raw.rotationDeg) ? raw.rotationDeg : 0, -180, 180),
    opacity: clamp(isFiniteNum(raw.opacity) ? raw.opacity : 0.45, 0, 1),
    sourceKind: isAllowedAtlasReferenceImageSourceKind(raw.sourceKind) ? raw.sourceKind : 'other',
    sourceNote: cleanText(raw.sourceNote, SOURCE_TEXT_MAX_LEN),
    licenseNote: cleanText(raw.licenseNote, LICENSE_TEXT_MAX_LEN),
    consentConfirmed: raw.consentConfirmed === true,
  };
}

export function parseAtlasReferenceImage(raw: unknown): AtlasReferenceImageLayer | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  if (rec.authority !== undefined && rec.authority !== ATLAS_REFERENCE_IMAGE_AUTHORITY) {
    return null;
  }
  const storagePath = typeof rec.storagePath === 'string' ? rec.storagePath.trim() : '';
  if (!isSafeReferenceStoragePath(storagePath)) return null;
  const mimeRaw = typeof rec.mimeType === 'string' ? rec.mimeType.trim().toLowerCase() : '';
  if (!isAllowedReferenceImageMime(mimeRaw)) return null;

  return normalizeAtlasReferenceImage({
    authority: ATLAS_REFERENCE_IMAGE_AUTHORITY,
    storagePath,
    mimeType: mimeRaw,
    fileName: typeof rec.fileName === 'string' ? rec.fileName : 'referenzkarte',
    visible: rec.visible === true,
    playerVisible: rec.playerVisible === true,
    x: isFiniteNum(rec.x) ? rec.x : 500,
    y: isFiniteNum(rec.y) ? rec.y : 500,
    scale: isFiniteNum(rec.scale) ? rec.scale : 1,
    rotationDeg: isFiniteNum(rec.rotationDeg) ? rec.rotationDeg : 0,
    opacity: isFiniteNum(rec.opacity) ? rec.opacity : 0.45,
    sourceKind: isAllowedAtlasReferenceImageSourceKind(rec.sourceKind) ? rec.sourceKind : 'other',
    sourceNote: typeof rec.sourceNote === 'string' ? rec.sourceNote : '',
    licenseNote: typeof rec.licenseNote === 'string' ? rec.licenseNote : '',
    consentConfirmed: rec.consentConfirmed === true,
  });
}

export function serializeAtlasReferenceImage(
  ref: AtlasReferenceImageLayer,
): AtlasReferenceImageLayer {
  return normalizeAtlasReferenceImage(ref);
}

/** Determine whether a reference image should be rendered in the active view. */
export function shouldRenderReferenceImageLayer(input: {
  readonly layer: AtlasReferenceImageLayer | null | undefined;
  readonly isPlayerView: boolean;
  readonly isSatelliteTopDown: boolean;
}): boolean {
  const { layer, isPlayerView, isSatelliteTopDown } = input;
  if (!layer || !layer.visible || layer.opacity <= 0.005) return false;
  // Never serve as synthetic satellite view substrate (#1238 ATL3 coordination).
  if (isSatelliteTopDown) return false;
  if (isPlayerView && layer.playerVisible !== true) return false;
  return true;
}

export function referenceImageSourceKindLabelDe(kind: AtlasReferenceImageSourceKind): string {
  switch (kind) {
    case 'hand_drawn':
      return 'Handgezeichnet';
    case 'ai_generated':
      return 'KI-generiert';
    case 'licensed_asset':
      return 'Lizenziertes Asset';
    case 'other':
      return 'Sonstige Quelle';
  }
}
