/**
 * AvatarEarsMorphSubpanel — Inline live ear morph sliders rendered directly beneath ear presets (CC-08C).
 * Location: src/app/character/avatar/AvatarEarsMorphSubpanel.tsx
 */
import { useState } from 'react';
import {
  AVATAR_MORPH_FACE_META,
  type AvatarMorphFaceKey,
  type SagaTreeAvatarMorphStateV1,
} from '../../../domains/character/avatar';
import { useLocale } from '../../../lib/i18n';
import { MorphSliderField, MorphUnitToggle } from './MorphSliderField';
import { MORPH_LABEL_I18N_KEYS } from './morph-i18n-keys';

const EAR_MORPH_KEYS: readonly AvatarMorphFaceKey[] = [
  'earSize',
  'earPoint',
  'earFlare',
  'earHeight',
  'earLobe',
];

const EAR_META = EAR_MORPH_KEYS.map((key) =>
  AVATAR_MORPH_FACE_META.find((m) => m.key === key),
).filter((m): m is (typeof AVATAR_MORPH_FACE_META)[number] => Boolean(m));

export function AvatarEarsMorphSubpanel({
  morph,
  disabled,
  onFaceMorphChange,
  onFocusRegion,
}: {
  morph: SagaTreeAvatarMorphStateV1;
  disabled?: boolean;
  onFaceMorphChange: (key: AvatarMorphFaceKey, value: number) => void;
  onFocusRegion?: (region: 'face' | 'full') => void;
}) {
  const { t } = useLocale();
  const [unit, setUnit] = useState<'cm' | 'pct'>('cm');

  return (
    <div
      className="space-y-3 rounded-lg border border-border bg-card/60 p-3"
      data-testid="avatar-ears-morph-subpanel"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-foreground">
            {t('editors.character.avatar.earsMorphHeading')}
          </p>
          <p className="text-xs text-muted-foreground">
            {t('editors.character.avatar.earsMorphHint')}
          </p>
        </div>
        <MorphUnitToggle
          unit={unit}
          onChange={setUnit}
          ariaLabel={t('editors.character.avatar.earsMorphHeading')}
          testIdPrefix="ears-panel"
          disabled={disabled}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 @[460px]/controls:grid-cols-2">
        {EAR_META.map((meta) => {
          const key = meta.key as AvatarMorphFaceKey;
          return (
            <MorphSliderField
              key={key}
              idPrefix="ears-panel"
              meta={{ ...meta, labelDe: t(MORPH_LABEL_I18N_KEYS[key]) }}
              value={morph.face[key] ?? 0}
              unit={unit}
              disabled={disabled}
              onChange={(next) => {
                onFocusRegion?.('face');
                onFaceMorphChange(key, next);
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
