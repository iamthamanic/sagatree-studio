/**
 * AibertoAppearanceSettings — live color + motion prefs (Darstellung / Aiberto).
 * Location: src/app/ai-assistant/mascot/AibertoAppearanceSettings.tsx
 */
import { useEffect, useState, type ComponentType } from 'react';
import { ArrowCounterClockwise, Belt, Eye, Ghost, Star, Student } from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Switch } from '../../../shared/ui/switch';
import {
  defaultAibertoPrefs,
  patchAibertoPrefs,
  readAibertoPrefs,
  subscribeAibertoPrefs,
  type AibertoPrefs,
} from '../aiberto-prefs';
import { effectiveDetailColors, normalizeAibertoHex } from './aiberto-palette';
import { AibertoMascot } from './AibertoMascot';
import { setAibertoMotionMode, type AibertoGestureId } from './aiberto-runtime';
import { AIBERTO_GESTURES, previewAibertoGesture } from './aiberto-mascot-engine';
import { startAibertoEggTutorial } from './aiberto-tutorial';
import { WizardHatIcon } from './WizardHatIcon';

const PREVIEW_GESTURES: AibertoGestureId[] = [
  'doubleblink',
  'glance',
  'nod',
  'hatplay',
  'hop',
  'scratch',
];

function gestureLabel(id: AibertoGestureId): string {
  return AIBERTO_GESTURES.find((g) => g[0] === id)?.[1] ?? id;
}

type ColorKey = 'body' | 'hatHex' | 'bandHex' | 'starHex' | 'eyeHex';

function colorChipStyle(hex: string): { background: string; color: string; borderColor: string } {
  const normalized = normalizeAibertoHex(hex) ?? '#64748B';
  const raw = normalized.replace('#', '');
  const r = parseInt(raw.slice(0, 2), 16) / 255;
  const g = parseInt(raw.slice(2, 4), 16) / 255;
  const b = parseInt(raw.slice(4, 6), 16) / 255;
  const lin = [r, g, b].map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  const luminance = 0.2126 * lin[0]! + 0.7152 * lin[1]! + 0.0722 * lin[2]!;
  const dark = luminance < 0.42;
  return {
    background: normalized,
    color: dark ? '#F8FAFC' : '#0F172A',
    borderColor: dark ? 'rgb(255 255 255 / 0.28)' : 'rgb(15 23 42 / 0.22)',
  };
}

function LiveColorRow({
  id,
  label,
  value,
  isAuto,
  showAuto = true,
  icon: Icon,
  onChange,
  onReset,
}: {
  id: string;
  label: string;
  value: string;
  isAuto: boolean;
  showAuto?: boolean;
  icon: ComponentType<{ size?: number | string; weight?: string; className?: string }>;
  onChange: (hex: string) => void;
  onReset: () => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    setDraft(value);
  }, [value]);

  const commitLive = (raw: string) => {
    const normalized = normalizeAibertoHex(raw);
    if (!normalized) return false;
    setDraft(normalized);
    onChange(normalized);
    return true;
  };

  const chip = colorChipStyle(value);

  return (
    <div
      className="grid grid-cols-[auto_minmax(0,1fr)_minmax(6.5rem,auto)] items-center gap-2 sm:gap-3"
      data-aiberto-detail={id}
    >
      <span
        className="flex size-9 shrink-0 items-center justify-center rounded-md border"
        style={chip}
        aria-hidden
        title={label}
      >
        <Icon size={18} weight="fill" />
      </span>
      <div className="flex min-w-0 items-center gap-2">
        <Input
          id={`${id}-picker`}
          type="color"
          className="h-10 w-11 shrink-0 cursor-pointer p-1"
          value={normalizeAibertoHex(draft) ?? value}
          onChange={(event) => commitLive(event.target.value)}
          aria-label={`${label} wählen`}
        />
        <Input
          id={`${id}-hex`}
          value={draft}
          onChange={(event) => {
            const next = event.target.value;
            setDraft(next);
            commitLive(next);
          }}
          onBlur={() => {
            if (!normalizeAibertoHex(draft)) setDraft(value);
          }}
          className="h-10 min-w-0 flex-1 font-mono text-sm"
          placeholder="#000000"
          aria-label={`${label} HEX`}
        />
      </div>
      {showAuto ? (
        <Button
          type="button"
          variant="ghost"
          className="h-10 shrink-0 px-2.5 text-xs"
          disabled={isAuto}
          onClick={onReset}
        >
          {isAuto ? 'Automatisch' : 'Zurücksetzen'}
        </Button>
      ) : (
        <Button
          type="button"
          variant="ghost"
          className="h-10 shrink-0 px-2.5 text-xs"
          onClick={onReset}
        >
          Zurücksetzen
        </Button>
      )}
    </div>
  );
}

