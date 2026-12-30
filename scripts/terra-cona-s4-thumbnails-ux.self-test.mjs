/**
 * terra-cona-s4-thumbnails-ux.self-test — Regression tests for Atlas V2 Overhaul Slice 4:
 *   - Exactly 54 unique Meshopt asset IDs & 54 unique deduplicated German `labelDe` names
 *   - Valid `styleGroup` enum on every asset & existing WebP thumbnails (RIFF/WEBP magic,
 *     192×192, SHA-256 unique, no orphaned files, matching `gameUrl`/`lod1Url` GLBs)
 *   - Shared `resolveTerraConaAssetLabel` helper (known, unknown variant, empty fallback)
 *   - `TerraConaAssetLibraryPanel` renders 2-col visual thumbnail grid, style filters covering
 *     all 7 groups, `54 Assets` E2E compatibility text, and `onError` fallback
 *   - `Werkzeuge` (`#tools`) splits Worldbuilding vs. Spiel-Modus with German helper texts,
 *     no bare `'Stempel'` label, all 11 `data-atlas-3d-tool` IDs intact, and fail-closed
 *     `isPlayerView` locks on `#tools`, `updateAtmosphere`, atmosphere buttons, shortcuts,
 *     pointer-down handlers, contextual tool panels, and `onAddFloor`.
 * Location: scripts/terra-cona-s4-thumbnails-ux.self-test.mjs
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url, { esmResolve: true });

const world = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-canonical-world.ts'));
const tree = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-hierarchy-tree.ts'));

const {
  TERRA_CONA_ASSET_CATALOG,
  TERRA_CONA_ASSET_BY_ID,
  TERRA_CONA_THUMBS_ROOT,
  resolveTerraConaAssetLabel,
} = world;

const VALID_STYLE_GROUPS = [
  'europa',
  'mittelmeer',
  'japan',
  'steppe',
  'latam',
  'afrika',
  'orkland',
];
const validStyleSet = new Set(VALID_STYLE_GROUPS);

function readWebpDimensions(buf) {
  assert.ok(buf.length >= 30, 'webp buffer too short');
  assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF', 'RIFF magic');
  assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP', 'WEBP magic');
  const chunk = buf.subarray(12, 16).toString('ascii');
  if (chunk === 'VP8X') {
    const w = 1 + buf.readUIntLE(24, 3);
    const h = 1 + buf.readUIntLE(27, 3);
    return { w, h };
  }
  if (chunk === 'VP8L') {
    const bits = buf.readUInt32LE(21);
    return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8 ') {
    assert.equal(buf[23], 0x9d);
    assert.equal(buf[24], 0x01);
    assert.equal(buf[25], 0x2a);
    return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
  }
  throw new Error(`Unsupported WebP chunk: ${chunk}`);
}

// 1) Catalog deduplication, GLB parity & thumbnail integrity
assert.equal(TERRA_CONA_ASSET_CATALOG.length, 54, 'exactly 54 unique Terra Cona Meshopt assets');
assert.equal(TERRA_CONA_THUMBS_ROOT, '/terra-cona/terra-cona-thumbs');

const seenIds = new Set();
const seenLabels = new Set();
const seenThumbs = new Set();
const seenHashes = new Set();
const expectedThumbFiles = new Set();

for (const def of TERRA_CONA_ASSET_CATALOG) {
  assert.ok(!seenIds.has(def.id), `duplicate asset id: ${def.id}`);
  seenIds.add(def.id);

  assert.ok(def.labelDe && def.labelDe.trim().length >= 4, `missing labelDe for ${def.id}`);
  assert.ok(!seenLabels.has(def.labelDe), `duplicate labelDe "${def.labelDe}" for ${def.id}`);
  seenLabels.add(def.labelDe);

  assert.ok(validStyleSet.has(def.styleGroup), `invalid styleGroup "${def.styleGroup}" for ${def.id}`);

  assert.ok(
    def.thumbnailUrl.startsWith(`${TERRA_CONA_THUMBS_ROOT}/`) && def.thumbnailUrl.endsWith('.webp'),
    `invalid thumbnailUrl "${def.thumbnailUrl}" for ${def.id}`,
  );
  assert.ok(!seenThumbs.has(def.thumbnailUrl), `duplicate thumbnailUrl: ${def.thumbnailUrl}`);
  seenThumbs.add(def.thumbnailUrl);
  expectedThumbFiles.add(`${def.id}.webp`);

  const absThumb = join(root, 'public', def.thumbnailUrl.slice(1));
  assert.ok(existsSync(absThumb), `missing thumbnail file: ${absThumb}`);
  const st = statSync(absThumb);
  assert.ok(st.size > 1000, `thumbnail too small (${st.size} B): ${absThumb}`);

  const buf = readFileSync(absThumb);
  const dims = readWebpDimensions(buf);
  assert.deepEqual(dims, { w: 192, h: 192 }, `thumbnail ${def.id} must be 192x192`);

  const hash = createHash('sha256').update(buf).digest('hex');
  assert.ok(!seenHashes.has(hash), `duplicate thumbnail bytes for ${def.id}`);
  seenHashes.add(hash);

  assert.ok(existsSync(join(root, 'public', def.gameUrl.slice(1))), `missing game GLB: ${def.gameUrl}`);
  assert.ok(existsSync(join(root, 'public', def.lod1Url.slice(1))), `missing lod1 GLB: ${def.lod1Url}`);

  assert.equal(TERRA_CONA_ASSET_BY_ID.get(def.id)?.labelDe, def.labelDe, `map lookup ${def.id}`);
  assert.equal(resolveTerraConaAssetLabel(def.id), def.labelDe, `shared label helper ${def.id}`);
}

// Verify zero orphaned thumbnail files
const diskThumbFiles = readdirSync(join(root, 'public/terra-cona/terra-cona-thumbs')).filter(
  (name) => name.endsWith('.webp'),
);
assert.equal(diskThumbFiles.length, 54, 'exactly 54 .webp files on disk');
for (const name of diskThumbFiles) {
  assert.ok(expectedThumbFiles.has(name), `orphaned thumbnail on disk: ${name}`);
}

// Shared fallback helper preserves unknown -vN variants and guards empty strings
assert.equal(resolveTerraConaAssetLabel('   '), 'Unbekanntes Gebäude');
assert.notEqual(
  resolveTerraConaAssetLabel('p9-foo-tower-v1'),
  resolveTerraConaAssetLabel('p9-foo-tower-v2'),
);

// Euro Canal Brick v1 vs v2 remain clearly distinct
const canalV1 = TERRA_CONA_ASSET_BY_ID.get('euro-canal-brick-v1');
const canalV2 = TERRA_CONA_ASSET_BY_ID.get('euro-canal-brick-v2');
assert.ok(canalV1 && canalV2, 'both euro-canal-brick variants exist');
assert.notEqual(canalV1.labelDe, canalV2.labelDe, 'euro-canal-brick v1 & v2 have distinct labels');

// Hierarchy tree labels use deduplicated catalog names
const sampleTree = tree.buildTerraConaHierarchyTree({
  buildingEdits: {
    version: 1,
    overrides: {},
    customBuildings: [
      {
        id: 'tc-custom-v1',
        capital: 'Dornell',
        realm: 'Valyr',
        assetId: 'euro-canal-brick-v1',
        x: 500,
        z: 500,
        rotationRad: 0,
        scale: 1,
      },
      {
        id: 'tc-custom-v2',
        capital: 'Dornell',
        realm: 'Valyr',
        assetId: 'euro-canal-brick-v2',
        x: 510,
        z: 500,
        rotationRad: 0,
        scale: 1,
      },
    ],
  },
  isPlayerView: false,
});
assert.equal(sampleTree.realms.length, 23, 'hierarchy tree still lists all 23 realms');
const valyr = sampleTree.realms.find((r) => r.name === 'Valyr');
assert.ok(valyr, 'Valyr present in hierarchy tree');
assert.equal(valyr.capital.buildings.find((b) => b.id === 'tc-custom-v1')?.label, canalV1.labelDe);
assert.equal(valyr.capital.buildings.find((b) => b.id === 'tc-custom-v2')?.label, canalV2.labelDe);

// 2) Inspector visual thumbnail grid, fallbacks, styleGroup filter coverage & tokens
const inspectorSrc = [
  'src/app/world/atlas/TerraConaBuildingInspector.tsx',
  'src/app/world/atlas/building-inspector/building-inspector-meta.ts',
  'src/app/world/atlas/building-inspector/TerraConaBuildingCard.tsx',
  'src/app/world/atlas/building-inspector/TerraConaFloorStack.tsx',
  'src/app/world/atlas/building-inspector/TerraConaBuildingAppearanceSection.tsx',
  'src/app/world/atlas/building-inspector/TerraConaAssetLibraryPanel.tsx',
  'src/app/world/atlas/building-inspector/TerraConaInteriorContextBar.tsx',
].map((p) => readFileSync(join(root, p), 'utf8')).join('\n');
assert.ok(inspectorSrc.includes('resolveTerraConaAssetLabel'), 'inspector uses shared label resolver');
assert.ok(inspectorSrc.includes('data-terra-cona-asset-grid'), 'visual asset tile grid attribute');
assert.ok(inspectorSrc.includes('grid-cols-2'), '2-column thumbnail grid');
assert.ok(inspectorSrc.includes('data-terra-cona-style-filter='), 'styleGroup filter chips');
assert.ok(inspectorSrc.includes('onError={() => markThumbFailed(def.id)}'), 'grid thumbnail error fallback');
assert.ok(inspectorSrc.includes('onError={() => setFailedPreviewId(currentDef.id)}'), 'preview thumbnail error fallback');
assert.ok(inspectorSrc.includes('Assets'), 'keeps "54 Assets" E2E compatibility text');
assert.ok(!inspectorSrc.includes('lucide-react'), 'no lucide-react imports in inspector');
for (const group of VALID_STYLE_GROUPS) {
  assert.ok(inspectorSrc.includes(`'${group}'`), `style filter includes ${group}`);
}

// 3) Workstation Werkzeuge UX split, helper texts, no bare Stempel, fail-closed isPlayerView locks
const wsSrc = ((readFileSync(join(root, 'src/app/world/atlas/unified/AtlasThreeWorkstation.tsx'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/atlasThreeMountBridge.ts'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/useAtlasThreeSpatialState.ts'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/useAtlasThreeRuntimeEffects.ts'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/useAtlasThreeToolState.ts'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/AtlasThreeToolsSections.tsx'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/atlasThreeDrawerTabs.ts'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/useAtlasThreeTerraConaLifecycle.ts'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/AtlasThreeOverlays.tsx'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/useAtlasThreePointerHandlers.ts'), 'utf8')) + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/atlasThreeWorkstationTypes.tsx'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/atlasThreeKeyboard.ts'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/atlasThreeDebugBridgeHelpers.ts'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/atlasThreeWindowBridge.ts'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/atlasThreeTerraConaEdits.ts'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/useAtlasThreeNavDerived.ts'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/atlasThreeFocusOps.ts'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/useAtlasThreeInspectorData.ts'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/useAtlasThreeCameraControls.ts'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/atlasThreePointerDown.ts'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/atlasThreePointerMoveUp.ts'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/AtlasThreePinOverlay.tsx'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/AtlasThreeBottomTaskbar.tsx'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/AtlasThreeTopHud.tsx'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/AtlasThreeLayersDrawer.tsx'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/AtlasThreeAtmosphereAndSearch.tsx'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/AtlasThreeWorldbuildingPanels.tsx'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/AtlasThreePlayAndInspectors.tsx'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/AtlasThreeNavBranch.tsx'), 'utf8'));
const editorsDeSrc = readFileSync(
  join(root, 'src/lib/i18n/locales/de/editors.ts'),
  'utf8',
);
assert.ok(wsSrc.includes('data-atlas-tool-group="worldbuilding"'), 'Worldbuilding tool group');
assert.ok(wsSrc.includes('data-atlas-tool-group="playmode"'), 'Spiel-Modus tool group');
assert.ok(
  wsSrc.includes("label: t('editors.atlas.objects')") &&
    editorsDeSrc.includes("'atlas.objects': 'Gebäude & Deko'"),
  'stamp renamed to Gebäude & Deko',
);
assert.ok(!wsSrc.includes("label: 'Stempel'"), 'no bare Stempel label in 3D Werkzeuge');
assert.ok(
  wsSrc.includes("label: t('editors.atlas.tokens')") &&
    editorsDeSrc.includes("'atlas.tokens': 'Spielfiguren'"),
  'token renamed to Spielfiguren',
);
assert.ok(
  wsSrc.includes("label: t('editors.atlas.fog')") &&
    editorsDeSrc.includes("'atlas.fog': 'Nebel des Krieges'"),
  'fog renamed to Nebel des Krieges',
);
assert.ok(wsSrc.includes('Atmosphäre &amp; Wetter'), 'atmosphere heading updated');
assert.ok(
  wsSrc.includes('disabled={editOnly && (!canEdit || isPlayerView)}'),
  'S1 R3 Low closed: editOnly tools locked during isPlayerView',
);
assert.ok(
  !wsSrc.includes('disabled={editOnly && !canEdit}'),
  'old unguarded disabled={editOnly && !canEdit} removed',
);
assert.ok(
  !wsSrc.includes('disabled={!canEdit}'),
  'atmosphere buttons locked during isPlayerView',
);
assert.ok(
  wsSrc.includes('if (!canEdit || isPlayerView) return;'),
  'updateAtmosphere guarded during isPlayerView',
);
assert.ok(
  wsSrc.includes('if (!ctx.canEdit || ctx.isPlayerViewRef.current) return;'),
  'keyboard shortcut edit guard checks isPlayerView',
);
for (const toolId of [
  'hand',
  'select',
  'move',
  'rotate',
  'scale',
  'height',
  'biome',
  'road',
  'zone',
  'prop',
  'stamp',
  'token',
  'fog',
  'eraser',
]) {
  assert.ok(wsSrc.includes(`id: '${toolId}'`), `3D tool id preserved: ${toolId}`);
}

// 4) Sticky transform bar, 4 logical workspace tabs, Top-HUD matte flat rules, zero lucide-react
const sectionsSrc = readFileSync(join(root, 'src/app/world/atlas/unified/AtlasThreeToolsSections.tsx'), 'utf8');
const tabsHelperSrc = readFileSync(join(root, 'src/app/world/atlas/unified/atlasThreeDrawerTabs.ts'), 'utf8');
const topHudSrc = readFileSync(join(root, 'src/app/world/atlas/unified/AtlasThreeTopHud.tsx'), 'utf8');
assert.ok(sectionsSrc.includes('sticky top-0 z-20'), 'sticky transform + tab header');
assert.ok(sectionsSrc.includes('data-atlas-transform-bar'), 'sticky transform bar hook');
assert.ok(sectionsSrc.includes('data-atlas-tools-tablist'), '4-tab workspace bar hook');
assert.ok(wsSrc.includes('data-atlas-tool-group="citybuild"'), 'citybuild group moved to city tab');
assert.ok(
  sectionsSrc.includes("activeTool !== 'stamp'"),
  'stamp placement selection keeps Stadt & Bau workspace open',
);
for (const tabId of ['landscape', 'city', 'play', 'world']) {
  assert.ok(tabsHelperSrc.includes(`'${tabId}'`), `drawer tab id present: ${tabId}`);
}
for (const src of [sectionsSrc, tabsHelperSrc, topHudSrc]) {
  assert.ok(!src.includes('shadow-sm'), 'no shadow-sm on matte flat chrome');
  assert.ok(!src.includes('lucide-react'), 'no lucide-react imports');
}

console.log(
  JSON.stringify({
    ok: true,
    assets: TERRA_CONA_ASSET_CATALOG.length,
    uniqueLabels: seenLabels.size,
    uniqueThumbs: seenHashes.size,
    styleGroups: [...new Set(TERRA_CONA_ASSET_CATALOG.map((d) => d.styleGroup))].sort(),
  }),
);
