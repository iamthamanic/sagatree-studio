/**
 * AvatarTraitPanels — CharacterEditor sections for modular base traits.
 * Location: src/app/character/avatar/AvatarTraitPanels.tsx
 *
 * Live base-trait selection only. Runtime overlays (inventory helmets, etc.) stay out of persistence.
 * Optional morph drives #216 fit-range warnings (no silent incompatible render).
 */

import { Info } from '@phosphor-icons/react';
import { useLocale } from '../../../lib/i18n';
import {
  AVATAR_TRAIT_SECTIONS,
  EYEBROW_TRAIT_IDS,
  EYEBROW_TRAIT_LABELS_DE,
  createDefaultTraitFitRange,
  isAllowedTraitId,
  isLegacyHornEarsTraitId,
  listTraitOptionsForGroup,
  resolveAvatarFitCompatibility,
  type AvatarModularWardrobeV1,
  type AvatarMorphFaceKey,
  type AvatarTraitGroupId,
  type AvatarTraitOption,
  type BaseBodyTraitSocket,
  type BaseTraitSelection,
  type SagaTreeAvatarMorphStateV1,
} from '../../../domains/character/avatar';
import type { TraitThumbnailGroup } from '../../../infrastructure/character/avatar/trait-asset-allowlist';
import { InDomColorPicker } from '../../../shared/ui';
import { AvatarEarsMorphSubpanel } from './AvatarEarsMorphSubpanel';
import { AvatarModularWardrobeSection } from './AvatarModularWardrobeSection';
import {
  TraitCardPicker,
  useTraitApplyController,
  type TraitGroupLoadState,
} from './TraitCardPicker';
import type { EquipmentSlot } from '../../../domains/character/inventory-v2';
import { AvatarFitRangeNotice } from './AvatarFitRangeNotice';

interface AvatarTraitPanelsProps {
  selection: BaseTraitSelection;
  onBaseTraitChange: (groupId: AvatarTraitGroupId, traitId: string) => void;
  beardTraitId?: string;
  onBeardTraitChange?: (traitId: string) => void;
  eyebrowTraitId?: string;
  onEyebrowTraitChange?: (traitId: string) => void;
  hairColor?: string;
  onHairColorChange?: (hex: string) => void;
  disabled?: boolean;
  morph?: SagaTreeAvatarMorphStateV1;
  runtimeLoadStates?: Partial<Record<AvatarTraitGroupId, TraitGroupLoadState>>;
  onRetryTrait?: (groupId: AvatarTraitGroupId, traitId: string) => void;
  /** When true, hair/beard/eyebrow pickers are rendered by the unified AvatarHairStudioSection. */
  omitHairSection?: boolean;
  wardrobe?: AvatarModularWardrobeV1;
  onWardrobeChange?: (next: AvatarModularWardrobeV1 | undefined) => void;
  inventoryControlledSlots?: readonly import('../../../domains/character/avatar').ModularWardrobeSlot[];
  hiddenEquipmentSlots?: readonly EquipmentSlot[];
  onToggleSlotVisibility?: (slot: EquipmentSlot) => void;
  onFaceMorphChange?: (patch: Partial<Record<AvatarMorphFaceKey, number>>) => void;
  onFocusRegion?: (region: 'face' | 'full') => void;
}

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

function thumbnailGroupFor(groupId: AvatarTraitGroupId): TraitThumbnailGroup | undefined {
  if (groupId === 'hair' || groupId === 'ears' || groupId === 'clothing' || groupId === 'accessory') {
    return groupId;
  }
  return undefined;
}

function socketForGroup(groupId: AvatarTraitGroupId): BaseBodyTraitSocket {
  switch (groupId) {
    case 'ears':
      return 'ears';
    case 'hair':
      return 'hair';
    case 'clothing':
      return 'clothing';
    case 'accessory':
      return 'cybernetics';
    case 'head':
      return 'horns';
    default: {
      const _exhaustive: never = groupId;
      return _exhaustive;
    }
  }
}

