/**
 * atlas-spatial-propagation-resize — Resize/move (upward growth & CARVED cavity) and reparent planners.
 * Location: src/domains/world/atlas/atlas-spatial-propagation-resize.ts
 *
 * Pure domain — NO React, NO Three.js, NO Host SDK (BR-005).
 */
import {
  boundsContains,
  boundsFromPoints,
  boundsIntersects,
  boundsUnion,
  expandBoundsToFit,
  isFiniteSpatialBounds,
  isFreelandRelation,
  remapPolygonToBounds,
  resolveCarrierChain,
  resolveRelation,
  type SpatialBounds2D,
  type SpatialEntityNode,
  type SpatialWorldModel,
} from './atlas-spatial-containment';
import {
  EMPTY_CASCADE_COUNTS,
  FORBIDDEN_CARRIERS_FOR_TOPOGRAPHY,
  TOPOGRAPHY_ROLES,
  buildGrowthSummaryDe,
  collectAffectedMapIds,
  type SpatialEditIntent,
  type SpatialEntityChange,
  type SpatialPropagationPlanResult,
} from './atlas-spatial-propagation-types';
import {
  clampPointToBounds,
  clipPolylineInsideBounds,
  reconcileFlowingAgainstGrownOrChangedBounds,
} from './atlas-spatial-propagation-geometry';

