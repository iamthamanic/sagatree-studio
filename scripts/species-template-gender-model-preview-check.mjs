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
const editor = read('src/app/character/edit/CharacterEditor.tsx');
const canvas = read('src/app/character/avatar/AvatarCanvas.tsx');
const viewer = read('src/app/character/avatar/AvatarSurfaceViewer.tsx');
const variantSelect = read('src/app/character/avatar/HumanLiveActMeshVariantSelect.tsx');
const devFlag = read('src/app/character/avatar/avatar-dev-tools-flag.ts');
const output = read('src/infrastructure/character/liveact/liveact-avatar-output.ts');
const studio = read('src/infrastructure/character/avatar/character-studio-runtime.ts');

check(/resolveSpeciesTemplateModelUrl/.test(domain), 'resolver url export');
check(/resolveSpeciesTemplateModel/.test(domain), 'structured resolver export');
check(/SPECIES_TEMPLATE_MODEL_PUBLIC_BASE/.test(domain), 'public base constant');
check(/SpeciesTemplateMeshQuality/.test(domain), 'mesh quality type');
check(/fallback-human-preview/.test(domain), 'explicit fallback representation');
check(/species-native/.test(domain), 'explicit species-native representation');
check(/quality === 'fidelity'/.test(domain) || /quality === "fidelity"/.test(domain), 'fidelity branch');
check(/masculine-read/.test(domain) && /feminine-read/.test(domain), 'binary genders handled explicitly');
check(
  /human-male-quality-20260921-m5-face3\.vrm/.test(domain) &&
    /human-female-quality-20260921-f5-face3\.vrm/.test(domain),
  'human gender paths m5-face3/f5-face3 VRM primary (fidelity)',
);
check(/human-preview-lod-v1\.vrm/.test(domain), 'preview path uses committed species LOD mesh');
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
check(
  studio.indexOf('await assertAvatarModelResponseIsNotHtml(') <
    studio.indexOf('await this.loader.loadAsync(safeUrl)'),
  'content-type pre-check runs before GLTFLoader.loadAsync',
);
check(/AbortController/.test(studio), 'studio aborts superseded/disposed model pre-checks');
check(
  /fidelityResolution\?\.representation === 'species-native'/.test(hook) &&
    /currentIsPreviewFallback/.test(hook),
  'avatarForPersist never pins preview fallback URL',
);

