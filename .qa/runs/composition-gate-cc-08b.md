# Composition Gate — cc-08b

- HEAD_SHA: pending-commit
- BASE_SHA: 417ef3c0bb66109cc9e9c4fc17de889a70793b13
- Date: 2026-12-29
- Verdict: CLEAR
- Acceptance tier: runtime-verified (isolated Node/SQLite host + headless Chromium Playwright E2E + fail-closed visual screenshot QA)
- Deferred integration: None for CC-08B scope (CC-08C horns separation, ear morph placement, vertex-anchored piercing studio, and fit-range disarm follow sequentially)

## Event
CC-08B trennt Muskel-Sichtbarkeit / Hautrelief (`0–100 %`) über 9 vollständig unabhängige Körperregionen (`shoulder` ≠ `upperArm` + eigenes `glute`-Channel) vom 3D-Muskelvolumen, behebt das Sport-BH-Clipping bei gleichzeitig gestapelten Extrem-Brustmorphs (`chest=114 cm + bustSize=110 cm + bustHeight=29 cm + chestMuscle=112 cm`) und übersetzt das komplette Body- & Face-Accordion lückenlos in DE & EN.

## Hop chain
`scripts/blender/anatomy_muscle_sculpt.py` + `scripts/blender/prepare-master-textures.py` + `scripts/blender/build-master-avatar.py` (18 opake Muskel-Maps: `mask-a/b/c.png` RGB 512×512 + `mask-back.png` Compat-Mirror, `[0.31, 0.45]` Deltoid/Bizeps-Übergang) + `scripts/blender/underwear_3d_builder.py` (`_build_torso_polys()` mit exakten Arm-/Hand-Knochennamen & `any(vi in torso_v)`, zero blind-spot fail-closed assert, `min_clearance=8.5 mm`, `z_band=(0.64h, 0.84h)` nur auf aktiven Shape-Key-Deltas → `stacked_min=8.49 mm` fem / `8.44 mm` neutral) → `public/assets/avatars/species/*.vrm` (`8.18 / 8.84 / 8.85 MiB <= 10 MiB`, `217` shape keys, `55` bones, `0.00 mm` eye-bone error) → `src/domains/character/avatar/{creator-style-catalog,creator-style-contract,index}.ts` (`validateMuscleVisibility`, clamped `0..1`, prototype-safe) → `src/infrastructure/character/avatar/{avatar-creator-shader-muscle,avatar-creator-shader-runtime}.ts` (9 unabhängige Kanäle ohne `Math.max/min`-Sperre, `×100` `cacheKey`-Quantisierung) → `src/app/character/avatar/{AvatarMuscleVisibilityControls,AvatarMorphEditorPanels,MorphSliderField}.tsx` + `morph-i18n-keys.ts` (`4,034` DE/EN-Keys, `105` SVG-Icons) → `src/app/character/edit/CharacterEditor.tsx` (`979 <= 981` LOC).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors / variants | Alle 3 Master-VRMs (`masculine`, `feminine`, `neutral`) halten `<= 10 MiB`, `217` Shape Keys, `55` Bones, `0.00 mm` Eye-Bone-Error und getrennte `shoulder`/`upperArm`/`glute`-Masken (`ratio < 0.25`). | `cc-07`, `cc-08a`, `cc-08b` Self-Tests prüfen alle 3 VRMs + 18 Muskel-Maps (`ratio=0.1522 / 0.1184 / 0.1458`). | pass |
| Invalid / missing | `validateMuscleVisibility` lehnt `null`, Arrays, Non-Plain-Prototypes, `NaN`/`±Infinity`, Strings, Booleans & `__proto__` ab; Blender fail-closed Assert entfernt `-0.045`-Blind-Spot; `commit()`-No-Op-Guard verhindert Überschreiben gemischter Overrides beim Blur. | `cc-08b` Self-Test (`5/5`) + `e2e/cc-08b-muscle-visibility-bra-i18n.spec.ts` (Blur-Test auf gemischtem Master behält `shoulder=100`, `upperArm=0`). | pass |
| Two consumers / modes | Gestapelte Extrem-Brustmorphs (Mira), unabhängige Muskel-Sichtbarkeit global `100 %` vs `abs/chest=0 %` (Oren), 100 % EN-Locale ohne Umlaute/deutsche Strings in DOM & ARIA. | `cc-07`, `cc-08a`, `cc-08b` Playwright E2E **`3/3` grün** (`0` Console-/Page-Errors), alle Screenshots visuell per `read_file` abgenommen (`0 px` BH-Durchdringung in `mira-extreme-bust-34.png`). | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| bra: negative blind spot | high | `underwear_3d_builder.py` | Untere Schranke `-0.045` schloss tiefere Clipping-Treffer aus Assert aus. | done: Blind-Spot entfernt, `_build_torso_polys` hält lateralen 1-Ring im BVH. |
| bra: lateral 3/4 sliver | high | `underwear_3d_builder.py` | `4.8 mm` Vertex-Clearance ließ eine niedrigpoly-Quad-Kante knapp über die stark gekrümmte Brustseite spannen. | done: `min_clearance=8.5 mm`, `z_band=(0.64h, 0.84h)` (`stacked_min=8.49 mm`), visuell bestätigt `0 px`. |
| ui: master blur wipe | high | `AvatarMuscleVisibilityControls.tsx` | `commit()` rief `onChangePct` auch bei unverändertem Wert auf. | done: No-Op-Guard `if (clamped === safePct) return;`. |
| i18n: dynamic template keys | medium | `AvatarMorphEditorPanels.tsx` | `i18n-02-parity-drift-check` erkennt dynamische Template-Keys als ungenutzt. | done: statisches Literal-Map-Modul `morph-i18n-keys.ts` (`4,034` Keys, `0` ungenutzt). |
| loc: `CharacterEditor` 984 | medium | `CharacterEditor.tsx` | 3 neue Zeilen überschritten `loc-ratchet` `981`. | done: auf `979 <= 981` LOC konsolidiert; `AvatarMorphEditorPanels` auf `768 <= 800`. |
