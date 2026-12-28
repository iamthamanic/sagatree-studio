# Composition Gate — cc-08a

- HEAD_SHA: pending-commit
- BASE_SHA: 9af735f7cb1be852ef760309c55ff2073811fc7b
- Date: 2026-12-28
- Verdict: CLEAR
- Acceptance tier: runtime-verified (isolated Node/SQLite host + headless Chromium Playwright E2E + side-by-side visual QA against Golden Refs)
- Deferred integration: None for CC-08A scope (remaining 37 `.mhclo` hair and 15 `.mhclo` beard GLBs remain intentionally gated behind the CC-08A STOP-RULE pending Owner sign-off; CC-08B muscle visibility/bra clipping/EN i18n and CC-08C horns/piercings/fit-range follow sequentially)

## Event
CC-08A projiziert die Gesichtsflächen der 3 Master-VRMs (`masculine`, `feminine`, `neutral`) gegen das lokal gecachte offizielle Blender Studio `Human Base Meshes Bundle v1.0.0` (`CC0-1.0`), ergänzt ein handbemaltes Soft-Real-Gesichts-Overlay und ersetzt 11 Referenz-GLBs (`hair/short/{masculine,feminine}`, `hair/long/*`, `hair/ponytail-tech/*`, `beard/beard-full/*`) durch mehrlagige, kurvenbasierte **Hair-Cards** mit 2K-prozeduralem Strand-Atlas und `SOLAVIS-05` `alpha-hash`.

## Hop chain
`scripts/blender/stylized_base_transfer.py` + `scripts/blender/build-master-avatar.py` (Blender Studio CC0 BVHTree projection, `11 mm` clamp, C1 lip seal, `55` bones, `217` shape keys, `52` ARKit, `0.00 mm` eye-bone error) → `public/assets/avatars/species/*.vrm` (`8.18 / 8.82 / 8.82 MiB <= 10 MiB`, SHA-256 in `species/PROVENANCE.md`) + `scripts/blender/bake_hair_card_atlas.py` + `scripts/blender/hair_card_builder.py` + `scripts/blender/build-avatar-content-pack.py` + `scripts/blender/compact-cc03-glbs.mjs` (`11` CC-08A GLBs `487–609 KiB`, `159` GLBs `51.34 MiB`, max `699 KiB`, `37` hair + `15` beard `.mhclo` untouched) → `src/infrastructure/character/avatar/{avatar-creator-shader-canvas,avatar-creator-shader-hair}.ts` (`SOLAVIS-05` `alpha-hash`, `DoubleSide`, `outlineExcluded: true`, zero edits to `solavis-engine/**`) → `public/assets/avatars/thumbs/{hair/{short,long,ponytail-tech},beard/beard-full,portraits/{mira-kell,oren-vask}}.webp` → Character Editor & Library UI.

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors / variants | Alle 3 Master-Varianten (`masculine`, `feminine`, `neutral`) sowie 11 CC-08A Hair-Card-GLBs bleiben innerhalb der Budgets und behalten 55 Bones / 217 Shape Keys / 52 ARKit / 0 frontal scalp-cap verts. | `cc-05c`, `cc-06`, `cc-07`, `cc-08a` self-tests prüfen alle 45/45 Hair-Scalp-Caps (Ruhe + `33/67`-Mix), `alphaMode=MASK`, `alphaCutoff=0.42`, `doubleSided=true`, normal/ORM/AO, `sd_face_preset_*` und `leftEye`/`rightEye` + `gazeMode='bones'`. | pass |
| Invalid / missing | Fehlender Blender-Studio-CC0-Bundle-Cache, Symlinks oder fehlender Hair-Card-Atlas dürfen keine stillen Platzhalter/unprojizierten VRMs erzeugen; unzulässige `--only ""` schlägt laut fehl. | `stylized_base_transfer.py` prüft `is_symlink()`/`is_file()` fail-closed, `hair_card_builder.py` prüft `is_symlink()`/`is_relative_to()`/`is_file()` fail-closed, `render-trait-thumbnails.py` lehnt leeres `--only ""` ab. | pass |
| Two consumers / modes | Hair-Cards funktionieren sowohl auf heller Haut (`#E0AF92`) als auch violetter Fantasy-Haut (`#7B5EA7`) ohne Kopfhaut-Löcher, ohne Sports-Bra-Clipping und ohne Regression in LiveAct oder MToon/Soft-Toon. | `e2e/cc-08a-hair-cards-stylized-base.spec.ts` + 8/8 Charakter-Regressions-E2E (`cc-01`, `ce-02`, `cc-06` `51.4 FPS` / `33` draw calls, `cc-07`, `cc-07b`, `liveact-face-setup-e2e` 3/3) grün bei `0` Console-/HTTP-/Page-Errors. | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| test: false-pass `eyeBoneCheck` | medium | `cc-08a-stylized-base-and-hair-cards.self-test.mjs` | `pack.json` enthält kein `eyeBoneCheck`; `?? 0` ließ die Assertion immer bestehen. | done: prüft direkt `leftEye`/`rightEye` GLB-Nodes und `pack.gazeMode === 'bones'`. |
| math: inverted `_smoothstep` | medium | `stylized_base_transfer.py:253` | `edge0 > edge1` führte zu harter Stufe statt weicher Nasenloch-Dämpfung. | done: durch `1.0 - _smoothstep(ny - 0.012, ny + 0.002, co.y)` ersetzt. |
| cache: silent skip/fallback | medium | `stylized_base_transfer.py`, `hair_card_builder.py` | Fehlender Cache erzeugte stilles Überspringen bzw. untexturierte Materialien. | done: fail-closed `FileNotFoundError` + Symlink-/Pfad-Containment-Prüfungen ergänzt. |
| visual: `ponytail-tech` blunt card root | medium | `hair_card_builder.py` | `V=0.99` flache Kartenwurzel lag auf offener Stirn-/Schläfenkante. | done: `v_start=0.14, v_end=0.99` + glatte kontinuierliche Kosinus-Haarlinie. |

## Skip reason
n/a

## Notes
- 100 % `CC0-1.0` / `0` Meshy-Credits / `uncleared=0` (`907` Assets, `cleared=488`). Kein rohes `.blend`/`.zip` committet.
- Null Änderungen unter `src/infrastructure/solavis-engine/**`, `src/app/world/atlas/**`, `src/infrastructure/world/**`, `src-tauri/**` oder `.github/workflows/**`.
- Verifiziert: `npm run test-gate` PASS, `stack-migration-prep-check` PASS, 4/4 Avatar-Self-Tests PASS, 8/8 Playwright-E2E-Checks PASS.
