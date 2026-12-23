#!/usr/bin/env node
/**
 * sagatree-mcp-bridge — Zero-dependency stdio <-> Streamable HTTP MCP bridge (AIB-08 / #1131).
 * Location: scripts/sagatree-mcp-bridge.mjs
 *
 * Environment:
 *   SAGATREE_MCP_URL   e.g. http://127.0.0.1:8787/api/v1/mcp (https:// required for non-loopback hosts)
 *   SAGATREE_MCP_TOKEN Scoped personal delegation token (st_mcp_...)
 *
 * Security: Never reads or forwards browser cookies. Sends Authorization: Bearer only.
 */
import process from 'node:process';
import { createInterface } from 'node:readline';

const MAX_LINE_BYTES = 64_000;
const REQUEST_TIMEOUT_MS = 30_000;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

const endpoint = (process.env.SAGATREE_MCP_URL || '').trim();
const token = (process.env.SAGATREE_MCP_TOKEN || '').trim();

if (!endpoint || !token) {
  process.stderr.write(
    'sagatree-mcp-bridge: SAGATREE_MCP_URL and SAGATREE_MCP_TOKEN are required.\n',
  );
  process.exit(1);
}

if (!token.startsWith('st_mcp_') || /[\x00-\x1f\x7f\s]/.test(token)) {
  process.stderr.write(
    'sagatree-mcp-bridge: SAGATREE_MCP_TOKEN must start with st_mcp_ and contain no whitespace/control chars.\n',
  );
  process.exit(1);
}

try {
  const parsedUrl = new URL(endpoint);
  if (parsedUrl.username || parsedUrl.password) {
    throw new Error('credentials');
  }
  const hostname = parsedUrl.hostname.toLowerCase();
  if (parsedUrl.protocol === 'https:') {
    // OK for both loopback and remote hosts.
  } else if (parsedUrl.protocol === 'http:' && LOOPBACK_HOSTS.has(hostname)) {
    // Plaintext HTTP allowed strictly for loopback development.
  } else {
    throw new Error('insecure-protocol');
  }
} catch (err) {
  const reason = err instanceof Error ? err.message : 'invalid';
  process.stderr.write(
    `sagatree-mcp-bridge: invalid SAGATREE_MCP_URL (${reason}). Use https:// for non-loopback hosts.\n`,
  );
  process.exit(1);
}

function writeJsonRpcError(id, code, message) {
  process.stdout.write(
    `${JSON.stringify({ jsonrpc: '2.0', id: id ?? null, error: { code, message } })}\n`,
  );
}

let queue = Promise.resolve();
const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on('line', (line) => {
  queue = queue.then(async () => {
    const trimmed = line.trim();
    if (!trimmed) return;
    if (Buffer.byteLength(trimmed, 'utf8') > MAX_LINE_BYTES) {
      writeJsonRpcError(null, -32600, 'Request exceeds maximum size.');
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      writeJsonRpcError(null, -32700, 'Parse error');
      return;
    }
    const isObj = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed);
    const hasId = isObj && 'id' in parsed && parsed.id !== undefined;
    const reqId = hasId ? parsed.id : null;
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(parsed),
      });
      if (res.status === 202 || !hasId) return;
      const text = await res.text();
      try {
        const json = JSON.parse(text);
        if (json && typeof json === 'object' && !Array.isArray(json) && json.jsonrpc === '2.0') {
          process.stdout.write(`${JSON.stringify(json)}\n`);
          return;
        }
        const msg =
          json && typeof json === 'object' && typeof json.message === 'string'
            ? json.message
            : `HTTP ${res.status}`;
        writeJsonRpcError(reqId, -32000, msg);
      } catch {
        writeJsonRpcError(reqId, -32000, `Unexpected non-JSON response (HTTP ${res.status}).`);
      }
    } catch (err) {
      if (!hasId) return;
      const msg = err instanceof Error ? err.message : 'Bridge request failed';
      writeJsonRpcError(reqId, -32000, msg);
    }
  });
});

rl.on('close', () => {
  void queue;
});