check(
  existsSync(join(root, 'public/assets/avatars/species/human-male-quality-20260921-m5-face3.vrm')),
  'public human-male quality m5-face3 VRM exists',
);
check(
  existsSync(join(root, 'public/assets/avatars/species/human-female-quality-20260921-f5-face3.vrm')),
  'public human-female quality f5-face3 VRM exists',
);
check(
  existsSync(
    join(root, 'public/assets/avatars/species/human-male-quality-20260921-m5-face3-face-anchors.json'),
  ),
  'public m5-face3 face-anchors sidecar',
);
check(
  existsSync(
    join(root, 'public/assets/avatars/species/human-female-quality-20260921-f5-face3-face-anchors.json'),
  ),
  'public f5-face3 face-anchors sidecar',
);
check(
  existsSync(join(root, 'public/assets/avatars/species/human-male-quality-20260921-m5-face3.glb')),
  'public human-male quality m5-face3 GLB published',
);
check(
  existsSync(join(root, 'public/assets/avatars/species/human-female-quality-20260921-f5-face3.glb')),
  'public human-female quality f5-face3 GLB published',
);
check(
  existsSync(join(root, 'public/assets/avatars/species/human-male-quality-20260921-m5.glb')),
  'baseline human-male quality m5 GLB retained',
);
check(
  existsSync(join(root, 'public/assets/avatars/species/human-female-quality-20260921-f5.glb')),
  'baseline human-female quality f5 GLB retained',
);
check(
  existsSync(join(root, 'public/assets/avatars/species/human-preview-lod-v1.vrm')),
  'public human-preview-lod-v1 VRM exists (committed editor LOD)',
);
check(
  existsSync(join(root, 'public/assets/avatars/species/human-preview-lod-v1-face-anchors.json')),
  'public human-preview-lod-v1 face-anchors sidecar exists',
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

  const maleFidelity = mod.resolveSpeciesTemplateModel({
    speciesId: 'human',
    genderReading: 'masculine-read',
    quality: 'fidelity',
  });
  check(
    maleFidelity?.url.includes('human-male-quality-20260921-m5-face3.vrm') &&
      maleFidelity.representation === 'species-native' &&
      maleFidelity.url.includes('?v='),
    'male fidelity VRM path + species-native + cache-bust',
  );

  const femaleFidelity = mod.resolveSpeciesTemplateModel({
    speciesId: 'human',
    genderReading: 'feminine-read',
    quality: 'fidelity',
  });
  check(
    femaleFidelity?.url.includes('human-female-quality-20260921-f5-face3.vrm') &&
      femaleFidelity.representation === 'species-native',
    'female fidelity VRM path + species-native',
  );

  for (const genderReading of ['masculine-read', 'feminine-read', 'diverse', undefined, 'legacy-unknown']) {
    const preview = mod.resolveSpeciesTemplateModel({
      speciesId: 'human',
      genderReading,
      quality: 'preview',
    });
    check(
      preview?.url.includes('human-preview-lod-v1.vrm') &&
        preview.representation === 'species-native',
      `human preview resolves as species-native for gender=${String(genderReading)}`,
    );
  }

  for (const genderReading of ['diverse', undefined, 'legacy-unknown']) {
    const fidelity = mod.resolveSpeciesTemplateModel({
      speciesId: 'human',
      genderReading,
      quality: 'fidelity',
    });
    check(
      fidelity?.url.includes('human-preview-lod-v1.vrm') &&
        fidelity.representation === 'species-native',
      `human fidelity neutral default resolves as species-native for gender=${String(genderReading)}`,
    );
  }

  const nonHumanSpecies = packMod.listSpeciesTemplateIds().filter((id) => id !== 'human');
  check(nonHumanSpecies.length === 6, `expected 6 non-human species, got ${nonHumanSpecies.length}`);
  for (const speciesId of nonHumanSpecies) {
    for (const quality of ['preview', 'fidelity']) {
      const resolved = mod.resolveSpeciesTemplateModel({
        speciesId,
        genderReading: 'masculine-read',
        quality,
      });
      check(
        resolved?.url.includes('human-preview-lod-v1.vrm') &&
          resolved.representation === 'fallback-human-preview',
        `${speciesId} (${quality}) uses explicit fallback-human-preview`,
      );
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
      'human-preview-lod-v1.vrm',
    ),
    'resolveSpeciesTemplateModelUrl delegates for diverse human',
  );

  const allPaths = mod.listSpeciesTemplateModelPaths();
  check(new Set(allPaths).size === allPaths.length, 'listSpeciesTemplateModelPaths is deduplicated');
  check(allPaths.length >= 3, 'listSpeciesTemplateModelPaths lists fidelity + preview LOD paths');
  for (const assetPath of allPaths) {
    const relPublic = `public${assetPath.replace(/[?#].*$/, '')}`;
    check(existsSync(join(root, relPublic)), `allowlisted asset exists on disk: ${relPublic}`);
  }

  check(flagMod.isAvatarDevToolsEnabled('?devAvatarTools=1', true) === true, 'dev flag enabled when DEV + ?devAvatarTools=1');
  check(flagMod.isAvatarDevToolsEnabled('?devAvatarTools=1', false) === false, 'dev flag disabled in prod build');
  check(flagMod.isAvatarDevToolsEnabled('', true) === false, 'dev flag disabled without query param');
  check(flagMod.isAvatarDevToolsEnabled('?devAvatarTools=0', true) === false, 'dev flag disabled when query=0');
} finally {
  rmSync(cacheDir, { recursive: true, force: true });
}

console.log('species-template-gender-model-preview-check PASS');
