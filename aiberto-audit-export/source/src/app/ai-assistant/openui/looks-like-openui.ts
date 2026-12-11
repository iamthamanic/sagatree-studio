/**
 * looks-like-openui — heuristic: treat assistant text as OpenUI Lang vs markdown.
 * Location: src/app/ai-assistant/openui/looks-like-openui.ts
 */

const OPENUI_ROOT = /^\s*root\s*=\s*Col\s*\(/m;
const OPENUI_STATEMENT = /^\s*[A-Za-z_][\w]*\s*=\s*(?:Col|Row|Card|Title|Text|List|Table|Markdown)\s*\(/m;

/** True when the accumulated model text looks like OpenUI Lang (not tool JSON). */
export function looksLikeOpenUiLang(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.startsWith('{')) return false;
  if (OPENUI_ROOT.test(trimmed)) return true;
  if (OPENUI_STATEMENT.test(trimmed) && /Col\s*\(/.test(trimmed)) return true;
  return false;
}
