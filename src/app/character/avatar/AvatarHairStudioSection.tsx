/**
 * AvatarHairStudioSection — Unified "Haare, Bart & Augenbrauen" section (CC-06).
 * Location: src/app/character/avatar/AvatarHairStudioSection.tsx
 *
 * Combines hairstyle/beard/eyebrow trait pickers with head-hair 3-color shader controls
 * AND independent beard/eyebrow color overrides (optional "Same as hair" toggle).
 * Never silently blocks trait clicks on incompatible fit-range warnings — shows warning only.
 */

import { useLocale } from '../../../lib/i18n';
import { LookSliderIcon } from './icons/LookSliderIcon';
import {
  EYEBROW_TRAIT_IDS,
  EYEBROW_TRAIT_LABELS_DE,
  createDefaultTraitFitRange,
  isAllowedTraitId,
  listTraitOptionsForGroup,
  resolveAvatarFitCompatibility,
  type AvatarCreatorStyleV1,
  type AvatarTraitGroupId,
  type AvatarTraitOption,
  type SagaTreeAvatarMorphStateV1,
} from '../../../domains/character/avatar';
import { Label } from '../../../shared/ui/label';
import { Slider } from '../../../shared/ui/slider';
import { Switch } from '../../../shared/ui/switch';
import { AvatarFitRangeNotice } from './AvatarFitRangeNotice';
import { HexColorField } from './HexColorField';
import {
  TraitCardPicker,
  useTraitApplyController,
  type TraitGroupLoadState,
} from './TraitCardPicker';

const BEARD_NONE_OPTION: AvatarTraitOption = {
  id: 'none',
  groupId: 'hair',
  label: 'Kein Bart',
  hint: 'facial-hair',
  setting: 'neutral',
  tags: ['beard', 'none'],
};

const EYEBROW_OPTIONS: readonly AvatarTraitOption[] = [
  {
    id: 'none',
    groupId: 'hair',
    label: 'Keine',
    hint: 'eyebrows',
    setting: 'neutral',
    tags: ['eyebrows', 'none'],
  },
  ...EYEBROW_TRAIT_IDS.map((id) => ({
    id,
    groupId: 'hair' as const,
    label: EYEBROW_TRAIT_LABELS_DE[id],
    hint: 'eyebrows',
    setting: 'neutral' as const,
    tags: ['eyebrows'],
  })),
];
const EYEBROW_ID_SET = new Set<string>(EYEBROW_TRAIT_IDS);

export interface AvatarHairStudioSectionProps {
  style: AvatarCreatorStyleV1;
  hairColor: string;
  onHairColorChange: (hex: string) => void;
  onStyleChange: (
    next: AvatarCreatorStyleV1 | ((prev: AvatarCreatorStyleV1) => AvatarCreatorStyleV1),
  ) => void;
  hairTraitId?: string;
  beardTraitId?: string;
  eyebrowTraitId?: string;
  onHairTraitChange?: (traitId: string) => void;
  onBeardTraitChange?: (traitId: string) => void;
  onEyebrowTraitChange?: (traitId: string) => void;
  morph?: SagaTreeAvatarMorphStateV1;
  runtimeLoadStates?: Partial<Record<AvatarTraitGroupId, TraitGroupLoadState>>;
  onRetryTrait?: (groupId: AvatarTraitGroupId, traitId: string) => void;
  traitsDisabled?: boolean;
  shaderDisabled?: boolean;
}

