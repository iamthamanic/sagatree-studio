/**
 * WorldAtlasWorkbenchChrome — Header bar, floating prototype actions, and metadata
 * side panel extracted from WorldAtlasWorkbench.tsx.
 */
import type { ReactNode, RefObject } from 'react';
import {
  ArrowCounterClockwise,
  CircleNotch,
  DownloadSimple,
  Eye,
  EyeSlash,
  FloppyDisk,
  MapTrifold as MapIcon,
  Plus,
  UploadSimple,
  Users,
} from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import { useLocale } from '../../../lib/i18n';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '../../../shared/ui/sheet';
import {
  atlasPersistStatusLabelDe,
  type AtlasPersistStatus,
  type WorldAtlasMapVm,
} from '../../../domains/world/atlas';
import { worldAtlasService } from '../../../infrastructure/world/world-atlas-service';

export function WorldAtlasProtoActions(props: {
  readonly showPlayerPreviewToggle: boolean;
  readonly gmPlayerPreview: boolean;
  readonly onToggleGmPlayerPreview: () => void;
  readonly editingAllowed: boolean;
  readonly effectivePlayerView: boolean;
  readonly activePresence: readonly { readonly displayName: string }[];
  readonly goldenRootEligible: boolean;
  readonly saving: boolean;
  readonly hasMap: boolean;
  readonly onOpenGoldenReset: () => void;
  readonly showProtoSave: boolean;
  readonly onExplicitSave: () => void;
}) {
  const { t } = useLocale();
  return (
    <>
      {props.showPlayerPreviewToggle ? (
        <Button
          type="button"
          variant="outline"
          className="pointer-events-auto min-h-11 shadow-lg"
          data-atlas-view-toggle
          aria-pressed={props.gmPlayerPreview}
          aria-label={
            props.gmPlayerPreview ? t('editors.atlas.switchToGm') : t('editors.atlas.switchToPlayer')
          }
          title={props.gmPlayerPreview ? t('editors.atlas.switchToGm') : t('editors.atlas.switchToPlayer')}
          onClick={props.onToggleGmPlayerPreview}
        >
          {props.gmPlayerPreview ? (
            <EyeSlash className="size-4" aria-hidden />
          ) : (
            <Eye className="size-4" aria-hidden />
          )}
          {props.gmPlayerPreview ? t('editors.atlas.playerView') : t('editors.atlas.gmView')}
        </Button>
      ) : null}
      {props.editingAllowed && !props.effectivePlayerView && props.activePresence.length > 1 ? (
        <span
          data-atlas-collab-presence
          className="pointer-events-auto inline-flex min-h-11 items-center gap-1.5 rounded-full border border-primary/60 bg-card/95 px-3 text-xs font-semibold text-primary shadow-lg backdrop-blur-md"
          role="status"
          aria-live="polite"
          aria-label={t('editors.atlas.activeEditorsLabel', { count: props.activePresence.length, names: props.activePresence.map((p) => p.displayName).join(', ') })}
        >
          <Users className="size-4 shrink-0" aria-hidden />
          {t('editors.atlas.activeEditors', { count: props.activePresence.length })}
        </span>
      ) : null}
      {props.editingAllowed && props.goldenRootEligible ? (
        <Button
          type="button"
          variant="outline"
          className="pointer-events-auto min-h-11 shadow-lg"
          data-atlas-golden-reset-open
          disabled={props.saving || !props.hasMap}
          onClick={props.onOpenGoldenReset}
        >
          <ArrowCounterClockwise className="size-4" aria-hidden />
          Golden
        </Button>
      ) : null}
      {props.showProtoSave ? (
        <Button
          type="button"
          className="pointer-events-auto min-h-11 shadow-lg"
          data-atlas-explicit-save
          disabled={props.saving}
          onClick={props.onExplicitSave}
        >
          {props.saving ? (
            <CircleNotch className="size-4 animate-spin" aria-hidden />
          ) : (
            <FloppyDisk className="size-4" aria-hidden />
          )}
          {t('editors.atlas.save')}
        </Button>
      ) : null}
    </>
  );
}

