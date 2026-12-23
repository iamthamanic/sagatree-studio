/**
 * atl4-c01-collab-worldbuilding.self-test — Collaborative worldbuilding 3-way merge,
 * conflict detection, SQLite 409 snapshot, TTL presence registry, AuthZ & purity checks (#1320).
 * Location: scripts/atl4-c01-collab-worldbuilding.self-test.mjs
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createJiti } from 'jiti';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url, { esmResolve: true });

const collab = await jiti.import(
  join(root, 'src/domains/world/atlas/atlas-collab-merge.ts'),
);
const canvasDoc = await jiti.import(
  join(root, 'src/domains/world/atlas/unified-canvas-doc.ts'),
);
const hostProjection = await import(
  pathToFileURL(join(root, 'server/src/modules/world/internal/party-map-projection.ts')).href
);
const { bootstrapHostPersistence } = await import(
  pathToFileURL(join(root, 'server/src/persistence/index.ts')).href
);
const { WorldAtlasStore } = await import(
  pathToFileURL(join(root, 'server/src/modules/world/internal/world-atlas-store.ts')).href
);
const { AtlasCollabPresenceRegistry } = await import(
  pathToFileURL(join(root, 'server/src/modules/world/internal/atlas-collab-presence.ts')).href
);

const { mergeUnifiedCanvasDocs3Way, resolveAtlasCollabConflicts } = collab;
const { emptyUnifiedCanvasDoc } = canvasDoc;

test('1) 3-way merge merges disjoint edits cleanly with zero conflicts and zero orphan doors', () => {
  const base = {
    ...emptyUnifiedCanvasDoc(false),
    walls: [{ id: 'w1', x1: 0, y1: 0, x2: 10, y2: 0, width: 0.4 }],
    doors: [{ id: 'd1', wallId: 'w1', t: 0.5, width: 1.2 }],
    objects: [{ id: 'o-base', type: 'baum', x: 5, y: 5, size: 1 }],
  };
  const local = {
    ...base,
    objects: [
      ...base.objects,
      { id: 'o-local', type: 'haus', x: 20, y: 20, size: 2 },
    ],
    rooms: [{ id: 'r-local', x: 10, y: 10, w: 6, h: 6, material: 'holz' }],
  };
  const remote = {
    ...base,
    objects: [
      ...base.objects,
      { id: 'o-remote', type: 'turm', x: 40, y: 40, size: 2.5 },
    ],
    strokes: [{ id: 's-remote', material: 'pflaster', width: 2, points: [[0, 0], [30, 30]] }],
    floors: [{ level: 1, label: '1. OG' }],
  };

  const result = mergeUnifiedCanvasDocs3Way(base, local, remote);
  assert.equal(result.conflicts.length, 0);
  const objIds = result.merged.objects.map((o) => o.id).sort();
  assert.deepEqual(objIds, ['o-base', 'o-local', 'o-remote']);
  assert.equal(result.merged.rooms.length, 1);
  assert.equal(result.merged.strokes.length, 1);
  assert.equal(result.merged.floors?.length, 1);
  assert.equal(result.merged.doors?.length, 1);
  assert.ok(result.autoMergedLocalCount >= 2);
  assert.ok(result.autoMergedRemoteCount >= 3);
});

test('2) same-feature conflicts (modify/modify, modify/delete, delete/modify, add/add, meta) resolve explicitly without silent loss', () => {
  const base = {
    ...emptyUnifiedCanvasDoc(false),
    objects: [
      { id: 'o-mod', type: 'baum', x: 10, y: 10, size: 1 },
      { id: 'o-md', type: 'fels', x: 20, y: 20, size: 1 },
      { id: 'o-dm', type: 'fass', x: 30, y: 30, size: 1 },
    ],
    layers: { ...emptyUnifiedCanvasDoc(false).layers, grid: true },
  };
  const local = {
    ...base,
    objects: [
      { id: 'o-mod', type: 'baum', x: 15, y: 10, size: 1.5 },
      { id: 'o-md', type: 'fels', x: 25, y: 20, size: 2 },
      { id: 'o-add', type: 'tisch', x: 50, y: 50, size: 1 },
    ],
    layers: { ...base.layers, grid: false },
  };
  const remote = {
    ...base,
    objects: [
      { id: 'o-mod', type: 'baum', x: 19, y: 12, size: 1.2 },
      { id: 'o-dm', type: 'fass', x: 35, y: 35, size: 1.1 },
      { id: 'o-add', type: 'stuhl', x: 52, y: 52, size: 1 },
    ],
    layers: { ...base.layers, roads: false },
  };

  const result = mergeUnifiedCanvasDocs3Way(base, local, remote);
  const byKey = new Map(result.conflicts.map((c) => [c.key, c]));
  assert.equal(byKey.get('objects:o-mod')?.kind, 'modify_modify');
  assert.equal(byKey.get('objects:o-md')?.kind, 'modify_delete');
  assert.equal(byKey.get('objects:o-dm')?.kind, 'delete_modify');
  assert.equal(byKey.get('objects:o-add')?.kind, 'add_add');
  assert.equal(byKey.get('meta:layers')?.kind, 'modify_modify');

  // Unspecified conflicts fail closed to 'remote'.
  const defaulted = resolveAtlasCollabConflicts(result, {});
  assert.equal(defaulted.objects.find((o) => o.id === 'o-mod')?.x, 19);
  assert.equal(defaulted.objects.find((o) => o.id === 'o-md'), undefined);
  assert.equal(defaulted.objects.find((o) => o.id === 'o-dm')?.x, 35);
  assert.equal(defaulted.objects.find((o) => o.id === 'o-add')?.type, 'stuhl');
  assert.equal(defaulted.layers.roads, false);

  // Explicit per-conflict choices apply precisely.
  const chosen = resolveAtlasCollabConflicts(result, {
    'objects:o-mod': 'local',
    'objects:o-md': 'local',
    'objects:o-dm': 'local',
    'objects:o-add': 'local',
    'meta:layers': 'local',
  });
  assert.equal(chosen.objects.find((o) => o.id === 'o-mod')?.x, 15);
  assert.equal(chosen.objects.find((o) => o.id === 'o-md')?.x, 25);
  assert.equal(chosen.objects.find((o) => o.id === 'o-dm'), undefined);
  assert.equal(chosen.objects.find((o) => o.id === 'o-add')?.type, 'tisch');
  assert.equal(chosen.layers.grid, false);
  assert.equal(chosen.layers.roads, true);
});

test('3) SQLite WorldAtlasStore returns authoritative 409 conflict snapshot & preserves player redaction', () => {
  const work = mkdtempSync(join(tmpdir(), 'atl4-c01-'));
  mkdirSync(join(work, 'data'));
  try {
    const boot = bootstrapHostPersistence({
      dataDir: join(work, 'data'),
      migrationsDir: join(root, 'server/migrations'),
    });
    assert.equal(boot.ok, true);
    const db = boot.db;
    const owner = `owner-${randomUUID().slice(0, 8)}`;
    const player = `player-${randomUUID().slice(0, 8)}`;
    const worldId = randomUUID();
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO worlds (id, owner_user_id, title, created_at, public_id)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(worldId, owner, 'ATL4-C01 Test', now, `WD-${randomUUID().slice(0, 5).toUpperCase()}`);

    const store = new WorldAtlasStore(db, {
      canAccessWorld: (ids, wId) => wId === worldId && (ids.includes(owner) || ids.includes(player)),
      resolveSagaProject: () => null,
      isActiveProjectMember: () => false,
      partyRevealedMapIds: () => [],
    });

    const baseDoc = {
      ...emptyUnifiedCanvasDoc(false),
      objects: [{ id: 'secret-1', type: 'kiste', x: 5, y: 5, size: 1, secret: true }],
    };
    const created = store.upsertMap([owner], {
      worldProfileId: worldId,
      mapId: null,
      parentMapId: null,
      kind: 'world',
      title: 'Dornhain Collab',
      sortOrder: 0,
      bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
      layers: { type: 'FeatureCollection', features: [] },
      basemapStoragePath: null,
      azgaarMapStoragePath: null,
      generatorMeta: { engine: 'unified_canvas', unifiedCanvas: baseDoc },
      expectedRevision: null,
    });
    assert.equal(created.ok, true);

    const updated = store.upsertMap([owner], {
      worldProfileId: worldId,
      mapId: created.value.id,
      parentMapId: null,
      kind: 'world',
      title: 'Dornhain Collab',
      sortOrder: 0,
      bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
      layers: { type: 'FeatureCollection', features: [] },
      basemapStoragePath: null,
      azgaarMapStoragePath: null,
      generatorMeta: {
        engine: 'unified_canvas',
        unifiedCanvas: {
          ...baseDoc,
          objects: [...baseDoc.objects, { id: 'obj-a', type: 'haus', x: 10, y: 10, size: 2 }],
        },
      },
      expectedRevision: created.value.revision,
    });
    assert.equal(updated.ok, true);

    // Stale revision write fails closed with 40001 + full server conflict snapshot.
    const stale = store.upsertMap([owner], {
      worldProfileId: worldId,
      mapId: created.value.id,
      parentMapId: null,
      kind: 'world',
      title: 'Dornhain Collab',
      sortOrder: 0,
      bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
      layers: { type: 'FeatureCollection', features: [] },
      basemapStoragePath: null,
      azgaarMapStoragePath: null,
      generatorMeta: { engine: 'unified_canvas', unifiedCanvas: baseDoc },
      expectedRevision: created.value.revision,
    });
    assert.equal(stale.ok, false);
    assert.equal(stale.error, '40001');
    assert.equal(stale.conflict?.currentRevision, updated.value.revision);
    assert.equal(stale.conflict?.currentMap.id, created.value.id);

    // Player write rejected (42501) without leaking server snapshot.
    const denied = store.upsertMap([player], {
      worldProfileId: worldId,
      mapId: created.value.id,
      parentMapId: null,
      kind: 'world',
      title: 'Hack',
      sortOrder: 0,
      bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
      layers: { type: 'FeatureCollection', features: [] },
      basemapStoragePath: null,
      azgaarMapStoragePath: null,
      generatorMeta: { engine: 'unified_canvas', unifiedCanvas: baseDoc },
      expectedRevision: created.value.revision,
    });
    assert.equal(denied.ok, false);
    assert.equal(denied.error, '42501');
    assert.equal(denied.conflict, undefined);

    // Redaction still strips secret entity after merge.
    const redactedMeta = hostProjection.redactPartyGeneratorMeta(updated.value.generatorMeta);
    assert.equal(
      hostProjection.partyPayloadLeaksSecrets({
        layers: { type: 'FeatureCollection', features: [] },
        generatorMeta: redactedMeta,
      }),
      false,
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test('4) AtlasCollabPresenceRegistry handles TTL expiry, per-actor/global caps, delete cleanup & opaque IDs', () => {
  let nowMs = 1_000;
  const reg = new AtlasCollabPresenceRegistry({
    ttlMs: 10_000,
    maxPerMap: 2,
    maxPerActor: 2,
    maxMaps: 2,
    now: () => nowMs,
  });
  reg.heartbeat({
    worldProfileId: 'w1',
    mapId: 'm1',
    clientId: 'c1',
    actorId: 'gm1',
    displayName: 'GM 1',
    activeTool: 'select',
    selectedEntityId: 'obj-1',
  });
  nowMs = 2_000;
  reg.heartbeat({
    worldProfileId: 'w1',
    mapId: 'm1',
    clientId: 'c2',
    actorId: 'gm2',
    displayName: 'GM 2',
    activeTool: 'stamp',
    selectedEntityId: null,
  });
  const listed = reg.list('w1', 'm1');
  assert.equal(listed.length, 2);
  assert.equal('actorId' in listed[0], false, 'raw internal actorId must not be exposed');
  assert.equal(typeof listed[0].presenceId, 'string');

  // Bounded capacity evicts oldest entry.
  nowMs = 3_000;
  const afterCap = reg.heartbeat({
    worldProfileId: 'w1',
    mapId: 'm1',
    clientId: 'c3',
    actorId: 'gm3',
    displayName: 'GM 3',
    activeTool: 'move',
    selectedEntityId: null,
  });
  assert.equal(afterCap.length, 2);
  assert.equal(afterCap[0].displayName, 'GM 3');
  assert.equal(afterCap[0].isSelf, true);
  assert.equal(afterCap[1].displayName, 'GM 2');
  assert.equal(afterCap[1].isSelf, false);

  // TTL expiry prunes c2 (>= ttlMs) while keeping c3.
  nowMs = 12_000;
  assert.deepEqual(reg.list('w1', 'm1').map((r) => r.displayName), ['GM 3']);

  // removeMap / removeWorld clean up immediately.
  reg.removeMap('w1', 'm1');
  assert.equal(reg.list('w1', 'm1').length, 0);
  reg.heartbeat({
    worldProfileId: 'w2',
    mapId: 'm2',
    clientId: 'c9',
    actorId: 'gm9',
    displayName: 'GM 9',
    activeTool: 'hand',
    selectedEntityId: null,
  });
  reg.removeWorld('w2');
  assert.equal(reg.list('w2', 'm2').length, 0);
});

test('4b) wall-delete vs concurrent door-add emits explicit conflict & default normalization prevents false positives', () => {
  const base = {
    ...emptyUnifiedCanvasDoc(false),
    walls: [{ id: 'w1', x1: 0, y1: 0, x2: 10, y2: 0, width: 0.4 }],
    objects: [{ id: 'o1', type: 'baum', x: 5, y: 5, size: 1 }],
  };
  const local = {
    ...base,
    walls: [],
  };
  const remote = {
    ...base,
    doors: [{ id: 'd1', wallId: 'w1', t: 0.5, width: 1.2 }],
    objects: [{ id: 'o1', type: 'baum', x: 5, y: 5, size: 1, angle: 0, floorLevel: 0, secret: false }],
  };
  const res = mergeUnifiedCanvasDocs3Way(base, local, remote);
  assert.equal(res.conflicts.some((c) => c.key === 'walls:w1' && c.kind === 'delete_modify'), true);
  assert.equal(res.conflicts.some((c) => c.key === 'objects:o1'), false, 'default-normalized entity must not conflict');
});

test('5) domain purity & zero escape hatches in touched ATL4-C01 files', () => {
  const domainSrc = readFileSync(join(root, 'src/domains/world/atlas/atlas-collab-merge.ts'), 'utf8');
  assert.equal(/\bfrom\s+['"]react['"]/.test(domainSrc), false);
  assert.equal(/\bfrom\s+['"].*infrastructure\//.test(domainSrc), false);
  assert.equal(/\bfetch\(/.test(domainSrc), false);

  for (const rel of [
    'src/domains/world/atlas/atlas-collab-merge.ts',
    'server/src/modules/world/internal/atlas-collab-presence.ts',
    'src/app/world/atlas/AtlasCollabConflictDialog.tsx',
  ]) {
    const src = readFileSync(join(root, rel), 'utf8');
    assert.equal(/\bas any\b|@ts-ignore|@ts-expect-error|lucide-react/.test(src), false, rel);
  }
});
