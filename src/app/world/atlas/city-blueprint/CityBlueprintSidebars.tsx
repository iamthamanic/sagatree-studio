/**
 * CityBlueprintSidebars — Left (summary, Orte im Reich 1+3+5, layers) and Right
 * (inspector, interior link, landmark legend) panels extracted from CityBlueprintPanel.tsx.
 * Location: src/app/world/atlas/city-blueprint/CityBlueprintSidebars.tsx
 */
import { Compass, Trash } from '@phosphor-icons/react';
import type {
  CityBlueprintCapitalIndexEntry,
  CityBlueprintLandmark,
  CityBlueprintSettlementIndexEntry,
  CityBlueprintV1,
} from '../../../../domains/world/city-blueprint';
import { useLocale } from '../../../../lib/i18n';
import { Button } from '../../../../shared/ui/button';
import type { CityBlueprintSelectionHit } from './CityBlueprintCanvas2d';
import type { CityBlueprintLayerFlags } from './city-blueprint-palette';

const LAYER_KEYS: readonly {
  readonly key: keyof CityBlueprintLayerFlags;
  readonly labelKey:
    | 'editors.atlas.cityBlueprint.layerLabels'
    | 'editors.atlas.cityBlueprint.layerStreets'
    | 'editors.atlas.cityBlueprint.layerWater'
    | 'editors.atlas.cityBlueprint.layerLots'
    | 'editors.atlas.cityBlueprint.layerWalls'
    | 'editors.atlas.cityBlueprint.layerParks'
    | 'editors.atlas.cityBlueprint.layerDistricts';
}[] = [
  { key: 'labels', labelKey: 'editors.atlas.cityBlueprint.layerLabels' },
  { key: 'streets', labelKey: 'editors.atlas.cityBlueprint.layerStreets' },
  { key: 'water', labelKey: 'editors.atlas.cityBlueprint.layerWater' },
  { key: 'lots', labelKey: 'editors.atlas.cityBlueprint.layerLots' },
  { key: 'walls', labelKey: 'editors.atlas.cityBlueprint.layerWalls' },
  { key: 'parks', labelKey: 'editors.atlas.cityBlueprint.layerParks' },
  { key: 'districts', labelKey: 'editors.atlas.cityBlueprint.layerDistricts' },
];

