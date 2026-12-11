/**
 * live-log — Parse / serialize Storygraph Live-Log (Actual-Play session log).
 * Location: src/domains/lorekeeper/live-log.ts
 */
import {
  LORE_LIVE_LOG_PREFIX,
  type LoreLiveLogEntry,
  type LoreLiveLogDice,
} from './contracts/lorekeeper.types';

const KINDS = new Set(['table', 'narration', 'speech', 'npc', 'dice', 'action']);

function asDice(value: unknown): LoreLiveLogDice | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (typeof row.label !== 'string' || !row.label.trim()) return null;
  const result =
    row.result === 'success' ||
    row.result === 'fail' ||
    row.result === 'crit' ||
    row.result === 'fumble' ||
    row.result === 'mixed'
      ? row.result
      : null;
  return {
    label: row.label.trim(),
    target: typeof row.target === 'number' ? row.target : null,
    roll: typeof row.roll === 'number' ? row.roll : null,
    modifier: typeof row.modifier === 'number' ? row.modifier : null,
    total: typeof row.total === 'number' ? row.total : null,
    result,
  };
}

function asEntry(value: unknown): LoreLiveLogEntry | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const kind = typeof row.kind === 'string' ? row.kind : '';
  const text = typeof row.text === 'string' ? row.text : '';
  const t = typeof row.t === 'string' ? row.t : '';
  if (!KINDS.has(kind) || !text.trim() || !t.trim()) return null;
  return {
    t: t.trim(),
    kind: kind as LoreLiveLogEntry['kind'],
    playerName: typeof row.playerName === 'string' ? row.playerName : undefined,
    characterName: typeof row.characterName === 'string' ? row.characterName : undefined,
    spokenBy: row.spokenBy === 'gm' || row.spokenBy === 'player' ? row.spokenBy : undefined,
    text: text.trim(),
    dice: asDice(row.dice),
    action: typeof row.action === 'string' ? row.action : null,
  };
}

/** True when transcript payload is the structured Live-Log format. */
export function isLoreLiveLogPayload(raw: string | null | undefined): boolean {
  const text = typeof raw === 'string' ? raw.trim() : '';
  return text.startsWith(LORE_LIVE_LOG_PREFIX);
}

/** Parse Live-Log JSON; returns null for legacy HTML/markdown transcripts. */
export function parseLoreLiveLog(raw: string | null | undefined): LoreLiveLogEntry[] | null {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text.startsWith(LORE_LIVE_LOG_PREFIX)) return null;
  const jsonPart = text.slice(LORE_LIVE_LOG_PREFIX.length).trim();
  try {
    const parsed = JSON.parse(jsonPart) as unknown;
    if (!Array.isArray(parsed)) return null;
    const entries = parsed.map(asEntry).filter((e): e is LoreLiveLogEntry => e != null);
    return entries.length > 0 ? entries : null;
  } catch {
    return null;
  }
}

/** Serialize entries into the transcriptMarkdown storage string. */
export function serializeLoreLiveLog(entries: readonly LoreLiveLogEntry[]): string {
  return `${LORE_LIVE_LOG_PREFIX}\n${JSON.stringify(entries)}`;
}
