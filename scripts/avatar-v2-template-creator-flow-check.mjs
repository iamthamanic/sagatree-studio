#!/usr/bin/env node
/**
 * avatar-v2-template-creator-flow-check — deterministic tests for #260.
 * Location: scripts/avatar-v2-template-creator-flow-check.mjs
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));

function read(rel) {
  return readFileSync(join(root, rel), 'utf8');
}

function check(cond, msg) {
  if (!cond) {
    console.error(`avatar-v2-template-creator-flow-check FAIL: ${msg}`);
    process.exit(1);
  }
}

const ingress = read('src/domains/character/avatar/species-template-ingress-v1.ts');
const index = read('src/domains/character/avatar/index.ts');
const source = read('src/domains/character/avatar/avatar-source.ts');
const entity = read('src/domains/character/domain/character.entity.ts');
const alienSelector = read('src/app/character/avatar/AlienBodyBaseSelector.tsx');
const carousel = read('src/app/character/creation/SpeciesCarousel.tsx');
const traitsPanel = read('src/app/character/creation/SpeciesTraitsPanel.tsx');
const characterEditor = read('src/app/character/edit/CharacterEditor.tsx');
const avatarHook = read('src/app/character/edit/useCharacterAvatarEditor.ts');
const editor = [characterEditor, avatarHook].join('\n');
const manifests = read('src/infrastructure/character/avatar/avatar-asset-manifests.ts');

check(!existsSync(join(root, 'src/app/character/avatar/AvatarSpeciesTemplatePicker.tsx')), 'legacy left-column picker removed');
check(!/AvatarSpeciesTemplatePicker/.test(characterEditor), 'CharacterEditor does not mount removed picker');
check(/applySpeciesTemplateIngress/.test(ingress), 'ingress apply');
check(/applyAlienBodyFamilyOverride/.test(ingress), 'alien body family override');
check(/projectTemplateBasicOutfitVisuals/.test(ingress), 'outfit projection');
check(/DEFAULT_TEMPLATE_BASIC_OUTFIT_IDS/.test(ingress), 'default outfit');
check(!/from ['"]react['"]/.test(ingress), 'ingress no React');
check(!/dwarf.*compact|halfling.*compact|orc.*heavy/.test(alienSelector), 'alien selector no species→family hardcode');
check(!/dwarf.*compact|halfling.*compact|orc.*heavy/.test(carousel), 'carousel no species→family hardcode');
check(/data-testid="alien-body-base-selector"/.test(alienSelector), 'alien selector testid');
check(/data-species-dot=/.test(carousel) && /data-species-carousel="true"/.test(carousel), 'carousel selectors');
check(/alienBodyBaseSlot/.test(traitsPanel), 'SpeciesTraitsPanel hosts alienBodyBaseSlot');
check(/characterRace === 'alien' && avatarSource === 'sagatree'/.test(characterEditor), 'alien selector gated strictly to alien + sagatree');
check(/Vorlage anpassen/.test(source), 'source label Vorlage anpassen');
check(/template_id\?:/.test(entity), 'DTO template_id');
check(/body_family\?:/.test(entity), 'DTO body_family');
check(/starter_wardrobe\?:/.test(entity), 'DTO starter_wardrobe');
check(/applySpeciesTemplateIngress/.test(index), 'barrel apply');
check(/applyAlienBodyFamilyOverride/.test(index), 'barrel alien override');
check(/applySpeciesTemplate/.test(editor), 'editor apply handler');
check(/isBaseBodySpeciesId\(normalizedRace\)/.test(avatarHook), 'carousel delegates sagatree species to applySpeciesTemplate');
check(/avatarSource === 'sagatree'/.test(editor), 'template sync gated by sagatree source');
check(/body_family/.test(manifests) && /resolveBaseBodyModelUrl/.test(manifests), 'model url by family');

const outDir = join(root, 'node_modules/.cache/avatar-v2-template-creator-flow-check');
mkdirSync(outDir, { recursive: true });
const outfile = join(outDir, 'ingress.mjs');
await build({
  entryPoints: [join(root, 'src/domains/character/avatar/species-template-ingress-v1.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile,
  logLevel: 'silent',
});
const m = await import(outfile + `?t=${Date.now()}`);

const assert = m.assertTemplateCreatorFlowInvariants({});
check(assert.ok, `invariants: ${assert.issues.join('; ')}`);

const dwarf = m.applySpeciesTemplateIngress('dwarf');
check(dwarf.bodyFamily === 'compact', 'dwarf → compact');
check(dwarf.templateId === 'species-template:dwarf', 'dwarf template id');
check(dwarf.starterWardrobeIds.includes('basic-shirt'), 'dwarf basic shirt');
check(dwarf.traits.clothing.length > 0, 'dwarf clothing trait');

const orc = m.applySpeciesTemplateIngress('orc');
check(orc.bodyFamily === 'heavy', 'orc → heavy');

const human = m.applySpeciesTemplateIngress('human');
check(human.bodyFamily === 'standard', 'human → standard');

const visuals = m.projectTemplateBasicOutfitVisuals({ seed: dwarf });
check(visuals.length === dwarf.starterWardrobeIds.length, 'visual count');
check(visuals.every((v) => v.attachment === 'skinned' && v.status === 'ready'), 'visuals ready skinned');

const items = m.listTemplateCreatorPickerItems();
check(items.length === 7, 'seven picker items');
check(
  !items.some((item) => item.speciesId === 'dwarf' && item.bodyFamily !== 'compact'),
  'picker DTO family from domain',
);

const alienSeed = m.applySpeciesTemplateIngress('alien');
const alienWithCustomFace = {
  ...alienSeed.morphState,
  face: { ...alienSeed.morphState.face, jawWidth: 0.77 },
  colors: { ...alienSeed.morphState.colors, hair: '#112233', skin: '#445566' },
  traits: { markings: ['rune'], scars: [], cybernetics: [] },
};
const bodiesByFamily = {};
for (const family of ['compact', 'heavy', 'standard']) {
  const overridden = m.applyAlienBodyFamilyOverride({
    currentMorph: alienWithCustomFace,
    bodyFamily: family,
  });
  check(overridden.bodyFamily === family, `alien override family ${family}`);
  check(overridden.morphState.face.jawWidth === 0.77, `alien override preserves face (${family})`);
  check(overridden.morphState.colors.hair === '#112233', `alien override preserves hair color (${family})`);
  check(overridden.morphState.face !== alienWithCustomFace.face, `alien override clones face (${family})`);
  check(overridden.morphState.traits.markings !== alienWithCustomFace.traits.markings, `alien override clones traits (${family})`);
  check(overridden.starterWardrobeIds.length > 0, `alien override populates starter wardrobe (${family})`);
  bodiesByFamily[family] = JSON.stringify(overridden.morphState.body);
}
check(
  bodiesByFamily.compact !== bodiesByFamily.heavy &&
    bodiesByFamily.compact !== bodiesByFamily.standard &&
    bodiesByFamily.heavy !== bodiesByFamily.standard,
  'alien override produces distinct body proportions for compact, heavy, standard',
);
let threwInvalidFamily = false;
try {
  m.applyAlienBodyFamilyOverride({ currentMorph: alienWithCustomFace, bodyFamily: '__proto__' });
} catch (err) {
  threwInvalidFamily = err instanceof RangeError;
}
check(threwInvalidFamily, 'alien override rejects invalid bodyFamily with RangeError');

check(existsSync(join(root, '.qa/acceptance/avatar-v2-template-creator-flow.md')), 'acceptance exists');

console.log('avatar-v2-template-creator-flow-check PASS');
