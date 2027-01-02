# Architektur-Entwurf: Textur-Werkstatt mit MapSynth (#1522)

> **Status:** Entwurf zur Freigabe durch Ben (**KEIN Implementierungs-PR, KEIN Merge**).
> Spike-Belege & Messwerte: [`.qa/evidence/mapsynth-spike/report.md`](../../.qa/evidence/mapsynth-spike/report.md).
> Relevante Bestandskontrakte: [`docs/architecture/atlas-v2-architecture.md`](atlas-v2-architecture.md), [`docs/architecture/host-modular-monolith.md`](host-modular-monolith.md), [`docs/licensing/asset-classification-rules.json`](../licensing/asset-classification-rules.json), [`docs/concepts/adaptive-ui-experience-contract.md`](../concepts/adaptive-ui-experience-contract.md), [`docs/concepts/imagination-first-visualization-contract.md`](../concepts/imagination-first-visualization-contract.md), [`docs/navigation-public-ids.md`](../navigation-public-ids.md).

## 1. Ziel & Nicht-Ziele

- **Ziel:** SagaTree soll kachelbare PBR-Oberflächen (Terrain, Straßen, Felsen, Innenräume, Dungeons, später Mood-Varianten wie *nass/verkohlt/vermoost*) flexibel aus **MapSynth** (`xirtus/Mapsynth`, Rust, `MPL-2.0`) erzeugen und als vorab berechnete WebP-Maps in Solavis/Atlas laden.
- **Explizite Nicht-Ziele:**
  - Kein eigener prozeduraler Textur-Generator (Entscheidung Ben, 29.12.2026).
  - Kein MapSynth-WASM/WGSL-Live-Port im Browser (Solavis nutzt WebGL2/GLSL; Upstream bietet kein WASM-Target und bezeichnet Live-Generierung selbst als langsamsten Pfad).
  - Kein Ersatz der bestehenden `512px`-CC0-Poly-Haven-Fallbacks — MapSynth ergänzt sie über einen kuratierten Katalog und Lazy-Load-Nahzoom-Stufen.

## 2. End-to-End-Datenfluss

Das MapSynth-CLI besitzt **keinen** eingebauten Natural-Language-Parser (`mapsynth list|preset|gen|oracle|cards|relief3d|fit|holo-*`). Ein Wunsch wie *„schwarzer nasser Stein“* wird deshalb über einen deterministischen Übersetzer (plus optionalem Aiberto/LLM-Mapper hinter `server/src/modules/ai/` mit strikter Schema-Validierung) in ein validiertes Preset-Rezept überführt.

```mermaid
flowchart LR
  U["Nutzer-Wunsch\n(z. B. schwarzer nasser Stein)"] --> T["Intent-zu-Preset-Übersetzer\n(Allowlist + optional server/modules/ai)"]
  T --> R["Validiertes Material-Rezept\n(Preset-ID, Seed, Palette, wet/wear/moss)"]
  R --> B["MapSynth CLI-Worker\n(Offline Build-Tool oder Host-Sidecar)"]
  B --> QA["Automatische QA\n(Varianz, Seam-Oracle, H-N-Check)"]
  QA --> W["WebP-PBR-Transcoder\n(512px Basis + 1024px Nahzoom)"]
  W --> S["Asset-Store & SQLite-Registry\n(SAGATREE_DATA_DIR, Owner-Scoped)"]
  W --> P["Provenance-Sidecar\n(mapsynth-generated, MPL-2.0, SHA, Seed)"]
  S --> C["Solavis / AtlasThreePbrMapCache\n(Terrain, Straßen, Innenräume, Dungeons)"]
```

### 2.1 Vertrags-Details pro Schritt

