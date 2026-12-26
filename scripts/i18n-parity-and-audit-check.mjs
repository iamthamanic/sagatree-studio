#!/usr/bin/env node
/**
 * Deterministic full-app DE/EN i18n parity & hardcoded-German UI audit gate.
 *
 * Checks:
 * 1. 100% key parity between `de` and `en` across ALL namespaces.
 * 2. Zero empty/whitespace values in `de` or `en`.
 * 3. 100% single-brace `{placeholder}` parity matching src/lib/i18n/core.ts
 *    AND rejects accidental `{{double}}` mustache placeholders.
 * 4. Zero unused/dead keys in the 4 swarm namespaces
 *    (`shellHub`, `libraryItems`, `sagaSession`, `worldTools`).
 * 5. Zero obvious hardcoded German UI strings in JSX text nodes, `label=`,
 *    `placeholder=`, `aria-label=`, `title=`, and `toast.*(...)` across the
 *    audited scope trees (excluding parallel-owned areas: character, world/atlas,
 *    ai-assistant, lorekeeper).
 *
 * Location: scripts/i18n-parity-and-audit-check.mjs
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const outdir = join(root, 'node_modules', '.cache', 'i18n-parity-and-audit');
mkdirSync(outdir, { recursive: true });

function fail(msg) {
  console.error(`FAIL: ${msg}`);
  process.exit(1);
}

function check(cond, msg) {
  if (!cond) fail(msg);
}

const esbuild =
  [
    join(root, 'node_modules', '.bin', 'esbuild'),
    join(root, 'node_modules', 'esbuild', 'bin', 'esbuild'),
  ].find((p) => existsSync(p)) ?? null;
check(esbuild, 'esbuild binary not found');

const bundlePath = join(outdir, 'locales.mjs');
execFileSync(
  esbuild,
  [
    join(root, 'src/lib/i18n/locales/index.ts'),
    '--bundle',
    '--platform=node',
    '--format=esm',
    `--outfile=${bundlePath}`,
  ],
  { stdio: 'inherit' },
);
const { MESSAGES, NAMESPACE_KEYS } = await import(pathToFileURL(bundlePath).href);

// 1. Key parity across ALL namespaces
const deNamespaces = Object.keys(NAMESPACE_KEYS.de).sort();
const enNamespaces = Object.keys(NAMESPACE_KEYS.en).sort();
check(
  JSON.stringify(deNamespaces) === JSON.stringify(enNamespaces),
  `namespace list mismatch: DE=[${deNamespaces.join(',')}] EN=[${enNamespaces.join(',')}]`,
);

for (const ns of deNamespaces) {
  const deList = NAMESPACE_KEYS.de[ns];
  const enList = NAMESPACE_KEYS.en[ns];
  check(Array.isArray(deList) && deList.length > 0, `namespace ${ns} missing or empty in DE`);
  check(Array.isArray(enList) && enList.length > 0, `namespace ${ns} missing or empty in EN`);
  const deSet = new Set(deList);
  const enSet = new Set(enList);
  for (const k of deSet) {
    check(enSet.has(k), `missing EN key for ${ns}.${k}`);
  }
  for (const k of enSet) {
    check(deSet.has(k), `extra EN key not in DE: ${ns}.${k}`);
  }
}

const deKeys = Object.keys(MESSAGES.de);
const enKeys = Object.keys(MESSAGES.en);
check(deKeys.length === enKeys.length, `total key count mismatch: DE=${deKeys.length}, EN=${enKeys.length}`);

// 2 & 3. Non-empty values, single-brace placeholder parity, no {{double}} braces
function extractPlaceholders(str) {
  const matches = new Set();
  for (const m of str.matchAll(/\{([a-zA-Z0-9_.-]+)\}/g)) {
    if (m[1]) matches.add(m[1]);
  }
  return [...matches].sort().join(',');
}

const DOUBLE_BRACE_RE = /\{\{[^{}]+\}\}/;
for (const key of deKeys) {
  const deVal = MESSAGES.de[key];
  const enVal = MESSAGES.en[key];
  check(typeof deVal === 'string' && deVal.trim().length > 0, `empty DE value for ${key}`);
  check(typeof enVal === 'string' && enVal.trim().length > 0, `empty EN value for ${key}`);
  check(!DOUBLE_BRACE_RE.test(deVal), `forbidden {{double}} placeholder in DE ${key}: ${deVal}`);
  check(!DOUBLE_BRACE_RE.test(enVal), `forbidden {{double}} placeholder in EN ${key}: ${enVal}`);
  const dePh = extractPlaceholders(deVal);
  const enPh = extractPlaceholders(enVal);
  check(dePh === enPh, `placeholder mismatch for ${key}: DE(${dePh}) vs EN(${enPh})`);
}

// 4. Zero dead/unused keys across the 4 swarm namespaces
function collectFiles(dir, extRe, acc = []) {
  if (!existsSync(dir)) return acc;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      collectFiles(full, extRe, acc);
    } else if (extRe.test(entry)) {
      acc.push(full);
    }
  }
  return acc;
}

const AUDITED_SCOPES = [
  'src/app/shell',
  'src/app/dashboard',
  'src/app/marketplace',
  'src/app/download',
  'src/app/profile',
  'src/app/library',
  'src/app/items',
  'src/app/look',
  'src/app/npc-creature',
  'src/app/media',
  'src/app/rulesets',
  'src/app/saga',
  'src/app/project',
  'src/app/session',
  'src/app/world/item-catalog',
  'src/app/world/map',
  'src/app/world/npc-creature-catalog',
  'src/app/world/places',
  'src/app/world/profile-editor',
];

const scopedFiles = AUDITED_SCOPES.flatMap((rel) => collectFiles(join(root, rel), /\.(ts|tsx)$/));
const scopedSource = scopedFiles.map((f) => readFileSync(f, 'utf8')).join('\n');

// Extract dynamic prefix expressions used with template literals like t(`ns.group.${id}`)
const dynamicPrefixes = [];
for (const m of scopedSource.matchAll(/`((?:shellHub|libraryItems|sagaSession|worldTools)\.[a-zA-Z0-9_.-]+\.)\$\{/g)) {
  if (m[1]) dynamicPrefixes.push(m[1]);
}
const uniqueDynamicPrefixes = [...new Set(dynamicPrefixes)];

const SWARM_NAMESPACES = ['shellHub', 'libraryItems', 'sagaSession', 'worldTools'];
const unusedKeys = [];
for (const ns of SWARM_NAMESPACES) {
  for (const sub of NAMESPACE_KEYS.de[ns]) {
    const fullKey = `${ns}.${sub}`;
    const coveredByLiteral = scopedSource.includes(`'${fullKey}'`) || scopedSource.includes(`"${fullKey}"`) || scopedSource.includes(`\`${fullKey}\``);
    const coveredByDynamic = uniqueDynamicPrefixes.some((p) => fullKey.startsWith(p));
    if (!coveredByLiteral && !coveredByDynamic) {
      unusedKeys.push(fullKey);
    }
  }
}
check(
  unusedKeys.length === 0,
  `unused keys in swarm namespaces (${unusedKeys.length}): ${unusedKeys.slice(0, 20).join(', ')}`,
);

// 5. Hardcoded German UI string scan across audited JSX/TSX scopes
const GERMAN_UI_WORD_RE =
  /\b(?:Einstellungen|Gegenstände|Gegenstand|Übersicht|Abbrechen|Speichern|Löschen|Anlegen|Bearbeiten|Zurück|Welt|Karte|Suche|Suchen|Erstellen|Schließen|Öffnen|Hinzufügen|Entfernen|Bestätigen|Weiter|Fertig|Laden|Fehler|Keine|Keinen|Keiner|Neuer|Neue|Neues|Abenteuer|Charakter|Charaktere|Sitzung|Spieltisch|Bibliothek|Anmelden|Abmelden|Registrieren|Passwort|Benutzername|Darstellung|Sprache|Vorschau|Unbekannt|Wird geladen)\b/;
const GERMAN_UMLAUT_WORD_RE = /[A-Za-zÄÖÜäöüß]*[äöüÄÖÜß][A-Za-zÄÖÜäöüß]*/;

