/**
 * aiberto-chat-store — durable chat history + compact memory (local, efficient).
 * Location: src/app/ai-assistant/aiberto-chat-store.ts
 *
 * History = recent transcript for continuity.
 * Memory = ultra-compact RAG facts auto-extracted from turns (downloadable).
 */

export const AIBERTO_CHAT_HISTORY_KEY = 'sagatree-aiberto-chat-history-v1';
export const AIBERTO_MEMORY_KEY = 'sagatree-aiberto-memory-v1';

export const AIBERTO_CHAT_HISTORY_MAX = 80;
export const AIBERTO_MEMORY_MAX = 64;

export type AibertoStoredChatMessage = {
  readonly id: string;
  readonly role: 'user' | 'assistant' | 'system';
  readonly text: string;
  readonly at: string;
};

export type AibertoMemoryFact = {
  readonly id: string;
  readonly text: string;
  readonly tags: readonly string[];
  readonly at: string;
  /** Higher = more useful / recent reinforcement. */
  readonly score: number;
};

type Listener = () => void;

const historyListeners = new Set<Listener>();
const memoryListeners = new Set<Listener>();

function emit(set: Set<Listener>): void {
  for (const listener of set) listener();
}

function safeParse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function readAibertoChatHistory(): AibertoStoredChatMessage[] {
  try {
    const parsed = safeParse<unknown>(localStorage.getItem(AIBERTO_CHAT_HISTORY_KEY));
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((row): row is AibertoStoredChatMessage => {
        if (!row || typeof row !== 'object') return false;
        const r = row as Record<string, unknown>;
        return (
          typeof r.id === 'string' &&
          (r.role === 'user' || r.role === 'assistant' || r.role === 'system') &&
          typeof r.text === 'string' &&
          typeof r.at === 'string'
        );
      })
      .slice(-AIBERTO_CHAT_HISTORY_MAX);
  } catch {
    return [];
  }
}

export function writeAibertoChatHistory(messages: readonly AibertoStoredChatMessage[]): void {
  try {
    const trimmed = messages.slice(-AIBERTO_CHAT_HISTORY_MAX).map((m) => ({
      id: m.id,
      role: m.role,
      text: m.text.slice(0, 4_000),
      at: m.at,
    }));
    localStorage.setItem(AIBERTO_CHAT_HISTORY_KEY, JSON.stringify(trimmed));
  } catch {
    /* quota / private mode */
  }
  emit(historyListeners);
}

export function clearAibertoChatHistory(): void {
  try {
    localStorage.setItem(AIBERTO_CHAT_HISTORY_KEY, '[]');
  } catch {
    try {
      localStorage.removeItem(AIBERTO_CHAT_HISTORY_KEY);
    } catch {
      /* ignore */
    }
  }
  emit(historyListeners);
}

export function subscribeAibertoChatHistory(listener: Listener): () => void {
  historyListeners.add(listener);
  return () => historyListeners.delete(listener);
}

export function readAibertoMemory(): AibertoMemoryFact[] {
  try {
    const parsed = safeParse<unknown>(localStorage.getItem(AIBERTO_MEMORY_KEY));
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((row): row is AibertoMemoryFact => {
        if (!row || typeof row !== 'object') return false;
        const r = row as Record<string, unknown>;
        return (
          typeof r.id === 'string' &&
          typeof r.text === 'string' &&
          Array.isArray(r.tags) &&
          typeof r.at === 'string' &&
          typeof r.score === 'number'
        );
      })
      .slice(0, AIBERTO_MEMORY_MAX);
  } catch {
    return [];
  }
}

export function writeAibertoMemory(facts: readonly AibertoMemoryFact[]): void {
  try {
    const sorted = [...facts]
      .sort((a, b) => b.score - a.score || b.at.localeCompare(a.at))
      .slice(0, AIBERTO_MEMORY_MAX);
    localStorage.setItem(AIBERTO_MEMORY_KEY, JSON.stringify(sorted));
  } catch {
    /* quota */
  }
  emit(memoryListeners);
}

export function clearAibertoMemory(): void {
  try {
    localStorage.removeItem(AIBERTO_MEMORY_KEY);
  } catch {
    /* ignore */
  }
  emit(memoryListeners);
}

/** Clears memory facts and the full chat history together (settings UX). */
export function clearAibertoConversation(): void {
  clearAibertoMemory();
  clearAibertoChatHistory();
}

