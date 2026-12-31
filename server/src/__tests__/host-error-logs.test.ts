/**
 * Deterministic tests for local structured host error logs, redaction, and read-only CLI (#1558).
 * Location: server/src/__tests__/host-error-logs.test.ts
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
  mkdirSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

import {
  HOST_ERROR_LOG_DIR,
  HOST_ERROR_LOG_FILE,
  createHostErrorLogger,
  handleHttpServerFallbackError,
  redactLogSecret,
  resolveOrCreateRequestId,
  sanitizeRouteForLog,
} from '../http/host-error-logger.ts';
import { redactStartupError } from '../bootstrap/main.ts';
import { redactLogMessage } from '../bootstrap/create-host-lifecycle.ts';
import { createHostApi } from '../api/create-app.ts';
import { createRouteHandler } from '../http/route-registry.ts';
import { createHealthUseCase } from '../application/health/index.ts';
import { createOpsPorts } from '../modules/ops/index.ts';
import { createPermissionsPorts } from '../modules/permissions/index.ts';
import { createIdentityPorts } from '../modules/identity/index.ts';
import { createTransportUseCase } from '../application/transport/index.ts';
import {
  parseSinceDuration,
  readHostErrorLogs,
  formatHostErrorLogSummary,
} from '../../../scripts/read-host-logs.mjs';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const CLI_PATH = join(REPO_ROOT, 'scripts/read-host-logs.mjs');

function makeTempDir(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

function makeMinimalDeps(opts: {
  dataDir: string;
  errorLogger?: ReturnType<typeof createHostErrorLogger>;
  ready?: boolean;
}) {
  const ready = opts.ready ?? true;
  const ops = createOpsPorts({
    isReady: () => ready,
    acceptMutations: () => true,
    dataDirFingerprint: 'test-fp',
    authEnabled: false,
  });
  const permissions = createPermissionsPorts(null);
  const identity = createIdentityPorts('solo-test-actor', {
    auth: null,
    origin: null,
    trustedOrigins: [],
  }, opts.dataDir);
  const health = createHealthUseCase(ops);
  const transport = createTransportUseCase({
    permissions,
    acceptMutations: () => true,
  });
  return {
    health,
    ops,
    permissions,
    identity,
    transport,
    recordPing: () => ({ ok: true as const }),
    tryAuthorizedProjectTouch: () => ({ ok: true as const, mutated: false }),
    tryAuthorizedWorldTouch: () => ({ ok: true as const, mutated: false }),
    errorLogger: opts.errorLogger,
  };
}

function makeMockHttpPair(url: string, headers: Record<string, string> = {}) {
  const req = Readable.from([]) as unknown as http.IncomingMessage;
  req.method = 'GET';
  req.url = url;
  req.headers = { ...headers };
  req.socket = { remoteAddress: '127.0.0.1' } as http.IncomingMessage['socket'];

  let statusCode = 200;
  const responseHeaders = new Map<string, string>();
  const chunks: Buffer[] = [];
  let headersSent = false;
  let writableEnded = false;

  const res = {
    get statusCode() {
      return statusCode;
    },
    set statusCode(val: number) {
      statusCode = val;
    },
    get headersSent() {
      return headersSent;
    },
    get writableEnded() {
      return writableEnded;
    },
    setHeader(name: string, value: string | number | string[]) {
      responseHeaders.set(name.toLowerCase(), Array.isArray(value) ? value.join(', ') : String(value));
    },
    getHeader(name: string) {
      return responseHeaders.get(name.toLowerCase());
    },
    writeHead(code: number, hdrs?: Record<string, string | number>) {
      statusCode = code;
      if (hdrs) {
        for (const [k, v] of Object.entries(hdrs)) {
          responseHeaders.set(k.toLowerCase(), String(v));
        }
      }
      headersSent = true;
      return res;
    },
    write(chunk: Buffer | string) {
      headersSent = true;
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      return true;
    },
    end(chunk?: Buffer | string) {
      headersSent = true;
      writableEnded = true;
      if (chunk !== undefined) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      return res;
    },
  } as unknown as http.ServerResponse;

  return {
    req,
    res,
    responseHeaders,
    getStatus: () => statusCode,
    getBody: () => Buffer.concat(chunks).toString('utf8'),
  };
}

test('redactLogSecret, redactStartupError (main.ts regex fix) and redactLogMessage preserve field names and redact edge formats', () => {
  const jwt = ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiIxMjM0NTY3ODkwIn0', 'sig1234567890'].join('.');
  const skTok = ['sk-', 'proj1234567890'].join('');
  const msyTok = ['msy_', '12345678'].join('');
  const mcpTok = ['st_mcp_', 'abc123'].join('');
  const ghPat = ['github_', 'pat_1234567890_abcdef'].join('');
  const ghSrv = ['gh', 's_1234567890'].join('');
  const awsKey = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');
  const pemBody = ['MIIEvgIB', 'ADANBgkqhkiG9w0BAQE'].join('');
  const pemBlock = ['-----BEGIN ', `PRIVATE KEY-----\n${pemBody}\n-----END `, 'PRIVATE KEY-----'].join('');
  const sample = [
    'fail token=tok_secret123 password="my secret pass" api_key=\'abc def\' secret:s3cr3t',
    'json {"password":"hunter2","apiKey":"jk_999","token":"jt_888","cookie":"c=1; d=2"}',
    'env access_token=ACC_123 SAGATREE_BETTER_AUTH_SECRET=BAS_456 OPENAI_API_KEY=OAI_789 clientSecret=CAM_2 db_password=DB_1',
    `hdr Bearer ${jwt}`,
    'Authorization: Basic dXNlcjpwYXNz',
    'Cookie: theme=dark; better-auth.session_token=SUPERSECRET; csrf=CSRFVAL',
    'Set-Cookie: sid=secret999; HttpOnly; SameSite=Lax',
    `keys ${skTok} ${msyTok} ${mcpTok} ${ghPat} ${ghSrv} ${awsKey}`,
    'urls https://alice:pass123@example.com/api postgres://admin:dbpw@db:5432/app redis://:redpw@localhost:6379',
    'pii alice@example.com',
    pemBlock,
  ].join('\n');

  for (const fn of [redactLogSecret, redactStartupError, redactLogMessage]) {
    const out = fn(sample);
    assert.ok(!out.includes('$1='), `must never emit literal $1=: ${out}`);
    assert.ok(out.includes('token=[redacted]'), out);
    assert.ok(out.includes('password=[redacted]'), out);
    assert.ok(out.includes('api_key=[redacted]'), out);
    assert.ok(out.includes('secret:[redacted]'), out);
    assert.ok(out.includes('"password":"[redacted]"'), out);
    assert.ok(out.includes('"apiKey":"[redacted]"'), out);
    assert.ok(out.includes('"token":"[redacted]"'), out);
    assert.ok(out.includes('"cookie":"[redacted]"'), out);
    assert.ok(out.includes('access_token=[redacted]'), out);
    assert.ok(out.includes('SAGATREE_BETTER_AUTH_SECRET=[redacted]'), out);
    assert.ok(out.includes('Bearer [redacted]'), out);
    assert.ok(out.includes('Authorization: [redacted]'), out);
    assert.ok(out.includes('Cookie: [redacted]'), out);
    assert.ok(out.includes('Set-Cookie: [redacted]'), out);
    assert.ok(out.includes('[redacted-pem-key]'), out);
    assert.ok(out.includes('[redacted-email]'), out);
    for (const leaked of [
      'tok_secret123',
      'my secret pass',
      'abc def',
      'hunter2',
      'jk_999',
      'jt_888',
      'ACC_123',
      'BAS_456',
      'OAI_789',
      'CAM_2',
      'DB_1',
      's3cr3t',
      'dXNlcjpwYXNz',
      'SUPERSECRET',
      'CSRFVAL',
      'secret999',
      skTok,
      msyTok,
      mcpTok,
      ghPat,
      ghSrv,
      awsKey,
      'alice:pass123',
      'admin:dbpw',
      ':redpw',
      'alice@example.com',
      'eyJhbGciOiJIUzI1NiJ9',
      pemBody,
    ]) {
      assert.ok(!out.includes(leaked), `leaked "${leaked}" in: ${out}`);
    }
  }
});

test('redactLogSecret handles long adversarial inputs in linear time without blocking event loop', () => {
  const inputs = [
    'a'.repeat(50_000),
    `${'a'.repeat(40_000)}@example.com`,
    'http://a:'.repeat(4_000),
    'token=' + 'x'.repeat(30_000),
  ];
  const started = performance.now();
  for (const input of inputs) {
    const out = redactLogSecret(input);
    assert.ok(typeof out === 'string');
  }
  const elapsedMs = performance.now() - started;
  assert.ok(elapsedMs < 250, `expected linear-time redaction (<250ms), took ${elapsedMs.toFixed(1)}ms`);
});

test('resolveOrCreateRequestId preserves safe IDs and rejects invalid/injection values', () => {
  assert.equal(resolveOrCreateRequestId('req_abc-123.45'), 'req_abc-123.45');
  assert.equal(resolveOrCreateRequestId(['  req_array-01  ', 'ignored']), 'req_array-01');

  for (const bad of [undefined, null, '', 'short', 'bad space id', 'id\r\nX-Injected: 1', 'x'.repeat(65)]) {
    const generated = resolveOrCreateRequestId(bad);
    assert.match(generated, /^[0-9a-f-]{36}$/, `expected UUID for ${String(bad)}, got ${generated}`);
  }
});

test('sanitizeRouteForLog strips query/hash/percent-encoded, redacts proxy URL creds and strips controls', () => {
  assert.equal(sanitizeRouteForLog('//api//v1/sessions/123?token=abc#frag'), '/api/v1/sessions/123');
  assert.equal(sanitizeRouteForLog('/api/test%3Ftoken%3Dencoded_secret'), '/api/test');
  const proxyRoute = sanitizeRouteForLog('https://alice:pass123@example.com/path?token=q');
  assert.ok(!proxyRoute.includes('alice:pass123'), proxyRoute);
  assert.equal(sanitizeRouteForLog('health'), '/health');
  assert.ok(!sanitizeRouteForLog('/ok\x1b[31m\nforged').includes('\x1b'));
  assert.ok(sanitizeRouteForLog(`/${'a'.repeat(400)}`).length <= 256);
});

test('logger rejects symlinks, tolerates Object.create(null), and handles unwritable targets via stderr fallback', () => {
  const dir = makeTempDir('sagatree-log-sec-');
  const target = join(dir, 'outside.txt');
  const stderrChunks: string[] = [];
  const origWrite = process.stderr.write.bind(process.stderr);
  process.stderr.write = ((chunk: string | Uint8Array) => {
    stderrChunks.push(String(chunk));
    return true;
  }) as typeof process.stderr.write;

  try {
    writeFileSync(target, 'ORIGINAL\n', 'utf8');
    const logDir = join(dir, HOST_ERROR_LOG_DIR);
    mkdirSync(logDir, { recursive: true });
    symlinkSync(target, join(logDir, HOST_ERROR_LOG_FILE));

    const logger = createHostErrorLogger({ dataDir: dir });
    assert.doesNotThrow(() => {
      logger.logError({
        source: 'http-server',
        requestId: 'req_sym-0001',
        method: 'GET',
        route: '/sym',
        status: 500,
        durationMs: 1,
        error: Object.create(null),
      });
    });

    assert.equal(readFileSync(target, 'utf8'), 'ORIGINAL\n', 'symlink target must never be modified');
    assert.equal(readHostErrorLogs({ dataDir: dir }).entries.length, 0, 'reader must skip symlinks');
    const fallbackLog = stderrChunks.find((s) => s.includes('host-error-log-write-failed'));
    assert.ok(fallbackLog, 'must emit stderr fallback');
    const fallbackJson = JSON.parse(fallbackLog) as Record<string, unknown>;
    assert.equal(fallbackJson.errorName, 'NonErrorThrown');
    assert.equal(fallbackJson.errorMessage, '[unstringifiable]');
    assert.equal(typeof fallbackJson.writeError, 'string');

    stderrChunks.length = 0;
    logger.logError({
      source: 'hono-onError',
      requestId: 'req_sym-0002',
      method: 'POST',
      route: '/sym-err',
      status: 500,
      durationMs: 2,
      error: new Error('original diagnostic token=hidden_val'),
    });
    const errFallback = JSON.parse(stderrChunks.find((s) => s.includes('host-error-log-write-failed')) ?? '{}') as Record<string, unknown>;
    assert.equal(errFallback.errorName, 'Error');
    assert.ok(String(errFallback.errorMessage).includes('original diagnostic token=[redacted]'));
    assert.ok(!String(errFallback.errorMessage).includes('hidden_val'));
    assert.ok(String(errFallback.writeError).length > 0);

    const okDir = makeTempDir('sagatree-log-nullobj-');
    try {
      const okLogger = createHostErrorLogger({ dataDir: okDir });
      okLogger.logError({
        source: 'http-server',
        requestId: 'req_null-0001',
        method: 'GET',
        route: '/null',
        status: 500,
        durationMs: 0,
        error: Object.create(null),
      });
      const entries = readHostErrorLogs({ dataDir: okDir }).entries;
      assert.equal(entries.length, 1);
      assert.equal(entries[0].errorName, 'NonErrorThrown');
      assert.equal(entries[0].errorMessage, '[unstringifiable]');
    } finally {
      rmSync(okDir, { recursive: true, force: true });
    }
  } finally {
    process.stderr.write = origWrite;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createHostApi app.onError writes exactly 1 redacted JSONL entry and skips /health 503', async () => {
  const dir = makeTempDir('sagatree-log-app-');
  try {
    const logger = createHostErrorLogger({ dataDir: dir });
    const app = createHostApi(makeMinimalDeps({ dataDir: dir, errorLogger: logger, ready: false }));
    app.get('/test-boom/:id', () => {
      throw new Error('boom token=leak_me_123 Bearer secret_bearer_999');
    });
    app.get('/test-raw-502', (c) => c.json({ error: 'upstream-down' }, 502));

    const resBoom = await app.request('/test-boom/abc?secret=query_leak', {
      headers: { 'x-request-id': 'req_boom-0001' },
    });
    assert.equal(resBoom.status, 500);
    assert.equal(resBoom.headers.get('x-request-id'), 'req_boom-0001');
    const boomBody = (await resBoom.json()) as { error: string; requestId: string };
    assert.deepEqual(boomBody, { error: 'internal-error', requestId: 'req_boom-0001' });

    const res502 = await app.request('/test-raw-502');
    assert.equal(res502.status, 502);
    const req502Id = res502.headers.get('x-request-id');
    assert.ok(req502Id && req502Id.length >= 8);

    const resHealth = await app.request('/health');
    assert.equal(resHealth.status, 503);
    assert.ok(resHealth.headers.get('x-request-id'));

    const lines = readFileSync(logger.filePath, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(lines.length, 2, 'must not double-log onError and must skip /health 503');

    const [boomEntry, rawEntry] = lines;
    assert.equal(boomEntry.source, 'hono-onError');
    assert.equal(boomEntry.requestId, 'req_boom-0001');
    assert.equal(boomEntry.route, '/test-boom/:id');
    assert.equal(boomEntry.status, 500);
    assert.ok(boomEntry.durationMs >= 0);
    assert.ok(boomEntry.errorMessage.includes('token=[redacted]'));
    assert.ok(!JSON.stringify(boomEntry).includes('leak_me_123'));
    assert.ok(!JSON.stringify(boomEntry).includes('secret_bearer_999'));
    assert.ok(!JSON.stringify(boomEntry).includes('query_leak'));

    assert.equal(rawEntry.source, 'hono-5xx');
    assert.equal(rawEntry.requestId, req502Id);
    assert.equal(rawEntry.status, 502);
    assert.equal(rawEntry.route, '/test-raw-502');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('route-registry catch logs structured redacted error and sets X-Request-Id', async () => {
  const dir = makeTempDir('sagatree-log-registry-');
  try {
    const logger = createHostErrorLogger({ dataDir: dir });
    const handler = createRouteHandler({
      ...makeMinimalDeps({ dataDir: dir, errorLogger: logger }),
      authHandlerRef: {
        current: async () => {
          throw new Error('auth explosion password=super_secret_pw');
        },
      },
    });
    const pair = makeMockHttpPair('/api/auth/sign-in', { 'x-request-id': 'req_auth-fail-1' });
    await handler(pair.req, pair.res);

    assert.equal(pair.getStatus(), 500);
    assert.equal(pair.responseHeaders.get('x-request-id'), 'req_auth-fail-1');
    const body = JSON.parse(pair.getBody()) as { error: string; requestId: string };
    assert.deepEqual(body, { error: 'internal-error', requestId: 'req_auth-fail-1' });

    const lines = readFileSync(logger.filePath, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(lines.length, 1);
    assert.equal(lines[0].source, 'route-registry');
    assert.equal(lines[0].requestId, 'req_auth-fail-1');
    assert.ok(lines[0].errorMessage.includes('password=[redacted]'));
    assert.ok(!lines[0].errorMessage.includes('super_secret_pw'));

    const fallbackPair = makeMockHttpPair('/api/fallback?token=q_leak', { 'x-request-id': 'req_http-fb-1' });
    handleHttpServerFallbackError(
      logger,
      fallbackPair.req,
      fallbackPair.res,
      new Error('outer fail secret=outer_leak'),
      (r, status, payload) => {
        r.writeHead(status, { 'content-type': 'application/json' });
        r.end(JSON.stringify(payload));
      },
    );
    assert.equal(fallbackPair.getStatus(), 500);
    assert.equal(fallbackPair.responseHeaders.get('x-request-id'), 'req_http-fb-1');
    const fbLines = readFileSync(logger.filePath, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(fbLines.length, 2);
    assert.equal(fbLines[1].source, 'http-server');
    assert.equal(fbLines[1].requestId, 'req_http-fb-1');
    assert.ok(!JSON.stringify(fbLines[1]).includes('outer_leak'));
    assert.ok(!JSON.stringify(fbLines[1]).includes('q_leak'));

    // Resolved auth 503 response without throwing must still be captured once.
    const auth503Handler = createRouteHandler({
      ...makeMinimalDeps({ dataDir: dir, errorLogger: logger }),
      authHandlerRef: {
        current: async (_req, res) => {
          res.writeHead(503, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ error: 'AUTH_THROTTLE_UNAVAILABLE' }));
        },
      },
    });
    const auth503Pair = makeMockHttpPair('/api/auth/sign-in/email', { 'x-request-id': 'req_auth-503-1' });
    await auth503Handler(auth503Pair.req, auth503Pair.res);
    assert.equal(auth503Pair.getStatus(), 503);
    const allLines = readFileSync(logger.filePath, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(allLines.length, 3);
    assert.equal(allLines[2].source, 'route-registry');
    assert.equal(allLines[2].requestId, 'req_auth-503-1');
    assert.equal(allLines[2].status, 503);
    assert.equal(allLines[2].route, '/api/auth/sign-in/email');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('size rotation shifts .1..maxFiles and readHostErrorLogs reads across rotated files', () => {
  const dir = makeTempDir('sagatree-log-rotate-');
  try {
    const logger = createHostErrorLogger({ dataDir: dir, maxBytes: 350, maxFiles: 2 });
    for (let i = 1; i <= 5; i += 1) {
      logger.logError({
        source: 'http-server',
        requestId: `req_rot-000${i}`,
        method: 'GET',
        route: `/r/${i}`,
        status: 500,
        durationMs: i,
        error: new Error(`rotated message number ${i} token=secret_${i}`),
      });
    }

    const logDir = join(dir, HOST_ERROR_LOG_DIR);
    const files = readdirSync(logDir).sort();
    assert.ok(files.includes(HOST_ERROR_LOG_FILE), `files: ${files.join(', ')}`);
    assert.ok(files.includes(`${HOST_ERROR_LOG_FILE}.1`), `files: ${files.join(', ')}`);
    assert.ok(files.includes(`${HOST_ERROR_LOG_FILE}.2`), `files: ${files.join(', ')}`);
    assert.ok(!files.includes(`${HOST_ERROR_LOG_FILE}.3`), `must cap at maxFiles=2: ${files.join(', ')}`);

    const res = readHostErrorLogs({ dataDir: dir, limit: 10 });
    assert.ok(res.entries.length >= 2);
    assert.equal(res.entries[res.entries.length - 1].requestId, 'req_rot-0005');
    for (const entry of res.entries) {
      assert.ok(!String(entry.errorMessage).includes('secret_'));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('read-host-logs CLI filters (--since, --request, --limit, --json, --stack), skips corrupt lines, and stays read-only', () => {
  const emptyDir = makeTempDir('sagatree-log-empty-');
  const dir = makeTempDir('sagatree-log-cli-');
  try {
    const emptyOut = execFileSync(process.execPath, [CLI_PATH, '--data-dir', emptyDir], {
      encoding: 'utf8',
    });
    assert.match(emptyOut, /No matching host errors found/);
    assert.equal(existsSync(join(emptyDir, HOST_ERROR_LOG_DIR)), false, 'read-only CLI must not create dirs');

    const logDir = join(dir, HOST_ERROR_LOG_DIR);
    mkdirSync(logDir, { recursive: true });
    const now = Date.now();
    const oldTs = new Date(now - 3 * 3_600_000).toISOString();
    const recent1 = new Date(now - 10 * 60_000).toISOString();
    const recent2 = new Date(now - 5 * 60_000).toISOString();
    const logPath = join(logDir, HOST_ERROR_LOG_FILE);
    const content = [
      JSON.stringify({
        timestamp: oldTs,
        level: 'error',
        source: 'hono-onError',
        requestId: 'req_old-0001',
        method: 'GET',
        route: '/old',
        status: 500,
        durationMs: 12,
        errorName: 'Error',
        errorMessage: 'old error',
      }),
      '{corrupt json line',
      JSON.stringify({
        timestamp: recent1,
        level: 'error',
        source: 'hono-onError',
        requestId: 'req_rec-0001',
        method: 'POST',
        route: '/one',
        status: 500,
        durationMs: 25,
        errorName: 'TypeError',
        errorMessage: 'recent one',
        stack: 'TypeError: recent one\n    at handler (file.ts:1:1)',
      }),
      JSON.stringify({
        timestamp: recent2,
        level: 'error',
        source: 'route-registry',
        requestId: 'req_rec-0002',
        method: 'GET',
        route: '/two',
        status: 500,
        durationMs: 4,
        errorName: 'Error',
        errorMessage: 'recent two',
      }),
      '',
    ].join('\n');
    writeFileSync(logPath, content, 'utf8');
    const beforeMtime = statSync(logPath).mtimeMs;

    assert.equal(parseSinceDuration('1h', now), now - 3_600_000);
    assert.equal(parseSinceDuration('invalid', now), null);
    assert.equal(parseSinceDuration('5', now), null);
    assert.equal(parseSinceDuration('9999999999999999999d', now), null);

    const jsonOut = execFileSync(
      process.execPath,
      [CLI_PATH, '--data-dir', dir, '--since', '1h', '--limit', '1', '--json'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
    const parsed = JSON.parse(jsonOut) as Array<{ requestId: string }>;
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].requestId, 'req_rec-0002');

    const reqOut = execFileSync(
      process.execPath,
      [CLI_PATH, '--data-dir', dir, '--request', 'req_rec-0001', '--stack'],
      { encoding: 'utf8' },
    );
    assert.match(reqOut, /req=req_rec-0001/);
    assert.match(reqOut, /at handler/);
    assert.match(reqOut, /1 corrupt line\(s\) skipped/);

    const formatted = formatHostErrorLogSummary(
      [
        ...readHostErrorLogs({ dataDir: dir, sinceMs: now - 3_600_000 }).entries,
        {
          timestamp: recent2,
          status: 500,
          method: 'GET',
          route: '/ansi\x1b[31mRED\x1b[0m',
          errorName: 'Error',
          errorMessage: 'line1\nFAKE LOG',
        },
      ],
      { skippedLines: 1 },
    );
    assert.match(formatted, /recent one/);
    assert.match(formatted, /recent two/);
    assert.ok(!formatted.includes('\x1b[31m'), 'CLI summary must strip ANSI escapes');
    assert.ok(!formatted.includes('\nFAKE LOG'), 'CLI summary must strip newlines from message');
    assert.equal(statSync(logPath).mtimeMs, beforeMtime, 'CLI must never modify log file');

  const envDir = makeTempDir('sagatree-log-env-');
    try {
      writeFileSync(join(envDir, '.env'), `SAGATREE_DATA_DIR=${dir}\n`, 'utf8');
      const cleanEnv = { ...process.env };
      delete cleanEnv.SAGATREE_DATA_DIR;
      const envOut = execFileSync(
        process.execPath,
        ['--env-file-if-exists=.env', CLI_PATH, '--json', '--request', 'req_rec-0002'],
        { cwd: envDir, encoding: 'utf8', env: cleanEnv },
      );
      const envParsed = JSON.parse(envOut) as Array<{ requestId: string }>;
      assert.equal(envParsed.length, 1);
      assert.equal(envParsed[0].requestId, 'req_rec-0002');
      const pkg = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
      assert.ok(pkg.scripts['logs:errors'].includes('--env-file-if-exists=.env'));
    } finally {
      rmSync(envDir, { recursive: true, force: true });
    }

    for (const badArgs of [
      ['--unknown'],
      ['--since'],
      ['--since', '5'],
      ['--since', '9999999999999999999d'],
      ['--request', ''],
      ['--limit', '0'],
      ['--limit', 'abc'],
    ]) {
      assert.throws(() => {
        execFileSync(process.execPath, [CLI_PATH, ...badArgs], { stdio: 'pipe' });
      }, `expected non-zero exit for ${badArgs.join(' ')}`);
    }
  } finally {
    rmSync(emptyDir, { recursive: true, force: true });
    rmSync(dir, { recursive: true, force: true });
  }
});
