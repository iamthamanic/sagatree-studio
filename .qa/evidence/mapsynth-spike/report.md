# MapSynth Spike-Bericht — Issue #1522 (Terra Cona Nahzoom)

> **Status:** Spike abgeschlossen — **KEIN MERGE ohne explizite Freigabe von Ben.**
> Alle Daten stammen aus reproduzierbaren Läufen mit [`scripts/mapsynth-spike.mjs`](../../../scripts/mapsynth-spike.mjs); Rohdaten liegen in [`metrics.json`](metrics.json).

## 1. Reproduzierbarkeit & Testumgebung

| Parameter | Wert |
| --- | --- |
| Basis-Commit (`origin/main`) | `2eab508c17115cdfa34ecfaa3f0a2cf8caeb7feb` |
| Worktree / Branch | `sagatree-wt-mapsynth-1522` / `spike/mapsynth-texture-workshop-1522` |
| MapSynth-Quelle | `https://github.com/xirtus/Mapsynth` @ `8b407c5f54c63415d3c180255ff3d35b8b10f9b9` |
| MapSynth-Lizenzprüfung | `MPL-2.0`; `EXHIBIT_B_MATCH=0` in `src/`, `Cargo.toml`, `README.md` (vollständiger `Cargo.lock`/Repo-Scan vor Phase 2 erforderlich) |
| Rust-Toolchain | `rustc 1.101.0 (4fe83d837 2026-12-22)` (Cargo-Build: `18,54 s` Release) |
| MapSynth-Binary | `target/release/mapsynth` — `2,4 MiB` (`2,5 MB` dezimal), `120` eingebaute Presets, Standard-CPU-Build ohne `wgpu` |
| WebP-Encoder | `cwebp` (`-q 82` Albedo, `-q 88` Normal, `-q 82` Roughness, `-q 85` Displacement; analog `public/assets/atlas/pbr/PROVENANCE.md`) |
| Poly-Haven-Referenzen (CC0-1.0) | `cobblestone_floor_04`, `rock_face`, `forest_leaves_02` (`1k` & `2k`, 4 Kanäle: `Diffuse`, `nor_gl`, `Rough`, `Displacement`) |
| 3D-Renderer | Solavis Engine (`src/infrastructure/solavis-engine/index.ts`, Three.js `0.186.1`, `createSolavisNeutralStudioIbl`, `SolavisFrameTelemetry`), Viewport `1024×768`, `3×3`-Tiling, Streiflicht, `normalScale = 1,15` |
| Mess-Rahmen (`benchFrames`) | `16` Frames für `Heute` / `PH 1k` / `MS 1k`; `12` Frames für `PH 2k` / `MS 512` / `MS 2k` / Varianten (nach `3` Warmup-Frames mit `gl.readPixels`-Sync) |
| WebGL-Treiber (Headless Chromium) | `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)` |

### Reproduktionsbefehl
```bash
node scripts/mapsynth-spike.mjs \
  --mapsynth-bin "$SCRATCH/mapsynth-src/target/release/mapsynth" \
  --polyhaven-dir "$SCRATCH/polyhaven-refs" \
  --out .qa/evidence/mapsynth-spike \
  --scratch "$SCRATCH/work"
```

## 2. Vergleich der 3 Referenz-Materialien

### 2.1 Dateigröße & Generierungszeit (pro Material-Set)

| Material | Heute (`512px`, 3 WebP) | Poly Haven `1k` Raw (4) | Poly Haven `1k` WebP (4) | Poly Haven `2k` WebP (4) | MapSynth `512px` WebP (4) | MapSynth `1k` WebP (4) | MapSynth `2k` WebP (4) | MapSynth Bake `512 / 1k / 2k` |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Kopfsteinpflaster** (`cobblestone_square` vs `cobblestone_floor_04`) | `185 KiB` | `1.907 KiB` | `675 KiB` | `2.584 KiB` | `160 KiB` | **`484 KiB`** (`-28 %` vs PH 1k) | `1.209 KiB` | `213 / 804 / 3.680 ms` |
| **Dunkler Fels** (`dark_rock` vs `rock_face`) | `126 KiB` | `2.345 KiB` | `526 KiB` | `1.785 KiB` | `106 KiB` | **`307 KiB`** (`-42 %` vs PH 1k) | `858 KiB` | `189 / 602 / 2.495 ms` |
| **Waldboden** (`leaves_forest_ground` vs `forest_leaves_02`) | `273 KiB` | `1.291 KiB` | `1.146 KiB` | `4.355 KiB` | `244 KiB` | **`811 KiB`** (`-29 %` vs PH 1k) | `2.418 KiB` | `116 / 390 / 1.286 ms` |

