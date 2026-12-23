/**
 * AibertoWriteConfirmationCard — Explicit human confirmation UI for write proposals (AIB-07 / #1130).
 * Location: src/app/ai-assistant/AibertoWriteConfirmationCard.tsx
 *
 * Surface: Overlay / Journey-inline (AU-* touch targets >= 44px, semantic tokens only).
 * Never auto-confirms. Renders structured preview data as plain text only (zero HTML injection).
 */
import {
  Check,
  Clock,
  ShieldCheck,
  SpinnerGap,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { Badge } from '../../shared/ui/badge';
import { Button } from '../../shared/ui/button';
import type { AibertoWriteProposal } from '../../infrastructure/ai/aiberto-tools-service';

export type AibertoProposalUiState =
  | 'pending'
  | 'submitting'
  | 'applied'
  | 'dismissed'
  | 'stale'
  | 'expired'
  | 'error';

export type AibertoWriteCardItem = {
  readonly proposal: AibertoWriteProposal;
  readonly clientIdempotencyKey: string;
  readonly uiState: AibertoProposalUiState;
  readonly message?: string;
};

export type AibertoWriteConfirmationCardProps = {
  readonly item: AibertoWriteCardItem;
  readonly onConfirm: (item: AibertoWriteCardItem) => void;
  readonly onDismiss: (item: AibertoWriteCardItem) => void;
};

function formatExpiry(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'Unbekannt';
  try {
    return `${new Date(ms).toLocaleTimeString('de-DE', {
      hour: '2-digit',
      minute: '2-digit',
    })} Uhr`;
  } catch {
    return 'Unbekannt';
  }
}

function statusBadgeLabel(state: AibertoProposalUiState): string {
  switch (state) {
    case 'applied':
      return 'Übernommen';
    case 'dismissed':
      return 'Verworfen';
    case 'stale':
      return 'Veraltet';
    case 'expired':
      return 'Abgelaufen';
    case 'error':
      return 'Fehlgeschlagen';
    case 'submitting':
      return 'Wird ausgeführt…';
    default:
      return 'Bestätigung erforderlich';
  }
}

function safeFormatValue(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  try {
    return JSON.stringify(value) ?? '';
  } catch {
    return '[nicht darstellbar]';
  }
}

function renderPreviewRow(label: string, value: unknown) {
  if (value === undefined || value === null || value === '') return null;
  const text = safeFormatValue(value);
  if (!text) return null;
  return (
    <div key={label} className="flex items-start justify-between gap-3 text-xs">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-right font-medium text-foreground">{text}</dd>
    </div>
  );
}

export function AibertoWriteConfirmationCard({
  item,
  onConfirm,
  onDismiss,
}: AibertoWriteConfirmationCardProps) {
  const { proposal, uiState, message } = item;
  const isActionable = uiState === 'pending' || uiState === 'error';
  const isSubmitting = uiState === 'submitting';
  const isFailed = uiState === 'error' || uiState === 'stale' || uiState === 'expired';
  const preview = proposal.preview;
  const slotIndex =
    typeof preview.targetSlotIndex === 'number' &&
    Number.isInteger(preview.targetSlotIndex) &&
    preview.targetSlotIndex >= 0
      ? preview.targetSlotIndex
      : null;

  return (
    <section
      role="region"
      aria-label={`Änderungsvorschlag: ${proposal.summaryDe}`}
      className="w-full min-w-0 rounded-lg border border-border bg-card p-3 shadow-sm"
      data-aiberto-write-card
      data-aiberto-proposal-id={proposal.proposalId}
      data-aiberto-proposal-status={uiState}
    >
      <div className="flex flex-wrap items-center gap-2">
        {uiState === 'applied' ? (
          <Check size={16} weight="regular" aria-hidden className="text-primary" />
        ) : isFailed ? (
          <WarningCircle size={16} weight="regular" aria-hidden className="text-destructive" />
        ) : isSubmitting ? (
          <SpinnerGap
            size={16}
            weight="regular"
            aria-hidden
            className="animate-spin text-primary motion-reduce:animate-none"
          />
        ) : (
          <ShieldCheck size={16} weight="regular" aria-hidden className="text-primary" />
        )}
        <span className="text-xs font-semibold text-foreground" aria-live="polite">
          {statusBadgeLabel(uiState)}
        </span>
        <Badge variant="outline" className="ml-auto font-mono text-xs">
          {proposal.toolId}
        </Badge>
      </div>

      <p className="mt-2 break-words text-sm font-medium text-foreground" data-aiberto-proposal-summary>
        {proposal.summaryDe}
      </p>

      <dl className="mt-2 space-y-1 rounded-md border border-border bg-muted/30 px-2.5 py-2">
        {renderPreviewRow('Charakter', preview.characterName ?? preview.characterId)}
        {renderPreviewRow('Gegenstand', preview.itemName ?? preview.definitionId)}
        {renderPreviewRow('Menge', preview.quantity)}
        {renderPreviewRow('Notiz', preview.notes)}
        {renderPreviewRow('Slot', slotIndex !== null ? `Platz ${slotIndex + 1}` : undefined)}
      </dl>

      <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Clock size={12} weight="regular" aria-hidden />
        <span>Gültig bis {formatExpiry(proposal.expiresAt)} · Keine Ausführung ohne Klick</span>
      </p>

      {message ? (
        <p
          role={isFailed ? 'alert' : 'status'}
          className={`mt-2 break-words text-xs ${isFailed ? 'text-destructive' : 'text-muted-foreground'}`}
          data-aiberto-proposal-message
        >
          {message}
        </p>
      ) : null}

      {isActionable || isSubmitting ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            type="button"
            className="min-h-11 flex-1"
            disabled={isSubmitting}
            aria-busy={isSubmitting}
            onClick={() => onConfirm(item)}
            data-aiberto-proposal-confirm
          >
            {isSubmitting ? (
              <SpinnerGap
                size={16}
                weight="regular"
                aria-hidden
                className="animate-spin motion-reduce:animate-none"
              />
            ) : (
              <Check size={16} weight="regular" aria-hidden />
            )}
            {uiState === 'error' ? 'Erneut versuchen' : isSubmitting ? 'Wird ausgeführt…' : 'Bestätigen'}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 flex-1"
            disabled={isSubmitting}
            onClick={() => onDismiss(item)}
            data-aiberto-proposal-dismiss
          >
            <X size={16} weight="regular" aria-hidden />
            Verwerfen
          </Button>
        </div>
      ) : null}
    </section>
  );
}

export function AibertoWriteConfirmationList({
  items,
  onConfirm,
  onDismiss,
}: {
  readonly items: readonly AibertoWriteCardItem[];
  readonly onConfirm: (item: AibertoWriteCardItem) => void;
  readonly onDismiss: (item: AibertoWriteCardItem) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="space-y-2" data-aiberto-write-card-list>
      {items.map((item) => (
        <AibertoWriteConfirmationCard
          key={item.proposal.proposalId}
          item={item}
          onConfirm={onConfirm}
          onDismiss={onDismiss}
        />
      ))}
    </div>
  );
}
