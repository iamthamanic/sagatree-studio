/**
 * WorldAtlasWorkbenchSidebars — empty/legacy states, status banners, and responsive
 * sidebars extracted from WorldAtlasWorkbench.tsx.
 * Location: src/app/world/atlas/WorldAtlasWorkbenchSidebars.tsx
 */
import type { ReactNode } from 'react';
import { CaretRight, CircleNotch } from '@phosphor-icons/react';
import type {
  AtlasMapLoadSession,
  WorldAtlasMapSummary,
} from '../../../domains/world/atlas';
import { HIERARCHY_NAV_BACK_DE, LOD_TRANSITION_BUSY_DE } from '../../../domains/world/atlas';
import type { WorldPlaceVm } from '../../../domains/world/places';
import { API_AUTH_REQUIRED_DE } from '../../../lib/authenticatedUser';
import { isHostLibraryEnabled } from '../../../infrastructure/host/host-library-http';
import { Button } from '../../../shared/ui/button';
import { useLocale } from '../../../lib/i18n';
import { WorldMapEditorScreen } from '../map';
import { WorldPlacesPanel } from '../places/WorldPlacesPanel';

export function WorldAtlasStatusBanners({
  error,
  loading,
  onReloadList,
  breadcrumb,
  onOpenAncestor,
  onHierarchyBack,
  effectiveHierarchyLodBand,
  lodSession,
  hierarchyNavNotice,
}: {
  readonly error: string | null;
  readonly loading: boolean;
  readonly onReloadList: () => void;
  readonly breadcrumb: readonly WorldAtlasMapSummary[];
  readonly onOpenAncestor: (mapId: string) => void;
  readonly onHierarchyBack: () => void;
  readonly effectiveHierarchyLodBand: string;
  readonly lodSession: AtlasMapLoadSession;
  readonly hierarchyNavNotice: string | null;
}) {
  const { t } = useLocale();
  return (
    <>
      {error ? (
        <div
          className="space-y-2 rounded-lg border border-destructive bg-destructive/10 p-3"
          role="alert"
        >
          <p className="text-sm text-destructive">{error}</p>
          {!isHostLibraryEnabled() &&
          (error === API_AUTH_REQUIRED_DE || error.includes('API-Anmeldung')) ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              data-atlas-api-reconnect
              disabled={loading}
              onClick={onReloadList}
            >
              {loading ? <CircleNotch className="size-4 animate-spin" aria-hidden /> : null}
              API verbinden
            </Button>
          ) : null}
        </div>
      ) : null}

      {breadcrumb.length > 1 ? (
        <nav
          className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground"
          aria-label="Kartennavigation"
          data-world-atlas-breadcrumb
        >
          {breadcrumb.map((crumb, index) => (
            <span key={crumb.id} className="inline-flex items-center gap-1">
              {index > 0 ? <CaretRight className="size-3.5 shrink-0" aria-hidden /> : null}
              <button
                type="button"
                className="min-h-11 rounded px-1 text-foreground underline-offset-2 hover:underline"
                onClick={() => onOpenAncestor(crumb.id)}
              >
                {crumb.title}
              </button>
            </span>
          ))}
          <button
            type="button"
            className="ml-2 min-h-11 rounded border border-border px-2 text-foreground hover:border-accent"
            onClick={onHierarchyBack}
            data-world-atlas-hierarchy-back
            aria-label={HIERARCHY_NAV_BACK_DE}
          >
            {HIERARCHY_NAV_BACK_DE}
          </button>
        </nav>
      ) : null}
      <span className="sr-only" data-world-atlas-lod-band={effectiveHierarchyLodBand}>
        {effectiveHierarchyLodBand}
      </span>
      {lodSession.phase === 'loading' || lodSession.phase === 'transitioning' ? (
        <p className="text-sm text-muted-foreground" data-world-atlas-lod-transition role="status">
          {LOD_TRANSITION_BUSY_DE}
        </p>
      ) : null}
      {lodSession.phase === 'error' && lodSession.errorDe ? (
        <p className="text-sm text-destructive" data-world-atlas-lod-error role="alert">
          {lodSession.errorDe}
        </p>
      ) : null}
      {hierarchyNavNotice ? (
        <p className="text-sm text-muted-foreground" data-world-atlas-hierarchy-notice role="status">
          {hierarchyNavNotice === 'Keine Elternkarte.'
            ? t('editors.atlas.noParentMap')
            : hierarchyNavNotice}
        </p>
      ) : null}
    </>
  );
}

export function WorldAtlasLegacyTilesPane({
  worldProfileId,
  editingAllowed,
}: {
  readonly worldProfileId: string;
  readonly editingAllowed: boolean;
}) {
  const { t } = useLocale();
  return (
    <div className="flex h-full min-h-0 flex-col gap-2" data-world-atlas-legacy-tiles>
      <p className="text-sm text-muted-foreground">
        {t('editors.atlas.legacyTilesHint')}
      </p>
      <div className="min-h-0 flex-1 overflow-auto">
        {editingAllowed ? (
          <WorldMapEditorScreen worldProfileId={worldProfileId} embedded />
        ) : (
          <p className="text-sm text-muted-foreground">
            {t('editors.atlas.legacyTilesEditorOnly')}
          </p>
        )}
      </div>
    </div>
  );
}