export function AvatarTraitPanels({
  selection,
  onBaseTraitChange,
  beardTraitId = 'none',
  onBeardTraitChange,
  eyebrowTraitId = 'none',
  onEyebrowTraitChange,
  hairColor = '#231D1A',
  onHairColorChange,
  disabled = false,
  morph,
  runtimeLoadStates,
  onRetryTrait,
  omitHairSection = false,
  wardrobe,
  onWardrobeChange,
  inventoryControlledSlots,
  hiddenEquipmentSlots,
  onToggleSlotVisibility,
  onFaceMorphChange,
  onFocusRegion,
}: AvatarTraitPanelsProps) {
  const { t } = useLocale();
  const controller = useTraitApplyController(
    (groupId, traitId) => {
      onBaseTraitChange(groupId, traitId);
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

  // Backward compatibility: older characters may have stored a beard id inside `traits.hair`.
  const selectedHairRaw = selection.hair ?? 'bald';
  const legacyBeardInHair = beardIdSet.has(selectedHairRaw);
  const activeHeadHair = legacyBeardInHair ? 'bald' : selectedHairRaw;
  const activeBeard =
    beardTraitId && beardTraitId !== 'none'
      ? beardTraitId
      : legacyBeardInHair
        ? selectedHairRaw
        : 'none';

  // Route loading/error state for beard & eyebrow ids to their own pickers, not Frisur.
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

  return (
    <div className="space-y-8">
      <div
        className="flex items-start gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-foreground/85"
        role="status"
        data-testid="avatar-traits-3d-status"
      >
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
        <span className="min-w-0 break-words">
          {t('editors.character.avatar.traits3dActive')}
        </span>
      </div>
      {AVATAR_TRAIT_SECTIONS.map((section) => {
        const visibleGroups = omitHairSection
          ? section.groups.filter((g) => g !== 'hair')
          : section.groups;
        if (visibleGroups.length === 0) return null;
        const sectionTitle =
          section.id === 'features'
            ? t('editors.character.avatar.traitSectionFeaturesTitle')
            : section.id === 'clothing'
              ? t('editors.character.avatar.traitSectionWardrobeTitle')
              : section.title;
        const sectionDesc =
          section.id === 'features'
            ? t('editors.character.avatar.traitSectionFeaturesDesc')
            : section.id === 'clothing'
              ? t('editors.character.avatar.traitSectionWardrobeDesc')
              : section.description;
        return (
        <section key={section.id} aria-labelledby={`avatar-trait-section-${section.id}`} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 id={`avatar-trait-section-${section.id}`} className="text-base font-semibold">
                {sectionTitle}
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">{sectionDesc}</p>
            </div>
            {!omitHairSection && section.id === 'features' && onHairColorChange ? (
              <div className="flex items-center gap-2 rounded-md border border-border bg-card px-2.5 py-1.5">
                <span className="text-xs font-medium text-muted-foreground">
                  {t('editors.character.avatar.hairBeardBrowColor')}
                </span>
                <InDomColorPicker
                  id="trait-hair-color"
                  label={t('editors.character.avatar.hairBeardBrowColorAria')}
                  value={hairColor || '#231D1A'}
                  disabled={disabled}
                  onChange={onHairColorChange}
                  svLabel={t('editors.character.avatar.saturationValue')}
                  hueLabel={t('editors.character.avatar.hue')}
                  presetsLabel={t('editors.character.avatar.presets')}
                  hexLabel="HEX"
                />
              </div>
            ) : null}
          </div>
          <div className="grid grid-cols-1 gap-5 @[620px]/controls:grid-cols-2">
            {section.id === 'clothing' && onWardrobeChange ? (
              <div className="col-span-full">
                <AvatarModularWardrobeSection
                  wardrobe={wardrobe}
                  onChange={onWardrobeChange}
                  inventoryControlledSlots={inventoryControlledSlots}
                  hiddenEquipmentSlots={hiddenEquipmentSlots}
                  onToggleSlotVisibility={onToggleSlotVisibility}
                  disabled={disabled}
                />
              </div>
            ) : null}
            {visibleGroups.map((groupId) => {
              const traitId = selection[groupId] ?? 'none';
              const fit = createDefaultTraitFitRange({
                assetId: `trait:${groupId}:${traitId}`,
                socket: socketForGroup(groupId),
              });
              const compatibility = morph
                ? resolveAvatarFitCompatibility({ morph, fit })
                : {
                    status: 'ready' as const,
                    messageDe: null,
                    violatedBounds: [],
                    versionMismatch: false,
                  };

              if (groupId === 'hair') {
                return (
                  <div key="hair-and-beard" className="contents">
                    <div className="space-y-2">
                      <TraitCardPicker
                        groupId="hair"
                        labelOverride={t('editors.character.avatar.hairstyle')}
                        thumbnailGroup="hair"
                        optionsOverride={headHairOptions}
                        value={activeHeadHair}
                        loadState={hairLoadState}
                        onChange={(nextId) => {
                          if (disabled) return;
                          // Preserve legacy beard by migrating it before setting head hair.
                          if (legacyBeardInHair && onBeardTraitChange && beardTraitId === 'none') {
                            onBeardTraitChange(selectedHairRaw);
                          }
                          controller.requestApply('hair', nextId);
                        }}
                        onRetry={(retryId) => {
                          if (disabled) return;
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
                          if (disabled) return;
                          if (legacyBeardInHair) controller.requestApply('hair', 'bald');
                          if (onBeardTraitChange) onBeardTraitChange(nextId);
                          else if (nextId !== 'none') controller.requestApply('hair', nextId);
                        }}
                        onRetry={(retryId) => {
                          if (disabled) return;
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
                          if (disabled) return;
                          if (onEyebrowTraitChange) onEyebrowTraitChange(nextId);
                        }}
                        onRetry={(retryId) => {
                          if (disabled) return;
                          if (!EYEBROW_ID_SET.has(retryId)) return;
                          controller.clearLocalError('hair');
                          if (onEyebrowTraitChange) onEyebrowTraitChange(retryId);
                          if (onRetryTrait) onRetryTrait('hair', retryId);
                        }}
                      />
                    </div>
                  </div>
                );
              }

              const groupOptionsOverride =
                groupId === 'ears'
                  ? listTraitOptionsForGroup('ears').filter((opt) => !isLegacyHornEarsTraitId(opt.id))
                  : groupId === 'accessory'
                    ? listTraitOptionsForGroup('accessory').filter((opt) => opt.id !== 'earring')
                    : undefined;
              const effectiveValue =
                groupId === 'ears' && isLegacyHornEarsTraitId(traitId)
                  ? 'round'
                  : groupId === 'accessory' && traitId === 'earring'
                    ? 'none'
                    : traitId;
              return (
                <div key={groupId} className="space-y-2">
                  <TraitCardPicker
                    groupId={groupId}
                    thumbnailGroup={thumbnailGroupFor(groupId)}
                    optionsOverride={groupOptionsOverride}
                    value={effectiveValue}
                    loadState={controller.getState(groupId)}
                    onChange={(nextId) => {
                      if (disabled) return;
                      if (groupId === 'ears' && onFaceMorphChange) {
                        if (nextId === 'elf-long') onFaceMorphChange({ earSize: 0.72, earPoint: 0.85 });
                        else if (nextId === 'orc-pointed') onFaceMorphChange({ earSize: 0.58, earPoint: 0.55 });
                        else if (nextId === 'round') onFaceMorphChange({ earSize: 0, earPoint: 0 });
                      }
                      controller.requestApply(groupId, nextId);
                    }}
                    onRetry={(retryId) => {
                      if (disabled) return;
                      if (!isAllowedTraitId(groupId, retryId)) return;
                      controller.clearLocalError(groupId);
                      if (onRetryTrait) onRetryTrait(groupId, retryId);
                      else controller.requestApply(groupId, retryId);
                    }}
                  />
                  {groupId === 'ears' && morph && onFaceMorphChange ? (
                    <AvatarEarsMorphSubpanel
                      morph={morph}
                      disabled={disabled}
                      onFaceMorphChange={(k, v) => onFaceMorphChange({ [k]: v })}
                      onFocusRegion={onFocusRegion}
                    />
                  ) : null}
                  <AvatarFitRangeNotice result={compatibility} />
                </div>
              );
            })}
          </div>
        </section>
        );
      })}
    </div>
  );
}
