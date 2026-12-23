/**
 * atl2-p01-reference-map-layer.self-test — Optional non-canonical reference map image layer (#1238).
 * Verifies validation, parse/serialize round-trip, satellite-mode hiding, FE/Host player redaction,
 * 3D non-pickable plane & GPU disposal, domain purity, and zero escape hatches.
 * Location: scripts/atl2-p01-reference-map-layer.self-test.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createJiti } from 'jiti';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url, { esmResolve: true });

const refMod = await jiti.import(join(root, 'src/domains/world/atlas/atlas-reference-image.ts'));
const canvasDoc = await jiti.import(join(root, 'src/domains/world/atlas/unified-canvas-doc.ts'));
const feProjection = await jiti.import(join(root, 'src/domains/world/atlas/party-map-projection.ts'));
const hostProjection = await import(
  pathToFileURL(join(root, 'server/src/modules/world/internal/party-map-projection.ts')).href
);
const threeRef = await jiti.import(
  join(root, 'src/infrastructure/world/atlas-three/atlas-three-reference-image.ts'),
);

const {
  ATLAS_REFERENCE_IMAGE_AUTHORITY,
  ATLAS_REFERENCE_IMAGE_MAX_BYTES,
  defaultAtlasReferenceImageLayer,
  isSafeReferenceStoragePath,
  parseAtlasReferenceImage,
  shouldRenderReferenceImageLayer,
  validateReferenceImageFile,
} = refMod;
const { emptyUnifiedCanvasDoc, parseUnifiedCanvasDoc, serializeUnifiedCanvasDoc } = canvasDoc;
const { AtlasThreeReferenceImageLayer } = threeRef;

test('1) file validation, safe storage paths & authority constraints', () => {
  assert.equal(validateReferenceImageFile({ type: 'image/png', size: 1024 }).ok, true);
  assert.equal(validateReferenceImageFile({ type: 'image/jpeg', size: 2048 }).ok, true);
  assert.equal(validateReferenceImageFile({ type: 'image/webp', size: 4096 }).ok, true);

  assert.equal(validateReferenceImageFile({ type: 'image/svg+xml', size: 100 }).ok, false);
  assert.equal(validateReferenceImageFile({ type: 'application/pdf', size: 100 }).ok, false);
  assert.equal(validateReferenceImageFile({ type: 'image/png', size: 0 }).ok, false);
  assert.equal(
    validateReferenceImageFile({ type: 'image/png', size: ATLAS_REFERENCE_IMAGE_MAX_BYTES + 1 }).ok,
    false,
  );

  assert.equal(isSafeReferenceStoragePath('world/abc/ref-1.png'), true);
  assert.equal(isSafeReferenceStoragePath('asset://abc-123_ok'), true);
  assert.equal(isSafeReferenceStoragePath('../secret.png'), false);
  assert.equal(isSafeReferenceStoragePath('https://evil.example/a.png'), false);
  assert.equal(isSafeReferenceStoragePath('HTTP://evil.example/a.png'), false);
  assert.equal(isSafeReferenceStoragePath('ftp://evil.example/a.png'), false);
  assert.equal(isSafeReferenceStoragePath('//evil.example/a.png'), false);
  assert.equal(isSafeReferenceStoragePath('/etc/passwd'), false);
  assert.equal(isSafeReferenceStoragePath('world\\evil.png'), false);
  assert.equal(isSafeReferenceStoragePath('asset://nested/bad'), false);
  assert.equal(isSafeReferenceStoragePath('javascript:alert(1)'), false);
  assert.equal(isSafeReferenceStoragePath('data:image/png;base64,AA=='), false);

  // Boundary clamping & legacy doc compatibility
  const clamped = parseAtlasReferenceImage({
    storagePath: 'world/a/b.png',
    mimeType: 'image/png',
    scale: 99,
    opacity: -5,
    rotationDeg: 999,
    x: 99999,
    y: -99999,
  });
  assert.ok(clamped);
  assert.equal(clamped.scale, 8);
  assert.equal(clamped.opacity, 0);
  assert.equal(clamped.rotationDeg, 180);
  assert.equal(clamped.x, 2000);
  assert.equal(clamped.y, -1000);
  assert.equal(clamped.playerVisible, false);

  const legacyDoc = parseUnifiedCanvasDoc(emptyUnifiedCanvasDoc(false));
  assert.ok(legacyDoc);
  assert.equal(legacyDoc.referenceImage, undefined);

  // Wrong authority rejected by parser
  assert.equal(
    parseAtlasReferenceImage({
      authority: 'canonical',
      storagePath: 'world/a/b.png',
      mimeType: 'image/png',
    }),
    null,
  );
});

test('2) UnifiedCanvasDoc round-trip preserves referenceImage without mutating canonical geometry', () => {
  const ref = defaultAtlasReferenceImageLayer({
    storagePath: 'world/w1/ref-map-1.webp',
    mimeType: 'image/webp',
    fileName: 'skizze.webp',
    sourceKind: 'ai_generated',
    sourceNote: 'Concept art',
    licenseNote: 'Own generation',
    consentConfirmed: true,
  });
  assert.equal(ref.authority, ATLAS_REFERENCE_IMAGE_AUTHORITY);
  assert.equal(ref.playerVisible, false, 'fail-closed default MUST be GM-only');

  const doc = {
    ...emptyUnifiedCanvasDoc(false),
    objects: [{ id: 'obj-1', type: 'baum', x: 10, y: 20, size: 1 }],
    referenceImage: { ...ref, scale: 1.5, rotationDeg: 30, opacity: 0.6 },
  };
  const parsed = parseUnifiedCanvasDoc(serializeUnifiedCanvasDoc(doc));
  assert.ok(parsed);
  assert.equal(parsed.objects.length, 1);
  assert.equal(parsed.referenceImage?.storagePath, 'world/w1/ref-map-1.webp');
  assert.equal(parsed.referenceImage?.scale, 1.5);
  assert.equal(parsed.referenceImage?.rotationDeg, 30);
  assert.equal(parsed.referenceImage?.playerVisible, false);

  // Invalid referenceImage is dropped gracefully without wiping map geometry.
  const corrupted = parseUnifiedCanvasDoc({
    ...serializeUnifiedCanvasDoc(doc),
    referenceImage: { authority: 'canonical', storagePath: '../bad.png', mimeType: 'image/svg+xml' },
  });
  assert.ok(corrupted);
  assert.equal(corrupted.objects.length, 1);
  assert.equal(corrupted.referenceImage, undefined);
});

test('3) satellite-mode hiding & FE/Host player redaction parity', () => {
  const gmOnly = defaultAtlasReferenceImageLayer({
    storagePath: 'world/w1/gm-ref.png',
    mimeType: 'image/png',
    fileName: 'gm-ref.png',
  });
  const shared = { ...gmOnly, playerVisible: true };

  assert.equal(
    shouldRenderReferenceImageLayer({ layer: gmOnly, isPlayerView: false, isSatelliteTopDown: false }),
    true,
  );
  assert.equal(
    shouldRenderReferenceImageLayer({ layer: gmOnly, isPlayerView: true, isSatelliteTopDown: false }),
    false,
  );
  assert.equal(
    shouldRenderReferenceImageLayer({ layer: shared, isPlayerView: true, isSatelliteTopDown: false }),
    true,
  );
  // NEVER show as synthetic satellite view substrate!
  assert.equal(
    shouldRenderReferenceImageLayer({ layer: shared, isPlayerView: false, isSatelliteTopDown: true }),
    false,
  );

  for (const [label, proj] of [
    ['FE', feProjection],
    ['Host', hostProjection],
  ]) {
    const gmMeta = {
      engine: 'unified_canvas',
      unifiedCanvas: { ...emptyUnifiedCanvasDoc(false), referenceImage: gmOnly },
    };
    const sharedMeta = {
      engine: 'unified_canvas',
      unifiedCanvas: { ...emptyUnifiedCanvasDoc(false), referenceImage: shared },
    };
    assert.equal(
      proj.partyPayloadLeaksSecrets({ layers: { type: 'FeatureCollection', features: [] }, generatorMeta: gmMeta }),
      true,
      `${label}: GM-only referenceImage MUST trigger leak check`,
    );
    const redacted = proj.redactPartyGeneratorMeta(gmMeta);
    assert.equal(redacted.unifiedCanvas.referenceImage, undefined, `${label}: GM-only referenceImage stripped`);
    assert.equal(
      proj.partyPayloadLeaksSecrets({ layers: { type: 'FeatureCollection', features: [] }, generatorMeta: redacted }),
      false,
      `${label}: redacted payload passes leak check`,
    );
    const sharedRedacted = proj.redactPartyGeneratorMeta(sharedMeta);
    assert.equal(
      sharedRedacted.unifiedCanvas.referenceImage?.storagePath,
      'world/w1/gm-ref.png',
      `${label}: explicitly shared referenceImage preserved`,
    );
    // GM-only provenance/prompt/license/consent notes & extra keys MUST be stripped even when playerVisible=true
    const leakyShared = {
      engine: 'unified_canvas',
      unifiedCanvas: {
        ...emptyUnifiedCanvasDoc(false),
        referenceImage: {
          ...shared,
          sourceNote: 'secret GM prompt',
          licenseNote: 'private invoice #99',
          consentConfirmed: true,
          extraSecretKey: 'should-be-dropped',
        },
      },
    };
    assert.equal(
      proj.partyPayloadLeaksSecrets({ layers: { type: 'FeatureCollection', features: [] }, generatorMeta: leakyShared }),
      true,
      `${label}: unstripped sourceNote/extra key MUST trigger leak check`,
    );
    const cleanedShared = proj.redactPartyGeneratorMeta(leakyShared);
    assert.equal(cleanedShared.unifiedCanvas.referenceImage?.sourceNote, undefined);
    assert.equal(cleanedShared.unifiedCanvas.referenceImage?.licenseNote, undefined);
    assert.equal(cleanedShared.unifiedCanvas.referenceImage?.consentConfirmed, undefined);
    assert.equal(cleanedShared.unifiedCanvas.referenceImage?.extraSecretKey, undefined);
    assert.equal(
      proj.partyPayloadLeaksSecrets({ layers: { type: 'FeatureCollection', features: [] }, generatorMeta: cleanedShared }),
      false,
      `${label}: allowlisted shared referenceImage passes leak check`,
    );
  }
});

test('4) AtlasThreeReferenceImageLayer hides cleanly in satellite mode, avoids failedUrl retry storm, and disposes cleanly', () => {
  const layer = new AtlasThreeReferenceImageLayer();
  const ref = defaultAtlasReferenceImageLayer({
    storagePath: 'world/w1/r.png',
    mimeType: 'image/png',
    fileName: 'r.png',
  });
  layer.sync({ layer: ref, resolvedUrl: null, isPlayerView: false, isSatelliteTopDown: true });
  assert.equal(layer.group.visible, false);
  layer.handleContextLost();
  layer.handleContextRestored();
  layer.dispose();
  assert.equal(layer.group.children.length, 0);

  const threeSrc = readFileSync(
    join(root, 'src/infrastructure/world/atlas-three/atlas-three-reference-image.ts'),
    'utf8',
  );
  assert.match(threeSrc, /failedUrl/, 'must guard against infinite TextureLoader retry storms');
  assert.match(threeSrc, /raycast\s*=\s*\(\)\s*=>\s*undefined/, 'must remain non-pickable');
});

test('5) domain purity & zero escape hatches in touched ATL2-P01 files', () => {
  const domainSrc = readFileSync(join(root, 'src/domains/world/atlas/atlas-reference-image.ts'), 'utf8');
  assert.equal(/\bfrom\s+['"](?:react|three)['"]/.test(domainSrc), false);
  assert.equal(/\bfetch\(/.test(domainSrc), false);

  for (const rel of [
    'src/domains/world/atlas/atlas-reference-image.ts',
    'src/infrastructure/world/atlas-three/atlas-three-reference-image.ts',
    'src/app/world/atlas/AtlasReferenceImagePanel.tsx',
  ]) {
    const src = readFileSync(join(root, rel), 'utf8');
    assert.equal(/\bas any\b|@ts-ignore|@ts-expect-error|lucide-react/.test(src), false, rel);
  }
});
