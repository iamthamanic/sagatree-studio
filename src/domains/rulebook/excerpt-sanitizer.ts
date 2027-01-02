/**
 * excerpt-sanitizer — clean rulebook markdown into readable single-line excerpts.
 * Location: src/domains/rulebook/excerpt-sanitizer.ts
 *
 * Pure helper (no React, DOM, or HTTP). Unwraps fenced code blocks linearly (zero ReDoS),
 * formats table rows cleanly, removes heading/rule noise, and snaps truncation to words.
 */

const MAX_EXCERPT_INPUT_CHARS = 64_000;
const TABLE_SEP_RE = /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/;
const TABLE_HEADER_FIRST_CELLS = new Set([
  'ergebnis', 'schwierigkeit', 'wert', 'stufe', 'attribut', 'merkmal',
  'essenz', 'archetyp', 'schutz', 'klasse', 'rolle', 'begegnung', 'nr.',
]);

function normalizeForMatch(value: string): string {
  return value
    .replace(/[ßẞ]/g, 'ss')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function unwrapFencesLinear(raw: string): string {
  const lines = raw.split(/\r?\n/);
  const out: string[] = [];
  let inFence = false;
  let fenceBuffer: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) {
      if (!inFence) {
        inFence = true;
        fenceBuffer = [];
      } else {
        inFence = false;
        const compact = fenceBuffer.join(' ').trim();
        if (compact) out.push(compact);
        fenceBuffer = [];
      }
      continue;
    }
    if (inFence) {
      if (trimmed) fenceBuffer.push(trimmed);
    } else {
      out.push(line);
    }
  }
  if (inFence && fenceBuffer.length > 0) {
    out.push(fenceBuffer.join(' ').trim());
  }
  return out.join('\n');
}

function formatTableRow(line: string): string | null {
  if (!line.includes('|') || TABLE_SEP_RE.test(line)) return null;
  const cells = line
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => c.trim())
    .filter(Boolean);
  if (cells.length === 0) return null;
  if (cells.length >= 2 && TABLE_HEADER_FIRST_CELLS.has((cells[0] ?? '').toLowerCase())) {
    return null;
  }
  return cells.length === 2 ? `${cells[0]}: ${cells[1]}` : cells.join(' · ');
}

export function cleanRulebookMarkdownToText(rawMarkdown: string): string {
  if (!rawMarkdown) return '';
  const bounded =
    rawMarkdown.length > MAX_EXCERPT_INPUT_CHARS
      ? rawMarkdown.slice(0, MAX_EXCERPT_INPUT_CHARS)
      : rawMarkdown;
  const unwrapped = unwrapFencesLinear(bounded);
  const out: string[] = [];

  for (const rawLine of unwrapped.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || /^[-=*]{3,}$/.test(line) || TABLE_SEP_RE.test(line)) continue;
    if (line.startsWith('|') && line.includes('|', 1)) {
      const row = formatTableRow(line);
      if (row) out.push(row);
      continue;
    }
    const cleaned = line
      .replace(/^#{1,6}\s+|^[-*+]\s+|^\d+\.\s+/g, '')
      .replace(/`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\([^)]+\)/g, '$1$2$3$4')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned) out.push(cleaned);
  }

  return out
    .join(' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function snapStartToBoundary(text: string, approxStart: number): number {
  if (approxStart <= 0) return 0;
  const backFrom = Math.max(0, approxStart - 60);
  const windowBack = text.slice(backFrom, approxStart + 1);
  const sentenceMatch = Math.max(
    windowBack.lastIndexOf('. '),
    windowBack.lastIndexOf('! '),
    windowBack.lastIndexOf('? '),
  );
  if (sentenceMatch >= 0 && backFrom + sentenceMatch + 2 < text.length) {
    return backFrom + sentenceMatch + 2;
  }
  const midWord =
    !/\s/.test(text[approxStart - 1] ?? '') && !/\s/.test(text[approxStart] ?? '');
  const idx = midWord ? text.indexOf(' ', approxStart) + 1 : approxStart;
  return idx > 0 && idx < text.length ? idx : 0;
}

export function sanitizeRulebookExcerpt(
  rawMarkdown: string,
  highlightTerms: readonly string[] = [],
  maxLen = 220,
): string {
  const clean = cleanRulebookMarkdownToText(rawMarkdown);
  const safeMax = Number.isFinite(maxLen) ? maxLen : 220;
  const limit = Math.max(60, Math.floor(safeMax));
  if (!clean || clean.length <= limit) return clean;

  const lower = normalizeForMatch(clean);
  let matchIdx = -1;
  for (const rawTerm of highlightTerms) {
    const term = normalizeForMatch(rawTerm.trim());
    if (term.length < 2) continue;
    const found = lower.indexOf(term);
    if (found >= 0) {
      matchIdx = found;
      break;
    }
  }

  let start = matchIdx > Math.floor(limit * 0.45) ? snapStartToBoundary(clean, Math.max(0, matchIdx - 48)) : 0;
  if (matchIdx >= 0 && start > matchIdx) {
    start = snapStartToBoundary(clean, Math.max(0, matchIdx - 12));
  }
  if (matchIdx >= 0 && start > matchIdx) {
    start = 0;
  }

  const approxEnd = Math.min(clean.length, start + limit);
  const slice = clean.slice(start, approxEnd);
  const sentenceEnd = Math.max(
    slice.lastIndexOf('. '),
    slice.lastIndexOf('! '),
    slice.lastIndexOf('? '),
  );
  const spaceEnd = slice.lastIndexOf(' ');
  const end =
    approxEnd >= clean.length
      ? clean.length
      : sentenceEnd >= Math.floor(slice.length * 0.6)
        ? start + sentenceEnd + 1
        : spaceEnd >= Math.floor(slice.length * 0.5)
          ? start + spaceEnd
          : approxEnd;

  const snippet = clean.slice(start, end).trim();
  const prefix = start > 0 ? '… ' : '';
  const suffix = end < clean.length && !/[.!?]$/.test(snippet) ? '…' : '';
  return `${prefix}${snippet}${suffix}`;
}
