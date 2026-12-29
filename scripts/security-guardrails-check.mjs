#!/usr/bin/env node
/**
 * security-guardrails-check — Static "Secure by Default" checks (#1494).
 * Runs inside scripts/architecture-boundary-check.mjs (and therefore npm run test-gate)
 * with zero ESLint dependency:
 *   1. Blocks VITE_* env vars matching secret/key/token/password/private/auth tokens
 *      (underscore-bounded; explicit tiny allowlist: VITE_SAGATREE_HOST_AUTH_URL).
 *   2. Blocks raw HTML/XSS and dynamic code-exec sinks in src/
 *      (explicit ratchet allowlist for retiring prototype3d + shadcn chart style tag).
 *   3. Blocks node:fs/fs imports, direct fs writes, and assets/internal imports in server/src/api/**.
 *   4. Blocks unsafe `${...}` template interpolation inside `.prepare(...)`, `.exec(...)`,
 *      and `sql.raw(...)` across server/src/** (allows pure `?` placeholders, compile-time
 *      ALL_CAPS constants, and an explicit frozen allowlist of 5 legacy migration/internal files).
 * Location: scripts/security-guardrails-check.mjs
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const CODE_EXT_RE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
const TEST_FILE_RE = /(?:^|\/)(?:__tests__)(?:\/|$)|\.(?:test|spec)\.[^/]+$/;

export const ALLOWED_VITE_AUTH_ENV_VARS = new Set(['VITE_SAGATREE_HOST_AUTH_URL']);

/**
 * Explicit retiring / narrow allowlist for XSS-like patterns in src/.
 * Never add new entries here — fix sinks to use React JSX or DOM textContent instead.
 */
export const ALLOWED_SRC_XSS_FILES = new Map([
  [
    'src/app/world/atlas/unified/prototype3d/atlas-prototype-runtime.mjs',
    'retiring legacy prototype runtime (no new sinks allowed elsewhere)',
  ],
  [
    'src/shared/ui/chart.tsx',
    'shadcn/recharts static CSS variable <style> injector',
  ],
]);

/**
 * Explicit frozen allowlist of existing server files that interpolate static table/clause
 * identifiers into SQL template strings (never add user-input files here).
 */
export const ALLOWED_SQL_TEMPLATE_FILES = new Set([
  'server/src/migration/bundles/import-bundle.ts',
  'server/src/migration/cutover/parity-window.ts',
  'server/src/migration/postgres/dry-run.ts',
  'server/src/modules/inventory/internal/inventory-infra-store.ts',
  'server/src/modules/session/internal/session-solavis-stage-resolver.ts',
]);

// Safe SQL template interpolation expressions: `?` placeholders or compile-time ALL_CAPS constants.
const SAFE_SQL_INTERPOLATION_RE =
  /^(?:placeholders|ph|ownerPlaceholders|placePh|[A-Z][A-Z0-9_]*|SQLITE_HOST_POLICY\.[A-Za-z0-9_]+|[\w.]+\.map\(\(\)\s*=>\s*'\?'\)\.join\(',\s*'\))$/;

// Underscore-bounded so benign names like VITE_KEYBOARD_* or VITE_AUTHOR_* do not false-positive.
const VITE_SECRET_RE =
  /\bVITE_(?:[A-Z0-9]+_)*(?:SECRET|TOKEN|KEY|APIKEY|AUTHTOKEN|PASSWORD|PASSWD|PRIVATE|AUTH|BEARER|CREDENTIAL)(?:_[A-Z0-9]+)*\b/g;

