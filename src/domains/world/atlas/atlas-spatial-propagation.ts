/**
 * atlas-spatial-propagation — SCM-02: Upward Growth, CARVED Cavities, freeland Routing & Atomic Apply.
 * Location: src/domains/world/atlas/atlas-spatial-propagation.ts
 *
 * Pure domain — NO React, NO Three.js, NO Host SDK (BR-005).
 *
 * Implements `.qa/design/sws-containment-model.md` §2, §3, §4, §7 & `.qa/design/world-model-terminology.md`:
 *  - Upward growth propagation stopping at the first accommodating ancestor (INV-3, SCM-01/02)
 *  - CARVED cavity hollowing inside solid mass; outer contour grows ONLY on breach (SCM-03)
 *  - freeland polyline rerouting / Liang-Barsky clipping against topography changes (SCM-04, INV-5)
 *  - Fail-closed reparent/cycle/topography-inversion guards (SCM-08)
 *  - Atomic `applyWorldOperation` with Pre-/Post-Invariant check & rollback (INV-6)
 */
import {
  boundsContains,
  boundsFromPoints,
  boundsIntersects,
  expandBoundsToFit,
  isFreelandRelation,
  listDescendantEntities,
  remapPolygonToBounds,
  resolveCarrierChain,
  resolveRelation,
  validateSpatialInvariants,
  type SpatialBounds2D,
  type SpatialEntityNode,
  type SpatialPoint2D,
  type SpatialWorldModel,
} from './atlas-spatial-containment';
import {
  EMPTY_CASCADE_COUNTS,
  collectAffectedMapIds,
  countCascadeDescendants,
  round6,
  summarizeCascadeCountsDe,
  type ApplyWorldOperationResult,
  type SpatialEditIntent,
  type SpatialEntityChange,
  type SpatialPropagationPlanResult,
  type WorldOperationPlan,
} from './atlas-spatial-propagation-types';
import { clipPolylineOutsideRects } from './atlas-spatial-propagation-geometry';
import { planReparent, planResizeOrMove } from './atlas-spatial-propagation-resize';

export type {
  ApplyWorldOperationResult,
  SpatialCascadeCounts,
  SpatialChangeKind,
  SpatialConfirmationKind,
  SpatialEditIntent,
  SpatialEntityChange,
  SpatialPlanFailureCode,
  SpatialPropagationPlanResult,
  WorldOperationPlan,
} from './atlas-spatial-propagation-types';

export {
  clipPolylineInsideBounds,
  clipPolylineOutsideRects,
  clipSegmentInsideBounds,
  clipSegmentOutsideRect,
  liangBarskySegmentInterval,
} from './atlas-spatial-propagation-geometry';

/**
 * Plan a complete, atomic `WorldOperationPlan` for a `SpatialEditIntent`.
 * Enforces INV-1..INV-5 fail-closed before returning a plan.
 */
export function planPropagation(
  world: SpatialWorldModel,
  intent: SpatialEditIntent,
): SpatialPropagationPlanResult {
  const preCheck = validateSpatialInvariants(world);
  if (!preCheck.ok) {
    return {
      ok: false,
      code: 'pre-invariant-failed',
      violations: preCheck.violations,
      reasonDe: `Weltmodell verletzt räumliche Invarianten vor Bearbeitung (${preCheck.violations[0]?.reasonDe ?? 'unbekannt'}).`,
    };
  }

  const target = world.entities[intent.entityId];
  if (!target) {
    return {
      ok: false,
      code: 'entity-not-found',
      violations: [
        {
          invariant: 'INV-1',
          code: 'missing-carrier',
          entityId: intent.entityId,
          reasonDe: `Struktur „${intent.entityId}“ nicht gefunden.`,
        },
      ],
      reasonDe: `Struktur „${intent.entityId}“ existiert nicht im Weltmodell.`,
    };
  }

  if (intent.kind === 'resize_or_move') {
    return planResizeOrMove(world, target, intent);
  }
  if (intent.kind === 'reparent') {
    return planReparent(world, target, intent);
  }
  if (intent.kind === 'remove') {
    return planRemoveCascade(world, target, intent);
  }
  return planRestore(world, target, intent);
}