**Parameter-Varianten (`1024px`, 4 WebP, reine Text-`.preset`-Dateien unter [`presets/`](presets/), Details in [`presets/PROVENANCE.md`](presets/PROVENANCE.md)):**

| Variante | Basis-Preset | Zweck (Issue #1522) | Bake `1k` | WebP `1k` |
| --- | --- | --- | ---: | ---: |
| `dark_rock_wet` | `dark_rock` | Demo „schwarzer nasser Stein“ | `902 ms` | `326 KiB` |
| `forest_floor_wet_worn` | `leaves_forest_ground` | Demo „Waldboden nass & abgenutzt“ | `461 ms` | `985 KiB` |

Hinweis zu `_disp`: MapSynth schreibt `_disp` als 16-Bit-Graustufen-PNG (`1,69–1,78 MiB` @1k: `cobble` `1,78 MiB`, `rock` `1,69 MiB`, `forest` `1,77 MiB`). WebP unterstützt auch verlustfrei **nur 8 Bit pro Kanal**; `cwebp -q 85` reduziert auf `35–80 KiB`, quantisiert dabei jedoch auf 256 Höhenstufen. Für 16-Bit-Displacement muss 16-Bit-PNG (oder `RG8`-Packing / EXR) beibehalten werden.

### 2.2 Kachel-Nahtlosigkeit (Seam RMSE, Skala `0–255`, niedriger = nahtloser)

> Der Edge-Wrap-RMSE (`col 0` vs `col W-1`, `row 0` vs `row H-1`) misst die Differenz benachbarter Pixel über die Kachelgrenze (inkl. natürlicher hochfrequenter Körnung bei Blättern/Fugen). Die Spalte `mapsynth oracle` misst das interne Verhältnis Grenzsprung / mittlere Nachbar-Differenz (`~1,0` = Grenze entspricht dem Inneren). Fett markiert sind nur echte Achs-Minima innerhalb desselben Materials.

| Material | Quelle | Albedo RMSE (X/Y) | Normal RMSE (X/Y) | Rough RMSE (X/Y) | Disp RMSE (X/Y) | MapSynth `oracle` (Albedo / Height / H-N-Übereinstimmung) |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| **Pflaster** | Heute `512` | `15,66 / 14,57` | `14,70 / 14,33` | `13,13 / 13,75` | — | — |
| | Poly Haven `1k` | `14,21 / 13,84` | `16,77 / 14,27` | **`12,03`** `/ 13,88` | **`4,89`** `/ 3,35` | — |
| | MapSynth `1k` | **`9,83 / 6,99`** | **`11,27 / 8,69`** | `15,98 /` **`1,81`** | `8,30 /` **`3,15`** | `1,51/0,73` / `1,09/0,41` / `1,000` |
| **Fels** | Heute `512` | `5,60 /` **`5,53`** | `12,84 / 14,21` | `0,77 /` **`0,59`** | — | — |
| | Poly Haven `1k` | `6,17 / 5,89` | `13,20 / 14,50` | **`0,67`** `/ 0,65` | **`2,56 / 2,68`** | — |
| | MapSynth `1k` | **`5,51`** `/ 5,94` | **`12,16 / 12,46`** | `6,94 / 6,51` | `3,49 / 4,29` | `1,15/1,38` / `1,10/1,45` / `1,000` |
| **Waldboden** | Heute `512` | **`25,68`** `/ 26,09` | **`25,82`** `/ 29,00` | `8,23 / 9,48` | — | — |
| | Poly Haven `1k` | `26,51 / 26,17` | `29,49 / 34,12` | `7,80 / 9,34` | **`3,79 / 3,92`** | — |
| | MapSynth `1k` | `27,10 /` **`19,94`** | `26,10 /` **`26,15`** | **`5,87 / 3,91`** | `5,58 / 6,69` | `1,80/1,02` / `1,01/1,21` / `1,000` |
| Variante | `dark_rock_wet` | `3,24 / 2,28` | `11,29 / 9,58` | `10,21 / 7,29` | `3,99 / 3,39` | — *(nicht ausgeführt)* |
| Variante | `forest_floor_wet_worn` | `12,42 / 12,69` | `26,87 / 23,88` | `26,45 / 26,61` | `7,21 / 5,91` | — *(nicht ausgeführt)* |

*(Korrektur aus Adversarial Review: Alle Varianten-RMSE-Werte wurden direkt gegen `metrics.json` abgeglichen; `forest_floor_wet_worn` zeigt in `rough` einen höheren Grenz-RMSE von `26,45 / 26,61`, bedingt durch die steilere Roughness-Kalibrierkurve.)*

### 2.3 Solavis-Performance & GPU-Speicher (`1024×768`, Headless SwiftShader, `gl.readPixels`-Sync)

| Stufe | Maps / Tris | VRAM (RGBA8 + Mips `4/3×`) | Upload-Zeit (Min–Max) | FPS (Pflaster / Fels / Wald) | Frame-Zeit Ø (ms) |
| --- | --- | ---: | ---: | ---: | ---: |
| Heute `512px` | `3 Maps` / `8.192` | **`4,00 MiB`** | `306–401 ms` | `14,8 / 11,3 / 13,8` | `67,4 / 88,7 / 72,5` |
| MapSynth `512px` | `4 Maps` / `51.200` | `5,33 MiB` | `404–444 ms` | `6,4 / 7,7 / 7,3` | `157,3 / 130,1 / 137,5` |
| Poly Haven `1k` | `4 Maps` / `51.200` | `21,33 MiB` | `419–505 ms` | `6,9 / 7,2 / 7,1` | `145,4 / 138,3 / 140,5` |
| MapSynth `1k` | `4 Maps` / `51.200` | `21,33 MiB` | `400–442 ms` | `7,1 / 8,7 / 4,7` | `141,6 / 114,6 / 213,7` |
| Poly Haven `2k` | `4 Maps` / `51.200` | `85,33 MiB` | `530–821 ms` | `7,0 / 9,7 / 8,4` | `143,7 / 103,5 / 118,9` |
| MapSynth `2k` | `4 Maps` / `51.200` | `85,33 MiB` | `528–790 ms` | `6,7 / 7,1 / 5,4` | `149,2 / 140,0 / 184,7` |
| Variante `dark_rock_wet` `1k` | `4 Maps` / `51.200` | `21,33 MiB` | `484 ms` | `5,6` | `178,3` |
| Variante `forest_floor_wet_worn` `1k` | `4 Maps` / `51.200` | `21,33 MiB` | `549 ms` | `5,2` | `194,0` |

**Zentrale Mess-Erkenntnis:**
1. Die FPS-Halbierung gegenüber `Heute (512px)` in SwiftShader entsteht primär durch die **6,25× höhere Vertex-Last** (`8.192` → `51.200` Dreiecke für `displacementMap`), **nicht** durch die Texturauflösung (`512px`, `1k` und `2k` liegen bei identischer `51.200`-Tri-Geometrie alle im Band `4,7–9,7 FPS`).
2. **Skalierungs-Engpässe** sind **Download-Größe** und **GPU-VRAM**: `1024px` (4 Maps) benötigt **5,33×** mehr VRAM als `512px` (3 Maps); `2048px` (4 Maps) **21,33×**. Ein **Lazy-Load-Tier** (`512px` Basis + `1024px` nur im Nahzoom, `2k` optional nur auf `high`) ist deshalb Pflicht.
3. Hardware-GPUs rendern diese Szenen schneller als SwiftShader-CPU; die relativen VRAM- und Upload-Faktoren gelten auf allen Geräten.

*(Hinweis `decodeMs`: Der erste `today`-Wert bei `cobble` lag als Chromium-Cold-Start-Ausreißer bei `1.076,4 ms`; alle übrigen Messungen lagen bei `3,5–9,5 ms` (Basis-Materialien) bzw. `9,1–11,3 ms` (Varianten).)*

## 3. Visuelle Auswertung (Side-by-Side via `read_file` geprüft)

| Vergleich | Datei | Beobachtungen |
| --- | --- | --- |
| Kopfsteinpflaster | [`comparisons/cobble-comparison.png`](comparisons/cobble-comparison.png) | `cobblestone_square` zeigt abgegrenzte Steinfasen, Farbvariation und dunkle Fugen ohne sichtbare Kachelgrenzen (`484 KiB` vs `675 KiB` PH 1k). **Befund:** Das anfangs getestete Auto-Fit-Preset `cobblestone_floor_01` kollabierte zu flachem Braun (`20 KiB` Albedo, keine erkennbaren Steine); `cobblestone_large_01` und `mossy_cobblestone` zeigten fleckige Putz-/Sand-Überdeckungen. |
| Dunkler Fels | [`comparisons/rock-comparison.png`](comparisons/rock-comparison.png) | `dark_rock` erzeugt dunkles Bruchgestein mit sichtbaren Risskanten (`307 KiB`). Im `3×3`-Streiflicht wirkt das Block-/Rissmuster regelmäßiger als beim organischen Poly-Haven-Scan `rock_face`. |
| Waldboden | [`comparisons/forest-comparison.png`](comparisons/forest-comparison.png) | `leaves_forest_ground` zeigt abgegrenzte Blätter und Äste (`811 KiB`). Bei `3×3`-Wiederholung fällt weniger Farbfleck-Wiederholung auf als beim aktuellen Poly-Haven-Scan `forest_leaves_02`. |
| Parameter-Varianten | [`comparisons/parameter-variants.png`](comparisons/parameter-variants.png) | `dark_rock_wet` erzeugt nassen, dunklen Schiefer/Basalt (`326 KiB`, Albedo-Seam `3,24 / 2,28`). `forest_floor_wet_worn` liest sich als feuchtes, dunkles Laubbett (`985 KiB`); sehr nah sind vereinzelte violette Mikro-Punkte in dunklen Schattenbereichen sichtbar (Palette im Produktiv-Preset nachjustieren). |
| 2×2-Wrap-Check | [`comparisons/seams-wrap2x2.png`](comparisons/seams-wrap2x2.png) | Keine sichtbaren Helligkeits- oder Kanten-Nähte bei `cobblestone_square`, `dark_rock` und `leaves_forest_ground` im `20°`-Streiflicht. |
| Response Cards | [`comparisons/response-cards.png`](comparisons/response-cards.png) | `mapsynth::cards::apply` (`dry`, `damp`, `puddles`, `worn`, `mossy`, `old+wet`) ändert Fugen-Abdunklung, Pfützen in Mulden und Moos in Schattenfugen deterministisch — im Upstream-CLI jedoch nur als Kontaktbogen (`cards`), nicht als Einzel-Map-Export mit `--wet/--wear/--moss`. |

## 4. Fazit & Empfehlung (Go / No-Go)

- **Empfehlung: BEDINGTES GO (Phase 1: Offline-CLI-Werkstatt mit kuratierter Preset-Allowlist).**
- **Gründe für GO:**
  - `2,4 MiB` CPU-Binary, `< 1 s` Bake-Zeit pro `1024px`-Material, `28–42 %` kleinere WebP-Sets als Poly Haven `1k`, deterministisch reproduzierbar (`seed` + `.preset`) und direkte Parameter-Varianten (`dark_rock_wet` für „schwarzer nasser Stein“).
  - `MPL-2.0` ohne Exhibit B in den geprüften Quell-/Build-Dateien; externe CLI-Ausführung ohne Code-Kopplung in den Browser.
- **Pflicht-Guardrails für eine Umsetzung:**
  1. **Kuratierte Preset-Allowlist + automatisches Variance-Gate** (fängt kollabierte Auto-Fit-Presets wie `cobblestone_floor_01` ab).
  2. **Kein ungefiltertes `displacementMap` auf High-Poly-Terrain:** Nahzoom-Detailgrad zuerst über `1024px` Albedo/Normal/Roughness (`3` Maps = `16 MiB` VRAM) nachladen statt `51.200`-Tri-Vertex-Displacement.
  3. **Kein Live-MapSynth im Browser:** Rust-Simulation bleibt Offline-/Host-Sidecar-CLI (Details: [`docs/architecture/texture-workshop-mapsynth.md`](../../../docs/architecture/texture-workshop-mapsynth.md)).
  4. **Blocker vor Merge:** Ben gibt Bilder, Lizenz-Klassifikation (`mapsynth-generated-pbr`) und Phasenplan frei.
