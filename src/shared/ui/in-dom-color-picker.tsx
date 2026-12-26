/**
 * InDomColorPicker — accessible Radix Popover color picker (works inside Dialogs & WebViews).
 * Location: src/shared/ui/in-dom-color-picker.tsx
 *
 * Replaces native `<input type="color">` which fails in embedded WebViews / Radix Dialogs.
 * Includes: 2D Saturation/Value plane, Hue slider, curated SagaTree presets, HEX input & Reset.
 */
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { ArrowCounterClockwise, Check } from '@phosphor-icons/react';
import { Button } from './button';
import { Input } from './input';
import { Popover, PopoverContent, PopoverTrigger } from './popover';

const HEX_COLOR_RE = /^#?[0-9A-Fa-f]{6}$/;

/** Normalize a 6-digit hex color (with or without leading `#`) to uppercase `#RRGGBB`, or null. */
export function normalizeHexColor(raw: string): string | null {
  const trimmed = raw.trim();
  if (!HEX_COLOR_RE.test(trimmed)) return null;
  const digits = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
  return `#${digits.toUpperCase()}`;
}

export type HsvColor = {
  /** Hue in [0, 360). */
  readonly h: number;
  /** Saturation in [0, 1]. */
  readonly s: number;
  /** Value (brightness) in [0, 1]. */
  readonly v: number;
};

export const AIBERTO_COLOR_PRESETS = Object.freeze([
  { hex: '#097D92', label: 'Petrol' },
  { hex: '#06B6D4', label: 'Cyan' },
  { hex: '#DBA038', label: 'Gold' },
  { hex: '#F59E0B', label: 'Amber' },
  { hex: '#082F82', label: 'Indigo' },
  { hex: '#0F172A', label: 'Obsidian' },
  { hex: '#F4F1EA', label: 'Ivory' },
  { hex: '#D44E4A', label: 'Crimson' },
  { hex: '#10B981', label: 'Emerald' },
  { hex: '#8B5CF6', label: 'Violet' },
] as const);

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function isDarkHex(hex: string): boolean {
  const norm = normalizeHexColor(hex) ?? '#06B6D4';
  const r = parseInt(norm.slice(1, 3), 16) / 255;
  const g = parseInt(norm.slice(3, 5), 16) / 255;
  const b = parseInt(norm.slice(5, 7), 16) / 255;
  const lin = [r, g, b].map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const luminance = 0.2126 * (lin[0] ?? 0) + 0.7152 * (lin[1] ?? 0) + 0.0722 * (lin[2] ?? 0);
  return luminance < 0.18;
}

export function isValidHex(raw: string): boolean {
  return normalizeHexColor(raw) !== null;
}