const XSS_SINK_RULES = [
  { label: 'innerHTML', pattern: /\.innerHTML\b|\[\s*['"`]innerHTML['"`]\s*\]/ },
  { label: 'outerHTML', pattern: /\.outerHTML\b|\[\s*['"`]outerHTML['"`]\s*\]/ },
  { label: 'insertAdjacentHTML()', pattern: /\.insertAdjacentHTML\s*\(/ },
  { label: 'createContextualFragment()', pattern: /\.createContextualFragment\s*\(/ },
  { label: 'document.write()', pattern: /\bdocument\.writeln?\s*\(/ },
  { label: 'dangerouslySetInnerHTML', pattern: /\bdangerouslySetInnerHTML\b/ },
  { label: 'iframe.srcdoc', pattern: /\.srcdoc\b/ },
  { label: 'eval()', pattern: /(?:^|[^\w$])(?:(?:window|globalThis|self)\.)?eval\s*\(/ },
  { label: 'indirect eval', pattern: /\(\s*0\s*,\s*eval\s*\)/ },
  { label: 'new Function() / Function()', pattern: /(?:^|[^\w$.])(?:new\s+)?(?:(?:window|globalThis|self)\.)?Function\s*\(/ },
];

const API_DIRECT_STORAGE_RULES = [
  {
    label: 'direct fs import in server/src/api/',
    pattern:
      /(?:from\s+|import\s*\(|require\s*\(|getBuiltinModule\s*\()\s*['"`](?:node:)?fs(?:\/promises)?['"`]/,
  },
  {
    label: 'direct fs write in server/src/api/',
    pattern:
      /\b(?:writeFile|writeFileSync|writeSync|appendFile|appendFileSync|createWriteStream|unlinkSync|renameSync|copyFileSync|mkdirSync|rmSync|rmdirSync|truncateSync)\b|\b(?:fs|fsPromises|fsp)\.(?:unlink|rename|copyFile|mkdir|rm|rmdir|truncate)\s*\(/,
  },
  {
    label: 'direct assets/internal import in server/src/api/',
    pattern: /(?:from\s+|import\s*\(|require\s*\()\s*['"`][^'"`]*assets\/(?:\.\/)*internal\//,
  },
];

const SQL_TEMPLATE_CALL_RE = /(?:\.(?:prepare|exec)|\bsql\.raw)\s*\(\s*`([^`]*\$\{[^`]*)`/gs;

/** Strip JS/TS single-line and block comments while preserving line numbers. */
function stripCommentsPreservingLines(source) {
  let out = '';
  let i = 0;
  const n = source.length;
  while (i < n) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === '/' && next === '/') {
      while (i < n && source[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') out += '\n';
        i += 1;
      }
      i += 2;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      out += ch;
      i += 1;
      while (i < n) {
        const c = source[i];
        out += c;
        if (c === '\\' && i + 1 < n) {
          i += 1;
          out += source[i];
        } else if (c === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function lineNumberAt(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function walkCodeFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist' || entry === 'build' || entry === '.git') continue;
    const full = join(dir, entry);
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      walkCodeFiles(full, out);
    } else if (st.isFile() && CODE_EXT_RE.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

function toPosixRel(rootDir, absPath) {
  return relative(rootDir, absPath).replace(/\\/g, '/');
}

export function checkSecurityGuardrails(rootDir = process.cwd()) {
  const violations = [];
  const srcDir = join(rootDir, 'src');
  const apiDir = join(rootDir, 'server/src/api');
  const serverSrcDir = join(rootDir, 'server/src');

  const srcFiles = walkCodeFiles(srcDir);
  const viteTargets = [...srcFiles];
  for (const rel of ['.env.example', 'vite.config.ts', 'index.html']) {
    const abs = join(rootDir, rel);
    if (existsSync(abs)) viteTargets.push(abs);
  }

  for (const abs of viteTargets) {
    const rel = toPosixRel(rootDir, abs);
    const raw = readFileSync(abs, 'utf8');
    const isEnvFile = rel.endsWith('.env.example');
    const isHtmlFile = rel.endsWith('.html');
    const scanned = isEnvFile
      ? raw
          .split('\n')
          .map((l) => (l.trimStart().startsWith('#') ? '' : l))
          .join('\n')
      : isHtmlFile
        ? raw.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ''))
        : stripCommentsPreservingLines(raw);
    const lines = scanned.split('\n');
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i] ?? '';
      VITE_SECRET_RE.lastIndex = 0;
      let match;
      while ((match = VITE_SECRET_RE.exec(line)) !== null) {
        const name = match[0];
        if (!ALLOWED_VITE_AUTH_ENV_VARS.has(name)) {
          violations.push({
            file: `${rel}:${i + 1}`,
            rule: `VITE_* secret/auth env var (${name})`,
            scope: 'security-guardrail',
          });
        }
      }
    }
  }

  for (const abs of srcFiles) {
    const rel = toPosixRel(rootDir, abs);
    if (TEST_FILE_RE.test(rel) || ALLOWED_SRC_XSS_FILES.has(rel)) continue;
    const stripped = stripCommentsPreservingLines(readFileSync(abs, 'utf8'));
    const lines = stripped.split('\n');
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i] ?? '';
      for (const rule of XSS_SINK_RULES) {
        if (rule.pattern.test(line)) {
          violations.push({
            file: `${rel}:${i + 1}`,
            rule: `raw HTML/XSS or dynamic code sink (${rule.label})`,
            scope: 'security-guardrail',
          });
        }
      }
    }
  }

  for (const abs of walkCodeFiles(apiDir)) {
    const rel = toPosixRel(rootDir, abs);
    if (TEST_FILE_RE.test(rel)) continue;
    const stripped = stripCommentsPreservingLines(readFileSync(abs, 'utf8'));
    for (const rule of API_DIRECT_STORAGE_RULES) {
      const match = rule.pattern.exec(stripped);
      if (match) {
        violations.push({
          file: `${rel}:${lineNumberAt(stripped, match.index)}`,
          rule: rule.label,
          scope: 'security-guardrail',
        });
      }
    }
  }

  const serverFiles = walkCodeFiles(serverSrcDir);
  for (const abs of serverFiles) {
    const rel = toPosixRel(rootDir, abs);
    if (TEST_FILE_RE.test(rel) || ALLOWED_SQL_TEMPLATE_FILES.has(rel)) continue;
    const stripped = stripCommentsPreservingLines(readFileSync(abs, 'utf8'));
    SQL_TEMPLATE_CALL_RE.lastIndex = 0;
    let match;
    while ((match = SQL_TEMPLATE_CALL_RE.exec(stripped)) !== null) {
      const templateBody = match[1] ?? '';
      for (const exprMatch of templateBody.matchAll(/\$\{([^}]+)\}/g)) {
        const expr = (exprMatch[1] ?? '').trim();
        if (!SAFE_SQL_INTERPOLATION_RE.test(expr)) {
          violations.push({
            file: `${rel}:${lineNumberAt(stripped, match.index)}`,
            rule: `unsafe SQL template interpolation (\${${expr}}) — use bindQuestionMarks/parameterized ?`,
            scope: 'security-guardrail',
          });
        }
      }
    }
  }

  return {
    violations,
    counts: {
      viteTargetsScanned: viteTargets.length,
      srcFilesScanned: srcFiles.length,
      serverFilesScanned: serverFiles.length,
      xssAllowlisted: ALLOWED_SRC_XSS_FILES.size,
      sqlAllowlisted: ALLOWED_SQL_TEMPLATE_FILES.size,
    },
  };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const { violations, counts } = checkSecurityGuardrails();
  if (violations.length > 0) {
    console.error('Security guardrails check failed:');
    for (const v of violations) {
      console.error(`- [${v.scope}] ${v.file}: forbidden ${v.rule}`);
    }
    process.exit(1);
  }
  console.log(
    `Security guardrails check passed (viteTargets=${counts.viteTargetsScanned}, srcFiles=${counts.srcFilesScanned}, serverFiles=${counts.serverFilesScanned}, xssAllowlisted=${counts.xssAllowlisted}, sqlAllowlisted=${counts.sqlAllowlisted}).`,
  );
}
