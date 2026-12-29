/**
 * Defense-in-depth MIME allow/deny, category upload policy, and magic-byte validation
 * for LocalAssetStore and central validatedUpload (#1494).
 * Rejects active web content types and HTML/SVG/script markup on non-binary/unknown uploads,
 * and enforces magic bytes whenever a raster, GLB, or ZIP MIME is declared.
 * Location: server/src/assets/internal/asset-mime-guard.ts
 */

const BLOCKED_ACTIVE_MIME_TYPES = new Set([
  'text/html',
  'text/css',
  'text/xsl',
  'application/xhtml+xml',
  'application/xhtml',
  'text/html-sandboxed',
  'image/svg+xml',
  'text/javascript',
  'application/javascript',
  'application/x-javascript',
  'text/ecmascript',
  'application/ecmascript',
  'text/xml',
  'application/xml',
  'application/pdf',
  'application/hta',
  'application/x-httpd-php',
  'multipart/x-mixed-replace',
  'text/vbscript',
  'application/x-shockwave-flash',
]);

const RASTER_MAGIC_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const GLB_MIME_TYPE = 'model/gltf-binary';
const ZIP_MIME_TYPE = 'application/zip';
const ACTIVE_MARKUP_RE =
  /<!doctype\s+html|<html[\s/>]|<script[\s/>]|<svg[\s/>]|<\?xml[\s?]|<body[\s/>]|<iframe[\s/>]|<math[\s/>]|<embed[\s/>]|<object[\s/>]|<meta[\s/>]/i;

export type UploadCategory = 'image' | 'model3d' | 'map-data' | 'default';

export type UploadCategoryPolicy = {
  readonly allowedMimeTypes: readonly string[];
  readonly maxBytes: number;
};

export const UPLOAD_CATEGORY_POLICIES: Readonly<Record<UploadCategory, UploadCategoryPolicy>> =
  Object.freeze({
    image: Object.freeze({
      allowedMimeTypes: Object.freeze(['image/png', 'image/jpeg', 'image/webp', 'image/gif']),
      maxBytes: 10 * 1024 * 1024,
    }),
    model3d: Object.freeze({
      allowedMimeTypes: Object.freeze(['model/gltf-binary', 'model/vrm']),
      maxBytes: 50 * 1024 * 1024,
    }),
    'map-data': Object.freeze({
      allowedMimeTypes: Object.freeze([
        'application/json',
        'application/octet-stream',
        'application/zip',
        'text/plain',
      ]),
      maxBytes: 16 * 1024 * 1024,
    }),
    default: Object.freeze({
      allowedMimeTypes: Object.freeze([
        'image/png',
        'image/jpeg',
        'image/webp',
        'image/gif',
        'model/gltf-binary',
        'model/vrm',
        'application/json',
        'application/octet-stream',
        'application/zip',
        'text/plain',
      ]),
      maxBytes: 16 * 1024 * 1024,
    }),
  });

export type ValidatedUploadInput = {
  readonly bytes: Uint8Array;
  readonly contentType: string;
  readonly category?: UploadCategory;
};

export type ValidatedUploadResult =
  | { readonly ok: true; readonly contentType: string; readonly byteLength: number }
  | {
      readonly ok: false;
      readonly error:
        | 'empty-upload'
        | 'bytes-too-large'
        | 'invalid-content-type'
        | 'content-type-mismatch';
    };

export function normalizeBaseMimeType(raw: string): string {
  return raw.split(';', 1)[0]?.trim().toLowerCase() ?? '';
}

export function sniffRasterMime(bytes: Uint8Array): string | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return 'image/gif';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

export function isGlbContainer(bytes: Uint8Array): boolean {
  if (
    bytes.length < 12 ||
    bytes[0] !== 0x67 ||
    bytes[1] !== 0x6c ||
    bytes[2] !== 0x54 ||
    bytes[3] !== 0x46
  ) {
    return false;
  }
  // glTF binary version must be 2 (little-endian uint32 at offset 4).
  const version = (bytes[4]! | (bytes[5]! << 8) | (bytes[6]! << 16) | (bytes[7]! << 24)) >>> 0;
  return version === 2;
}

export function isZipArchive(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) ||
      (bytes[2] === 0x05 && bytes[3] === 0x06) ||
      (bytes[2] === 0x07 && bytes[3] === 0x08))
  );
}

