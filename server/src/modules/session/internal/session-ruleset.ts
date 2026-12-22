/**
 * Session ruleset binding helpers (MP-R05 / #1357).
 * Location: server/src/modules/session/internal/session-ruleset.ts
 */
import { z } from 'zod';
import type { HostDatabase } from '../../../persistence/open-database.ts';
import {
  DEFAULT_RULESET_KEY,
  OFFICIAL_RULESET_DISPLAY_NAMES,
} from '../../rulesets/kernel.ts';

export const DEFAULT_SESSION_RULESET_KEY = DEFAULT_RULESET_KEY;

const SheetObjectSchema = z.record(z.string(), z.unknown());

export function resolveRulesetDisplayName(
  rulesetKey: string,
  catalogName?: string | null,
): string {
  const trimmedName = typeof catalogName === 'string' ? catalogName.trim() : '';
  if (trimmedName) return trimmedName;
  if (Object.hasOwn(OFFICIAL_RULESET_DISPLAY_NAMES, rulesetKey)) {
    const official =
      OFFICIAL_RULESET_DISPLAY_NAMES[rulesetKey as keyof typeof OFFICIAL_RULESET_DISPLAY_NAMES];
    if (typeof official === 'string' && official.length > 0) return official;
  }
  return rulesetKey;
}

/**
 * Read character's ruleset key from characters.sheet_json.
 * Legacy/minimal sheets without an explicit ruleset field default to 'sagatree-core'.
 */
export function resolveCharacterRulesetKey(sheetJson: string | null | undefined): string {
  if (typeof sheetJson === 'string' && sheetJson.trim() !== '') {
    try {
      const raw: unknown = JSON.parse(sheetJson);
      const parsed = SheetObjectSchema.safeParse(raw);
      if (parsed.success) {
        for (const key of ['ruleset_key', 'rulesetKey', 'ruleset'] as const) {
          const candidate = parsed.data[key];
          if (typeof candidate === 'string' && candidate.trim() !== '') {
            return candidate.trim();
          }
        }
      }
    } catch {
      /* malformed JSON falls back to default */
    }
  }
  return DEFAULT_SESSION_RULESET_KEY;
}

export function validateSessionRulesetKey(
  db: HostDatabase,
  actorIds: readonly string[],
  rulesetKeyRaw?: string | null,
):
  | { readonly ok: true; readonly rulesetKey: string; readonly rulesetDisplayName: string }
  | { readonly ok: false; readonly error: string } {
  if (rulesetKeyRaw === undefined || rulesetKeyRaw === null) {
    const row = db
      .prepare(
        'SELECT id, name FROM rulesets WHERE id = ? AND (is_official = 1 OR is_public = 1)',
      )
      .get(DEFAULT_SESSION_RULESET_KEY) as { id: string; name: string } | undefined;
    return {
      ok: true,
      rulesetKey: DEFAULT_SESSION_RULESET_KEY,
      rulesetDisplayName: resolveRulesetDisplayName(DEFAULT_SESSION_RULESET_KEY, row?.name),
    };
  }
  const trimmed = typeof rulesetKeyRaw === 'string' ? rulesetKeyRaw.trim() : '';
  if (!trimmed) {
    return { ok: false, error: 'INVALID_RULESET_KEY:Regelwerk-Schlüssel darf nicht leer sein' };
  }
  const normalizedActors = actorIds
    .map((id) => (typeof id === 'string' ? id.trim() : ''))
    .filter((id) => id.length > 0);
  const row =
    normalizedActors.length > 0
      ? (db
          .prepare(
            `SELECT id, name FROM rulesets
             WHERE id = ?
               AND (is_official = 1 OR is_public = 1 OR creator_user_id IN (${normalizedActors.map(() => '?').join(', ')}))`,
          )
          .get(trimmed, ...normalizedActors) as { id: string; name: string } | undefined)
      : (db
          .prepare(
            'SELECT id, name FROM rulesets WHERE id = ? AND (is_official = 1 OR is_public = 1)',
          )
          .get(trimmed) as { id: string; name: string } | undefined);
  if (!row) {
    // Fail-closed: private rulesets owned by other users return the exact same error
    // as nonexistent rulesets so no existence oracle or private name leaks.
    return { ok: false, error: `UNKNOWN_RULESET:Unbekanntes Regelwerk: ${trimmed.slice(0, 80)}` };
  }
  return {
    ok: true,
    rulesetKey: row.id,
    rulesetDisplayName: resolveRulesetDisplayName(row.id, row.name),
  };
}
