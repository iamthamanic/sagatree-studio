/**
 * safe-chat-markdown — linear safe markdown renderer for Aiberto chat (AIB-05 / #1566).
 * Location: src/app/ai-assistant/safe-chat-markdown.tsx
 *
 * Renders React text/element nodes only — never assigns raw HTML from model text.
 */
import type { ReactNode } from 'react';

const MAX_MARKDOWN_CHARS = 32_000;

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Strip citation markers for display when chips are rendered separately. */
export function stripCitationMarkers(text: string): string {
  return text
    .replace(/\[(?:cite|section|id):\s*[a-zA-Z0-9_.:-]+\]/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

function splitMarkdownSegments(text: string): Array<{ kind: 'prose' | 'code'; content: string }> {
  const segments: Array<{ kind: 'prose' | 'code'; content: string }> = [];
  const lines = text.split(/\r?\n/);
  let inFence = false;
  let buffer: string[] = [];

  const flush = (kind: 'prose' | 'code') => {
    const joined = buffer.join('\n').trim();
    if (joined) segments.push({ kind, content: joined });
    buffer = [];
  };

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      if (!inFence) {
        flush('prose');
        inFence = true;
      } else {
        flush('code');
        inFence = false;
      }
      continue;
    }
    buffer.push(line);
  }
  flush(inFence ? 'code' : 'prose');
  return segments;
}

/**
 * Small safe markdown subset: fenced code/formula blocks, paragraphs, **bold**, *italic*,
 * `code`, and newlines. Linear parsing avoids ReDoS on malformed fences.
 */
export function renderSafeChatMarkdown(raw: string): ReactNode {
  const bounded = raw.length > MAX_MARKDOWN_CHARS ? raw.slice(0, MAX_MARKDOWN_CHARS) : raw;
  const text = stripCitationMarkers(bounded);
  if (!text) return null;

  const nodes: ReactNode[] = [];
  splitMarkdownSegments(text).forEach((seg, sIdx) => {
    if (seg.kind === 'code') {
      nodes.push(
        <div
          key={`code-${sIdx}`}
          className="whitespace-pre-wrap break-words rounded-lg border border-border bg-muted/60 px-3 py-2 font-mono text-xs leading-relaxed text-foreground"
        >
          {seg.content}
        </div>,
      );
      return;
    }
    seg.content.split(/\n{2,}/).forEach((para, pIdx) => {
      const lines = para.split('\n');
      nodes.push(
        <p key={`p-${sIdx}-${pIdx}`} className="whitespace-pre-wrap break-words text-sm leading-relaxed">
          {lines.map((line, lIdx) => (
            <span key={`l-${sIdx}-${pIdx}-${lIdx}`}>
              {lIdx > 0 ? <br /> : null}
              {renderInline(line)}
            </span>
          ))}
        </p>,
      );
    });
  });

  return nodes;
}

function renderInline(line: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const codeSplit = line.split(/(`[^`]+`)/g);
  codeSplit.forEach((chunk, i) => {
    if (chunk.startsWith('`') && chunk.endsWith('`') && chunk.length >= 2) {
      nodes.push(
        <code key={`c-${i}`} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">
          {chunk.slice(1, -1)}
        </code>,
      );
      return;
    }
    const boldSplit = chunk.split(/(\*\*[^*]+\*\*)/g);
    boldSplit.forEach((b, j) => {
      if (b.startsWith('**') && b.endsWith('**') && b.length >= 4) {
        nodes.push(
          <strong key={`b-${i}-${j}`} className="font-semibold">
            {b.slice(2, -2)}
          </strong>,
        );
        return;
      }
      const italicSplit = b.split(/(\*[^*]+\*)/g);
      italicSplit.forEach((it, k) => {
        if (it.startsWith('*') && it.endsWith('*') && it.length >= 2 && !it.startsWith('**')) {
          nodes.push(
            <em key={`i-${i}-${j}-${k}`} className="italic">
              {it.slice(1, -1)}
            </em>,
          );
          return;
        }
        if (it) nodes.push(<span key={`t-${i}-${j}-${k}`}>{it}</span>);
      });
    });
  });
  return nodes;
}

/** Extract citation IDs from model text for chip rendering. */
export function extractDisplayCitationIds(text: string): string[] {
  const found = new Set<string>();
  const re = /\[(?:cite|section|id):\s*(stc-[a-z0-9-]+)\]/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    if (match[1]) found.add(match[1].toLowerCase());
  }
  return [...found];
}