function planResizeOrMove(
  world: SpatialWorldModel,
  target: SpatialEntityNode,
  intent: Extract<SpatialEditIntent, { kind: 'resize_or_move' }>,
): SpatialPropagationPlanResult {
  if (target.status === 'archived') {
    return {
      ok: false,
      code: 'entity-archived',
      violations: [
        {
          invariant: 'INV-4',
          code: 'active-child-in-archived-carrier',
          entityId: target.id,
          reasonDe: `Archivierte Struktur „${target.labelDe}“ muss zuerst wiederhergestellt werden.`,
        },
      ],
      reasonDe: `„${target.labelDe}“ ist archiviert und kann nicht direkt bearbeitet werden.`,
    };
  }

  if (!isFiniteSpatialBounds(intent.nextBoundsWorld)) {
    return {
      ok: false,
      code: 'invalid-geometry',
      violations: [
        {
          invariant: 'INV-6',
          code: 'invalid-geometry',
          entityId: target.id,
          reasonDe: `Ungültige Ziel-Geometrie für „${target.labelDe}“.`,
        },
      ],
      reasonDe: `Ungültige Ziel-Bounds für „${target.labelDe}“.`,
    };
  }

  const relation = resolveRelation(world, target.id);
  const pad = Math.max(0, intent.growPadding ?? 0);
  const changes: SpatialEntityChange[] = [];
  const grownCarrierIds: string[] = [];
  const grownLabelsDe: string[] = [];
  const reroutedFlowingIds: string[] = [];
  const changedTopographyBounds = new Map<
    string,
    { readonly prev: SpatialBounds2D; readonly next: SpatialBounds2D }
  >();

  // Case A: freeland (river/road/coast) — depends on topography, NEVER grows topography (INV-5)
  if (isFreelandRelation(relation)) {
    const carrier = target.carrierId ? world.entities[target.carrierId] : null;
    const rawLine = intent.nextPolylineWorld ?? target.polylineWorld;
    if (!rawLine || rawLine.length < 2) {
      return {
        ok: false,
        code: 'invalid-geometry',
        violations: [
          {
            invariant: 'INV-2',
            code: 'empty-flowing-path',
            entityId: target.id,
            carrierId: target.carrierId,
            reasonDe: `Freiland-Struktur „${target.labelDe}“ (freeland) benötigt mindestens 2 Punkte.`,
          },
        ],
        reasonDe: `Freiland-Struktur „${target.labelDe}“ (freeland) hat keinen gültigen Pfad.`,
      };
    }
    const effectiveBounds = boundsFromPoints(rawLine) ?? intent.nextBoundsWorld;
    const clipped =
      carrier && !boundsContains(carrier.boundsWorld, effectiveBounds)
        ? clipPolylineInsideBounds(rawLine, carrier.boundsWorld)
        : [rawLine];
    const finalLine = clipped[0] ?? rawLine.map((pt) => (carrier ? clampPointToBounds(pt, carrier.boundsWorld) : pt));
    const finalBounds = boundsFromPoints(clipped.length > 0 ? clipped.flat() : finalLine) ?? effectiveBounds;

    changes.push({
      entityId: target.id,
      mapId: target.mapId,
      featureId: target.featureId,
      labelDe: target.labelDe,
      role: target.role,
      relation: 'freeland',
      kind: clipped.length > 0 && clipped[0] !== rawLine ? 'cap_flowing' : 'update_target',
      prevBoundsWorld: target.boundsWorld,
      nextBoundsWorld: finalBounds,
      nextPolylineWorld: finalLine,
      nextClippedSegmentsWorld: clipped.length > 0 ? clipped : [finalLine],
    });
    reroutedFlowingIds.push(target.id);

    return {
      ok: true,
      plan: {
        intent,
        targetEntityId: target.id,
        targetRelation: 'freeland',
        requiresConfirmation: 'none',
        grownCarrierIds: [],
        archivedDescendantIds: [],
        reroutedFlowingIds,
        cascadeCounts: { ...EMPTY_CASCADE_COUNTS, flowingAffected: 1 },
        changes,
        affectedMapIds: collectAffectedMapIds(changes),
        summaryDe: `Verlauf von „${target.labelDe}“ wird entlang der Topografie angepasst.`,
      },
    };
  }

  // Target geometry update (CONTAINED or CARVED)
  const targetNextPolygon =
    intent.nextPolygonWorld ??
    (target.polygonWorld
      ? remapPolygonToBounds(target.polygonWorld, target.boundsWorld, intent.nextBoundsWorld)
      : undefined);

  changes.push({
    entityId: target.id,
    mapId: target.mapId,
    featureId: target.featureId,
    labelDe: target.labelDe,
    role: target.role,
    relation,
    kind: 'update_target',
    prevBoundsWorld: target.boundsWorld,
    nextBoundsWorld: intent.nextBoundsWorld,
    ...(targetNextPolygon ? { nextPolygonWorld: targetNextPolygon } : {}),
  });

  if (TOPOGRAPHY_ROLES.has(target.role) || target.role === 'country' || target.role === 'settlement') {
    changedTopographyBounds.set(target.id, {
      prev: target.boundsWorld,
      next: intent.nextBoundsWorld,
    });
  }

  // Walk carrier chain upward (INV-3)
  const chainRes = resolveCarrierChain(world, target.id);
  if ('code' in chainRes) {
    return {
      ok: false,
      code: chainRes.code === 'carrier-cycle' ? 'cycle-rejected' : 'missing-carrier',
      violations: [
        {
          invariant: 'INV-2',
          code: chainRes.code,
          entityId: chainRes.atEntityId,
          reasonDe: `Träger-Kette ungültig (${chainRes.code}) bei „${chainRes.atEntityId}“.`,
        },
      ],
      reasonDe: `Träger-Kette ungültig (${chainRes.code}).`,
    };
  }

  let requiredBounds = intent.nextBoundsWorld;
  const ancestors = chainRes.chain.slice(1); // [directCarrier, grandCarrier, ..., root]

  for (let i = 0; i < ancestors.length; i += 1) {
    const carrier = ancestors[i]!;
    const isDirectCarvedMass = i === 0 && relation === 'CARVED';

    if (isDirectCarvedMass) {
      const nextCavity = carrier.cavityBoundsWorld
        ? boundsUnion(carrier.cavityBoundsWorld, requiredBounds)
        : requiredBounds;

      if (boundsContains(carrier.boundsWorld, requiredBounds)) {
        // SCM-03: Hollow out solid mass WITHOUT changing outer contour! Stop upward escalation.
        changes.push({
          entityId: carrier.id,
          mapId: carrier.mapId,
          featureId: carrier.featureId,
          labelDe: carrier.labelDe,
          role: carrier.role,
          relation: resolveRelation(world, carrier.id),
          kind: 'carve_cavity',
          prevBoundsWorld: carrier.boundsWorld,
          nextBoundsWorld: carrier.boundsWorld,
          nextCavityBoundsWorld: nextCavity,
        });
        break;
      }

      // SCM-03 outer breach: hollow cavity AND expand outer contour of solid mass, then escalate!
      const nextCarrierBounds = expandBoundsToFit(carrier.boundsWorld, requiredBounds, pad);
      const nextCarrierPoly = carrier.polygonWorld
        ? remapPolygonToBounds(carrier.polygonWorld, carrier.boundsWorld, nextCarrierBounds)
        : undefined;
      changes.push({
        entityId: carrier.id,
        mapId: carrier.mapId,
        featureId: carrier.featureId,
        labelDe: carrier.labelDe,
        role: carrier.role,
        relation: resolveRelation(world, carrier.id),
        kind: 'grow_carrier',
        prevBoundsWorld: carrier.boundsWorld,
        nextBoundsWorld: nextCarrierBounds,
        ...(nextCarrierPoly ? { nextPolygonWorld: nextCarrierPoly } : {}),
        nextCavityBoundsWorld: nextCavity,
      });
      grownCarrierIds.push(carrier.id);
      grownLabelsDe.push(carrier.labelDe);
      changedTopographyBounds.set(carrier.id, {
        prev: carrier.boundsWorld,
        next: nextCarrierBounds,
      });
      requiredBounds = nextCarrierBounds;
      continue;
    }

    // Standard CONTAINED upward check: STOP at first ancestor that accommodates without growing (INV-3)
    if (boundsContains(carrier.boundsWorld, requiredBounds)) {
      break;
    }

    const nextCarrierBounds = expandBoundsToFit(carrier.boundsWorld, requiredBounds, pad);
    const nextCarrierPoly = carrier.polygonWorld
      ? remapPolygonToBounds(carrier.polygonWorld, carrier.boundsWorld, nextCarrierBounds)
      : undefined;
    changes.push({
      entityId: carrier.id,
      mapId: carrier.mapId,
      featureId: carrier.featureId,
      labelDe: carrier.labelDe,
      role: carrier.role,
      relation: resolveRelation(world, carrier.id),
      kind: 'grow_carrier',
      prevBoundsWorld: carrier.boundsWorld,
      nextBoundsWorld: nextCarrierBounds,
      ...(nextCarrierPoly ? { nextPolygonWorld: nextCarrierPoly } : {}),
    });
    grownCarrierIds.push(carrier.id);
    grownLabelsDe.push(carrier.labelDe);
    changedTopographyBounds.set(carrier.id, {
      prev: carrier.boundsWorld,
      next: nextCarrierBounds,
    });
    requiredBounds = nextCarrierBounds;
  }

  // SCM-04: Reconcile any active freeland entities crossing changed topography/landmasses
  if (changedTopographyBounds.size > 0) {
    for (const entity of Object.values(world.entities)) {
      if (entity.status !== 'active') continue;
      if (!isFreelandRelation(resolveRelation(world, entity.id))) continue;
      // Find first changed carrier/landmass matching this freeland entity
      let delta = entity.carrierId ? changedTopographyBounds.get(entity.carrierId) : undefined;
      if (!delta) {
        for (const [, entry] of changedTopographyBounds) {
          if (boundsIntersects(entry.prev, entity.boundsWorld) || boundsIntersects(entry.next, entity.boundsWorld)) {
            delta = entry;
            break;
          }
        }
      }
      if (!delta) continue;
      const rerouted = reconcileFlowingAgainstGrownOrChangedBounds(entity, delta.prev, delta.next);
      if (!rerouted) continue;
      changes.push({
        entityId: entity.id,
        mapId: entity.mapId,
        featureId: entity.featureId,
        labelDe: entity.labelDe,
        role: entity.role,
        relation: 'freeland',
        kind: rerouted.kind,
        prevBoundsWorld: entity.boundsWorld,
        nextBoundsWorld: rerouted.nextBounds,
        nextPolylineWorld: rerouted.nextPolyline,
        nextClippedSegmentsWorld: rerouted.nextSegments,
      });
      reroutedFlowingIds.push(entity.id);
    }
  }

  return {
    ok: true,
    plan: {
      intent,
      targetEntityId: target.id,
      targetRelation: relation,
      requiresConfirmation: grownCarrierIds.length > 0 ? 'grow' : 'none',
      grownCarrierIds,
      archivedDescendantIds: [],
      reroutedFlowingIds,
      cascadeCounts: {
        ...EMPTY_CASCADE_COUNTS,
        flowingAffected: reroutedFlowingIds.length,
      },
      changes,
      affectedMapIds: collectAffectedMapIds(changes),
      summaryDe: buildGrowthSummaryDe(target.labelDe, grownLabelsDe),
    },
  };
}

