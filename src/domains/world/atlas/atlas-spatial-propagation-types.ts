/**
 * atlas-spatial-propagation-types — Shared types, constants & summary helpers for spatial propagation.
 * Location: src/domains/world/atlas/atlas-spatial-propagation-types.ts
 *
 * Pure domain — NO React, NO Three.js, NO Host SDK (BR-005).
 */
import type {
  SpatialBounds2D,
  SpatialEntityNode,
  SpatialEntityStatus,
  SpatialInvariantViolation,
  SpatialPoint2D,
  SpatialRelationKind,
  SpatialStructureRole,
  SpatialWorldModel,
} from './atlas-spatial-containment';

export type SpatialEditIntent =
  | {
      readonly kind: 'resize_or_move';
      readonly entityId: string;
      readonly nextBoundsWorld: SpatialBounds2D;
      readonly nextPolygonWorld?: readonly SpatialPoint2D[];
      readonly nextPolylineWorld?: readonly SpatialPoint2D[];
      /** Optional margin added when a carrier grows to enclose the edited child. */
      readonly growPadding?: number;
    }
  | {
      readonly kind: 'reparent';
      readonly entityId: string;
      readonly nextCarrierId: string;
      readonly growPadding?: number;
    }
  | {
      readonly kind: 'remove';
      readonly entityId: string;
    }
  | {
      readonly kind: 'restore';
      readonly entityId: string;
    };

export type SpatialChangeKind =
  | 'update_target'
  | 'grow_carrier'
  | 'carve_cavity'
  | 'reroute_flowing'
  | 'cap_flowing'
  | 'archive_target'
  | 'archive_cascade'
  | 'restore_entity'
  | 'reparent_entity';

export type SpatialEntityChange = {
  readonly entityId: string;
  readonly mapId: string;
  readonly featureId: string;
  readonly labelDe: string;
  readonly role: SpatialStructureRole;
  readonly relation: SpatialRelationKind;
  readonly kind: SpatialChangeKind;
  readonly prevBoundsWorld: SpatialBounds2D;
  readonly nextBoundsWorld: SpatialBounds2D;
  readonly nextPolygonWorld?: readonly SpatialPoint2D[];
  readonly nextPolylineWorld?: readonly SpatialPoint2D[];
  readonly nextClippedSegmentsWorld?: readonly (readonly SpatialPoint2D[])[];
  readonly nextCavityBoundsWorld?: SpatialBounds2D;
  readonly nextCarrierId?: string | null;
  readonly nextStatus?: SpatialEntityStatus;
  readonly archivedByEntityId?: string | null;
  readonly archivedReasonDe?: string | null;
};

export type SpatialConfirmationKind = 'none' | 'grow' | 'cascade';

export type SpatialCascadeCounts = {
  readonly continents: number;
  readonly countries: number;
  readonly settlements: number;
  readonly buildings: number;
  readonly rooms: number;
  readonly other: number;
  readonly total: number;
  readonly flowingAffected: number;
};

export type WorldOperationPlan = {
  readonly intent: SpatialEditIntent;
  readonly targetEntityId: string;
  readonly targetRelation: SpatialRelationKind;
  readonly requiresConfirmation: SpatialConfirmationKind;
  /** Ordered IDs of ancestors grown during upward propagation (direct parent first). */
  readonly grownCarrierIds: readonly string[];
  /** Ordered IDs of entities archived by soft-cascade (excluding target). */
  readonly archivedDescendantIds: readonly string[];
  /** Ordered IDs of FLOWING entities rerouted or capped. */
  readonly reroutedFlowingIds: readonly string[];
  readonly cascadeCounts: SpatialCascadeCounts;
  readonly changes: readonly SpatialEntityChange[];
  /** Distinct mapIds touched by this atomic operation. */
  readonly affectedMapIds: readonly string[];
  /** Ready-to-render German summary for the confirmation dialog. */
  readonly summaryDe: string;
};

export type SpatialPlanFailureCode =
  | 'pre-invariant-failed'
  | 'entity-not-found'
  | 'entity-archived'
  | 'entity-not-archived'
  | 'cannot-remove-root'
  | 'invalid-geometry'
  | 'cycle-rejected'
  | 'topography-inversion-rejected'
  | 'flowing-cannot-grow-topography'
  | 'missing-carrier';

export type SpatialPropagationPlanResult =
  | { readonly ok: true; readonly plan: WorldOperationPlan }
  | {
      readonly ok: false;
      readonly code: SpatialPlanFailureCode;
      readonly violations: readonly SpatialInvariantViolation[];
      readonly reasonDe: string;
    };

