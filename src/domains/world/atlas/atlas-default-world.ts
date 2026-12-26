/**
 * atlas-default-world — Calibrated Bottom-Up Default World (Donalu, SWS-02/C1–C6).
 * Location: src/domains/world/atlas/atlas-default-world.ts
 *
 * Pure domain — no React / Three.js / Host / Node built-ins.
 *
 * Structure (Ben's fixed decisions, ADR-SWS-01 §4):
 *  - 1 World root (`Welt` / Donalu, calibrated 250 m/unit = 250 km × 250 km)
 *  - 2 Continents (Kontinent Westmark, Kontinent Ostmark; 100 m/unit)
 *  - 4 Countries (Nordreich, Südmark; Sonnenküste, Eisengrat; 25 m/unit)
 *  - 10 Places (2–3 per country; 1 m/unit = 1 km × 1 km)
 *  - 1 Deep Reference Place: Dornhain → Taverne Zum Flüstern (0.04 m/unit)
 *    → Schankraum (0.02 m/unit, Tisch/Stühle/Fass/Lampe)
 *  - 4 Procedural Dungeons via Dungeon-Forge (0.08 m/unit, direction = top-down)
 *
 * Strict Bottom-Up Geometry:
 *  - Finest maps (Schankraum, Taverne, 10 Orte) are authored first.
 *  - Länder derive settlement footprints, rivers, roads, landmarks from Orte.
 *  - Kontinente derive country landmasses, rivers, roads, landmarks from Länder.
 *  - Welt derives continents, rivers, roads, landmarks from Kontinente.
 *  - Zero overlapping sibling anchors, zero shear, calibrated from Day 1,
 *    existing UnifiedCanvasStampType IDs only.
 */
import {
  ATLAS_GEOMETRY_STRUCTURE_DIRECTION,
  computeGeometryDerivedFingerprint,
  deriveCalibratedChildMetersPerUnit,
  deriveCoarseObjectFromChild,
  deriveCoarseRoomFromChild,
  deriveCoarseStrokeFromChild,
  findGeometryOwnershipConflicts,
  type AtlasDerivedGeometryRef,
  type AtlasGeometryOwner,
} from './atlas-geometry-ownership';
import type { AtlasHeightfield } from './atlas-heightfield';
import { DEFAULT_ATLAS_BOUNDS } from './world-atlas.types';
import {
  isAtlasWorldError,
  localToWorld,
  worldToLocal,
  type AtlasWorldSpaceNode,
} from './atlas-world-space';
import {
  parentAnchorsOverlapAabb,
  type ParentSpatialAnchor,
} from './map-frame';
import {
  emptyUnifiedCanvasDoc,
  type UnifiedCanvasDoc,
  type UnifiedCanvasMaterial,
  type UnifiedCanvasObject,
  type UnifiedCanvasRoom,
  type UnifiedCanvasStroke,
} from './unified-canvas-doc';
import {
  ANCHOR_CRYPT,
  ANCHOR_DORNHAIN,
  ANCHOR_EISENGRAT,
  ANCHOR_FELSWACHT_MINE,
  ANCHOR_MOORBRUECK_VAULT,
  ANCHOR_NORDREICH,
  ANCHOR_OSTMARK,
  ANCHOR_SONNENKUESTE,
  ANCHOR_STURMPASS_FORT,
  ANCHOR_SUEDMARK,
  ANCHOR_TAPROOM,
  ANCHOR_TAVERN,
  ANCHOR_WESTMARK,
  ATLAS_DEFAULT_WORLD_ROOT_SEED,
  DEFAULT_KRYPTA_FORGE_PARAMS,
  EXTRA_DUNGEON_PARAMS,
  WORLD_MPU,
  baseOutdoorDoc,
  buildDefaultDornhainCanvas,
  buildDefaultTaproomCanvas,
  buildDefaultTavernCanvas,
  forgeDungeonCanvas,
  mustPoly,
  rectRoom,
  stamp,
  stroke,
  type DefaultWorldMapSpec,
  type DefaultWorldPlaceSpec,
} from './atlas-default-world-helpers';
import {
  COUNTRY_BLUEPRINTS,
  PLACE_BLUEPRINTS,
  type ContinentBlueprint,
  buildStandardPlaceCanvas,
} from './atlas-default-world-blueprints';
import { buildSharedWorldHeightfieldFromRegions } from './atlas-default-world-heightfield';
import {
  buildDefaultWorldMapSpecs,
  buildDefaultWorldPlaceSpecs,
} from './atlas-default-world-places';