export type AibertoAppearanceSettingsProps = {
  /** `panel` hides the long motion preview block (gear modal). */
  variant?: 'full' | 'panel';
};

export function AibertoAppearanceSettings({
  variant = 'full',
}: AibertoAppearanceSettingsProps) {
  const [prefs, setPrefs] = useState<AibertoPrefs>(() => readAibertoPrefs());

  useEffect(() => {
    return subscribeAibertoPrefs(() => {
      setPrefs(readAibertoPrefs());
    });
  }, []);

  const apply = (patch: Partial<AibertoPrefs>) => {
    setPrefs(patchAibertoPrefs(patch));
  };

  const details = effectiveDetailColors(prefs.colorVariant, prefs.customHex, {
    hatHex: prefs.hatHex,
    bandHex: prefs.bandHex,
    starHex: prefs.starHex,
    eyeHex: prefs.eyeHex,
  });

  const setColor = (key: ColorKey, hex: string) => {
    if (key === 'body') {
      apply({ colorVariant: 'custom', customHex: hex });
      return;
    }
    apply({ [key]: hex });
  };

  const resetColor = (key: ColorKey) => {
    if (key === 'body') {
      const defaults = defaultAibertoPrefs();
      apply({ colorVariant: 'custom', customHex: defaults.customHex });
      return;
    }
    if (key === 'hatHex') {
      apply({ hatHex: null });
      return;
    }
    apply({ [key]: null });
  };

  const resetStandardDesign = () => {
    const defaults = defaultAibertoPrefs();
    apply({
      colorVariant: 'custom',
      customHex: defaults.customHex,
      hatHex: null,
      bandHex: null,
      starHex: null,
      eyeHex: null,
      playfulGestures: defaults.playfulGestures,
      mouseFollow: defaults.mouseFollow,
      reduceMotion: defaults.reduceMotion,
    });
  };

  return (
    <div className="space-y-6" data-aiberto-appearance>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium md:text-base">Farben</p>
          <p className="text-xs text-muted-foreground">
            Live für alle sichtbaren Companion-Instanzen.
          </p>
        </div>
        <AibertoMascot open size="lg" chrome="tile" className="shrink-0" />
      </div>

      <div className="space-y-2.5">
        <LiveColorRow
          id="aiberto-body"
          label="Körper"
          icon={Ghost}
          value={details.body}
          isAuto={false}
          showAuto={false}
          onChange={(hex) => setColor('body', hex)}
          onReset={() => resetColor('body')}
        />
        <LiveColorRow
          id="aiberto-hat"
          label="Hut"
          icon={WizardHatIcon}
          value={details.hat}
          isAuto={details.hatAuto}
          onChange={(hex) => setColor('hatHex', hex)}
          onReset={() => resetColor('hatHex')}
        />
        <LiveColorRow
          id="aiberto-band"
          label="Hutgürtel"
          icon={Belt}
          value={details.band}
          isAuto={details.bandAuto}
          onChange={(hex) => setColor('bandHex', hex)}
          onReset={() => resetColor('bandHex')}
        />
        <LiveColorRow
          id="aiberto-star"
          label="Sterne"
          icon={Star}
          value={details.star}
          isAuto={details.starAuto}
          onChange={(hex) => setColor('starHex', hex)}
          onReset={() => resetColor('starHex')}
        />
        <LiveColorRow
          id="aiberto-eye"
          label="Augen"
          icon={Eye}
          value={details.eye}
          isAuto={details.eyeAuto}
          onChange={(hex) => setColor('eyeHex', hex)}
          onReset={() => resetColor('eyeHex')}
        />
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button
          type="button"
          variant="outline"
          className="h-11 gap-2"
          data-aiberto-reset-standard
          onClick={resetStandardDesign}
        >
          <ArrowCounterClockwise size={18} weight="regular" aria-hidden />
          Standard-Design
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11 gap-2"
          data-aiberto-tutorial
          onClick={() => startAibertoEggTutorial()}
        >
          <Student size={18} weight="regular" aria-hidden />
          Tutorial
        </Button>
      </div>

      <div className="space-y-3 border-t border-border pt-4">
        <p className="text-sm font-medium md:text-base">Animationen</p>
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm">Spontane Gesten</p>
            <p className="text-xs text-muted-foreground">Idle-Gesten ohne laufende Anfrage</p>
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
            <p className="text-xs text-muted-foreground">Augen folgen dem Zeiger</p>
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
            <p className="text-xs text-muted-foreground">Zusätzlich zur Systemeinstellung</p>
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
            Löst Zustände/Gesten einmalig aus — nicht Teil der Sidebar.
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
                {gestureLabel(id)}
              </Button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
