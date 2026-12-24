/**
 * World-adaptive deterministic Shop / Tavern / Loot generator (TOOL-01).
 * Uses live world item catalog entries when provided, with genre fallback staples.
 * Pure domain module — zero LLM, zero React, zero DB/HTTP imports.
 * Location: src/domains/world/live-tools/shop-loot.ts
 */
import {
  defaultCurrencyForGenre,
  isWorldSettingGenre,
  type WorldSettingGenre,
} from '../setting-presets.ts';
import {
  createLiveToolsRng,
  normalizeLiveToolsLocale,
  pickManyUnique,
  pickOne,
  rollInt,
  type LiveToolsLocale,
} from './rng.ts';

export type LootDangerTier = 'low' | 'standard' | 'high' | 'boss';

export type LiveToolCatalogItem = {
  readonly id?: string;
  readonly name: string;
  readonly category?: string | null;
  readonly basePrice?: number | null;
  readonly rarity?: string | null;
  readonly description?: string | null;
};

export type ShopStockEntry = {
  readonly definitionId?: string;
  readonly name: string;
  readonly category: string;
  readonly price: number;
  readonly currencyLabel: string;
  readonly quantity: number;
  readonly fromWorldCatalog: boolean;
};

export type ShopOrTavernResult = {
  readonly venueName: string;
  readonly venueKind: string;
  readonly settingGenre: WorldSettingGenre;
  readonly currencyLabel: string;
  readonly proprietorName: string;
  readonly atmosphere: string;
  readonly stock: readonly ShopStockEntry[];
  readonly rumors: readonly string[];
};

export type LootItemEntry = {
  readonly definitionId?: string;
  readonly name: string;
  readonly quantity: number;
  readonly estimatedValue: number;
  readonly currencyLabel: string;
  readonly fromWorldCatalog: boolean;
};

export type DangerTierLootResult = {
  readonly tier: LootDangerTier;
  readonly settingGenre: WorldSettingGenre;
  readonly currencyAmount: number;
  readonly currencyLabel: string;
  readonly items: readonly LootItemEntry[];
  readonly handoffItems: readonly {
    readonly definitionId?: string;
    readonly name: string;
    readonly quantity: number;
    readonly estimatedValue: number;
  }[];
};

type BilingualText = { readonly de: string; readonly en: string };
type GenderedNoun = { readonly de: string; readonly en: string; readonly gender?: 'm' | 'f' | 'n' };
type VenuePrefix = { readonly de: string; readonly deFem?: string; readonly en: string };
type GenreVenuePack = {
  readonly venueKinds: readonly BilingualText[];
  readonly prefixes: readonly VenuePrefix[];
  readonly nouns: readonly GenderedNoun[];
  readonly atmospheres: readonly BilingualText[];
  readonly rumors: readonly BilingualText[];
  readonly staples: readonly { readonly nameDe: string; readonly nameEn: string; readonly category: string; readonly basePrice: number }[];
  readonly proprietors: readonly string[];
};

