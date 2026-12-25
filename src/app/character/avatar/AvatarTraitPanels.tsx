/**
 * AvatarTraitPanels — CharacterEditor sections for modular base traits.
 * Location: src/app/character/avatar/AvatarTraitPanels.tsx
 *
 * Live base-trait selection only. Runtime overlays (inventory helmets, etc.) stay out of persistence.
 * Optional morph drives #216 fit-range warnings (no silent incompatible render).
 */

import { Info } from '@phosphor-icons/react';
import {
  AVATAR_TRAIT_SECTIONS,
  createDefaultTraitFitRange,
  isAllowedTraitId,
  resolveAvatarFitCompatibility,
  type AvatarTraitGroupId,
  type BaseBodyTraitSocket,
  type BaseTraitSelection,
  type SagaTreeAvatarMorphStateV1,
} from '../../../domains/character/avatar';
import {
  TraitCardPicker,
  useTraitApplyController,
  type TraitGroupLoadState,
} from './TraitCardPicker';
import { AvatarFitRangeNotice } from './AvatarFitRangeNotice';

interface AvatarTraitPanelsProps {
  selection: BaseTraitSelection;
  onBaseTraitChange: (groupId: AvatarTraitGroupId, traitId: string) => void;
  morph?: SagaTreeAvatarMorphStateV1;
  runtimeLoadStates?: Partial<Record<AvatarTraitGroupId, TraitGroupLoadState>>;
  onRetryTrait?: (groupId: AvatarTraitGroupId, traitId: string) => void;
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
  morph,
  runtimeLoadStates,
  onRetryTrait,
}: AvatarTraitPanelsProps) {
  const controller = useTraitApplyController(
    (groupId, traitId) => {
      onBaseTraitChange(groupId, traitId);
    },
    runtimeLoadStates,
  );

  return (
    <div className="space-y-8">
      <div
        className="flex items-start gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-foreground/85"
        role="status"
        data-testid="avatar-traits-3d-status"
      >
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
        <span className="min-w-0 break-words">
          3D-Wechsel-Meshes aktiv für mit <strong>3D</strong> markierte Frisuren, Bärte, Hörner/Antennen,
          Outfits/Rüstung &amp; Cyberware. Optionen mit <strong>Tag</strong> (z. B. Gesichts-Presets,
          Hautmarkierungen &amp; weitere Accessoires) werden am Charakterbogen gespeichert.
        </span>
      </div>
      {AVATAR_TRAIT_SECTIONS.map((section) => (
        <section key={section.id} aria-labelledby={`avatar-trait-section-${section.id}`} className="space-y-4">
          <div>
            <h3 id={`avatar-trait-section-${section.id}`} className="text-base font-semibold">
              {section.title}
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">{section.description}</p>
          </div>
          <div className="grid grid-cols-1 gap-5 @[620px]/controls:grid-cols-2">
            {section.groups.map((groupId) => {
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

              return (
                <div key={groupId} className="space-y-2">
                  <TraitCardPicker
                    groupId={groupId}
                    value={traitId}
                    loadState={controller.getState(groupId)}
                    onChange={(nextId) => {
                      if (compatibility.status === 'incompatible') return;
                      controller.requestApply(groupId, nextId);
                    }}
                    onRetry={(retryId) => {
                      if (compatibility.status === 'incompatible') return;
                      if (!isAllowedTraitId(groupId, retryId)) return;
                      controller.clearLocalError(groupId);
                      if (onRetryTrait) {
                        onRetryTrait(groupId, retryId);
                      } else {
                        controller.requestApply(groupId, retryId);
                      }
                    }}
                  />
                  <AvatarFitRangeNotice result={compatibility} />
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
