/**
 * TerraConaAssetLibraryPanel — 54-asset Meshopt prefab placement library inside the
 * Werkzeuge drawer with search, role/style filters, WebP thumbnails, and full DE/EN i18n.
 * Location: src/app/world/atlas/building-inspector/TerraConaAssetLibraryPanel.tsx
 */
import { useId, useMemo, useState } from 'react';
import { Buildings, MagnifyingGlass, Plus, X } from '@phosphor-icons/react';
import { Button } from '../../../../shared/ui/button';
import { Input } from '../../../../shared/ui/input';
import { Label } from '../../../../shared/ui/label';
import {
  TERRA_CONA_ASSET_CATALOG,
  type TerraConaAssetDef,
  type TerraConaAssetStyleGroup,
} from '../../../../domains/world/terra-cona';
import { useLocale } from '../../../../lib/i18n';
import {
  TERRA_CONA_STYLE_GROUPS,
  formatTerraConaAssetLabel,
  getAssetRoleLabel,
  getStyleGroupLabel,
} from './building-inspector-meta';

export type TerraConaAssetLibraryPanelProps = {
  readonly placingAssetId: string | null;
  readonly onSelectAssetToPlace: (assetId: string | null) => void;
};

export function TerraConaAssetLibraryPanel({
  placingAssetId,
  onSelectAssetToPlace,
}: TerraConaAssetLibraryPanelProps) {
  const { t, locale } = useLocale();
  const searchId = useId();
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | TerraConaAssetDef['role']>('all');
  const [styleFilter, setStyleFilter] = useState<'all' | TerraConaAssetStyleGroup>('all');
  const [failedThumbIds, setFailedThumbIds] = useState<ReadonlySet<string>>(() => new Set());

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TERRA_CONA_ASSET_CATALOG.filter((def) => {
      if (roleFilter !== 'all' && def.role !== roleFilter) return false;
      if (styleFilter !== 'all' && def.styleGroup !== styleFilter) return false;
      if (!q) return true;
      return (
        def.id.toLowerCase().includes(q) ||
        def.pack.toLowerCase().includes(q) ||
        def.labelDe.toLowerCase().includes(q) ||
        def.styleGroup.toLowerCase().includes(q) ||
        getStyleGroupLabel(def.styleGroup, locale).toLowerCase().includes(q) ||
        getAssetRoleLabel(def.role, locale).toLowerCase().includes(q)
      );
    });
  }, [query, roleFilter, styleFilter, locale]);

  const hasActiveFilter = query.trim().length > 0 || roleFilter !== 'all' || styleFilter !== 'all';
  const resetFilters = () => {
    setQuery('');
    setRoleFilter('all');
    setStyleFilter('all');
  };
  const markThumbFailed = (id: string) => {
    setFailedThumbIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };
  const countLabel =
    filtered.length === TERRA_CONA_ASSET_CATALOG.length
      ? `${TERRA_CONA_ASSET_CATALOG.length} Assets`
      : `${filtered.length}/${TERRA_CONA_ASSET_CATALOG.length} Assets`;

  return (
    <div
      className="space-y-2 rounded-lg border border-border bg-background/60 p-2.5"
      data-terra-cona-asset-library
      role="region"
      aria-label={t('editors.atlas.library.ariaLabel')}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5 text-xs font-bold text-foreground">
            <Buildings className="size-4 shrink-0 text-primary" weight="regular" aria-hidden />
            <span className="truncate">{t('editors.atlas.library.title')} ({countLabel})</span>
          </span>
          <p className="text-[10px] text-muted-foreground">{t('editors.atlas.library.subtitle')}</p>
        </div>
        {placingAssetId ? (
          <Button type="button" variant="ghost" size="sm" className="min-h-11 shrink-0 px-3 text-xs" onClick={() => onSelectAssetToPlace(null)}>
            {t('editors.atlas.inspector.cancel')}
          </Button>
        ) : hasActiveFilter ? (
          <Button type="button" variant="ghost" size="sm" className="min-h-11 shrink-0 px-2.5 text-[11px]" onClick={resetFilters}>
            {t('editors.atlas.library.reset')}
          </Button>
        ) : null}
      </div>

      <div className="relative">
        <Label htmlFor={searchId} className="sr-only">{t('editors.atlas.library.searchLabel')}</Label>
        <MagnifyingGlass className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" weight="regular" aria-hidden />
        <Input
          id={searchId}
          data-terra-cona-asset-search
          value={query}
          onChange={(ev) => setQuery(ev.target.value)}
          placeholder={t('editors.atlas.library.searchPlaceholder')}
          className={`min-h-11 pl-8 text-xs ${query ? 'pr-11' : ''}`}
        />
        {query ? (
          <button
            type="button"
            aria-label={t('editors.atlas.library.clearSearch')}
            onClick={() => setQuery('')}
            className="absolute right-0 top-0 flex min-h-11 min-w-11 items-center justify-center rounded-md text-muted-foreground hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <X className="size-3.5" weight="regular" aria-hidden />
          </button>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-1" role="group" aria-label={t('editors.atlas.library.ariaLabel')}>
        {([
          ['all', t('editors.atlas.library.all')],
          ['fabric', t('editors.atlas.library.fabric')],
          ['landmark', t('editors.atlas.library.landmark')],
          ['infra', t('editors.atlas.library.infra')],
        ] as const).map(([role, text]) => (
          <Button
            key={role}
            type="button"
            variant={roleFilter === role ? 'default' : 'outline'}
            size="sm"
            aria-pressed={roleFilter === role}
            data-terra-cona-role-filter={role}
            className="min-h-11 px-2.5 text-[11px]"
            onClick={() => setRoleFilter(role)}
          >
            {text}
          </Button>
        ))}
      </div>

      <div className="flex gap-1 overflow-x-auto pb-1" role="group" aria-label={t('editors.atlas.library.allStyles')}>
        {TERRA_CONA_STYLE_GROUPS.map((group) => {
          const active = styleFilter === group;
          const label = group === 'all' ? t('editors.atlas.library.allStyles') : getStyleGroupLabel(group, locale);
          return (
            <button
              key={group}
              type="button"
              aria-pressed={active}
              data-terra-cona-style-filter={group}
              onClick={() => setStyleFilter(group)}
              className={`min-h-11 shrink-0 rounded-md border px-2.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                active
                  ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                  : 'border-border bg-card/60 text-foreground hover:border-accent hover:text-accent'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {placingAssetId ? (
        <p role="status" aria-live="polite" className="rounded border border-primary/50 bg-primary/10 px-2 py-1 text-[11px] font-semibold text-primary" data-terra-cona-placing-banner>
          {t('editors.atlas.library.placingBanner', { label: formatTerraConaAssetLabel(placingAssetId) })}
        </p>
      ) : null}

      {filtered.length === 0 ? (
        <div className="space-y-2 rounded-md border border-dashed border-border bg-card/40 p-3 text-center">
          <p className="text-[11px] text-muted-foreground">{t('editors.atlas.library.empty')}</p>
          {hasActiveFilter ? (
            <Button type="button" variant="outline" size="sm" className="min-h-11 px-3 text-xs" onClick={resetFilters}>
              {t('editors.atlas.library.resetFilters')}
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="grid max-h-80 grid-cols-2 gap-1.5 overflow-y-auto pr-1" data-terra-cona-asset-grid>
          {filtered.map((def) => {
            const active = placingAssetId === def.id;
            const thumbFailed = failedThumbIds.has(def.id);
            const styleLabel = getStyleGroupLabel(def.styleGroup, locale);
            const roleLabel = getAssetRoleLabel(def.role, locale);
            return (
              <button
                key={def.id}
                type="button"
                data-terra-cona-place-asset={def.id}
                aria-pressed={active}
                title={`${def.labelDe} · ${styleLabel} · ${roleLabel}`}
                onClick={() => onSelectAssetToPlace(active ? null : def.id)}
                className={`group flex min-h-11 min-w-0 flex-col overflow-hidden rounded-md border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  active ? 'border-primary bg-primary/15 text-foreground ring-1 ring-primary' : 'border-border bg-card/80 text-foreground hover:border-accent'
                }`}
              >
                <div className="relative aspect-square w-full overflow-hidden bg-[#1E293B]">
                  {thumbFailed ? (
                    <div aria-hidden className="flex h-full w-full items-center justify-center bg-secondary text-muted-foreground">
                      <Buildings className="size-8" weight="regular" />
                    </div>
                  ) : (
                    <img src={def.thumbnailUrl} alt={def.labelDe} width={192} height={192} loading="lazy" decoding="async" onError={() => markThumbFailed(def.id)} className="h-full w-full object-cover" />
                  )}
                  <span className={`absolute left-1 top-1 rounded px-1.5 py-0.5 text-[10px] font-bold leading-none ${active ? 'bg-primary text-primary-foreground' : 'bg-background/85 text-foreground'}`}>
                    {roleLabel}
                  </span>
                  <span aria-hidden className={`absolute bottom-1 right-1 flex size-5 items-center justify-center rounded-full border ${active ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background/85 text-foreground group-hover:border-accent group-hover:text-accent'}`}>
                    <Plus className="size-3" weight="regular" />
                  </span>
                </div>
                <div className="min-w-0 flex-1 space-y-0.5 p-1.5">
                  <span className="line-clamp-2 block text-[11px] font-semibold leading-tight group-hover:text-accent">{def.labelDe}</span>
                  <span className="block truncate text-[10px] text-muted-foreground">{styleLabel}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
