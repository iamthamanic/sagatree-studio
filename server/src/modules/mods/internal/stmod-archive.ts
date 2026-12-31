/**
 * Bounded ZIP/JSON `.stmod` archive validator & test builder using Node built-ins only.
 * Location: server/src/modules/mods/internal/stmod-archive.ts
 *
 * Security invariants:
 *   - Strict bounds on archive bytes, per-entry bytes, total uncompressed bytes, file count, and ratio.
 *   - Rejects path traversal, backslashes, drive letters, NUL bytes, symlinks, encrypted & multi-disk ZIPs.
 *   - Verifies manifest.json schema, SHA-256 fileHashes, and Phase 1 extension fail-closed gate.
 */
import { createHash } from 'node:crypto';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import {
  STMOD_MAX_ARCHIVE_BYTES,
  STMOD_MAX_COMPRESSION_RATIO,
  STMOD_MAX_ENTRY_BYTES,
  STMOD_MAX_FILE_COUNT,
  STMOD_MAX_JSON_BYTES,
  STMOD_MAX_UNCOMPRESSED_BYTES,
  isSafeModRelativePath,
  parseStmodJsonDocument,
  validateModManifestV1,
  type ModValidationIssue,
  type SagaTreeModManifestV1,
  type StmodValidationPreview,
} from '../../../../../src/domains/mods/index.ts';