/**
 * Downward Soft-Cascade Removal (SCM §5 / INV-4 / SCM-05):
 *  - Archives target + all CONTAINED/CARVED descendants (`archivedByEntityId = target.id`, recoverable!)
 *  - Never deletes FLOWING entities (rivers/roads/coasts): caps/reroutes them outside removed bounds
 *    and reparents orphaned FLOWING entities to the nearest surviving active ancestor.
 */
function planRemoveCascade(
  world: SpatialWorldModel,
  target: SpatialEntityNode,
  intent: Extract<SpatialEditIntent, { kind: 'remove' }>,
): SpatialPropagationPlanResult {
  if (target.id === world.rootTopographyId || target.carrierId === null) {
    return {
      ok: false,
      code: 'cannot-remove-root',
      violations: [
        {
          invariant: 'INV-1',
          code: 'missing-root-topography',
          entityId: target.id,
          reasonDe: `Die Welt-Topografie-Wurzel „${target.labelDe}“ kann nicht entfernt werden.`,
        },
      ],
      reasonDe: `Die Welt-Topografie-Wurzel „${target.labelDe}“ kann nicht entfernt werden (INV-1/INV-5).`,
    };
  }

  if (target.status === 'archived') {
    return {
      ok: false,
      code: 'entity-archived',
      violations: [],
      reasonDe: `„${target.labelDe}“ ist bereits archiviert.`,
    };
  }

  const targetRelation = resolveRelation(world, target.id);
  const allDescendants = listDescendantEntities(world, target.id, { includeArchived: false });
  const toArchive: SpatialEntityNode[] = [];
  const descendantFlowing: SpatialEntityNode[] = [];

  for (const d of allDescendants) {
    if (isFreelandRelation(resolveRelation(world, d.id))) {
      descendantFlowing.push(d);
    } else {
      toArchive.push(d);
    }
  }

  const archiveIds = new Set<string>([target.id, ...toArchive.map((d) => d.id)]);
  const removedRects: SpatialBounds2D[] = [target.boundsWorld];

  // Nearest surviving active ancestor for reparenting FLOWING entities that depended on removed carrier
  const chainRes = resolveCarrierChain(world, target.id);
  const survivingAncestor =
    chainRes.ok
      ? chainRes.chain.slice(1).find((n) => !archiveIds.has(n.id) && n.status === 'active') ??
        world.entities[world.rootTopographyId]
      : world.entities[world.rootTopographyId];

  const changes: SpatialEntityChange[] = [
    {
      entityId: target.id,
      mapId: target.mapId,
      featureId: target.featureId,
      labelDe: target.labelDe,
      role: target.role,
      relation: targetRelation,
      kind: 'archive_target',
      prevBoundsWorld: target.boundsWorld,
      nextBoundsWorld: target.boundsWorld,
      nextStatus: 'archived',
      archivedByEntityId: target.id,
      archivedReasonDe: `Entfernt durch Nutzeraktion auf „${target.labelDe}“ (rückholbar).`,
    },
  ];

  const archivedDescendantIds: string[] = [];
  for (const child of toArchive) {
    archivedDescendantIds.push(child.id);
    changes.push({
      entityId: child.id,
      mapId: child.mapId,
      featureId: child.featureId,
      labelDe: child.labelDe,
      role: child.role,
      relation: resolveRelation(world, child.id),
      kind: 'archive_cascade',
      prevBoundsWorld: child.boundsWorld,
      nextBoundsWorld: child.boundsWorld,
      nextStatus: 'archived',
      archivedByEntityId: target.id,
      archivedReasonDe: `Verwaist/archiviert durch Entfernen von „${target.labelDe}“ (rückholbar).`,
    });
  }

  // Reconcile BOTH descendant freeland entities AND external active freeland entities crossing target
  const reroutedFlowingIds: string[] = [];
  const handledFlowing = new Set<string>();
  const candidateFlowing: SpatialEntityNode[] = [...descendantFlowing];
  for (const e of Object.values(world.entities)) {
    if (e.status !== 'active' || archiveIds.has(e.id)) continue;
    if (!isFreelandRelation(resolveRelation(world, e.id))) continue;
    if (boundsIntersects(e.boundsWorld, target.boundsWorld)) {
      candidateFlowing.push(e);
    }
  }

  for (const flow of candidateFlowing) {
    if (handledFlowing.has(flow.id)) continue;
    handledFlowing.add(flow.id);
    const sourceSegments: readonly (readonly SpatialPoint2D[])[] =
      flow.clippedSegmentsWorld && flow.clippedSegmentsWorld.length > 0
        ? flow.clippedSegmentsWorld.filter((seg) => seg.length >= 2)
        : flow.polylineWorld && flow.polylineWorld.length >= 2
          ? [flow.polylineWorld]
          : [];
    if (sourceSegments.length === 0) continue;

    const remainingSegments: (readonly SpatialPoint2D[])[] = [];
    for (const seg of sourceSegments) {
      for (const piece of clipPolylineOutsideRects(seg, removedRects)) {
        remainingSegments.push(piece);
      }
    }
    const fallbackCarrierBounds = survivingAncestor?.boundsWorld ?? target.boundsWorld;
    // Never delete freeland structures: if clipped outside removed bounds leaves surviving segments, keep them;
    // otherwise cap along the nearest surviving perimeter edge so the waterway/road terminates cleanly.
    let finalSegments: readonly (readonly SpatialPoint2D[])[];
    if (remainingSegments.length > 0) {
      finalSegments = remainingSegments;
    } else {
      const startPt = sourceSegments[0]![0]!;
      const edgePt: SpatialPoint2D = [
        round6(Math.max(fallbackCarrierBounds.minX, Math.min(fallbackCarrierBounds.maxX, target.boundsWorld.minX))),
        round6(Math.max(fallbackCarrierBounds.minY, Math.min(fallbackCarrierBounds.maxY, startPt[1]))),
      ];
      const capPt: SpatialPoint2D = [
        edgePt[0],
        round6(Math.min(fallbackCarrierBounds.maxY, edgePt[1] + 1)),
      ];
      finalSegments = [[edgePt, capPt]];
    }
    const primaryLine = finalSegments[0]!;
    const nextBounds = boundsFromPoints(finalSegments.flat()) ?? flow.boundsWorld;
    const needsReparent = Boolean(flow.carrierId && archiveIds.has(flow.carrierId) && survivingAncestor);

    reroutedFlowingIds.push(flow.id);
    changes.push({
      entityId: flow.id,
      mapId: flow.mapId,
      featureId: flow.featureId,
      labelDe: flow.labelDe,
      role: flow.role,
      relation: 'freeland',
      kind: 'cap_flowing',
      prevBoundsWorld: flow.boundsWorld,
      nextBoundsWorld: nextBounds,
      nextPolylineWorld: primaryLine,
      nextClippedSegmentsWorld: finalSegments,
      ...(needsReparent && survivingAncestor ? { nextCarrierId: survivingAncestor.id } : {}),
    });
  }

  const cascadeCounts = countCascadeDescendants(toArchive, reroutedFlowingIds.length);
  const itemsText = summarizeCascadeCountsDe(cascadeCounts);
  let summaryDe: string;
  if (itemsText && reroutedFlowingIds.length > 0) {
    summaryDe = `„${target.labelDe}“ enthält ${itemsText}. Diese werden verwaist/archiviert (rückholbar); ${reroutedFlowingIds.length} ${reroutedFlowingIds.length === 1 ? 'Verlauf wird' : 'Verläufe werden'} gekappt/umgeleitet. Bestätigen?`;
  } else if (itemsText) {
    summaryDe = `„${target.labelDe}“ enthält ${itemsText}. Diese werden mitentfernt (archiviert, rückholbar). Bestätigen?`;
  } else if (reroutedFlowingIds.length > 0) {
    summaryDe = `Entfernen von „${target.labelDe}“ kappt/leitet ${reroutedFlowingIds.length} kreuzende ${reroutedFlowingIds.length === 1 ? 'Struktur' : 'Strukturen'} um. Bestätigen?`;
  } else {
    summaryDe = `„${target.labelDe}“ wird archiviert (rückholbar).`;
  }

  return {
    ok: true,
    plan: {
      intent,
      targetEntityId: target.id,
      targetRelation,
      requiresConfirmation:
        archivedDescendantIds.length > 0 || reroutedFlowingIds.length > 0 ? 'cascade' : 'none',
      grownCarrierIds: [],
      archivedDescendantIds,
      reroutedFlowingIds,
      cascadeCounts,
      changes,
      affectedMapIds: collectAffectedMapIds(changes),
      summaryDe,
    },
  };
}

