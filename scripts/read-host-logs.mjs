#!/usr/bin/env node
/**
 * Read-only CLI reader for local SagaTree Host structured error logs (#1558).
 * Location: scripts/read-host-logs.mjs
 */
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const HOST_ERROR_LOG_DIR = 'logs';
const HOST_ERROR_LOG_FILE = 'host-errors.jsonl';
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 500;
const DURATION_RE = /^(\d+)([smhd])$/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?)?$/i;
const UNIT_MS = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 };
const MAX_LOOKBACK_MS = 3_650 * 86_400_000;
const ANSI_ESCAPE_RE = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;
const SINGLE_LINE_CTRL_RE = /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g;
const MULTI_LINE_CTRL_RE = /[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g;

function sanitizeDisplay(value, singleLine = true) {
  const noAnsi = String(value ?? '').replace(ANSI_ESCAPE_RE, '');
  return noAnsi.replace(singleLine ? SINGLE_LINE_CTRL_RE : MULTI_LINE_CTRL_RE, '');
}

/**
 * Parse a relative duration (e.g. 30s, 15m, 1h, 7d) or strict ISO-8601 timestamp into epoch ms.
 * @param {string} value
 * @param {number} [nowMs]
 * @returns {number | null}
 */
export function parseSinceDuration(value, nowMs = Date.now()) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const rel = DURATION_RE.exec(trimmed);
  if (rel) {
    const amount = Number.parseInt(rel[1], 10);
    const unit = rel[2].toLowerCase();
    const factor = UNIT_MS[unit];
    if (!Number.isFinite(amount) || amount < 0 || !factor) return null;
    const offsetMs = amount * factor;
    if (!Number.isFinite(offsetMs) || offsetMs > MAX_LOOKBACK_MS) return null;
    const result = nowMs - offsetMs;
    return Number.isFinite(result) && result >= 0 ? result : null;
  }
  if (!ISO_DATE_RE.test(trimmed)) return null;
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function listLogFilesChronological(logDir) {
  if (!existsSync(logDir)) return [];
  let dirStat;
  try {
    dirStat = lstatSync(logDir);
    if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) return [];
  } catch {
    return [];
  }
  const prefix = `${HOST_ERROR_LOG_FILE}.`;
  let entries;
  try {
    entries = readdirSync(logDir);
  } catch {
    return [];
  }
  const rotated = [];
  for (const name of entries) {
    if (!name.startsWith(prefix)) continue;
    const suffix = name.slice(prefix.length);
    if (!/^\d+$/.test(suffix)) continue;
    rotated.push({ name, index: Number.parseInt(suffix, 10) });
  }
  rotated.sort((a, b) => b.index - a.index || b.name.localeCompare(a.name));
  const files = rotated.map((r) => join(logDir, r.name));
  const active = join(logDir, HOST_ERROR_LOG_FILE);
  if (existsSync(active)) files.push(active);
  return files;
}

/**
 * Read and filter host error JSONL entries without modifying any files on disk.
 * @param {{
 *   dataDir: string;
 *   sinceMs?: number | null;
 *   requestId?: string | null;
 *   limit?: number;
 * }} options
 * @returns {{ entries: Array<Record<string, unknown>>; filesRead: number; skippedLines: number }}
 */
export function readHostErrorLogs(options) {
  const dataDir = options.dataDir;
  const sinceMs = typeof options.sinceMs === 'number' && Number.isFinite(options.sinceMs)
    ? options.sinceMs
    : null;
  const hasRequestFilter = typeof options.requestId === 'string';
  const requestId = hasRequestFilter ? options.requestId.trim() : null;
  if (hasRequestFilter && !requestId) {
    return { entries: [], filesRead: 0, skippedLines: 0 };
  }
  const limitRaw = typeof options.limit === 'number' && Number.isFinite(options.limit)
    ? Math.trunc(options.limit)
    : DEFAULT_LIMIT;
  const limit = Math.max(1, Math.min(MAX_LIMIT, limitRaw));

  const logDir = join(dataDir, HOST_ERROR_LOG_DIR);
  const files = listLogFilesChronological(logDir);
  const matched = [];
  let filesRead = 0;
  let skippedLines = 0;

  for (const file of files) {
    let raw;
    try {
      const st = lstatSync(file);
      if (st.isSymbolicLink() || !st.isFile()) {
        skippedLines += 1;
        continue;
      }
      raw = readFileSync(file, 'utf8');
      filesRead += 1;
    } catch {
      continue;
    }
    const lines = raw.split(/\r?\n/);
    for (const line of lines) {
      if (!line.trim()) continue;
      let parsed;
      try {
        parsed = JSON.parse(line);
      } catch {
        skippedLines += 1;
        continue;
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        skippedLines += 1;
        continue;
      }
      if (requestId && parsed.requestId !== requestId) continue;
      if (sinceMs !== null) {
        const ts = typeof parsed.timestamp === 'string' ? Date.parse(parsed.timestamp) : Number.NaN;
        if (!Number.isFinite(ts) || ts < sinceMs) continue;
      }
      matched.push(parsed);
      if (matched.length > limit * 2) {
        matched.splice(0, matched.length - limit);
      }
    }
  }

  const sliced = matched.length > limit ? matched.slice(matched.length - limit) : matched;
  return { entries: sliced, filesRead, skippedLines };
}

