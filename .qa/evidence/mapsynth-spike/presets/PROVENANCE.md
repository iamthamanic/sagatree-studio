# Custom MapSynth Presets — Provenance

Die Dateien in diesem Ordner sind abgeleitete Text-Presets für den Spike zu Issue #1522 (`xirtus/Mapsynth`, Commit `8b407c5f54c63415d3c180255ff3d35b8b10f9b9`, Lizenz `MPL-2.0`).

| Datei | Basis-Preset (Upstream) | Änderungen |
| --- | --- | --- |
| `dark_rock_wet.preset` | `presets/dark_rock.preset` | Seed `19`, abgedunkelte Basalt-/Schiefer-Albedos (`rock0..2`, `chip0..1`), erhöhte Fugenfeuchte (`stain_w 28.0`), abgesenkte Roughness-Kalibrierkurve (`0.14–0.70`) |
| `forest_floor_wet_worn.preset` | `presets/leaves_forest_ground.preset` | Seed `23`, dunklere Erde/Laubfarben (`soil`, `soil_damp`, `fall`), erhöhte `crumb`-/`twig`-Dichte, abgesenkte Roughness-Kalibrierkurve (`0.22–0.80`; obere Eingangs-Stützstellen `0.900000..0.900002` unverändert aus Upstream-Fit übernommen) |

> Hinweis: Upstream-`name` und `scan` entsprechen dem Ausgabedateinamen von `mapsynth preset <file>`.
