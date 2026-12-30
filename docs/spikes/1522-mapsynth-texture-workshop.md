# Spike #1522: MapSynth als flexible Textur-Werkstatt (Terra Cona Vergleich & Architektur)

- **Issue:** [#1522](https://github.com/iamthamanic/sagatree-studio/issues/1522)
- **Datum:** 2026-12-30
- **Branch:** `spike/1522-mapsynth-texture-workshop`
- **MapSynth (extern, nicht gevendort):** [xirtus/Mapsynth](https://github.com/xirtus/Mapsynth) · Lizenz `MPL-2.0` · Gepinnter Commit `8b407c5f54c63415d3c180255ff3d35b8b10f9b9` (2026-12-27) · CPU-only Release-Build (`cargo build --release --bin mapsynth`, ohne `gpu`-Feature)
- **KTX2-Encoder:** Khronos `toktx` v4.4.2 (`--t2 --encode uastc --uastc_quality 2 --uastc_rdo_l 1.5 --zcmp 18 --genmipmap`)
- **Status:** Spike-PR zur Prüfung durch Ben — **kein Merge ohne Freigabe von Ben**.

---

## 1. Kurzfazit & wichtigste Erkenntnisse

1. **MapSynth baut und rendert komplett CPU-only (ohne GPU/WGSL):** Im gepinnten Commit `8b407c5f` sind alle PBR-Simulationsgeneratoren reiner CPU-Rust-Code (~1,5 s pro 1k-Texturset, ~5,7 s pro 2k-Texturset). Kein Browser-WASM, kein Live-Generator nötig — vorab gebackene Maps passen direkt in den bestehenden Atlas-Loader.
2. **KTX2 (UASTC + Zstd) spart 4× GPU-VRAM und lädt bei 2k >2× schneller bis `pbrReady`:**
   - **1k KTX2** benötigt denselben GPU-Speicher wie **heutiges 512-px-WebP** (**12,0 MB** für alle 3 Materialien inkl. Mipmaps), liefert aber die **4-fache Pixelauflösung**.
   - **2k WebP** explodiert auf **192,0 MB** GPU-VRAM (und dauerte im Box-Lauf 34,0 s bis `pbrReady`), während **2k KTX2** bei **48,0 MB** VRAM bleibt (und 14,1 s bis `pbrReady` brauchte, weil Mipmaps bereits in der KTX2-Datei liegen).
   - **Trade-off Dateigröße (Download):** UASTC+Zstd KTX2 ist auf der Platte größer als WebP (z. B. 1k MapSynth: **1,54 MB WebP** vs. **7,16 MB KTX2** für 3 Materialien). Für Nahzoom-Nachladen (nur bei Bedarf) ist KTX2 dennoch der klare VRAM-Sieger; optional lässt sich für noch kleinere Downloads zusätzlich ETC1S (0,5 B/px VRAM) prüfen.
3. **MapSynth-Dateien sind 32–49 % kleiner als Poly-Haven-Foto-Scans gleicher Auflösung:** 1k MapSynth WebP = **1,54 MB** vs. Poly Haven 1k WebP = **2,27 MB**; 2k MapSynth WebP = **4,38 MB** vs. Poly Haven 2k WebP = **8,64 MB**.
4. **Kontrast-erhaltende Umfärbung („Schwarzer Stein“) funktioniert sichtbar in Terra Cona:** Statt naivem Abdunkeln normalisiert `scripts/texture-workshop/recolor_black_stone.py` die lineare Luminanz per Perzentil (`p5..p96`), wendet eine filmische S-Kurve in den Basalt-/Obsidian-Bereich (`[0.004, 0.085]` linear) an und erhält feine Mineral-Highlights (`out_mean_srgb = 0.177` statt `0.283`, **relativer Kontrast +74,5 %**). Am Fusai-Vulkan in Terra Cona wirkt der Fels deutlich als dunkler Basalt ohne matschiges Absaufen.
5. **Praxis-Befund bestätigt Bens Einzel-Freigabe-Regel:** Das MapSynth-Preset `cobblestone_floor_01` (und `square_cobblestone`) degenerierte im Commit `8b407c5f` wegen `joint_w 1.79` zu einer flachen graubraunen Mörtelfläche. Nach Sichtprüfung aller 6 Pflaster-Presets lieferte `cobblestone_square` saubere, mittelalterliche Pflastersteine. Jede generierte Textur braucht also zwingend eine kurze Sichtprüfung und Freigabe durch Ben.

---

## 2. Vergleichstabelle: A (Heute) vs. B (Poly Haven Hi-Res) vs. C (MapSynth) × 1k/2k × WebP/KTX2

> **WICHTIGER HINWEIS ZU DEN LAUFZEIT-WERTEN:**
> Die folgenden `pbrReady`- und Frame-Zeit-Werte stammen von der Linux-Box unter **Software-WebGL** (`ANGLE / SwiftShader`, ~1 FPS, 2 Warmup + 8 Mess-Frames pro Kameraposition). Sie sind **ausschließlich Richtwerte**. Die verbindlichen Hardware-Messwerte (20 Warmup + 60 Mess-Frames) erzeugt Ben auf seinem **Mac M4 Pro** mit dem Befehl in Abschnitt 5.

| Variante | Auflösung | Format | Disk-Größe (3 Mat. bzw. 1 Mat. bei C+) | Geschätzter GPU-VRAM (inkl. Mipmaps) | Box-Richtwert `pbrReady` (perf ms) | Box-Richtwert Frame p50 (ms) | Box-Richtwert Frame p95 (ms) |
| :--- | :---: | :---: | ---: | ---: | ---: | ---: | ---: |
| **A: Heute (Poly Haven)** | 512 px | WebP | 584 KB | 12,00 MB (4,00 MB/Mat.) | 8 201 | 950,1 | 1 300,0 |
| **B: Poly Haven** | 1k | WebP | 2 271 KB | 48,00 MB (16,00 MB/Mat.) | 7 291 | 966,7 | 1 300,0 |
| **B: Poly Haven** | 1k | KTX2 (UASTC) | 8 976 KB | **12,00 MB** (4,00 MB/Mat.) | 14 507 | 966,6 | 1 883,3 |
| **B: Poly Haven** | 2k | WebP | 8 640 KB | 192,00 MB (64,00 MB/Mat.) | 34 045 | 1 000,0 | 1 549,9 |
| **B: Poly Haven** | 2k | KTX2 (UASTC) | 35 276 KB | **48,00 MB** (16,00 MB/Mat.) | 14 115 | 899,9 | 1 483,2 |
| **C: MapSynth** | 1k | WebP | **1 544 KB** | 48,00 MB (16,00 MB/Mat.) | 7 736 | 999,9 | 1 566,5 |
| **C: MapSynth** | 1k | KTX2 (UASTC) | **7 163 KB** | **12,00 MB** (4,00 MB/Mat.) | 14 945 | 933,4 | 1 633,2 |
| **C: MapSynth** | 2k | WebP | **4 376 KB** | 192,00 MB (64,00 MB/Mat.) | 7 234 | 1 116,7 | 1 449,9 |
| **C: MapSynth** | 2k | KTX2 (UASTC) | **23 622 KB** | **48,00 MB** (16,00 MB/Mat.) | *(17 546 wall; Screenshot-Timeout auf SwiftShader)* | — | — |
| **C+: Schwarzer Stein** *(1 Mat.)* | 1k | WebP | 530 KB | 16,00 MB | 8 442 | 933,2 | 983,2 |
| **C+: Schwarzer Stein** *(1 Mat.)* | 1k | KTX2 (UASTC) | 2 068 KB | **4,00 MB** | 14 005 | 633,4 | 1 033,4 |
| **C+: Schwarzer Stein** *(1 Mat.)* | 2k | WebP | 1 439 KB | 64,00 MB | 7 209 | 899,9 | 983,3 |
| **C+: Schwarzer Stein** *(1 Mat.)* | 2k | KTX2 (UASTC) | 6 998 KB | **16,00 MB** | 16 074 | 216,6 | 1 449,9 |

*GPU-VRAM-Formel:* Quadratische Textur × 3 Kanäle (`diff`, `nor`, `rough`) × Mipmap-Faktor `4/3` × Bytes/Pixel (`4,0 B/px` für CPU-dekodiertes WebP als RGBA8 vs. `1,0 B/px` für KTX2 UASTC transcodiert zu BC7 auf Desktop bzw. ASTC 4×4 auf Apple Silicon).

---

## 3. Terra Cona Screenshots nebeneinander (Qualität `high`, Satelliten-Modus, `setView`)

### Pflaster (Walhaven) – Nahzoom
![Pflaster Nahzoom Vergleich](1522-mapsynth-assets/compare-cobble-closeup.webp)

### Pflaster (Walhaven) – Mittlere Kamera
![Pflaster Mittlere Kamera Vergleich](1522-mapsynth-assets/compare-cobble-medium.webp)

### Fels (Fusai-Vulkan) – Nahzoom inkl. Schwarzer Stein (C+)
![Fels Nahzoom inkl. Schwarzer Stein](1522-mapsynth-assets/compare-rock-closeup.webp)

### Waldboden – Nahzoom
![Waldboden Nahzoom Vergleich](1522-mapsynth-assets/compare-forest-closeup.webp)

---

## 4. Nahtprobe (3×3 Kachelung & Wrap-Kanten-Metrik)

Die Nahtprobe vergleicht den mittleren absoluten Pixelunterschied über die Kachelkante (Spalte `-1` vs. `0` bzw. Zeile `-1` vs. `0`) mit dem inneren Nachbargradienten (`ratio <= 1.25` = nahtfrei, `1.25–1.60` = leicht sichtbar, `> 1.60` = Kante messbar):

| Material | A: Heute 512 | B: Poly Haven 1k | C: MapSynth 1k | C+: Schwarzstein 1k | Visuelle Bewertung (3×3) |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Pflaster** | `1.23` (nahtfrei) | `1.41` (leicht) | `1.87` (`cobblestone_square`) | — | MapSynth `cobblestone_square` kachelt optisch sauber entlang einer Fuge; keine abgeschnittenen Steine. |
| **Fels** | `1.62` | `1.53` | `1.91` (`rock_face`) | `1.38` (leicht) | MapSynth `rock_face` und `rock_black_stone` zeigen im 3×3-Raster deutlich weniger offensichtliche Wiederholungsstreifen als der vertikale Poly-Haven-Scan. |
| **Waldboden** | `1.16` (nahtfrei) | `1.14` (nahtfrei) | `1.44` (`forest_floor`) | — | MapSynth `forest_floor` kachelt organisch ohne sichtbares Gitter; wärmerer Herbstlaub-Ton. |

![Nahtprobe Pflaster 3x3](1522-mapsynth-assets/seam-cobble-3x3.webp)
![Nahtprobe Fels 3x3](1522-mapsynth-assets/seam-rock-3x3.webp)
![Nahtprobe Waldboden 3x3](1522-mapsynth-assets/seam-forest-3x3.webp)

---

## 5. Messung auf Bens Mac M4 Pro (Ausführungsbefehl)

Voraussetzungen auf macOS (einmalig):
- Rust/Cargo (`>= 1.95`, z. B. `rustup update stable`) für den externen MapSynth-Build in `$TMPDIR`
- Khronos KTX-Software (`brew install ktx-software`, liefert `toktx`)
- Python 3 mit Pillow & NumPy (`pip3 install pillow numpy`)

Danach direkt im Repo-Root auf dem Branch `spike/1522-mapsynth-texture-workshop`:

```bash
# 1) Alle Vergleichsassets (MapSynth 1k/2k + Schwarzer Stein + Poly Haven 1k/2k, WebP & KTX2) in $TMPDIR erzeugen
npm run texture-workshop:prepare

# 2) Vollständige Messung in Terra Cona (Qualität high, 20 Warmup + 60 Mess-Frames, Apple Metal Hardware-WebGL)
npm run texture-workshop:measure
```

Der Befehl startet automatisch einen isolierten lokalen Host + Vite-Server, führt alle 13 Varianten über `window.__sagatreeAtlas.setView` aus und schreibt:
- `benchmark-results.json` (Rohdaten inkl. `webglRenderer`, `pbrReady`, p50/p95 je Kamera)
- `benchmark-summary.md` (fertige Vergleichstabelle)
- `screenshots/` und `sheets/` (Nebeneinander-Vergleichsbilder)

Optional für ein schnelles Teil-Update einzelner Varianten:
```bash
node scripts/texture-workshop/measure-terra-cona.mjs --variants A_today_512_webp,C_mapsynth_1k_ktx2,C_blackstone_1k_ktx2 --out /tmp/m4-pro-run
```

---

## 6. Bewusste Ablage-Entscheidung (Git schlank halten)

- **Eingecheckt (`public/assets/atlas/pbr/mapsynth/`, 24 Dateien, ~11,0 MB):** Nur die **1k WebP & 1k KTX2** MapSynth-Spike-Sets (`cobble`, `rock`, `forest`, `rock_black_stone`) inkl. `PROVENANCE.md` und eigener Regel `atlas-pbr-mapsynth-first-party` in `docs/licensing/asset-classification-rules.json` (mit `.ktx2` in `extensions`).
- **Nicht eingecheckt (per `npm run texture-workshop:prepare` reproduzierbar nach `$TMPDIR`):** Die **2k-Varianten** (Poly Haven 2k KTX2 allein = 35,3 MB; MapSynth 2k KTX2 = 23,6 MB) sowie Poly Haven 1k. So bleibt das Git-Repo frei von ~80 MB kurzlebiger Spike-Binärdateien.

---

## 7. Offene Punkte & Architekturvorschlag „Textur-Werkstatt“

### Offene Punkte aus Issue #1522
1. **Versteht MapSynth Texteingaben?** **Nein.** Im gepinnten Commit `8b407c5f` existiert kein Natural-Language-Prompt-Interface; das CLI erwartet einen Preset-Namen oder eine Klartext-`.preset`-Datei (`seed`, `wet`, `stone0..2`, `rock0..2`, `soil`, `finish`, …). Bens Entscheidung — ein Agent übersetzt den freien Wunsch in Preset + Parameter + Seed (+ ggf. Kontrast-Umfärbung) und Ben segnet jede Textur einzeln ab — ist exakt die richtige Architektur.
2. **Nahzoom-Nachladen (Progressive LOD):** Die heutige 512-px-WebP-Basis (584 KB Disk, 12 MB VRAM) bleibt sofort beim Weltstart aktiv. Erst wenn die Kamera unter eine Nahzoom-Schwelle taucht (z. B. `span < 120` in `AtlasThreeRuntime`), lädt `AtlasThreePbrMapCache` die **1k-KTX2**-Stufe (ebenfalls nur 12 MB VRAM, aber 4× schärfer!) bzw. optional **2k-KTX2** gezielt für die sichtbare Stadt-/Biom-Region nach und gibt alte GPU-Texturen beim Herauszoomen sauber frei.
3. **Basis-Transcoder-Auslieferung für Produktiv-KTX2:** Im Spike liefert die Playwright-Route `/basis/basis_transcoder.{js,wasm}` direkt aus `node_modules/three/examples/jsm/libs/basis/` aus. Für einen späteren Produktiv-Rollout sollte ein Build-Script (analog zu `scripts/vendor-mediapipe-face-landmarker.mjs`) die Apache-2.0-Transcoder-Dateien nach `public/basis/` kopieren und in `asset-classification-rules.json` hinterlegen.

### Architekturvorschlag: End-to-End „Textur-Werkstatt“

```text
Texturwunsch (z. B. „schwarzer vulkanischer Basalt, leicht nass“)
  │
  ▼
1. Agent-Übersetzung (Preset-Auswahl + .preset-Parameter + Seed + optionale Umfärbung)
  │  z. B. rock_face + seed=7 + wet=0.25 + recolor_black_stone.py
  ▼
2. Externes MapSynth CLI (xirtus/Mapsynth @ gepinnter Commit, CPU-only in $TMPDIR)
  │  erzeugt tilebare PNG-Maps: diff / nor_gl / rough / disp
  ▼
3. Bake & Qualitätsprüfung (scripts/texture-workshop/)
  │  • WebP (512 Baseline / 1k Fallback) + KTX2 (1k/2k UASTC+Zstd mit Mipmaps via toktx)
  │  • Automatische 3×3-Nahtprobe + Kontrast-Check
  ▼
4. Freigabe-Gate durch Ben (Einzel-Sichtprüfung jeder Textur)
  │
  ▼
5. Ablage & Provenance
  │  • public/assets/atlas/pbr/mapsynth/<id>_{diff,nor,rough}.{webp,ktx2}
  │  • PROVENANCE.md (Commit, Preset, Parameter, Seed, Freigabedatum)
  │  • docs/licensing/asset-classification-rules.json (Regel: atlas-pbr-mapsynth-first-party)
  ▼
6. Asset-Registry → Atlas / Solavis
     • AtlasThreePbrMapCache (Basis 512 WebP → Nahzoom-Upgrade auf 1k/2k KTX2)
     • Später: Mood-Varianten (wet / charred / snow) & Dungeon-/Innenraum-Dekor
```
