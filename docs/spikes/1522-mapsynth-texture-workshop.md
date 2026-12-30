# Spike #1522: MapSynth als flexible Textur-Werkstatt (Terra Cona Vergleich & Architektur)

- **Issue:** [#1522](https://github.com/iamthamanic/sagatree-studio/issues/1522)
- **Datum:** 2026-12-30
- **Branch:** `spike/1522-mapsynth-texture-workshop`
- **MapSynth (extern, nicht gevendort):** [xirtus/Mapsynth](https://github.com/xirtus/Mapsynth) · Lizenz `MPL-2.0` · Gepinnter Commit `8b407c5f54c63415d3c180255ff3d35b8b10f9b9` (2026-12-27) · CPU-only Release-Build (`cargo build --release --bin mapsynth`, ohne `gpu`-Feature)
- **KTX2-Encoder:** Khronos `toktx` v4.4.2 (`--t2 --encode uastc --uastc_quality 2 --uastc_rdo_l 1.5 --zcmp 18 --genmipmap`)
- **Status:** Spike-PR zur Prüfung durch Ben — **kein Merge ohne Freigabe von Ben**.

---

## 1. Kurzfazit

1. **MapSynth läuft extern und CPU-only.** Die vorab gebackenen Karten (Farbe, Normalen, Rauheit) werden über eine optionale Spike-Umschaltung in Terra Cona geladen. Ohne diese Umschaltung bleibt der heutige Stand aktiv.
2. **KTX2 spart geschätzten GPU-Speicher, vergrößert aber den Download.** UASTC benötigt bei BC7/ASTC etwa 1 Byte pro Pixel, dekodiertes WebP als RGBA8 4 Byte. Ein 1k-KTX2-Set aus drei Materialien braucht geschätzt genauso viel Speicher wie das heutige 512-px-WebP-Set (12 MiB).
3. **MapSynth-WebP-Dateien sind kleiner als die Poly-Haven-Scans:** bei 1k 1,58 MB gegenüber 2,33 MB (32 % kleiner), bei 2k 4,48 MB gegenüber 8,85 MB (49 % kleiner).
4. **Schwarzer Stein:** `scripts/texture-workshop/recolor_black_stone.py` verändert die Luminanz über eine S-Kurve. Bei 1k sinkt der mittlere sRGB-Wert von 0,283 auf 0,177; die Standardabweichung steigt von 0,090 auf 0,098.
5. **Pflaster-Preset:** Am gepinnten Commit `8b407c5f54c63415d3c180255ff3d35b8b10f9b9` degeneriert `cobblestone_floor_01` zu einer flachen Fläche. Deshalb verwendet Pflaster das Preset `cobblestone_square` (Seed 7). Fels nutzt `rock_face`, Waldboden `forest_floor`, jeweils Seed 7.

## 2. Vergleichstabelle: A (Heute) vs. B (Poly Haven Hi-Res) vs. C (MapSynth) × 1k/2k × WebP/KTX2

> **Ausschließlich Richtwerte.** Linux-Box mit Software-WebGL (ANGLE / SwiftShader, etwa 1 FPS). Pro Kameraposition wurden **2 Warmup-Frames und 8 Mess-Frames** erfasst, Qualität `high`. Ein Lauf mit 20 Warmup- und 60 Mess-Frames dauerte auf der Box bereits für Variante A allein etwa 11 Minuten und wurde deshalb nicht für alle 13 Varianten durchgeführt. Die verbindliche Messung macht Ben auf dem **Mac M4 Pro** (Abschnitt 5).

A, B und C umfassen drei Materialien (Pflaster, Fels, Waldboden) mit je drei Karten. Die Frame-Werte sind die Mediane der jeweiligen Perzentilwerte über die Kamerapositionen.

| Variante | Auflösung | Format | Dateigröße | Geschätzter GPU-Speicher (inkl. Mipmaps) | pbrReady (perf ms) | pbrReady (ab Navigation, ms) | Frame p50 (ms) | Frame p95 (ms) |
| :--- | :---: | :---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **A: Heute (Poly Haven)** | 512 px | WebP | 598 KB | 12,00 MiB | 7 499 | 12 956 | 916,5 | 1 633,3 |
| **B: Poly Haven** | 1k | WebP | 2 326 KB | 48,00 MiB | 8 521 | 15 892 | 833,4 | 950,0 |
| **B: Poly Haven** | 1k | KTX2 (UASTC) | 9 192 KB | 12,00 MiB | 14 738 | 18 963 | 866,7 | 1 700,0 |
| **C: MapSynth** | 1k | WebP | 1 581 KB | 48,00 MiB | 8 117 | 14 442 | 916,7 | 1 033,2 |
| **C: MapSynth** | 1k | KTX2 (UASTC) | 7 335 KB | 12,00 MiB | 15 992 | 20 446 | 900,0 | 1 149,9 |
| **B: Poly Haven** | 2k | WebP | 8 847 KB | 192,00 MiB | 7 343 | 14 940 | 899,9 | 966,6 |
| **B: Poly Haven** | 2k | KTX2 (UASTC) | 36 122 KB | 48,00 MiB | 16 292 | 20 168 | 916,7 | 1 200,0 |
| **C: MapSynth** | 2k | WebP | 4 481 KB | 192,00 MiB | 7 599 | 15 473 | 1 116,6 | 1 566,6 |
| **C: MapSynth** | 2k | KTX2 (UASTC) | 24 189 KB | 48,00 MiB | 20 308 | 20 337 | 1 000,0 | 1 366,6 |

### C+: Schwarzer Stein (nur Richtwerte)

Die Dateigröße und der Speicher von C+ beziehen sich nur auf das eine umgefärbte Felsmaterial. In Terra Cona lädt diese Variante zusätzlich das MapSynth-Pflaster und den MapSynth-Waldboden; gemessen werden nur die beiden Fels-Kameras.

| Variante | Auflösung | Format | Dateigröße | Geschätzter GPU-Speicher (inkl. Mipmaps) | pbrReady (perf ms) | pbrReady (ab Navigation, ms) | Frame p50 (ms) | Frame p95 (ms) |
| :--- | :---: | :---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **C+: Schwarzer Stein** | 1k | WebP | 543 KB | 16,00 MiB | 7 759 | 14 209 | 866,7 | 933,3 |
| **C+: Schwarzer Stein** | 1k | KTX2 (UASTC) | 2 117 KB | 4,00 MiB | 15 028 | 19 231 | 866,6 | 916,6 |
| **C+: Schwarzer Stein** | 2k | WebP | 1 473 KB | 64,00 MiB | 7 815 | 15 710 | 883,3 | 1 016,6 |
| **C+: Schwarzer Stein** | 2k | KTX2 (UASTC) | 7 166 KB | 16,00 MiB | 16 446 | 20 505 | 883,4 | 1 049,9 |

Im Box-Lauf dauerte das Laden bis `pbrReady` mit KTX2 in allen Paarvergleichen länger als mit WebP. Ob das auf dem Mac ebenfalls gilt, ist offen. Rohdaten: [1522-mapsynth-box-benchmark.json](1522-mapsynth-box-benchmark.json).

*Dateigröße:* 1 KB = 1 000 Byte, 1 MB = 1 000 000 Byte. *GPU-Schätzung:* Breite × Höhe × 3 Karten × Anzahl Materialien × Mipmap-Faktor 4/3 × Bytes/Pixel (4 für WebP als RGBA8, 1 für KTX2 UASTC als BC7 bzw. ASTC 4×4). Unterstützt ein Gerät keine dieser komprimierten Formate, kann der tatsächliche Speicher höher sein.

---

## 3. Terra Cona Screenshots nebeneinander (Qualität `high`, Satelliten-Modus, `setView`)

### Pflaster (Walhaven) – Nahzoom – 1k

![Pflaster (Walhaven) – Nahzoom – 1k](1522-mapsynth-assets/compare-cobble-closeup.webp)

- [Weitere Ansicht: Pflaster (Walhaven) – Nahzoom – 2k](1522-mapsynth-assets/compare-cobble-2k-closeup.webp)

### Pflaster (Walhaven) – Mittlere Kamera – 1k

![Pflaster (Walhaven) – Mittlere Kamera – 1k](1522-mapsynth-assets/compare-cobble-medium.webp)

- [Weitere Ansicht: Pflaster (Walhaven) – Mittlere Kamera – 2k](1522-mapsynth-assets/compare-cobble-2k-medium.webp)

### Fels (Fusai-Vulkan) – Nahzoom – 1k

![Fels (Fusai-Vulkan) – Nahzoom – 1k](1522-mapsynth-assets/compare-rock-closeup.webp)

- [Weitere Ansicht: Fels (Fusai-Vulkan) – Nahzoom – 2k](1522-mapsynth-assets/compare-rock-2k-closeup.webp)

![Fels – Nahzoom – Schwarzer Stein](1522-mapsynth-assets/compare-rock-black-closeup.webp)

### Fels (Fusai-Vulkan) – Mittlere Kamera – 1k

![Fels (Fusai-Vulkan) – Mittlere Kamera – 1k](1522-mapsynth-assets/compare-rock-medium.webp)

- [Weitere Ansicht: Fels (Fusai-Vulkan) – Mittlere Kamera – 2k](1522-mapsynth-assets/compare-rock-2k-medium.webp)

- [Weitere Ansicht: Fels (Fusai-Vulkan) – Mittlere Kamera – Schwarzer Stein](1522-mapsynth-assets/compare-rock-black-medium.webp)

### Waldboden – Nahzoom – 1k

![Waldboden – Nahzoom – 1k](1522-mapsynth-assets/compare-forest-closeup.webp)

- [Weitere Ansicht: Waldboden – Nahzoom – 2k](1522-mapsynth-assets/compare-forest-2k-closeup.webp)

### Waldboden – Mittlere Kamera – 1k

![Waldboden – Mittlere Kamera – 1k](1522-mapsynth-assets/compare-forest-medium.webp)

- [Weitere Ansicht: Waldboden – Mittlere Kamera – 2k](1522-mapsynth-assets/compare-forest-2k-medium.webp)

---

## 4. Nahtprobe (3×3 Kachelung & Wrap-Kanten-Metrik)

Die Nahtprobe vergleicht den mittleren absoluten Pixelunterschied über die Kachelkante (Spalte `-1` vs. `0` bzw. Zeile `-1` vs. `0`) mit dem inneren Nachbargradienten (`ratio <= 1.25` = nahtfrei, `1.25–1.60` = leicht sichtbar, `> 1.60` = Kante messbar):

| Material | A: Heute 512 | B: Poly Haven 1k | C: MapSynth 1k | C+: Schwarzstein 1k | Visuelle Bewertung (3×3) |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Pflaster** | `1.23` (nahtfrei) | `1.41` (leicht) | `1.87` (`cobblestone_square`) | — | MapSynth `cobblestone_square` fällt durch den Messwert auf; Fugen und Wiederholungen sollten vor der Freigabe geprüft werden. |
| **Fels** | `1.62` | `1.53` | `1.91` (`rock_face`) | `1.38` (leicht) | MapSynth `rock_face` und `rock_black_stone` zeigen im 3×3-Raster deutlich weniger offensichtliche Wiederholungsstreifen als der vertikale Poly-Haven-Scan. |
| **Waldboden** | `1.16` (nahtfrei) | `1.14` (nahtfrei) | `1.44` (`forest_floor`) | — | MapSynth `forest_floor` kachelt organisch ohne sichtbares Gitter; wärmerer Herbstlaub-Ton. |

![Nahtprobe Pflaster 3x3](1522-mapsynth-assets/seam-cobble-3x3.webp)
![Nahtprobe Fels 3x3](1522-mapsynth-assets/seam-rock-3x3.webp)
![Nahtprobe Waldboden 3x3](1522-mapsynth-assets/seam-forest-3x3.webp)

---

## 5. Messung auf Bens Mac M4 Pro (Ausführungsbefehl)

Voraussetzungen auf macOS (einmalig):
- Node.js 22 (wie in diesem Projekt) und Git
- Rust/Cargo (`>= 1.95`, z. B. über rustup mit `rustup update stable`) für den externen MapSynth-Build
- Khronos KTX-Software (`brew install ktx-software`, liefert `toktx`)
- Python 3 mit Pillow & NumPy (`python3 -m pip install pillow numpy`, bei extern verwaltetem Python in einer eigenen virtuellen Umgebung und `PYTHON3` darauf setzen)
- Google Chrome oder das Playwright-Chromium (`npx playwright install chromium`)
- Internetzugang beim ersten Lauf, um MapSynth zu klonen und die Poly-Haven-Referenzen zu laden

Direkt im Repo-Root:

```bash
git fetch origin
git checkout spike/1522-mapsynth-texture-workshop
npm ci
npx playwright install chromium
npm run texture-workshop:prepare && npm run texture-workshop:measure
```

Der Messbefehl verwendet standardmäßig **20 Warmup-Frames + 60 Mess-Frames** pro Kameraposition und Qualität `high`. Er startet automatisch einen isolierten lokalen Host + Vite-Server und führt alle 13 Varianten über `window.__sagatreeAtlas.setView` aus. Die Ausgabe nennt am Ende den Ausgabeordner unter dem temporären Verzeichnis des Systems (`sagatree-texture-workshop/measure-…/`), darin:
- `benchmark-results.json` (Rohdaten inkl. `webglRenderer`, `pbrReady`, p50/p95 je Kamera)
- `benchmark-summary.md` (fertige Vergleichstabelle)
- `screenshots/` und `sheets/` (Vergleichsbilder)

Optional nur einzelne Varianten mit festem Ausgabeordner:
```bash
npm run texture-workshop:measure -- --variants A_today_512_webp,C_mapsynth_1k_ktx2,C_blackstone_1k_ktx2 --out /tmp/m4-pro-run
```

---

## 6. Bewusste Ablage-Entscheidung (Git schlank halten)

- **Eingecheckt (`public/assets/atlas/pbr/mapsynth/`, 24 Dateien, ca. 11,5 MB):** Nur die **1k WebP & 1k KTX2** MapSynth-Spike-Sets (`cobble`, `rock`, `forest`, `rock_black_stone`) inkl. `PROVENANCE.md` und eigener Regel `atlas-pbr-mapsynth-first-party` in `docs/licensing/asset-classification-rules.json` (mit `.ktx2` in `extensions`).
- **Nicht eingecheckt (per `npm run texture-workshop:prepare` reproduzierbar nach `$TMPDIR`):** Die **2k-Varianten** (Poly Haven 2k KTX2 allein = 36,1 MB; MapSynth 2k KTX2 = 24,2 MB) sowie Poly Haven 1k. So bleibt das Git-Repo frei von ca. 80 MB kurzlebiger Spike-Binärdateien.

---

## 7. Offene Punkte & Architekturvorschlag „Textur-Werkstatt“

### Offene Punkte aus Issue #1522
- **Mac-Messung und Sichtfreigabe:** Hardware-Messung auf Bens Mac M4 Pro sowie Einzel-Freigabe jeder Textur durch Ben stehen aus. Auf der Box lief nur die verkürzte Software-Messung.
- **Nähte:** Die Nahtprobe stuft MapSynth-Pflaster (1,87) und MapSynth-Fels (1,91) über dem Schwellenwert 1,60 ein; vor produktiver Nutzung korrigieren oder neu erzeugen.
1. **Versteht MapSynth Texteingaben?** **Nein.** Im gepinnten Commit `8b407c5f` existiert kein Natural-Language-Prompt-Interface; das CLI erwartet einen Preset-Namen oder eine Klartext-`.preset`-Datei (`seed`, `wet`, `stone0..2`, `rock0..2`, `soil`, `finish`, …). Bens Entscheidung — ein Agent übersetzt den freien Wunsch in Preset + Parameter + Seed (+ ggf. Kontrast-Umfärbung) und Ben segnet jede Textur einzeln ab — bleibt die vorgesehene Architektur.
2. **Nahzoom-Nachladen (Progressive LOD, noch nicht umgesetzt):** Die heutige 512-px-WebP-Basis (598 KB Disk, 12 MiB VRAM) bleibt sofort beim Weltstart aktiv. Erst wenn die Kamera unter eine Nahzoom-Schwelle taucht (z. B. `span < 120` in `AtlasThreeRuntime`), lädt `AtlasThreePbrMapCache` die **1k-KTX2**-Stufe (ebenfalls 12 MiB VRAM, bei vierfacher Pixelzahl) bzw. optional **2k-KTX2** gezielt für die sichtbare Stadt-/Biom-Region nach und gibt alte GPU-Texturen beim Herauszoomen sauber frei.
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

## 8. Nacharbeit nach QA (PR #1536)

- Der KTX2-Loader liegt jetzt in `src/infrastructure/solavis-engine/ktx2.ts` und wird nur über den Solavis-Barrel genutzt. Beim Teardown des Atlas-Runtimes wird der Renderer abgemeldet und der Loader disposed; ein Loader, der erst nach dem Teardown fertig wird, wird sofort disposed.
- Innenraum-Bodenmaterialien (`getRuntimeSurfaceMaterial`) und die Weltstraßen (`buildTerraConaWorldRoadsGroup`) binden die KTX2-Texturen über `watchSet` neu, sobald sie geladen sind.
- Die Readiness-Timeouts im Messskript werden jetzt als Options-Objekt übergeben.
- Die ungenutzten und teilweise abweichenden `recolorParams` in `config.mjs` wurden entfernt; maßgeblich ist `recolor_black_stone.py`.
- Die MapSynth-Assets stehen in der Lizenz-Inventur auf `owner_pending`, bis Ben jede Textur einzeln freigegeben hat.
