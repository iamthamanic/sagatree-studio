/**
 * AibertoChatContextBar — Context chips, pending attachment previews, hidden context picker,
 * and hidden image file input for AibertoChatPanel.
 */
import type { RefObject } from 'react';
import { Microphone, X } from '@phosphor-icons/react';
import { Badge } from '../../shared/ui/badge';
import {
  IMAGE_ACCEPT,
  type ContextChip,
  type PendingAttachment,
} from './aiberto-chat-helpers';

export function AibertoChatContextBar({
  contextChips,
  pending,
  contextPicker,
  fileRef,
  onRemoveChip,
  onRemovePending,
  onContextPickerChange,
  onAddChip,
  onAddImageFiles,
}: {
  readonly contextChips: readonly ContextChip[];
  readonly pending: readonly PendingAttachment[];
  readonly contextPicker: string;
  readonly fileRef: RefObject<HTMLInputElement | null>;
  readonly onRemoveChip: (chip: ContextChip) => void;
  readonly onRemovePending: (id: string) => void;
  readonly onContextPickerChange: (value: string) => void;
  readonly onAddChip: (chip: ContextChip) => void;
  readonly onAddImageFiles: (files: FileList | File[]) => void;
}) {
  return (
    <>
      {contextChips.length > 0 ? (
        <div className="flex flex-wrap gap-2 px-1" data-aiberto-context-chips>
          {contextChips.map((chip) => (
            <Badge
              key={`${chip.kind}:${chip.id}`}
              variant="secondary"
              className="gap-1"
              data-aiberto-context-chip={chip.kind}
            >
              <span>
                {chip.kind}: {chip.label}
              </span>
              <button
                type="button"
                className="ml-1 underline-offset-2 hover:underline"
                aria-label={`${chip.label} entfernen`}
                onClick={() => onRemoveChip(chip)}
              >
                Entfernen
              </button>
            </Badge>
          ))}
        </div>
      ) : null}

      {pending.length > 0 ? (
        <div className="flex flex-wrap gap-2 px-1" data-aiberto-pending-attachments>
          {pending.map((att) => (
            <div
              key={att.id}
              className="relative overflow-hidden rounded-lg border border-border bg-card"
            >
              {att.kind === 'image' ? (
                <img src={att.url} alt={att.name} className="h-16 w-16 object-cover" />
              ) : (
                <div className="flex h-16 min-w-[9rem] items-center gap-2 px-2">
                  <Microphone size={18} weight="regular" aria-hidden />
                  <span className="max-w-[6rem] truncate text-xs">{att.name}</span>
                </div>
              )}
              <button
                type="button"
                className="absolute right-1 top-1 flex size-7 items-center justify-center rounded-full bg-background/90 text-foreground shadow"
                aria-label="Anhang entfernen"
                onClick={() => onRemovePending(att.id)}
              >
                <X size={14} weight="bold" aria-hidden />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      <div className="hidden">
        <label className="sr-only" htmlFor="aiberto-context-picker">
          Kontext anhängen
        </label>
        <input
          id="aiberto-context-picker"
          className="min-h-11 flex-1 rounded-md border border-border bg-background px-3 text-sm"
          placeholder="Kontext: art:ID Titel (Enter)"
          value={contextPicker}
          onChange={(event) => onContextPickerChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            const raw = contextPicker.trim();
            const match = raw.match(/^([a-z_]+):([^\s]+)\s*(.*)$/i);
            if (!match) return;
            onAddChip({
              kind: match[1]!,
              id: match[2]!,
              label: match[3]?.trim() || match[2]!,
            });
            onContextPickerChange('');
          }}
          data-aiberto-context-picker
        />
      </div>

      <input
        ref={fileRef}
        type="file"
        accept={IMAGE_ACCEPT}
        className="sr-only"
        multiple
        data-aiberto-image-input
        onChange={(event) => {
          if (event.target.files) onAddImageFiles(event.target.files);
          event.target.value = '';
        }}
      />
    </>
  );
}