const SIG_LOCAL_FILE_HEADER = 0x04034b50;
const SIG_CENTRAL_DIR_HEADER = 0x02014b50;
const SIG_EOCD = 0x06054b50;
const MAX_EOCD_SEARCH_BYTES = 65557;
const S_IFMT = 0o170000;
const S_IFLNK = 0o120000;

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function isZipMagic(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

function isJsonStart(bytes: Uint8Array): boolean {
  for (let i = 0; i < Math.min(bytes.byteLength, 64); i += 1) {
    const b = bytes[i] ?? 0;
    if (b === 0x20 || b === 0x09 || b === 0x0a || b === 0x0d) continue;
    return b === 0x7b;
  }
  return false;
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.byteLength; i += 1) {
    crc ^= bytes[i] ?? 0;
    for (let bit = 0; bit < 8; bit += 1) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function findEocdOffset(buf: Buffer): number {
  const minOffset = Math.max(0, buf.byteLength - MAX_EOCD_SEARCH_BYTES);
  for (let offset = buf.byteLength - 22; offset >= minOffset; offset -= 1) {
    if (buf.readUInt32LE(offset) === SIG_EOCD) return offset;
  }
  return -1;
}

export type ParsedStmodPackage =
  | {
      readonly ok: true;
      readonly preview: StmodValidationPreview;
      readonly manifest: SagaTreeModManifestV1;
      readonly payloadJson: string | null;
      readonly archiveSha256: string;
      readonly byteSize: number;
    }
  | {
      readonly ok: false;
      readonly preview: StmodValidationPreview;
    };

function failPreview(
  format: 'zip' | 'json' | 'unknown',
  archiveSha256: string,
  byteSize: number,
  entryCount: number,
  issues: readonly ModValidationIssue[],
  warnings: readonly ModValidationIssue[] = [],
  manifest?: Partial<SagaTreeModManifestV1>,
): ParsedStmodPackage {
  return {
    ok: false,
    preview: {
      ok: false,
      format,
      archiveSha256,
      byteSize,
      entryCount,
      ...(manifest ? { manifest } : {}),
      issues,
      warnings,
    },
  };
}

function extractZipEntries(buf: Buffer):
  | { readonly ok: true; readonly files: ReadonlyMap<string, Buffer> }
  | { readonly ok: false; readonly issues: readonly ModValidationIssue[]; readonly entryCount: number } {
  const eocdOffset = findEocdOffset(buf);
  if (eocdOffset < 0) {
    return {
      ok: false,
      entryCount: 0,
      issues: [{ code: 'corrupt-zip', path: '', message: 'ZIP End-of-Central-Directory fehlt.', severity: 'error' }],
    };
  }
  const diskNo = buf.readUInt16LE(eocdOffset + 4);
  const cdDisk = buf.readUInt16LE(eocdOffset + 6);
  const cdEntriesOnDisk = buf.readUInt16LE(eocdOffset + 8);
  const cdTotalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);

  if (diskNo !== 0 || cdDisk !== 0 || cdEntriesOnDisk !== cdTotalEntries) {
    return {
      ok: false,
      entryCount: cdTotalEntries,
      issues: [{ code: 'unsupported-multidisk-zip', path: '', message: 'Multi-Disk-ZIP-Archive werden nicht unterstützt.', severity: 'error' }],
    };
  }
  if (cdTotalEntries === 0 || cdTotalEntries > STMOD_MAX_FILE_COUNT) {
    return {
      ok: false,
      entryCount: cdTotalEntries,
      issues: [{ code: 'entry-count-out-of-bounds', path: '', message: `Archiv muss 1–${STMOD_MAX_FILE_COUNT} Dateien enthalten.`, severity: 'error' }],
    };
  }
  if (cdOffset + cdSize > buf.byteLength || cdOffset > eocdOffset) {
    return {
      ok: false,
      entryCount: cdTotalEntries,
      issues: [{ code: 'corrupt-zip', path: '', message: 'Central-Directory-Grenzen ungültig.', severity: 'error' }],
    };
  }

  const files = new Map<string, Buffer>();
  const seenDataRanges: Array<[number, number]> = [];
  const issues: ModValidationIssue[] = [];
  let cursor = cdOffset;
  let totalUncompressed = 0;

  for (let i = 0; i < cdTotalEntries; i += 1) {
    if (cursor + 46 > buf.byteLength || buf.readUInt32LE(cursor) !== SIG_CENTRAL_DIR_HEADER) {
      issues.push({ code: 'corrupt-zip', path: '', message: 'Ungültiger Central-Directory-Eintrag.', severity: 'error' });
      break;
    }
    const flags = buf.readUInt16LE(cursor + 8);
    const method = buf.readUInt16LE(cursor + 10);
    const expectedCrc = buf.readUInt32LE(cursor + 16);
    const compressedSize = buf.readUInt32LE(cursor + 20);
    const uncompressedSize = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const externalAttr = buf.readUInt32LE(cursor + 38);
    const localHeaderOffset = buf.readUInt32LE(cursor + 42);

    const headerEnd = cursor + 46 + nameLen + extraLen + commentLen;
    if (headerEnd > buf.byteLength) {
      issues.push({ code: 'corrupt-zip', path: '', message: 'ZIP-Eintragsmetadaten abgeschnitten.', severity: 'error' });
      break;
    }
    const rawName = buf.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    cursor = headerEnd;

    if ((flags & 1) !== 0) {
      issues.push({ code: 'encrypted-zip-entry', path: rawName, message: 'Verschlüsselte ZIP-Einträge werden abgelehnt.', severity: 'error' });
      continue;
    }
    const unixMode = (externalAttr >>> 16) & S_IFMT;
    if (unixMode === S_IFLNK) {
      issues.push({ code: 'symlink-forbidden', path: rawName, message: 'Symbolische Links sind in .stmod verboten.', severity: 'error' });
      continue;
    }
    if (rawName.endsWith('/')) {
      const dirPath = rawName.slice(0, -1);
      if (!dirPath || !isSafeModRelativePath(dirPath)) {
        issues.push({ code: 'unsafe-path', path: rawName, message: `Unsicherer Archivpfad abgelehnt: ${rawName}`, severity: 'error' });
        continue;
      }
      if (uncompressedSize !== 0 || compressedSize !== 0) {
        issues.push({ code: 'corrupt-zip', path: rawName, message: 'Verzeichniseintrag darf keine Dateidaten enthalten.', severity: 'error' });
        continue;
      }
      continue;
    }
    if (!isSafeModRelativePath(rawName)) {
      issues.push({ code: 'unsafe-path', path: rawName, message: `Unsicherer Archivpfad abgelehnt: ${rawName}`, severity: 'error' });
      continue;
    }
    if (files.has(rawName)) {
      issues.push({ code: 'duplicate-path', path: rawName, message: 'Doppelter Dateipfad im Archiv.', severity: 'error' });
      continue;
    }
    if (method !== 0 && method !== 8) {
      issues.push({ code: 'unsupported-compression', path: rawName, message: `Nicht unterstützte ZIP-Methode: ${method}.`, severity: 'error' });
      continue;
    }
    if (uncompressedSize > STMOD_MAX_ENTRY_BYTES) {
      issues.push({ code: 'entry-too-large', path: rawName, message: `Datei überschreitet Einzel-Limit (${STMOD_MAX_ENTRY_BYTES} Bytes).`, severity: 'error' });
      continue;
    }
    const remainingBudget = STMOD_MAX_UNCOMPRESSED_BYTES - totalUncompressed;
    if (uncompressedSize > remainingBudget) {
      issues.push({ code: 'archive-uncompressed-too-large', path: rawName, message: `Gesamtgröße überschreitet ${STMOD_MAX_UNCOMPRESSED_BYTES} Bytes.`, severity: 'error' });
      break;
    }
    if (compressedSize > 0 && uncompressedSize / compressedSize > STMOD_MAX_COMPRESSION_RATIO) {
      issues.push({ code: 'compression-ratio-exceeded', path: rawName, message: 'Kompressionsrate überschreitet Sicherheitslimit (ZIP-Bomb-Schutz).', severity: 'error' });
      break;
    }
    if (localHeaderOffset + 30 > buf.byteLength || buf.readUInt32LE(localHeaderOffset) !== SIG_LOCAL_FILE_HEADER) {
      issues.push({ code: 'corrupt-zip', path: rawName, message: 'Lokaler ZIP-Header fehlt oder beschädigt.', severity: 'error' });
      break;
    }
    const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buf.byteLength || dataEnd > cdOffset) {
      issues.push({ code: 'corrupt-zip', path: rawName, message: 'Komprimierte Dateidaten außerhalb der Archivgrenzen.', severity: 'error' });
      break;
    }
    if (compressedSize > 0 && seenDataRanges.some(([s, e]) => dataStart < e && dataEnd > s)) {
      issues.push({ code: 'overlapping-zip-entry', path: rawName, message: 'Überlappende ZIP-Dateieinträge werden abgelehnt.', severity: 'error' });
      break;
    }
    if (compressedSize > 0) {
      seenDataRanges.push([dataStart, dataEnd]);
    }

    const compressedSlice = buf.subarray(dataStart, dataEnd);
    const maxAllowed = Math.min(uncompressedSize, STMOD_MAX_ENTRY_BYTES, remainingBudget);
    let content: Buffer;
    try {
      content =
        method === 0
          ? Buffer.from(compressedSlice)
          : inflateRawSync(compressedSlice, { maxOutputLength: Math.max(1, maxAllowed) });
    } catch {
      issues.push({ code: 'zip-inflate-failed', path: rawName, message: 'Datei konnte nicht sicher entpackt werden (Größenlimit oder defekt).', severity: 'error' });
      break;
    }

    if (content.byteLength !== uncompressedSize) {
      issues.push({ code: 'size-mismatch', path: rawName, message: 'Entpackte Dateigröße stimmt nicht mit Header überein.', severity: 'error' });
      break;
    }
    if (content.byteLength > remainingBudget) {
      issues.push({ code: 'archive-uncompressed-too-large', path: rawName, message: 'Entpacktes Gesamtlimit überschritten.', severity: 'error' });
      break;
    }
    if (crc32(content) !== expectedCrc) {
      issues.push({ code: 'crc-mismatch', path: rawName, message: 'CRC-Prüfsumme stimmt nicht überein.', severity: 'error' });
      continue;
    }

    totalUncompressed += content.byteLength;
    files.set(rawName, content);
  }

  if (issues.length > 0) {
    return { ok: false, issues, entryCount: cdTotalEntries };
  }
  return { ok: true, files };
}

