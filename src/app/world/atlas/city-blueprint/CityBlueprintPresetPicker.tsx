/**
 * CityBlueprintPresetPicker — World-agnostic template gallery & procedural city generator
 * covering all 207 reusable CityBlueprintV1 presets (23 capitals, 69 medium, 115 small).
 * Location: src/app/world/atlas/city-blueprint/CityBlueprintPresetPicker.tsx
 */
import { useEffect, useMemo, useState } from 'react';
import { MagnifyingGlass, Sparkle } from '@phosphor-icons/react';
import {
  generateCustomCityBlueprint,
  type CityBlueprintCapitalIndexEntry,
  type CityBlueprintSettlementIndexEntry,
  type CityBlueprintSizeTier,
  type CityBlueprintV1,
} from '../../../../domains/world/city-blueprint';
import { cityBlueprintLoader } from '../../../../infrastructure/world/city-blueprint';
import { useLocale } from '../../../../lib/i18n';
import { Button } from '../../../../shared/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../../../shared/ui/dialog';
import { Input } from '../../../../shared/ui/input';

type PresetTierFilter = 'all' | 'capital' | 'medium' | 'small';

type PresetCardEntry = {
  readonly slug: string;
  readonly realmSlug: string;
  readonly name: string;
  readonly realm: string;
  readonly tier: 'capital' | 'medium' | 'small';
  readonly inspiration: string;
  readonly file: string;
  readonly lots: number;
  readonly streets: number;
  readonly landmarks: number;
  readonly osmLive: boolean;
};

