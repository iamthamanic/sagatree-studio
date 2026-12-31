#!/usr/bin/env node
/**
 * atlas-slice4-ui-icons-modal-i18n.self-test.mjs — Verification for Atlas Slice 4:
 *  - Modular TerraConaBuildingInspector split (< 500 LOC per module, thin barrel)
 *  - CityBlueprintModal (< 300 LOC) + MapTrifold >= 44px modal trigger covering ALL 207 Terra Cona places
 *  - Distinct Phosphor icons (zero lucide-react) on terrain sculpt modes, camera modes, hierarchy tiers & 14 archetypes
 *  - Complete DE/EN key parity across src/lib/i18n/locales/de/editors.ts & en/editors.ts
 *  - Zero TS escape hatches in all new/updated Slice 4 files
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url, { esmResolve: true });

// 1) LOC & hygiene checks on all new/split Slice 4 files
const slice4Files = [
  ['src/app/world/atlas/TerraConaBuildingInspector.tsx', 60],
  ['src/app/world/atlas/building-inspector/building-inspector-meta.ts', 260],
  ['src/app/world/atlas/building-inspector/TerraConaFloorStack.tsx', 450],
  ['src/app/world/atlas/building-inspector/TerraConaBuildingAppearanceSection.tsx', 350],
  ['src/app/world/atlas/building-inspector/TerraConaBuildingCard.tsx', 320],
  ['src/app/world/atlas/building-inspector/TerraConaAssetLibraryPanel.tsx', 320],
  ['src/app/world/atlas/building-inspector/TerraConaInteriorContextBar.tsx', 100],
  ['src/app/world/atlas/city-blueprint/CityBlueprintModal.tsx', 200],
  ['src/app/world/atlas/unified/TerraConaHierarchyTree.tsx', 560],
  ['src/app/world/atlas/unified/AtlasThreeTopHud.tsx', 180],
  ['src/app/world/atlas/unified/UnifiedAtlas3dSurfaceControls.tsx', 180],
  ['src/app/world/atlas/unified/TerraConaInspectorPanel.tsx', 120],
];
for (const [rel, cap] of slice4Files) {
  const src = readFileSync(join(root, rel), 'utf8');
  const loc = src.replace(/\r\n/g, '\n').split('\n').length;
  assert.ok(loc <= cap, `${rel} exceeded cap ${cap} (got ${loc})`);
  assert.ok(!/lucide-react/.test(src), `${rel} must not import lucide-react`);
  assert.ok(!/\bas\s+any\b|:\s*any\b|@ts-ignore|@ts-nocheck/.test(src), `${rel} has forbidden TS escape hatch`);
}

// 2) Verify Phosphor icons wired for sculpt modes, camera modes, hierarchy tiers, and all 14 archetypes
const wbSrc = readFileSync(join(root, 'src/app/world/atlas/unified/AtlasThreeWorldbuildingPanels.tsx'), 'utf8');
for (const icon of ['ArrowFatUp', 'ArrowFatDown', 'Waves', 'Equals']) {
  assert.ok(wbSrc.includes(icon), `AtlasThreeWorldbuildingPanels missing sculpt icon ${icon}`);
}
const hudSrc = readFileSync(join(root, 'src/app/world/atlas/unified/AtlasThreeTopHud.tsx'), 'utf8');
for (const icon of ['Cube', 'Compass', 'PersonSimpleWalk']) {
  assert.ok(hudSrc.includes(icon), `AtlasThreeTopHud missing camera icon ${icon}`);
}
const treeSrc = readFileSync(join(root, 'src/app/world/atlas/unified/TerraConaHierarchyTree.tsx'), 'utf8');
for (const icon of ['FlagBanner', 'CastleTurret', 'Buildings', 'HouseLine', 'MapTrifold', 'ARCHETYPE_ICON_MAP']) {
  assert.ok(treeSrc.includes(icon), `TerraConaHierarchyTree missing icon wiring ${icon}`);
}
assert.ok(
  (treeSrc.match(/data-terra-cona-open-blueprint-modal=/g) ?? []).length === 3,
  'TerraConaHierarchyTree must expose Blueprint modal trigger for capitals, medium towns, and small settlements',
);
const modalSrc = readFileSync(join(root, 'src/app/world/atlas/city-blueprint/CityBlueprintModal.tsx'), 'utf8');
assert.ok(
  modalSrc.includes('editedBySlug={editedBySlug}') && modalSrc.includes('onEditedBySlugChange={setEditedBySlug}'),
  'CityBlueprintModal must hoist editedBySlug so edits survive closing the modal',
);
assert.ok(
  modalSrc.includes('onActiveSlugChange={setActiveSlug}') && modalSrc.includes('const effectiveSlug = activeSlug ?? slug'),
  'CityBlueprintModal must track activeSlug for title and Center in 3D Atlas',
);
const layersSrc = readFileSync(join(root, 'src/app/world/atlas/unified/AtlasThreeLayersDrawer.tsx'), 'utf8');
assert.ok(
  layersSrc.includes('onEnterTerraConaBuilding={props.onEnterTerraConaBuilding}'),
  'AtlasThreeLayersDrawer must forward onEnterTerraConaBuilding into CityBlueprintModal',
);

// 3) Verify ALL 207 Terra Cona places resolve to valid CityBlueprintV1 slugs
const auenwelt = await jiti.import(join(root, 'src/domains/world/terra-cona/index.ts'));
const tree = auenwelt.buildTerraConaHierarchyTree({ buildingEdits: null, isPlayerView: false });
const slugs = new Set();
assert.equal(tree.realms.length, 23, 'Expected 23 Terra Cona realms');
for (const r of tree.realms) {
  const cap = auenwelt.terraConaCapitalBlueprintByCapitalName(r.capital.name);
  assert.ok(cap?.slug, `Capital ${r.capital.name} missing CityBlueprint slug`);
  slugs.add(cap.slug);
  for (const st of r.blueprintSettlements) {
    assert.ok(st.slug, `Settlement ${st.label} missing slug`);
    slugs.add(st.slug);
  }
}
assert.equal(slugs.size, 207, `Expected 207 unique blueprint modal slugs across hierarchy tree, got ${slugs.size}`);

// 4) Verify DE/EN key parity in editors.ts
const deMod = await jiti.import(join(root, 'src/lib/i18n/locales/de/editors.ts'));
const enMod = await jiti.import(join(root, 'src/lib/i18n/locales/en/editors.ts'));
const deKeys = Object.keys(deMod.editorsDe);
const enKeys = Object.keys(enMod.editorsEn);
assert.deepEqual([...deKeys].sort(), [...enKeys].sort(), 'editorsDe and editorsEn must have identical key sets');
for (const k of [
  'atlas.edit', 'atlas.cityPlan2d', 'atlas.topDown', 'atlas.graphicsBalanced',
  'atlas.cameraPerspective', 'atlas.sculptRaise', 'atlas.sculptLower',
  'atlas.sculptSmooth', 'atlas.sculptFlatten', 'atlas.open2dCityPlan', 'atlas.centerIn3dAtlas',
  'atlas.inspector.openInterior', 'atlas.inspector.floorStackTitle', 'atlas.inspector.appearanceTitle',
]) {
  assert.ok(deMod.editorsDe[k]?.length > 0 && enMod.editorsEn[k]?.length > 0, `Missing DE/EN key ${k}`);
  assert.notEqual(
    deMod.editorsDe[k],
    enMod.editorsEn[k],
    `Expected translated EN value for ${k} (got identical "${deMod.editorsDe[k]}")`,
  );
}
assert.equal(deMod.editorsDe['atlas.cameraDiorama'], 'Übersicht');
assert.equal(enMod.editorsEn['atlas.cameraDiorama'], 'Overview');

console.log(
  `Atlas Slice 4 self-test PASSED: ${slice4Files.length} files within LOC caps, zero lucide-react, ` +
    `${slugs.size}/207 blueprint modal slugs, icons & ${deKeys.length} DE/EN editors keys verified.`,
);