// Strip comments line-by-line while preserving line numbers
function stripLineComments(src) {
  let inBlock = false;
  return src.split('\n').map((line) => {
    let out = '';
    let i = 0;
    let inStr = null;
    while (i < line.length) {
      const ch = line[i];
      const next = line[i + 1];
      if (inBlock) {
        if (ch === '*' && next === '/') {
          inBlock = false;
          i += 2;
        } else {
          i += 1;
        }
        continue;
      }
      if (inStr) {
        if (ch === '\\') {
          out += ch + (next ?? '');
          i += 2;
          continue;
        }
        if (ch === inStr) inStr = null;
        out += ch;
        i += 1;
        continue;
      }
      if (ch === '/' && next === '*') {
        inBlock = true;
        i += 2;
        continue;
      }
      if (ch === '/' && next === '/') {
        break;
      }
      if (ch === "'" || ch === '"' || ch === '`') {
        inStr = ch;
      }
      out += ch;
      i += 1;
    }
    return out;
  });
}

function isSuspiciousGermanText(text) {
  const cleaned = text.trim();
  if (!cleaned || cleaned.length < 2) return false;
  return GERMAN_UI_WORD_RE.test(cleaned) || GERMAN_UMLAUT_WORD_RE.test(cleaned);
}

const ATTR_LITERAL_RE =
  /\b(?:label|placeholder|aria-label|title|alt|description)\s*=\s*(?:"([^"]+)"|'([^']+)'|\{\s*(?:"([^"]+)"|'([^']+)')\s*\})/g;
