/**
 * openui-prompt — compact Open Intelligent UI system prompt for Aiberto chat finals.
 * Location: server/src/application/aiberto-ask/openui-prompt.ts
 *
 * Full Intelligent UI library prompt (~23k+) exceeds typical Ollama context; we ship a
 * compact generated subset. Regenerate: `node scripts/generate-aiberto-openui-prompt.mjs`.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROMPT_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  'generated/openui-compact-prompt.txt',
);

let cached: string | null = null;

export function loadAibertoOpenUiSystemPrompt(): string {
  if (cached !== null) return cached;
  try {
    cached = readFileSync(PROMPT_PATH, 'utf8').trim();
  } catch {
    cached =
      'Final answers use openui-lang: start with root = Col(...). UI copy in German. ' +
      'Tool calls remain JSON only: {"tool":"<id>","args":{…}}.';
  }
  return cached;
}

/** Bridge rules that sit between the harness tool catalog and the OpenUI Lang prompt. */
export const AIBERTO_OPENUI_BRIDGE =
  '\n\n--- Open Intelligent UI (Antwort-Rendering) ---\n' +
  'Tool-Runden: ausschließlich JSON {"tool":"…","args":{…}}.\n' +
  'Finale Nutzerantwort: openui-lang (root = Col(...)) — aber Navigation passiert in der echten App via app.navigate ClientAction, nicht als Fake-Screen im Chat.\n' +
  'Nach app.navigate: kurze Bestätigung (Titel/ID nur aus Tool-Ergebnis). Keine Karte „Saga geöffnet“ mit erfundenen/archivierten Namen.\n' +
  'Saga-IDs immer frisch aus project.list — nie aus Chat-History.\n';