export function WorldAtlasMetaPanel(props: {
  readonly map: WorldAtlasMapVm | null;
  readonly editingAllowed: boolean;
  readonly saving: boolean;
  readonly childTitle: string;
  readonly onChildTitleChange: (next: string) => void;
  readonly onCreateChildMap: () => void;
  readonly fileRef: RefObject<HTMLInputElement | null>;
  readonly onImportAzgaarMap: (file: File) => void;
}) {
  const { t } = useLocale();
  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Eigenschaften
        </p>
        {props.map ? (
          <dl className="mt-2 space-y-1 text-sm">
            <div>
              <dt className="text-muted-foreground">{t('editors.atlas.metaTitle')}</dt>
              <dd className="font-medium">{props.map.title}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t('editors.atlas.metaType')}</dt>
              <dd>{props.map.kind}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Revision</dt>
              <dd>{props.map.revision}</dd>
            </div>
          </dl>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">{t('editors.atlas.noSelection')}</p>
        )}
      </div>

      {props.editingAllowed ? (
        <div className="space-y-2 border-t border-border pt-3">
          <Label htmlFor="atlas-child-title">{t('editors.atlas.createDetailMap')}</Label>
          <Input
            id="atlas-child-title"
            className="min-h-11"
            value={props.childTitle}
            onChange={(e) => props.onChildTitleChange(e.target.value)}
          />
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full"
            disabled={props.saving || !props.map}
            onClick={props.onCreateChildMap}
          >
            <Plus className="size-4" aria-hidden />
            {t('editors.atlas.linkDetailMap')}
          </Button>
        </div>
      ) : null}

      {props.editingAllowed ? (
        <div className="space-y-2 border-t border-border pt-3">
          <p className="text-sm font-medium">Azgaar Fantasy Map</p>
          <p className="text-xs text-muted-foreground">
            Speichert die native <code>.map</code>-Datei in Storage. Zum Weiterbearbeiten
            herunterladen und erneut importieren.
          </p>
          <input
            ref={props.fileRef}
            type="file"
            accept=".map,.zip,application/octet-stream"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) props.onImportAzgaarMap(file);
            }}
          />
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full"
            disabled={props.saving || !props.map}
            onClick={() => props.fileRef.current?.click()}
          >
            <UploadSimple className="size-4" aria-hidden />
            .map importieren
          </Button>
          {props.map?.azgaarMapStoragePath ? (
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 w-full"
              onClick={() => {
                void worldAtlasService
                  .createSignedUrl(props.map!.azgaarMapStoragePath!)
                  .then((url) => {
                    window.open(url, '_blank', 'noopener,noreferrer');
                  })
                  .catch((err: unknown) => {
                    console.error(err);
                  });
              }}
            >
              <DownloadSimple className="size-4" aria-hidden />
              .map herunterladen
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function WorldAtlasHierarchyList(props: {
  readonly summaries: readonly {
    readonly id: string;
    readonly title: string;
    readonly kind: string;
    readonly parentMapId: string | null;
  }[];
  readonly activeMapId: string | null;
  readonly breadcrumb: readonly { readonly id: string }[];
  readonly onOpenMap: (mapId: string, mode: 'ancestor' | 'child' | 'raw') => void;
}) {
  return (
    <ul className="space-y-1" data-world-atlas-hierarchy>
      {props.summaries.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            className={`flex min-h-11 w-full items-center rounded-md px-3 text-left text-sm ${
              item.id === props.activeMapId
                ? 'bg-primary text-primary-foreground'
                : 'hover:bg-muted'
            }`}
            onClick={() => {
              const crumb = props.breadcrumb.some((c) => c.id === item.id);
              const isDirect = !!props.activeMapId && item.parentMapId === props.activeMapId;
              props.onOpenMap(item.id, crumb ? 'ancestor' : isDirect ? 'child' : 'raw');
            }}
          >
            <span className="truncate">{item.title}</span>
            <span className="ml-auto shrink-0 text-xs opacity-70">{item.kind}</span>
          </button>
        </li>
      ))}
      {props.summaries.length === 0 && (
        <li className="px-3 py-2 text-sm text-muted-foreground">Noch keine Karten.</li>
      )}
    </ul>
  );
}