export {
  ATLAS_DEFAULT_WORLD_ROOT_METERS_PER_UNIT,
  ATLAS_DEFAULT_WORLD_ROOT_SEED,
  DEFAULT_DORNHAIN_HILLS,
  DEFAULT_KRYPTA_FORGE_PARAMS,
  buildDefaultDornhainCanvas,
  buildDefaultDornhainHeightfield,
  buildDefaultTaproomCanvas,
  buildDefaultTavernCanvas,
  type DefaultWorldMapSpec,
  type DefaultWorldPlaceSpec,
} from './atlas-default-world-helpers';

export function buildDefaultWorldHeightfield(): AtlasHeightfield {
  const bundle = buildCalibratedDefaultWorld();
  if (!bundle.rootDoc.heightfield) {
    throw new Error('Default world root heightfield missing');
  }
  return bundle.rootDoc.heightfield;
}

const CONTINENT_BLUEPRINTS: readonly ContinentBlueprint[] = [
  {
    seedKey: 'dornhain.map.continent.westmark',
    placeSeedKey: 'continent.westmark',
    title: 'Kontinent Westmark',
    description: 'Westlicher Kontinent Donalu (Bottom-Up aus Nordreich & Südmark abgeleitet).',
    anchor: ANCHOR_WESTMARK,
    worldRoomId: 'w.west-core',
    worldRiverId: 'w.river-w',
    sortOrder: 0,
  },
  {
    seedKey: 'dornhain.map.continent.ostmark',
    placeSeedKey: 'continent.ostmark',
    title: 'Kontinent Ostmark',
    description: 'Östlicher Kontinent Donalu (Bottom-Up aus Sonnenküste & Eisengrat abgeleitet).',
    anchor: ANCHOR_OSTMARK,
    worldRoomId: 'w.east-core',
    worldRiverId: 'w.river-e',
    sortOrder: 82,
  },
];

export type CalibratedDefaultWorldBundle = {
  readonly rootSeedKey: typeof ATLAS_DEFAULT_WORLD_ROOT_SEED;
  readonly rootMetersPerUnit: number;
  readonly rootDoc: UnifiedCanvasDoc;
  readonly maps: readonly DefaultWorldMapSpec[];
  readonly places: readonly DefaultWorldPlaceSpec[];
  readonly owners: readonly AtlasGeometryOwner[];
  readonly derivedRefs: readonly AtlasDerivedGeometryRef[];
  readonly worldNodes: Readonly<Record<string, AtlasWorldSpaceNode>>;
};

let cachedBundle: CalibratedDefaultWorldBundle | null = null;

/**
 * Assemble the complete calibrated Bottom-Up default world (cached immutable bundle).
 * Order of construction is STRICTLY bottom-up:
 *   Raum/Dungeons → Gebäude → 10 Orte → 4 Länder → 2 Kontinente → Welt Donalu.
 */
