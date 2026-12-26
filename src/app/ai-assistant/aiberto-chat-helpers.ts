/**
 * aiberto-chat-helpers — Shared types, limits, and pure helpers for AibertoChatPanel.
 */
import type { AibertoAskCitation } from '../../infrastructure/ai/aiberto-ask-service';
import type { AibertoWriteProposal } from '../../infrastructure/ai/aiberto-tools-service';
import type { AibertoReplyBlock } from '../../domains/ai-providers/aiberto-tiers';
import type { AibertoModeBadgeInfo } from './AibertoTierHeader';

export type ChatRole = 'user' | 'assistant' | 'system';

export type ChatAttachment = {
  readonly id: string;
  readonly kind: 'image' | 'audio';
  readonly url: string;
  readonly name: string;
  readonly mime: string;
  readonly sizeBytes: number;
};

export type ChatMessage = {
  readonly id: string;
  readonly role: ChatRole;
  readonly text: string;
  readonly attachments?: readonly ChatAttachment[];
  readonly citations?: readonly AibertoAskCitation[];
  readonly blocks?: readonly AibertoReplyBlock[];
  readonly modeBadge?: AibertoModeBadgeInfo;
  readonly streaming?: boolean;
};

export type PendingAttachment = ChatAttachment;

export type ContextChip = {
  readonly kind: string;
  readonly id: string;
  readonly label: string;
};

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 12 * 1024 * 1024;
export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif';
export const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `msg-${crypto.randomUUID()}`;
  }
  return `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function sanitizeUntrustedLabel(raw: string, maxLen = 80): string {
  let out = '';
  for (let i = 0; i < raw.length && out.length < maxLen; i += 1) {
    const code = raw.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      out += ' ';
    } else {
      out += raw[i] ?? '';
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

export function applyClientNavigate(path: string, navigateToPath: (path: string) => void): void {
  navigateToPath(path);
}

export function revokeUrl(url: string): void {
  try {
    URL.revokeObjectURL(url);
  } catch {
    // ignore
  }
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function attachmentPromptNote(attachments: readonly ChatAttachment[]): string {
  if (attachments.length === 0) return '';
  const parts = attachments.map((a) => {
    const safeName = sanitizeUntrustedLabel(a.name, 64) || 'attachment';
    return a.kind === 'image' ? `Bild „${safeName}“` : `Sprachnachricht „${safeName}“`;
  });
  return `[Anhang: ${parts.join(', ')}]`;
}

export function isValidWriteProposal(detail: unknown): detail is AibertoWriteProposal {
  if (!detail || typeof detail !== 'object') return false;
  const candidate = detail as Partial<AibertoWriteProposal>;
  return (
    candidate.status === 'pending' &&
    typeof candidate.proposalId === 'string' &&
    Boolean(candidate.proposalId.trim()) &&
    typeof candidate.toolId === 'string' &&
    Boolean(candidate.toolId.trim()) &&
    typeof candidate.nonce === 'string' &&
    Boolean(candidate.nonce.trim()) &&
    typeof candidate.argsHash === 'string' &&
    Boolean(candidate.argsHash.trim()) &&
    typeof candidate.expectedRevision === 'string' &&
    Boolean(candidate.expectedRevision.trim()) &&
    typeof candidate.summaryDe === 'string' &&
    Boolean(candidate.summaryDe.trim()) &&
    typeof candidate.expiresAt === 'string' &&
    Number.isFinite(Date.parse(candidate.expiresAt)) &&
    typeof candidate.createdAt === 'string' &&
    Number.isFinite(Date.parse(candidate.createdAt)) &&
    Boolean(candidate.preview) &&
    typeof candidate.preview === 'object' &&
    !Array.isArray(candidate.preview)
  );
}
