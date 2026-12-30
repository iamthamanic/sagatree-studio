# MapSynth First-Party PBR Textures (Spike #1522)

All WebP and KTX2 files in this directory are **1024×1024 (1k) SagaTree first-party PBR textures** generated offline via the external open-source tool **[MapSynth](https://github.com/xirtus/Mapsynth)** (Rust, `MPL-2.0`). MapSynth itself is **not** vendored into this repository; only its pre-baked 2D image outputs are stored here.

> **Governance (Entscheidung Ben Miehling, 29.12.2026, Issue #1522):**
> - MapSynth-Ausgaben werden als **eigene SagaTree-Assets** geführt (`asset-classification-rules.json` Regel `atlas-pbr-mapsynth-first-party`).
> - **Ben segnet jede Textur einzeln ab**, bevor sie im Produktiv-Atlas aktiviert wird. Dieser Ordner enthält die Spike-Vergleichsassets (1k WebP & 1k KTX2); 2k-Varianten werden reproduzierbar über `npm run texture-workshop:prepare` nach `$TMPDIR` erzeugt, um das Git-Repository schlank zu halten.

## Generator & Build Provenance

| Feld | Wert |
| :--- | :--- |
| **Externes Tool** | `xirtus/Mapsynth` (https://github.com/xirtus/Mapsynth) |
| **Tool-Lizenz** | `MPL-2.0` (nur externes Build-Werkzeug; Ausgabebilder sind eigene SagaTree-Assets) |
| **Gepinnter Commit** | `8b407c5f54c63415d3c180255ff3d35b8b10f9b9` (2026-12-27) |
| **Build-Modus** | CPU-only (`cargo build --release --bin mapsynth`, Default-Features ohne `gpu`) |
| **WebP-Konvertierung** | Pillow / `cwebp` (`diff`: q=84, `nor`: q=88, `rough`: q=84) |
| **KTX2-Konvertierung** | Khronos `toktx` v4.4.2 (`--t2 --encode uastc --uastc_quality 2 --uastc_rdo_l 1.5 --zcmp 18 --genmipmap`, `srgb` für `diff`, `linear` für `nor`/`rough`) |
| **Normalen-Konvention** | OpenGL (`nor_gl`), passend zu Three.js `normalMap` |

## Asset-Tabelle (1k eingecheckt)

| Präfix | Material | MapSynth-Preset | Engine | Seed | Parameter / Nachbearbeitung | Freigabe-Status |
| :--- | :--- | :--- | :--- | ---: | :--- | :--- |
| `cobble_{diff,nor,rough}.{webp,ktx2}` | Pflaster | `cobblestone_square` | `masonry` | `7` | Standard-Preset (`size_m 1`, `--size 1024`) | Spike — Freigabe durch Ben ausstehend |
| `rock_{diff,nor,rough}.{webp,ktx2}` | Fels | `rock_face` | `rock` | `7` | Standard-Preset (`--size 1024`) | Spike — Freigabe durch Ben ausstehend |
| `forest_{diff,nor,rough}.{webp,ktx2}` | Waldboden | `forest_floor` | `ground` | `7` | Standard-Preset (`--size 1024`) | Spike — Freigabe durch Ben ausstehend |
| `rock_black_stone_{diff,nor,rough}.{webp,ktx2}` | Schwarzer Stein (Basalt/Obsidian) | `rock_face` | `rock` | `7` | Luminanz-erhaltende Kontrast-Umfärbung via `scripts/texture-workshop/recolor_black_stone.py` (`p5..p96` Normalisierung, S-Kurve `k=1.45`, `gamma=1.15`, Linear-Zielbereich `[0.004, 0.085]`, kühler Mineral-Tint `[0.92, 0.96, 1.05]`, 12 % Original-Chroma, Roughness `×0.88`) | Spike — Freigabe durch Ben ausstehend |

## Reproduzierbarkeit

```bash
npm run texture-workshop:prepare -- --sync-repo
```

## Freigabestand in der Lizenz-Inventur

Die Regel `atlas-pbr-mapsynth-first-party` steht in `docs/licensing/asset-classification-rules.json` auf `owner_pending`. Ben hat die einzelnen Texturen noch nicht freigegeben. `cleared` wird erst nach dieser Einzelfreigabe gesetzt.
