/**
 * auenwelt/role-placement — Terra Cona native NPC/creature placement (Phase C).
 * Location: src/domains/world/terra-cona/role-placement.ts
 *
 * Does not copy Dornhain roles. Unmatched locations stay honestly unlocated.
 */
import { AUENWELT_SOURCE_IDS } from './constants';

export type AuenweltRolePlacement =
  | {
      readonly sourceId: string;
      readonly displayName: string;
      readonly role: string;
      readonly placement: 'room' | 'place' | 'building';
      readonly targetSourceId: string;
      readonly note: string;
    }
  | {
      readonly sourceId: string;
      readonly displayName: string;
      readonly role: string;
      readonly placement: 'unlocated';
      readonly note: string;
    };

export function auenweltRolePlacementPlan(): readonly AuenweltRolePlacement[] {
  return [
    {
      sourceId: 'tc-npc-velra-oss',
      displayName: 'Velra Oss',
      role: 'innkeeper',
      placement: 'room',
      targetSourceId: AUENWELT_SOURCE_IDS.roomGastraum,
      note: 'Wirtin → Gastraum der Glockensteg-Herberge.',
    },
    {
      sourceId: 'tc-npc-tarn-quill',
      displayName: 'Tarn Quill',
      role: 'guard',
      placement: 'place',
      targetSourceId: AUENWELT_SOURCE_IDS.place,
      note: 'Hafenwache → Dornell.',
    },
    {
      sourceId: 'tc-npc-sira-bell',
      displayName: 'Sira Bell',
      role: 'bellmaster',
      placement: 'place',
      targetSourceId: AUENWELT_SOURCE_IDS.place,
      note: 'Glockenmeisterin → Dornell.',
    },
    {
      sourceId: 'tc-npc-kade-marr',
      displayName: 'Kade Marr',
      role: 'crier',
      placement: 'place',
      targetSourceId: AUENWELT_SOURCE_IDS.place,
      note: 'Marktausrufer → Dornell.',
    },
    {
      sourceId: 'tc-npc-lira-fen',
      displayName: 'Lira Fen',
      role: 'caravan',
      placement: 'unlocated',
      note: 'Salzwege ohne eigenen Hierarchieknoten.',
    },
    {
      sourceId: 'tc-npc-joren-pike',
      displayName: 'Joren Pike',
      role: 'road_agent',
      placement: 'unlocated',
      note: 'Kein Wald-/Lagerknoten in der Terra-Cona-Hierarchie.',
    },
    {
      sourceId: 'tc-cr-glassfin',
      displayName: 'Glasflosse',
      role: 'coast_fauna',
      placement: 'place',
      targetSourceId: AUENWELT_SOURCE_IDS.place,
      note: 'Glasflossen → Hafen von Dornell.',
    },
    {
      sourceId: 'tc-cr-lantern-moth',
      displayName: 'Laternenmotte',
      role: 'inn_fauna',
      placement: 'building',
      targetSourceId: AUENWELT_SOURCE_IDS.building,
      note: 'Laternenmotte → Herberge.',
    },
    {
      sourceId: 'tc-cr-terrace-goat',
      displayName: 'Terrassenziege',
      role: 'highland_fauna',
      placement: 'unlocated',
      note: 'Hochterrassen ohne eigenen Ort.',
    },
    {
      sourceId: 'tc-cr-salt-hound',
      displayName: 'Salzhund',
      role: 'caravan_fauna',
      placement: 'unlocated',
      note: 'Salzwege ohne Lagerknoten.',
    },
  ];
}
