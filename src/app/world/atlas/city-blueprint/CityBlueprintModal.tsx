/**
 * CityBlueprintModal — Large Radix Dialog wrapping `CityBlueprintPanel` so every city
 * and settlement in the hierarchy tree (all 207 Terra Cona places) can open its 2D
 * CityBlueprintV1 floor plan directly in a modal with zoom, legend, GM/Player filter,
 * SVG export, and "Center in 3D Atlas".
 * Location: src/app/world/atlas/city-blueprint/CityBlueprintModal.tsx
 */
import { Compass } from '@phosphor-icons/react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../../../shared/ui/dialog';
import { Button } from '../../../../shared/ui/button';
import { terraConaBlueprintPlaceBySlug } from '../../../../domains/world/auenwelt';
import type { TerraConaBuildingPickHit } from '../../../../infrastructure/world/atlas-three';
import { useLocale } from '../../../../lib/i18n';
import { CityBlueprintPanel } from './CityBlueprintPanel';

export type CityBlueprintModalProps = {
  readonly slug: string | null;
  readonly canEdit: boolean;
  readonly forcedPlayerView: boolean;
  readonly onClose: () => void;
  readonly onCenterIn3d: (slug: string) => void;
  readonly onEnterTerraConaBuilding?: (hit: TerraConaBuildingPickHit) => void;
};

export function CityBlueprintModal({
  slug,
  canEdit,
  forcedPlayerView,
  onClose,
  onCenterIn3d,
  onEnterTerraConaBuilding,
}: CityBlueprintModalProps) {
  const { t } = useLocale();
  const place = slug ? terraConaBlueprintPlaceBySlug(slug) : null;
  const title = place ? `${place.name} — ${place.realmName}` : t('editors.atlas.cityPlan2d');

  return (
    <Dialog open={Boolean(slug)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        data-city-blueprint-modal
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
                    onClose();
                    onCenterIn3d(slug);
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
