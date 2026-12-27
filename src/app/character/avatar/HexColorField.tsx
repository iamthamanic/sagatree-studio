/**
 * HexColorField — Shared InDomColorPicker + local-draft hex text input.
 * Location: src/app/character/avatar/HexColorField.tsx
 */
import { useEffect, useState } from 'react';
import { InDomColorPicker } from '../../../shared/ui';
import { Input } from '../../../shared/ui/input';

const HEX_FULL_RE = /^#[0-9A-Fa-f]{6}$/;

export interface HexColorFieldProps {
  id: string;
  colorInputLabel: string;
  hexInputLabel: string;
  value: string;
  onCommit: (hex: string) => void;
  disabled?: boolean;
  hexTestId?: string;
}

export function HexColorField({
  id,
  colorInputLabel,
  hexInputLabel,
  value,
  onCommit,
  disabled,
  hexTestId,
}: HexColorFieldProps) {
  const safeValue = HEX_FULL_RE.test(value) ? value.toUpperCase() : '#000000';
  const [draft, setDraft] = useState(safeValue);
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    setDraft(HEX_FULL_RE.test(value) ? value.toUpperCase() : value);
    setInvalid(false);
  }, [value]);

  return (
    <div className="flex min-w-0 items-center gap-2">
      <InDomColorPicker
        id={id}
        label={colorInputLabel}
        value={safeValue}
        disabled={disabled}
        onChange={(next) => {
          const upper = next.toUpperCase();
          setDraft(upper);
          setInvalid(false);
          onCommit(upper);
        }}
        svLabel="Sättigung und Helligkeit"
        hueLabel="Farbton"
        presetsLabel="Voreinstellungen"
        hexLabel="HEX"
      />
      <Input
        aria-label={hexInputLabel}
        aria-invalid={invalid || undefined}
        data-testid={hexTestId}
        disabled={disabled}
        value={draft}
        maxLength={7}
        placeholder="#RRGGBB"
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          const trimmed = raw.trim();
          if (HEX_FULL_RE.test(trimmed)) {
            setInvalid(false);
            onCommit(trimmed.toUpperCase());
          } else {
            setInvalid(trimmed.length > 0 && trimmed !== '#');
          }
        }}
        onBlur={() => {
          const trimmed = draft.trim();
          if (HEX_FULL_RE.test(trimmed)) {
            setInvalid(false);
            const normalized = trimmed.toUpperCase();
            setDraft(normalized);
            if (normalized !== value.toUpperCase()) onCommit(normalized);
          } else {
            setInvalid(false);
            setDraft(safeValue);
          }
        }}
        className="min-h-11 min-w-[6.5rem] flex-1 font-mono"
      />
    </div>
  );
}
