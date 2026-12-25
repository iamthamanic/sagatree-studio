/**
 * Ollama / OpenAI-compatible base URL SSRF allowlist (MIG-402, #1411).
 * Location: server/src/modules/ai/internal/ollama-url-policy.ts
 *
 * Note: Blocks CGNAT 100.64.0.0/10 (incl. cloud metadata 100.100.100.200) —
 * self-hosted Tailscale nodes on 100.x must terminate behind a public/LAN HTTPS URL.
 * Arbitrary public HTTPS endpoints are intentionally allowed for BYOK providers.
 */
import { isIPv4, isIPv6 } from 'node:net';
import { OLLAMA_CLOUD_OPENAI_BASE } from './registry.ts';

export function defaultLocalOllamaBase(): string {
  return 'http://127.0.0.1:11434';
}

function parseIpv4Octets(ip: string): [number, number, number, number] | null {
  if (!isIPv4(ip)) return null;
  const parts = ip.split('.').map((p) => Number.parseInt(p, 10));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return null;
  }
  return [parts[0]!, parts[1]!, parts[2]!, parts[3]!];
}

function expandIpv6Words(raw: string): number[] | null {
  if (!isIPv6(raw)) return null;
  const lower = raw.toLowerCase();
  const [leftRaw, rightRaw] = lower.split('::');
  if (lower.includes('::') && lower.indexOf('::') !== lower.lastIndexOf('::')) return null;

  const parseSide = (side: string): number[] | null => {
    if (!side) return [];
    const tokens = side.split(':');
    const out: number[] = [];
    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i]!;
      if (tok.includes('.')) {
        if (i !== tokens.length - 1) return null;
        const v4 = parseIpv4Octets(tok);
        if (!v4) return null;
        out.push((v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]);
      } else {
        const w = Number.parseInt(tok, 16);
        if (!Number.isInteger(w) || w < 0 || w > 0xffff) return null;
        out.push(w);
      }
    }
    return out;
  };

  const left = parseSide(leftRaw ?? '');
  if (!left) return null;
  if (rightRaw === undefined) {
    return left.length === 8 ? left : null;
  }
  const right = parseSide(rightRaw);
  if (!right) return null;
  const missing = 8 - left.length - right.length;
  if (missing < 0) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function isBlockedIpv4(octets: [number, number, number, number]): boolean {
  const [a, b] = octets;
  // 0.0.0.0/8 (unspecified), 169.254.0.0/16 (link-local/IMDS), 100.64.0.0/10 (CGNAT/Alibaba IMDS)
  if (a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  // 224.0.0.0/4 multicast, 240.0.0.0/4 reserved
  if (a >= 224) return true;
  return false;
}

function isPrivateLanIpv4(octets: [number, number, number, number]): boolean {
  const [a, b] = octets;
  if (a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

/**
 * Reject non-http(s), credentials-in-URL, cloud metadata, IPv4-mapped/NAT64 SSRF,
 * link-local/ULA/CGNAT/unspecified hosts. Explicit loopback (localhost, 127.0.0.1, ::1)
 * and RFC1918 LAN HTTP are allowed for self-hosted Ollama.
 */
export function assertSafeOllamaBaseUrl(
  raw: string,
): { ok: true; url: string } | { ok: false; message: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, message: 'Base-URL fehlt.' };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, message: 'Ungültige Base-URL.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, message: 'Nur http(s) Base-URLs erlaubt.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, message: 'URL darf keine Credentials enthalten.' };
  }
  const rawHost = parsed.hostname.toLowerCase();
  const unwrapped =
    rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost;
  // Strip trailing DNS root dots so `metadata.google.internal.` cannot bypass suffix checks.
  const host = unwrapped.replace(/\.+$/, '');
  if (!host) return { ok: false, message: 'Ungültige Base-URL.' };

  const cloudHost = new URL(OLLAMA_CLOUD_OPENAI_BASE).hostname.toLowerCase();
  const isCloud = host === cloudHost;
  const v4 = parseIpv4Octets(host);
  const v6Words = !v4 && host.includes(':') ? expandIpv6Words(host) : null;

  const isLoopback =
    host === 'localhost' ||
    (v4 !== null && v4[0] === 127 && v4[1] === 0 && v4[2] === 0 && v4[3] === 1) ||
    (v6Words !== null &&
      v6Words.slice(0, 7).every((w) => w === 0) &&
      v6Words[7] === 1);

  // Reject non-canonical loopback aliases like 127.0.0.2
  if (v4 !== null && v4[0] === 127 && !isLoopback) {
    return { ok: false, message: 'Base-URL nicht erlaubt.' };
  }

  if (v4 !== null && isBlockedIpv4(v4)) {
    return { ok: false, message: 'Base-URL nicht erlaubt.' };
  }

  if (v6Words !== null) {
    const isUnspecified = v6Words.every((w) => w === 0);
    const isLinkLocal = (v6Words[0]! & 0xffc0) === 0xfe80; // fe80::/10
    const isUniqueLocal = (v6Words[0]! & 0xfe00) === 0xfc00; // fc00::/7
    const isMulticast = (v6Words[0]! & 0xff00) === 0xff00; // ff00::/8
    const isTeredo = v6Words[0] === 0x2001 && v6Words[1] === 0x0000; // 2001:0::/32
    const isIpv4Mapped =
      v6Words[0] === 0 &&
      v6Words[1] === 0 &&
      v6Words[2] === 0 &&
      v6Words[3] === 0 &&
      v6Words[4] === 0 &&
      v6Words[5] === 0xffff;
    const isNat64WellKnown =
      v6Words[0] === 0x0064 &&
      v6Words[1] === 0xff9b &&
      v6Words[2] === 0 &&
      v6Words[3] === 0 &&
      v6Words[4] === 0 &&
      v6Words[5] === 0;
    if (isUnspecified || isLinkLocal || isUniqueLocal || isMulticast || isTeredo) {
      return { ok: false, message: 'Base-URL nicht erlaubt.' };
    }
    if (isIpv4Mapped || isNat64WellKnown) {
      const embedded: [number, number, number, number] = [
        (v6Words[6]! >> 8) & 0xff,
        v6Words[6]! & 0xff,
        (v6Words[7]! >> 8) & 0xff,
        v6Words[7]! & 0xff,
      ];
      if (isBlockedIpv4(embedded) || isPrivateLanIpv4(embedded) || embedded[0] === 127) {
        return { ok: false, message: 'Base-URL nicht erlaubt.' };
      }
      if (isNat64WellKnown) {
        return { ok: false, message: 'Base-URL nicht erlaubt.' };
      }
    }
  }

  if (
    !isLoopback &&
    !isCloud &&
    (host.endsWith('.internal') ||
      host.endsWith('.local') ||
      host === 'metadata.google.internal' ||
      host === 'metadata.goog')
  ) {
    return { ok: false, message: 'Base-URL nicht erlaubt.' };
  }

  if (host === 'metadata.google.internal' || host === 'metadata.goog') {
    return { ok: false, message: 'Base-URL nicht erlaubt.' };
  }

  const isPrivateLan = v4 !== null && isPrivateLanIpv4(v4);
  if (!isLoopback && !isPrivateLan && parsed.protocol !== 'https:') {
    return { ok: false, message: 'Nicht-lokale Base-URLs erfordern HTTPS.' };
  }

  return { ok: true, url: parsed.toString().replace(/\/+$/, '') };
}
