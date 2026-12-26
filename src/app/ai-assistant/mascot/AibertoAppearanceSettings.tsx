/**
 * AibertoAppearanceSettings — live color, name & motion prefs (Darstellung / Aiberto).
 * Location: src/app/ai-assistant/mascot/AibertoAppearanceSettings.tsx
 */
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { ArrowCounterClockwise, Belt, Eye, Ghost, Star, Student } from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import { Switch } from '../../../shared/ui/switch';
import { useLocale } from '../../../lib/i18n';
import {
  AIBERTO_MAX_NAME_LEN,
  defaultAibertoPrefs,
  patchAibertoPrefs,
  readAibertoPrefs,
  sanitizeAibertoName,
  subscribeAibertoPrefs,
  type AibertoPrefs,
} from '../aiberto-prefs';
import { effectiveDetailColors, normalizeAibertoHex } from './aiberto-palette';
import { AibertoMascot } from './AibertoMascot';
import { InDomColorPicker } from './InDomColorPicker';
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
  // WCAG crossover luminance between #F8FAFC and #0F172A is ~0.18.
  const dark = luminance < 0.18;
  return {
    background: normalized,
    color: dark ? '#F8FAFC' : '#0F172A',
    borderColor: dark ? 'rgb(255 255 255 / 0.28)' : 'rgb(15 23 42 / 0.22)',
  };
}

