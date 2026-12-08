/**
 * AibertoAppearanceSettings — color + motion prefs (Darstellung / Aiberto).
 * Location: src/app/ai-assistant/mascot/AibertoAppearanceSettings.tsx
 */
import { useEffect, useState } from 'react';
import { Label } from '../../../shared/ui/label';
import { Input } from '../../../shared/ui/input';
import { Button } from '../../../shared/ui/button';
import { Switch } from '../../../shared/ui/switch';
import {
  defaultAibertoPrefs,
  patchAibertoPrefs,
  readAibertoPrefs,
  subscribeAibertoPrefs,
  type AibertoPrefs,
} from '../aiberto-prefs';
import {
  effectiveDetailColors,
  normalizeAibertoHex,
  type AibertoColorVariant,
} from './aiberto-palette';
import { AibertoMascot } from './AibertoMascot';
import { setAibertoMotionMode, type AibertoGestureId } from './aiberto-runtime';
import { previewAibertoGesture } from './aiberto-mascot-engine';

const PRESETS: { id: AibertoColorVariant; label: string; swatch: string }[] = [
  { id: 'cyan', label: 'SagaTree Cyan', swatch: '#06B6D4' },
  { id: 'gold', label: 'SagaTree Gold', swatch: '#F59E0B' },
  { id: 'custom', label: 'Individuell', swatch: '#94A3B8' },
];

const PREVIEW_GESTURES: AibertoGestureId[] = [
  'doubleblink',
  'glance',
  'nod',
  'hatplay',
  'hop',
];

type DetailKey = 'bandHex' | 'starHex' | 'eyeHex';

function DetailColorRow({
  id,
  label,
  hint,
  value,
  isAuto,
  onChange,
  onReset,
}: {
  id: string;
  label: string;
  hint: string;
  value: string;
  isAuto: boolean;
  onChange: (hex: string) => void;
  onReset: () => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    setDraft(value);
  }, [value]);

  const commit = (raw: string) => {
    const normalized = normalizeAibertoHex(raw);
    if (!normalized) return;
    setDraft(normalized);
    onChange(normalized);
  };

  return (
    <div className="space-y-2 rounded-lg border border-border p-3" data-aiberto-detail={id}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium">{label}</p>
          <p className="text-xs text-muted-foreground">{hint}</p>
        </div>
        <span
          className="mt-0.5 size-4 shrink-0 rounded-full border border-border"
          style={{ background: value }}
          aria-hidden
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          id={`${id}-picker`}
          type="color"
          className="h-11 w-14 cursor-pointer p-1"
          value={normalizeAibertoHex(draft) ?? value}
          onChange={(event) => commit(event.target.value)}
          aria-label={`${label} wählen`}
        />
        <Input
          id={`${id}-hex`}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => commit(draft)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              commit(draft);
            }
          }}
          className="h-11 min-w-[7.5rem] flex-1 font-mono text-sm"
          placeholder="#000000"
          aria-label={`${label} HEX`}
        />
        <Button
          type="button"
          variant="outline"
          className="h-11"
          disabled={isAuto}
          onClick={onReset}
        >
          Automatisch
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {isAuto ? 'Folgt der Körpervariante.' : 'Eigene Farbe aktiv.'}
      </p>
    </div>
  );
}

export type AibertoAppearanceSettingsProps = {
  /** `panel` hides the long motion preview block (gear popover). */
  variant?: 'full' | 'panel';
};