const GENRE_VENUE_PACKS: Readonly<Record<WorldSettingGenre, GenreVenuePack>> = {
  fantasy: {
    venueKinds: [
      { de: 'Taverne', en: 'Tavern' },
      { de: 'Schmiede', en: 'Smithy' },
      { de: 'Alchemist', en: 'Alchemist' },
      { de: 'Krämerladen', en: 'General Store' },
    ],
    prefixes: [
      { de: 'Zum Goldenen', deFem: 'Zur Goldenen', en: 'The Golden' },
      { de: 'Zum Rostigen', deFem: 'Zur Rostigen', en: 'The Rusty' },
      { de: 'Zum Silbernen', deFem: 'Zur Silbernen', en: 'The Silver' },
      { de: 'Zum Schwarzen', deFem: 'Zur Schwarzen', en: 'The Black' },
    ],
    nouns: [
      { de: 'Amboss', en: 'Anvil', gender: 'm' },
      { de: 'Kessel', en: 'Cauldron', gender: 'm' },
      { de: 'Hirsch', en: 'Stag', gender: 'm' },
      { de: 'Anker', en: 'Anchor', gender: 'm' },
      { de: 'Laterne', en: 'Lantern', gender: 'f' },
    ],
    atmospheres: [
      { de: 'Kaminfeuer knistert, es riecht nach Eintopf und feuchter Wolle.', en: 'A hearth crackles beside the scent of stew and damp wool.' },
      { de: 'Hammerschläge hallen aus der Hinterkammer, Funken tanzen über dem Amboss.', en: 'Hammer blows echo from the back room as sparks dance over the anvil.' },
      { de: 'Regale voller Glasflaschen klirren leise bei jedem Schritt.', en: 'Shelves of glass phials clink softly with every footstep.' },
    ],
    rumors: [
      { de: 'Eine Karawane ist seit drei Tagen an der alten Brücke überfällig.', en: 'A caravan is three days overdue at the old stone bridge.' },
      { de: 'Im Keller des Rathauses soll eine vermauerte Tür entdeckt worden sein.', en: 'Workers supposedly found a bricked-up doorway beneath the town hall.' },
      { de: 'Die Wache bezahlt Schweigegeld für Informationen zu einer roten Laterne.', en: 'The watch is paying quietly for leads on a red lantern.' },
    ],
    staples: [
      { nameDe: 'Reiseproviant (3 Tage)', nameEn: 'Travel Rations (3 days)', category: 'consumable', basePrice: 6 },
      { nameDe: 'Heiltrank (klein)', nameEn: 'Minor Healing Potion', category: 'potion', basePrice: 25 },
      { nameDe: 'Hanfseil (15m)', nameEn: 'Hemp Rope (15m)', category: 'gear', basePrice: 4 },
      { nameDe: 'Sturmlaterne', nameEn: 'Storm Lantern', category: 'gear', basePrice: 12 },
      { nameDe: 'Dietrich-Set', nameEn: 'Lockpick Set', category: 'tool', basePrice: 18 },
      { nameDe: 'Kurzschwert', nameEn: 'Short Sword', category: 'weapon', basePrice: 30 },
    ],
    proprietors: ['Bram Keller', 'Hilde Eisenbart', 'Alessio Marino', 'Yasmin Haddad', 'Torsten Nordwind'],
  },
  'sci-fi': {
    venueKinds: [
      { de: 'Versorgungs-Deck', en: 'Supply Deck' },
      { de: 'Dock-Werkstatt', en: 'Dock Workshop' },
      { de: 'Med-Bay-Ausgabe', en: 'Med-Bay Dispensary' },
      { de: 'Orbital-Bar', en: 'Orbital Bar' },
    ],
    prefixes: [
      { de: 'Dock 7 —', en: 'Dock 7 —' },
      { de: 'Sektor', en: 'Sector' },
      { de: 'Nova', en: 'Nova' },
      { de: 'Ion', en: 'Ion' },
    ],
    nouns: [
      { de: 'Schleuse', en: 'Airlock' },
      { de: 'Vektor', en: 'Vector' },
      { de: 'Relais', en: 'Relay' },
      { de: 'Kompass', en: 'Compass' },
    ],
    atmospheres: [
      { de: 'Brummende Luftfilter und kaltes LED-Licht über versiegelten Frachtkisten.', en: 'Humming air scrubbers and cold LED strips over sealed cargo crates.' },
      { de: 'Der Boden vibriert leicht unter dem Takt der Andockklammern.', en: 'The deck vibrates faintly to the rhythm of docking clamps.' },
    ],
    rumors: [
      { de: 'Ein Frachter aus dem Außenring sendet ein leeres Notsignal.', en: 'A freighter from the outer rim is broadcasting an empty distress beacon.' },
      { de: 'Die Zoll-KI hat heute Morgen alle Prioritätsfreigaben zurückgesetzt.', en: 'Customs AI silently reset every priority clearance this morning.' },
    ],
    staples: [
      { nameDe: 'Med-Gel-Kapsel', nameEn: 'Med-Gel Capsule', category: 'medical', basePrice: 35 },
      { nameDe: 'Fusions-Energiezelle', nameEn: 'Fusion Power Cell', category: 'tech', basePrice: 20 },
      { nameDe: 'Vakuum-Flickkit', nameEn: 'Vacuum Patch Kit', category: 'gear', basePrice: 15 },
      { nameDe: 'Kurzstrecken-Commlink', nameEn: 'Short-Range Commlink', category: 'tech', basePrice: 40 },
      { nameDe: 'Rations-Pack (5 Tage)', nameEn: 'Ration Pack (5 days)', category: 'consumable', basePrice: 12 },
    ],
    proprietors: ['Maren Sato', 'Keln \'Mora', 'Kenji Vance', 'Qira \'Tahl'],
  },
  cyberpunk: {
    venueKinds: [
      { de: 'Neon-Bar', en: 'Neon Bar' },
      { de: 'Fixer-Büro', en: 'Fixer Den' },
      { de: 'Cyber-Doc-Klinik', en: 'Ripperdoc Clinic' },
      { de: 'Schwarzmarkt', en: 'Black Market' },
    ],
    prefixes: [
      { de: 'Chrom', en: 'Chrome' },
      { de: 'Sub-Level', en: 'Sub-Level' },
      { de: 'Glitch', en: 'Glitch' },
      { de: 'Midnight', en: 'Midnight' },
    ],
    nouns: [
      { de: 'Lounge', en: 'Lounge' },
      { de: 'Bunker', en: 'Bunker' },
      { de: 'Wire', en: 'Wire' },
      { de: 'Pulse', en: 'Pulse' },
    ],
    atmospheres: [
      { de: 'Regen prasselt gegen zersprungene Neonschilder, Synth-Bass drückt durch den Boden.', en: 'Rain lashes cracked neon signage as synth bass thumps through the floor.' },
      { de: 'Antiseptik mischt sich mit Lötzinn; drei Überwachungsdrohnen kreisen träge.', en: 'Antiseptic mixes with solder fumes; three security drones orbit lazily.' },
    ],
    rumors: [
      { de: 'Ein Konzern-Kurier hat seinen Koffer im Nachtzug stehen lassen.', en: 'A corpo courier supposedly left a locked case on the midnight mag-train.' },
      { de: 'Die neue ICE-Wall im Hafensektor frisst billige Decks sofort.', en: 'The new ICE wall in the harbor sector fries cheap decks on contact.' },
    ],
    staples: [
      { nameDe: 'Stim-Injektor', nameEn: 'Stim Injector', category: 'medical', basePrice: 40 },
      { nameDe: 'Einweg-Commlink (Burner)', nameEn: 'Burner Commlink', category: 'tech', basePrice: 25 },
      { nameDe: 'Datenchip (verschlüsselt)', nameEn: 'Encrypted Data Shard', category: 'tech', basePrice: 55 },
      { nameDe: 'EMP-Granate (Mini)', nameEn: 'Mini EMP Grenade', category: 'weapon', basePrice: 80 },
      { nameDe: 'Störsender-Patch', nameEn: 'Signal Jammer Patch', category: 'gear', basePrice: 30 },
    ],
    proprietors: ['Nyx Wire', 'Vex Kowalski', 'Sloane Mercer', 'Kairo Pulse'],
  },
  horror: {
    venueKinds: [
      { de: 'Kuriositätenladen', en: 'Curio Shop' },
      { de: 'Apotheke', en: 'Apothecary' },
      { de: 'Spelunke', en: 'Backstreet Pub' },
      { de: 'Antiquariat', en: 'Antiquarian' },
    ],
    prefixes: [
      { de: 'Zum Blassen', deFem: 'Zur Blassen', en: 'The Pale' },
      { de: 'Zum Alten', deFem: 'Zur Alten', en: 'The Old' },
      { de: 'Zum Stummen', deFem: 'Zur Stummen', en: 'The Silent' },
    ],
    nouns: [
      { de: 'Kerze', en: 'Candle', gender: 'f' },
      { de: 'Uhr', en: 'Clock', gender: 'f' },
      { de: 'Krähe', en: 'Crow', gender: 'f' },
      { de: 'Schlüssel', en: 'Key', gender: 'm' },
    ],
    atmospheres: [
      { de: 'Schwere Samtvorhänge schlucken das Tageslicht, jede Diele knarzt.', en: 'Heavy velvet drapes swallow daylight and every floorboard groans.' },
      { de: 'Eine Standuhr tickt unregelmäßig hinter staubigen Folianten.', en: 'A grandfather clock ticks unevenly behind dusty folios.' },
    ],
    rumors: [
      { de: 'Auf dem Friedhof brennt seit Dienstag ein blaues Licht ohne Wachs.', en: 'A blue flame with no wax has been burning in the graveyard since Tuesday.' },
      { de: 'Der Apotheker verkauft nachts kein Laudanum mehr an Fremde.', en: 'The apothecary refuses to sell laudanum to strangers after dusk.' },
    ],
    staples: [
      { nameDe: 'Blendlaterne & Öl', nameEn: 'Bullseye Lantern & Oil', category: 'gear', basePrice: 10 },
      { nameDe: 'Silbernes Amulett', nameEn: 'Silver Charm', category: 'curio', basePrice: 28 },
      { nameDe: 'Beruhigungstinktur', nameEn: 'Calming Tincture', category: 'medical', basePrice: 18 },
      { nameDe: 'Wachskreide & Salz', nameEn: 'Chalk & Salt', category: 'gear', basePrice: 5 },
      { nameDe: 'Taschenkompass', nameEn: 'Pocket Compass', category: 'tool', basePrice: 16 },
    ],
    proprietors: ['Mila Moroz', 'Pavel Orlov', 'Nadia Zima', 'Darya Novak'],
  },
  historical: {
    venueKinds: [
      { de: 'Kontor', en: 'Trading House' },
      { de: 'Waffenschmied', en: 'Armorer' },
      { de: 'Schenke', en: 'Alehouse' },
      { de: 'Kramladen', en: 'Chandler' },
    ],
    prefixes: [
      { de: 'Zum Königlichen', deFem: 'Zur Königlichen', en: 'The Royal' },
      { de: 'Zum Weißen', deFem: 'Zur Weißen', en: 'The White' },
      { de: 'Zum Roten', deFem: 'Zur Roten', en: 'The Red' },
    ],
    nouns: [
      { de: 'Krone', en: 'Crown', gender: 'f' },
      { de: 'Waage', en: 'Scale', gender: 'f' },
      { de: 'Post', en: 'Post', gender: 'f' },
      { de: 'Trompete', en: 'Trumpet', gender: 'f' },
    ],
    atmospheres: [
      { de: 'Bienenwachs, Pergament und der schwere Geruch von Hafenhanf liegen in der Luft.', en: 'Beeswax, parchment, and damp harbor hemp hang heavy in the air.' },
    ],
    rumors: [
      { de: 'Der Kurier aus dem Süden hatte zwei versiegelte Briefe weniger als erwartet.', en: 'The southern courier arrived missing two sealed dispatches.' },
    ],
    staples: [
      { nameDe: 'Reiseproviant', nameEn: 'Road Provisions', category: 'consumable', basePrice: 5 },
      { nameDe: 'Wachsfackeln (3x)', nameEn: 'Pitch Torches (3x)', category: 'gear', basePrice: 4 },
      { nameDe: 'Verbandspäckchen', nameEn: 'Bandage Roll', category: 'medical', basePrice: 7 },
      { nameDe: 'Pergament & Siegelwachs', nameEn: 'Parchment & Sealing Wax', category: 'tool', basePrice: 9 },
      { nameDe: 'Entermesser', nameEn: 'Cutlass', category: 'weapon', basePrice: 28 },
    ],
    proprietors: ['Lorenzo Bellini', 'Vittoria Castelli', 'Matteo Marino', 'Nerea Valente'],
  },
  custom: {
    venueKinds: [
      { de: 'Marktstand', en: 'Market Stall' },
      { de: 'Händler', en: 'Merchant' },
      { de: 'Werkstatt', en: 'Workshop' },
    ],
    prefixes: [
      { de: 'Zum', en: 'The' },
      { de: 'Zentraler', en: 'Central' },
      { de: 'Nord-', en: 'North' },
    ],
    nouns: [
      { de: 'Handelsposten', en: 'Trading Post' },
      { de: 'Knoten', en: 'Hub' },
      { de: 'Basar', en: 'Bazaar' },
    ],
    atmospheres: [
      { de: 'Lebhaftes Stimmengewirr, Kisten und Werkzeug liegen griffbereit.', en: 'Lively chatter fills the room beside neatly stacked crates and tools.' },
    ],
    rumors: [
      { de: 'Ein Reisender zahlt gut für verlässliche Begleitung bis zur nächsten Siedlung.', en: 'A traveler is paying well for a reliable escort to the next settlement.' },
    ],
    staples: [
      { nameDe: 'Ausrüstungssatz', nameEn: 'Utility Kit', category: 'gear', basePrice: 12 },
      { nameDe: 'Notfall-Ration', nameEn: 'Emergency Ration', category: 'consumable', basePrice: 6 },
      { nameDe: 'Erste-Hilfe-Set', nameEn: 'First-Aid Kit', category: 'medical', basePrice: 18 },
      { nameDe: 'Signalgerät', nameEn: 'Signal Device', category: 'tool', basePrice: 15 },
    ],
    proprietors: ['Alden Brandt', 'Clara Keller', 'Jonah Fuchs', 'Mara Lindner'],
  },
};