/**
 * Restore a soft-cascaded entity AND all children archived under `archivedByEntityId === target.id`.
 * Fail-closed if `target`'s own carrier is currently archived (INV-4).
 */
function planRestore(
  world: SpatialWorldModel,
  target: SpatialEntityNode,
  intent: Extract<SpatialEditIntent, { kind: 'restore' }>,
): SpatialPropagationPlanResult {
  if (target.status !== 'archived') {
    return {
      ok: false,
      code: 'entity-not-archived',
      violations: [],
      reasonDe: `„${target.labelDe}“ ist bereits aktiv.`,
    };
  }

  const carrier = target.carrierId ? world.entities[target.carrierId] : null;
  if (carrier && carrier.status === 'archived') {
    return {
      ok: false,
      code: 'entity-archived',
      violations: [
        {
          invariant: 'INV-4',
          code: 'active-child-in-archived-carrier',
          entityId: target.id,
          carrierId: carrier.id,
          reasonDe: `Träger „${carrier.labelDe}“ ist noch archiviert — bitte zuerst „${carrier.labelDe}“ wiederherstellen.`,
        },
      ],
      reasonDe: `Träger „${carrier.labelDe}“ ist archiviert und muss zuerst wiederhergestellt werden.`,
    };
  }

  const changes: SpatialEntityChange[] = [
    {
      entityId: target.id,
      mapId: target.mapId,
      featureId: target.featureId,
      labelDe: target.labelDe,
      role: target.role,
      relation: resolveRelation(world, target.id),
      kind: 'restore_entity',
      prevBoundsWorld: target.boundsWorld,
      nextBoundsWorld: target.boundsWorld,
      nextStatus: 'active',
      archivedByEntityId: null,
      archivedReasonDe: null,
    },
  ];

  for (const e of Object.values(world.entities)) {
    if (e.id === target.id) continue;
    if (e.status === 'archived' && e.archivedByEntityId === target.id) {
      changes.push({
        entityId: e.id,
        mapId: e.mapId,
        featureId: e.featureId,
        labelDe: e.labelDe,
        role: e.role,
        relation: resolveRelation(world, e.id),
        kind: 'restore_entity',
        prevBoundsWorld: e.boundsWorld,
        nextBoundsWorld: e.boundsWorld,
        nextStatus: 'active',
        archivedByEntityId: null,
        archivedReasonDe: null,
      });
    }
  }

  // If restored entity exceeds current carrier bounds, expand ancestors cleanly (INV-2/3)
  const grownCarrierIds: string[] = [];
  if (carrier && !isFreelandRelation(resolveRelation(world, target.id))) {
    const chainRes = resolveCarrierChain(world, target.id);
    if (chainRes.ok) {
      let required = target.boundsWorld;
      for (const anc of chainRes.chain.slice(1)) {
        if (boundsContains(anc.boundsWorld, required)) break;
        const expanded = expandBoundsToFit(anc.boundsWorld, required, 0);
        changes.push({
          entityId: anc.id,
          mapId: anc.mapId,
          featureId: anc.featureId,
          labelDe: anc.labelDe,
          role: anc.role,
          relation: resolveRelation(world, anc.id),
          kind: 'grow_carrier',
          prevBoundsWorld: anc.boundsWorld,
          nextBoundsWorld: expanded,
          ...(anc.polygonWorld
            ? { nextPolygonWorld: remapPolygonToBounds(anc.polygonWorld, anc.boundsWorld, expanded) }
            : {}),
        });
        grownCarrierIds.push(anc.id);
        required = expanded;
      }
    }
  }

  return {
    ok: true,
    plan: {
      intent,
      targetEntityId: target.id,
      targetRelation: resolveRelation(world, target.id),
      requiresConfirmation: grownCarrierIds.length > 0 ? 'grow' : 'none',
      grownCarrierIds,
      archivedDescendantIds: [],
      reroutedFlowingIds: [],
      cascadeCounts: EMPTY_CASCADE_COUNTS,
      changes,
      affectedMapIds: collectAffectedMapIds(changes),
      summaryDe: `„${target.labelDe}“ (${changes.length} ${changes.length === 1 ? 'Struktur' : 'Strukturen'}) wird wiederhergestellt.`,
    },
  };
}

