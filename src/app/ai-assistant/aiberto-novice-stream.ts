/**
 * aiberto-novice-stream — smooth word/chunk streaming helper for offline Novice responses.
 * Respects `prefers-reduced-motion: reduce` (instant full text) and `AbortSignal`.
 */

export const NOVICE_STREAM_CHUNK_DELAY_MS = 20;

export function prefersReducedMotion(inAppReduceMotion = false): boolean {
  if (inAppReduceMotion) return true;
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

export function splitIntoStreamChunks(text: string): string[] {
  if (!text) return [];
  return text.match(/\S+\s*/g) ?? [text];
}

function waitAbortable(ms: number, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve(!signal.aborted);
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function streamTextChunks({
  text,
  signal,
  chunkDelayMs = NOVICE_STREAM_CHUNK_DELAY_MS,
  reducedMotion = prefersReducedMotion(),
  onToken,
}: {
  readonly text: string;
  readonly signal: AbortSignal;
  readonly chunkDelayMs?: number;
  readonly reducedMotion?: boolean;
  readonly onToken: (chunk: string) => void;
}): Promise<{ readonly aborted: boolean; readonly emittedText: string }> {
  if (!text) return { aborted: signal.aborted, emittedText: '' };
  if (signal.aborted) return { aborted: true, emittedText: '' };

  if (reducedMotion || chunkDelayMs <= 0) {
    onToken(text);
    return { aborted: false, emittedText: text };
  }

  const chunks = splitIntoStreamChunks(text);
  let emittedText = '';
  for (let i = 0; i < chunks.length; i += 1) {
    const chunk = chunks[i];
    if (chunk === undefined) continue;
    if (signal.aborted) return { aborted: true, emittedText };
    emittedText += chunk;
    onToken(chunk);
    if (i < chunks.length - 1) {
      const keepGoing = await waitAbortable(chunkDelayMs, signal);
      if (!keepGoing) return { aborted: true, emittedText };
    }
  }
  return { aborted: false, emittedText };
}