const TOAST_LITERAL_RE =
  /\btoast(?:\.(?:success|error|info|warning|message|loading))?\s*\(\s*(?:"([^"]+)"|'([^']+)'|`([^`$]+)`)/g;
const JSX_TEXT_RE = />([^<>{}]+)</g;

const violations = [];
for (const absPath of scopedFiles) {
  if (!absPath.endsWith('.tsx')) continue;
  const rel = relative(root, absPath).replace(/\\/g, '/');
  const lines = stripLineComments(readFileSync(absPath, 'utf8'));

  lines.forEach((line, idx) => {
    const lineNo = idx + 1;
    if (/^\s*import\s/.test(line)) return;
    if (/\{\/\*.*\*\/\}/.test(line) && !/>[^<{}]*[äöüÄÖÜß]/.test(line.replace(/\{\/\*.*?\*\/\}/g, ''))) {
      // Ignore pure JSX comment lines
      return;
    }
    const lineNoJsxComments = line.replace(/\{\/\*.*?\*\/\}/g, '');

    for (const m of lineNoJsxComments.matchAll(ATTR_LITERAL_RE)) {
      const val = m[1] ?? m[2] ?? m[3] ?? m[4] ?? '';
      if (isSuspiciousGermanText(val)) {
        violations.push(`${rel}:${lineNo}: attr="${val.trim()}"`);
      }
    }

    for (const m of lineNoJsxComments.matchAll(TOAST_LITERAL_RE)) {
      const val = m[1] ?? m[2] ?? m[3] ?? '';
      if (isSuspiciousGermanText(val)) {
        violations.push(`${rel}:${lineNo}: toast("${val.trim()}")`);
      }
    }

    for (const m of lineNoJsxComments.matchAll(JSX_TEXT_RE)) {
      const val = (m[1] ?? '').trim();
      // Skip TypeScript generics / arrow function syntax artifacts
      if (!val || /[=;&|]/.test(val)) continue;
      if (isSuspiciousGermanText(val)) {
        violations.push(`${rel}:${lineNo}: jsx="${val}"`);
      }
    }
  });
}

if (violations.length > 0) {
  console.error(`FAIL: ${violations.length} potential hardcoded German UI string(s) in audited TSX scopes:`);
  for (const v of violations.slice(0, 60)) {
    console.error(`  ${v}`);
  }
  if (violations.length > 60) {
    console.error(`  ... and ${violations.length - 60} more.`);
  }
  process.exit(1);
}

console.log(
  `PASS: i18n-parity-and-audit-check (${deNamespaces.length} namespaces, ${deKeys.length} DE/EN keys, 0 missing, 0 empty, 0 {{double}}, 0 unused swarm keys, 0 hardcoded German UI strings in ${scopedFiles.filter((f) => f.endsWith('.tsx')).length} TSX files)`,
);