export function WorldAtlasWorkbenchHeader(props: {
  readonly protoExact: boolean;
  readonly atlasBooting: boolean;
  readonly onBack?: () => void;
  readonly mapTitle: string;
  readonly persistStatus: AtlasPersistStatus;
  readonly showUnified: boolean;
  readonly hierarchyOpen: boolean;
  readonly onHierarchyOpenChange: (open: boolean) => void;
  readonly hierarchyList: ReactNode;
  readonly toolsOpen: boolean;
  readonly onToolsOpenChange: (open: boolean) => void;
  readonly metaPanel: ReactNode;
  readonly editingAllowed: boolean;
  readonly effectivePlayerView: boolean;
  readonly activePresence: readonly { readonly displayName: string }[];
  readonly showPlayerPreviewToggle: boolean;
  readonly gmPlayerPreview: boolean;
  readonly onToggleGmPlayerPreview: () => void;
  readonly hasMap: boolean;
  readonly goldenRootEligible: boolean;
  readonly saving: boolean;
  readonly dirtyCanvas: boolean;
  readonly onOpenGoldenReset: () => void;
  readonly onSaveCanvas: () => void;
}) {
  const { t } = useLocale();
  return (
    <header
      className={`flex flex-wrap items-center gap-2 px-[max(0px,env(safe-area-inset-left))] pr-[max(0px,env(safe-area-inset-right))] ${
        props.protoExact ? 'pb-2' : 'border-b border-border pb-3'
      }`}
      data-atlas-prototype-bar
    >
      {props.onBack ? (
        <Button type="button" variant="outline" className="min-h-11" onClick={props.onBack}>
          {t('editors.atlas.back')}
        </Button>
      ) : null}
      {!props.protoExact && !props.atlasBooting ? (
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-bold leading-tight text-foreground">
            {props.mapTitle}
          </h1>
          <p
            className="truncate text-xs text-muted-foreground"
            data-atlas-persist-status={props.persistStatus}
          >
            {atlasPersistStatusLabelDe(props.persistStatus)}
          </p>
        </div>
      ) : null}
      {!props.showUnified && !props.atlasBooting ? (
        <Sheet open={props.hierarchyOpen} onOpenChange={props.onHierarchyOpenChange}>
          <SheetTrigger asChild>
            <Button type="button" variant="outline" className="min-h-11 @[48rem]:hidden">
              <MapIcon className="size-4" aria-hidden />
              Karten
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-[min(100%,20rem)]">
            <SheetHeader>
              <SheetTitle>Kartenhierarchie</SheetTitle>
            </SheetHeader>
            <div className="mt-4">{props.hierarchyList}</div>
          </SheetContent>
        </Sheet>
      ) : null}
      {props.showUnified && !props.protoExact ? (
        <Sheet open={props.toolsOpen} onOpenChange={props.onToolsOpenChange}>
          <SheetTrigger asChild>
            <Button type="button" variant="outline" className="min-h-11 @[64rem]:hidden">
              Meta
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="w-[min(100%,20rem)]">
            <SheetHeader>
              <SheetTitle>Atlas</SheetTitle>
            </SheetHeader>
            <div className="mt-4">{props.metaPanel}</div>
          </SheetContent>
        </Sheet>
      ) : null}
      {props.editingAllowed && !props.effectivePlayerView && props.activePresence.length > 1 ? (
        <span
          data-atlas-collab-presence
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-primary/50 bg-primary/15 px-2.5 text-xs font-semibold text-primary"
          title={t('editors.atlas.activeEditorsTitle', { names: props.activePresence.map((p) => p.displayName).join(', ') })}
          role="status"
        >
          <Users className="size-3.5" aria-hidden />
          {t('editors.atlas.activeGms', { count: props.activePresence.length })}
        </span>
      ) : null}
      {props.showPlayerPreviewToggle ? (
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          data-atlas-view-toggle
          aria-pressed={props.gmPlayerPreview}
          aria-label={
            props.gmPlayerPreview ? t('editors.atlas.switchToGm') : t('editors.atlas.switchToPlayer')
          }
          title={props.gmPlayerPreview ? t('editors.atlas.switchToGm') : t('editors.atlas.switchToPlayer')}
          onClick={props.onToggleGmPlayerPreview}
        >
          {props.gmPlayerPreview ? (
            <EyeSlash className="size-4" aria-hidden />
          ) : (
            <Eye className="size-4" aria-hidden />
          )}
          {props.gmPlayerPreview ? t('editors.atlas.playerView') : t('editors.atlas.gmView')}
        </Button>
      ) : null}
      {props.editingAllowed && props.hasMap && props.showUnified && props.goldenRootEligible ? (
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          data-atlas-golden-reset-open
          disabled={props.saving}
          onClick={props.onOpenGoldenReset}
        >
          <ArrowCounterClockwise className="size-4" aria-hidden />
          Golden
        </Button>
      ) : null}
      {props.editingAllowed && props.hasMap && props.showUnified && !props.protoExact ? (
        <Button
          type="button"
          className="min-h-11"
          disabled={props.saving || !props.dirtyCanvas}
          onClick={props.onSaveCanvas}
        >
          {props.saving ? (
            <CircleNotch className="size-4 animate-spin" aria-hidden />
          ) : (
            <FloppyDisk className="size-4" aria-hidden />
          )}
          {t('editors.atlas.save')}
        </Button>
      ) : null}
      {props.editingAllowed &&
      props.hasMap &&
      props.showUnified &&
      props.protoExact &&
      props.dirtyCanvas &&
      props.persistStatus !== 'conflict' ? (
        <Button
          type="button"
          className="min-h-11"
          data-atlas-explicit-save
          disabled={props.saving}
          onClick={props.onSaveCanvas}
        >
          {props.saving ? (
            <CircleNotch className="size-4 animate-spin" aria-hidden />
          ) : (
            <FloppyDisk className="size-4" aria-hidden />
          )}
          {t('editors.atlas.save')}
        </Button>
      ) : null}
    </header>
  );
}
