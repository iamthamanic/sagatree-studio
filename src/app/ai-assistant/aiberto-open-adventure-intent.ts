/**
 * aiberto-open-adventure-intent — FE mirror of host chat-fast-path open-adventure match.
 * Location: src/app/ai-assistant/aiberto-open-adventure-intent.ts
 *
 * Used for optimistic navigate from the project cache before SSE completes.
 * JS `\b` breaks on umlauts — use explicit boundaries instead.
 */

const OPEN_VERB =
  /(^|[^A-Za-z0-9_])(öffne|offen|zeige?|wechsele?|gehe?\s+(?:zu|in)|navigate|open)(?=[^A-Za-z0-9_]|$)/i;
const OPEN_TARGET =
  /(^|[^A-Za-z0-9_])(abenteuer|saga|adventure|projekt|terra\s*cona)(?=[^A-Za-z0-9_]|$)/i;
const MY_CURRENT =
  /(^|[^A-Za-z0-9_])(meine?[sn]?|aktuelle?[sn]?|jetzige[sn]?|aktive[sn]?)(?=[^A-Za-z0-9_]|$)/i;

export function matchOpenActiveAdventureIntent(question: string): boolean {
  const q = question.replace(/\s+/g, ' ').trim();
  if (!q || q.length > 180) return false;
  if (!OPEN_VERB.test(q) || !OPEN_TARGET.test(q)) return false;
  if (MY_CURRENT.test(q)) return true;
  if (/(^|[^A-Za-z0-9_])(terra\s*cona|testabenteuer)(?=[^A-Za-z0-9_]|$)/i.test(q)) {
    return true;
  }
  if (
    /^(öffne|zeige?|open)(?=[^A-Za-z0-9_]|$)/i.test(q) &&
    /(^|[^A-Za-z0-9_])(abenteuer|saga|adventure)(?=[^A-Za-z0-9_]|$)/i.test(q)
  ) {
    return true;
  }
  return false;
}