1. **Intent-zu-Preset-Übersetzer (`src/domains/world/texture-workshop/`, rein/deterministisch):**
   - Keyword-/Tag-Katalog auf **kuratierte, visuell geprüfte** MapSynth-Presets (z. B. `cobblestone_square`, `dark_rock`, `leaves_forest_ground`; **nicht** ungeprüfte Auto-Fit-Presets wie `cobblestone_floor_01`, das im Spike flach kollabierte).
   - Optionales Aiberto/LLM-Mapping läuft ausschließlich über `server/src/modules/ai/` und darf nur Felder eines strikten Schemas befüllen (`basePreset` ∈ Allowlist, `seed` integer `[0..2^31-1]`, `sizeM` begrenzt, lineare RGB-Paletten `Number.isFinite` in `[0..1]`, `wet`/`wear`/`moss` `Number.isFinite` in `[0..1]`, `resolution` ∈ `{512, 1024, 2048}`).
   - **Template-Serialisierung (Injection-Schutz):** Keine freien Nutzer-Strings in `.preset`-Header (`name`/`scan`) oder Shell-Argumente. IDs müssen `/^[a-z0-9_-]{1,64}$/` erfüllen; `\r`, `\n` und Whitespace werden abgewiesen.
2. **Material-Rezept & Response Cards:**
   - **Phase 1 (ohne Upstream-Fork):** Temporäre `.preset`-Textdatei aus streng validiertem Template (Beispiele: [`dark_rock_wet.preset`](../../.qa/evidence/mapsynth-spike/presets/dark_rock_wet.preset), [`forest_floor_wet_worn.preset`](../../.qa/evidence/mapsynth-spike/presets/forest_floor_wet_worn.preset)) + `mapsynth preset <file> --size <N> --out <dir>`.
   - **Phase 2 (Option):** Dünner Rust-Wrapper (ca. 60 LOC) gegen die `mapsynth`-Library-Crate (`mapsynth::cards::apply`), damit `--wet`, `--wear`, `--moss` als reproduzierbare Einzel-PBR-Maps gebacken werden statt nur als Kontaktbogen (`mapsynth cards`).
3. **Automatische Qualitätsprüfung (Fail-Closed vor Import):**
   - Albedo-Standardabweichung > Minimal-Schwelle (fängt kollabierte Presets wie `cobblestone_floor_01` ab).
   - `mapsynth oracle` Seam-Schwelle (`seam albedo/height` & `height vs normal ≥ 0.9`).
4. **WebP-PBR-Transcoding & Auflösungs-Tiers:**
   - `diff` (sRGB): `cwebp -q 82`
   - `nor_gl` (OpenGL, linear, `NoColorSpace`): `cwebp -q 88`
   - `rough` (linear, `NoColorSpace`): `cwebp -q 82`
   - `disp` (Höhe, optional): MapSynth liefert **16-Bit-PNG** (`1,69–1,78 MiB` @1k). WebP unterstützt auch verlustfrei **nur 8 Bit pro Kanal**; echte 16-Bit-Höhenpräzision bleibt nur als **16-Bit-PNG** (oder `RG8`-Packing / EXR) erhalten. Für Standard-Atlas-Terrain genügt `diff + nor + rough` (`3` Maps = `16 MiB` VRAM @1k statt `21,33 MiB` mit `disp`).
   - **LOD-Tiering:** `512px` sofort laden (`4 MiB` VRAM/Set); `1024px` erst bei Nahzoom lazy nachladen; `2048px` nur explizit auf `high` / Screenshot-Export (`85,33 MiB` VRAM/Set).