export function buildCalibratedDefaultWorld(): CalibratedDefaultWorldBundle {
  if (cachedBundle) return cachedBundle;

  const owners: AtlasGeometryOwner[] = [];
  const derivedRefs: AtlasDerivedGeometryRef[] = [];

  // 1) Finest interiors + procedural dungeons
  const taproomDoc = buildDefaultTaproomCanvas();
  const tavernDoc = buildDefaultTavernCanvas();
  const krypta = forgeDungeonCanvas(DEFAULT_KRYPTA_FORGE_PARAMS);
  const kryptaDoc: UnifiedCanvasDoc = {
    ...krypta.doc,
    objects: [
      ...krypta.doc.objects,
      stamp('dlamp-1425-boss-a', 'lampe', 358, 313, 0.35),
      stamp('dlamp-1425-boss-b', 'lampe', 480, 313, 0.35),
      stamp('dtable-1425-hall', 'tisch', 383, 536, 0.44),
      stamp('dbarrel-1425-entry', 'fass', 694, 583, 0.38),
      stamp('dcrate-1425-entry', 'kiste', 694, 668, 0.36),
      stamp('dcrate-1425-storage-b', 'kiste', 534, 668, 0.36),
      stamp('dchest-1425-west', 'kiste', 304, 642, 0.38),
      stamp('dlamp-1425-west', 'lampe', 310, 686, 0.35),
    ],
  };
  const felswachtMine = forgeDungeonCanvas(EXTRA_DUNGEON_PARAMS.felswachtMine);
  const moorbrueckVault = forgeDungeonCanvas(EXTRA_DUNGEON_PARAMS.moorbrueckVault);
  const sturmpassFort = forgeDungeonCanvas(EXTRA_DUNGEON_PARAMS.sturmpassFort);

  owners.push(
    {
      structure: 'room',
      structureId: 'room.dornhain.taproom',
      direction: ATLAS_GEOMETRY_STRUCTURE_DIRECTION.room,
      authoritativeMapId: 'dornhain.map.room.taproom',
    },
    {
      structure: 'building',
      structureId: 'building.dornhain.tavern',
      direction: ATLAS_GEOMETRY_STRUCTURE_DIRECTION.building,
      authoritativeMapId: 'dornhain.map.loc.tavern',
    },
    {
      structure: 'dungeon',
      structureId: 'dungeon.dornhain.crypt',
      direction: ATLAS_GEOMETRY_STRUCTURE_DIRECTION.dungeon,
      authoritativeMapId: 'dornhain.map.loc.crypt',
    },
    {
      structure: 'dungeon',
      structureId: 'dungeon.felswacht.mine',
      direction: ATLAS_GEOMETRY_STRUCTURE_DIRECTION.dungeon,
      authoritativeMapId: 'dornhain.map.loc.felswacht-mine',
    },
    {
      structure: 'dungeon',
      structureId: 'dungeon.moorbrueck.vault',
      direction: ATLAS_GEOMETRY_STRUCTURE_DIRECTION.dungeon,
      authoritativeMapId: 'dornhain.map.loc.moorbrueck-vault',
    },
    {
      structure: 'dungeon',
      structureId: 'dungeon.sturmpass.fort',
      direction: ATLAS_GEOMETRY_STRUCTURE_DIRECTION.dungeon,
      authoritativeMapId: 'dornhain.map.loc.sturmpass-fort',
    },
  );

  // 2) 10 Authoritative Places (Orte)
  const placeDocs = new Map<string, UnifiedCanvasDoc>();
  for (const bp of PLACE_BLUEPRINTS) {
    const doc = bp.customBuild ? bp.customBuild() : buildStandardPlaceCanvas(bp);
    placeDocs.set(bp.seedKey, doc);
    owners.push({
      structure: 'terrain',
      structureId: `terrain.${bp.placeSeedKey}`,
      direction: 'bottom-up',
      authoritativeMapId: bp.seedKey,
    });
    if (bp.riverPoints) {
      owners.push({
        structure: 'river',
        structureId: `river.${bp.placeSeedKey}`,
        direction: 'bottom-up',
        authoritativeMapId: bp.seedKey,
      });
    }
    owners.push({
      structure: 'road',
      structureId: `road.${bp.placeSeedKey}`,
      direction: 'bottom-up',
      authoritativeMapId: bp.seedKey,
    });
  }

  // 3) 4 Countries — OVERLAYS on the ONE shared world terrain (political borders, rivers, roads, pins)
  //    NO separate `.realm` landmass island rooms!
  const countryDocs = new Map<string, UnifiedCanvasDoc>();
  const countryBorderPolys = new Map<string, readonly (readonly [number, number])[]>();
  for (const cbp of COUNTRY_BLUEPRINTS) {
    const childPlaces = PLACE_BLUEPRINTS.filter((p) => p.countrySeedKey === cbp.seedKey);
    const closedBorderRing: (readonly [number, number])[] =
      cbp.polygon.length >= 3 ? [...cbp.polygon, cbp.polygon[0]!] : [...cbp.polygon];
    countryBorderPolys.set(cbp.seedKey, cbp.polygon);
    const derivedRooms: UnifiedCanvasRoom[] = [];
    const derivedStrokes: UnifiedCanvasStroke[] = [
      stroke(`c.${cbp.placeSeedKey}.border`, 'stein', 5, closedBorderRing),
    ];
    const derivedObjects: UnifiedCanvasObject[] = [];

    owners.push({
      structure: 'political',
      structureId: `political.${cbp.placeSeedKey}`,
      direction: 'bottom-up',
      authoritativeMapId: cbp.seedKey,
    });

    const roadWaypoints: [number, number][] = [];
    const riverWaypoints: [number, number][] = [];

    for (const pbp of childPlaces) {
      const pdoc = placeDocs.get(pbp.seedKey)!;
      // Derive child rivers & roads directly via anchor transform (overlays on shared ground)
      for (const st of pdoc.strokes) {
        const ds = deriveCoarseStrokeFromChild(pbp.anchor, st, `der.${pbp.placeSeedKey}.${st.id}`, {
          minWidth: 4,
          maxWidth: 10,
        });
        if (ds) {
          derivedStrokes.push(ds);
          derivedRefs.push({
            derivedFeatureId: ds.id,
            sourceMapId: pbp.seedKey,
            sourceFeatureId: st.id,
            structure: st.material === 'wasser' ? 'river' : 'road',
            fingerprint: computeGeometryDerivedFingerprint(pbp.seedKey, ds),
          });
          if (st.material === 'wasser') {
            riverWaypoints.push([ds.points[0]![0], ds.points[0]![1]]);
            riverWaypoints.push([
              ds.points[ds.points.length - 1]![0],
              ds.points[ds.points.length - 1]![1],
            ]);
          } else if (st.material === 'pflaster') {
            roadWaypoints.push([pbp.anchor.centerX, pbp.anchor.centerY]);
          }
        }
      }
      // Derive primary settlement landmark stamp
      const mainObj = pdoc.objects[0];
      if (mainObj) {
        const dobj = deriveCoarseObjectFromChild(
          pbp.anchor,
          mainObj,
          `g.pin.${pbp.placeSeedKey.replace(/^place\./, '')}`,
          { minSize: 0.45, maxSize: 0.6 },
        );
        derivedObjects.push(dobj);
        derivedRefs.push({
          derivedFeatureId: dobj.id,
          sourceMapId: pbp.seedKey,
          sourceFeatureId: mainObj.id,
          structure: 'building',
          fingerprint: computeGeometryDerivedFingerprint(pbp.seedKey, dobj),
        });
      }
    }

    // Connective inter-settlement road joining exact derived place centers
    if (roadWaypoints.length >= 2) {
      derivedStrokes.push(stroke(`c.${cbp.placeSeedKey}.highway`, 'pflaster', 8, roadWaypoints));
    }
    // Connective river spine joining exact derived child river endpoints
    if (riverWaypoints.length >= 2) {
      derivedStrokes.push(stroke(`c.${cbp.placeSeedKey}.river`, 'wasser', 9, riverWaypoints));
    }

    countryDocs.set(cbp.seedKey, baseOutdoorDoc(derivedRooms, derivedStrokes, derivedObjects));
  }

  // 4) 2 Continents — OVERLAYS on the ONE shared world terrain (NO separate `g.land.*` landmass islands!)
  const continentDocs = new Map<string, UnifiedCanvasDoc>();
  const continentHullBySeed = new Map<string, UnifiedCanvasRoom>();
  for (const cont of CONTINENT_BLUEPRINTS) {
    const childCountries = COUNTRY_BLUEPRINTS.filter((c) => c.continentSeedKey === cont.seedKey);
    const derivedRooms: UnifiedCanvasRoom[] = [];
    const derivedStrokes: UnifiedCanvasStroke[] = [];
    const derivedObjects: UnifiedCanvasObject[] = [];

    // Compute continent coastline hull enclosing its child countries (used to sculpt the ONE world heightfield)
    const hullPts: [number, number][] = [];
    for (const cbp of childCountries) {
      const cdoc = countryDocs.get(cbp.seedKey)!;
      const borderStroke = cdoc.strokes.find((s) => s.id.endsWith('.border'));
      if (borderStroke) {
        const dsBorder = deriveCoarseStrokeFromChild(
          cbp.anchor,
          borderStroke,
          `der.${cbp.placeSeedKey}.border`,
          { minWidth: 4, maxWidth: 7 },
        );
        if (dsBorder) {
          derivedStrokes.push(dsBorder);
          for (const pt of dsBorder.points) hullPts.push([pt[0], pt[1]]);
          derivedRefs.push({
            derivedFeatureId: dsBorder.id,
            sourceMapId: cbp.seedKey,
            sourceFeatureId: borderStroke.id,
            structure: 'political',
            fingerprint: computeGeometryDerivedFingerprint(cbp.seedKey, dsBorder),
          });
        }
      }
      // Project country highways & rivers up to continent
      for (const st of cdoc.strokes) {
        if (!st.id.endsWith('.highway') && !st.id.endsWith('.river')) continue;
        const ds = deriveCoarseStrokeFromChild(
          cbp.anchor,
          st,
          `der.${cbp.placeSeedKey}.${st.id.endsWith('.river') ? 'river' : 'road'}`,
          { minWidth: 5, maxWidth: 10 },
        );
        if (ds) {
          derivedStrokes.push(ds);
          derivedRefs.push({
            derivedFeatureId: ds.id,
            sourceMapId: cbp.seedKey,
            sourceFeatureId: st.id,
            structure: st.material === 'wasser' ? 'river' : 'road',
            fingerprint: computeGeometryDerivedFingerprint(cbp.seedKey, ds),
          });
        }
      }
      // Project country settlement markers up to continent
      for (const obj of cdoc.objects) {
        const dobj = deriveCoarseObjectFromChild(cbp.anchor, obj, `cont.${obj.id}`, {
          minSize: 0.38,
          maxSize: 0.55,
        });
        derivedObjects.push(dobj);
      }
    }

    // Derive continent landmass envelope (feeds ONLY the World Root heightfield + world metadata hull)
    const minX = Math.max(90, Math.min(...hullPts.map((p) => p[0])) - 90);
    const maxX = Math.min(910, Math.max(...hullPts.map((p) => p[0])) + 90);
    const minY = Math.max(90, Math.min(...hullPts.map((p) => p[1])) - 80);
    const maxY = Math.min(910, Math.max(...hullPts.map((p) => p[1])) + 80);
    const midX = Math.round((minX + maxX) / 2);
    const midY = Math.round((minY + maxY) / 2);
    const continentHull = mustPoly(`hull.${cont.placeSeedKey.replace(/^continent\./, '')}`, 'gras', [
      [Math.round(minX + 35), Math.round(minY + 20)],
      [midX, Math.round(minY)],
      [Math.round(maxX - 30), Math.round(minY + 35)],
      [Math.round(maxX), midY],
      [Math.round(maxX - 40), Math.round(maxY - 25)],
      [midX, Math.round(maxY)],
      [Math.round(minX + 30), Math.round(maxY - 35)],
      [Math.round(minX), midY],
    ]);
    continentHullBySeed.set(cont.seedKey, continentHull);

    owners.push({
      structure: 'landmass',
      structureId: `landmass.${cont.placeSeedKey}`,
      direction: 'bottom-up',
      authoritativeMapId: ATLAS_DEFAULT_WORLD_ROOT_SEED,
    });

    // Continent doc holds ONLY overlays (political borders, rivers, roads, markers) — NO landmass island room!
    continentDocs.set(
      cont.seedKey,
      baseOutdoorDoc(derivedRooms, derivedStrokes, derivedObjects),
    );
  }

  // 5) Build World Space graph so World Root can derive exact multi-level positions
  const worldNodes: Record<string, AtlasWorldSpaceNode> = {
    [ATLAS_DEFAULT_WORLD_ROOT_SEED]: {
      id: ATLAS_DEFAULT_WORLD_ROOT_SEED,
      parentAnchor: null,
      bounds: DEFAULT_ATLAS_BOUNDS,
    },
    'dornhain.map.continent.westmark': {
      id: 'dornhain.map.continent.westmark',
      parentAnchor: ANCHOR_WESTMARK,
      bounds: DEFAULT_ATLAS_BOUNDS,
    },
    'dornhain.map.continent.ostmark': {
      id: 'dornhain.map.continent.ostmark',
      parentAnchor: ANCHOR_OSTMARK,
      bounds: DEFAULT_ATLAS_BOUNDS,
    },
    ...Object.fromEntries(
      COUNTRY_BLUEPRINTS.map((c) => [
        c.seedKey,
        { id: c.seedKey, parentAnchor: c.anchor, bounds: DEFAULT_ATLAS_BOUNDS },
      ]),
    ),
    ...Object.fromEntries(
      PLACE_BLUEPRINTS.map((p) => [
        p.seedKey,
        { id: p.seedKey, parentAnchor: p.anchor, bounds: DEFAULT_ATLAS_BOUNDS },
      ]),
    ),
    'dornhain.map.loc.tavern': {
      id: 'dornhain.map.loc.tavern',
      parentAnchor: ANCHOR_TAVERN,
      bounds: DEFAULT_ATLAS_BOUNDS,
    },
    'dornhain.map.room.taproom': {
      id: 'dornhain.map.room.taproom',
      parentAnchor: ANCHOR_TAPROOM,
      bounds: DEFAULT_ATLAS_BOUNDS,
    },
    'dornhain.map.loc.crypt': {
      id: 'dornhain.map.loc.crypt',
      parentAnchor: ANCHOR_CRYPT,
      bounds: DEFAULT_ATLAS_BOUNDS,
    },
    'dornhain.map.loc.felswacht-mine': {
      id: 'dornhain.map.loc.felswacht-mine',
      parentAnchor: ANCHOR_FELSWACHT_MINE,
      bounds: DEFAULT_ATLAS_BOUNDS,
    },
    'dornhain.map.loc.moorbrueck-vault': {
      id: 'dornhain.map.loc.moorbrueck-vault',
      parentAnchor: ANCHOR_MOORBRUECK_VAULT,
      bounds: DEFAULT_ATLAS_BOUNDS,
    },
    'dornhain.map.loc.sturmpass-fort': {
      id: 'dornhain.map.loc.sturmpass-fort',
      parentAnchor: ANCHOR_STURMPASS_FORT,
      bounds: DEFAULT_ATLAS_BOUNDS,
    },
  };

  // 6) World Root (`Welt` / Donalu) — Owns the ONE Shared World Heightfield + derived overlays
  const worldRooms: UnifiedCanvasRoom[] = [rectRoom('w.ocean', 'wasser', 0, 0, 1000, 1000)];
  const worldStrokes: UnifiedCanvasStroke[] = [];
  const worldObjects: UnifiedCanvasObject[] = [];
  const worldContinentPolys: (readonly (readonly [number, number])[])[] = [];
  const worldCountryRegions: {
    readonly material: UnifiedCanvasMaterial;
    readonly poly: readonly (readonly [number, number])[];
  }[] = [];

  for (const cont of CONTINENT_BLUEPRINTS) {
    const cdoc = continentDocs.get(cont.seedKey)!;
    const baseLand = continentHullBySeed.get(cont.seedKey);
    if (baseLand) {
      const derivedContinent = deriveCoarseRoomFromChild(cont.anchor, baseLand, cont.worldRoomId, {
        simplifyEpsilon: 1.0,
      });
      if (derivedContinent) {
        worldRooms.push(derivedContinent);
        if (derivedContinent.points && derivedContinent.points.length >= 3) {
          worldContinentPolys.push(derivedContinent.points);
        }
        derivedRefs.push({
          derivedFeatureId: derivedContinent.id,
          sourceMapId: cont.seedKey,
          sourceFeatureId: baseLand.id,
          structure: 'landmass',
          fingerprint: computeGeometryDerivedFingerprint(cont.seedKey, derivedContinent),
        });
      }
    }
    // Project country polygons to World Space for biome elevation sculpting in the ONE world heightfield
    const childCountries = COUNTRY_BLUEPRINTS.filter((c) => c.continentSeedKey === cont.seedKey);
    for (const cbp of childCountries) {
      const poly = countryBorderPolys.get(cbp.seedKey);
      if (!poly) continue;
      const worldPts: (readonly [number, number])[] = [];
      for (const [lx, ly] of poly) {
        const wpt = localToWorld(worldNodes, cbp.seedKey, { x: lx, y: ly });
        if (!isAtlasWorldError(wpt)) worldPts.push([wpt.value.x, wpt.value.y]);
      }
      if (worldPts.length >= 3) {
        worldCountryRegions.push({ material: cbp.terrainMaterial, poly: worldPts });
      }
    }
    // Derive primary river spine & highways/borders on world map (first river per continent keeps w.river-w / w.river-e)
    let riverIdx = 0;
    for (const st of cdoc.strokes) {
      const isRiver = st.material === 'wasser';
      const id =
        isRiver && riverIdx === 0
          ? cont.worldRiverId
          : `w.${cont.placeSeedKey.replace(/^continent\./, '')}.${st.id}`;
      if (isRiver) riverIdx += 1;
      const ds = deriveCoarseStrokeFromChild(cont.anchor, st, id, { minWidth: 5, maxWidth: 10 });
      if (ds) {
        worldStrokes.push(ds);
        derivedRefs.push({
          derivedFeatureId: ds.id,
          sourceMapId: cont.seedKey,
          sourceFeatureId: st.id,
          structure: isRiver ? 'river' : 'road',
          fingerprint: computeGeometryDerivedFingerprint(cont.seedKey, ds),
        });
      }
    }
  }

  // Derive exact world-space pins for all 10 places + Dornhain tavern/crypt (including secret flag!)
  const settlementCentersWorld: (readonly [number, number])[] = [];
  for (const pbp of PLACE_BLUEPRINTS) {
    const worldPos = localToWorld(worldNodes, pbp.seedKey, { x: 500, y: 500 });
    if (worldPos.ok) {
      settlementCentersWorld.push([worldPos.value.x, worldPos.value.y]);
      const slug = pbp.placeSeedKey.replace(/^place\./, '');
      worldObjects.push(
        stamp(
          `w.loc.${slug}`,
          pbp.primaryStamp,
          Math.round(worldPos.value.x * 100) / 100,
          Math.round(worldPos.value.y * 100) / 100,
          slug === 'dornhain' ? 0.42 : 0.36,
          { height: 1.2 },
        ),
      );
    }
  }
  const tavernWorldPos = localToWorld(worldNodes, 'dornhain.map.loc.tavern', { x: 500, y: 500 });
  if (tavernWorldPos.ok) {
    worldObjects.push(
      stamp(
        's.obj.tavern',
        'haus',
        Math.round(tavernWorldPos.value.x * 100) / 100,
        Math.round(tavernWorldPos.value.y * 100) / 100,
        0.4,
        { height: 1.1 },
      ),
    );
  }
  const cryptWorldPos = localToWorld(worldNodes, 'dornhain.map.loc.crypt', { x: 500, y: 500 });
  if (cryptWorldPos.ok) {
    const cx = Math.round(cryptWorldPos.value.x * 100) / 100;
    const cy = Math.round(cryptWorldPos.value.y * 100) / 100;
    worldObjects.push(stamp('s.obj.crypt', 'fels', cx, cy, 0.38, { secret: true }));
    worldRooms.push(rectRoom('s.crypt', 'stein', cx - 2, cy - 2, 4, 4, true));
  }

  const worldHeightfield = buildSharedWorldHeightfieldFromRegions({
    continentPolys: worldContinentPolys,
    countryRegions: worldCountryRegions,
    rivers: worldStrokes.filter((s) => s.material === 'wasser'),
    settlementCenters: settlementCentersWorld,
  });

  const rootDoc: UnifiedCanvasDoc = {
    ...emptyUnifiedCanvasDoc(false),
    rooms: worldRooms,
    strokes: worldStrokes,
    objects: worldObjects,
    heightfield: worldHeightfield,
  };


  // 7) Ordered parent→child map specs (22 child maps + 1 world root = 23 total)
  const maps = buildDefaultWorldMapSpecs({
    continentDocs,
    countryDocs,
    placeDocs,
    tavernDoc,
    taproomDoc,
    kryptaDoc,
    krypta,
    felswachtMine,
    moorbrueckVault,
    sturmpassFort,
  });

  // 8) Ordered parent→child place specs (keeps all original Dornhain place seeds intact)
  const places = buildDefaultWorldPlaceSpecs();

  cachedBundle = {
    rootSeedKey: ATLAS_DEFAULT_WORLD_ROOT_SEED,
    rootMetersPerUnit: WORLD_MPU,
    rootDoc,
    maps,
    places,
    owners,
    derivedRefs,
    worldNodes,
  };
  return cachedBundle;
}