export function parseAndValidateStmodBytes(
  bytes: Uint8Array,
  options?: { readonly forPhase1Import?: boolean },
): ParsedStmodPackage {
  const byteSize = bytes.byteLength;
  const archiveSha256 = sha256Hex(bytes);

  if (byteSize === 0) {
    return failPreview('unknown', archiveSha256, byteSize, 0, [
      { code: 'empty-archive', path: '', message: 'Die hochgeladene Datei ist leer.', severity: 'error' },
    ]);
  }
  if (byteSize > STMOD_MAX_ARCHIVE_BYTES) {
    return failPreview('unknown', archiveSha256, byteSize, 0, [
      {
        code: 'archive-too-large',
        path: '',
        message: `Paket überschreitet das Größenlimit von ${STMOD_MAX_ARCHIVE_BYTES} Bytes.`,
        severity: 'error',
      },
    ]);
  }

  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  if (isZipMagic(buf)) {
    const extracted = extractZipEntries(buf);
    if (!extracted.ok) {
      return failPreview('zip', archiveSha256, byteSize, extracted.entryCount, extracted.issues);
    }
    const manifestBytes = extracted.files.get('manifest.json');
    if (!manifestBytes) {
      return failPreview('zip', archiveSha256, byteSize, extracted.files.size, [
        { code: 'missing-manifest', path: 'manifest.json', message: 'Archiv enthält keine manifest.json im Wurzelverzeichnis.', severity: 'error' },
      ]);
    }
    if (manifestBytes.byteLength > STMOD_MAX_JSON_BYTES) {
      return failPreview('zip', archiveSha256, byteSize, extracted.files.size, [
        { code: 'manifest-too-large', path: 'manifest.json', message: 'manifest.json überschreitet 1 MiB.', severity: 'error' },
      ]);
    }
    let parsedManifest: unknown;
    try {
      parsedManifest = JSON.parse(manifestBytes.toString('utf8'));
    } catch {
      return failPreview('zip', archiveSha256, byteSize, extracted.files.size, [
        { code: 'invalid-json', path: 'manifest.json', message: 'manifest.json ist kein gültiges JSON.', severity: 'error' },
      ]);
    }
    const validated = validateModManifestV1(parsedManifest, options);
    if (!validated.ok) {
      return failPreview(
        'zip',
        archiveSha256,
        byteSize,
        extracted.files.size,
        validated.issues,
        validated.warnings,
        validated.manifest,
      );
    }
    const manifest = validated.manifest;
    const integrityIssues: ModValidationIssue[] = [];

    if (manifest.fileHashes) {
      for (const [relPath, expectedHex] of Object.entries(manifest.fileHashes)) {
        const entry = extracted.files.get(relPath);
        if (!entry) {
          integrityIssues.push({
            code: 'missing-hashed-file',
            path: relPath,
            message: `In fileHashes deklarierte Datei fehlt: ${relPath}.`,
            severity: 'error',
          });
          continue;
        }
        const actualHex = sha256Hex(entry);
        if (actualHex !== expectedHex) {
          integrityIssues.push({
            code: 'file-hash-mismatch',
            path: relPath,
            message: `SHA-256-Prüfsumme stimmt für ${relPath} nicht überein.`,
            severity: 'error',
          });
        }
      }
    }

    let payloadJson: string | null = null;
    const dataEntryPath =
      manifest.kind === 'look' ? manifest.entrypoints.look : manifest.kind === 'rules' ? manifest.entrypoints.rules : undefined;
    if (dataEntryPath) {
      const entry = extracted.files.get(dataEntryPath);
      if (!entry) {
        integrityIssues.push({
          code: 'missing-entrypoint-file',
          path: dataEntryPath,
          message: `Entrypoint-Datei fehlt im Archiv: ${dataEntryPath}.`,
          severity: 'error',
        });
      } else if (entry.byteLength > STMOD_MAX_JSON_BYTES) {
        integrityIssues.push({
          code: 'entrypoint-too-large',
          path: dataEntryPath,
          message: `Entrypoint-JSON überschreitet ${STMOD_MAX_JSON_BYTES} Bytes.`,
          severity: 'error',
        });
      } else {
        try {
          const text = entry.toString('utf8');
          JSON.parse(text);
          payloadJson = text;
        } catch {
          integrityIssues.push({
            code: 'invalid-entrypoint-json',
            path: dataEntryPath,
            message: `Entrypoint ${dataEntryPath} ist kein gültiges JSON.`,
            severity: 'error',
          });
        }
      }
    }

    if (integrityIssues.length > 0) {
      return failPreview(
        'zip',
        archiveSha256,
        byteSize,
        extracted.files.size,
        integrityIssues,
        validated.warnings,
        manifest,
      );
    }

    return {
      ok: true,
      manifest,
      payloadJson,
      archiveSha256,
      byteSize,
      preview: {
        ok: true,
        format: 'zip',
        archiveSha256,
        byteSize,
        entryCount: extracted.files.size,
        manifest,
        issues: [],
        warnings: validated.warnings,
      },
    };
  }

  if (isJsonStart(buf)) {
    if (byteSize > STMOD_MAX_JSON_BYTES) {
      return failPreview('json', archiveSha256, byteSize, 1, [
        { code: 'json-size-out-of-bounds', path: '', message: `JSON-Manifest überschreitet ${STMOD_MAX_JSON_BYTES} Bytes.`, severity: 'error' },
      ]);
    }
    const parsed = parseStmodJsonDocument(buf.toString('utf8'), options);
    if (!parsed.ok) {
      return failPreview(
        'json',
        archiveSha256,
        byteSize,
        1,
        parsed.issues,
        parsed.warnings,
        parsed.manifest,
      );
    }
    const payloadJson = parsed.payload ? JSON.stringify(parsed.payload) : null;
    return {
      ok: true,
      manifest: parsed.manifest,
      payloadJson,
      archiveSha256,
      byteSize,
      preview: {
        ok: true,
        format: 'json',
        archiveSha256,
        byteSize,
        entryCount: 1,
        manifest: parsed.manifest,
        issues: [],
        warnings: parsed.warnings,
      },
    };
  }

  return failPreview('unknown', archiveSha256, byteSize, 0, [
    {
      code: 'unsupported-archive-format',
      path: '',
      message: 'Nur .stmod (ZIP) oder gültige JSON-Manifeste werden unterstützt.',
      severity: 'error',
    },
  ]);
}

