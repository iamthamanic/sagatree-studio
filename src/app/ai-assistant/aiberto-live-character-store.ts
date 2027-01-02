/**
 * aiberto-live-character-store — lightweight subscribable bridge exposing the active
 * CharacterEditor hero to AIberto (Issue #1566 Slice 3).
 * Location: src/app/ai-assistant/aiberto-live-character-store.ts
 */
import { useSyncExternalStore } from 'react';
import type { NoviceCharacterContext } from '../../domains/ai-providers/aiberto-tiers';

let currentCharacter: NoviceCharacterContext | null = null;
let currentOwner: symbol | null = null;
let currentSignature = '';
const listeners = new Set<() => void>();

function safeSerialize(next: NoviceCharacterContext | null): string {
  if (!next) return '';
  try {
    return JSON.stringify(next);
  } catch {
    return `${next.id ?? ''}:${next.name}:${next.level}:${Date.now()}`;
  }
}

export function getAibertoLiveCharacter(): NoviceCharacterContext | null {
  return currentCharacter;
}

export function setAibertoLiveCharacter(
  next: NoviceCharacterContext | null,
  owner?: symbol,
): void {
  if (next === null && owner && currentOwner && currentOwner !== owner) {
    return;
  }
  const sig = safeSerialize(next);
  if (sig === currentSignature && (next === null ? currentOwner === null : owner === currentOwner)) {
    return;
  }
  currentSignature = sig;
  currentCharacter = next;
  currentOwner = next === null ? null : (owner ?? null);
  for (const listener of listeners) listener();
}

export function subscribeAibertoLiveCharacter(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAibertoLiveCharacter(): NoviceCharacterContext | null {
  return useSyncExternalStore(
    subscribeAibertoLiveCharacter,
    getAibertoLiveCharacter,
    () => null,
  );
}
