#!/usr/bin/env node
/**
 * species-template-gender-model-preview-check — allowlisted template meshes + CE-01 wiring (#405).
 * Location: scripts/species-template-gender-model-preview-check.mjs
 *
 * Dual quality: preview = light canonical LOD; fidelity = face3 VRM primary for binary human.
 * Unset / diverse / unknown-reading human resolves to the committed preview LOD (species-native).
 * Species without their own committed VRM resolve to the preview LOD tagged `fallback-human-preview`.
 */
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function read(rel) {
  return readFileSync(join(root, rel), 'utf8');
}

function check(cond, msg) {
  if (!cond) {
    console.error(`species-template-gender-model-preview-check FAIL: ${msg}`);
    process.exit(1);
  }
}

const domain = read('src/domains/character/avatar/species-template-models-v1.ts');
const barrel = read('src/domains/character/avatar/index.ts');
const hook = read('src/app/character/edit/useCharacterAvatarEditor.ts');
const editor = (read('src/app/character/edit/CharacterEditor.tsx') + '\n' + read('src/app/character/edit/characterEditorLogic.ts') + '\n' + read('src/app/character/edit/characterEditorBootstrapRunner.ts') + '\n' + read('src/app/character/edit/CharacterEditorSections.tsx'));
const canvas = read('src/app/character/avatar/AvatarCanvas.tsx');
const viewer = read('src/app/character/avatar/AvatarSurfaceViewer.tsx');
const variantSelect = read('src/app/character/avatar/HumanLiveActMeshVariantSelect.tsx');
const devFlag = read('src/app/character/avatar/avatar-dev-tools-flag.ts');
const output = read('src/infrastructure/character/liveact/liveact-avatar-output.ts');
const studio = (read('src/infrastructure/character/avatar/character-studio-runtime.ts') + '\n' + read('src/infrastructure/character/avatar/character-studio-model-helpers.ts') + '\n' + read('src/infrastructure/character/avatar/character-studio-lighting.ts') + '\n' + read('src/infrastructure/character/avatar/character-studio-camera.ts') + '\n' + read('src/infrastructure/character/avatar/character-studio-face-mapping.ts') + '\n' + read('src/infrastructure/character/avatar/character-studio-scene-ops.ts'));

check(/resolveSpeciesTemplateModelUrl/.test(domain), 'resolver url export');
check(/resolveSpeciesTemplateModel/.test(domain), 'structured resolver export');
check(/SPECIES_TEMPLATE_MODEL_PUBLIC_BASE/.test(domain), 'public base constant');
check(/SpeciesTemplateMeshQuality/.test(domain), 'mesh quality type');
check(/fallback-human-preview/.test(domain), 'explicit fallback representation type retained');
check(/species-native/.test(domain), 'explicit species-native representation');
check(/masculine-read/.test(domain) && /feminine-read/.test(domain), 'binary genders handled explicitly');
check(
  /sagatree-master-masculine-v1\.vrm/.test(domain) &&
    /sagatree-master-feminine-v1\.vrm/.test(domain) &&
    /sagatree-master-neutral-v1\.vrm/.test(domain),
  'CC-01 canonical master VRM paths wired for masculine/feminine/neutral',
);
check(!/\.glb\?v=quality5-face3-repro1/.test(domain), 'primary resolver is not GLB');
check(!/HUMAN_MALE_PREVIEW_VERSIONS/.test(domain), 'no male version picker catalog');
check(!/quality-m4|quality-m3|softreal2\.glb/.test(domain), 'no rollback paths in domain');
check(/pathWithoutQuery/.test(domain), 'resolver strips query before ext check');
check(/resolveSpeciesTemplateModelUrl/.test(barrel), 'barrel exports resolver url');
check(/resolveSpeciesTemplateModel/.test(barrel), 'barrel exports structured resolver');
check(/SpeciesTemplateMeshQuality/.test(barrel), 'barrel exports mesh quality type');
check(/SpeciesTemplateModelRepresentation/.test(barrel), 'barrel exports representation type');
check(/genderReading/.test(hook), 'hook accepts genderReading');
check(/resolveSpeciesTemplateModelUrl/.test(hook), 'hook resolves template model');
check(/resolveSpeciesTemplateModel/.test(hook), 'hook resolves template representation');
check(/quality: 'preview'/.test(hook), 'hook display uses preview quality');
check(/quality: 'fidelity'/.test(hook), 'hook persist uses fidelity quality');
check(
  /avatarSource === 'sagatree' && selectedTemplateSpeciesId/.test(hook),
  'native template preview wins over imported model_url',
);
check(
  /importedModelUrl \?\?/.test(hook) && /templatePreviewUrl/.test(hook),
  'import wins over template when no native template',
);
check(/speciesFallbackNoticeDe/.test(hook) && /speciesFallbackNoticeDe/.test(editor), 'fallback badge notice wired');
check(/pendingModelLoadFeedbackRef/.test(hook), 'load toasts deferred until runtime ready/error');
check(/handleAvatarRuntimeError/.test(hook) && /onRuntimeError/.test(viewer), 'runtime error callback wired');
check(/genderReading,/.test(editor), 'editor passes genderReading');

