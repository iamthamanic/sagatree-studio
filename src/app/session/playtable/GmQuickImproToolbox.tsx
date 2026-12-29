/**
 * GmQuickImproToolbox — Compact zero-AI live GM improvisation toolbox (TOOL-02 / PERFORMANCE).
 * Orchestrator composing focused tab sub-panels under `./impro/`.
 * Location: src/app/session/playtable/GmQuickImproToolbox.tsx
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Lightning } from '@phosphor-icons/react';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import { Tabs, TabsList, TabsTrigger } from '../../../shared/ui/tabs';
import {
  buildInstantNpcLoreDraft,
  calculateEncounterBalance,
  calculateTravelAndWeather,
  generateDangerTierLoot,
  generateInstantNpcDraft,
  generateShopOrTavern,
  type InstantNpcDraft,
  type LiveToolCatalogItem,
  type LootDangerTier,
  type TravelBiome,
  type TravelMode,
} from '../../../domains/world/live-tools';
import {
  anchorPointFromLink,
  type WorldPlaceMapLinkVm,
  type WorldPlaceVm,
} from '../../../domains/world/places';
import type { LoreWorldSettings } from '../../../domains/lorekeeper';
import {
  assertSagaTreeNpcLevel,
  normalizeCombatRoleForProfile,
} from '../../../domains/rules/sagatree/npc-creature-power';
import { worldPlaceService } from '../../../infrastructure/world/world-place-service';
import { loadWorldProfileItemCatalog } from '../../../infrastructure/inventory/item-catalog-service';
import {
  createNpcCreatureDefinition,
  loadWorldProfileNpcCreatureCatalog,
} from '../../../infrastructure/npc-creature/npc-creature-service';
import {
  createArticle,
  fetchLoreBootstrap,
} from '../../../infrastructure/lorekeeper/lorekeeper-service';
import type { RevealTarget } from '../../../domains/session/knowledge';
import type { SessionTurnTimerState, TurnTimerAction } from '../../../domains/session/contracts/turn-timer';
import { useLocale } from '../../../lib/i18n';
import { useSessionTurnTimer } from './useSessionTurnTimer';
import {
  EMPTY_NAMING_TAGS,
  SECTION_ITEMS,
  genreLabelKey,
  isImproSection,
  parseBoundedInt,
  type ImproSection,
} from './impro/impro-helpers';
import { GmImproNpcTab } from './impro/GmImproNpcTab';
import { GmImproShopLootTab } from './impro/GmImproShopLootTab';
import { GmImproTravelTab } from './impro/GmImproTravelTab';
import { GmImproEncounterTab } from './impro/GmImproEncounterTab';
import { GmImproTimerTab } from './impro/GmImproTimerTab';

export type GmQuickImproToolboxProps = {
  readonly sagaPublicId: string;
  readonly worldProfileId: string | null;
  readonly turnTimer?: SessionTurnTimerState | null;
  readonly serverClockOffsetMs?: number;
  readonly timerBusy?: boolean;
  readonly timerError?: string | null;
  readonly onTimerCommand?: (input: { readonly action: TurnTimerAction; readonly durationSec?: number; readonly restart?: boolean }) => Promise<boolean>;
  readonly onRevealToParty?: (input: {
    factId: string; target: RevealTarget; title?: string; body?: string; visibility?: string; characterId?: string | null;
  }) => Promise<boolean>;
};

export function GmQuickImproToolbox({
  sagaPublicId, worldProfileId, turnTimer = null, serverClockOffsetMs = 0, timerBusy = false, timerError = null, onTimerCommand, onRevealToParty,
}: GmQuickImproToolboxProps) {
  const { locale, t } = useLocale();
  const [section, setSection] = useState<ImproSection>('npc');
  const [worldMeta, setWorldMeta] = useState<LoreWorldSettings | null>(null);
  const [existingNpcNames, setExistingNpcNames] = useState<string[]>([]);
  const [catalogItems, setCatalogItems] = useState<LiveToolCatalogItem[]>([]);
  const [places, setPlaces] = useState<WorldPlaceVm[]>([]);
  const [placeLinks, setPlaceLinks] = useState<WorldPlaceMapLinkVm[]>([]);

  // NPC state
  const [npcSeed, setNpcSeed] = useState(1);
  const [saveAlsoLore, setSaveAlsoLore] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const saveInFlightRef = useRef(false);
  const savedSeedKeyRef = useRef<string | null>(null);
  const savedStepsRef = useRef<{
    seedKey: string;
    npcCreated: boolean;
    npcName: string | null;
    secretCreated: boolean;
    partyCreated: boolean;
  } | null>(null);
  const pendingCreatedNamesRef = useRef<string[]>([]);
  const contextEpochRef = useRef(0);

  // Shop / Loot state
  const [shopMode, setShopMode] = useState<'shop' | 'loot'>('shop');
  const [lootTier, setLootTier] = useState<LootDangerTier>('standard');
  const [shopSeed, setShopSeed] = useState(1);

  // Travel state
  const [fromPlaceId, setFromPlaceId] = useState('');
  const [toPlaceId, setToPlaceId] = useState('');
  const [manualUnits, setManualUnits] = useState('12');
  const [biome, setBiome] = useState<TravelBiome>('wald');
  const [travelMode, setTravelMode] = useState<TravelMode>('foot');
  const [travelSeed, setTravelSeed] = useState(1);

  // Encounter state
  const [partyCount, setPartyCount] = useState('4');
  const [partyLevel, setPartyLevel] = useState('3');
  const [enemyCount, setEnemyCount] = useState('4');
  const [enemyLevel, setEnemyLevel] = useState('3');
  const [enemyRole, setEnemyRole] = useState<'standard' | 'elite' | 'boss'>('standard');

  // Turn Timer state (server-synced when onTimerCommand is provided; wall-clock local fallback otherwise)
  const syncedMode = typeof onTimerCommand === 'function';
  const syncedTimer = useSessionTurnTimer({ timer: syncedMode ? turnTimer : null, serverClockOffsetMs });
  const [timerPreset, setTimerPreset] = useState(60);
  const [secondsLeft, setSecondsLeft] = useState(60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerNotice, setTimerNotice] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const deadlineMsRef = useRef<number | null>(null);
  const secondsLeftRef = useRef(60);
  secondsLeftRef.current = secondsLeft;
  const expiredLabelRef = useRef('');
  expiredLabelRef.current = t('common.liveTools.gm.timer.expired');

  // Quick Spoiler Reveal state
  const [revealText, setRevealText] = useState('');
  const [revealState, setRevealState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  const revealInFlightRef = useRef(false);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Reset world/saga-scoped transient state immediately when switching contexts.
  useEffect(() => {
    contextEpochRef.current += 1;
    setWorldMeta(null);
    setExistingNpcNames([]);
    setCatalogItems([]);
    setPlaces([]);
    setPlaceLinks([]);
    setFromPlaceId('');
    setToPlaceId('');
    setSaveState('idle');
    setSaveMessage(null);
    setRevealText('');
    setRevealState('idle');
    savedSeedKeyRef.current = null;
    savedStepsRef.current = null;
    pendingCreatedNamesRef.current = [];
  }, [worldProfileId, sagaPublicId]);

  // Load active world metadata, NPC names, item catalog & Atlas places (best-effort, abort-safe)
  useEffect(() => {
    let active = true;
    if (sagaPublicId) {
      void fetchLoreBootstrap(sagaPublicId)
        .then((boot) => {
          if (!active) return;
          setWorldMeta(boot.worldSettings ?? null);
        })
        .catch(() => {
          if (active) setWorldMeta(null);
        });
    }

    if (!worldProfileId) {
      return () => {
        active = false;
      };
    }

    void loadWorldProfileNpcCreatureCatalog(worldProfileId)
      .then((records) => {
        if (!active) return;
        const names = records
          .map((r) => r.definition.name?.trim() ?? '')
          .filter(Boolean);
        setExistingNpcNames(names);
      })
      .catch(() => {
        if (active) setExistingNpcNames([]);
      });

    void loadWorldProfileItemCatalog(worldProfileId)
      .then((definitions) => {
        if (!active) return;
        const items: LiveToolCatalogItem[] = definitions
          .filter((d) => d.status === 'active')
          .map((d) => ({
            id: d.definition.id,
            name: d.definition.name,
            category: d.definition.kindKey ?? d.definition.type ?? null,
            basePrice: typeof d.definition.cost === 'number' ? d.definition.cost : null,
          }));
        setCatalogItems(items);
      })
      .catch(() => {
        if (active) setCatalogItems([]);
      });

    void Promise.all([
      worldPlaceService.listPlaces(worldProfileId, { sagaPublicId }),
      worldPlaceService.listMapLinks(worldProfileId, { sagaPublicId }),
    ])
      .then(([placeList, linkList]) => {
        if (!active) return;
        setPlaces(placeList);
        setPlaceLinks(linkList);
      })
      .catch(() => {
        if (active) {
          setPlaces([]);
          setPlaceLinks([]);
        }
      });

    return () => {
      active = false;
    };
  }, [worldProfileId, sagaPublicId]);

  // Turn timer interval (wall-clock based, pure state updates, cleared on unmount/pause)
  useEffect(() => {
    if (syncedMode || !timerRunning) {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      deadlineMsRef.current = null;
      if (syncedMode && timerRunning) setTimerRunning(false);
      return;
    }
    if (deadlineMsRef.current === null) {
      deadlineMsRef.current = Date.now() + secondsLeftRef.current * 1000;
    }
    timerRef.current = setInterval(() => {
      const deadline = deadlineMsRef.current;
      if (deadline === null) return;
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining <= 0) {
        if (timerRef.current) {
          clearInterval(timerRef.current);
          timerRef.current = null;
        }
        deadlineMsRef.current = null;
        setTimerRunning(false);
        setTimerNotice(expiredLabelRef.current);
      }
    }, 250);
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [syncedMode, timerRunning]);

  const effectiveGenre = worldMeta?.settingGenre ?? 'fantasy';
  const effectiveCurrency =
    worldMeta?.currencyLabel ??
    (effectiveGenre === 'cyberpunk' || effectiveGenre === 'sci-fi' ? 'Credits' : 'Gold');
  const effectiveNamingTags = worldMeta?.namingStyleTags ?? EMPTY_NAMING_TAGS;

  const npcDraft: InstantNpcDraft = useMemo(
    () =>
      generateInstantNpcDraft({
        settingGenre: effectiveGenre,
        namingStyleTags: effectiveNamingTags,
        existingNames: existingNpcNames,
        seed: `${sagaPublicId}:impro-npc:${npcSeed}`,
        locale,
      }),
    [effectiveGenre, effectiveNamingTags, existingNpcNames, sagaPublicId, npcSeed, locale],
  );

  const shopResult = useMemo(
    () =>
      generateShopOrTavern({
        settingGenre: effectiveGenre,
        currencyLabel: effectiveCurrency,
        catalogItems,
        stockSize: 5,
        seed: `${sagaPublicId}:impro-shop:${shopSeed}`,
        locale,
      }),
    [effectiveGenre, effectiveCurrency, catalogItems, sagaPublicId, shopSeed, locale],
  );

  const lootResult = useMemo(
    () =>
      generateDangerTierLoot({
        tier: lootTier,
        settingGenre: effectiveGenre,
        currencyLabel: effectiveCurrency,
        catalogItems,
        seed: `${sagaPublicId}:impro-loot:${lootTier}:${shopSeed}`,
        locale,
      }),
    [lootTier, effectiveGenre, effectiveCurrency, catalogItems, sagaPublicId, shopSeed, locale],
  );

  const locatedPlaces = useMemo(() => {
    const linkByPlace = new Map<string, WorldPlaceMapLinkVm>();
    for (const link of placeLinks) {
      if (!linkByPlace.has(link.placeId)) linkByPlace.set(link.placeId, link);
    }
    return places
      .map((place) => {
        const link = linkByPlace.get(place.id);
        const pt = link ? anchorPointFromLink(link) : null;
        return pt ? { id: place.id, name: place.name, mapId: link!.mapId, x: pt.x, y: pt.y } : null;
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  }, [places, placeLinks]);

  const fromPlace = useMemo(
    () => locatedPlaces.find((p) => p.id === fromPlaceId) ?? null,
    [locatedPlaces, fromPlaceId],
  );
  const toPlace = useMemo(
    () => locatedPlaces.find((p) => p.id === toPlaceId) ?? null,
    [locatedPlaces, toPlaceId],
  );
  const sameMapSelected = Boolean(fromPlace && toPlace && fromPlace.mapId === toPlace.mapId);
  const needsManualFallback =
    locatedPlaces.length < 2 ||
    Boolean((fromPlace && !toPlace) || (!fromPlace && toPlace)) ||
    Boolean(fromPlace && toPlace && fromPlace.mapId !== toPlace.mapId);
  const showCrossMapWarning =
    locatedPlaces.length >= 2 && Boolean(fromPlace || toPlace) && !sameMapSelected;

  const travelResult = useMemo(() => {
    const parsedDist = Number.parseFloat(manualUnits);
    const safeUnits = Number.isFinite(parsedDist) && parsedDist >= 0 ? parsedDist : 0;
    return calculateTravelAndWeather({
      from:
        sameMapSelected && fromPlace
          ? { name: fromPlace.name, x: fromPlace.x, y: fromPlace.y }
          : { name: t('common.liveTools.gm.travel.startFallback'), x: 0, y: 0 },
      to:
        sameMapSelected && toPlace
          ? { name: toPlace.name, x: toPlace.x, y: toPlace.y }
          : { name: t('common.liveTools.gm.travel.destinationFallback'), x: safeUnits, y: 0 },
      mapScale: 'world',
      biome,
      mode: travelMode,
      pace: 'normal',
      partySize: parseBoundedInt(partyCount, 4, 1, 20),
      settingGenre: effectiveGenre,
      seed: `${sagaPublicId}:impro-travel:${travelSeed}:${fromPlaceId}:${toPlaceId}`,
      locale,
    });
  }, [
    sameMapSelected,
    fromPlace,
    toPlace,
    manualUnits,
    biome,
    travelMode,
    partyCount,
    effectiveGenre,
    sagaPublicId,
    travelSeed,
    fromPlaceId,
    toPlaceId,
    locale,
    t,
  ]);

  const encounterResult = useMemo(() => {
    const pCount = parseBoundedInt(partyCount, 4, 1, 20);
    const pLevel = parseBoundedInt(partyLevel, 3, 1, 20);
    const eCount = parseBoundedInt(enemyCount, 4, 1, 40);
    const eLevel = parseBoundedInt(enemyLevel, 3, 1, 20);
    return calculateEncounterBalance({
      party: [{ level: pLevel, count: pCount }],
      enemies: [
        {
          name: t('common.liveTools.gm.encounter.enemyBar'),
          level: eLevel,
          role: enemyRole,
          count: eCount,
        },
      ],
    });
  }, [partyCount, partyLevel, enemyCount, enemyLevel, enemyRole, t]);

  const encounterChartData = useMemo(
    () => [
      {
        id: 'party',
        name: t('common.liveTools.gm.encounter.partyBar'),
        power: encounterResult.partyPower,
        fill: 'var(--primary)',
      },
      {
        id: 'enemy',
        name: t('common.liveTools.gm.encounter.enemyBar'),
        power: encounterResult.enemyPower,
        fill:
          encounterResult.difficulty === 'deadly'
            ? 'var(--destructive)'
            : encounterResult.difficulty === 'hard'
              ? 'var(--accent)'
              : 'var(--primary)',
      },
    ],
    [encounterResult, t],
  );

  const npcSeedKey = `${sagaPublicId}:${worldProfileId ?? 'personal'}:${npcSeed}`;
  const currentSteps = savedStepsRef.current?.seedKey === npcSeedKey ? savedStepsRef.current : null;
  const npcAlreadySaved =
    savedSeedKeyRef.current === npcSeedKey &&
    (!saveAlsoLore || !sagaPublicId || (currentSteps?.secretCreated && currentSteps?.partyCreated));

  const handleSaveNpc = async () => {
    if (saveInFlightRef.current || npcAlreadySaved) return;
    saveInFlightRef.current = true;
    const epoch = contextEpochRef.current;
    const seedKey = npcSeedKey;
    const draftSnapshot = npcDraft;
    setSaveState('saving');
    setSaveMessage(null);

    const steps =
      savedStepsRef.current?.seedKey === seedKey
        ? savedStepsRef.current
        : {
            seedKey,
            npcCreated: false,
            npcName: null as string | null,
            secretCreated: false,
            partyCreated: false,
          };
    savedStepsRef.current = steps;

    try {
      if (!steps.npcCreated) {
        const target = worldProfileId
          ? ({ scope: 'world', worldProfileId } as const)
          : ({ scope: 'personal' } as const);
        const created = await createNpcCreatureDefinition({
          target,
          draft: {
            name: draftSnapshot.name,
            description: draftSnapshot.savePayload.description,
            kind: 'npc',
            category: 'npc',
            sheetMode: 'compact',
            level: assertSagaTreeNpcLevel(parseBoundedInt(partyLevel, 1, 1, 20)),
            combatProfile: 'noncombat',
            combatRole: normalizeCombatRoleForProfile('noncombat', 'standard'),
            tags: [...draftSnapshot.savePayload.tags],
          },
        });
        if (!mountedRef.current || contextEpochRef.current !== epoch) return;
        steps.npcCreated = true;
        steps.npcName = created.definition.name;
        savedSeedKeyRef.current = seedKey;
        // Defer adding to existingNpcNames until Reroll so the displayed draft stays stable (R1-H1 / R2-M1).
        if (!pendingCreatedNamesRef.current.includes(created.definition.name)) {
          pendingCreatedNamesRef.current.push(created.definition.name);
        }
      }

      if (saveAlsoLore && sagaPublicId) {
        try {
          const loreDraft = buildInstantNpcLoreDraft(draftSnapshot, locale);
          // Write `gm_only` secret note BEFORE `party` article so a partial failure never leaves public lore without the GM secret (R1-M1).
          if (!steps.secretCreated) {
            if (loreDraft.gmSecretNote?.trim()) {
              await createArticle(sagaPublicId, {
                title: `${loreDraft.title} (${t('common.liveTools.gm.npc.secretLabel')})`,
                bodyMarkdown: loreDraft.gmSecretNote,
                visibility: 'gm_only',
                tags: [...loreDraft.tags, 'gm-secret'],
              });
              if (!mountedRef.current || contextEpochRef.current !== epoch) return;
            }
            steps.secretCreated = true;
          }
          if (!steps.partyCreated) {
            // Public face only — secretMotive NEVER goes into the party-visible article body.
            await createArticle(sagaPublicId, {
              title: loreDraft.title,
              bodyMarkdown: loreDraft.content,
              visibility: 'party',
              tags: [...loreDraft.tags],
            });
            if (!mountedRef.current || contextEpochRef.current !== epoch) return;
            steps.partyCreated = true;
          }
        } catch {
          if (mountedRef.current && contextEpochRef.current === epoch) {
            setSaveState('error');
            setSaveMessage(`${t('common.liveTools.gm.npc.savedLoreFailed')}: ${steps.npcName ?? draftSnapshot.name}`);
          }
          return;
        }
      }

      if (mountedRef.current && contextEpochRef.current === epoch) {
        setSaveState('saved');
        setSaveMessage(`${t('common.liveTools.gm.npc.saved')}: ${steps.npcName ?? draftSnapshot.name}`);
      }
    } catch (err) {
      if (mountedRef.current && contextEpochRef.current === epoch) {
        setSaveState('error');
        setSaveMessage(err instanceof Error ? err.message : t('common.actions.error'));
      }
    } finally {
      saveInFlightRef.current = false;
    }
  };

  const handleQuickReveal = async () => {
    const text = revealText.trim();
    if (!text || !onRevealToParty || revealInFlightRef.current) return;
    revealInFlightRef.current = true;
    const epoch = contextEpochRef.current;
    setRevealState('sending');
    try {
      const ok = await onRevealToParty({
        factId: `impro-reveal-${crypto.randomUUID()}`,
        target: { kind: 'players' },
        title: text.slice(0, 60),
        body: text,
        visibility: 'discovered',
      });
      if (!mountedRef.current || contextEpochRef.current !== epoch) return;
      if (ok) {
        setRevealText('');
        setRevealState('done');
      } else {
        setRevealState('error');
      }
    } catch {
      if (mountedRef.current && contextEpochRef.current === epoch) setRevealState('error');
    } finally {
      revealInFlightRef.current = false;
    }
  };

  const effectivePreset = syncedMode ? syncedTimer.durationSec : timerPreset;
  const effectiveSecondsLeft = syncedMode ? syncedTimer.secondsLeft : secondsLeft;
  const effectiveTimerRunning = syncedMode ? syncedTimer.isRunning : timerRunning;
  const timerDanger = syncedMode ? syncedTimer.isDanger : secondsLeft <= 10 && secondsLeft > 0;
  const timerDone = syncedMode ? syncedTimer.isExpired : secondsLeft === 0;
  const effectiveTimerNotice = syncedMode ? (syncedTimer.isExpired ? t('common.liveTools.gm.timer.expired') : null) : timerNotice;
  const timerTitle = t('common.liveTools.gm.timer.titleWithSeconds').replace('{seconds}', String(effectivePreset));

  return (
    <div
      className="@container w-full min-w-0 space-y-3 rounded-lg border border-border bg-card p-2.5 text-card-foreground"
      data-gm-quick-impro-toolbox="tool-02"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
            <Lightning className="h-4 w-4 shrink-0 text-primary" weight="regular" aria-hidden="true" />
            <span className="truncate">{t('common.liveTools.gm.title')}</span>
          </h3>
          <p className="text-xs text-muted-foreground">{t('common.liveTools.gm.subtitle')}</p>
        </div>
        <Badge variant="outline" className="shrink-0 text-xs">
          {t(genreLabelKey(effectiveGenre))}
        </Badge>
      </div>

      {/* Canonical Radix Tabs — full WAI-ARIA + roving tabindex + state preservation via forceMount */}
      <Tabs
        value={section}
        onValueChange={(value) => {
          if (isImproSection(value)) setSection(value);
        }}
        className="w-full min-w-0 space-y-2.5"
      >
        <TabsList
          aria-label={t('common.liveTools.gm.title')}
          className="grid h-auto w-full grid-cols-2 gap-1 p-1 @[240px]:grid-cols-3"
        >
          {SECTION_ITEMS.map((item) => (
            <TabsTrigger
              key={item.id}
              value={item.id}
              data-impro-section={item.id}
              className="min-h-11 min-w-0 px-2 text-xs leading-tight"
            >
              <span className="truncate">{t(item.labelKey)}</span>
            </TabsTrigger>
          ))}
        </TabsList>

        <GmImproNpcTab
          npcDraft={npcDraft}
          saveAlsoLore={saveAlsoLore}
          onSaveAlsoLoreChange={setSaveAlsoLore}
          saveState={saveState}
          saveMessage={saveMessage}
          npcAlreadySaved={npcAlreadySaved}
          onReroll={() => {
            if (pendingCreatedNamesRef.current.length > 0) {
              const createdBatch = pendingCreatedNamesRef.current;
              pendingCreatedNamesRef.current = [];
              setExistingNpcNames((prev) => {
                const next = [...prev];
                for (const name of createdBatch) {
                  if (!next.includes(name)) next.push(name);
                }
                return next;
              });
            }
            savedSeedKeyRef.current = null;
            savedStepsRef.current = null;
            setNpcSeed((s) => s + 1);
            setSaveState('idle');
            setSaveMessage(null);
          }}
          onSave={() => void handleSaveNpc()}
        />

        <GmImproShopLootTab
          shopMode={shopMode}
          onShopModeChange={setShopMode}
          lootTier={lootTier}
          onLootTierChange={setLootTier}
          shopResult={shopResult}
          lootResult={lootResult}
          onGenerate={() => setShopSeed((s) => s + 1)}
        />

        <GmImproTravelTab
          locatedPlaces={locatedPlaces}
          fromPlaceId={fromPlaceId}
          toPlaceId={toPlaceId}
          onFromPlaceChange={setFromPlaceId}
          onToPlaceChange={setToPlaceId}
          needsManualFallback={needsManualFallback}
          showCrossMapWarning={showCrossMapWarning}
          manualUnits={manualUnits}
          onManualUnitsChange={setManualUnits}
          biome={biome}
          onBiomeChange={setBiome}
          travelMode={travelMode}
          onTravelModeChange={setTravelMode}
          travelResult={travelResult}
          onReroll={() => setTravelSeed((s) => s + 1)}
        />

        <GmImproEncounterTab
          active={section === 'encounter'}
          partyCount={partyCount}
          onPartyCountChange={setPartyCount}
          partyLevel={partyLevel}
          onPartyLevelChange={setPartyLevel}
          enemyCount={enemyCount}
          onEnemyCountChange={setEnemyCount}
          enemyLevel={enemyLevel}
          onEnemyLevelChange={setEnemyLevel}
          enemyRole={enemyRole}
          onEnemyRoleChange={setEnemyRole}
          encounterResult={encounterResult}
          encounterChartData={encounterChartData}
        />

        <GmImproTimerTab
          timerTitle={timerTitle}
          timerPreset={effectivePreset}
          secondsLeft={effectiveSecondsLeft}
          timerRunning={effectiveTimerRunning}
          timerDanger={timerDanger}
          timerDone={timerDone}
          timerNotice={effectiveTimerNotice}
          timerBusy={syncedMode && timerBusy}
          timerError={syncedMode ? timerError : null}
          onSelectPreset={(preset) => {
            if (onTimerCommand) { void onTimerCommand({ action: 'reset', durationSec: preset }); return; }
            deadlineMsRef.current = null; setTimerRunning(false); setTimerPreset(preset); setSecondsLeft(preset); setTimerNotice(null);
          }}
          onToggle={() => {
            if (onTimerCommand) {
              if (syncedTimer.isRunning) void onTimerCommand({ action: 'pause' });
              else void onTimerCommand({ action: 'start', ...(syncedTimer.isExpired ? { durationSec: syncedTimer.durationSec, restart: true } : {}) });
              return;
            }
            setTimerNotice(null);
            if (timerRunning) {
              const deadline = deadlineMsRef.current;
              if (deadline !== null) setSecondsLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
              deadlineMsRef.current = null; setTimerRunning(false);
            } else {
              const baseSeconds = secondsLeft === 0 ? timerPreset : secondsLeft;
              if (secondsLeft === 0) setSecondsLeft(timerPreset);
              deadlineMsRef.current = Date.now() + baseSeconds * 1000; setTimerRunning(true);
            }
          }}
          onReset={() => {
            if (onTimerCommand) { void onTimerCommand({ action: 'reset', durationSec: effectivePreset }); return; }
            deadlineMsRef.current = null; setTimerRunning(false); setSecondsLeft(timerPreset); setTimerNotice(null);
          }}
        />
      </Tabs>

      {/* Quick Spoiler-Reveal strip (always reachable for GM) */}
      {onRevealToParty ? (
        <div className="space-y-1.5 border-t border-border pt-2.5">
          <Label
            htmlFor="impro-quick-reveal"
            className="flex items-center gap-1.5 text-xs font-semibold text-foreground"
          >
            <Eye className="h-4 w-4 text-primary" weight="regular" aria-hidden="true" />
            {t('common.liveTools.gm.reveal.title')}
          </Label>
          <div className="flex flex-col gap-1.5 @[260px]:flex-row">
            <Input
              id="impro-quick-reveal"
              value={revealText}
              onChange={(e) => {
                setRevealText(e.target.value);
                if (revealState !== 'idle') setRevealState('idle');
              }}
              placeholder={t('common.liveTools.gm.reveal.placeholder')}
              className="min-h-11 min-w-0 flex-1 text-xs"
            />
            <Button
              type="button"
              size="sm"
              className="min-h-11 shrink-0 px-3 text-xs"
              data-impro-reveal-button
              disabled={!revealText.trim() || revealState === 'sending'}
              onClick={() => void handleQuickReveal()}
            >
              {t('common.liveTools.gm.reveal.button')}
            </Button>
          </div>
          {revealState === 'done' ? (
            <p role="status" data-impro-reveal-status="done" className="text-xs text-foreground">
              {t('common.liveTools.gm.reveal.done')}
            </p>
          ) : revealState === 'error' ? (
            <p role="alert" data-impro-reveal-status="error" className="text-xs text-destructive">
              {t('common.liveTools.gm.reveal.error')}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
