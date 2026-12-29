/**
 * Starter outfit gear stats — pure domain (D&D Beyond-style cosmetic preview metadata).
 * Location: src/domains/character/avatar/starter-outfit-stats.ts
 *
 * Strictly informational starter-gear preview inside the Character Editor.
 * Does NOT mutate derived combat stats or character inventory persistence.
 */

export type StarterGearCategoryDe = 'Ungepanzert' | 'Kleidung' | 'Leicht' | 'Mittel' | 'Schwer';

export interface StarterOutfitGearStatV1 {
  readonly outfitId: string;
  readonly armorClassLabel: string;
  readonly categoryDe: StarterGearCategoryDe;
  readonly weightKg: number;
  readonly slotDe: 'Körper';
  readonly noteDe: string;
}

export const STARTER_OUTFIT_GEAR_STATS: Readonly<Record<string, StarterOutfitGearStatV1>> = {
  none: {
    outfitId: 'none',
    armorClassLabel: 'RK 10 + GES',
    categoryDe: 'Ungepanzert',
    weightKg: 0,
    slotDe: 'Körper',
    noteDe: 'Basis-Unterwäsche ohne Rüstungsschutz',
  },
  robe: {
    outfitId: 'robe',
    armorClassLabel: 'RK 10 + GES',
    categoryDe: 'Kleidung',
    weightKg: 2.0,
    slotDe: 'Körper',
    noteDe: 'Weite Magierrobe mit Goldborten',
  },
  armor: {
    outfitId: 'armor',
    armorClassLabel: 'RK 16',
    categoryDe: 'Schwer',
    weightKg: 20.0,
    slotDe: 'Körper',
    noteDe: 'Stahl-Brustplatte über Gambeson',
  },
  leather: {
    outfitId: 'leather',
    armorClassLabel: 'RK 11 + GES',
    categoryDe: 'Leicht',
    weightKg: 4.5,
    slotDe: 'Körper',
    noteDe: 'Gehärtetes Lederwams mit Schnallgürtel',
  },
  noble: {
    outfitId: 'noble',
    armorClassLabel: 'RK 10 + GES',
    categoryDe: 'Kleidung',
    weightKg: 2.8,
    slotDe: 'Körper',
    noteDe: 'Feines Adelsgewand für Hof & Diplomatie',
  },
  'ranger-cloak': {
    outfitId: 'ranger-cloak',
    armorClassLabel: 'RK 11 + GES',
    categoryDe: 'Leicht',
    weightKg: 4.0,
    slotDe: 'Körper',
    noteDe: 'Wetterfester Waldläufer-Umhang mit Kapuze',
  },
  'monk-wraps': {
    outfitId: 'monk-wraps',
    armorClassLabel: 'RK 10 + GES',
    categoryDe: 'Kleidung',
    weightKg: 1.5,
    slotDe: 'Körper',
    noteDe: 'Bewegliche Wickelrobe für Kampfkunst',
  },
  casual: {
    outfitId: 'casual',
    armorClassLabel: 'RK 10 + GES',
    categoryDe: 'Kleidung',
    weightKg: 1.8,
    slotDe: 'Körper',
    noteDe: 'Robuste Alltagskleidung für Reisen',
  },
  'flight-suit': {
    outfitId: 'flight-suit',
    armorClassLabel: 'RK 12 + GES',
    categoryDe: 'Leicht',
    weightKg: 5.5,
    slotDe: 'Körper',
    noteDe: 'Druck-Fluganzug mit Gurtzeug',
  },
  'corpo-suit': {
    outfitId: 'corpo-suit',
    armorClassLabel: 'RK 11 + GES',
    categoryDe: 'Leicht',
    weightKg: 2.5,
    slotDe: 'Körper',
    noteDe: 'Gefütterter Konzern-Anzug mit Kevlar-Lage',
  },
  'street-synth': {
    outfitId: 'street-synth',
    armorClassLabel: 'RK 12 + GES',
    categoryDe: 'Leicht',
    weightKg: 3.8,
    slotDe: 'Körper',
    noteDe: 'Synth-Jacke mit Leuchtkragen & Panzerfasern',
  },
  'marine-armor': {
    outfitId: 'marine-armor',
    armorClassLabel: 'RK 15 + GES (max 2)',
    categoryDe: 'Mittel',
    weightKg: 14.0,
    slotDe: 'Körper',
    noteDe: 'Verbundpanzer für Orbital- & Feldeinsätze',
  },
  'lab-coat': {
    outfitId: 'lab-coat',
    armorClassLabel: 'RK 10 + GES',
    categoryDe: 'Kleidung',
    weightKg: 1.6,
    slotDe: 'Körper',
    noteDe: 'Schutz-Laborkittel für Alchemie & Tech',
  },
  'void-cloak': {
    outfitId: 'void-cloak',
    armorClassLabel: 'RK 13 + GES (max 2)',
    categoryDe: 'Mittel',
    weightKg: 6.2,
    slotDe: 'Körper',
    noteDe: 'Void-Mantel mit HDR-Energiefugen',
  },
  'mira-coat': {
    outfitId: 'mira-coat',
    armorClassLabel: 'RK 11 + GES',
    categoryDe: 'Leicht',
    weightKg: 3.4,
    slotDe: 'Körper',
    noteDe: 'Petrolfarbener Salzwege-Mantel mit Goldborte & Mieder',
  },
  'oren-brigandine': {
    outfitId: 'oren-brigandine',
    armorClassLabel: 'RK 12 + GES',
    categoryDe: 'Leicht',
    weightKg: 5.2,
    slotDe: 'Körper',
    noteDe: 'Genietete Brigandine mit rotem Schal & Schulterplatte',
  },
  'brenna-cuirass': {
    outfitId: 'brenna-cuirass',
    armorClassLabel: 'RK 14 + GES (max 2)',
    categoryDe: 'Mittel',
    weightKg: 11.5,
    slotDe: 'Körper',
    noteDe: 'Eisenkürass über gesteppter Kurzarm-Tunika mit Messingzier',
  },
  'selino-diplomat': {
    outfitId: 'selino-diplomat',
    armorClassLabel: 'RK 10 + GES',
    categoryDe: 'Kleidung',
    weightKg: 3.1,
    slotDe: 'Körper',
    noteDe: 'Pflaumenfarbener Gesandten-Mantel mit Mäander-Goldborte',
  },
};

export function getStarterOutfitGearStat(outfitId: string | null | undefined): StarterOutfitGearStatV1 {
  const key = typeof outfitId === 'string' ? outfitId.trim().toLowerCase() : 'none';
  return Object.prototype.hasOwnProperty.call(STARTER_OUTFIT_GEAR_STATS, key)
    ? STARTER_OUTFIT_GEAR_STATS[key]
    : STARTER_OUTFIT_GEAR_STATS.none;
}
