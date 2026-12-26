#!/usr/bin/env node
/**
 * world-atlas-editor-check — dual nav + unified canvas + atlas domain (#702).
 * Location: scripts/world-atlas-editor-check.mjs
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();

function read(rel) {
  const path = join(root, rel);
  if (!existsSync(path)) throw new Error(`missing ${rel}`);
  return readFileSync(path, 'utf8');
}

function mustInclude(rel, needles, label) {
  const text = read(rel);
  for (const n of needles) {
    if (!text.includes(n)) throw new Error(`${label}: missing ${n} in ${rel}`);
  }
}

mustInclude(
  'archive/supabase-legacy/supabase/migrations/094_world_atlas.sql',
  ['world_atlas_maps', 'list_world_atlas_maps', 'get_world_atlas_map', 'upsert_world_atlas_map', 'legacy_tiles'],
  'atlas migration',
);

{ const _bundle = (read('src/app/world/atlas/WorldAtlasWorkbench.tsx') + '\n' + read('src/app/world/atlas/WorldAtlasMapsRail.tsx') + '\n' + read('src/app/world/atlas/WorldAtlasWorkbenchSidebars.tsx') + '\n' + read('src/app/world/atlas/useWorldAtlasWorkbenchWebglNav.ts') + '\n' + read('src/app/world/atlas/useWorldAtlasWorkbenchScene.ts')); for (const _needle of ['data-world-atlas-workbench', 'UnifiedAtlasEditor', 'Azgaar', 'saveCanvas']) { if (!_bundle.includes(_needle)) throw new Error('shared workbench' + ': missing ' + _needle); } }

const unifiedEditorBundle = ((read('src/app/world/atlas/unified/UnifiedAtlasEditor.tsx') + '\n' + read('src/app/world/atlas/unified/useUnifiedAtlasEditHistory.ts') + '\n' + read('src/app/world/atlas/unified/useUnifiedAtlasBasemapAssets.ts') + '\n' + read('src/app/world/atlas/unified/useUnifiedAtlasForges.ts') + '\n' + read('src/app/world/atlas/unified/useUnifiedAtlas2dCamera.ts') + '\n' + read('src/app/world/atlas/unified/UnifiedAtlas2dHeaderChrome.tsx') + '\n' + read('src/app/world/atlas/unified/UnifiedAtlasForgePanelGroup.tsx')) + '\n' + read('src/app/world/atlas/unified/unifiedAtlasTypes.ts') + '\n' + read('src/app/world/atlas/unified/unifiedAtlasCanvasDraw.ts') + '\n' + read('src/app/world/atlas/unified/unifiedAtlasPointerOps.ts') + '\n' + read('src/app/world/atlas/unified/UnifiedAtlasForges.tsx') + '\n' + read('src/app/world/atlas/unified/UnifiedAtlasInspector2d.tsx') + '\n' + read('src/app/world/atlas/unified/UnifiedAtlasLayersChrome2d.tsx') + '\n' + read('src/app/world/atlas/unified/unifiedAtlasWebglPersist.ts') + '\n' + read('src/app/world/atlas/unified/UnifiedAtlas3dSurfaceControls.tsx') + '\n' + read('src/app/world/atlas/unified/UnifiedAtlasToolAndZoomRails2d.tsx') + '\n' + read('src/app/world/atlas/unified/unifiedAtlasKeyboard.ts') + '\n' + read('src/app/world/atlas/unified/unifiedAtlasForgeOps.ts'));
for (const n of ['data-unified-atlas-demo-badge', 'Pinsel', 'Stempel', 'Weltkarte', 'AtlasNative3dEditor', 'data-atlas-proto-exact', 'data-atlas-dungeon-forge', 'data-atlas-missing-detail']) { if (!unifiedEditorBundle.includes(n)) throw new Error('unified canvas editor: missing ' + n); }
mustInclude(
  'src/app/world/atlas/unified/AtlasNative3dEditor.tsx',
  ['data-atlas-native-3d', 'mountAtlasPrototype', 'atlas-sagatree-skin.css'],
  'native 3d atlas mount',
);

mustInclude(
  'src/app/world/atlas/unified/AtlasSpatialViewport.tsx',
  ['data-atlas-spatial-viewport', 'applyMapEdit', 'three'],
  'spatial 3d viewport module',
);

{ const _bundle = (read('src/app/world/atlas/WorldAtlasWorkbench.tsx') + '\n' + read('src/app/world/atlas/WorldAtlasMapsRail.tsx') + '\n' + read('src/app/world/atlas/WorldAtlasWorkbenchSidebars.tsx') + '\n' + read('src/app/world/atlas/useWorldAtlasWorkbenchWebglNav.ts') + '\n' + read('src/app/world/atlas/useWorldAtlasWorkbenchScene.ts')); for (const _needle of ['Gespeicherte Karten', 'data-world-atlas-workbench']) { if (!_bundle.includes(_needle)) throw new Error('atlas workbench chrome' + ': missing ' + _needle); } }

mustInclude(
  'src/domains/world/atlas/unified-canvas-doc.ts',
  ['sagatree-unified-atlas-v1', 'unifiedCanvas', 'UNIFIED_CANVAS_MAX_BYTES', 'mergeUnifiedCanvasIntoGeneratorMeta'],
  'unified canvas doc',
);

mustInclude(
  'src/domains/world/map/atlas-camera.ts',
  ['atlasZoomAt', 'atlasOpacity', 'atlasFitCamera'],
  'atlas camera math',
);

mustInclude(
  'src/app/shell/routing/routes.ts',
  ['pathForWorldAtlas', '/library/worlds/', '/world/map', "section === 'map'"],
  'dual deep links',
);

mustInclude(
  'src/app/project/SagaWorldMapPanel.tsx',
  ['data-saga-world-map', 'WorldAtlasWorkbench'],
  'saga map panel',
);

const deMessages = new Map();
for (const ns of ['common', 'sagaSession']) {
  const file = join(root, `src/lib/i18n/locales/de/${ns}.ts`);
  if (!existsSync(file)) continue;
  const text = readFileSync(file, 'utf8');
  const re = /(?:^|\n)\s*(?:"([^"]+)"|'([^']+)')\s*:\s*(?:\r?\n\s*)?(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')\s*,?/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    deMessages.set(`${ns}.${m[1] ?? m[2]}`, (m[3] ?? m[4]).replace(/\\(['"\\])/g, '$1').replace(/\\n/g, '\n'));
  }
}

mustInclude(
  'src/app/project/SagaWorldSubNav.tsx',
  ["id: 'map'"],
  'saga welt subnav Karte',
);
{
  const subnav = read('src/app/project/SagaWorldSubNav.tsx');
  if (
    !subnav.includes("label: 'Karte'") &&
    !(
      subnav.includes("labelKey: 'sagaSession.project.worldNav.map'") &&
      deMessages.get('sagaSession.project.worldNav.map') === 'Karte'
    )
  ) {
    throw new Error("saga welt subnav Karte: missing label 'Karte' in src/app/project/SagaWorldSubNav.tsx");
  }
}

// Camera LOD opacity (mirrors domain atlasOpacity) — smoothstep in [0,1]
function atlasOpacity(scale, begin, full) {
  if (!(scale > 0) || !(begin > 0) || !(full > 0) || full <= begin) return 0;
  const t = Math.max(0, Math.min(1, (scale - begin) / (full - begin)));
  return t * t * (3 - 2 * t);
}
const mid = atlasOpacity(520, 360, 600);
if (!(mid > 0.4 && mid < 0.9)) throw new Error(`atlasOpacity mid unexpected: ${mid}`);
if (atlasOpacity(100, 360, 600) !== 0) throw new Error('atlasOpacity below begin');
if (atlasOpacity(900, 360, 600) !== 1) throw new Error('atlasOpacity above full');

console.log('world-atlas-editor-check: OK (#702 unified canvas)');