const TIER_CONFIG: Readonly<
  Record<LootDangerTier, { readonly minCurrency: number; readonly maxCurrency: number; readonly itemCount: number; readonly priceMult: number }>
> = {
  low: { minCurrency: 5, maxCurrency: 25, itemCount: 1, priceMult: 0.7 },
  standard: { minCurrency: 20, maxCurrency: 90, itemCount: 2, priceMult: 1.0 },
  high: { minCurrency: 75, maxCurrency: 240, itemCount: 3, priceMult: 1.4 },
  boss: { minCurrency: 200, maxCurrency: 600, itemCount: 4, priceMult: 2.0 },
};

function resolveGenre(input?: string | null): WorldSettingGenre {
  const raw = typeof input === 'string' ? input.trim().toLowerCase() : '';
  return isWorldSettingGenre(raw) ? raw : 'fantasy';
}

function resolveCurrency(
  genre: WorldSettingGenre,
  currencyLabel?: string | null,
  locale: LiveToolsLocale = 'de',
): string {
  const cleaned = typeof currencyLabel === 'string' ? currencyLabel.trim().slice(0, 40) : '';
  if (cleaned) return cleaned;
  if (genre === 'custom' && locale === 'en') return 'Coins';
  return defaultCurrencyForGenre(genre);
}