// ─── Atomic Apply with Pre-/Post-Invariant Verification & Rollback (INV-6) ───

/**
 * Apply a `WorldOperationPlan` atomically.
 * Checks Pre- and Post-Invariants (`validateSpatialInvariants`).
 * If ANY invariant fails after applying changes, rolls back cleanly and returns
 * the untouched input `world` (INV-6 fail-closed guarantee).
 */
export function applyWorldOperation(
  world: SpatialWorldModel,
  plan: WorldOperationPlan,
): ApplyWorldOperationResult {
  const pre = validateSpatialInvariants(world);
  if (!pre.ok) {
    return {
      ok: false,
      world,
      code: 'pre-invariant-failed',
      violations: pre.violations,
      reasonDe: `Transaktion abgebrochen: Vorbedingung verletzt (${pre.violations[0]?.reasonDe ?? 'Invarianten-Fehler'}).`,
    };
  }

  const nextEntities: Record<string, SpatialEntityNode> = { ...world.entities };
  for (const ch of plan.changes) {
    const existing = nextEntities[ch.entityId];
    if (!existing) continue;
    nextEntities[ch.entityId] = {
      ...existing,
      boundsWorld: ch.nextBoundsWorld,
      ...(ch.nextPolygonWorld !== undefined ? { polygonWorld: ch.nextPolygonWorld } : {}),
      ...(ch.nextPolylineWorld !== undefined ? { polylineWorld: ch.nextPolylineWorld } : {}),
      ...(ch.nextClippedSegmentsWorld !== undefined
        ? { clippedSegmentsWorld: ch.nextClippedSegmentsWorld }
        : {}),
      ...(ch.nextCavityBoundsWorld !== undefined
        ? { cavityBoundsWorld: ch.nextCavityBoundsWorld }
        : {}),
      ...(ch.nextCarrierId !== undefined ? { carrierId: ch.nextCarrierId } : {}),
      ...(ch.nextStatus !== undefined ? { status: ch.nextStatus } : {}),
      ...(ch.archivedByEntityId !== undefined ? { archivedByEntityId: ch.archivedByEntityId } : {}),
      ...(ch.archivedReasonDe !== undefined ? { archivedReasonDe: ch.archivedReasonDe } : {}),
    };
  }

  const nextWorld: SpatialWorldModel = {
    ...world,
    entities: nextEntities,
  };

  const post = validateSpatialInvariants(nextWorld);
  if (!post.ok) {
    // INV-6 fail-closed rollback: return untouched original `world`
    return {
      ok: false,
      world,
      code: 'post-invariant-failed',
      violations: post.violations,
      reasonDe: `Transaktion zurückgerollt: Nachbedingung verletzt (${post.violations[0]?.reasonDe ?? 'Invarianten-Fehler'}).`,
    };
  }

  return {
    ok: true,
    world: nextWorld,
    appliedChangeCount: plan.changes.length,
    affectedMapIds: plan.affectedMapIds,
  };
}

