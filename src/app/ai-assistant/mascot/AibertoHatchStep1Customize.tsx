/**
 * AibertoHatchStep1Customize — Original cheeky hatch question + full Step 1 look customization.
 * Reuses LiveColorRow (InDomColorPicker) so body, hat, band, stars & eyes stay editable directly on hatch.
 * Location: src/app/ai-assistant/mascot/AibertoHatchStep1Customize.tsx
 */
import { Belt, Eye, Ghost, Star } from '@phosphor-icons/react';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import type { useLocale } from '../../../lib/i18n';
import { AIBERTO_MAX_NAME_LEN } from '../aiberto-prefs';
import type { AibertoHatchCopy } from './aiberto-hatch-copy';
import { LiveColorRow } from './AibertoAppearanceSettings';
import { WizardHatIcon } from './WizardHatIcon';

export type HatchColorKey = 'body' | 'hatHex' | 'bandHex' | 'starHex' | 'eyeHex';

export type HatchDetailColors = {
  readonly body: string;
  readonly hat: string;
  readonly hatAuto: boolean;
  readonly band: string;
  readonly bandAuto: boolean;
  readonly star: string;
  readonly starAuto: boolean;
  readonly eye: string;
  readonly eyeAuto: boolean;
};

export function AibertoHatchIntroQuestion({ copy }: { readonly copy: AibertoHatchCopy }) {
  return (
    <div className="space-y-2 text-center" data-aiberto-hatch-question>
      <p className="text-sm font-semibold leading-snug text-foreground sm:text-base">
        {copy.rant}
      </p>
    </div>
  );
}

export function AibertoHatchStep1Customize({
  copy,
  nameDraft,
  details,
  t,
  onNameChange,
  onColorChange,
  onColorReset,
}: {
  readonly copy: AibertoHatchCopy;
  readonly nameDraft: string;
  readonly details: HatchDetailColors;
  readonly t: ReturnType<typeof useLocale>['t'];
  readonly onNameChange: (next: string) => void;
  readonly onColorChange: (key: HatchColorKey, hex: string) => void;
  readonly onColorReset: (key: HatchColorKey) => void;
}) {
  const autoLabel = t('aiberto.appearance.auto');
  const resetLabel = t('aiberto.appearance.reset');
  const svLabel = t('aiberto.appearance.pickerSv');
  const hueLabel = t('aiberto.appearance.pickerHue');
  const presetsLabel = t('aiberto.appearance.pickerPresets');

  return (
    <div className="space-y-4">
      <div className="space-y-1 text-center">
        <p className="text-xs font-medium italic text-cyan-800 dark:text-cyan-300" data-aiberto-hatch-yes-reply>
          {copy.yesReply}
        </p>
        <h3 className="text-base font-bold text-foreground">{t('aiberto.hatch.step1Title')}</h3>
      </div>

      <div className="space-y-3 rounded-lg border border-border bg-muted/25 p-3">
        <div className="space-y-1.5">
          <Label htmlFor="aiberto-hatch-name" className="text-xs font-medium">
            {t('aiberto.hatch.step1NameLabel')}
          </Label>
          <Input
            id="aiberto-hatch-name"
            data-aiberto-hatch-name
            value={nameDraft}
            maxLength={AIBERTO_MAX_NAME_LEN}
            placeholder={t('aiberto.appearance.namePlaceholder')}
            className="h-11"
            onChange={(event) => onNameChange(event.target.value)}
          />
        </div>

        <div className="space-y-2.5 border-t border-border/60 pt-3">
          <p className="text-xs font-semibold text-foreground">
            {t('aiberto.hatch.step1AllColorsTitle')}
          </p>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <LiveColorRow
              id="hatch-body"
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
              onChange={(hex) => onColorChange('body', hex)}
              onReset={() => onColorReset('body')}
            />
            <LiveColorRow
              id="hatch-hat"
              label={t('aiberto.appearance.hat')}
              icon={WizardHatIcon}
              value={details.hat}
              isAuto={details.hatAuto}
              autoLabel={autoLabel}
              resetLabel={resetLabel}
              svLabel={svLabel}
              hueLabel={hueLabel}
              presetsLabel={presetsLabel}
              onChange={(hex) => onColorChange('hatHex', hex)}
              onReset={() => onColorReset('hatHex')}
            />
            <LiveColorRow
              id="hatch-band"
              label={t('aiberto.appearance.band')}
              icon={Belt}
              value={details.band}
              isAuto={details.bandAuto}
              autoLabel={autoLabel}
              resetLabel={resetLabel}
              svLabel={svLabel}
              hueLabel={hueLabel}
              presetsLabel={presetsLabel}
              onChange={(hex) => onColorChange('bandHex', hex)}
              onReset={() => onColorReset('bandHex')}
            />
            <LiveColorRow
              id="hatch-star"
              label={t('aiberto.appearance.star')}
              icon={Star}
              value={details.star}
              isAuto={details.starAuto}
              autoLabel={autoLabel}
              resetLabel={resetLabel}
              svLabel={svLabel}
              hueLabel={hueLabel}
              presetsLabel={presetsLabel}
              onChange={(hex) => onColorChange('starHex', hex)}
              onReset={() => onColorReset('starHex')}
            />
            <LiveColorRow
              id="hatch-eye"
              label={t('aiberto.appearance.eye')}
              icon={Eye}
              value={details.eye}
              isAuto={details.eyeAuto}
              autoLabel={autoLabel}
              resetLabel={resetLabel}
              svLabel={svLabel}
              hueLabel={hueLabel}
              presetsLabel={presetsLabel}
              onChange={(hex) => onColorChange('eyeHex', hex)}
              onReset={() => onColorReset('eyeHex')}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
