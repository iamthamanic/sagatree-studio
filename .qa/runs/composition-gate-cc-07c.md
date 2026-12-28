# Composition Gate — cc-07c

- HEAD_SHA: ead25a12e68b82d53223cd71d4245619b43b76d4
- BASE_SHA: 94deb284ced935ba4228f22949d2c666c6de0a32
- Date: 2026-12-28
- Verdict: CLEAR
- Acceptance tier: runtime-verified (isolated Node/SQLite host + headless Chromium Playwright E2E + side-by-side visual QA against Golden Refs)
- Deferred integration: None for CC-07C scope (remaining 43 `.mhclo` hairs and 17 `.mhclo` beards remain intentionally gated behind Owner sign-off before CC-08 bulk export)

## Event
Re-provisioning des Terra-Cona-Starters (`provision_auenwelt_test_saga`) prüft bestehende Referenz-Charaktere (`tc-ch-mira-kell`, `tc-ch-oren-vask`) auf unveränderte CC-07-Standard-Avatare und aktualisiert sie zerstörungsfrei auf die CC-07C-Werte; parallel laden Character Editor und Library die aktualisierten Master-VRMs, Referenz-GLBs, 512×512 WebP-Porträts, weichen `PCFShadowMap`-Schatten, Hair-Shader-Updates und DE/EN-Übersetzungen.

## Hop chain
`scripts/blender/build-master-avatar.py` + `pack-master-avatars.mjs` (3 Master-VRMs `<= 10 MiB`, geschlossene Lippen, ruhige Augen) + `hair_strand_builder.py` / `compact-cc03-glbs.mjs` (STOP-RULE: nur `short/{masculine,feminine}`, `beard-full/masculine`, 9 geskulptete Brauen, `<= 686.1 KiB`) → `public/assets/avatars/**` + `thumbs/portraits/{mira-kell,oren-vask}.webp` → `server/src/application/terra-cona-provision/provision_auenwelt_test_saga/{reference-character-avatars.ts,index.ts}` (`isUnmodifiedLegacyReferenceAvatar()` mit strikter Deep-Equality gegen eingefrorene CC-07-Snapshots) → `src/infrastructure/character/avatar/{mtoon-style-applier,character-studio-lighting,character-studio-scene-ops,avatar-creator-shader-canvas,avatar-creator-shader-hair,avatar-creator-shader-materials}.ts` → `src/app/character/avatar/{AvatarCanvas,AvatarAnimationPreviewControls,AvatarFaceTrianglePicker,AvatarMorphEditorPanels,DndHeightAndAgeControls}.tsx` + `src/lib/i18n/locales/{de,en}/editors.ts`.

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | Jeder Owner erhält eigene owner-scoped Terra-Cona-Charaktere; ein Backfill darf ausschließlich eigene Datensätze mit exakt unverändertem CC-07-Avatar berühren. | `UPDATE characters ... WHERE id = ? AND owner_user_id = ? AND deleted_at IS NULL` in `index.ts:287`; `isUnmodifiedLegacyReferenceAvatar()` vergleicht rekursiv per `deepEqualJson()` gegen `LEGACY_MIRA_KELL_CC07_AVATAR` bzw. `LEGACY_OREN_VASK_CC07_AVATAR`. | pass |
| Invalid/missing | Jeder Benutzer-Edit (`beardTraitId`, `eyebrowTraitId`, `faceTriangle`, `skin`, `eyes`, `skinLayers`, `traits`, `body`, `morph.age`, `model_url`, zusätzliche/fehlende Keys) sowie defektes `sheet_json` muss den Backfill fail-closed überspringen. | `deepEqualJson()` prüft exakte Schlüsselanzahl, `hasOwnProperty`, Array-Längen, `Object.is` und verschachtelte Objekte; `try/catch` lässt ungültiges `sheet_json` unberührt. | pass |
| Two consumers / crash | Wiederholtes Provisioning ist idempotent; fehlende/inkompatible Hair-Normal-Maps oder EN-Locale dürfen weder Render-Abstürze noch fehlende Übersetzungsschlüssel erzeugen. | Nach dem ersten Backfill weicht der gespeicherte Avatar vom CC-07-Snapshot ab → erneutes Provisioning ist No-Op. `i18n-parity-and-audit-check` bestätigt `3.926` DE/EN-Schlüssel; `cc-01`, `cc-06`, `cc-07`, `cc-07b`, `ce-02` E2E laufen grün mit `0` Console-/HTTP-/Page-Errors. | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| overwrite: partieller Backfill-Check | high | `reference-character-avatars.ts` → `index.ts` | Erster Entwurf prüfte nur Teilmengen (`traits.hair`, `colors`, `morph.body/face`, `skinLayers`), sodass Änderungen an Bart, Brauen, Augen, Dreieck oder `model_url` überschrieben worden wären. | done: durch striktes `deepEqualJson()` gegen eingefrorene CC-07-Snapshots ersetzt. |
| slider: dead zone `highlightStrength` | medium | `AvatarHairStudioSection.tsx` → `avatar-creator-shader-hair.ts` | Clamp `[0.05..0.12]` erzeugte ~78 % tote Slider-Strecke und verhinderte `0 %`. | done: linear auf `hiStrength <= 0 ? 0 : Math.min(0.24, hiStrength * 0.16)` umgestellt. |
| i18n: harte DE-Strings | medium | `AvatarFaceTrianglePicker.tsx`, `AvatarAnimationPreviewControls.tsx` | Preset-Labels, Screenreader-`valueText` und 6 Laufzeitmeldungen waren nicht an `t()` angebunden. | done: 15 DE/EN-Schlüssel ergänzt und alle statischen Statusmeldungen lokalisiert. |

## Skip reason
n/a

## Notes
- Alle 3 Master-VRMs (`8.18 / 8.82 / 8.82 MiB <= 10 MiB`, `217` Shape Keys, `55` Bones, `0.00 mm` Eye-Bone-Error) und STOP-RULE-Referenz-GLBs (`short/feminine.glb` `686.1 KiB` max `<= 700 KiB`, `0` `.mhclo`-Dateien geändert) sind 100 % `CC0-1.0` / `0` Meshy-Credits.
- Keine Änderungen unter `src/infrastructure/solavis-engine/**`, `src/app/world/atlas/**`, `src/infrastructure/world/**`, `src-tauri/**` oder `.github/workflows/**`.
- Verifiziert: `npm run test-gate` PASS, `auenwelt-provision.self-test.mjs` OK, `cc-01`, `ce-02`, `cc-06`, `cc-07`, `cc-07b`, `liveact-face-setup-e2e` (3/3 nach Sync von `AvatarSurfaceViewer.tsx` `max-h-[min(52vh,480px)]` mit `AvatarCanvas.tsx`) E2E PASS, EN-Locale + `1440×900` Sticky-Preview PASS.
