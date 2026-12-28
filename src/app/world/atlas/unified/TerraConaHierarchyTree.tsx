/**
 * TerraConaHierarchyTree — Expandable `Ebenen` hierarchy tree for Terra Cona:
 * `Terra Cona → 23 Länder → Hauptstadt → Gebäude & Innenräume/Dungeons + Nebenorte & Dungeon-POIs`
 * plus `Geografie (15)`.
 * Location: src/app/world/atlas/unified/TerraConaHierarchyTree.tsx
 *
 * Follows SagaTree THEME_GUIDE.md + AU-* gates:
 *  - Phosphor icons only (`@phosphor-icons/react`)
 *  - Cyan active / Gold hover / >=44px touch targets (`min-h-11`)
 *  - Strictly respects `isPlayerView` secret redaction (via `buildTerraConaHierarchyTree`)
 */
import { useMemo, useState } from 'react';
import {
  Buildings,
  CaretDown,
  CaretRight,
  CastleTurret,
  Compass,
  EyeSlash,
  FlagBanner,
  GlobeHemisphereWest,
  House,
  HouseLine,
  MapTrifold,
  Mountains,
  Skull,
  Waves,
} from '@phosphor-icons/react';
import {
  buildTerraConaHierarchyTree,
  getTerraConaAssetPhysicalMeta,
  terraConaCapitalBlueprintByCapitalName,
  type TerraConaHierarchyBlueprintSettlementNode,
  type TerraConaHierarchyBuildingNode,
  type TerraConaHierarchyGeoNode,
  type TerraConaHierarchyRealmNode,
  type TerraConaHierarchySiteNode,
} from '../../../../domains/world/terra-cona';
import type { TerraConaBuildingEditsState } from '../../../../domains/world/atlas';
import { useLocale } from '../../../../lib/i18n';
import { ARCHETYPE_ICON_MAP } from '../building-inspector/building-inspector-meta';

export type TerraConaHierarchyTreeProps = {
  readonly searchQuery: string;
  readonly buildingEdits: TerraConaBuildingEditsState | null | undefined;
  readonly isPlayerView: boolean;
  readonly activeLabel?: string | null;
  readonly onFocusWorld: () => void;
  readonly onFocusRealm: (realm: TerraConaHierarchyRealmNode) => void;
  readonly onFocusCapital: (realm: TerraConaHierarchyRealmNode) => void;
  readonly onFocusBuilding: (building: TerraConaHierarchyBuildingNode) => void;
  readonly onFocusSite: (site: TerraConaHierarchySiteNode) => void;
  readonly onFocusBlueprintSettlement?: (settlement: TerraConaHierarchyBlueprintSettlementNode) => void;
  readonly onOpenCityBlueprintModal?: (slug: string) => void;
  readonly onFocusGeo: (geo: TerraConaHierarchyGeoNode) => void;
};

function matches(text: string, q: string): boolean {
  if (!q) return true;
  return text.toLowerCase().includes(q);
}

function geoIcon(kind: TerraConaHierarchyGeoNode['kind']) {
  if (kind === 'See' || kind === 'Fluss') {
    return <Waves className="size-3.5 shrink-0 text-primary" aria-hidden />;
  }
  return <Mountains className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />;
}

function localizeGeoType(geoType: string, t: (key: string) => string): string {
  const norm = geoType.trim().toLowerCase();
  if (norm === 'festland') return t('editors.atlas.geoType.mainland');
  if (norm === 'insel') return t('editors.atlas.geoType.island');
  if (norm === 'halbinsel') return t('editors.atlas.geoType.peninsula');
  if (norm.includes('fjord')) return t('editors.atlas.geoType.peninsulaFjord');
  if (norm.includes('tasmanien')) return t('editors.atlas.geoType.islandTasmania');
  return geoType;
}