function dedupeCatalogItems(items: readonly LiveToolCatalogItem[] | null | undefined): LiveToolCatalogItem[] {
  const seen = new Set<string>();
  const out: LiveToolCatalogItem[] = [];
  for (const item of items ?? []) {
    if (!item || !item.name?.trim()) continue;
    const key = item.id ? `id:${item.id}` : `name:${item.name.trim().toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function formatVenueName(prefix: VenuePrefix, noun: GenderedNoun, locale: LiveToolsLocale): string {
  if (locale === 'en') {
    const p = prefix.en;
    return p.endsWith('-') ? `${p}${noun.en}` : `${p} ${noun.en}`;
  }
  const p = noun.gender === 'f' && prefix.deFem ? prefix.deFem : prefix.de;
  return p.endsWith('-') ? `${p}${noun.de}` : `${p} ${noun.de}`;
}

function normalizeCatalogPrice(price: number | null | undefined, rng: () => number): number {
  if (typeof price === 'number' && Number.isFinite(price) && price > 0) {
    return Math.max(1, Math.round(price));
  }
  return rollInt(8, 45, rng);
}

export function generateShopOrTavern(input: {
  readonly settingGenre?: string | null;
  readonly currencyLabel?: string | null;
  readonly catalogItems?: readonly LiveToolCatalogItem[] | null;
  readonly stockSize?: number | null;
  readonly seed?: string | number | null;
  readonly locale?: string | null;
}): ShopOrTavernResult {
  const locale: LiveToolsLocale = normalizeLiveToolsLocale(input.locale);
  const settingGenre = resolveGenre(input.settingGenre);
  const currencyLabel = resolveCurrency(settingGenre, input.currencyLabel, locale);
  const pack = GENRE_VENUE_PACKS[settingGenre];
  const rng = createLiveToolsRng(input.seed ?? `${settingGenre}:${currencyLabel}:shop`);

  const kind = pickOne(pack.venueKinds, rng)[locale];
  const venueName = formatVenueName(pickOne(pack.prefixes, rng), pickOne(pack.nouns, rng), locale);
  const proprietorName = pickOne(pack.proprietors, rng);
  const atmosphere = pickOne(pack.atmospheres, rng)[locale];
  const rawStockSize =
    typeof input.stockSize === 'number' && Number.isFinite(input.stockSize)
      ? input.stockSize
      : 5;
  const targetSize = Math.max(2, Math.min(12, Math.floor(rawStockSize)));

  const stock: ShopStockEntry[] = [];
  const validCatalog = dedupeCatalogItems(input.catalogItems);
  const chosenCatalog = pickManyUnique(validCatalog, Math.min(targetSize, validCatalog.length), rng);
  for (const item of chosenCatalog) {
    stock.push({
      ...(item.id ? { definitionId: item.id } : {}),
      name: item.name.trim(),
      category: (item.category || 'catalog').trim(),
      price: normalizeCatalogPrice(item.basePrice, rng),
      currencyLabel,
      quantity: rollInt(1, 4, rng),
      fromWorldCatalog: true,
    });
  }

  const remaining = Math.max(0, targetSize - stock.length);
  if (remaining > 0) {
    const staples = pickManyUnique(pack.staples, remaining, rng);
    for (const staple of staples) {
      const priceVariance = 0.85 + rng() * 0.3;
      stock.push({
        name: locale === 'en' ? staple.nameEn : staple.nameDe,
        category: staple.category,
        price: Math.max(1, Math.round(staple.basePrice * priceVariance)),
        currencyLabel,
        quantity: rollInt(1, 6, rng),
        fromWorldCatalog: false,
      });
    }
  }

  const rumors = pickManyUnique(pack.rumors, Math.min(2, pack.rumors.length), rng).map((r) => r[locale]);

  return {
    venueName,
    venueKind: kind,
    settingGenre,
    currencyLabel,
    proprietorName,
    atmosphere,
    stock,
    rumors,
  };
}

export function generateDangerTierLoot(input: {
  readonly tier?: LootDangerTier | string | null;
  readonly settingGenre?: string | null;
  readonly currencyLabel?: string | null;
  readonly catalogItems?: readonly LiveToolCatalogItem[] | null;
  readonly seed?: string | number | null;
  readonly locale?: string | null;
}): DangerTierLootResult {
  const locale: LiveToolsLocale = normalizeLiveToolsLocale(input.locale);
  const settingGenre = resolveGenre(input.settingGenre);
  const currencyLabel = resolveCurrency(settingGenre, input.currencyLabel, locale);
  const pack = GENRE_VENUE_PACKS[settingGenre];

  const rawTier = typeof input.tier === 'string' ? input.tier.trim().toLowerCase() : 'standard';
  const tier: LootDangerTier =
    rawTier === 'low' || rawTier === 'standard' || rawTier === 'high' || rawTier === 'boss'
      ? rawTier
      : 'standard';

  const cfg = TIER_CONFIG[tier];
  const rng = createLiveToolsRng(input.seed ?? `${settingGenre}:${tier}:loot`);
  const currencyAmount = rollInt(cfg.minCurrency, cfg.maxCurrency, rng);

  const items: LootItemEntry[] = [];
  const validCatalog = dedupeCatalogItems(input.catalogItems);
  const chosenCatalog = pickManyUnique(validCatalog, Math.min(cfg.itemCount, validCatalog.length), rng);
  for (const item of chosenCatalog) {
    items.push({
      ...(item.id ? { definitionId: item.id } : {}),
      name: item.name.trim(),
      quantity: tier === 'boss' ? rollInt(1, 2, rng) : 1,
      estimatedValue: Math.max(1, Math.round(normalizeCatalogPrice(item.basePrice, rng) * cfg.priceMult)),
      currencyLabel,
      fromWorldCatalog: true,
    });
  }

  const remaining = Math.max(0, cfg.itemCount - items.length);
  if (remaining > 0) {
    const staples = pickManyUnique(pack.staples, remaining, rng);
    for (const staple of staples) {
      items.push({
        name: locale === 'en' ? staple.nameEn : staple.nameDe,
        quantity: 1,
        estimatedValue: Math.max(1, Math.round(staple.basePrice * cfg.priceMult)),
        currencyLabel,
        fromWorldCatalog: false,
      });
    }
  }

  return {
    tier,
    settingGenre,
    currencyAmount,
    currencyLabel,
    items,
    handoffItems: items.map((item) => ({
      ...(item.definitionId ? { definitionId: item.definitionId } : {}),
      name: item.name,
      quantity: item.quantity,
      estimatedValue: item.estimatedValue,
    })),
  };
}