function planReparent(
  world: SpatialWorldModel,
  target: SpatialEntityNode,
  intent: Extract<SpatialEditIntent, { kind: 'reparent' }>,
): SpatialPropagationPlanResult {
  if (intent.nextCarrierId === target.id) {
    return {
      ok: false,
      code: 'cycle-rejected',
      violations: [
        {
          invariant: 'INV-2',
          code: 'carrier-cycle',
          entityId: target.id,
          carrierId: intent.nextCarrierId,
          reasonDe: `Selbst-Zyklus abgelehnt: „${target.labelDe}“ kann nicht sein eigener Träger sein.`,
        },
      ],
      reasonDe: `Selbst-Zyklus abgelehnt: „${target.labelDe}“ kann nicht sein eigener Träger sein.`,
    };
  }

  const nextCarrier = world.entities[intent.nextCarrierId];
  if (!nextCarrier) {
    return {
      ok: false,
      code: 'missing-carrier',
      violations: [
        {
          invariant: 'INV-2',
          code: 'missing-carrier',
          entityId: target.id,
          carrierId: intent.nextCarrierId,
          reasonDe: `Ziel-Träger „${intent.nextCarrierId}“ existiert nicht.`,
        },
      ],
      reasonDe: `Ziel-Träger „${intent.nextCarrierId}“ existiert nicht.`,
    };
  }
  if (nextCarrier.status === 'archived') {
    return {
      ok: false,
      code: 'entity-archived',
      violations: [
        {
          invariant: 'INV-4',
          code: 'active-child-in-archived-carrier',
          entityId: target.id,
          carrierId: nextCarrier.id,
          reasonDe: `Ziel-Träger „${nextCarrier.labelDe}“ ist archiviert.`,
        },
      ],
      reasonDe: `Ziel-Träger „${nextCarrier.labelDe}“ ist archiviert.`,
    };
  }

  // INV-5: Topography cannot be reparented under river/road/building/room/prop
  if (
    TOPOGRAPHY_ROLES.has(target.role) &&
    FORBIDDEN_CARRIERS_FOR_TOPOGRAPHY.has(nextCarrier.role)
  ) {
    return {
      ok: false,
      code: 'topography-inversion-rejected',
      violations: [
        {
          invariant: 'INV-5',
          code: 'topography-dependency-inverted',
          entityId: target.id,
          carrierId: nextCarrier.id,
          reasonDe: `Topografie „${target.labelDe}“ darf nicht unter „${nextCarrier.labelDe}“ (${nextCarrier.role}) liegen.`,
        },
      ],
      reasonDe: `INV-5 verletzt: Topografie „${target.labelDe}“ darf nicht von „${nextCarrier.labelDe}“ abhängen.`,
    };
  }

  // Cycle check: walk from nextCarrier up to root; if target.id appears → cycle! (SCM-08)
  const carrierChain = resolveCarrierChain(world, nextCarrier.id);
  if (!carrierChain.ok || carrierChain.chain.some((n) => n.id === target.id)) {
    return {
      ok: false,
      code: 'cycle-rejected',
      violations: [
        {
          invariant: 'INV-2',
          code: 'carrier-cycle',
          entityId: target.id,
          carrierId: nextCarrier.id,
          reasonDe: `Zyklus abgelehnt: „${nextCarrier.labelDe}“ liegt bereits unterhalb von „${target.labelDe}“.`,
        },
      ],
      reasonDe: `Zyklus im Containment-Graphen abgelehnt (SCM-08 / INV-2).`,
    };
  }

  // Simulate reparent and check upward growth along new carrier chain
  const pad = Math.max(0, intent.growPadding ?? 0);
  const relation = resolveRelation(world, target.id);
  const changes: SpatialEntityChange[] = [
    {
      entityId: target.id,
      mapId: target.mapId,
      featureId: target.featureId,
      labelDe: target.labelDe,
      role: target.role,
      relation,
      kind: 'reparent_entity',
      prevBoundsWorld: target.boundsWorld,
      nextBoundsWorld: target.boundsWorld,
      nextCarrierId: nextCarrier.id,
    },
  ];
  const grownCarrierIds: string[] = [];
  const grownLabelsDe: string[] = [];

  if (!isFreelandRelation(relation)) {
    let required = target.boundsWorld;
    for (const anc of carrierChain.chain) {
      if (boundsContains(anc.boundsWorld, required)) break;
      const expanded = expandBoundsToFit(anc.boundsWorld, required, pad);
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
      grownLabelsDe.push(anc.labelDe);
      required = expanded;
    }
  }

  return {
    ok: true,
    plan: {
      intent,
      targetEntityId: target.id,
      targetRelation: relation,
      requiresConfirmation: grownCarrierIds.length > 0 ? 'grow' : 'none',
      grownCarrierIds,
      archivedDescendantIds: [],
      reroutedFlowingIds: [],
      cascadeCounts: EMPTY_CASCADE_COUNTS,
      changes,
      affectedMapIds: collectAffectedMapIds(changes),
      summaryDe:
        grownLabelsDe.length > 0
          ? buildGrowthSummaryDe(target.labelDe, grownLabelsDe)
          : `„${target.labelDe}“ wird „${nextCarrier.labelDe}“ zugeordnet.`,
    },
  };
}

export { planResizeOrMove, planReparent };
