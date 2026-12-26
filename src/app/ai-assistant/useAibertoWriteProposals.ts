/**
 * useAibertoWriteProposals — Proposal event listener and confirm/dismiss handlers.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  confirmAibertoWriteProposal,
  dismissAibertoWriteProposal,
} from '../../infrastructure/ai/aiberto-tools-service';
import type { AibertoWriteCardItem } from './AibertoWriteConfirmationCard';
import { setAibertoMotionMode } from './mascot/aiberto-runtime';
import { isValidWriteProposal } from './aiberto-chat-helpers';

export const AIBERTO_WRITE_PROPOSAL_EVENT = 'sagatree:aiberto-write-proposal';

export function useAibertoWriteProposals({
  writeToolsEnabled,
  onBanner,
}: {
  readonly writeToolsEnabled: boolean;
  readonly onBanner: (message: string) => void;
}) {
  const [writeProposals, setWriteProposals] = useState<AibertoWriteCardItem[]>([]);
  const inFlightProposalsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!writeToolsEnabled) return;
    const onProposal = (event: Event) => {
      const detail: unknown = (event as CustomEvent<unknown>).detail;
      if (!isValidWriteProposal(detail)) return;
      const key =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `idem-${crypto.randomUUID()}`
          : `idem-${detail.proposalId}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      setWriteProposals((prev) => {
        if (prev.some((entry) => entry.proposal.proposalId === detail.proposalId)) {
          return prev;
        }
        return [
          {
            proposal: detail,
            clientIdempotencyKey: key,
            uiState: 'pending' as const,
          },
          ...prev,
        ].slice(0, 12);
      });
    };
    window.addEventListener(AIBERTO_WRITE_PROPOSAL_EVENT, onProposal);
    return () => {
      window.removeEventListener(AIBERTO_WRITE_PROPOSAL_EVENT, onProposal);
    };
  }, [writeToolsEnabled]);

  const handleConfirmProposal = useCallback(
    async (item: AibertoWriteCardItem) => {
      const proposalId = item.proposal.proposalId;
      if (inFlightProposalsRef.current.has(proposalId)) return;
      inFlightProposalsRef.current.add(proposalId);
      setWriteProposals((prev) =>
        prev.map((entry) =>
          entry.proposal.proposalId === proposalId
            ? { ...entry, uiState: 'submitting', message: undefined }
            : entry,
        ),
      );
      setAibertoMotionMode('working');
      try {
        const result = await confirmAibertoWriteProposal({
          proposalId,
          nonce: item.proposal.nonce,
          argsHash: item.proposal.argsHash,
          expectedRevision: item.proposal.expectedRevision,
          idempotencyKey: item.clientIdempotencyKey,
        });
        if (result.status === 'ok') {
          setWriteProposals((prev) =>
            prev.map((entry) =>
              entry.proposal.proposalId === proposalId
                ? {
                    ...entry,
                    uiState: 'applied',
                    message: result.idempotentReplay
                      ? 'Bereits übernommen (idempotente Wiederholung).'
                      : 'Änderung erfolgreich übernommen.',
                  }
                : entry,
            ),
          );
          setAibertoMotionMode('success');
          return;
        }
        const nextState =
          result.code === 'STALE_REVISION'
            ? 'stale'
            : result.code === 'PROPOSAL_EXPIRED'
              ? 'expired'
              : 'error';
        setWriteProposals((prev) =>
          prev.map((entry) =>
            entry.proposal.proposalId === proposalId
              ? { ...entry, uiState: nextState, message: result.message }
              : entry,
          ),
        );
        onBanner(result.message);
        setAibertoMotionMode('error');
      } finally {
        inFlightProposalsRef.current.delete(proposalId);
      }
    },
    [onBanner],
  );

  const handleDismissProposal = useCallback(
    async (item: AibertoWriteCardItem) => {
      const proposalId = item.proposal.proposalId;
      if (inFlightProposalsRef.current.has(proposalId)) return;
      inFlightProposalsRef.current.add(proposalId);
      try {
        const result = await dismissAibertoWriteProposal(proposalId);
        if (result.status === 'ok') {
          setWriteProposals((prev) =>
            prev.map((entry) =>
              entry.proposal.proposalId === proposalId
                ? { ...entry, uiState: 'dismissed', message: 'Vorschlag verworfen.' }
                : entry,
            ),
          );
          return;
        }
        onBanner(result.message);
      } finally {
        inFlightProposalsRef.current.delete(proposalId);
      }
    },
    [onBanner],
  );

  return { writeProposals, handleConfirmProposal, handleDismissProposal };
}
