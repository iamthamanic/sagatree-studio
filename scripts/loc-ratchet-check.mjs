/**
 * loc-ratchet-check — Hard 800-LOC limit for new product files under src/ and server/src/,
 * plus a shrink-only ratchet (.qa/loc-ratchet.json) for existing files > 800 LOC.
 * Location: scripts/loc-ratchet-check.mjs
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

export const MAX_NEW_PRODUCT_FILE_LOC = 800;
export const DEFAULT_LOC_RATCHET_REL = '.qa/loc-ratchet.json';

const PRODUCT_ROOTS = ['src', 'server/src'];
const PRODUCT_EXT_RE = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
const EXCLUDED_PATH_RE =
  /(?:^|\/)(?:node_modules|__tests__)(?:\/|$)|^src\/lib\/i18n\/locales(?:\/|$)|\.(?:test|spec)\.[^/]+$/;

export function countNormalizedLines(content) {
  const normalized = content.replace(/\r\n/g, '\n');
  if (normalized.length === 0) return 0;
  return normalized.split('\n').length - (normalized.endsWith('\n') ? 1 : 0);
}

export function isExcludedProductPath(relPath) {
  return EXCLUDED_PATH_RE.test(relPath);
}

export function collectProductCodeFiles(rootDir) {
  const results = [];
  function walk(absDir) {
    if (!existsSync(absDir)) return;
    for (const entry of readdirSync(absDir, { withFileTypes: true })) {
      const absPath = join(absDir, entry.name);
      const relPath = relative(rootDir, absPath).replace(/\\/g, '/');
      if (isExcludedProductPath(relPath)) continue;
      if (entry.isDirectory()) {
        walk(absPath);
      } else if (entry.isFile() && PRODUCT_EXT_RE.test(entry.name)) {
        const loc = countNormalizedLines(readFileSync(absPath, 'utf8'));
        results.push({ file: relPath, loc });
      }
    }
  }
  for (const relRoot of PRODUCT_ROOTS) {
    walk(join(rootDir, relRoot));
  }
  results.sort((a, b) => a.file.localeCompare(b.file));
  return results;
}

export function loadLocRatchet(ratchetPath) {
  if (!existsSync(ratchetPath)) {
    return { missing: true, error: 'missing loc-ratchet baseline', files: new Map() };
  }
  try {
    const raw = JSON.parse(readFileSync(ratchetPath, 'utf8'));
    if (
      !raw ||
      typeof raw !== 'object' ||
      Array.isArray(raw) ||
      raw.schemaVersion !== 1 ||
      typeof raw.maxNewFileLoc !== 'number' ||
      raw.maxNewFileLoc !== MAX_NEW_PRODUCT_FILE_LOC ||
      !raw.files ||
      typeof raw.files !== 'object' ||
      Array.isArray(raw.files)
    ) {
      return { missing: false, error: 'malformed loc-ratchet baseline', files: new Map() };
    }
    const map = new Map();
    for (const [file, maxLoc] of Object.entries(raw.files)) {
      if (
        !PRODUCT_ROOTS.some((prefix) => file.startsWith(`${prefix}/`)) ||
        file.includes('\\') ||
        file.includes('..')
      ) {
        return {
          missing: false,
          error: `invalid loc-ratchet path: ${file}`,
          files: new Map(),
        };
      }
      if (typeof maxLoc !== 'number' || !Number.isInteger(maxLoc) || maxLoc <= MAX_NEW_PRODUCT_FILE_LOC) {
        return {
          missing: false,
          error: `invalid loc-ratchet entry for ${file}: ${String(maxLoc)}`,
          files: new Map(),
        };
      }
      map.set(file, maxLoc);
    }
    return { missing: false, error: null, files: map };
  } catch {
    return { missing: false, error: 'unparseable loc-ratchet baseline', files: new Map() };
  }
}

export function checkLocRatchet(rootDir, ratchetPath = join(rootDir, DEFAULT_LOC_RATCHET_REL)) {
  const baseline = loadLocRatchet(ratchetPath);
  const violations = [];
  if (baseline.error) {
    violations.push({
      file: relative(rootDir, ratchetPath).replace(/\\/g, '/') || ratchetPath,
      rule: baseline.error,
      scope: 'loc-ratchet',
    });
    return {
      violations,
      counts: { scanned: 0, over800: 0, over1000: 0, over1200: 0, pinned: 0 },
    };
  }

  const productFiles = collectProductCodeFiles(rootDir);
  const actualByFile = new Map(productFiles.map((entry) => [entry.file, entry.loc]));
  let over800 = 0;
  let over1000 = 0;
  let over1200 = 0;
  for (const { file, loc } of productFiles) {
    if (loc > 800) over800 += 1;
    if (loc > 1000) over1000 += 1;
    if (loc > 1200) over1200 += 1;
    const pinnedMax = baseline.files.get(file);
    if (pinnedMax === undefined) {
      if (loc > MAX_NEW_PRODUCT_FILE_LOC) {
        violations.push({
          file,
          rule: `file length ${loc} LOC exceeds ${MAX_NEW_PRODUCT_FILE_LOC} LOC maximum for new/unpinned product files`,
          scope: 'loc-ratchet',
        });
      }
    } else if (loc > pinnedMax) {
      violations.push({
        file,
        rule: `file length ${loc} LOC grew above loc-ratchet baseline of ${pinnedMax} LOC (files > ${MAX_NEW_PRODUCT_FILE_LOC} LOC may only shrink)`,
        scope: 'loc-ratchet',
      });
    }
  }
  for (const [pinnedFile] of baseline.files) {
    const actualLoc = actualByFile.get(pinnedFile);
    if (actualLoc === undefined) {
      violations.push({
        file: pinnedFile,
        rule: 'stale loc-ratchet entry (file no longer exists or is excluded); prune it from .qa/loc-ratchet.json',
        scope: 'loc-ratchet',
      });
    } else if (actualLoc <= MAX_NEW_PRODUCT_FILE_LOC) {
      violations.push({
        file: pinnedFile,
        rule: `stale loc-ratchet entry (${actualLoc} LOC <= ${MAX_NEW_PRODUCT_FILE_LOC} LOC); prune it to lock in reduction`,
        scope: 'loc-ratchet',
      });
    }
  }

  return {
    violations,
    counts: {
      scanned: productFiles.length,
      over800,
      over1000,
      over1200,
      pinned: baseline.files.size,
    },
  };
}

export function buildLocRatchetSnapshot(rootDir) {
  const entries = collectProductCodeFiles(rootDir)
    .filter((entry) => entry.loc > MAX_NEW_PRODUCT_FILE_LOC)
    .sort((a, b) => a.file.localeCompare(b.file));
  const files = {};
  for (const entry of entries) {
    files[entry.file] = entry.loc;
  }
  return {
    schemaVersion: 1,
    maxNewFileLoc: MAX_NEW_PRODUCT_FILE_LOC,
    files,
  };
}
