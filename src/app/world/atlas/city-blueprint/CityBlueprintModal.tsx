/**
 * CityBlueprintModal — Large Radix Dialog wrapping `CityBlueprintPanel` so every city
 * and settlement in the hierarchy tree (all 207 Terra Cona places) can open its 2D
 * CityBlueprintV1 floor plan directly in a modal with zoom, legend, GM/Player filter,
 * SVG export, persistent edits across close/reopen, and "Center in 3D Atlas".
 * Location: src/app/world/atlas/city-blueprint/CityBlueprintModal.tsx
 */
import { useEffect, useState } from 'react';
import { Compass } from '@phosphor-icons/react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../../../shared/ui/dialog';
import { Button } from '../../../../shared/ui/button';
import type { CityBlueprintV1 } from '../../../../domains/world/city-blueprint';
import { terraConaBlueprintPlaceBySlug } from '../../../../domains/world/terra-cona';
import type { TerraConaBuildingPickHit } from '../../../../infrastructure/world/atlas-three';
import { useLocale } from '../../../../lib/i18n';
import { CityBlueprintPanel } from './CityBlueprintPanel';

export type CityBlueprintModalProps = {
  readonly slug: string | null;
  readonly canEdit: boolean;
  readonly forcedPlayerView: boolean;
  readonly onClose: () => void;
  readonly onCenterIn3d: (slug: string) => void;
  readonly onOpen3dCity?: (slug: string) => void;
  readonly onEnterTerraConaBuilding?: (hit: TerraConaBuildingPickHit) => void;
};

export function CityBlueprintModal({
  slug,
  canEdit,
  forcedPlayerView,
  onClose,
  onCenterIn3d,
  onOpen3dCity,
  onEnterTerraConaBuilding,
}: CityBlueprintModalProps) {
  const { t } = useLocale();
  // Hoist edits outside the conditionally mounted panel so closing the modal preserves GM work.
  const [editedBySlug, setEditedBySlug] = useState<Record<string, CityBlueprintV1>>({});
  const [activeSlug, setActiveSlug] = useState<string | null>(slug);

  useEffect(() => {
    setActiveSlug(slug);
  }, [slug]);

  const effectiveSlug = activeSlug ?? slug;
  const place = effectiveSlug ? terraConaBlueprintPlaceBySlug(effectiveSlug) : null;
  const title = place ? `${place.name} — ${place.realmName}` : t('editors.atlas.cityPlan2d');

  return (
    <Dialog open={Boolean(slug)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        data-city-blueprint-modal
        onKeyDown={(ev) => {
          if (ev.key !== 'Escape') ev.stopPropagation();
        }}
        className="flex h-[90vh] max-h-[90vh] w-[96vw] max-w-[96vw] flex-col gap-0 overflow-hidden p-0 sm:max-w-[96vw]"
      >
        <DialogHeader className="shrink-0 border-b border-border/80 px-4 py-3 pr-14">
          <DialogTitle className="truncate text-base font-bold">{title}</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {t('editors.atlas.blueprintModalDesc')}
          </DialogDescription>
        </DialogHeader>
        {slug ? (
          <div className="min-h-0 flex-1 overflow-hidden">
            <CityBlueprintPanel
              key={slug}
              initialSlug={slug}
              canEdit={canEdit}
              forcedPlayerView={forcedPlayerView}
              editedBySlug={editedBySlug}
              onEditedBySlugChange={setEditedBySlug}
              onActiveSlugChange={setActiveSlug}
              onOpen3dCity={
                onOpen3dCity
                  ? (nextSlug) => {
                      onClose();
                      onOpen3dCity(nextSlug);
                    }
                  : undefined
              }
              onEnterTerraConaBuilding={
                onEnterTerraConaBuilding
                  ? (hit) => {
                      onClose();
                      onEnterTerraConaBuilding(hit);
                    }
                  : undefined
              }
              toolbarLead={
                <Button
                  type="button"
                  size="sm"
                  data-city-blueprint-center-3d
                  className="min-h-11 gap-1.5 whitespace-nowrap px-3 text-xs font-semibold"
                  onClick={() => {
                    const targetSlug = effectiveSlug;
                    onClose();
                    if (targetSlug) onCenterIn3d(targetSlug);
                  }}
                >
                  <Compass className="size-4 shrink-0" weight="regular" aria-hidden />
                  <span>{t('editors.atlas.centerIn3dAtlas')}</span>
                </Button>
              }
            />
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
