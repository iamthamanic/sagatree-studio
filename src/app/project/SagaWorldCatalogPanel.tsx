/**
 * SagaWorldCatalogPanel — Welt maps / locations / lore bindings (#618).
 * Location: src/app/project/SagaWorldCatalogPanel.tsx
 *
 * Fills Phase-1 Look-only Welt shell with seeded Dornhain catalog rows.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  CircleNotch,
  MapTrifold,
  MapPin,
  BookOpen
} from '@phosphor-icons/react';
import {
  hasSagaPermission,
  type SagaRevealStatus,
} from '../../domains/saga/permissions';
import {
  sagaPermissionService,
  type SagaAssetBindingVm,
  type SagaMyPermissionsVm,
} from '../../infrastructure/project/saga-permission-service';
import { useLocale } from '../../lib/i18n';
import { SagaBindingRevealControl } from './SagaBindingRevealControl';

export type SagaWorldCatalogPanelProps = {
  sagaPublicId: string;
};

function revealLabelKey(reveal: SagaRevealStatus) {
  switch (reveal) {
    case 'gm_only':
      return 'sagaSession.project.reveal.gmOnly' as const;
    case 'party':
      return 'sagaSession.project.reveal.party' as const;
    case 'unlisted':
      return 'sagaSession.project.reveal.unlisted' as const;
  }
}

function BindingGroup(props: {
  title: string;
  icon: ReactNode;
  rows: SagaAssetBindingVm[];
  projectId: string | null;
  canReveal: boolean;
  empty: string;
  testId: string;
}) {
  const { t } = useLocale();
  return (
    <section className="space-y-2" data-saga-world-group={props.testId}>
      <div className="flex items-center gap-2">
        {props.icon}
        <h3 className="text-sm font-semibold text-foreground">{props.title}</h3>
      </div>
      {props.rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{props.empty}</p>
      ) : (
        <ul className="space-y-2">
          {props.rows.map((b) => (
            <li
              key={b.id}
              className="flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">
                  {b.label || b.assetId}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t(revealLabelKey(b.reveal))}
                  {b.worldPlaceId ? ` · ${t('sagaSession.project.worldCatalog.placeLinked')}` : ''}
                </p>
                {b.worldPlaceId ? (
                  <p
                    className="truncate font-mono text-[10px] text-muted-foreground"
                    data-saga-binding-world-place={b.worldPlaceId}
                    title={b.worldPlaceId}
                  >
                    {t('sagaSession.project.worldCatalog.placeShort', { id: b.worldPlaceId.slice(0, 8) })}
                  </p>
                ) : null}
              </div>
              {props.canReveal && props.projectId ? (
                <SagaBindingRevealControl
                  projectId={props.projectId}
                  bindingId={b.id}
                  reveal={b.reveal}
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function SagaWorldCatalogPanel({ sagaPublicId }: SagaWorldCatalogPanelProps) {
  const { t } = useLocale();
  const tRef = useRef(t);
  tRef.current = t;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [perms, setPerms] = useState<SagaMyPermissionsVm | null>(null);
  const [maps, setMaps] = useState<SagaAssetBindingVm[]>([]);
  const [locations, setLocations] = useState<SagaAssetBindingVm[]>([]);
  const [lore, setLore] = useState<SagaAssetBindingVm[]>([]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        // Prefer permission RPC for projectId — avoids client projects SELECT RLS gaps
        // that still allow DEFINER catalog/lore RPCs (verify-ui Local Admin path).
        const my = await sagaPermissionService.getMyPermissions(sagaPublicId);
        if (cancelled) return;
        setProjectId(my.projectId);
        setPerms(my);
        try {
          const [mapRows, locRows, loreRows] = await Promise.all([
            sagaPermissionService.listBindings(sagaPublicId, 'map'),
            sagaPermissionService.listBindings(sagaPublicId, 'location'),
            sagaPermissionService.listBindings(sagaPublicId, 'lore'),
          ]);
          if (cancelled) return;
          setMaps(mapRows);
          setLocations(locRows);
          setLore(loreRows);
          setError(null);
        } catch (bindErr) {
          if (cancelled) return;
          setMaps([]);
          setLocations([]);
          setLore([]);
          setError(
            bindErr instanceof Error
              ? bindErr.message
              : tRef.current('sagaSession.project.worldCatalog.bindingsLoadFailed'),
          );
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : tRef.current('sagaSession.project.worldCatalog.loadFailed'));
          setPerms(null);
          setProjectId(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sagaPublicId]);

  const canReveal =
    Boolean(perms?.isGm)
    || hasSagaPermission(perms?.keys, 'saga.secrets.reveal');

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground" data-saga-world-loading>
        <CircleNotch className="size-4 animate-spin" aria-hidden />
        {t('sagaSession.project.worldCatalog.loading')}
      </div>
    );
  }

  if (!perms && error) {
    return (
      <p className="text-sm text-destructive" role="alert" data-saga-world-error>
        {error}
      </p>
    );
  }

  return (
    <div className="space-y-6" data-saga-world-catalog>
      <p className="text-sm text-muted-foreground">
        {t('sagaSession.project.worldCatalog.description')}
      </p>
      {error ? (
        <p className="text-sm text-destructive" role="alert" data-saga-world-error>
          {error}
        </p>
      ) : null}
      <BindingGroup
        title={t('sagaSession.project.worldCatalog.mapsTitle')}
        icon={<MapTrifold className="size-4 text-muted-foreground" aria-hidden />}
        rows={maps}
        projectId={projectId}
        canReveal={canReveal}
        empty={t('sagaSession.project.worldCatalog.mapsEmpty')}
        testId="maps"
      />
      <BindingGroup
        title={t('sagaSession.project.worldCatalog.locationsTitle')}
        icon={<MapPin className="size-4 text-muted-foreground" aria-hidden />}
        rows={locations}
        projectId={projectId}
        canReveal={canReveal}
        empty={t('sagaSession.project.worldCatalog.locationsEmpty')}
        testId="locations"
      />
      <BindingGroup
        title={t('sagaSession.project.worldCatalog.loreTitle')}
        icon={<BookOpen className="size-4 text-muted-foreground" aria-hidden />}
        rows={lore}
        projectId={projectId}
        canReveal={canReveal}
        empty={t('sagaSession.project.worldCatalog.loreEmpty')}
        testId="lore"
      />
    </div>
  );
}
