/**
 * CityBlueprint3dPanel — Shared CityBlueprintV1 3D-Stadt workstation panel sharing
 * `activeSlug` + `editedBySlug` with `CityBlueprintPanel` (single source of truth).
 * Location: src/app/world/atlas/city-blueprint/CityBlueprint3dPanel.tsx
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Eye, EyeSlash, GridFour } from '@phosphor-icons/react';
import type { AtlasGraphicsPresetId } from '../../../../domains/world/atlas';
import {
  projectCityBlueprintForViewer,
  type CityBlueprintCapitalIndexEntry,
  type CityBlueprintV1,
} from '../../../../domains/world/city-blueprint';
import type { TerraConaBuildingPickHit } from '../../../../infrastructure/world/atlas-three';
import { cityBlueprintLoader } from '../../../../infrastructure/world/city-blueprint';
import { useLocale } from '../../../../lib/i18n';
import { Button } from '../../../../shared/ui/button';
import { CityBlueprint3dCanvas } from './CityBlueprint3dCanvas';
import { CityBlueprintPresetPicker } from './CityBlueprintPresetPicker';

export function CityBlueprint3dPanel(props: {
  readonly initialSlug?: string;
  readonly originWorld?: string;
  readonly canEdit: boolean;
  readonly forcedPlayerView: boolean;
  readonly graphicsPresetId?: AtlasGraphicsPresetId;
  readonly editedBySlug?: Record<string, CityBlueprintV1>;
  readonly onEditedBySlugChange?: (updater: (prev: Record<string, CityBlueprintV1>) => Record<string, CityBlueprintV1>) => void;
  readonly toolbarLead?: ReactNode;
  readonly onActiveSlugChange?: (slug: string) => void;
  readonly onEnterTerraConaBuilding?: (hit: TerraConaBuildingPickHit) => void;
}) {
  const {
    initialSlug = '16-dornell',
    originWorld = 'Terra Cona',
    canEdit,
    forcedPlayerView,
    graphicsPresetId = 'balanced',
    editedBySlug,
    onEditedBySlugChange,
    toolbarLead,
    onActiveSlugChange,
    onEnterTerraConaBuilding,
  } = props;
  const { t } = useLocale();
  const tRef = useRef(t);
  tRef.current = t;

  const [capitals, setCapitals] = useState<readonly CityBlueprintCapitalIndexEntry[]>([]);
  const [activeSlug, setActiveSlug] = useState(initialSlug);
  const [baseBp, setBaseBp] = useState<CityBlueprintV1 | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [gmPlayerPreview, setGmPlayerPreview] = useState(false);
  const [presetsOpen, setPresetsOpen] = useState(false);

  const acRef = useRef<AbortController | null>(null);
  const editedRef = useRef(editedBySlug);
  editedRef.current = editedBySlug;
  const onSlugRef = useRef(onActiveSlugChange);
  onSlugRef.current = onActiveSlugChange;
  const effectivePlayerView = forcedPlayerView || !canEdit || gmPlayerPreview;

  const loadByFile = useCallback(
    (file: string, slug: string) => {
      acRef.current?.abort();
      const ac = new AbortController();
      acRef.current = ac;
      setLoading(true);
      setErrorMsg(null);
      cityBlueprintLoader
        .loadBlueprintByFile(file, { signal: ac.signal, isPlayerView: forcedPlayerView })
        .then((bp) => {
          if (ac.signal.aborted) return;
          setBaseBp(bp);
          setActiveSlug(slug);
          onSlugRef.current?.(slug);
        })
        .catch((err: unknown) => {
          if (ac.signal.aborted) return;
          setErrorMsg(err instanceof Error ? err.message : tRef.current('editors.atlas.city3d.loadError'));
        })
        .finally(() => {
          if (!ac.signal.aborted) setLoading(false);
        });
    },
    [forcedPlayerView],
  );

  // Load catalog once (never re-run on DE<->EN locale change).
  useEffect(() => {
    const ac = new AbortController();
    cityBlueprintLoader
      .loadCatalogIndex({ signal: ac.signal, isPlayerView: forcedPlayerView })
      .then((cat) => {
        if (ac.signal.aborted) return;
        setCapitals(cat.cities);
        const edited = editedRef.current?.[initialSlug];
        if (edited) {
          setBaseBp(edited);
          setActiveSlug(initialSlug);
          setLoading(false);
          return;
        }
        const cap =
          cat.cities.find((c) => c.slug === initialSlug) ??
          cat.cities.find((c) => c.settlements?.some((s) => s.slug === initialSlug)) ??
          cat.cities.find((c) => c.slug === '16-dornell') ??
          cat.cities[0];
        if (!cap) return;
        const sett = cap.settlements?.find((s) => s.slug === initialSlug);
        loadByFile(sett ? sett.file : cap.file, sett ? sett.slug : cap.slug);
      })
      .catch((err: unknown) => {
        if (ac.signal.aborted) return;
        setErrorMsg(err instanceof Error ? err.message : tRef.current('editors.atlas.city3d.loadError'));
        setLoading(false);
      });
    return () => {
      ac.abort();
      acRef.current?.abort();
    };
  }, [initialSlug, forcedPlayerView, loadByFile]);

  const rawActiveBp = editedBySlug?.[activeSlug] ?? baseBp;
  const visibleBp = useMemo(
    () => (rawActiveBp ? projectCityBlueprintForViewer(rawActiveBp, { isPlayerView: effectivePlayerView }) : null),
    [rawActiveBp, effectivePlayerView],
  );

  const activeIsInCapitals = capitals.some((c) => c.slug === activeSlug);
  const capIndex = capitals.findIndex((c) => c.slug === activeSlug || c.settlements?.some((s) => s.slug === activeSlug));
  const stepCapital = (delta: number): void => {
    if (capitals.length === 0) return;
    const nextIdx = (Math.max(0, capIndex) + delta + capitals.length) % capitals.length;
    const cap = capitals[nextIdx]!;
    loadByFile(cap.file, cap.slug);
  };

  return (
    <div
      className="flex h-full min-h-0 w-full min-w-0 flex-col bg-background text-foreground"
      data-city-blueprint-3d-panel
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-2">
          {toolbarLead}
          <div className="flex items-center gap-1 rounded-lg border border-border bg-background p-0.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t('editors.atlas.city3d.prevCity')}
              className="size-11"
              onClick={() => stepCapital(-1)}
            >
              <ArrowLeft className="size-4" weight="regular" aria-hidden />
            </Button>
            <select
              aria-label={t('editors.atlas.city3d.selectCity')}
              data-city-3d-select
              value={activeSlug}
              onChange={(e) => {
                const slug = e.target.value;
                const edited = editedRef.current?.[slug];
                if (edited) {
                  setBaseBp(edited);
                  setActiveSlug(slug);
                  onSlugRef.current?.(slug);
                  return;
                }
                for (const cap of capitals) {
                  if (cap.slug === slug) { loadByFile(cap.file, cap.slug); return; }
                  const sett = cap.settlements?.find((s) => s.slug === slug);
                  if (sett) { loadByFile(sett.file, sett.slug); return; }
                }
              }}
              className="h-11 max-w-[14rem] rounded-md bg-transparent px-2 text-xs font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {!activeIsInCapitals && visibleBp ? (
                <option value={activeSlug} className="bg-card text-foreground">
                  {visibleBp.realm ? `${visibleBp.name} (${visibleBp.realm})` : visibleBp.name}
                </option>
              ) : null}
              {capitals.map((c) => (
                <option key={c.slug} value={c.slug} className="bg-card text-foreground">
                  {`${c.name} (${c.realm})`}
                </option>
              ))}
            </select>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t('editors.atlas.city3d.nextCity')}
              className="size-11"
              onClick={() => stepCapital(1)}
            >
              <ArrowRight className="size-4" weight="regular" aria-hidden />
            </Button>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11 gap-1.5 px-2.5 text-xs font-semibold"
            onClick={() => setPresetsOpen(true)}
          >
            <GridFour className="size-4" weight="regular" aria-hidden />
            <span>{t('editors.atlas.city3d.presetsBtn')}</span>
          </Button>
        </div>

        <div className="flex items-center gap-1.5">
          {canEdit && !forcedPlayerView ? (
            <Button
              type="button"
              variant={gmPlayerPreview ? 'default' : 'outline'}
              size="sm"
              data-city-3d-player-toggle
              aria-pressed={gmPlayerPreview}
              className="min-h-11 gap-1.5 px-2.5 text-xs font-semibold"
              onClick={() => setGmPlayerPreview((v) => !v)}
            >
              {gmPlayerPreview ? <EyeSlash className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
              <span>{gmPlayerPreview ? t('editors.atlas.city3d.playerView') : t('editors.atlas.city3d.gmView')}</span>
            </Button>
          ) : null}
        </div>
      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden">
        {errorMsg ? (
          <div className="flex h-full items-center justify-center p-6 text-sm text-destructive">
            {errorMsg}
          </div>
        ) : visibleBp ? (
          <CityBlueprint3dCanvas
            blueprint={visibleBp}
            isPlayerView={effectivePlayerView}
            graphicsPresetId={graphicsPresetId}
            onEnterTerraConaBuilding={onEnterTerraConaBuilding}
          />
        ) : loading ? (
          <div className="flex h-full items-center justify-center p-6 text-sm text-muted-foreground">
            {t('editors.atlas.city3d.loading')}
          </div>
        ) : null}
      </div>

      <CityBlueprintPresetPicker
        open={presetsOpen}
        onOpenChange={setPresetsOpen}
        activeSlug={activeSlug}
        originWorld={originWorld}
        isPlayerView={effectivePlayerView}
        canCreateCustom={canEdit && !effectivePlayerView}
        onSelectTemplate={(entry) => {
          setPresetsOpen(false);
          loadByFile(entry.file, entry.slug);
        }}
        onCreateFromBlueprint={(bp) => {
          setPresetsOpen(false);
          onEditedBySlugChange?.((prev) => ({ ...prev, [bp.slug]: bp }));
          setBaseBp(bp);
          setActiveSlug(bp.slug);
          onSlugRef.current?.(bp.slug);
        }}
      />
    </div>
  );
}