export function AibertoAppearanceSettings({
  variant = 'full',
}: AibertoAppearanceSettingsProps) {
  const [prefs, setPrefs] = useState<AibertoPrefs>(() => readAibertoPrefs());
  const [hexDraft, setHexDraft] = useState(prefs.customHex);
  const [hexError, setHexError] = useState<string | null>(null);

  useEffect(() => {
    return subscribeAibertoPrefs(() => {
      const next = readAibertoPrefs();
      setPrefs(next);
      setHexDraft(next.customHex);
    });
  }, []);

  const apply = (patch: Partial<AibertoPrefs>) => {
    const next = patchAibertoPrefs(patch);
    setPrefs(next);
    if (patch.customHex) setHexDraft(next.customHex);
  };

  const applyCustomHex = () => {
    const normalized = normalizeAibertoHex(hexDraft);
    if (!normalized) {
      setHexError('Ungültiger HEX-Wert (z. B. #06B6D4).');
      return;
    }
    setHexError(null);
    apply({ colorVariant: 'custom', customHex: normalized });
  };

  const details = effectiveDetailColors(prefs.colorVariant, prefs.customHex, {
    bandHex: prefs.bandHex,
    starHex: prefs.starHex,
    eyeHex: prefs.eyeHex,
  });

  const setDetail = (key: DetailKey, hex: string | null) => {
    apply({ [key]: hex });
  };

  return (
    <div className="space-y-5" data-aiberto-appearance>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <p className="text-sm font-medium md:text-base">Aiberto-Farbe</p>
          <p className="text-xs text-muted-foreground md:text-sm">
            Körperfarbe für alle sichtbaren Companion-Instanzen. Der Zauberhut bleibt dunkelblau.
          </p>
        </div>
        <AibertoMascot open size="lg" chrome="tile" className="self-start" />
      </div>

      <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Aiberto-Farbvariante">
        {PRESETS.map((preset) => {
          const selected = prefs.colorVariant === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              role="radio"
              aria-checked={selected}
              className={`flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                selected
                  ? 'border-primary bg-primary/10 text-foreground'
                  : 'border-border hover:border-primary/50'
              }`}
              onClick={() => apply({ colorVariant: preset.id })}
              data-aiberto-color={preset.id}
            >
              <span
                className="size-3.5 shrink-0 rounded-full border border-border"
                style={{
                  background:
                    preset.id === 'custom' ? prefs.customHex : preset.swatch,
                }}
                aria-hidden
              />
              <span>{preset.label}</span>
            </button>
          );
        })}
      </div>

      {prefs.colorVariant === 'custom' ? (
        <div className="space-y-2 rounded-lg border border-border p-3">
          <Label htmlFor="aiberto-custom-hex">Individuelle Körperfarbe</Label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id="aiberto-custom-hex-picker"
              type="color"
              className="h-11 w-14 cursor-pointer p-1"
              value={normalizeAibertoHex(hexDraft) ?? '#06B6D4'}
              onChange={(event) => {
                setHexDraft(event.target.value.toUpperCase());
                setHexError(null);
              }}
              aria-label="Körperfarbe wählen"
            />
            <Input
              id="aiberto-custom-hex"
              value={hexDraft}
              onChange={(event) => {
                setHexDraft(event.target.value);
                setHexError(null);
              }}
              className="h-11 min-w-[8rem] flex-1 font-mono text-sm"
              placeholder="#06B6D4"
              aria-invalid={Boolean(hexError)}
            />
            <Button type="button" className="h-11" onClick={applyCustomHex}>
              Übernehmen
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={() => {
                const defaults = defaultAibertoPrefs();
                setHexDraft(defaults.customHex);
                setHexError(null);
                apply({
                  colorVariant: 'cyan',
                  customHex: defaults.customHex,
                  bandHex: null,
                  starHex: null,
                  eyeHex: null,
                });
              }}
            >
              Zurücksetzen
            </Button>
          </div>
          {hexError ? (
            <p className="text-xs text-destructive" role="alert">
              {hexError}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              Vorschau aktualisiert sich nach dem Übernehmen.
            </p>
          )}
        </div>
      ) : null}

      <div className="space-y-3 border-t border-border pt-4">
        <div>
          <p className="text-sm font-medium md:text-base">Details</p>
          <p className="text-xs text-muted-foreground md:text-sm">
            Hutgürtel, Sterne und Augen getrennt vom Körper einstellen.
          </p>
        </div>
        <DetailColorRow
          id="aiberto-band"
          label="Hutgürtel"
          hint="Band und Schnalle am Zauberhut"
          value={details.band}
          isAuto={details.bandAuto}
          onChange={(hex) => setDetail('bandHex', hex)}
          onReset={() => setDetail('bandHex', null)}
        />
        <DetailColorRow
          id="aiberto-star"
          label="Sterne"
          hint="Sterne auf dem Hut (hellere Variante wird abgeleitet)"
          value={details.star}
          isAuto={details.starAuto}
          onChange={(hex) => setDetail('starHex', hex)}
          onReset={() => setDetail('starHex', null)}
        />
        <DetailColorRow
          id="aiberto-eye"
          label="Augen"
          hint="Augenfarbe inklusive Erfolgs-Sternaugen"
          value={details.eye}
          isAuto={details.eyeAuto}
          onChange={(hex) => setDetail('eyeHex', hex)}
          onReset={() => setDetail('eyeHex', null)}
        />
      </div>

      <div className="space-y-3 border-t border-border pt-4">
        <p className="text-sm font-medium md:text-base">Animationen</p>
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm">Spontane Gesten</p>
            <p className="text-xs text-muted-foreground">
              Gelegentliche Idle-Gesten, wenn keine Anfrage läuft
            </p>
          </div>
          <Switch
            checked={prefs.playfulGestures}
            onCheckedChange={(checked) => apply({ playfulGestures: checked })}
            aria-label="Spontane Animationen"
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm">Mauszeigerverfolgung</p>
            <p className="text-xs text-muted-foreground">Blick folgt dem Zeiger im Idle</p>
          </div>
          <Switch
            checked={prefs.mouseFollow}
            onCheckedChange={(checked) => apply({ mouseFollow: checked })}
            aria-label="Mauszeigerverfolgung"
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm">Bewegungen reduzieren</p>
            <p className="text-xs text-muted-foreground">
              Ergänzt bzw. erzwingt reduzierte Bewegung (zusätzlich zur Systemeinstellung)
            </p>
          </div>
          <Switch
            checked={prefs.reduceMotion}
            onCheckedChange={(checked) => apply({ reduceMotion: checked })}
            aria-label="Bewegungen reduzieren"
          />
        </div>
      </div>

      {variant === 'full' ? (
        <div className="space-y-2 border-t border-border pt-4">
          <p className="text-sm font-medium">Kurzvorschau (Entwicklung)</p>
          <p className="text-xs text-muted-foreground">
            Löst funktionale Zustände bzw. Gesten einmalig aus — nicht Teil der Sidebar.
          </p>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['idle', 'Leerlauf'],
                ['curious', 'Neugierig'],
                ['thinking', 'Denken'],
                ['working', 'Arbeiten'],
                ['speaking', 'Antworten'],
                ['success', 'Erfolg'],
                ['error', 'Fehler'],
              ] as const
            ).map(([id, label]) => (
              <Button
                key={id}
                type="button"
                variant="outline"
                size="sm"
                className="h-9"
                onClick={() => setAibertoMotionMode(id)}
              >
                {label}
              </Button>
            ))}
            {PREVIEW_GESTURES.map((id) => (
              <Button
                key={id}
                type="button"
                variant="ghost"
                size="sm"
                className="h-9"
                onClick={() => {
                  setAibertoMotionMode('idle');
                  previewAibertoGesture(id);
                }}
              >
                {id}
              </Button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