export function hexToHsv(input: string): HsvColor {
  const norm = normalizeHexColor(input) ?? '#06B6D4';
  const hex = norm.slice(1);
  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let h = 0;
  if (delta !== 0) {
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : delta / max;
  return { h: Math.round(h) % 360, s, v: max };
}

export function hsvToHex(hsv: HsvColor): string {
  const rawH = Number.isFinite(hsv.h) ? hsv.h : 0;
  const rawS = Number.isFinite(hsv.s) ? hsv.s : 0;
  const rawV = Number.isFinite(hsv.v) ? hsv.v : 0;
  const h = ((rawH % 360) + 360) % 360;
  const s = clamp(rawS, 0, 1);
  const v = clamp(rawV, 0, 1);
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let rPrime = 0;
  let gPrime = 0;
  let bPrime = 0;
  if (h < 60) {
    rPrime = c;
    gPrime = x;
  } else if (h < 120) {
    rPrime = x;
    gPrime = c;
  } else if (h < 180) {
    gPrime = c;
    bPrime = x;
  } else if (h < 240) {
    gPrime = x;
    bPrime = c;
  } else if (h < 300) {
    rPrime = x;
    bPrime = c;
  } else {
    rPrime = c;
    bPrime = x;
  }
  const toHex = (val: number) =>
    clamp(Math.round((val + m) * 255), 0, 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(rPrime)}${toHex(gPrime)}${toHex(bPrime)}`.toUpperCase();
}

export type InDomColorPickerProps = {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (hex: string) => void;
  readonly onReset?: () => void;
  readonly resetLabel?: string;
  readonly resetDisabled?: boolean;
  readonly disabled?: boolean;
  readonly svLabel?: string;
  readonly hueLabel?: string;
  readonly presetsLabel?: string;
  readonly hexLabel?: string;
  readonly triggerClassName?: string;
};

export function InDomColorPicker({
  id,
  label,
  value,
  onChange,
  onReset,
  resetLabel = 'Reset',
  resetDisabled = false,
  disabled = false,
  svLabel = 'Saturation and brightness',
  hueLabel = 'Hue',
  presetsLabel = 'Presets',
  hexLabel = 'HEX',
  triggerClassName = 'h-11 w-11 shrink-0 rounded-md border border-border',
}: InDomColorPickerProps) {
  const safeHex = normalizeHexColor(value) ?? '#06B6D4';
  const [open, setOpen] = useState(false);
  const [hsv, setHsv] = useState<HsvColor>(() => hexToHsv(safeHex));
  const [hexDraft, setHexDraft] = useState(safeHex);
  const svRef = useRef<HTMLDivElement | null>(null);
  const hueRef = useRef<HTMLDivElement | null>(null);
  const hsvRef = useRef<HsvColor>(hexToHsv(safeHex));
  const draggingSvRef = useRef(false);
  const draggingHueRef = useRef(false);

  // Sync external prop color updates into internal HSV and HEX draft.
  useEffect(() => {
    setHexDraft(safeHex);
    if (hsvToHex(hsvRef.current) !== safeHex) {
      const next = hexToHsv(safeHex);
      hsvRef.current = next;
      setHsv(next);
    }
  }, [safeHex]);

  // Reset active drag flags if popover closes mid-drag (e.g. Escape).
  useEffect(() => {
    if (!open) {
      draggingSvRef.current = false;
      draggingHueRef.current = false;
    }
  }, [open]);

  const commitHsv = useCallback(
    (next: HsvColor) => {
      const clamped: HsvColor = {
        h: ((Math.round(next.h) % 360) + 360) % 360,
        s: clamp(next.s, 0, 1),
        v: clamp(next.v, 0, 1),
      };
      hsvRef.current = clamped;
      setHsv(clamped);
      const hex = hsvToHex(clamped);
      setHexDraft(hex);
      onChange(hex);
    },
    [onChange],
  );

  const commitHex = useCallback(
    (raw: string) => {
      setHexDraft(raw);
      const normalized = normalizeHexColor(raw);
      if (!normalized) return;
      const next = hexToHsv(normalized);
      hsvRef.current = next;
      setHsv(next);
      onChange(normalized);
    },
    [onChange],
  );

  const updateSvFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const el = svRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const s = clamp((clientX - rect.left) / rect.width, 0, 1);
      const v = clamp(1 - (clientY - rect.top) / rect.height, 0, 1);
      commitHsv({ h: hsvRef.current.h, s, v });
    },
    [commitHsv],
  );

  const updateHueFromPointer = useCallback(
    (clientX: number) => {
      const el = hueRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
      commitHsv({ h: ratio * 359, s: hsvRef.current.s, v: hsvRef.current.v });
    },
    [commitHsv],
  );

  const handleSvPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    event.preventDefault();
    draggingSvRef.current = true;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    updateSvFromPointer(event.clientX, event.clientY);
  };

  const handleSvPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!draggingSvRef.current) return;
    updateSvFromPointer(event.clientX, event.clientY);
  };

  const handleSvPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    draggingSvRef.current = false;
    try {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    } catch {
      /* ignore if capture was already released */
    }
  };

  const handleHuePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    event.preventDefault();
    draggingHueRef.current = true;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    updateHueFromPointer(event.clientX);
  };

  const handleHuePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!draggingHueRef.current) return;
    updateHueFromPointer(event.clientX);
  };

  const handleHuePointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    draggingHueRef.current = false;
    try {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    } catch {
      /* ignore if capture was already released */
    }
  };

  const handleSvKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const cur = hsvRef.current;
    const step = event.shiftKey ? 0.1 : 0.03;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      commitHsv({ ...cur, s: cur.s + step });
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      commitHsv({ ...cur, s: cur.s - step });
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      commitHsv({ ...cur, v: cur.v + step });
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      commitHsv({ ...cur, v: cur.v - step });
    } else if (event.key === 'PageUp') {
      event.preventDefault();
      commitHsv({ ...cur, v: cur.v + 0.2 });
    } else if (event.key === 'PageDown') {
      event.preventDefault();
      commitHsv({ ...cur, v: cur.v - 0.2 });
    } else if (event.key === 'Home') {
      event.preventDefault();
      commitHsv({ ...cur, s: 0 });
    } else if (event.key === 'End') {
      event.preventDefault();
      commitHsv({ ...cur, s: 1 });
    }
  };

  const handleHueKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const cur = hsvRef.current;
    const step = event.shiftKey ? 15 : 5;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault();
      commitHsv({ ...cur, h: cur.h + step });
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault();
      commitHsv({ ...cur, h: cur.h - step });
    } else if (event.key === 'PageUp') {
      event.preventDefault();
      commitHsv({ ...cur, h: cur.h + 30 });
    } else if (event.key === 'PageDown') {
      event.preventDefault();
      commitHsv({ ...cur, h: cur.h - 30 });
    } else if (event.key === 'Home') {
      event.preventDefault();
      commitHsv({ ...cur, h: 0 });
    } else if (event.key === 'End') {
      event.preventDefault();
      commitHsv({ ...cur, h: 359 });
    }
  };

  const pureHueHex = hsvToHex({ h: hsv.h, s: 1, v: 1 });
  const sPct = Math.round(hsv.s * 100);
  const vPct = Math.round(hsv.v * 100);
  const svPctX = `${sPct}%`;
  const svPctY = `${100 - vPct}%`;
  const huePct = `${Math.round((hsv.h / 359) * 100)}%`;

  return (
    <Popover open={disabled ? false : open} onOpenChange={(next) => !disabled && setOpen(next)} modal={false}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          disabled={disabled}
          className={`cursor-pointer p-0.5 transition-colors hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:active:scale-100 ${triggerClassName}`}
          aria-label={`${label} (${safeHex})`}
          aria-expanded={disabled ? false : open}
          data-colorpicker-trigger={id}
        >
          <span
            className="block h-full w-full rounded-[4px] border border-black/15 dark:border-white/20"
            style={{ backgroundColor: safeHex }}
          />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        collisionPadding={8}
        aria-label={label}
        className="z-[95] max-h-[min(80dvh,26rem)] w-64 space-y-3 overflow-y-auto rounded-xl border border-border bg-popover p-3 shadow-xl"
        data-colorpicker-popover={id}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-xs font-semibold text-foreground">{label}</span>
          <span className="font-mono text-[11px] text-muted-foreground">{safeHex}</span>
        </div>

        {/* 2D Saturation / Value plane */}
        <div
          ref={svRef}
          role="slider"
          aria-roledescription="2D color slider"
          tabIndex={0}
          aria-label={`${label}: ${svLabel}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={sPct}
          aria-valuetext={`${safeHex} (${sPct}%, ${vPct}%)`}
          data-colorpicker-sv
          onPointerDown={handleSvPointerDown}
          onPointerMove={handleSvPointerMove}
          onPointerUp={handleSvPointerEnd}
          onPointerCancel={handleSvPointerEnd}
          onLostPointerCapture={handleSvPointerEnd}
          onKeyDown={handleSvKeyDown}
          className="relative h-32 w-full cursor-crosshair touch-none select-none overflow-hidden rounded-lg border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          style={{
            backgroundColor: pureHueHex,
            backgroundImage:
              'linear-gradient(to top, #000 0%, transparent 100%), linear-gradient(to right, #fff 0%, transparent 100%)',
          }}
        >
          <span
            aria-hidden
            className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.65)]"
            style={{ left: svPctX, top: svPctY, backgroundColor: safeHex }}
          />
        </div>

        {/* Hue slider with >= 44px touch target hit area */}
        <div
          ref={hueRef}
          role="slider"
          tabIndex={0}
          aria-label={`${label}: ${hueLabel}`}
          aria-valuemin={0}
          aria-valuemax={359}
          aria-valuenow={hsv.h}
          aria-valuetext={`${hsv.h}°`}
          data-colorpicker-hue
          onPointerDown={handleHuePointerDown}
          onPointerMove={handleHuePointerMove}
          onPointerUp={handleHuePointerEnd}
          onPointerCancel={handleHuePointerEnd}
          onLostPointerCapture={handleHuePointerEnd}
          onKeyDown={handleHueKeyDown}
          className="flex min-h-11 w-full cursor-ew-resize touch-none select-none items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <div
            className="relative h-4 w-full rounded-full border border-border"
            style={{
              backgroundImage:
                'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)',
            }}
          >
            <span
              aria-hidden
              className="pointer-events-none absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.65)]"
              style={{ left: huePct, backgroundColor: pureHueHex }}
            />
          </div>
        </div>

        {/* Curated SagaTree presets */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-medium text-muted-foreground">{presetsLabel}</p>
          <div className="grid grid-cols-5 gap-1.5">
            {AIBERTO_COLOR_PRESETS.map((preset) => {
              const active = preset.hex === safeHex;
              const dark = isDarkHex(preset.hex);
              return (
                <button
                  key={preset.hex}
                  type="button"
                  title={`${preset.label} (${preset.hex})`}
                  aria-label={`${preset.label} ${preset.hex}`}
                  aria-pressed={active}
                  data-colorpicker-preset={preset.hex}
                  disabled={disabled}
                  onClick={() => !disabled && commitHex(preset.hex)}
                  className={`flex min-h-11 w-full items-center justify-center rounded-md border transition-transform hover:scale-105 hover:border-accent motion-reduce:hover:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 ${
                    active
                      ? 'border-primary ring-2 ring-primary ring-offset-2 ring-offset-popover'
                      : 'border-black/15 dark:border-white/20'
                  }`}
                  style={{ backgroundColor: preset.hex, color: dark ? '#F8FAFC' : '#0F172A' }}
                >
                  {active ? <Check size={14} weight="bold" aria-hidden /> : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* HEX + optional Reset */}
        <div className="flex items-center gap-2">
          <Input
            value={hexDraft}
            onChange={(event) => commitHex(event.target.value)}
            onBlur={() => {
              if (!normalizeHexColor(hexDraft)) setHexDraft(safeHex);
            }}
            disabled={disabled}
            className="min-h-11 min-w-[6.5rem] flex-1 font-mono text-xs"
            placeholder="#06B6D4"
            maxLength={7}
            aria-label={`${label} ${hexLabel}`}
            data-colorpicker-hex={id}
          />
          {onReset ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11 shrink-0 gap-1 px-2 text-xs"
              disabled={disabled || resetDisabled}
              onClick={() => onReset()}
              data-colorpicker-reset={id}
            >
              <ArrowCounterClockwise size={13} weight="regular" aria-hidden />
              {resetLabel}
            </Button>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}
