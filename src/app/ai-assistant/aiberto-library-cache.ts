/**
 * aiberto-library-cache — short-lived FE cache for Aiberto project.list results.
 * Location: src/app/ai-assistant/aiberto-library-cache.ts
 *
 * Prefetch when the companion chat opens so open-adventure intents feel instant.
 */
import { invokeAibertoTool } from '../../infrastructure/ai/aiberto-tools-service';

export type AibertoCachedProject = {
  readonly id: string;
  readonly publicId: string;
  readonly title: string;
  readonly status: string;
};

type CacheEntry = {
  readonly at: number;
  readonly projects: readonly AibertoCachedProject[];
};

const TTL_MS = 60_000;
let entry: CacheEntry | null = null;
let inflight: Promise<readonly AibertoCachedProject[]> | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseProjects(data: unknown): AibertoCachedProject[] {
  if (!isRecord(data) || !Array.isArray(data.projects)) return [];
  const out: AibertoCachedProject[] = [];
  for (const row of data.projects) {
    if (!isRecord(row)) continue;
    if (typeof row.publicId !== 'string' || !row.publicId.startsWith('SA-')) continue;
    if (typeof row.id !== 'string' || typeof row.title !== 'string') continue;
    const status = typeof row.status === 'string' ? row.status : 'active';
    if (status === 'archived') continue;
    out.push({
      id: row.id,
      publicId: row.publicId,
      title: row.title,
      status,
    });
  }
  return out;
}

export function readAibertoProjectCache(): readonly AibertoCachedProject[] | null {
  if (!entry) return null;
  if (Date.now() - entry.at > TTL_MS) {
    entry = null;
    return null;
  }
  return entry.projects;
}

export function peekActiveAibertoProject(): AibertoCachedProject | null {
  const projects = readAibertoProjectCache();
  if (!projects || projects.length === 0) return null;
  return projects.find((p) => p.status === 'active' || p.status === 'paused') ?? projects[0] ?? null;
}

export async function prefetchAibertoProjects(): Promise<readonly AibertoCachedProject[]> {
  const cached = readAibertoProjectCache();
  if (cached) return cached;
  if (inflight) return inflight;

  inflight = (async () => {
    const result = await invokeAibertoTool('project.list', {});
    if (result.status !== 'ok') return [];
    const projects = parseProjects(result.data);
    entry = { at: Date.now(), projects };
    return projects;
  })();

  try {
    return await inflight;
  } finally {
    inflight = null;
  }
}

export function invalidateAibertoProjectCache(): void {
  entry = null;
}