/** Deterministic ZIP builder for `.stmod` self-tests and E2E fixtures (uses zlib deflateRawSync). */
export function buildStmodZipBuffer(files: Readonly<Record<string, Uint8Array | string>>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const [rawName, rawValue] of Object.entries(files)) {
    const nameBuf = Buffer.from(rawName, 'utf8');
    const dataBuf = typeof rawValue === 'string' ? Buffer.from(rawValue, 'utf8') : Buffer.from(rawValue);
    const isDirEntry = rawName.endsWith('/') && dataBuf.byteLength === 0;
    const method = isDirEntry ? 0 : 8;
    const compressed = isDirEntry ? Buffer.alloc(0) : deflateRawSync(dataBuf);
    const checksum = crc32(dataBuf);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(SIG_LOCAL_FILE_HEADER, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressed.byteLength, 18);
    localHeader.writeUInt32LE(dataBuf.byteLength, 22);
    localHeader.writeUInt16LE(nameBuf.byteLength, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(SIG_CENTRAL_DIR_HEADER, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressed.byteLength, 20);
    centralHeader.writeUInt32LE(dataBuf.byteLength, 24);
    centralHeader.writeUInt16LE(nameBuf.byteLength, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.byteLength + nameBuf.byteLength + compressed.byteLength;
  }

  const centralBuf = Buffer.concat(centralParts);
  const entryCount = Object.keys(files).length;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(SIG_EOCD, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entryCount, 8);
  eocd.writeUInt16LE(entryCount, 10);
  eocd.writeUInt32LE(centralBuf.byteLength, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}