export function LiveColorRow({
  id,
  label,
  value,
  isAuto,
  showAuto = true,
  icon: Icon,
  autoLabel,
  resetLabel,
  svLabel,
  hueLabel,
  presetsLabel,
  onChange,
  onReset,
}: {
  id: string;
  label: string;
  value: string;
  isAuto: boolean;
  showAuto?: boolean;
  icon: ComponentType<{ size?: number | string; weight?: string; className?: string }>;
  autoLabel: string;
  resetLabel: string;
  svLabel: string;
  hueLabel: string;
  presetsLabel: string;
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
      className="space-y-1.5 rounded-lg border border-border/50 bg-muted/15 p-2.5 sm:grid sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-x-3 sm:gap-y-1.5 sm:border-0 sm:bg-transparent sm:p-0"
      data-aiberto-detail={id}
    >
      <div className="flex items-center justify-between gap-2 sm:col-span-2">
        <Label htmlFor={`${id}-hex`} className="text-xs font-medium text-foreground">
          {label}
        </Label>
        <Button
          type="button"
          variant="ghost"
          className="min-h-11 shrink-0 px-2.5 text-xs"
          disabled={showAuto ? isAuto : false}
          onClick={onReset}
        >
          {showAuto && isAuto ? autoLabel : resetLabel}
        </Button>
      </div>
      <div className="flex min-w-0 items-center gap-2 sm:col-span-2">
        <span
          className="flex size-10 shrink-0 items-center justify-center rounded-md border sm:size-11"
          style={chip}
          aria-hidden
        >
          <Icon size={18} weight="fill" />
        </span>
        <InDomColorPicker
          id={id}
          label={label}
          value={normalizeAibertoHex(draft) ?? value}
          onChange={commitLive}
          onReset={onReset}
          resetLabel={resetLabel}
          resetDisabled={showAuto ? isAuto : false}
          svLabel={svLabel}
          hueLabel={hueLabel}
          presetsLabel={presetsLabel}
          hexLabel="HEX"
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
          className="h-11 min-w-0 flex-1 font-mono text-sm"
          placeholder="#000000"
          maxLength={7}
          aria-label={`${label} HEX`}
        />
      </div>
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
  const { t } = useLocale();
  const [prefs, setPrefs] = useState<AibertoPrefs>(() => readAibertoPrefs());
  const [nameDraft, setNameDraft] = useState(() => readAibertoPrefs().customName);
  const lastStoredNameRef = useRef(prefs.customName);

  useEffect(() => {
    return subscribeAibertoPrefs(() => {
      const next = readAibertoPrefs();
      setPrefs(next);
      if (next.customName !== lastStoredNameRef.current) {
        lastStoredNameRef.current = next.customName;
        setNameDraft(next.customName);
      }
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
    apply({ [key]: null });
  };

  const resetStandardDesign = () => {
    const defaults = defaultAibertoPrefs();
    apply({
      customName: defaults.customName,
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

  const autoLabel = t('aiberto.appearance.auto');
  const resetLabel = t('aiberto.appearance.reset');
  const svLabel = t('aiberto.appearance.pickerSv');
  const hueLabel = t('aiberto.appearance.pickerHue');
  const presetsLabel = t('aiberto.appearance.pickerPresets');

  return (
    <div className="space-y-6" data-aiberto-appearance>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium md:text-base">{t('aiberto.appearance.colorsTitle')}</p>
          <p className="text-xs text-muted-foreground">{t('aiberto.appearance.colorsHint')}</p>
        </div>
        <AibertoMascot open size="lg" chrome="tile" className="shrink-0" />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="aiberto-custom-name" className="text-xs font-medium text-muted-foreground">
          {t('aiberto.appearance.nameLabel')}
        </Label>
        <Input
          id="aiberto-custom-name"
          data-aiberto-name-input
          value={nameDraft}
          maxLength={AIBERTO_MAX_NAME_LEN}
          placeholder={t('aiberto.appearance.namePlaceholder')}
          className="h-11 max-w-xs"
          onChange={(event) => {
            setNameDraft(event.target.value);
          }}
          onBlur={() => {
            const clean = sanitizeAibertoName(nameDraft);
            setNameDraft(clean);
            if (clean !== prefs.customName) apply({ customName: clean });
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              const clean = sanitizeAibertoName(nameDraft);
              setNameDraft(clean);
              if (clean !== prefs.customName) apply({ customName: clean });
              event.currentTarget.blur();
            }
          }}
        />
      </div>

      <div className="space-y-3">
        <LiveColorRow
          id="aiberto-body"
          label={t('aiberto.appearance.body')}
          icon={Ghost}
          value={details.body}
          isAuto={false}
          showAuto={false}
          autoLabel={autoLabel}
          resetLabel={resetLabel}
          svLabel={svLabel}
          hueLabel={hueLabel}
          presetsLabel={presetsLabel}
          onChange={(hex) => setColor('body', hex)}
          onReset={() => resetColor('body')}
        />
        <LiveColorRow
          id="aiberto-hat"
          label={t('aiberto.appearance.hat')}
          icon={WizardHatIcon}
          value={details.hat}
          isAuto={details.hatAuto}
          autoLabel={autoLabel}
          resetLabel={resetLabel}
          svLabel={svLabel}
          hueLabel={hueLabel}
          presetsLabel={presetsLabel}
          onChange={(hex) => setColor('hatHex', hex)}
          onReset={() => resetColor('hatHex')}
        />
        <LiveColorRow
          id="aiberto-band"
          label={t('aiberto.appearance.band')}
          icon={Belt}
          value={details.band}
          isAuto={details.bandAuto}
          autoLabel={autoLabel}
          resetLabel={resetLabel}
          svLabel={svLabel}
          hueLabel={hueLabel}
          presetsLabel={presetsLabel}
          onChange={(hex) => setColor('bandHex', hex)}
          onReset={() => resetColor('bandHex')}
        />
        <LiveColorRow
          id="aiberto-star"
          label={t('aiberto.appearance.star')}
          icon={Star}
          value={details.star}
          isAuto={details.starAuto}
          autoLabel={autoLabel}
          resetLabel={resetLabel}
          svLabel={svLabel}
          hueLabel={hueLabel}
          presetsLabel={presetsLabel}
          onChange={(hex) => setColor('starHex', hex)}
          onReset={() => resetColor('starHex')}
        />
        <LiveColorRow
          id="aiberto-eye"
          label={t('aiberto.appearance.eye')}
          icon={Eye}
          value={details.eye}
          isAuto={details.eyeAuto}
          autoLabel={autoLabel}
          resetLabel={resetLabel}
          svLabel={svLabel}
          hueLabel={hueLabel}
          presetsLabel={presetsLabel}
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
          {t('aiberto.appearance.resetStandard')}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11 gap-2"
          data-aiberto-tutorial
          onClick={() => startAibertoEggTutorial()}
        >
          <Student size={18} weight="regular" aria-hidden />
          {t('aiberto.appearance.tutorial')}
        </Button>
      </div>

      <div className="space-y-3 border-t border-border pt-4">
        <p className="text-sm font-medium md:text-base">{t('aiberto.appearance.animationsTitle')}</p>
        <div className="flex min-h-11 items-center justify-between gap-3">
          <div>
            <Label htmlFor="aiberto-switch-gestures" className="cursor-pointer text-sm font-normal">
              {t('aiberto.appearance.playfulGestures')}
            </Label>
            <p id="aiberto-hint-gestures" className="text-xs text-muted-foreground">
              {t('aiberto.appearance.playfulGesturesHint')}
            </p>
          </div>
          <Switch
            id="aiberto-switch-gestures"
            checked={prefs.playfulGestures}
            onCheckedChange={(checked) => apply({ playfulGestures: checked })}
            aria-describedby="aiberto-hint-gestures"
          />
        </div>
        <div className="flex min-h-11 items-center justify-between gap-3">
          <div>
            <Label htmlFor="aiberto-switch-follow" className="cursor-pointer text-sm font-normal">
              {t('aiberto.appearance.mouseFollow')}
            </Label>
            <p id="aiberto-hint-follow" className="text-xs text-muted-foreground">
              {t('aiberto.appearance.mouseFollowHint')}
            </p>
          </div>
          <Switch
            id="aiberto-switch-follow"
            checked={prefs.mouseFollow}
            onCheckedChange={(checked) => apply({ mouseFollow: checked })}
            aria-describedby="aiberto-hint-follow"
          />
        </div>
        <div className="flex min-h-11 items-center justify-between gap-3">
          <div>
            <Label htmlFor="aiberto-switch-reduce" className="cursor-pointer text-sm font-normal">
              {t('aiberto.appearance.reduceMotion')}
            </Label>
            <p id="aiberto-hint-reduce" className="text-xs text-muted-foreground">
              {t('aiberto.appearance.reduceMotionHint')}
            </p>
          </div>
          <Switch
            id="aiberto-switch-reduce"
            checked={prefs.reduceMotion}
            onCheckedChange={(checked) => apply({ reduceMotion: checked })}
            aria-describedby="aiberto-hint-reduce"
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
