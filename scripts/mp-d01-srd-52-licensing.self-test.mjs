#!/usr/bin/env node
/**
 * mp-d01-srd-52-licensing.self-test — SRD 5.2.1 CC-BY-4.0 licensing & provenance (#1366).
 * Location: scripts/mp-d01-srd-52-licensing.self-test.mjs
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(new URL('..', import.meta.url).pathname);
const dnd5eIndexPath = join(root, 'src/domains/rules/dnd5e/index.ts');
const dnd5e = await import(pathToFileURL(dnd5eIndexPath).href);

const {
  Dnd5eProvenanceError,
  SRD_5_2_ATTRIBUTION_TEXT,
  SRD_5_2_LICENSE,
  SRD_5_2_LICENSE_URL,
  SRD_5_2_PUBLISHER,
  SRD_5_2_SOURCE_DOCUMENT,
  SRD_5_2_SOURCE_URL,
  SRD_5_2_VERSION,
  assertAllRowsHaveValidDnd5eProvenance,
  assertDnd5eProvenance,
  createSrd52Provenance,
  isValidDnd5eProvenance,
} = dnd5e;

// 1. Canonical SRD 5.2.1 constants and verbatim CC-BY-4.0 attribution text
assert.equal(SRD_5_2_LICENSE, 'CC-BY-4.0');
assert.equal(SRD_5_2_VERSION, '5.2.1');
assert.equal(SRD_5_2_PUBLISHER, 'Wizards of the Coast LLC');
assert.equal(SRD_5_2_SOURCE_URL, 'https://www.dndbeyond.com/srd');
assert.equal(SRD_5_2_LICENSE_URL, 'https://creativecommons.org/licenses/by/4.0/legalcode');
for (const token of [
  'System Reference Document 5.2.1',
  'Wizards of the Coast LLC',
  'https://www.dndbeyond.com/srd',
  'Creative Commons Attribution 4.0 International License',
  'https://creativecommons.org/licenses/by/4.0/legalcode',
]) {
  assert.ok(
    SRD_5_2_ATTRIBUTION_TEXT.includes(token),
    `SRD_5_2_ATTRIBUTION_TEXT missing required token: ${token}`,
  );
}

// 2. Provenance creation & validation contract
const defaultProv = createSrd52Provenance();
assert.equal(Object.isFrozen(defaultProv), true, 'createSrd52Provenance must return frozen object');
assert.equal(defaultProv.source, SRD_5_2_SOURCE_DOCUMENT);
assert.equal(defaultProv.license, 'CC-BY-4.0');
assert.equal(defaultProv.srdVersion, '5.2.1');
assert.equal(isValidDnd5eProvenance(defaultProv), true);

const detailedProv = createSrd52Provenance({
  source: '  SRD 5.2.1 — Playing the Game  ',
  section: '  Ability Scores  ',
  page: 12,
});
assert.equal(detailedProv.source, 'SRD 5.2.1 — Playing the Game');
assert.equal(detailedProv.section, 'Ability Scores');
assert.equal(detailedProv.page, 12);
assert.equal(isValidDnd5eProvenance(detailedProv), true);
assert.doesNotThrow(() => assertDnd5eProvenance(detailedProv, 'detailedProv'));
assert.doesNotThrow(() =>
  assertAllRowsHaveValidDnd5eProvenance([{ provenance: defaultProv }, { provenance: detailedProv }], 'sample'),
);

// 3. Reject invalid sources, licenses, versions, pages, and empty catalogs
const invalidObjects = [
  [null, 'invalid_object'],
  ['SRD 5.2.1', 'invalid_object'],
  [[], 'invalid_object'],
  [{ source: 'SRD 5.2.1', license: 'OGL-1.0a', srdVersion: '5.2.1' }, 'invalid_license'],
  [{ source: 'SRD 5.2.1', license: 'MIT', srdVersion: '5.2.1' }, 'invalid_license'],
  [{ source: 'SRD 5.2.1', license: 'CC-BY-4.0', srdVersion: '5.1' }, 'invalid_version'],
  [{ source: 'SRD 5.2.1', license: 'CC-BY-4.0', srdVersion: '5.2' }, 'invalid_version'],
  [{ source: '', license: 'CC-BY-4.0', srdVersion: '5.2.1' }, 'invalid_source'],
  [{ source: 'Custom Homebrew Document', license: 'CC-BY-4.0', srdVersion: '5.2.1' }, 'invalid_source'],
  [{ source: 'Open5e API', license: 'CC-BY-4.0', srdVersion: '5.2.1' }, 'forbidden_source'],
  [{ source: 'SRD 5.2.1 via OGL 1.0a', license: 'CC-BY-4.0', srdVersion: '5.2.1' }, 'forbidden_source'],
  [{ source: 'SRD 5.1 (2014)', license: 'CC-BY-4.0', srdVersion: '5.2.1' }, 'forbidden_source'],
  [{ source: 'spellbook-edge-quarantine SRD 5.2.1', license: 'CC-BY-4.0', srdVersion: '5.2.1' }, 'forbidden_source'],
  [{ source: 'SRD 5.2.1', license: 'CC-BY-4.0', srdVersion: '5.2.1', section: '   ' }, 'invalid_section'],
  [{ source: 'SRD 5.2.1', license: 'CC-BY-4.0', srdVersion: '5.2.1', page: 0 }, 'invalid_page'],
  [{ source: 'SRD 5.2.1', license: 'CC-BY-4.0', srdVersion: '5.2.1', page: -3 }, 'invalid_page'],
  [{ source: 'SRD 5.2.1', license: 'CC-BY-4.0', srdVersion: '5.2.1', page: 1.5 }, 'invalid_page'],
  [{ source: 'SRD 5.2.1', license: 'CC-BY-4.0', srdVersion: '5.2.1', page: Number.NaN }, 'invalid_page'],
];

for (const [candidate, expectedCode] of invalidObjects) {
  assert.equal(isValidDnd5eProvenance(candidate), false, `Expected invalid provenance (${expectedCode})`);
  assert.throws(
    () => assertDnd5eProvenance(candidate, 'negative-case'),
    (err) => err instanceof Dnd5eProvenanceError && err.code === expectedCode,
    `Expected Dnd5eProvenanceError(${expectedCode})`,
  );
}

for (const badSource of ['Open5e API', 'OGL 1.0a', 'SRD 5.1', 'spellbook-edge-quarantine', '   ']) {
  assert.throws(() => createSrd52Provenance({ source: badSource }), Dnd5eProvenanceError);
}

assert.throws(
  () => assertAllRowsHaveValidDnd5eProvenance([], 'empty-catalog'),
  (err) => err instanceof Dnd5eProvenanceError && err.code === 'empty_catalog',
);
assert.throws(
  () => assertAllRowsHaveValidDnd5eProvenance([{ provenance: defaultProv }, { provenance: null }], 'mixed-catalog'),
  (err) => err instanceof Dnd5eProvenanceError && err.code === 'invalid_object',
);

// 4. Repository licensing documentation & status.json closure
const status = JSON.parse(readFileSync(join(root, 'docs/licensing/status.json'), 'utf8'));
assert.equal(status.open_source_release_ready, false, 'owner attestations remain open');
assert.equal(
  status.blockers.some((entry) => /SRD\/OGL|Open5e/i.test(entry)),
  false,
  'status.json must close the SRD/OGL/Open5e blocker',
);
assert.ok(
  status.evidence.includes('docs/licensing/srd-5.2-attribution.md'),
  'status.json evidence must include docs/licensing/srd-5.2-attribution.md',
);
assert.equal(status.srd_5_2_compliance?.status, 'cleared_cc_by_4_0');
assert.equal(status.srd_5_2_compliance?.license, 'CC-BY-4.0');
assert.equal(status.srd_5_2_compliance?.srd_version, '5.2.1');
assert.equal(status.srd_5_2_compliance?.legacy_open5e_runtime_active, false);
assert.equal(status.srd_5_2_compliance?.quarantine_spell_reuse, false);

const attrDoc = readFileSync(join(root, 'docs/licensing/srd-5.2-attribution.md'), 'utf8');
assert.ok(attrDoc.includes(SRD_5_2_ATTRIBUTION_TEXT), 'srd-5.2-attribution.md must include verbatim CC-BY-4.0 notice');

const provenanceDoc = readFileSync(join(root, 'docs/licensing/contributor-provenance.md'), 'utf8');
assert.match(provenanceDoc, /Closed \(MP-D01 \/ #1366\)/, 'contributor-provenance.md must record MP-D01 closure');

const licensesMd = readFileSync(join(root, 'LICENSES.md'), 'utf8');
assert.ok(licensesMd.includes('docs/licensing/srd-5.2-attribution.md'));
assert.match(licensesMd, /abgeschlossen \(MP-D01 \/ #1366\)/);

const inventoryScript = readFileSync(join(root, 'scripts/asset-license-inventory-check.mjs'), 'utf8');
assert.equal(
  /Separate review of embedded SRD\/OGL-shaped data/.test(inventoryScript),
  false,
  'asset-license-inventory-check.mjs writeStatus must not re-open the closed SRD/OGL blocker',
);
assert.ok(inventoryScript.includes("status: 'cleared_cc_by_4_0'"));

// 5. In-app attribution wiring (DE/EN i18n + Profile mount)
const dialogSrc = readFileSync(join(root, 'src/app/profile/LicensesAttributionDialog.tsx'), 'utf8');
assert.ok(dialogSrc.includes('SRD_5_2_ATTRIBUTION_TEXT'));
assert.ok(dialogSrc.includes('useLocale'));
assert.equal(/lucide-react/.test(dialogSrc), false, 'Must use @phosphor-icons/react, never lucide-react');

const profileSrc = readFileSync(join(root, 'src/app/profile/Profile.tsx'), 'utf8');
assert.ok(profileSrc.includes('LicensesAttributionDialog'));
assert.ok(profileSrc.includes('data-open-licenses-dialog'));

// 6. Guard against Open5e runtime fetches or quarantine imports under src/domains/rules/dnd5e/
const dnd5eFiles = readdirSync(join(root, 'src/domains/rules/dnd5e'));
for (const file of dnd5eFiles) {
  if (!file.endsWith('.ts') || file === 'provenance.ts') continue;
  const content = readFileSync(join(root, 'src/domains/rules/dnd5e', file), 'utf8');
  assert.equal(/open5e|spellbook-edge-quarantine/i.test(content), false, `${file} must not reference Open5e or quarantine`);
}
const provenanceSrc = readFileSync(join(root, 'src/domains/rules/dnd5e/provenance.ts'), 'utf8');
assert.equal(/fetch\s*\(|https?:\/\/api\.open5e\.com/i.test(provenanceSrc), false, 'provenance.ts must not fetch Open5e');

// 7. Dockerfile.host copies src/domains/rules/dnd5e for Node Host parity
const dockerfile = readFileSync(join(root, 'deployment/Dockerfile.host'), 'utf8');
assert.ok(
  dockerfile.includes('COPY src/domains/rules/dnd5e ./src/domains/rules/dnd5e'),
  'deployment/Dockerfile.host must copy src/domains/rules/dnd5e',
);

console.log('PASS: mp-d01-srd-52-licensing.self-test (all #1366 acceptance criteria verified)');
