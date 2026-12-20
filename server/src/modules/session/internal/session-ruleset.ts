/**
 * Session ruleset binding helpers (MP-R05 / #1357).
 * Location: server/src/modules/session/internal/session-ruleset.ts
 */
import type { HostDatabase } from '../../../persistence/open-database.ts';
import {
  DEFAULT_RULESET_KEY,
  OFFICIAL_RULESET_DISPLAY_NAMES,
} from '../../rulesets/kernel.ts';

export const DEFAULT_SESSION_RULESET_KEY = DEFAULT_RULESET_KEY;

export function resolveRulesetDisplayName(
  rulesetKey: string,
  catalogName?: string | null,
): string {
  const trimmedName = typeof catalogName === 'string' ? catalogName.trim() : '';
  if (trimmedName) return trimmedName;
  const official = (OFFICIAL_RULESET_DISPLAY_NAMES as Record<string, string | undefined>)[
    rulesetKey
  ];
  return official ?? rulesetKey;
}

/**
 * Read character's ruleset key from characters.sheet_json.
 * Legacy/minimal sheets without an explicit ruleset field default to 'sagatree-core'.
 */
export function resolveCharacterRulesetKey(sheetJson: string | null | undefined): string {
  if (typeof sheetJson === 'string' && sheetJson.trim() !== '') {
    try {
      const parsed = JSON.parse(sheetJson) as Record<string, unknown> | null;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const field of ['ruleset_key', 'rulesetKey', 'ruleset'] as const) {
          const raw = parsed[field];
          if (typeof raw === 'string' && raw.trim() !== '') {
            return raw.trim();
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
  rulesetKeyRaw?: string | null,
):
  | { readonly ok: true; readonly rulesetKey: string; readonly rulesetDisplayName: string }
  | { readonly ok: false; readonly error: string } {
  if (rulesetKeyRaw === undefined || rulesetKeyRaw === null) {
    const row = db
      .prepare('SELECT id, name FROM rulesets WHERE id = ?')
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
  const row = db
    .prepare('SELECT id, name FROM rulesets WHERE id = ?')
    .get(trimmed) as { id: string; name: string } | undefined;
  if (!row) {
    return { ok: false, error: `UNKNOWN_RULESET:Unbekanntes Regelwerk: ${trimmed}` };
  }
  return {
    ok: true,
    rulesetKey: row.id,
    rulesetDisplayName: resolveRulesetDisplayName(row.id, row.name),
  };
}