function decodeMarkupSample(bytes: Uint8Array): string {
  const sampleLen = Math.min(bytes.byteLength, 2048);
  const slice = bytes.subarray(0, sampleLen);
  if (slice.length >= 2 && slice[0] === 0xff && slice[1] === 0xfe) {
    return Buffer.from(slice.subarray(2)).toString('utf16le');
  }
  if (slice.length >= 2 && slice[0] === 0xfe && slice[1] === 0xff) {
    const swapped = Buffer.from(slice.subarray(2));
    if (swapped.length % 2 === 1) {
      return Buffer.from(slice.subarray(2, slice.length - 1)).swap16().toString('utf16le');
    }
    return swapped.swap16().toString('utf16le');
  }
  let start = 0;
  if (slice.length >= 3 && slice[0] === 0xef && slice[1] === 0xbb && slice[2] === 0xbf) {
    start = 3;
  }
  const utf8 = Buffer.from(slice.subarray(start)).toString('utf8');
  // Also catch BOM-less UTF-16LE/BE ASCII-interleaved payloads (e.g. `<\0s\0c\0r\0i\0p\0t\0>`).
  if (utf8.includes('\x00')) {
    return `${utf8}\n${utf8.replace(/\x00/g, '')}`;
  }
  return utf8;
}

/** True when leading bytes resemble HTML, SVG, or XML/script active markup. */
export function looksLikeActiveMarkup(bytes: Uint8Array): boolean {
  const head = decodeMarkupSample(bytes).trimStart();
  if (head.length === 0) return false;
  return ACTIVE_MARKUP_RE.test(head);
}

export function validateStoredAssetMime(
  contentType: string,
  bytes: Uint8Array,
):
  | { readonly ok: true }
  | { readonly ok: false; readonly error: 'invalid-content-type' | 'content-type-mismatch' } {
  const baseMime = normalizeBaseMimeType(contentType);
  if (!baseMime || BLOCKED_ACTIVE_MIME_TYPES.has(baseMime) || baseMime.endsWith('+xml')) {
    return { ok: false, error: 'invalid-content-type' };
  }
  // Verify magic bytes first for binary container/image formats so valid XMP/tEXt metadata
  // inside PNG/JPEG/WebP/GLB/ZIP headers is never falsely rejected as active markup.
  if (RASTER_MAGIC_TYPES.has(baseMime)) {
    const sniffed = sniffRasterMime(bytes);
    if (sniffed !== baseMime) {
      return { ok: false, error: 'content-type-mismatch' };
    }
    return { ok: true };
  }
  if (baseMime === GLB_MIME_TYPE || baseMime === 'model/vrm') {
    if (!isGlbContainer(bytes)) {
      return { ok: false, error: 'content-type-mismatch' };
    }
    return { ok: true };
  }
  if (baseMime === ZIP_MIME_TYPE) {
    if (!isZipArchive(bytes)) {
      return { ok: false, error: 'content-type-mismatch' };
    }
    return { ok: true };
  }
  if (looksLikeActiveMarkup(bytes)) {
    return { ok: false, error: 'invalid-content-type' };
  }
  return { ok: true };
}

/**
 * Central upload validator enforcing category MIME allowlist, size ceiling, active-markup
 * rejection, and magic-byte verification (#1494). Never trusts client Content-Type alone.
 */
export function validatedUpload(input: ValidatedUploadInput): ValidatedUploadResult {
  if (!input.bytes || input.bytes.byteLength === 0) {
    return { ok: false, error: 'empty-upload' };
  }
  const categoryKey = input.category ?? 'default';
  if (!Object.hasOwn(UPLOAD_CATEGORY_POLICIES, categoryKey)) {
    return { ok: false, error: 'invalid-content-type' };
  }
  const policy = UPLOAD_CATEGORY_POLICIES[categoryKey];
  if (input.bytes.byteLength > policy.maxBytes) {
    return { ok: false, error: 'bytes-too-large' };
  }
  const baseMime = normalizeBaseMimeType(input.contentType);
  if (!baseMime || !policy.allowedMimeTypes.includes(baseMime)) {
    return { ok: false, error: 'invalid-content-type' };
  }
  const check = validateStoredAssetMime(baseMime, input.bytes);
  if (!check.ok) {
    return { ok: false, error: check.error };
  }
  return { ok: true, contentType: baseMime, byteLength: input.bytes.byteLength };
}