5. **Asset-Store, Owner-Scoping & Solavis-Integration:**
   - **Phase 1 (statische Repo-Packs):** `public/assets/atlas/pbr-workshop/<slug>/{512,1024}/` + `PROVENANCE.md` + Eintrag in `docs/licensing/asset-classification-rules.json`.
   - **Phase 2 (dynamische Nutzer-Texturen):** Hinter `server/src/modules/media/index.ts` und `server/src/http/route-registry.ts`; Bytes unter `SAGATREE_DATA_DIR/assets/materials/<ownerId>/<materialHash>/` (`ownerId` ausschließlich aus verifizierter Auth-Session, `materialHash` strikt `/^[a-f0-9]{64}$/`, `realpath`-Check gegen Symlink-Escape). Cross-Owner-Zugriffe werden vom Policy Service abgewiesen.
   - **Frontend-Anbindung:** `AtlasThreePbrMapCache` (`src/infrastructure/world/atlas-three/atlas-three-pbr-maps.ts:52`) erhält eine optionale `resolveSetUrl(id, tier)`-Erweiterung und einen `1024px`-Upgrade-Pfad mit LRU-Eviction (z. B. Budget `128 MiB` auf `balanced`, `256 MiB` auf `high`, `0` Upgrades auf `lite`).

## 3. Laufzeit-Integration vs. Offline-/Host-Sidecar-CLI

| Kriterium | Browser-Laufzeit (WASM/WebGPU) | Phase 1: Offline Build-Time CLI | Phase 2: Self-Host Sidecar-CLI |
| --- | --- | --- | --- |
| Browser-Bundle-Größe | hoch (Rust/WGSL-Port nötig) | **0 Bytes** | **0 Bytes** |
| Kartoffel-PC / FPS-Risiko | hoch (CPU-Blockade / kein WASM) | **0 ms Laufzeit-Overhead** | **0 ms im Render-Loop** (async Job) |
| Flexibilität („schwarzer Stein“) | spontan pro Session | kuratierte Presets per PR/Skript | **spontan per Self-Host-Nutzer** |
| Upstream-Pflegeaufwand | sehr hoch (Fork + Port) | gering (`2,4 MiB` Binary, kein Fork) | mittel (Job-Queue, Sandbox, Quotas) |
| Sicherheitsfläche | Client-DoS (Memory/CPU) | Build-Time lokal | kontrollierbar (Allowlist, Timeout, cgroup, `execFile`) |

**Empfehlung:**
1. **Start mit Phase 1 (Offline Build-Time CLI):** Kuratierte MapSynth-Texturen + `1024px` Nahzoom-Stufe für Terra Cona (`cobble`, `rock`, `forest`, plus Mood-/Dungeon-Sets) per CLI vorab backen. Null Laufzeitkosten, geringste Betriebsfläche.
2. **Optionale Phase 2 (Self-Host Sidecar-CLI Worker):** Separater Prozess/Container im Host-Compose (`deployment/docker-compose.host.yml`):
   - **Hardening & Supply-Chain:** Gepinnte Binary-`SHA-256`-Prüfung im Build, Multi-Arch-Build (`linux/amd64` + `linux/arm64`), non-root User, read-only rootfs (nur `0700`-`mkdtemp`-Workspace beschreibbar), `no-new-privileges`.
   - **Execution & Ressourcenlimits:** Aufruf ausschließlich per `execFile` mit festem Argument-Array (keine Shell); `512 MiB` Memory-Limit über Container-**cgroup/`ulimit`** (nicht allein Node-Prozess); Prozessgruppen-`SIGKILL`-Timeout (`15 s` für `512/1k`, **`45 s`** für `2k` + `oracle` + `cwebp` auf leistungsschwachen Self-Host-CPUs); **begrenzte Job-Queue** (z. B. `concurrency = 1`, max. `8` wartende Jobs, darüber `429`), Disk-Quota & Owner-Rate-Limit via Policy Service.
   - **Cache-Key (Owner-isoliert):** `sha256(ownerId + mapsynthSha + pipelineVersion + presetId + canonicalParams + resolution + webpQuality)` — verhindert Cross-Owner-Inference und ermöglicht sauberes Löschen pro Owner.
   - **Graceful Degradation:** Ohne installiertes `mapsynth`-Binary liefert `capability('texture-synth')` den Status `supported: false` und fällt auf den vorab gebackenen Katalog zurück.

## 4. Lizenz- & Provenance-Analyse (`MPL-2.0` vs. `AGPL-3.0`)

