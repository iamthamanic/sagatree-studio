/**
 * useAibertoMentionMenu — @-mention candidate lookup, caret sync, and insertion hook.
 */
import { useCallback, useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { listMentionCandidates } from '../../infrastructure/lorekeeper/lorekeeper-service';
import type { LoreMentionCandidate } from '../../domains/lorekeeper';
import {
  extractActiveAtMentionQuery,
  insertAtMention,
  type ActiveAtMention,
} from './aiberto-setup-context';

export function useAibertoMentionMenu({
  isLiveSurface,
  sagaPublicId,
  draft,
  setDraft,
  composerRef,
}: {
  readonly isLiveSurface: boolean;
  readonly sagaPublicId: string | null | undefined;
  readonly draft: string;
  readonly setDraft: Dispatch<SetStateAction<string>>;
  readonly composerRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const mentionRafRef = useRef<number | null>(null);
  const [mentionMatch, setMentionMatch] = useState<ActiveAtMention | null>(null);
  const [mentionCandidates, setMentionCandidates] = useState<LoreMentionCandidate[]>([]);
  const [mentionLoading, setMentionLoading] = useState(false);
  const [mentionActiveIndex, setMentionActiveIndex] = useState(0);

  const mentionOpen = Boolean(mentionMatch);
  const mentionQuery = mentionMatch?.query ?? '';

  // Strictly dismiss @-autocomplete when entering any live PERFORMANCE route (R1-#10).
  useEffect(() => {
    if (isLiveSurface) {
      setMentionMatch(null);
      setMentionCandidates([]);
      setMentionLoading(false);
    }
  }, [isLiveSurface]);

  useEffect(() => {
    return () => {
      if (mentionRafRef.current !== null) {
        cancelAnimationFrame(mentionRafRef.current);
        mentionRafRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (isLiveSurface || !mentionOpen || !sagaPublicId) {
      setMentionCandidates([]);
      setMentionLoading(false);
      return;
    }
    let active = true;
    setMentionCandidates([]);
    setMentionLoading(true);
    const timer = setTimeout(() => {
      void listMentionCandidates(sagaPublicId, mentionQuery || undefined)
        .then((items) => {
          if (!active) return;
          setMentionCandidates(items.slice(0, 8));
          setMentionActiveIndex(0);
          setMentionLoading(false);
        })
        .catch(() => {
          if (!active) return;
          setMentionCandidates([]);
          setMentionLoading(false);
        });
    }, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [isLiveSurface, mentionQuery, mentionOpen, sagaPublicId]);

  const clearMentions = useCallback(() => {
    setMentionMatch(null);
    setMentionCandidates([]);
  }, []);

  const syncMentionFromElement = useCallback(
    (el: HTMLTextAreaElement, value: string) => {
      if (isLiveSurface) {
        clearMentions();
        return;
      }
      const caret = el.selectionStart ?? value.length;
      const activeMention = extractActiveAtMentionQuery(value, caret);
      setMentionMatch(activeMention);
      if (!activeMention) setMentionCandidates([]);
    },
    [clearMentions, isLiveSurface],
  );

  const handlePickMention = useCallback(
    (candidate: LoreMentionCandidate) => {
      if (!mentionMatch) return;
      const { nextDraft, nextCaret } = insertAtMention(draft, mentionMatch, candidate.label);
      setDraft(nextDraft);
      clearMentions();
      if (mentionRafRef.current !== null) {
        cancelAnimationFrame(mentionRafRef.current);
      }
      mentionRafRef.current = requestAnimationFrame(() => {
        mentionRafRef.current = null;
        const el = composerRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(nextCaret, nextCaret);
        }
      });
    },
    [clearMentions, composerRef, draft, mentionMatch, setDraft],
  );

  return {
    mentionOpen,
    mentionCandidates,
    mentionLoading,
    mentionActiveIndex,
    setMentionActiveIndex,
    clearMentions,
    syncMentionFromElement,
    handlePickMention,
  };
}