/**
 * Format filtered entries into compact, ANSI-safe output for humans and agents.
 * @param {Array<Record<string, unknown>>} entries
 * @param {{ showStack?: boolean; skippedLines?: number }} [options]
 * @returns {string}
 */
export function formatHostErrorLogSummary(entries, options = {}) {
  const showStack = Boolean(options.showStack);
  const skippedLines = options.skippedLines ?? 0;
  if (entries.length === 0) {
    const suffix = skippedLines > 0 ? ` (${skippedLines} corrupt/skipped line(s))` : '';
    return `No matching host errors found.${suffix}`;
  }
  const blocks = entries.map((e) => {
    const ts = sanitizeDisplay(e.timestamp ?? '');
    const status = sanitizeDisplay(e.status ?? 500);
    const method = sanitizeDisplay(e.method ?? 'UNKNOWN');
    const route = sanitizeDisplay(e.route ?? '/');
    const dur = e.durationMs !== undefined ? ` ${sanitizeDisplay(e.durationMs)}ms` : '';
    const source = sanitizeDisplay(e.source ?? 'unknown');
    const reqId = sanitizeDisplay(e.requestId ?? '-');
    const errName = sanitizeDisplay(e.errorName ?? 'Error');
    const errMsg = sanitizeDisplay(e.errorMessage ?? '');
    const header = `[${ts}] ${status} ${method} ${route}${dur} (${source}) req=${reqId}\n  ${errName}: ${errMsg}`;
    if (showStack && typeof e.stack === 'string' && e.stack.length > 0) {
      const cleanStack = sanitizeDisplay(e.stack, false);
      return `${header}\n${cleanStack.split('\n').map((l) => `    ${l}`).join('\n')}`;
    }
    return header;
  });
  if (skippedLines > 0) {
    blocks.push(`(${skippedLines} corrupt line(s) skipped)`);
  }
  return blocks.join('\n');
}

function usageText() {
  return [
    'Usage: npm run logs:errors -- [options]',
    '  --since <duration|iso>  Filter by window (e.g. 30s, 15m, 1h, 7d) or ISO timestamp',
    '  --request <id>          Filter by exact requestId',
    `  --limit <n>             Max entries to display (default ${DEFAULT_LIMIT}, max ${MAX_LIMIT})`,
    '  --data-dir <path>       Host data dir (default: SAGATREE_DATA_DIR or ./.sagatree-data)',
    '  --json                  Output JSON array',
    '  --stack                 Include redacted stacktraces',
    '  -h, --help              Show this help',
  ].join('\n');
}

function parseCliArgs(argv) {
  const args = {
    since: null,
    requestId: null,
    limit: DEFAULT_LIMIT,
    dataDir: process.env.SAGATREE_DATA_DIR?.trim() || resolve(process.cwd(), '.sagatree-data'),
    json: false,
    stack: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === '--help' || flag === '-h') {
      args.help = true;
      continue;
    }
    if (flag === '--json') {
      args.json = true;
      continue;
    }
    if (flag === '--stack') {
      args.stack = true;
      continue;
    }
    if (flag === '--since' || flag === '--request' || flag === '--limit' || flag === '--data-dir') {
      const val = argv[i + 1];
      if (val === undefined) throw new Error(`Missing value for ${flag}`);
      i += 1;
      if (flag === '--since') args.since = val;
      if (flag === '--request') {
        if (!val.trim()) throw new Error('Invalid --request value: must not be empty');
        args.requestId = val.trim();
      }
      if (flag === '--data-dir') {
        if (!val.trim()) throw new Error('Invalid --data-dir value: must not be empty');
        args.dataDir = resolve(val);
      }
      if (flag === '--limit') {
        if (!/^\d+$/.test(val.trim())) throw new Error(`Invalid --limit value: ${val}`);
        const parsed = Number.parseInt(val.trim(), 10);
        if (!Number.isFinite(parsed) || parsed < 1) {
          throw new Error(`Invalid --limit value: ${val}`);
        }
        args.limit = Math.min(MAX_LIMIT, parsed);
      }
      continue;
    }
    throw new Error(`Unknown option: ${flag}`);
  }
  return args;
}

function isDirectExecution() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(resolve(process.argv[1]));
  } catch {
    return fileURLToPath(import.meta.url) === resolve(process.argv[1]);
  }
}

if (isDirectExecution()) {
  try {
    const args = parseCliArgs(process.argv.slice(2));
    if (args.help) {
      process.stdout.write(`${usageText()}\n`);
      process.exit(0);
    }
    const sinceMs = args.since !== null ? parseSinceDuration(args.since) : null;
    if (args.since !== null && sinceMs === null) {
      throw new Error(`Invalid --since value: ${args.since}`);
    }
    const result = readHostErrorLogs({
      dataDir: args.dataDir,
      sinceMs,
      requestId: args.requestId,
      limit: args.limit,
    });
    if (args.json) {
      if (result.skippedLines > 0) {
        process.stderr.write(`Warning: ${result.skippedLines} corrupt line(s) skipped.\n`);
      }
      process.stdout.write(`${JSON.stringify(result.entries, null, 2)}\n`);
    } else {
      process.stdout.write(
        `${formatHostErrorLogSummary(result.entries, {
          showStack: args.stack,
          skippedLines: result.skippedLines,
        })}\n`,
      );
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`Error: ${msg}\n${usageText()}\n`);
    process.exit(1);
  }
}