> **Hinweis:** Technische Vorprüfung — **keine Rechtsberatung**. Finale Freigabe erfolgt durch Ben (inkl. Sign-off in `docs/licensing/OWNER_ATTESTATIONS.md`).

1. **Verifizierter Lizenz-Status von `xirtus/Mapsynth` (`8b407c5f54c63415d3c180255ff3d35b8b10f9b9`):**
   - Lizenz: **Mozilla Public License 2.0 (`MPL-2.0`)**.
   - **Exhibit-B-Prüfung (aktuell Teil-Scan):** `0` Treffer für „Incompatible With Secondary Licenses“ in `src/`, `Cargo.toml`, `README.md`. **Vor Phase 2 Pflicht:** vollständiger Repo-Scan (`build.rs`, `examples/`, `tests/`) + transitive Rust-Abhängigkeiten via `cargo-license` auf `Cargo.lock`.
   - **Kompatibilität:** Nach **MPL-2.0 § 1.12** zählt `AGPL-3.0` zu den *Secondary Licenses*; nach **MPL-2.0 § 3.3** darf MPL-2.0-Software (ohne Exhibit B) in einem **Larger Work** unter einer Secondary License kombiniert/weitergegeben werden.
2. **Drei getrennte Einsatzfälle:**
   - **(a) Externe Offline-CLI-Ausführung (Phase 1):** Das unveränderte Binary läuft als externes Werkzeug (kein *Larger Work*). Keine MPL-2.0-Copyleft-Auswirkung auf SagaTree-TS/JS-Dateien.
   - **(b) Mitgeliefertes Binary im Self-Host-Docker/Desktop (Phase 2):** Gemäß **MPL-2.0 § 3.2(a) & § 3.4** müssen der `MPL-2.0`-Text, Exhibit-A-Hinweise sowie die **Source Code Form** (stabiler Mirror/Archiv des gepinnten Commits, nicht allein ein externer GitHub-Link) bereitgestellt werden.
   - **(c) Erzeugte Raster-Texturen (`diff`/`nor`/`rough`/`disp`):** Werkzeug-Ausgabedaten unterliegen grundsätzlich nicht dem Copyleft des Werkzeug-Quellcodes; zu beachten ist, dass Upstream-Presets an **CC0-1.0 Poly-Haven-Scans** gefittet wurden (vor Aufnahme weiterer Presets jeweiligen `scan`-Ursprung verifizieren).
3. **Vorgeschlagene Regel in `docs/licensing/asset-classification-rules.json` (erst nach Bens Go + Schema-Check einpflegen!):**
   ```json
   {
     "id": "mapsynth-generated-pbr",
     "match": "^public/assets/atlas/pbr-workshop/.*\\.(webp|png)$",
     "source": "MapSynth procedural bake (xirtus/Mapsynth, MPL-2.0, pinned SHA; presets fitted to CC0-1.0 Poly Haven scans)",
     "creator": "SagaTree pipeline / xirtus/Mapsynth",
     "license": "CC0-1.0",
     "evidence": "public/assets/atlas/pbr-workshop/PROVENANCE.md",
     "redistributable": true,
     "attribution_required": false,
     "runtime_required": true,
     "status": "owner_pending"
   }
   ```
   *(Valid SPDX-ID `CC0-1.0` nur verwenden, sofern Ben die CC0-Ableitung für jeden Preset-Scan bestätigt; sonst als `UNDECLARED-first-party` mit `owner_pending` einstufen.)*
4. **Pflicht-Provenance-Sidecar (`PROVENANCE.json` / `PROVENANCE.md`):**
   Für jedes gebackene Set speichern: `generator: "mapsynth-generated"`, `mapsynthRepo`, `mapsynthCommitSha`, `mapsynthLicense: "MPL-2.0"`, `basePreset`, `sourceScan`, `seed`, `paramsDiff`, `resolution`, `webpQuality`, `oracleScores`, `sha256` pro Datei.