export function WorldAtlasEmptyState({
  hasMap,
  isScopeSynced,
  effectivePlayerView,
  loading,
  canEdit,
  onExitPlayerPreview,
}: {
  readonly hasMap: boolean;
  readonly isScopeSynced: boolean;
  readonly effectivePlayerView: boolean;
  readonly loading: boolean;
  readonly canEdit: boolean;
  readonly onExitPlayerPreview: () => void;
}) {
  const { t } = useLocale();
  return (
    <div className="flex h-full min-h-[24rem] flex-col items-center justify-center gap-3 px-4 text-center text-sm text-muted-foreground">
      {hasMap && !isScopeSynced ? (
        <p role="status">{t('editors.atlas.viewUpdating')}</p>
      ) : effectivePlayerView && !hasMap && !loading ? (
        <>
          <p role="status" className="font-medium text-foreground">
            {t('editors.atlas.noSharedMap')}
          </p>
          <p className="max-w-md text-xs text-muted-foreground">
            {t('editors.atlas.noSharedMapHint')}
          </p>
          {canEdit ? (
            <Button type="button" className="min-h-11" onClick={onExitPlayerPreview}>
              {t('editors.atlas.backToGm')}
            </Button>
          ) : null}
        </>
      ) : (
        <p>{t('editors.atlas.noMapSelected')}</p>
      )}
    </div>
  );
}

export function WorldAtlasWorkbenchSidebars({
  worldProfileId,
  editingAllowed,
  effectivePlayerView,
  sagaPublicId,
  activeMapId,
  protoExact,
  showUnified,
  hierarchyList,
  metaPanel,
  onOpenMap,
  onCreateDetailMap,
  onCreatedNode,
}: {
  readonly worldProfileId: string;
  readonly editingAllowed: boolean;
  readonly effectivePlayerView: boolean;
  readonly sagaPublicId: string | null;
  readonly activeMapId: string | null;
  readonly protoExact: boolean;
  readonly showUnified: boolean;
  readonly hierarchyList: ReactNode;
  readonly metaPanel: ReactNode;
  readonly onOpenMap: (mapId: string) => void;
  readonly onCreateDetailMap?: (place: WorldPlaceVm) => Promise<void>;
  readonly onCreatedNode: (info: { readonly targetMapId?: string | null }) => void;
}) {
  return (
    <>
      <aside
        className={`min-h-0 space-y-4 overflow-auto rounded-lg border border-border p-3 ${
          protoExact
            ? 'hidden'
            : showUnified
              ? 'hidden @[64rem]:block'
              : 'hidden @[48rem]:block'
        }`}
      >
        {!showUnified ? (
          <>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Gespeicherte Karten
            </p>
            {hierarchyList}
          </>
        ) : null}
        <WorldPlacesPanel
          worldProfileId={worldProfileId}
          canEdit={editingAllowed}
          playerView={effectivePlayerView}
          sagaPublicId={sagaPublicId}
          activeMapId={activeMapId}
          onOpenMap={onOpenMap}
          onCreateDetailMap={onCreateDetailMap}
          onCreatedNode={onCreatedNode}
        />
        {metaPanel}
      </aside>
    </>
  );
}

export function WorldAtlasTabletSidebar({
  worldProfileId,
  editingAllowed,
  effectivePlayerView,
  sagaPublicId,
  activeMapId,
  hierarchyList,
  onOpenMap,
  onCreateDetailMap,
  onCreatedNode,
}: {
  readonly worldProfileId: string;
  readonly editingAllowed: boolean;
  readonly effectivePlayerView: boolean;
  readonly sagaPublicId: string | null;
  readonly activeMapId: string | null;
  readonly hierarchyList: ReactNode;
  readonly onOpenMap: (mapId: string) => void;
  readonly onCreateDetailMap?: (place: WorldPlaceVm) => Promise<void>;
  readonly onCreatedNode: (info: { readonly targetMapId?: string | null }) => void;
}) {
  return (
    <aside className="hidden rounded-lg border border-border p-2 @[48rem]:block @[64rem]:hidden">
      <p className="mb-2 px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Gespeicherte Karten
      </p>
      <p className="mb-2 px-2 text-[11px] text-muted-foreground">
        Persistierte DB-Karten (Demo-Eldoria ist nicht kanonisch).
      </p>
      {hierarchyList}
      <div className="mt-3 border-t border-border pt-2">
        <WorldPlacesPanel
          worldProfileId={worldProfileId}
          canEdit={editingAllowed}
          playerView={effectivePlayerView}
          sagaPublicId={sagaPublicId}
          activeMapId={activeMapId}
          onOpenMap={onOpenMap}
          onCreateDetailMap={onCreateDetailMap}
          onCreatedNode={onCreatedNode}
        />
      </div>
    </aside>
  );
}