export type ApplyWorldOperationResult =
  | {
      readonly ok: true;
      readonly world: SpatialWorldModel;
      readonly appliedChangeCount: number;
      readonly affectedMapIds: readonly string[];
    }
  | {
      readonly ok: false;
      readonly world: SpatialWorldModel;
      readonly code: 'pre-invariant-failed' | 'post-invariant-failed';
      readonly violations: readonly SpatialInvariantViolation[];
      readonly reasonDe: string;
    };

const TOPOGRAPHY_ROLES: ReadonlySet<SpatialStructureRole> = new Set([
  'world',
  'continent',
  'landmass',
  'mountain',
]);

const FORBIDDEN_CARRIERS_FOR_TOPOGRAPHY: ReadonlySet<SpatialStructureRole> = new Set([
  'river',
  'road',
  'coast',
  'building',
  'room',
  'prop',
]);

const EMPTY_CASCADE_COUNTS: SpatialCascadeCounts = {
  continents: 0,
  countries: 0,
  settlements: 0,
  buildings: 0,
  rooms: 0,
  other: 0,
  total: 0,
  flowingAffected: 0,
};

function round6(n: number): number {
  return Math.round(n * 1_000_000) / 1_000_000;
}

function buildGrowthSummaryDe(
  targetLabelDe: string,
  grownLabelsDe: readonly string[],
): string {
  if (grownLabelsDe.length === 0) {
    return `„${targetLabelDe}“ wird innerhalb der bestehenden Grenzen aktualisiert.`;
  }
  if (grownLabelsDe.length === 1) {
    return `Das geht über die aktuelle Grenze hinaus und erweitert „${grownLabelsDe[0]}“. Bestätigen?`;
  }
  return `Das geht über die aktuelle Grenze hinaus und erweitert die Kette: ${grownLabelsDe.join(' → ')}. Bestätigen?`;
}

function collectAffectedMapIds(changes: readonly SpatialEntityChange[]): readonly string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const ch of changes) {
    if (!seen.has(ch.mapId)) {
      seen.add(ch.mapId);
      out.push(ch.mapId);
    }
  }
  return out;
}

function summarizeCascadeCountsDe(counts: SpatialCascadeCounts): string {
  const parts: string[] = [];
  if (counts.continents > 0) {
    parts.push(`${counts.continents} ${counts.continents === 1 ? 'Kontinent' : 'Kontinente'}`);
  }
  if (counts.countries > 0) {
    parts.push(`${counts.countries} ${counts.countries === 1 ? 'Land' : 'Länder'}`);
  }
  if (counts.settlements > 0) {
    parts.push(`${counts.settlements} ${counts.settlements === 1 ? 'Stadt' : 'Städte'}`);
  }
  if (counts.buildings > 0) {
    parts.push(`${counts.buildings} ${counts.buildings === 1 ? 'Haus' : 'Häuser'}`);
  }
  if (counts.rooms > 0) {
    parts.push(`${counts.rooms} ${counts.rooms === 1 ? 'Raum' : 'Räume'}`);
  }
  if (counts.other > 0) {
    parts.push(`${counts.other} ${counts.other === 1 ? 'weiteres Element' : 'weitere Elemente'}`);
  }
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0]!;
  return `${parts.slice(0, -1).join(', ')} und ${parts[parts.length - 1]!}`;
}

function countCascadeDescendants(
  descendants: readonly SpatialEntityNode[],
  flowingAffected: number,
): SpatialCascadeCounts {
  let continents = 0;
  let countries = 0;
  let settlements = 0;
  let buildings = 0;
  let rooms = 0;
  let other = 0;
  for (const d of descendants) {
    if (d.role === 'continent') continents += 1;
    else if (d.role === 'country' || d.role === 'political') countries += 1;
    else if (d.role === 'settlement') settlements += 1;
    else if (d.role === 'building') buildings += 1;
    else if (d.role === 'room') rooms += 1;
    else other += 1;
  }
  return {
    continents,
    countries,
    settlements,
    buildings,
    rooms,
    other,
    total: descendants.length,
    flowingAffected,
  };
}

export {
  TOPOGRAPHY_ROLES,
  FORBIDDEN_CARRIERS_FOR_TOPOGRAPHY,
  EMPTY_CASCADE_COUNTS,
  round6,
  buildGrowthSummaryDe,
  collectAffectedMapIds,
  summarizeCascadeCountsDe,
  countCascadeDescendants,
};
