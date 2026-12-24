/**
 * GmQuickImproToolbox — Compact zero-AI live GM improvisation toolbox (TOOL-02 / PERFORMANCE).
 * Location: src/app/session/playtable/GmQuickImproToolbox.tsx
 *
 * Satisfies CE-04 (instant deterministic ack), CE-05/CE-06 (inline pending/saved/error state),
 * CE-08 (state distinction), CE-10 (motion-reduce), CE-11 / AU-02 (44px touch targets),
 * CE-13 (compact density), and AU-CONTENT-WIDTH.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowCounterClockwise,
  CloudRain,
  Compass,
  Eye,
  Lightning,
  Pause,
  Play,
  Storefront,
  Sword,
  Timer,
  TreasureChest,
  UserPlus,
} from '@phosphor-icons/react';
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../../shared/ui/tabs';
import {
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
import { useLocale } from '../../../lib/i18n';

export type GmQuickImproToolboxProps = {
  readonly sagaPublicId: string;
  readonly worldProfileId: string | null;
  readonly onRevealToParty?: (input: {
    factId: string;
    target: RevealTarget;
    title?: string;
    body?: string;
    visibility?: string;
    characterId?: string | null;
  }) => Promise<boolean>;
};

type ImproSection = 'npc' | 'shop' | 'travel' | 'encounter' | 'timer';

const IMPRO_SECTIONS: readonly ImproSection[] = ['npc', 'shop', 'travel', 'encounter', 'timer'];

function isImproSection(value: string): value is ImproSection {
  return (IMPRO_SECTIONS as readonly string[]).includes(value);
}

const SECTION_ITEMS: readonly {
  readonly id: ImproSection;
  readonly labelKey:
    | 'common.liveTools.gm.sections.npc'
    | 'common.liveTools.gm.sections.shopLoot'
    | 'common.liveTools.gm.sections.travel'
    | 'common.liveTools.gm.sections.encounter'
    | 'common.liveTools.gm.sections.timer';
}[] = [
  { id: 'npc', labelKey: 'common.liveTools.gm.sections.npc' },
  { id: 'shop', labelKey: 'common.liveTools.gm.sections.shopLoot' },
  { id: 'travel', labelKey: 'common.liveTools.gm.sections.travel' },
  { id: 'encounter', labelKey: 'common.liveTools.gm.sections.encounter' },
  { id: 'timer', labelKey: 'common.liveTools.gm.sections.timer' },
];

const BIOME_OPTIONS: readonly TravelBiome[] = [
  'auto',
  'gras',
  'wald',
  'sumpf',
  'fels',
  'schnee',
  'sand',
  'wasser',
  'stadt',
  'erde',
];

const TRAVEL_MODES: readonly TravelMode[] = ['foot', 'mount', 'wagon', 'ship', 'vehicle', 'airship'];

const EMPTY_NAMING_TAGS: readonly string[] = [];

const SELECT_CLS =
  'min-h-11 w-full min-w-0 rounded-md border border-input bg-input-background px-2 text-xs text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30';

const TOOLTIP_STYLE = {
  backgroundColor: 'var(--popover)',
  borderColor: 'var(--border)',
  borderRadius: '8px',
  color: 'var(--popover-foreground)',
  fontSize: '12px',
} as const;

const TOOLTIP_TEXT_STYLE = {
  color: 'var(--popover-foreground)',
} as const;

function parseBoundedInt(raw: string, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

function genreLabelKey(genre: string) {
  switch (genre) {
    case 'sci-fi':
      return 'common.liveTools.gm.genres.sci-fi' as const;
    case 'cyberpunk':
      return 'common.liveTools.gm.genres.cyberpunk' as const;
    case 'horror':
      return 'common.liveTools.gm.genres.horror' as const;
    case 'historical':
      return 'common.liveTools.gm.genres.historical' as const;
    case 'custom':
      return 'common.liveTools.gm.genres.custom' as const;
    case 'fantasy':
    default:
      return 'common.liveTools.gm.genres.fantasy' as const;
  }
}

function biomeLabelKey(biome: TravelBiome) {
  switch (biome) {
    case 'auto':
      return 'common.liveTools.gm.travel.biomes.auto' as const;
    case 'gras':
      return 'common.liveTools.gm.travel.biomes.gras' as const;
    case 'wald':
      return 'common.liveTools.gm.travel.biomes.wald' as const;
    case 'sumpf':
      return 'common.liveTools.gm.travel.biomes.sumpf' as const;
    case 'fels':
      return 'common.liveTools.gm.travel.biomes.fels' as const;
    case 'schnee':
      return 'common.liveTools.gm.travel.biomes.schnee' as const;
    case 'sand':
      return 'common.liveTools.gm.travel.biomes.sand' as const;
    case 'wasser':
      return 'common.liveTools.gm.travel.biomes.wasser' as const;
    case 'stadt':
      return 'common.liveTools.gm.travel.biomes.stadt' as const;
    case 'erde':
      return 'common.liveTools.gm.travel.biomes.erde' as const;
  }
}

function travelModeLabelKey(mode: TravelMode) {
  switch (mode) {
    case 'foot':
      return 'common.liveTools.gm.travel.modes.foot' as const;
    case 'mount':
      return 'common.liveTools.gm.travel.modes.mount' as const;
    case 'wagon':
      return 'common.liveTools.gm.travel.modes.wagon' as const;
    case 'ship':
      return 'common.liveTools.gm.travel.modes.ship' as const;
    case 'vehicle':
      return 'common.liveTools.gm.travel.modes.vehicle' as const;
    case 'airship':
      return 'common.liveTools.gm.travel.modes.airship' as const;
  }
}

function enemyRoleLabelKey(role: 'standard' | 'elite' | 'boss') {
  switch (role) {
    case 'elite':
      return 'common.liveTools.gm.encounter.roles.elite' as const;
    case 'boss':
      return 'common.liveTools.gm.encounter.roles.boss' as const;
    case 'standard':
    default:
      return 'common.liveTools.gm.encounter.roles.standard' as const;
  }
}

export function GmQuickImproToolbox({
  sagaPublicId,
  worldProfileId,
  onRevealToParty,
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
  const savedNpcSignatureRef = useRef<string | null>(null);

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

  // Turn Timer state (wall-clock deadline prevents drift and side-effects inside updaters)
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
    savedNpcSignatureRef.current = null;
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
    if (!timerRunning) {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      deadlineMsRef.current = null;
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
  }, [timerRunning]);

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

  const npcSignature = `${sagaPublicId}:${worldProfileId ?? 'personal'}:${npcSeed}:${npcDraft.name}`;
  const npcAlreadySaved = savedNpcSignatureRef.current === npcSignature;

  const handleSaveNpc = async () => {
    if (saveInFlightRef.current || npcAlreadySaved) return;
    saveInFlightRef.current = true;
    setSaveState('saving');
    setSaveMessage(null);
    let createdName: string | null = null;
    try {
      const target = worldProfileId
        ? ({ scope: 'world', worldProfileId } as const)
        : ({ scope: 'personal' } as const);
      const created = await createNpcCreatureDefinition({
        target,
        draft: {
          name: npcDraft.name,
          description: npcDraft.savePayload.description,
          kind: 'npc',
          category: 'npc',
          sheetMode: 'compact',
          level: assertSagaTreeNpcLevel(parseBoundedInt(partyLevel, 1, 1, 20)),
          combatProfile: 'noncombat',
          combatRole: normalizeCombatRoleForProfile('noncombat', 'standard'),
          tags: [...npcDraft.savePayload.tags],
        },
      });
      createdName = created.definition.name;
      savedNpcSignatureRef.current = npcSignature;
      if (mountedRef.current) {
        setExistingNpcNames((prev) =>
          prev.includes(created.definition.name) ? prev : [...prev, created.definition.name],
        );
      }

      if (saveAlsoLore && sagaPublicId) {
        try {
          // Strictly save public face only — secretMotive NEVER goes into party article body.
          await createArticle(sagaPublicId, {
            title: npcDraft.name,
            bodyMarkdown: locale === 'en' ? npcDraft.summaryEn : npcDraft.summaryDe,
            visibility: 'party',
            tags: [...npcDraft.savePayload.tags],
          });
        } catch (loreErr) {
          if (mountedRef.current) {
            const detail = loreErr instanceof Error ? ` (${loreErr.message})` : '';
            setSaveState('error');
            setSaveMessage(`${t('common.liveTools.gm.npc.savedLoreFailed')}: ${createdName}${detail}`);
          }
          return;
        }
      }

      if (mountedRef.current) {
        setSaveState('saved');
        setSaveMessage(`${t('common.liveTools.gm.npc.saved')}: ${createdName}`);
      }
    } catch (err) {
      if (mountedRef.current) {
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
    setRevealState('sending');
    try {
      const ok = await onRevealToParty({
        factId: `impro-reveal-${crypto.randomUUID()}`,
        target: { kind: 'players' },
        title: text.slice(0, 60),
        body: text,
        visibility: 'discovered',
      });
      if (!mountedRef.current) return;
      if (ok) {
        setRevealText('');
        setRevealState('done');
      } else {
        setRevealState('error');
      }
    } catch {
      if (mountedRef.current) setRevealState('error');
    } finally {
      revealInFlightRef.current = false;
    }
  };

  const timerDanger = secondsLeft <= 10 && secondsLeft > 0;
  const timerDone = secondsLeft === 0;
  const timerTitle = t('common.liveTools.gm.timer.titleWithSeconds').replace(
    '{seconds}',
    String(timerPreset),
  );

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
        <Badge variant="outline" className="shrink-0 text-[11px]">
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

        <TabsContent
          value="npc"
          forceMount
          className="mt-0 space-y-2.5 data-[state=inactive]:hidden"
          data-impro-panel="npc"
        >
          <div className="rounded-md border border-border bg-background p-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <p className="text-sm font-bold text-foreground" data-impro-npc-name>
                {npcDraft.name}
              </p>
              <Badge variant="secondary" className="text-[11px]">
                {npcDraft.namingStyleUsed}
              </Badge>
            </div>
            <p className="mt-0.5 font-medium text-muted-foreground">{npcDraft.roleOrProfession}</p>
            <p className="mt-1.5 text-foreground">
              <span className="font-semibold">{t('common.liveTools.gm.npc.traitLabel')}:</span>{' '}
              {npcDraft.notableTrait}
            </p>
            <p className="mt-1 text-foreground">
              <span className="font-semibold">{t('common.liveTools.gm.npc.quirkLabel')}:</span>{' '}
              {npcDraft.speechQuirk}
            </p>
            {npcDraft.secretMotive ? (
              <p className="mt-1.5 rounded border border-accent/50 bg-accent/10 px-2 py-1 text-foreground">
                <span className="font-semibold">{t('common.liveTools.gm.npc.secretLabel')}:</span>{' '}
                {npcDraft.secretMotive}
              </p>
            ) : null}
          </div>

          <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border bg-background px-2.5 text-xs text-foreground">
            <input
              type="checkbox"
              checked={saveAlsoLore}
              onChange={(e) => setSaveAlsoLore(e.target.checked)}
              className="h-4 w-4 shrink-0 accent-primary"
            />
            <span className="min-w-0 leading-snug">{t('common.liveTools.gm.npc.saveLoreToggle')}</span>
          </label>

          <div className="flex flex-col gap-2 @[240px]:flex-row">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 min-w-0 flex-1 gap-1.5 text-xs"
              data-impro-npc-reroll
              onClick={() => {
                setNpcSeed((s) => s + 1);
                setSaveState('idle');
                setSaveMessage(null);
              }}
            >
              <ArrowCounterClockwise className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
              <span className="truncate">{t('common.liveTools.gm.npc.generate')}</span>
            </Button>
            <Button
              type="button"
              className="min-h-11 min-w-0 flex-1 gap-1.5 text-xs"
              disabled={saveState === 'saving' || npcAlreadySaved}
              data-impro-save-npc
              onClick={() => void handleSaveNpc()}
            >
              <UserPlus className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
              <span className="truncate">
                {saveState === 'saving'
                  ? t('common.liveTools.gm.npc.saving')
                  : t('common.liveTools.gm.npc.saveWorld')}
              </span>
            </Button>
          </div>
          {saveMessage ? (
            <p
              role={saveState === 'error' ? 'alert' : 'status'}
              data-impro-save-status={saveState}
              className={`rounded-md border px-2 py-1.5 text-xs ${
                saveState === 'error'
                  ? 'border-destructive/50 bg-destructive/10 text-foreground'
                  : 'border-primary/40 bg-primary/10 text-foreground'
              }`}
            >
              {saveMessage}
            </p>
          ) : null}
        </TabsContent>

        <TabsContent
          value="shop"
          forceMount
          className="mt-0 space-y-2.5 data-[state=inactive]:hidden"
          data-impro-panel="shop"
        >
          <div className="flex flex-col gap-1.5 @[240px]:flex-row">
            <Button
              type="button"
              size="sm"
              variant={shopMode === 'shop' ? 'default' : 'outline'}
              className="min-h-11 min-w-0 flex-1 gap-1.5 text-xs"
              onClick={() => setShopMode('shop')}
            >
              <Storefront className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
              <span className="truncate">{t('common.liveTools.gm.shop.modeShop')}</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant={shopMode === 'loot' ? 'default' : 'outline'}
              className="min-h-11 min-w-0 flex-1 gap-1.5 text-xs"
              onClick={() => setShopMode('loot')}
            >
              <TreasureChest className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
              <span className="truncate">{t('common.liveTools.gm.shop.modeLoot')}</span>
            </Button>
          </div>

          {shopMode === 'loot' ? (
            <div className="grid grid-cols-2 gap-1 @[260px]:grid-cols-4">
              {(['low', 'standard', 'high', 'boss'] as const).map((tier) => (
                <Button
                  key={tier}
                  type="button"
                  size="sm"
                  variant={lootTier === tier ? 'default' : 'outline'}
                  className="min-h-11 px-2 text-xs"
                  onClick={() => setLootTier(tier)}
                >
                  {t(
                    tier === 'low'
                      ? 'common.liveTools.gm.shop.tierLow'
                      : tier === 'standard'
                        ? 'common.liveTools.gm.shop.tierStandard'
                        : tier === 'high'
                          ? 'common.liveTools.gm.shop.tierHigh'
                          : 'common.liveTools.gm.shop.tierBoss',
                  )}
                </Button>
              ))}
            </div>
          ) : null}

          <div className="rounded-md border border-border bg-background p-2.5 text-xs">
            {shopMode === 'shop' ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold text-foreground">{shopResult.venueName}</p>
                  <Badge variant="outline" className="text-[11px]">
                    {shopResult.venueKind}
                  </Badge>
                </div>
                <p className="mt-1 text-muted-foreground">{shopResult.atmosphere}</p>
                <ul className="mt-2 space-y-1">
                  {shopResult.stock.map((entry, idx) => (
                    <li
                      key={`${entry.name}-${idx}`}
                      className="flex items-center justify-between gap-2 border-t border-border/60 pt-1"
                    >
                      <span className="min-w-0 truncate text-foreground">
                        {entry.name}
                        {entry.fromWorldCatalog ? (
                          <span className="ml-1 inline-flex rounded bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                            {t('common.liveTools.gm.shop.catalogBadge')}
                          </span>
                        ) : null}
                      </span>
                      <span className="shrink-0 font-mono text-xs font-semibold text-foreground">
                        {entry.price} {entry.currencyLabel}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <>
                <p className="font-bold text-foreground">
                  {lootResult.currencyAmount} {lootResult.currencyLabel}
                </p>
                <ul className="mt-2 space-y-1">
                  {lootResult.items.map((item, idx) => (
                    <li
                      key={`${item.name}-${idx}`}
                      className="flex items-center justify-between gap-2 border-t border-border/60 pt-1"
                    >
                      <span className="min-w-0 truncate text-foreground">
                        {item.quantity}× {item.name}
                      </span>
                      <span className="shrink-0 font-mono text-xs text-muted-foreground">
                        ~{item.estimatedValue} {item.currencyLabel}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>

          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full text-xs"
            onClick={() => setShopSeed((s) => s + 1)}
          >
            {t('common.liveTools.gm.shop.generate')}
          </Button>
        </TabsContent>

        <TabsContent
          value="travel"
          forceMount
          className="mt-0 space-y-2.5 data-[state=inactive]:hidden"
          data-impro-panel="travel"
        >
          {locatedPlaces.length >= 2 ? (
            <div className="grid grid-cols-1 gap-2 @[260px]:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="impro-from-place" className="text-xs">
                  {t('common.liveTools.gm.travel.from')}
                </Label>
                <select
                  id="impro-from-place"
                  value={fromPlaceId}
                  onChange={(e) => setFromPlaceId(e.target.value)}
                  className={SELECT_CLS}
                >
                  <option value="">—</option>
                  {locatedPlaces.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="impro-to-place" className="text-xs">
                  {t('common.liveTools.gm.travel.to')}
                </Label>
                <select
                  id="impro-to-place"
                  value={toPlaceId}
                  onChange={(e) => setToPlaceId(e.target.value)}
                  className={SELECT_CLS}
                >
                  <option value="">—</option>
                  {locatedPlaces.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : null}

          {needsManualFallback ? (
            <div className="space-y-1.5">
              {locatedPlaces.length >= 2 && (fromPlace || toPlace) && !sameMapSelected ? (
                <p
                  role="status"
                  className="rounded-md border border-accent/50 bg-accent/10 px-2 py-1 text-xs text-foreground"
                >
                  {t('common.liveTools.gm.travel.crossMapFallback')}
                </p>
              ) : null}
              <div className="space-y-1">
                <Label htmlFor="impro-manual-units" className="text-xs">
                  {t('common.liveTools.gm.travel.distanceLabel')}
                </Label>
                <Input
                  id="impro-manual-units"
                  type="number"
                  min={0}
                  value={manualUnits}
                  onChange={(e) => setManualUnits(e.target.value)}
                  className="min-h-11 text-xs"
                />
              </div>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-2 @[260px]:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="impro-biome" className="text-xs">
                {t('common.liveTools.gm.travel.biome')}
              </Label>
              <select
                id="impro-biome"
                value={biome}
                onChange={(e) => setBiome(e.target.value as TravelBiome)}
                className={SELECT_CLS}
              >
                {BIOME_OPTIONS.map((b) => (
                  <option key={b} value={b}>
                    {t(biomeLabelKey(b))}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="impro-mode" className="text-xs">
                {t('common.liveTools.gm.travel.mode')}
              </Label>
              <select
                id="impro-mode"
                value={travelMode}
                onChange={(e) => setTravelMode(e.target.value as TravelMode)}
                className={SELECT_CLS}
              >
                {TRAVEL_MODES.map((m) => (
                  <option key={m} value={m}>
                    {t(travelModeLabelKey(m))}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-md border border-border bg-background p-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1 font-bold text-foreground">
                <Compass className="h-4 w-4 text-primary" weight="regular" aria-hidden="true" />
                {travelResult.distanceKm} km
              </span>
              <span className="font-mono text-foreground">
                {travelResult.durationHours} {t('common.liveTools.gm.travel.hours')} ·{' '}
                {travelResult.durationDays} {t('common.liveTools.gm.travel.days')} ·{' '}
                {travelResult.rationsNeeded} {t('common.liveTools.gm.travel.rations')}
              </span>
            </div>
            <p className="mt-1.5 flex items-center gap-1.5 text-foreground">
              <CloudRain className="h-4 w-4 shrink-0 text-primary" weight="regular" aria-hidden="true" />
              <span>{travelResult.weather}</span>
            </p>
            {travelResult.incompatibleModeBiome ? (
              <p className="mt-1.5 rounded border border-accent/50 bg-accent/10 px-2 py-1 text-foreground">
                {t('common.liveTools.gm.travel.incompatible')}
              </p>
            ) : null}
            {travelResult.event ? (
              <p className="mt-1.5 border-t border-border/60 pt-1.5 text-muted-foreground">
                <strong className="text-foreground">{travelResult.event.title}:</strong>{' '}
                {travelResult.event.detail} ({travelResult.event.mechanicalHint})
              </p>
            ) : null}
          </div>

          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full text-xs"
            onClick={() => setTravelSeed((s) => s + 1)}
          >
            {t('common.liveTools.gm.npc.generate')}
          </Button>
        </TabsContent>

        <TabsContent
          value="encounter"
          forceMount
          className="mt-0 space-y-2.5 data-[state=inactive]:hidden"
          data-impro-panel="encounter"
        >
          <div className="grid grid-cols-1 gap-2 @[260px]:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="impro-party-count" className="text-xs">
                {t('common.liveTools.gm.encounter.partyCount')}
              </Label>
              <Input
                id="impro-party-count"
                type="number"
                min={1}
                max={20}
                value={partyCount}
                onChange={(e) => setPartyCount(e.target.value)}
                className="min-h-11 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="impro-party-level" className="text-xs">
                {t('common.liveTools.gm.encounter.partyLevel')}
              </Label>
              <Input
                id="impro-party-level"
                type="number"
                min={1}
                max={20}
                value={partyLevel}
                onChange={(e) => setPartyLevel(e.target.value)}
                className="min-h-11 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="impro-enemy-count" className="text-xs">
                {t('common.liveTools.gm.encounter.enemyCount')}
              </Label>
              <Input
                id="impro-enemy-count"
                type="number"
                min={1}
                max={40}
                value={enemyCount}
                onChange={(e) => setEnemyCount(e.target.value)}
                className="min-h-11 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="impro-enemy-level" className="text-xs">
                {t('common.liveTools.gm.encounter.enemyLevel')}
              </Label>
              <Input
                id="impro-enemy-level"
                type="number"
                min={1}
                max={20}
                value={enemyLevel}
                onChange={(e) => setEnemyLevel(e.target.value)}
                className="min-h-11 text-xs"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="impro-enemy-role" className="text-xs">
              {t('common.liveTools.gm.encounter.enemyRole')}
            </Label>
            <select
              id="impro-enemy-role"
              value={enemyRole}
              onChange={(e) => setEnemyRole(e.target.value as 'standard' | 'elite' | 'boss')}
              className={SELECT_CLS}
            >
              {(['standard', 'elite', 'boss'] as const).map((role) => (
                <option key={role} value={role}>
                  {t(enemyRoleLabelKey(role))}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-md border border-border bg-background p-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-bold text-foreground">
                <Sword className="h-4 w-4 text-primary" weight="regular" aria-hidden="true" />
                {locale === 'en' ? encounterResult.labelEn : encounterResult.labelDe}
              </span>
              <Badge
                variant={encounterResult.difficulty === 'deadly' ? 'destructive' : 'secondary'}
                className="font-mono text-xs"
              >
                {encounterResult.ratio}×
              </Badge>
            </div>
            <div className="mt-2 h-24 w-full min-w-0" data-impro-encounter-chart>
              {section === 'encounter' ? (
                <ResponsiveContainer width="100%" height="100%" minWidth={150} minHeight={96}>
                  <BarChart
                    data={encounterChartData}
                    layout="vertical"
                    margin={{ top: 4, right: 12, bottom: 4, left: 4 }}
                  >
                    <XAxis type="number" hide />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={52}
                      tick={{ fontSize: 11, fill: 'var(--foreground)' }}
                    />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      itemStyle={TOOLTIP_TEXT_STYLE}
                      labelStyle={TOOLTIP_TEXT_STYLE}
                      cursor={{ fill: 'var(--muted)', opacity: 0.35 }}
                    />
                    <Bar dataKey="power" radius={[0, 4, 4, 0]} isAnimationActive={false}>
                      {encounterChartData.map((entry) => (
                        <Cell key={entry.id} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : null}
            </div>
            <p className="mt-1 text-muted-foreground">
              {locale === 'en' ? encounterResult.recommendationEn : encounterResult.recommendationDe}
            </p>
          </div>
        </TabsContent>

        <TabsContent
          value="timer"
          forceMount
          className="mt-0 space-y-2.5 data-[state=inactive]:hidden"
          data-impro-panel="timer"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-background p-3">
            <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Timer className="h-4 w-4 text-primary" weight="regular" aria-hidden="true" />
              {timerTitle}
            </span>
            <span
              data-impro-timer-display
              className={`font-mono text-2xl font-bold tabular-nums ${
                timerDone || timerDanger ? 'text-destructive' : 'text-foreground'
              }`}
            >
              {String(secondsLeft).padStart(2, '0')}s
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[30, 60, 90].map((preset) => (
              <Button
                key={preset}
                type="button"
                size="sm"
                variant={timerPreset === preset ? 'default' : 'outline'}
                className="min-h-11 min-w-11 flex-1 font-mono text-xs"
                onClick={() => {
                  deadlineMsRef.current = null;
                  setTimerRunning(false);
                  setTimerPreset(preset);
                  setSecondsLeft(preset);
                  setTimerNotice(null);
                }}
              >
                {preset}s
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="min-h-11 min-w-0 flex-1 gap-1.5 text-xs"
              data-impro-timer-toggle
              onClick={() => {
                setTimerNotice(null);
                if (timerRunning) {
                  const deadline = deadlineMsRef.current;
                  if (deadline !== null) {
                    setSecondsLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
                  }
                  deadlineMsRef.current = null;
                  setTimerRunning(false);
                } else {
                  const baseSeconds = secondsLeft === 0 ? timerPreset : secondsLeft;
                  if (secondsLeft === 0) setSecondsLeft(timerPreset);
                  deadlineMsRef.current = Date.now() + baseSeconds * 1000;
                  setTimerRunning(true);
                }
              }}
            >
              {timerRunning ? (
                <>
                  <Pause className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
                  <span>{t('common.liveTools.gm.timer.pause')}</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
                  <span>{t('common.liveTools.gm.timer.start')}</span>
                </>
              )}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 min-w-0 flex-1 gap-1.5 text-xs"
              data-impro-timer-reset
              onClick={() => {
                deadlineMsRef.current = null;
                setTimerRunning(false);
                setSecondsLeft(timerPreset);
                setTimerNotice(null);
              }}
            >
              <ArrowCounterClockwise className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
              <span>{t('common.liveTools.gm.timer.reset')}</span>
            </Button>
          </div>
          {timerNotice ? (
            <p role="status" aria-live="polite" className="text-center text-xs font-semibold text-destructive">
              {timerNotice}
            </p>
          ) : null}
        </TabsContent>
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