export function TerraConaHierarchyTree({
  searchQuery,
  buildingEdits,
  isPlayerView,
  activeLabel,
  onFocusWorld,
  onFocusRealm,
  onFocusCapital,
  onFocusBuilding,
  onFocusSite,
  onFocusBlueprintSettlement,
  onOpenCityBlueprintModal,
  onFocusGeo,
}: TerraConaHierarchyTreeProps) {
  const { t } = useLocale();
  const tree = useMemo(
    () => buildTerraConaHierarchyTree({ buildingEdits, isPlayerView }),
    [buildingEdits, isPlayerView],
  );

  const [realmsGroupOpen, setRealmsGroupOpen] = useState(true);
  const [geoGroupOpen, setGeoGroupOpen] = useState(false);
  const [expandedRealmIds, setExpandedRealmIds] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );
  const [expandedCapitalIds, setExpandedCapitalIds] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );

  const q = searchQuery.trim().toLowerCase();

  const toggleRealm = (id: string): void => {
    setExpandedRealmIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleCapital = (id: string): void => {
    setExpandedCapitalIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const filteredRealms = useMemo(() => {
    if (!q) return tree.realms;
    return tree.realms.filter(
      (r) =>
        matches(r.name, q) ||
        matches(r.capital.name, q) ||
        r.capital.buildings.some(
          (b) => matches(b.label, q) || (!isPlayerView && matches(b.assetId, q)),
        ) ||
        r.secondaryTowns.some((t) => matches(t.label, q)) ||
        r.dungeonPois.some((p) => matches(p.label, q)) ||
        r.blueprintSettlements.some((s) => matches(s.label, q) || matches(s.roleNote, q)),
    );
  }, [q, tree.realms]);

  const filteredGeo = useMemo(() => {
    if (!q) return tree.geography;
    return tree.geography.filter((g) => matches(g.name, q) || matches(g.region, q) || matches(g.kind, q));
  }, [q, tree.geography]);

  return (
    <nav className="space-y-1.5" aria-label={t('editors.atlas.hierarchy.ariaLabel')} data-terra-cona-hierarchy-tree>
      <button
        type="button"
        data-atlas-nav-root
        className="flex min-h-11 w-full items-center gap-2 rounded-md border border-primary/45 bg-primary/10 px-2.5 text-left text-xs font-semibold text-foreground transition-colors hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        onClick={onFocusWorld}
      >
        <GlobeHemisphereWest className="size-4 shrink-0 text-primary" aria-hidden />
        <span className="min-w-0 flex-1 truncate">
          <span className="block truncate">Terra Cona</span>
          <span className="block truncate text-[10px] font-normal text-muted-foreground">
            {t('editors.atlas.hierarchy.worldSubtitle')}
          </span>
        </span>
      </button>

      {/* Group 1: 23 Länder */}
      <div className="space-y-1">
        <button
          type="button"
          data-terra-cona-tree-group="realms"
          aria-expanded={realmsGroupOpen || Boolean(q)}
          className="flex min-h-11 w-full items-center gap-1.5 rounded-md px-2 text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground transition-colors hover:bg-muted/40 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          onClick={() => setRealmsGroupOpen((v) => !v)}
        >
          {realmsGroupOpen || q ? (
            <CaretDown className="size-3.5 shrink-0" aria-hidden />
          ) : (
            <CaretRight className="size-3.5 shrink-0" aria-hidden />
          )}
          <Compass className="size-3.5 shrink-0" aria-hidden />
          <span className="flex-1 truncate">{t('editors.atlas.hierarchy.realms', { count: String(filteredRealms.length) })}</span>
        </button>

        {realmsGroupOpen || q ? (
          <div className="space-y-0.5 pl-1.5">
            {filteredRealms.map((realm) => {
              const realmOpen = expandedRealmIds.has(realm.id) || Boolean(q);
              const capOpen = expandedCapitalIds.has(realm.capital.id) || Boolean(q);
              const realmActive = activeLabel === realm.name;
              const capActive = activeLabel === realm.capital.name;
              const matchingBuildings = q
                ? realm.capital.buildings.filter(
                    (b) =>
                      matches(b.label, q) ||
                      (!isPlayerView && matches(b.assetId, q)) ||
                      matches(realm.name, q) ||
                      matches(realm.capital.name, q),
                  )
                : realm.capital.buildings;
              const matchingTowns = q
                ? realm.secondaryTowns.filter((t) => matches(t.label, q) || matches(realm.name, q))
                : realm.secondaryTowns;
              const matchingPois = q
                ? realm.dungeonPois.filter((p) => matches(p.label, q) || matches(realm.name, q))
                : realm.dungeonPois;
              const matchingBpSettlements = q
                ? realm.blueprintSettlements.filter(
                    (s) => matches(s.label, q) || matches(s.roleNote, q) || matches(realm.name, q),
                  )
                : realm.blueprintSettlements;
              const matchingBpMedium = matchingBpSettlements.filter((s) => s.tier === 'medium');
              const matchingBpSmall = matchingBpSettlements.filter((s) => s.tier === 'small');

              const capitalBlueprintSlug = terraConaCapitalBlueprintByCapitalName(realm.capital.name)?.slug ?? null;
              return (
                <div key={realm.id} className="space-y-0.5">
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      data-terra-cona-tree-toggle={realm.id}
                      aria-expanded={realmOpen}
                      aria-label={`${realm.name} ${realmOpen ? t('editors.atlas.hierarchy.collapse') : t('editors.atlas.hierarchy.expand')}`}
                      className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/40 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      onClick={() => toggleRealm(realm.id)}
                    >
                      {realmOpen ? (
                        <CaretDown className="size-3.5" aria-hidden />
                      ) : (
                        <CaretRight className="size-3.5" aria-hidden />
                      )}
                    </button>
                    <button
                      type="button"
                      data-atlas-nav-node={realm.id}
                      data-terra-cona-tree-realm={realm.name}
                      aria-current={realmActive ? 'true' : undefined}
                      className={`flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md border px-2 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                        realmActive
                          ? 'border-primary bg-primary font-semibold text-primary-foreground'
                          : 'border-transparent bg-muted/20 font-medium text-foreground hover:border-accent/60 hover:text-accent'
                      }`}
                      onClick={() => onFocusRealm(realm)}
                    >
                      <FlagBanner className="size-3.5 shrink-0 text-accent" weight="regular" aria-hidden />
                      <span className="min-w-0 flex-1 truncate">
                        <span className="block truncate">{realm.name}</span>
                        <span
                          className={`block truncate text-[10px] ${
                            realmActive ? 'text-primary-foreground/85' : 'text-muted-foreground'
                          }`}
                        >
                          {realm.capital.name} · {localizeGeoType(realm.geoType, t)}
                        </span>
                      </span>
                    </button>
                  </div>

                  {realmOpen ? (
                    <div className="ml-4 space-y-0.5 border-l border-border/60 pl-2">
                      {/* Hauptstadt (expandable to Gebäude & Innenräume/Dungeons) */}
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          data-terra-cona-tree-toggle={realm.capital.id}
                          aria-expanded={capOpen}
                          aria-label={`${t('editors.atlas.hierarchy.capital')} ${realm.capital.name} ${capOpen ? t('editors.atlas.hierarchy.collapse') : t('editors.atlas.hierarchy.expand')}`}
                          className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted/40 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          onClick={() => toggleCapital(realm.capital.id)}
                        >
                          {capOpen ? (
                            <CaretDown className="size-3" aria-hidden />
                          ) : (
                            <CaretRight className="size-3" aria-hidden />
                          )}
                        </button>
                        <button
                          type="button"
                          data-atlas-nav-node={realm.capital.id}
                          data-terra-cona-tree-capital={realm.capital.name}
                          aria-current={capActive ? 'true' : undefined}
                          className={`flex min-h-11 min-w-0 flex-1 items-center gap-1.5 rounded-md border px-2 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                            capActive
                              ? 'border-primary bg-primary font-semibold text-primary-foreground'
                              : 'border-transparent text-foreground hover:border-accent/60 hover:text-accent'
                          }`}
                          onClick={() => onFocusCapital(realm)}
                        >
                          <CastleTurret className="size-3.5 shrink-0 text-primary" weight="regular" aria-hidden />
                          <span className="min-w-0 flex-1 truncate">
                            <span className="block truncate">{realm.capital.name}</span>
                            <span
                              className={`block truncate text-[10px] ${
                                capActive ? 'text-primary-foreground/85' : 'text-muted-foreground'
                              }`}
                            >
                              {t('editors.atlas.hierarchy.capital')} · {t('editors.atlas.hierarchy.buildingsCount', { count: String(realm.capital.buildings.length) })}
                            </span>
                          </span>
                        </button>
                        {onOpenCityBlueprintModal && capitalBlueprintSlug ? (
                          <button
                            type="button"
                            data-terra-cona-open-blueprint-modal={capitalBlueprintSlug}
                            aria-label={t('editors.atlas.open2dCityPlanAria', { name: realm.capital.name })}
                            title={t('editors.atlas.open2dCityPlan')}
                            className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-border/60 bg-card/70 text-primary transition-colors hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            onClick={() => onOpenCityBlueprintModal(capitalBlueprintSlug)}
                          >
                            <MapTrifold className="size-4" weight="regular" aria-hidden />
                          </button>
                        ) : null}
                      </div>

                      {capOpen && matchingBuildings.length > 0 ? (
                        <div className="ml-4 space-y-0.5 border-l border-border/40 pl-2">
                          {matchingBuildings.map((b) => {
                            const BIcon = ARCHETYPE_ICON_MAP[getTerraConaAssetPhysicalMeta(b.assetId).archetype];
                            return (
                              <button
                                key={b.id}
                                type="button"
                                data-terra-cona-tree-building={b.id}
                                className="flex min-h-11 w-full items-center gap-1.5 rounded-md px-2 text-left text-xs text-foreground transition-colors hover:bg-muted/40 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                onClick={() => onFocusBuilding(b)}
                              >
                                <BIcon className="size-4 shrink-0 text-primary" weight="regular" aria-hidden />
                                <span className="min-w-0 flex-1 truncate">
                                  <span className="block truncate">{b.label}</span>
                                  <span className="block truncate text-[10px] text-muted-foreground">
                                    {isPlayerView
                                      ? b.isCustom
                                        ? `${t('editors.atlas.hierarchy.building')} · ${t('editors.atlas.hierarchy.custom')}`
                                        : t('editors.atlas.hierarchy.building')
                                      : `${b.upperFloors} OG${b.hasCellar ? ` · ${t('editors.atlas.hierarchy.cellarDungeon')}` : ''}${
                                          b.isCustom
                                            ? ` · ${t('editors.atlas.hierarchy.custom')}`
                                            : b.isEdited
                                              ? ` · ${t('editors.atlas.hierarchy.edited')}`
                                              : ''
                                        }`}
                                  </span>
                                </span>
                                {!isPlayerView && b.hasSecretInterior ? (
                                  <EyeSlash
                                    className="size-4 shrink-0 text-accent"
                                    role="img"
                                    aria-label={t('editors.atlas.hierarchy.secretForPlayers')}
                                  />
                                ) : null}
                              </button>
                            );
                          })}
                        </div>
                      ) : null}

                      {/* Nebenorte */}
                      {matchingTowns.map((town) => (
                        <button
                          key={town.id}
                          type="button"
                          data-terra-cona-tree-site={town.id}
                          className="flex min-h-11 w-full items-center gap-1.5 rounded-md px-2 text-left text-xs text-foreground transition-colors hover:bg-muted/40 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          onClick={() => onFocusSite(town)}
                        >
                          <House className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                          <span className="min-w-0 flex-1 truncate">
                            <span className="block truncate">{town.label}</span>
                            <span className="block truncate text-[10px] text-muted-foreground">
                              {town.roleHint}
                            </span>
                          </span>
                        </button>
                      ))}

                      {/* Dungeon-POIs */}
                      {matchingPois.map((poi) => (
                        <button
                          key={poi.id}
                          type="button"
                          data-terra-cona-tree-site={poi.id}
                          className="flex min-h-11 w-full items-center gap-1.5 rounded-md px-2 text-left text-xs text-foreground transition-colors hover:bg-muted/40 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          onClick={() => onFocusSite(poi)}
                        >
                          <Skull className="size-3.5 shrink-0 text-accent" aria-hidden />
                          <span className="min-w-0 flex-1 truncate">
                            <span className="block truncate">{poi.label}</span>
                            <span className="block truncate text-[10px] text-muted-foreground">
                              Dungeon / POI
                            </span>
                          </span>
                        </button>
                      ))}

                      {/* CityBlueprintV1 Siedlungen (3 Mittelstädte + 5 Kleine Orte) */}
                      {onFocusBlueprintSettlement && matchingBpMedium.length > 0 ? (
                        <div className="space-y-0.5 pt-1">
                          <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                            {t('editors.atlas.hierarchy.mediumTowns', { count: String(matchingBpMedium.length) })}
                          </p>
                          {matchingBpMedium.map((st) => (
                            <div key={st.id} className="flex items-center gap-0.5">
                              <button
                                type="button"
                                data-terra-cona-tree-blueprint={st.slug}
                                className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 rounded-md px-2 text-left text-xs text-foreground transition-colors hover:bg-muted/40 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                onClick={() => onFocusBlueprintSettlement(st)}
                              >
                                <Buildings className="size-3.5 shrink-0 text-primary" aria-hidden />
                                <span className="min-w-0 flex-1 truncate">
                                  <span className="block truncate">{st.label}</span>
                                  <span className="block truncate text-[10px] text-muted-foreground">
                                    {t('editors.atlas.hierarchy.housesCount', { count: String(st.lotCount) })} · {st.roleNote}
                                  </span>
                                </span>
                              </button>
                              {onOpenCityBlueprintModal ? (
                                <button
                                  type="button"
                                  data-terra-cona-open-blueprint-modal={st.slug}
                                  aria-label={t('editors.atlas.open2dCityPlanAria', { name: st.label })}
                                  title={t('editors.atlas.open2dCityPlan')}
                                  className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-border/60 bg-card/70 text-primary transition-colors hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                  onClick={() => onOpenCityBlueprintModal(st.slug)}
                                >
                                  <MapTrifold className="size-4" weight="regular" aria-hidden />
                                </button>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      ) : null}

                      {onFocusBlueprintSettlement && matchingBpSmall.length > 0 ? (
                        <div className="space-y-0.5 pt-1">
                          <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                            {t('editors.atlas.hierarchy.smallTowns', { count: String(matchingBpSmall.length) })}
                          </p>
                          {matchingBpSmall.map((st) => (
                            <div key={st.id} className="flex items-center gap-0.5">
                              <button
                                type="button"
                                data-terra-cona-tree-blueprint={st.slug}
                                className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 rounded-md px-2 text-left text-xs text-foreground transition-colors hover:bg-muted/40 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                onClick={() => onFocusBlueprintSettlement(st)}
                              >
                                <HouseLine className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                                <span className="min-w-0 flex-1 truncate">
                                  <span className="block truncate">{st.label}</span>
                                  <span className="block truncate text-[10px] text-muted-foreground">
                                    {t('editors.atlas.hierarchy.housesCount', { count: String(st.lotCount) })} · {st.roleNote}
                                  </span>
                                </span>
                              </button>
                              {onOpenCityBlueprintModal ? (
                                <button
                                  type="button"
                                  data-terra-cona-open-blueprint-modal={st.slug}
                                  aria-label={t('editors.atlas.open2dCityPlanAria', { name: st.label })}
                                  title={t('editors.atlas.open2dCityPlan')}
                                  className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-border/60 bg-card/70 text-primary transition-colors hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                  onClick={() => onOpenCityBlueprintModal(st.slug)}
                                >
                                  <MapTrifold className="size-4" weight="regular" aria-hidden />
                                </button>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Group 2: Geografie (15) */}
      <div className="space-y-1 border-t border-border/60 pt-1.5">
        <button
          type="button"
          data-terra-cona-tree-group="geography"
          aria-expanded={geoGroupOpen || Boolean(q)}
          className="flex min-h-11 w-full items-center gap-1.5 rounded-md px-2 text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground transition-colors hover:bg-muted/40 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          onClick={() => setGeoGroupOpen((v) => !v)}
        >
          {geoGroupOpen || q ? (
            <CaretDown className="size-3.5 shrink-0" aria-hidden />
          ) : (
            <CaretRight className="size-3.5 shrink-0" aria-hidden />
          )}
          <Mountains className="size-3.5 shrink-0" aria-hidden />
          <span className="flex-1 truncate">{t('editors.atlas.hierarchy.geography', { count: String(filteredGeo.length) })}</span>
        </button>

        {geoGroupOpen || q ? (
          <div className="space-y-0.5 pl-2">
            {filteredGeo.map((g) => (
              <button
                key={g.id}
                type="button"
                data-terra-cona-tree-geo={g.id}
                className="flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left text-xs text-foreground transition-colors hover:bg-muted/40 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                onClick={() => onFocusGeo(g)}
              >
                {geoIcon(g.kind)}
                <span className="min-w-0 flex-1 truncate">
                  <span className="block truncate">{g.name}</span>
                  <span className="block truncate text-[10px] text-muted-foreground">
                    {g.kind} · {g.region}
                  </span>
                </span>
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </nav>
  );
}
