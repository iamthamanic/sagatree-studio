/**
 * aiberto-live-chat — in-memory chat transcript that survives ChatPanel remounts.
 * Location: src/app/ai-assistant/aiberto-live-chat.ts
 *
 * localStorage alone races with empty persist writes; this keeps the open session.
 */
import type { AibertoAskCitation } from '../../infrastructure/ai/aiberto-ask-service';
import type { AibertoToolActivity } from './AibertoToolActivityCard';

export type AibertoLiveTextMessage = {
  readonly kind?: 'text';
  readonly id: string;
  readonly role: 'user' | 'assistant' | 'system';
  readonly text: string;
  readonly attachments?: readonly {
    readonly id: string;
    readonly kind: 'image' | 'audio';
    readonly url: string;
    readonly name: string;
    readonly mime: string;
    readonly sizeBytes: number;
  }[];
  readonly citations?: readonly AibertoAskCitation[];
  readonly streaming?: boolean;
};

export type AibertoLiveToolMessage = {
  readonly kind: 'tool';
  readonly id: string;
  readonly activity: AibertoToolActivity;
};

export type AibertoLiveMessage = AibertoLiveTextMessage | AibertoLiveToolMessage;

type Listener = () => void;

let live: AibertoLiveMessage[] = [];
const listeners = new Set<Listener>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function readAibertoLiveChat(): readonly AibertoLiveMessage[] {
  return live;
}

export function writeAibertoLiveChat(messages: readonly AibertoLiveMessage[]): void {
  live = [...messages];
  emit();
}

export function clearAibertoLiveChat(): void {
  live = [];
  emit();
}

export function subscribeAibertoLiveChat(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