## 5. UX-Vertrag (für spätere Slice 3) & Aufwandsschätzung

- **Klassifikation Slice 3 („Textur-Werkstatt“):** `SETUP` (nicht im `PERFORMANCE`-Live-Loop).
  - **Screen vs. Modal (`docs/navigation-public-ids.md`):** Kurzer Schnell-Varianten-Wechsel am Material → **Overlay/Modal**; langlebiger Werkstattslot mit Seed-/Historie-URL → eigene **Route** unter `/worlds/:worldId/materials`.
  - **Adaptive UI (`AU-*`):** `@container/main` / `useAdaptiveContentBand`, Touch-Targets `≥ 44px`, WCAG AA (`4,5:1` Text / `3:1` UI), sichtbare Fokus-Ringe, `Tief-Obsidian` / `Warmes Papier`-Tokens (Petrol aktiv, Gold Hover).
  - **Visualisierung (`IV-*`):** Live-Vorschau der Texturkachel über bestehendes `SolavisEngine`-Material-Preview ohne neuen Renderer.

| Slice | Inhalt | Schätzung |
| --- | --- | ---: |
| **Slice 1 — Kuratierte Offline-Werkstatt + Nahzoom-Tier** | Kuratierte Preset-Allowlist (`~10–15` geprüfte Presets inkl. `cobblestone_square`, `dark_rock`, `leaves_forest_ground`), QA-Skript (`variance` + `oracle`), vorab gebackene `512px`/`1024px` WebP-Sets, Lazy-`1024px`-Upgrade in `AtlasThreePbrMapCache` mit LRU-Budget & `PROVENANCE.md` | **2–3 Tage** |
| **Slice 2 — Host-Sidecar-CLI + Material-Registry** | Dünner `cards::apply`-Wrapper (`--wet/--wear/--moss`), Host-Job-Worker (`execFile`, cgroup, Timeout, Cache in `SAGATREE_DATA_DIR`), Routes in `server/src/http/route-registry.ts` + `server/src/modules/media/index.ts`, SQLite-Metadatentabelle (`owner_id`, `params_hash`, `provenance`), Policy-Service-Checks | **3–4 Tage** |
| **Slice 3 — UI „Textur-Werkstatt“ + Moods/Innenräume** | `SETUP`-UI (`AU-*`/`IV-*`) für Preset-Wahl + Regler (`Nässe`, `Abnutzung`, `Moos`, `Farbe`, `Seed`), optional Aiberto-Übersetzer über `server/src/modules/ai/`, Innenraum-/Dungeon-Deko (`mural`, `carpet`, `carve`, `burn`) | **3–5 Tage** |
| **Gesamt (Phase 1 + 2 + UI)** | | **8–12 Arbeitstage** |

*(Ohne UI/Sidecar ist der messbare Terra-Cona-Nahzoom-Gewinn bereits nach **Slice 1 / ~2–3 Tagen** erreichbar.)*

## 6. Offene Entscheidungen für Ben (Blocker vor Umsetzung/Merge)

1. **Optik-Freigabe:** Reichen `cobblestone_square`, `dark_rock` und `leaves_forest_ground` (inkl. `dark_rock_wet`) als Startpunkt — oder soll Pflaster/Fels eher stilisiert/gescannt gemischt werden?
2. **Auflösungs-Budget:** `1024px` als Lazy-Nahzoom-Tier (3 Maps = `16 MiB` VRAM/Set) freigeben; `2048px` nur manuell auf `high`?
3. **Priorität:** Erst nur **Slice 1** (Offline-CLI + Nahzoom) starten oder direkt **Slice 2** (Host-Sidecar-CLI für spontane Nutzer-Wünsche) einplanen?
4. **Lizenz-Freigabe:** Einverständnis mit dem `asset-classification-rules.json`-Entwurf (`mapsynth-generated-pbr`, zunächst `owner_pending` + `PROVENANCE.md` sowie `Cargo.lock`-Scan vor Phase 2)?