export function CityBlueprintLeftSidebar(props: {
  readonly visibleBp: CityBlueprintV1 | null;
  readonly originWorld: string;
  readonly activeRealmCap: CityBlueprintCapitalIndexEntry | null;
  readonly mediumSetts: readonly CityBlueprintSettlementIndexEntry[];
  readonly smallSetts: readonly CityBlueprintSettlementIndexEntry[];
  readonly activeSlug: string;
  readonly layers: CityBlueprintLayerFlags;
  readonly canClearEdits: boolean;
  readonly onLoadPlace: (file: string, slug: string, realmSlug: string) => void;
  readonly onToggleLayer: (key: keyof CityBlueprintLayerFlags, checked: boolean) => void;
  readonly onResetView: () => void;
  readonly onClearEdits: () => void;
}) {
  const { t } = useLocale();
  const { visibleBp, activeRealmCap, mediumSetts, smallSetts, activeSlug, layers } = props;

  return (
    <div className="flex min-h-0 flex-col gap-2 overflow-y-auto p-2.5">
      {visibleBp ? (
        <div className="rounded-lg border border-border bg-card p-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="truncate text-lg font-bold text-foreground">{visibleBp.name}</h2>
            <span className="shrink-0 font-mono text-[10px] text-primary">
              {visibleBp.realm ?? props.originWorld}
            </span>
          </div>
          {visibleBp.inspiration ? (
            <p className="mt-0.5 truncate text-xs font-semibold text-accent">{visibleBp.inspiration}</p>
          ) : null}
          <div className="mt-2 grid grid-cols-2 gap-1.5 font-mono">
            <div className="rounded border border-border bg-background px-2 py-1">
              <div className="text-[9px] text-muted-foreground">{t('editors.atlas.cityBlueprint.statsStreets')}</div>
              <div className="text-sm font-bold text-foreground">{visibleBp.streets.length}</div>
            </div>
            <div className="rounded border border-border bg-background px-2 py-1">
              <div className="text-[9px] text-muted-foreground">{t('editors.atlas.cityBlueprint.statsWater')}</div>
              <div className="text-sm font-bold text-foreground">
                {visibleBp.water.canals.length + visibleBp.water.lakes.length}
              </div>
            </div>
            <div className="rounded border border-border bg-background px-2 py-1">
              <div className="text-[9px] text-muted-foreground">{t('editors.atlas.cityBlueprint.statsLots')}</div>
              <div className="text-sm font-bold text-foreground" data-city-blueprint-stat-lots>
                {visibleBp.lots.length}
              </div>
            </div>
            <div className="rounded border border-border bg-background px-2 py-1">
              <div className="text-[9px] text-muted-foreground">{t('editors.atlas.cityBlueprint.statsLandmarks')}</div>
              <div className="text-sm font-bold text-foreground" data-city-blueprint-stat-landmarks>
                {visibleBp.landmarks.length}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {activeRealmCap ? (
        <div className="rounded-lg border border-border bg-card p-2.5" data-city-blueprint-realm-switcher>
          <div className="mb-1.5 flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
            <span className="truncate">
              {t('editors.atlas.cityBlueprint.placesInRealm')}: {activeRealmCap.realm}
            </span>
            <span className="shrink-0 text-primary">
              1 + {mediumSetts.length} + {smallSetts.length}
            </span>
          </div>
          <button
            type="button"
            data-city-blueprint-place-btn={activeRealmCap.slug}
            aria-pressed={activeSlug === activeRealmCap.slug}
            className={`flex min-h-11 w-full items-center justify-between rounded-md border px-2.5 text-left text-xs font-bold transition-colors ${
              activeSlug === activeRealmCap.slug
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-background text-foreground hover:border-accent hover:text-accent'
            }`}
            onClick={() => props.onLoadPlace(activeRealmCap.file, activeRealmCap.slug, activeRealmCap.slug)}
          >
            <span className="truncate">
              ★ {activeRealmCap.name} ({t('editors.atlas.cityBlueprint.capitalBadge')})
            </span>
            <span className="shrink-0 font-mono text-[10px] opacity-80">5×</span>
          </button>
          <p className="mt-2 font-mono text-[9px] uppercase tracking-wider text-muted-foreground">
            {t('editors.atlas.cityBlueprint.mediumPlaces')}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            {mediumSetts.map((s) => (
              <button
                key={s.slug}
                type="button"
                data-city-blueprint-place-btn={s.slug}
                aria-pressed={activeSlug === s.slug}
                className={`min-h-11 rounded-md border px-2 text-xs font-semibold transition-colors ${
                  activeSlug === s.slug
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background text-foreground hover:border-accent hover:text-accent'
                }`}
                onClick={() => props.onLoadPlace(s.file, s.slug, activeRealmCap.slug)}
              >
                {s.name}
              </button>
            ))}
          </div>
          <p className="mt-2 font-mono text-[9px] uppercase tracking-wider text-muted-foreground">
            {t('editors.atlas.cityBlueprint.smallPlaces')}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            {smallSetts.map((s) => (
              <button
                key={s.slug}
                type="button"
                data-city-blueprint-place-btn={s.slug}
                aria-pressed={activeSlug === s.slug}
                className={`min-h-11 rounded-md border px-2 text-xs font-semibold transition-colors ${
                  activeSlug === s.slug
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background text-foreground hover:border-accent hover:text-accent'
                }`}
                onClick={() => props.onLoadPlace(s.file, s.slug, activeRealmCap.slug)}
              >
                {s.name}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="rounded-lg border border-border bg-card p-2.5">
        <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
          {t('editors.atlas.cityBlueprint.layersTitle')}
        </p>
        <div className="flex flex-col gap-1">
          {LAYER_KEYS.map(({ key, labelKey }) => (
            <label
              key={key}
              className="flex min-h-11 cursor-pointer items-center justify-between rounded border border-border bg-background px-2 text-xs text-foreground hover:border-accent"
            >
              <span>{t(labelKey)}</span>
              <input
                type="checkbox"
                checked={layers[key]}
                onChange={(e) => props.onToggleLayer(key, e.target.checked)}
                className="size-4 accent-primary"
              />
            </label>
          ))}
        </div>
        <div className="mt-2 flex gap-1.5">
          <Button type="button" variant="outline" className="min-h-11 flex-1 text-xs" onClick={props.onResetView}>
            <Compass className="size-3.5" aria-hidden />
            {t('editors.atlas.cityBlueprint.resetView')}
          </Button>
          {props.canClearEdits ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 flex-1 text-xs hover:border-destructive hover:text-destructive"
              onClick={props.onClearEdits}
            >
              <Trash className="size-3.5" aria-hidden />
              {t('editors.atlas.cityBlueprint.clearEdits')}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function CityBlueprintRightSidebar(props: {
  readonly visibleBp: CityBlueprintV1 | null;
  readonly selection: CityBlueprintSelectionHit | null;
  readonly lastSnapText: string | null;
  readonly canEnterInterior: boolean;
  readonly onEnterInterior: () => void;
  readonly onSelectLandmark: (lm: CityBlueprintLandmark) => void;
}) {
  const { t } = useLocale();
  const { visibleBp, selection, lastSnapText } = props;

  return (
    <div className="flex min-h-0 flex-col gap-2 overflow-y-auto p-2.5">
      <div className="rounded-lg border border-border bg-card p-2.5" data-city-blueprint-inspector>
        <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
          {t('editors.atlas.cityBlueprint.inspectorTitle')}
        </p>
        {selection ? (
          <div className="space-y-1.5 text-xs">
            <p className="text-sm font-bold text-foreground">
              {selection.kind === 'landmark'
                ? `#${selection.item.pin} ${selection.item.name}`
                : selection.item.name ?? `Parzelle ${selection.item.id}`}
            </p>
            <p className="font-mono text-[10px] text-muted-foreground">
              {selection.item.district} · {selection.item.role}
              {selection.kind === 'lot' && selection.item.styleZone ? ` · ${selection.item.styleZone}` : ''}
              <br />
              X {selection.item.x} · Z {selection.item.y} · {selection.item.rot}°
            </p>
            {lastSnapText ? (
              <p
                className="rounded border border-primary/40 bg-primary/10 px-2 py-1 font-mono text-[10px] text-primary"
                data-city-blueprint-snap-info
              >
                Snap: {lastSnapText}
              </p>
            ) : null}
            {selection.kind === 'landmark' && selection.item.note ? (
              <p className="text-xs text-muted-foreground">{selection.item.note}</p>
            ) : null}
            {props.canEnterInterior ? (
              <Button
                type="button"
                data-city-blueprint-enter-interior
                className="mt-1 min-h-11 w-full text-xs"
                onClick={props.onEnterInterior}
              >
                {t('editors.atlas.cityBlueprint.enterInterior')}
              </Button>
            ) : null}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">{t('editors.atlas.cityBlueprint.inspectorEmpty')}</p>
        )}
      </div>

      {visibleBp ? (
        <div className="rounded-lg border border-border bg-card p-2.5" data-city-blueprint-legend>
          <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
            <span>{t('editors.atlas.cityBlueprint.landmarksTitle')}</span>
            <span>{visibleBp.landmarks.length} Pins</span>
          </div>
          <div className="flex flex-col gap-1">
            {visibleBp.landmarks.map((lm) => {
              const selected = selection?.item.id === lm.id;
              return (
                <button
                  key={lm.id}
                  type="button"
                  data-city-blueprint-legend-item={lm.id}
                  onClick={() => props.onSelectLandmark(lm)}
                  className={`flex min-h-11 w-full items-start gap-2 rounded-md border p-2 text-left transition-colors ${
                    selected ? 'border-primary bg-primary/15' : 'border-border bg-background hover:border-accent'
                  }`}
                >
                  <span
                    className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold text-white ${
                      lm.gmOnly ? 'bg-destructive' : lm.manual ? 'bg-accent text-background' : 'bg-primary'
                    }`}
                  >
                    {lm.pin}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1 text-xs font-bold text-foreground">
                      <span className="truncate">{lm.name}</span>
                      {lm.gmOnly ? (
                        <span className="rounded border border-destructive/50 bg-destructive/20 px-1 font-mono text-[9px] text-destructive">
                          GM-ONLY
                        </span>
                      ) : null}
                    </div>
                    <p className="truncate font-mono text-[10px] text-muted-foreground">{lm.district}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