export function CityBlueprintPresetPicker(props: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly activeSlug: string;
  readonly originWorld: string;
  readonly isPlayerView: boolean;
  readonly canCreateCustom: boolean;
  readonly onSelectTemplate: (entry: {
    readonly file: string;
    readonly slug: string;
    readonly realmSlug: string;
    readonly isCapital: boolean;
  }) => void;
  readonly onCreateFromBlueprint: (bp: CityBlueprintV1) => void;
}) {
  const { open, onOpenChange, activeSlug, originWorld, isPlayerView, canCreateCustom } = props;
  const { t } = useLocale();

  const [capitals, setCapitals] = useState<readonly CityBlueprintCapitalIndexEntry[]>([]);
  const [settlements, setSettlements] = useState<readonly CityBlueprintSettlementIndexEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tier, setTier] = useState<PresetTierFilter>('all');
  const [realmSlug, setRealmSlug] = useState('all');
  const [query, setQuery] = useState('');
  const [customName, setCustomName] = useState('');
  const [customTier, setCustomTier] = useState<CityBlueprintSizeTier>('medium');
  const [customWater, setCustomWater] = useState(true);
  const [customWalls, setCustomWalls] = useState(true);

  useEffect(() => {
    if (!open) return;
    const ac = new AbortController();
    setLoading(true);
    setErrorMsg(null);
    Promise.all([
      cityBlueprintLoader.loadCatalogIndex({ signal: ac.signal, isPlayerView }),
      cityBlueprintLoader.loadSettlementsIndex({ signal: ac.signal, isPlayerView }),
    ])
      .then(([cat, setts]) => {
        if (ac.signal.aborted) return;
        setCapitals(cat.cities);
        setSettlements(setts.settlements);
      })
      .catch((err: unknown) => {
        if (ac.signal.aborted) return;
        setErrorMsg(err instanceof Error ? err.message : 'Vorlagen konnten nicht geladen werden.');
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoading(false);
      });
    return () => ac.abort();
  }, [open, isPlayerView]);

  const allEntries = useMemo<PresetCardEntry[]>(() => {
    const capCards: PresetCardEntry[] = capitals.map((c) => ({
      slug: c.slug,
      realmSlug: c.slug,
      name: c.name,
      realm: c.realm,
      tier: 'capital',
      inspiration: c.inspiration ?? c.inspirationShort ?? '',
      file: c.file,
      lots: c.stats.lots,
      streets: c.stats.streets,
      landmarks: isPlayerView ? Math.max(0, c.stats.landmarks - c.stats.gmOnly) : c.stats.landmarks,
      osmLive: Boolean(c.osmLive),
    }));
    const settCards: PresetCardEntry[] = settlements.map((s) => ({
      slug: s.slug,
      realmSlug: s.realmSlug,
      name: s.name,
      realm: s.realm,
      tier: s.tier,
      inspiration: s.inspiration ?? s.realCity ?? '',
      file: s.file,
      lots: s.stats.lots,
      streets: s.stats.streets,
      landmarks: isPlayerView ? Math.max(0, s.stats.landmarks - s.stats.gmOnly) : s.stats.landmarks,
      osmLive: Boolean(s.osmLive),
    }));
    return [...capCards, ...settCards];
  }, [capitals, settlements, isPlayerView]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allEntries.filter((entry) => {
      if (tier !== 'all' && entry.tier !== tier) return false;
      if (realmSlug !== 'all' && entry.realmSlug !== realmSlug) return false;
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        entry.realm.toLowerCase().includes(q) ||
        entry.inspiration.toLowerCase().includes(q) ||
        entry.slug.toLowerCase().includes(q)
      );
    });
  }, [allEntries, tier, realmSlug, query]);

  const visibleCards = filtered.slice(0, 120);

  const handleOpenTemplate = (entry: PresetCardEntry) => {
    props.onSelectTemplate({
      file: entry.file,
      slug: entry.slug,
      realmSlug: entry.realmSlug,
      isCapital: entry.tier === 'capital',
    });
    onOpenChange(false);
  };

  const handleGenerateCustom = () => {
    const name = customName.trim();
    if (!name || !canCreateCustom) return;
    const bp = generateCustomCityBlueprint({
      name,
      originWorld,
      realm: originWorld,
      sizeTier: customTier,
      hasWater: customWater,
      hasWalls: customWalls,
      includeSecretPin: !isPlayerView,
    });
    props.onCreateFromBlueprint(bp);
    setCustomName('');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-city-blueprint-preset-dialog
        data-city-blueprint-preset-count={allEntries.length}
        className="flex max-h-[88vh] w-[min(74rem,96vw)] max-w-none flex-col gap-3 overflow-hidden border-border bg-card p-0 text-foreground"
      >
        <DialogHeader className="flex flex-row items-center justify-between gap-2 border-b border-border px-4 py-3 pr-12">
          <div className="min-w-0">
            <DialogTitle className="truncate text-lg font-bold">
              {t('editors.atlas.cityBlueprint.presetPickerTitle')}
            </DialogTitle>
            <p className="font-mono text-xs text-muted-foreground">
              {filtered.length} / {allEntries.length}
              {filtered.length > 120 ? ' (120)' : ''}
            </p>
          </div>
        </DialogHeader>

        <div className="flex flex-col gap-2 border-b border-border px-4 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-background p-0.5">
              {(
                [
                  { id: 'all', label: `${t('editors.atlas.cityBlueprint.presetTierAll')} (${allEntries.length})` },
                  { id: 'capital', label: `${t('editors.atlas.cityBlueprint.presetTierCapital')} (${capitals.length})` },
                  {
                    id: 'medium',
                    label: `${t('editors.atlas.cityBlueprint.presetTierMedium')} (${settlements.filter((s) => s.tier === 'medium').length})`,
                  },
                  {
                    id: 'small',
                    label: `${t('editors.atlas.cityBlueprint.presetTierSmall')} (${settlements.filter((s) => s.tier === 'small').length})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  data-city-blueprint-preset-tier={tab.id}
                  aria-pressed={tier === tab.id}
                  className={`min-h-11 rounded-md px-2.5 text-xs font-semibold transition-colors ${
                    tier === tab.id
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-accent'
                  }`}
                  onClick={() => setTier(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <select
              aria-label={t('editors.atlas.cityBlueprint.presetAllRealms')}
              value={realmSlug}
              onChange={(e) => setRealmSlug(e.target.value)}
              className="h-11 rounded-md border border-border bg-background px-2.5 text-sm text-foreground hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <option value="all">{t('editors.atlas.cityBlueprint.presetAllRealms')}</option>
              {capitals.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {String(c.number).padStart(2, '0')} {c.realm} ({c.name})
                </option>
              ))}
            </select>

            <div className="relative min-w-[12rem] flex-1">
              <MagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('editors.atlas.cityBlueprint.presetSearchPlaceholder')}
                className="min-h-11 pl-9"
              />
            </div>
          </div>

          {canCreateCustom ? (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-background/60 p-2">
              <Sparkle className="size-4 shrink-0 text-accent" aria-hidden />
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t('editors.atlas.cityBlueprint.presetCreateCustom')}
              </span>
              <Input
                data-city-blueprint-custom-name
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder={t('editors.atlas.cityBlueprint.presetCustomNamePlaceholder')}
                className="min-h-11 min-w-[12rem] flex-1"
              />
              <select
                aria-label="Stadtgröße"
                value={customTier}
                onChange={(e) => setCustomTier(e.target.value as CityBlueprintSizeTier)}
                className="h-11 rounded-md border border-border bg-card px-2 text-xs text-foreground"
              >
                <option value="large">Groß (2000 cu)</option>
                <option value="medium">Mittel (1200 cu)</option>
                <option value="small">Klein (800 cu)</option>
              </select>
              <label className="flex min-h-11 cursor-pointer items-center gap-1.5 px-2 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={customWater}
                  onChange={(e) => setCustomWater(e.target.checked)}
                  className="size-4 accent-primary"
                />
                {t('editors.atlas.cityBlueprint.presetWaterToggle')}
              </label>
              <label className="flex min-h-11 cursor-pointer items-center gap-1.5 px-2 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={customWalls}
                  onChange={(e) => setCustomWalls(e.target.checked)}
                  className="size-4 accent-primary"
                />
                {t('editors.atlas.cityBlueprint.presetWallsToggle')}
              </label>
              <Button
                type="button"
                data-city-blueprint-custom-generate
                disabled={!customName.trim()}
                className="min-h-11"
                onClick={handleGenerateCustom}
              >
                {t('editors.atlas.cityBlueprint.presetGenerateButton')}
              </Button>
            </div>
          ) : null}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          {loading ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Vorlagen werden geladen…</p>
          ) : errorMsg ? (
            <p className="py-8 text-center text-sm text-destructive" role="alert">
              {errorMsg}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {visibleCards.map((entry) => {
                const isActive = entry.slug === activeSlug;
                const tierLabel = entry.tier === 'capital' ? '5×' : entry.tier === 'medium' ? 'MITTEL' : 'KLEIN';
                return (
                  <button
                    key={entry.slug}
                    type="button"
                    data-city-blueprint-preset-card={entry.slug}
                    onClick={() => handleOpenTemplate(entry)}
                    className={`flex min-h-[5.2rem] flex-col justify-between rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                      isActive
                        ? 'border-primary bg-primary/15'
                        : 'border-border bg-background hover:border-accent'
                    }`}
                  >
                    <div className="flex w-full items-start justify-between gap-2">
                      <span className="truncate text-sm font-bold text-foreground">{entry.name}</span>
                      <span className="shrink-0 rounded border border-border px-1.5 py-0.5 font-mono text-[10px] font-semibold text-accent">
                        {tierLabel}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      {entry.realm}
                      {entry.inspiration ? ` · ${entry.inspiration}` : ''}
                    </p>
                    <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                      {entry.lots} · {entry.streets} Str. · {entry.landmarks} Pins
                      {entry.osmLive ? ' · OSM' : ''}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