/**
 * Self-check helper verifying spatial + ownership + calibration integrity of the
 * default world (used by `sws-spatial-integrity` & `atlas-default-world` self-tests).
 */
export function verifyDefaultWorldIntegrity(): {
  readonly ok: boolean;
  readonly errors: readonly string[];
} {
  const bundle = buildCalibratedDefaultWorld();
  const errors: string[] = [];

  // 1) Ownership conflicts == 0
  const conflicts = findGeometryOwnershipConflicts(bundle.owners);
  if (conflicts.length > 0) {
    errors.push(`ownership conflicts: ${conflicts.map((c) => `${c.structure}:${c.kind}`).join(', ')}`);
  }

  // 2) Every node passes SWS-01 roundtrip < 1e-9
  for (const id of Object.keys(bundle.worldNodes)) {
    const pt = { x: 480, y: 480 };
    const w = localToWorld(bundle.worldNodes, id, pt);
    if (isAtlasWorldError(w)) {
      errors.push(`localToWorld failed on ${id}: ${w.error}`);
      continue;
    }
    const back = worldToLocal(bundle.worldNodes, id, w.value);
    if (isAtlasWorldError(back)) {
      errors.push(`worldToLocal failed on ${id}: ${back.error}`);
      continue;
    }
    if (Math.hypot(back.value.x - pt.x, back.value.y - pt.y) > 1e-9) {
      errors.push(`roundtrip drift on ${id}`);
    }
  }

  // 3) No sibling anchor overlap
  const byParent = new Map<string, ParentSpatialAnchor[]>();
  for (const m of bundle.maps) {
    const pid = m.parentMapSeedKey ?? bundle.rootSeedKey;
    const list = byParent.get(pid) ?? [];
    list.push({ ...m.parentAnchor, parentMapId: pid });
    byParent.set(pid, list);
  }
  for (const [pid, anchors] of byParent) {
    for (let i = 0; i < anchors.length; i += 1) {
      for (let j = i + 1; j < anchors.length; j += 1) {
        if (parentAnchorsOverlapAabb(anchors[i]!, anchors[j]!)) {
          errors.push(`sibling anchor overlap under ${pid}: #${i} and #${j}`);
        }
      }
    }
  }

  // 4) Calibration exact across all maps
  const mpuBySeed = new Map<string, number>([[bundle.rootSeedKey, bundle.rootMetersPerUnit]]);
  for (const m of bundle.maps) {
    const pid = m.parentMapSeedKey ?? bundle.rootSeedKey;
    const parentMpu = mpuBySeed.get(pid) ?? null;
    const expected = deriveCalibratedChildMetersPerUnit(parentMpu, m.parentAnchor);
    if (expected == null || Math.abs(expected - m.parentAnchor.metersPerUnit) > 1e-12) {
      errors.push(`calibration mismatch on ${m.seedKey}: expected ${expected}, got ${m.parentAnchor.metersPerUnit}`);
    }
    mpuBySeed.set(m.seedKey, m.parentAnchor.metersPerUnit);
  }

  return { ok: errors.length === 0, errors };
}