// CE-01 UI hygiene checks
check(!/VITE_AVATAR_ASSET_BASE_URL/.test(canvas), 'AvatarCanvas hides env var name from end users');
check(!/VITE_AVATAR_ASSET_BASE_URL/.test(viewer), 'AvatarSurfaceViewer hides env var name from end users');
check(/Erneut laden/.test(canvas) && /avatar-canvas-retry/.test(canvas), 'AvatarCanvas has retry button');
check(/min-h-\[44px\]/.test(canvas), 'AvatarCanvas retry button meets 44px touch target');
check(/import\.meta\.env\.DEV/.test(devFlag) && /devAvatarTools/.test(devFlag), 'dev tools flag requires DEV + query');
check(/showAvatarDevTools[\s\S]*?<BaseBodyMorphFixture/.test(editor), 'BaseBodyMorphFixture gated by dev tools flag');
check(/showAvatarDevTools[\s\S]*?<HumanLiveActMeshVariantSelect/.test(editor), 'HumanLiveActMeshVariantSelect gated by dev tools flag');
check(!/<select\b/.test(variantSelect), 'HumanLiveActMeshVariantSelect uses shared UI Select (no native <select>)');
check(!/<label\b/.test(variantSelect) && /from '\.\.\/\.\.\/\.\.\/shared\/ui\/label'/.test(variantSelect), 'HumanLiveActMeshVariantSelect uses shared Label primitive');
check(/from '\.\.\/\.\.\/\.\.\/shared\/ui\/select'/.test(variantSelect), 'HumanLiveActMeshVariantSelect imports shared UI Select');
check(!/size="sm"/.test(variantSelect), 'HumanLiveActMeshVariantSelect keeps default 44px trigger');
check(/visibleOptions\.length <= 1/.test(variantSelect), 'HumanLiveActMeshVariantSelect hides itself when only SagaTree Human is visible');
check(/assertAvatarModelResponseIsNotHtml/.test(studio), 'studio pre-checks content-type before GLTFLoader');
check(/text\/html/.test(studio) && /looksLikeHtmlPrefix/.test(studio), 'studio rejects HTML content-type and HTML body prefix');
const studioModelHelpers = read('src/infrastructure/character/avatar/character-studio-model-helpers.ts');
const precheckIdx = studioModelHelpers.search(/await (?:\(args\.precheck \?\? )?assertAvatarModelResponseIsNotHtml\)?\(/);
const loadAsyncIdx = studioModelHelpers.search(/await (?:this|args)\.loader\.loadAsync\((?:args\.)?safeUrl\)/);
check(
  loadAsyncIdx >= 0 && precheckIdx >= 0 && precheckIdx < loadAsyncIdx,
  'content-type pre-check runs before GLTFLoader.loadAsync',
);
check(/AbortController/.test(studio), 'studio aborts superseded/disposed model pre-checks');
check(
  /fidelityResolution\?\.representation === 'species-native'/.test(hook) &&
    /currentIsLegacyPreview/.test(hook) &&
    /isFirstPartyTemplateModelUrl/.test(hook),
  'avatarForPersist never pins legacy preview fallback or untemplated first-party master URL',
);

check(
  existsSync(join(root, 'public/assets/avatars/species/sagatree-master-masculine-v1.vrm')),
  'public masculine master VRM exists',
);
check(
  existsSync(join(root, 'public/assets/avatars/species/sagatree-master-feminine-v1.vrm')),
  'public feminine master VRM exists',
);
check(
  existsSync(join(root, 'public/assets/avatars/species/sagatree-master-neutral-v1.vrm')),
  'public neutral master VRM exists',
);
check(
  existsSync(
    join(root, 'public/assets/avatars/species/sagatree-master-masculine-v1-face-anchors.json'),
  ),
  'public masculine master face-anchors sidecar',
);
check(
  existsSync(
    join(root, 'public/assets/avatars/species/sagatree-master-feminine-v1-face-anchors.json'),
  ),
  'public feminine master face-anchors sidecar',
);
check(
  existsSync(
    join(root, 'public/assets/avatars/species/sagatree-master-neutral-v1-face-anchors.json'),
  ),
  'public neutral master face-anchors sidecar',
);
check(
  existsSync(join(root, 'public/assets/avatars/species/sagatree-master-masculine-v1.pack.json')),
  'public masculine master pack manifest',
);
check(
  existsSync(join(root, 'public/assets/avatars/species/sagatree-master-feminine-v1.pack.json')),
  'public feminine master pack manifest',
);
check(
  existsSync(join(root, 'public/assets/avatars/species/sagatree-master-neutral-v1.pack.json')),
  'public neutral master pack manifest',
);
check(
  !existsSync(join(root, 'public/assets/avatars/species/human-male-quality-20260921-m5-face3.vrm')),
  'legacy m5-face3 VRM removed',
);
check(
  !existsSync(join(root, 'public/assets/avatars/species/human-female-quality-20260921-f5-face3.vrm')),
  'legacy f5-face3 VRM removed',
);
check(
  !existsSync(join(root, 'public/assets/avatars/species/human-male-quality-20260921-m5.glb')),
  'legacy m5 GLB removed',
);
check(
  !existsSync(join(root, 'public/assets/avatars/species/human-female-quality-20260921-f5.glb')),
  'legacy f5 GLB removed',
);
check(
  !existsSync(join(root, 'public/assets/avatars/species/human-preview-lod-v1.vrm')),
  'legacy human-preview-lod-v1 VRM removed',
);
check(
  !existsSync(join(root, 'public/assets/avatars/species/human-male-quality-20260921-m4.glb')),
  'rollback m4 removed',
);
check(
  !existsSync(join(root, 'public/assets/avatars/species/human-male-quality-20260920-m1.glb')),
  'rollback m1 removed',
);

check(/if \(input\.vrm\)/.test(output), 'LiveAct factory prefers VrmLiveActAvatarOutput');
check(/GltfLiveActAvatarOutput/.test(output), 'GLB adapter remains as fallback');
check(/VRMLoaderPlugin/.test(studio), 'studio uses existing VRMLoaderPlugin');

// Behavioral tests against the real bundled domain + dev-flag modules (inside gitignored cache).
const cacheDir = join(root, 'node_modules/.cache/species-template-gender-model-preview-check');
mkdirSync(cacheDir, { recursive: true });
const modelsBundle = join(cacheDir, 'species-template-models-v1.mjs');
const packBundle = join(cacheDir, 'species-template-pack-v1.mjs');
const flagBundle = join(cacheDir, 'avatar-dev-tools-flag.mjs');

try {
  await Promise.all([
    build({
      entryPoints: [join(root, 'src/domains/character/avatar/species-template-models-v1.ts')],
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      outfile: modelsBundle,
      write: true,
      logLevel: 'silent',
    }),
    build({
      entryPoints: [join(root, 'src/domains/character/avatar/species-template-pack-v1.ts')],
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      outfile: packBundle,
      write: true,
      logLevel: 'silent',
    }),
    build({
      entryPoints: [join(root, 'src/app/character/avatar/avatar-dev-tools-flag.ts')],
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      outfile: flagBundle,
      write: true,
      logLevel: 'silent',
    }),
  ]);

  const [mod, packMod, flagMod] = await Promise.all([
    import(`${modelsBundle}?t=${Date.now()}`),
    import(`${packBundle}?t=${Date.now()}`),
    import(`${flagBundle}?t=${Date.now()}`),
  ]);

  const allSpecies = packMod.listSpeciesTemplateIds();
  check(allSpecies.length === 7, `expected 7 canonical species, got ${allSpecies.length}`);
  for (const speciesId of allSpecies) {
    for (const quality of ['preview', 'fidelity']) {
      const m = mod.resolveSpeciesTemplateModel({ speciesId, genderReading: 'masculine-read', quality });
      check(
        m?.url.includes('sagatree-master-masculine-v1.vrm') &&
          m.representation === 'species-native' &&
          m.url.includes('?v=cc01-master1'),
        `${speciesId} (${quality}) masculine master VRM + species-native`,
      );
      const f = mod.resolveSpeciesTemplateModel({ speciesId, genderReading: 'feminine-read', quality });
      check(
        f?.url.includes('sagatree-master-feminine-v1.vrm') &&
          f.representation === 'species-native' &&
          f.url.includes('?v=cc01-master1'),
        `${speciesId} (${quality}) feminine master VRM + species-native`,
      );
      for (const genderReading of ['diverse', undefined, 'legacy-unknown']) {
        const n = mod.resolveSpeciesTemplateModel({ speciesId, genderReading, quality });
        check(
          n?.url.includes('sagatree-master-neutral-v1.vrm') &&
            n.representation === 'species-native' &&
            n.url.includes('?v=cc01-master1'),
          `${speciesId} (${quality}) neutral master VRM for gender=${String(genderReading)}`,
        );
      }
    }
  }

  check(
    mod.resolveSpeciesTemplateModel({ speciesId: null, genderReading: 'masculine-read' }) === undefined,
    'null speciesId returns undefined',
  );
  check(
    mod.resolveSpeciesTemplateModel({ speciesId: 'dragon', genderReading: 'masculine-read' }) === undefined,
    'unknown speciesId returns undefined',
  );
  check(
    mod.resolveSpeciesTemplateModelUrl({ speciesId: 'human', genderReading: 'diverse' })?.includes(
      'sagatree-master-neutral-v1.vrm',
    ),
    'resolveSpeciesTemplateModelUrl delegates for diverse human',
  );

  const allPaths = mod.listSpeciesTemplateModelPaths();
  check(new Set(allPaths).size === allPaths.length, 'listSpeciesTemplateModelPaths is deduplicated');
  check(allPaths.length === 3, `listSpeciesTemplateModelPaths lists 3 master VRMs, got ${allPaths.length}`);
  for (const assetPath of allPaths) {
    const relPublic = `public${assetPath.replace(/[?#].*$/, '')}`;
    check(existsSync(join(root, relPublic)), `allowlisted asset exists on disk: ${relPublic}`);
    const anchorsRel = relPublic.replace(/\.vrm$/i, '-face-anchors.json');
    const packRel = relPublic.replace(/\.vrm$/i, '.pack.json');
    check(existsSync(join(root, anchorsRel)), `master face-anchors sidecar exists: ${anchorsRel}`);
    check(existsSync(join(root, packRel)), `master pack manifest exists: ${packRel}`);
    const packRaw = readFileSync(join(root, packRel), 'utf8');
    check(!/\/Users\/|\/home\/|C:\\/i.test(packRaw), `no absolute developer path leak in ${packRel}`);
  }

  check(flagMod.isAvatarDevToolsEnabled('?devAvatarTools=1', true) === true, 'dev flag enabled when DEV + ?devAvatarTools=1');
  check(flagMod.isAvatarDevToolsEnabled('?devAvatarTools=1', false) === false, 'dev flag disabled in prod build');
  check(flagMod.isAvatarDevToolsEnabled('', true) === false, 'dev flag disabled without query param');
  check(flagMod.isAvatarDevToolsEnabled('?devAvatarTools=0', true) === false, 'dev flag disabled when query=0');

  // Legacy persisted URL compatibility checks (Codex P2 on PR #1446)
  check(
    mod.isLegacySpeciesModelUrl('/assets/avatars/species/human-male-quality-20260921-m5-face3.vrm?v=x') === true,
    'isLegacySpeciesModelUrl matches legacy m5-face3 VRM with query',
  );
  check(
    mod.isLegacySpeciesModelUrl('/assets/avatars/species/human-female-quality-20260921-f5.glb') === true,
    'isLegacySpeciesModelUrl matches legacy f5 GLB',
  );
  check(
    mod.isLegacySpeciesModelUrl('/assets/avatars/species/human-preview-lod-v1.vrm') === true,
    'isLegacySpeciesModelUrl matches legacy preview LOD VRM',
  );
  check(
    mod.isLegacySpeciesModelUrl('/assets/avatars/species/sagatree-master-masculine-v1.vrm?v=cc01-master1') === false,
    'isLegacySpeciesModelUrl excludes CC-01 master VRM',
  );
  check(
    mod.isLegacySpeciesModelUrl('/api/avatars/custom.glb') === false,
    'isLegacySpeciesModelUrl excludes custom avatar GLB',
  );
  check(
    mod.remapLegacySpeciesModelUrl('/assets/avatars/species/human-male-quality-20260921-m5-face3.vrm')?.includes(
      'sagatree-master-masculine-v1.vrm',
    ) === true,
    'remapLegacySpeciesModelUrl maps m5* -> masculine master',
  );
  check(
    mod.remapLegacySpeciesModelUrl('/assets/avatars/species/human-female-quality-20260921-f5.glb')?.includes(
      'sagatree-master-feminine-v1.vrm',
    ) === true,
    'remapLegacySpeciesModelUrl maps f5* -> feminine master',
  );
  check(
    mod.remapLegacySpeciesModelUrl('/assets/avatars/species/human-preview-lod-v1.vrm')?.includes(
      'sagatree-master-neutral-v1.vrm',
    ) === true,
    'remapLegacySpeciesModelUrl maps preview LOD without hint -> neutral master',
  );
  check(
    mod.remapLegacySpeciesModelUrl('/assets/avatars/species/human-preview-lod-v1.vrm', 'feminine-read')?.includes(
      'sagatree-master-feminine-v1.vrm',
    ) === true,
    'remapLegacySpeciesModelUrl maps preview LOD with feminine hint -> feminine master',
  );
  check(
    mod.remapLegacySpeciesModelUrl('/assets/avatars/species/sagatree-master-neutral-v1.vrm') === undefined,
    'remapLegacySpeciesModelUrl returns undefined for non-legacy URLs',
  );
  const manifestsSrc = read('src/infrastructure/character/avatar/avatar-asset-manifests.ts');
  const canvasSrc = read('src/app/character/avatar/AvatarCanvas.tsx');
  check(
    /remapLegacySpeciesModelUrl/.test(manifestsSrc),
    'resolveAvatarModelUrl delegates legacy URLs to remapLegacySpeciesModelUrl',
  );
  check(
    /isLegacySpeciesModelUrl\(avatar\.model_url\)\s*&&\s*avatar\.face_anchors/.test(canvasSrc) &&
      /face_anchors:\s*undefined/.test(canvasSrc),
    'AvatarCanvas clears stale face_anchors when remapping legacy model_url',
  );
} finally {
  rmSync(cacheDir, { recursive: true, force: true });
}

console.log('species-template-gender-model-preview-check PASS');