export function AvatarHairStudioSection({
  style,
  hairColor,
  onHairColorChange,
  onStyleChange,
  hairTraitId,
  beardTraitId = 'none',
  eyebrowTraitId = 'none',
  onHairTraitChange,
  onBeardTraitChange,
  onEyebrowTraitChange,
  morph,
  runtimeLoadStates,
  onRetryTrait,
  traitsDisabled = false,
  shaderDisabled = false,
}: AvatarHairStudioSectionProps) {
  const { t } = useLocale();
  const controller = useTraitApplyController(
    (_groupId, traitId) => {
      onHairTraitChange?.(traitId);
    },
    runtimeLoadStates,
  );

  const allHairOptions = listTraitOptionsForGroup('hair');
  const headHairOptions = allHairOptions.filter((opt) => opt.hint !== 'facial-hair');
  const beardIdSet = new Set(
    allHairOptions.filter((opt) => opt.hint === 'facial-hair').map((opt) => opt.id),
  );
  const beardOptions: readonly AvatarTraitOption[] = [
    { ...BEARD_NONE_OPTION, label: t('editors.character.avatar.noBeard') },
    ...allHairOptions.filter((opt) => opt.hint === 'facial-hair'),
  ];
  const eyebrowOptions: readonly AvatarTraitOption[] = EYEBROW_OPTIONS.map((opt) =>
    opt.id === 'none' ? { ...opt, label: t('editors.character.avatar.none') } : opt,
  );

  const selectedHairRaw = hairTraitId ?? 'bald';
  const legacyBeardInHair = beardIdSet.has(selectedHairRaw);
  const activeHeadHair = legacyBeardInHair ? 'bald' : selectedHairRaw;
  const activeBeard =
    beardTraitId && beardTraitId !== 'none'
      ? beardTraitId
      : legacyBeardInHair
        ? selectedHairRaw
        : 'none';

  const rawHairState = controller.getState('hair');
  const isBeardState =
    (rawHairState.status === 'loading' || rawHairState.status === 'error') &&
    beardIdSet.has(rawHairState.traitId);
  const isEyebrowState =
    (rawHairState.status === 'loading' || rawHairState.status === 'error') &&
    EYEBROW_ID_SET.has(rawHairState.traitId);
  const hairLoadState: TraitGroupLoadState = isBeardState || isEyebrowState ? { status: 'idle' } : rawHairState;
  const beardLoadState: TraitGroupLoadState = isBeardState ? rawHairState : { status: 'idle' };
  const eyebrowLoadState: TraitGroupLoadState = isEyebrowState ? rawHairState : { status: 'idle' };

  const fit = createDefaultTraitFitRange({ assetId: `trait:hair:${activeHeadHair}`, socket: 'hair' });
  const compatibility = morph
    ? resolveAvatarFitCompatibility({ morph, fit })
    : { status: 'ready' as const, messageDe: null, violatedBounds: [], versionMismatch: false };

  const effectiveHairColor = hairColor || style.hair.baseColor;
  const beardMatchesHair = !style.hair.beardColor;
  const eyebrowMatchesHair = !style.hair.eyebrowColor;
  const showPickers = Boolean(onHairTraitChange);

  return (
    <section
      className="w-full min-w-0 space-y-5 rounded-lg border border-border bg-card p-4"
      aria-labelledby="creator-hair-heading"
      data-testid="avatar-hair-shader-panel"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="creator-hair-heading" className="text-base font-semibold">
          {t('editors.character.avatar.hairShaderTitle')}
        </h3>
        <span className="text-xs text-muted-foreground">{t('editors.character.avatar.hairShaderSubtitle')}</span>
      </div>

      {/* Unified hair colors: base + highlights + graying + independent beard/eyebrow colors */}
      <div className="grid grid-cols-1 gap-4 @[460px]/controls:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <Label htmlFor="hair-base-color">{t('editors.character.avatar.baseColor')}</Label>
          <HexColorField
            id="hair-base-color"
            colorInputLabel={t('editors.character.avatar.baseColorPick')}
            hexInputLabel={t('editors.character.avatar.baseColorHex')}
            hexTestId="hair-base-hex-input"
            value={hairColor}
            disabled={shaderDisabled}
            onCommit={(hex) => {
              onHairColorChange(hex);
              onStyleChange((prev) => ({
                ...prev,
                hair: { ...prev.hair, baseColor: hex },
              }));
            }}
          />
        </div>
        <div className="min-w-0 space-y-2">
          <Label htmlFor="hair-highlight-color">{t('editors.character.avatar.highlights')}</Label>
          <HexColorField
            id="hair-highlight-color"
            colorInputLabel={t('editors.character.avatar.highlightsPick')}
            hexInputLabel={t('editors.character.avatar.highlightsHex')}
            hexTestId="hair-highlight-hex-input"
            value={style.hair.highlightColor}
            disabled={shaderDisabled}
            onCommit={(hex) =>
              onStyleChange((prev) => ({
                ...prev,
                hair: { ...prev.hair, highlightColor: hex },
              }))
            }
          />
        </div>
        <div className="min-w-0 space-y-1">
          <div className="flex justify-between text-xs">
            <Label htmlFor="hair-highlight-strength" className="inline-flex items-center gap-1.5"><LookSliderIcon iconKey="hairHighlights" className="h-[18px] w-[18px] shrink-0 text-primary" />{t('editors.character.avatar.highlightStrength')}</Label>
            <output className="font-mono">{Math.round(style.hair.highlightStrength * 100)}%</output>
          </div>
          <Slider
            id="hair-highlight-strength"
            data-testid="hair-highlight-strength-slider"
            aria-label={t('editors.character.avatar.highlightStrength')}
            className="min-h-11"
            disabled={shaderDisabled}
            min={0}
            max={1}
            step={0.05}
            value={[style.hair.highlightStrength]}
            onValueChange={(v) =>
              onStyleChange((prev) => ({
                ...prev,
                hair: { ...prev.hair, highlightStrength: v[0] ?? 0 },
              }))
            }
          />
        </div>
        <div className="min-w-0 space-y-1">
          <div className="flex justify-between text-xs">
            <Label htmlFor="hair-graying" className="inline-flex items-center gap-1.5"><LookSliderIcon iconKey="hairGraying" className="h-[18px] w-[18px] shrink-0 text-primary" />{t('editors.character.avatar.graying')}</Label>
            <output className="font-mono">{Math.round(style.hair.graying * 100)}%</output>
          </div>
          <Slider
            id="hair-graying"
            data-testid="hair-graying-slider"
            aria-label={t('editors.character.avatar.graying')}
            className="min-h-11"
            disabled={shaderDisabled}
            min={0}
            max={1}
            step={0.05}
            value={[style.hair.graying]}
            onValueChange={(v) =>
              onStyleChange((prev) => ({
                ...prev,
                hair: { ...prev.hair, graying: v[0] ?? 0 },
              }))
            }
          />
        </div>

        {/* Independent Beard Color */}
        <div className="min-w-0 space-y-2 rounded-md border border-border/80 bg-muted/15 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor="beard-color-match-toggle" className="text-xs font-medium">
              {t('editors.character.avatar.beardColor')}
            </Label>
            <label
              htmlFor="beard-color-match-toggle"
              className="inline-flex min-h-11 min-w-11 cursor-pointer items-center gap-2 rounded px-1 text-xs text-muted-foreground"
            >
              <span>{t('editors.character.avatar.matchHeadHair')}</span>
              <Switch
                id="beard-color-match-toggle"
                data-testid="beard-color-match-hair-toggle"
                checked={beardMatchesHair}
                disabled={shaderDisabled}
                aria-label={`${t('editors.character.avatar.beardColor')}: ${t('editors.character.avatar.matchHeadHair')}`}
                onCheckedChange={(checked) =>
                  onStyleChange((prev) => ({
                    ...prev,
                    hair: {
                      ...prev.hair,
                      beardColor: checked ? undefined : (prev.hair.beardColor ?? effectiveHairColor),
                    },
                  }))
                }
              />
            </label>
          </div>
          {!beardMatchesHair ? (
            <HexColorField
              id="beard-color"
              colorInputLabel={t('editors.character.avatar.beardColorPick')}
              hexInputLabel={t('editors.character.avatar.beardColorHex')}
              hexTestId="beard-color-hex-input"
              value={style.hair.beardColor ?? effectiveHairColor}
              disabled={shaderDisabled}
              onCommit={(hex) =>
                onStyleChange((prev) => ({
                  ...prev,
                  hair: { ...prev.hair, beardColor: hex },
                }))
              }
            />
          ) : null}
        </div>

        {/* Independent Eyebrow Color */}
        <div className="min-w-0 space-y-2 rounded-md border border-border/80 bg-muted/15 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor="eyebrow-color-match-toggle" className="text-xs font-medium">
              {t('editors.character.avatar.eyebrowColor')}
            </Label>
            <label
              htmlFor="eyebrow-color-match-toggle"
              className="inline-flex min-h-11 min-w-11 cursor-pointer items-center gap-2 rounded px-1 text-xs text-muted-foreground"
            >
              <span>{t('editors.character.avatar.matchHeadHair')}</span>
              <Switch
                id="eyebrow-color-match-toggle"
                data-testid="eyebrow-color-match-hair-toggle"
                checked={eyebrowMatchesHair}
                disabled={shaderDisabled}
                aria-label={`${t('editors.character.avatar.eyebrowColor')}: ${t('editors.character.avatar.matchHeadHair')}`}
                onCheckedChange={(checked) =>
                  onStyleChange((prev) => ({
                    ...prev,
                    hair: {
                      ...prev.hair,
                      eyebrowColor: checked ? undefined : (prev.hair.eyebrowColor ?? effectiveHairColor),
                    },
                  }))
                }
              />
            </label>
          </div>
          {!eyebrowMatchesHair ? (
            <HexColorField
              id="eyebrow-color"
              colorInputLabel={t('editors.character.avatar.eyebrowColorPick')}
              hexInputLabel={t('editors.character.avatar.eyebrowColorHex')}
              hexTestId="eyebrow-color-hex-input"
              value={style.hair.eyebrowColor ?? effectiveHairColor}
              disabled={shaderDisabled}
              onCommit={(hex) =>
                onStyleChange((prev) => ({
                  ...prev,
                  hair: { ...prev.hair, eyebrowColor: hex },
                }))
              }
            />
          ) : null}
        </div>
      </div>

      {/* Unified Trait Pickers: Hairstyle, Beard, Eyebrows (no silent click blocking on incompatible fit) */}
      {showPickers ? (
        <div className="grid grid-cols-1 gap-5 border-t border-border/70 pt-4 @[620px]/controls:grid-cols-2">
          <div className="space-y-2">
            <TraitCardPicker
              groupId="hair"
              labelOverride={t('editors.character.avatar.hairstyle')}
              thumbnailGroup="hair"
              optionsOverride={headHairOptions}
              value={activeHeadHair}
              loadState={hairLoadState}
              onChange={(nextId) => {
                if (traitsDisabled) return;
                if (legacyBeardInHair && onBeardTraitChange && beardTraitId === 'none') {
                  onBeardTraitChange(selectedHairRaw);
                }
                controller.requestApply('hair', nextId);
              }}
              onRetry={(retryId) => {
                if (traitsDisabled) return;
                if (!isAllowedTraitId('hair', retryId)) return;
                controller.clearLocalError('hair');
                if (onRetryTrait) onRetryTrait('hair', retryId);
                else controller.requestApply('hair', retryId);
              }}
            />
            <AvatarFitRangeNotice result={compatibility} />
          </div>
          <div className="space-y-2">
            <TraitCardPicker
              groupId="hair"
              groupDataAttrOverride="beard"
              labelOverride={t('editors.character.avatar.beard')}
              thumbnailGroup="beard"
              optionsOverride={beardOptions}
              allowOptionIds={['none']}
              value={activeBeard}
              loadState={beardLoadState}
              onChange={(nextId) => {
                if (traitsDisabled) return;
                if (legacyBeardInHair) controller.requestApply('hair', 'bald');
                if (onBeardTraitChange) onBeardTraitChange(nextId);
                else if (nextId !== 'none') controller.requestApply('hair', nextId);
              }}
              onRetry={(retryId) => {
                if (traitsDisabled) return;
                if (!beardIdSet.has(retryId)) return;
                controller.clearLocalError('hair');
                if (onBeardTraitChange) onBeardTraitChange(retryId);
                if (onRetryTrait) onRetryTrait('hair', retryId);
              }}
            />
          </div>
          <div className="space-y-2">
            <TraitCardPicker
              groupId="hair"
              groupDataAttrOverride="eyebrows"
              labelOverride={t('editors.character.avatar.eyebrows')}
              thumbnailGroup="eyebrows"
              optionsOverride={eyebrowOptions}
              allowOptionIds={['none', ...EYEBROW_TRAIT_IDS]}
              value={eyebrowTraitId}
              loadState={eyebrowLoadState}
              onChange={(nextId) => {
                if (traitsDisabled) return;
                onEyebrowTraitChange?.(nextId);
              }}
              onRetry={(retryId) => {
                if (traitsDisabled) return;
                if (!EYEBROW_ID_SET.has(retryId)) return;
                controller.clearLocalError('hair');
                if (onEyebrowTraitChange) onEyebrowTraitChange(retryId);
                if (onRetryTrait) onRetryTrait('hair', retryId);
              }}
            />
          </div>
        </div>
      ) : null}
    </section>
  );
}