export function subscribeAibertoMemory(listener: Listener): () => void {
  memoryListeners.add(listener);
  return () => memoryListeners.delete(listener);
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3)
    .slice(0, 40);
}

/** Cheap lexical RAG — top facts overlapping the query. */
export function retrieveAibertoMemoryForQuery(
  query: string,
  limit = 12,
): AibertoMemoryFact[] {
  const facts = readAibertoMemory();
  if (facts.length === 0) return [];
  const qTokens = new Set(tokenize(query));
  if (qTokens.size === 0) {
    return facts.slice(0, limit);
  }
  const scored = facts.map((fact) => {
    const tokens = tokenize(fact.text);
    let overlap = 0;
    for (const t of tokens) {
      if (qTokens.has(t)) overlap += 1;
    }
    return { fact, rank: overlap * 2 + fact.score * 0.1 };
  });
  scored.sort((a, b) => b.rank - a.rank);
  const picked = scored.filter((s) => s.rank > 0).slice(0, limit).map((s) => s.fact);
  if (picked.length > 0) return picked;
  return facts.slice(0, Math.min(limit, 6));
}

/** Extract durable facts from a user→assistant exchange (heuristic, no extra LLM). */
export function ingestAibertoExchange(userText: string, assistantText: string): void {
  const user = userText.replace(/\s+/g, ' ').trim();
  if (user.length < 12) return;

  const candidates: string[] = [];
  const prefer =
    user.match(
      /(?:ich (?:heiße|bin|spiele|mag|will|brauche|nutze|habe)|mein(?:e|en)?\s+\w+|bitte merke|merk dir|remember)\b[\s\S]{0,160}/i,
    )?.[0] ?? null;
  if (prefer) candidates.push(prefer.trim());

  if (/abenteuer|saga|session|charakter|welt|kampagne/i.test(user) && user.length <= 220) {
    candidates.push(user);
  }

  if (candidates.length === 0 && user.length <= 160 && /[!?.]$/.test(user) === false) {
    // Short declarative lines often encode preferences.
    if (/\b(ist|sind|soll|heißt|spielt)\b/i.test(user)) candidates.push(user);
  }

  if (candidates.length === 0) return;

  const now = new Date().toISOString();
  const existing = readAibertoMemory();
  const next = [...existing];

  for (const raw of candidates.slice(0, 2)) {
    const text = raw.slice(0, 220).trim();
    if (text.length < 10) continue;
    const tags = tokenize(text).slice(0, 8);
    const dup = next.findIndex((f) => f.text.toLowerCase() === text.toLowerCase());
    if (dup >= 0) {
      next[dup] = { ...next[dup], score: next[dup].score + 1, at: now, tags };
      continue;
    }
    next.unshift({
      id: `mem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      text,
      tags,
      at: now,
      score: 1,
    });
  }

  // Tiny assistant summary crumb when it listed concrete resources.
  const listHint = assistantText.match(
    /(?:Abenteuer|Sessions?|Charaktere?|Welten)[^.!?\n]{0,120}/i,
  )?.[0];
  if (listHint && listHint.length > 20) {
    next.unshift({
      id: `mem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      text: listHint.trim().slice(0, 220),
      tags: tokenize(listHint).slice(0, 8),
      at: now,
      score: 0.5,
    });
  }

  writeAibertoMemory(next);
}

export function exportAibertoMemoryJson(): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      kind: 'sagatree-aiberto-memory',
      version: 1,
      facts: readAibertoMemory(),
      historyPreview: readAibertoChatHistory().slice(-20),
    },
    null,
    2,
  );
}

export function downloadAibertoMemory(): void {
  const blob = new Blob([exportAibertoMemoryJson()], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `aiberto-gedaechtnis-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

/** Last N user/assistant turns for the host ask body (excludes current draft). */
export function historyTurnsForAsk(
  messages: readonly { readonly role: string; readonly text: string }[],
  limit = 10,
): { readonly role: 'user' | 'assistant'; readonly content: string }[] {
  const turns: { role: 'user' | 'assistant'; content: string }[] = [];
  for (const m of messages) {
    if (m.role !== 'user' && m.role !== 'assistant') continue;
    const content = m.text.replace(/\s+/g, ' ').trim();
    if (!content) continue;
    turns.push({ role: m.role, content: content.slice(0, 1_200) });
  }
  return turns.slice(-limit);
}
