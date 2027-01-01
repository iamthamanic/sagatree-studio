# SagaTree Modular Avatar Traits & Wearables — Provenance

- **Licenses:** `CC0-1.0` (community base packs & legacy props) + `Meshy-Generated-Commercial` (canonical Terra Cona Meshy-7.5 modular pieces & hair fitted via `scripts/blender/fit_modular_garment.py`)
- **Meshy credits used (CC-03 base pack):** `0` (canonical Terra Cona heroes use pre-generated Meshy-7.5 assets marked `provenance: "meshy-generated"`: `22` hair GLBs + `60` modular wardrobe GLBs + `0` legacy outfit GLBs)
- **Generator script:** `scripts/blender/prepare-cc03-textures.py` + `scripts/blender/build-avatar-content-pack.py` + `scripts/blender/fit_modular_garment.py` + `scripts/blender/compact-cc03-glbs.mjs`
- **Total assets:** `231` GLBs (`173.87 MiB` / `182317528 B` total after `EXT_meshopt_compression`)
- **Dynamic Asset Counts:** `35` CC0-1.0 hair GLBs + `22` Meshy-7.5 hero hair GLBs; `39` CC0-1.0 outfit GLBs + `0` legacy Meshy-7.5 outfit GLBs; `60` Meshy-7.5 single-piece modular wardrobe GLBs (`top`, `outerwear`, `gloves`, `belt`, `bottom`, `boots`) with inward-turned lining rims, conditional tuck-in shape keys, and exact `13,872`-vertex `bodyHideMask` bitsets.
- **Rigid Socket Equipment (CC-11 Slice 3 / `fit_rigid_equipment.py`):** 7 Meshopt-compressed `Meshy-Generated-Commercial` GLBs under `public/assets/avatars/equipment/` (`mira-dagger.glb`, `oren-shortsword.glb`, `brenna-runehammer.glb`, `brenna-runegauntlet.glb`, `selino-amulet.glb`, `selino-satchel.glb`, `traveler-backpack.glb`).
- **Desktop LOD0 Showcase Pack (`fit_modular_garment.py --quality showcase`):** 23 canonical hero Meshopt+WebP `Meshy-Generated-Commercial` GLBs under `public/assets/avatars/showcase/` (`80.83 MiB` / `84,761,076 B` total, max single `brenna-chestplate/feminine.glb` `8141.2 KiB` <= `5 MiB`, `18.5–25k` tris, `2048×2048` BaseColor+Normal + `1024×1024` ORM, `0` new Meshy credits; loaded strictly in Desktop Editor non-`lite` mode with silent `LOD1` fallback).
- **#1429 #26 HDR Emissive Seams:** `void-cloak` (`Void_Seam_HDR`, `4.20`) and all 5 cyberware props (`optic-implant` `4.80`, `jaw-plate` `3.65`, `cranial-ports` `4.12`, `hud-lens` `3.14`, `neural-lace` `3.80`) ship `KHR_materials_emissive_strength >= 3.0` for selective HDR bloom.

## Source Packs (CC0-1.0 verified per `.mhclo` header)
- `makehuman_system_assets_cc0.zip` (MakeHuman Community)
- `hair01_cc0.zip` (MakeHuman Community — only explicitly `CC0` entries; AGPL/CC-BY entries excluded programmatically)
- `bodyparts05_cc0.zip` (MakeHuman Community — only explicitly `CC0` entries; AGPL entries excluded programmatically)
- `suits01_cc0.zip` (MakeHuman Community — `CC0`)
- `suits02_cc0.zip` (MakeHuman Community — `CC0`)
- Procedural head props, cyberware, outfit trims/collars/LEDs: authored in Blender `5.0.1` Python for SagaTree (released `CC0-1.0`).

## Asset Table (each built for `masculine`, `feminine`, `neutral`)

| Category | ID | Label | Source | Author(s) | License | Avg GLB |
|---|---|---|---|---|---|---:|
| `beard` | `beard-braided` | Flechtbart | clothes/rehmanpolanski_beard_viking/rehmanpolanski_beard_viking.mhclo | Rehman Polanski | CC0-1.0 | ~420 KiB |
| `beard` | `beard-full` | Vollbart | blender-5.0-beard-cards-cc08a-beard-full-feminine, blender-5.0-beard-cards-cc08a-beard-full-masculine, blender-5.0-beard-cards-cc08a-beard-full-neutral | SagaTree 0-Credit Pipeline | CC0-1.0 | ~499 KiB |
| `beard` | `beard-short` | Kurzer Bart | clothes/culturalibre_faun_beard/culturalibre_faun_beard.mhclo | culturalibre | CC0-1.0 | ~188 KiB |
| `beard` | `goatee` | Kinnbart | clothes/culturalibre_faun_beard/culturalibre_faun_beard.mhclo | culturalibre | CC0-1.0 | ~188 KiB |
| `beard` | `mustache-thin` | Schnurrbart | clothes/rehmanpolanski_moustache_viking/rehmanpolanski_moustache_viking.mhclo | Rehman Polanski | CC0-1.0 | ~194 KiB |
| `beard` | `stubble-cyber` | Cyber-Stoppel | clothes/rehmanpolanski_moustache_viking/rehmanpolanski_moustache_viking.mhclo | Rehman Polanski | CC0-1.0 | ~200 KiB |
| `cyberware` | `cranial-ports` | Schädelports | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~73 KiB |
| `cyberware` | `hud-lens` | HUD-Linse | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~29 KiB |
| `cyberware` | `jaw-plate` | Kieferplatte | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~39 KiB |
| `cyberware` | `neural-lace` | Neural Lace | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~53 KiB |
| `cyberware` | `optic-implant` | Optik-Implantat | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~50 KiB |
| `eyebrows` | `eyebrow-arched` | Geschwungen | blender-5.0-sculpted-eyebrows | SagaTree 0-Credit Pipeline | CC0-1.0 | ~161 KiB |
| `eyebrows` | `eyebrow-natural` | Natürlich | blender-5.0-sculpted-eyebrows | SagaTree 0-Credit Pipeline | CC0-1.0 | ~161 KiB |
| `eyebrows` | `eyebrow-noble` | Edel | blender-5.0-sculpted-eyebrows | SagaTree 0-Credit Pipeline | CC0-1.0 | ~145 KiB |
| `eyebrows` | `eyebrow-scarred` | Vernarbt | blender-5.0-sculpted-eyebrows | SagaTree 0-Credit Pipeline | CC0-1.0 | ~149 KiB |
| `eyebrows` | `eyebrow-sharp` | Markant | blender-5.0-sculpted-eyebrows | SagaTree 0-Credit Pipeline | CC0-1.0 | ~146 KiB |
| `eyebrows` | `eyebrow-thick` | Dicht | blender-5.0-sculpted-eyebrows | SagaTree 0-Credit Pipeline | CC0-1.0 | ~161 KiB |
| `hair` | `braided` | Geflochten | blender-5.0-body-vg-scalp-cap, hair/braid01/braid01.mhclo | MakeHuman Community | CC0-1.0 | ~369 KiB |
| `hair` | `brenna-hair` | Flechtzöpfe (Brenna) | meshy-7.5-modular-brenna-hair | Meshy 7.5, SagaTree CC-11 Fit Pipeline | Meshy-Generated-Commercial | ~1429 KiB |
| `hair` | `buzz-undercut` | Fauxhawk-Undercut (Oren) | meshy-7.5-hero-oren-vandark | Meshy 7.5 / SagaTree Transfer Pipeline | Meshy-Generated-Commercial | ~414 KiB |
| `hair` | `crew-cut` | Crew Cut | blender-5.0-body-vg-scalp-cap, hair/short02/short02.mhclo | MakeHuman Community | CC0-1.0 | ~533 KiB |
| `hair` | `data-cables` | Datenkabel | blender-5.0-body-vg-scalp-cap, hair/short02/short02.mhclo | MakeHuman Community | CC0-1.0 | ~582 KiB |
| `hair` | `dwarf-braids` | Zwergenzöpfe (Brenna) | meshy-7.5-hero-brenna-steelsong | Meshy 7.5 / SagaTree Transfer Pipeline | Meshy-Generated-Commercial | ~577 KiB |
| `hair` | `long` | Lang | blender-5.0-hair-cards-cc08a-long-feminine, blender-5.0-hair-cards-cc08a-long-masculine, blender-5.0-hair-cards-cc08a-long-neutral | SagaTree 0-Credit Pipeline | CC0-1.0 | ~554 KiB |
| `hair` | `mage-hood-hair` | Magierfrisur | blender-5.0-body-vg-scalp-cap, hair/toigo_curled_under_bob_with_bangs/toigo_curled_under_bob_with_bangs.mhclo | MRT | CC0-1.0 | ~573 KiB |
| `hair` | `mira-hair` | Kurzhaar (Mira) | meshy-7.5-modular-mira-hair | Meshy 7.5, SagaTree CC-11 Fit Pipeline | Meshy-Generated-Commercial | ~1514 KiB |
| `hair` | `neon-spikes` | Neon-Spikes | blender-5.0-body-vg-scalp-cap, hair/short03/short03.mhclo | MakeHuman Community | CC0-1.0 | ~408 KiB |
| `hair` | `oren-hair` | Fauxhawk (Oren) | meshy-7.5-modular-oren-hair | Meshy 7.5, SagaTree CC-11 Fit Pipeline | Meshy-Generated-Commercial | ~1414 KiB |
| `hair` | `ponytail-tech` | Tech-Pferdeschwanz | blender-5.0-hair-cards-cc08a-ponytail-tech-feminine, blender-5.0-hair-cards-cc08a-ponytail-tech-masculine, blender-5.0-hair-cards-cc08a-ponytail-tech-neutral | SagaTree 0-Credit Pipeline | CC0-1.0 | ~529 KiB |
| `hair` | `selino-hair` | Topknot (Selino) | meshy-7.5-modular-selino-hair | Meshy 7.5, SagaTree CC-11 Fit Pipeline | Meshy-Generated-Commercial | ~1109 KiB |
| `hair` | `short` | Kurzhaarschnitt (Mira) | blender-5.0-body-vg-scalp-cap, blender-5.0-hair-cards-cc08a-short-masculine, hair/short01/short01.mhclo, meshy-7.5-hero-mira-kelisan | MakeHuman Community, Meshy 7.5 / SagaTree Transfer Pipeline, SagaTree 0-Credit Pipeline | CC0-1.0 (m/n), Meshy-Generated-Commercial (f) | ~576 KiB |
| `hair` | `silver-cascade` | Silberkaskade | blender-5.0-body-vg-scalp-cap, hair/faydaen_hair_1/faydaen_hair_1.mhclo | MakeHuman Community | CC0-1.0 | ~248 KiB |
| `hair` | `topknot` | Ork-Topknot (Selino) | meshy-7.5-hero-selino-drae | Meshy 7.5 / SagaTree Transfer Pipeline | Meshy-Generated-Commercial | ~370 KiB |
| `hair` | `warrior-mohawk` | Kriegs-Iro | blender-5.0-body-vg-scalp-cap, hair/short04/short04.mhclo | MakeHuman Community | CC0-1.0 | ~506 KiB |
| `hair` | `wild` | Wild | blender-5.0-body-vg-scalp-cap, hair/cortu_shaggy_green_hair/cortu_shaggy_green_hair.mhclo | MakeHuman Community | CC0-1.0 | ~424 KiB |
| `hair` | `zero-g-float` | Zero-G | blender-5.0-body-vg-scalp-cap, hair/cortu_strawberry_cloud_hair/cortu_strawberry_cloud_hair.mhclo | MakeHuman Community | CC0-1.0 | ~572 KiB |
| `head-props` | `amulet` | Amulett | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~116 KiB |
| `head-props` | `antennae` | Antennen | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~48 KiB |
| `head-props` | `earring` | Ohrring | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~40 KiB |
| `head-props` | `eyepatch` | Augenklappe | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~50 KiB |
| `head-props` | `goggles` | Schutzbrille | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~58 KiB |
| `head-props` | `horns-curved` | Gebogene Hörner | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~139 KiB |
| `head-props` | `horns-small` | Kleine Hörner | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~80 KiB |
| `head-props` | `tiara` | Diadem | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~57 KiB |
| `modular-belt` | `mira-belt` | Leder-Gürtel (Mira) | meshy-7.5-modular-mira-belt | Meshy 7.5, SagaTree CC-11 Fit Pipeline | Meshy-Generated-Commercial | ~1106 KiB |
| `modular-belt` | `selino-sash` | Olivgrüne Schärpe (Selino) | meshy-7.5-modular-selino-sash | Meshy 7.5, SagaTree CC-11 Fit Pipeline | Meshy-Generated-Commercial | ~1336 KiB |
| `modular-boots` | `brenna-boots` | Zwergenstiefel (Brenna) | meshy-7.5-modular-brenna-boots | Meshy 7.5, SagaTree CC-11 Fit Pipeline | Meshy-Generated-Commercial | ~1654 KiB |
| `modular-boots` | `mira-boots` | Schnürstiefel (Mira) | meshy-7.5-modular-mira-boots | Meshy 7.5, SagaTree CC-11 Fit Pipeline | Meshy-Generated-Commercial | ~1687 KiB |
| `modular-boots` | `oren-boots` | Schnallenstiefel (Oren) | meshy-7.5-modular-oren-boots | Meshy 7.5, SagaTree CC-11 Fit Pipeline | Meshy-Generated-Commercial | ~1979 KiB |
| `modular-boots` | `selino-boots` | Gesandten-Stiefel (Selino) | meshy-7.5-modular-selino-boots | Meshy 7.5, SagaTree CC-11 Fit Pipeline | Meshy-Generated-Commercial | ~1221 KiB |
| `modular-bottom` | `brenna-trousers` | Lederhose (Brenna) | meshy-7.5-modular-brenna-trousers | Meshy 7.5, SagaTree CC-11 Fit Pipeline | Meshy-Generated-Commercial | ~1635 KiB |
| `modular-bottom` | `mira-trousers` | Lederhose (Mira) | meshy-7.5-modular-mira-trousers | Meshy 7.5, SagaTree CC-11 Fit Pipeline | Meshy-Generated-Commercial | ~1690 KiB |
| `modular-bottom` | `mira-trousers-beltless` | Lederhose ohne Gürtel (Mira) | meshy-7.5-modular-mira-trousers-beltless | Meshy 7.5, SagaTree CC-11 Fit Pipeline | Meshy-Generated-Commercial | ~1582 KiB |
| `modular-bottom` | `oren-trousers` | Streunerhose (Oren) | meshy-7.5-modular-oren-trousers | Meshy 7.5, SagaTree CC-11 Fit Pipeline | Meshy-Generated-Commercial | ~1705 KiB |
| `modular-bottom` | `selino-trousers` | Gesandten-Hose (Selino) | meshy-7.5-modular-selino-trousers | Meshy 7.5, SagaTree CC-11 Fit Pipeline | Meshy-Generated-Commercial | ~1512 KiB |
| `modular-gloves` | `oren-gloves` | Stulpenhandschuhe (Oren) | meshy-7.5-modular-oren-gloves | Meshy 7.5, SagaTree CC-11 Fit Pipeline | Meshy-Generated-Commercial | ~1622 KiB |
| `modular-outerwear` | `brenna-chestplate` | Schmiede-Brustpanzer (Brenna) | meshy-7.5-modular-brenna-chestplate | Meshy 7.5, SagaTree CC-11 Fit Pipeline | Meshy-Generated-Commercial | ~2391 KiB |
| `modular-outerwear` | `mira-petrol-coat` | Salzwege-Mantel (Mira) | meshy-7.5-modular-mira-petrol-coat | Meshy 7.5, SagaTree CC-11 Fit Pipeline | Meshy-Generated-Commercial | ~2307 KiB |
| `modular-outerwear` | `oren-brigandine` | Schatten-Brigandine (Oren) | meshy-7.5-modular-oren-brigandine | Meshy 7.5, SagaTree CC-11 Fit Pipeline | Meshy-Generated-Commercial | ~2424 KiB |
| `modular-outerwear` | `selino-coat` | Gesandten-Mantel (Selino) | meshy-7.5-modular-selino-coat | Meshy 7.5, SagaTree CC-11 Fit Pipeline | Meshy-Generated-Commercial | ~2178 KiB |
| `modular-top` | `brenna-doublet` | Schmiede-Wams (Brenna) | meshy-7.5-modular-brenna-doublet | Meshy 7.5, SagaTree CC-11 Fit Pipeline | Meshy-Generated-Commercial | ~2330 KiB |
| `modular-top` | `mira-corset-top` | Korsett-Oberteil (Mira) | meshy-7.5-modular-mira-corset-top | Meshy 7.5, SagaTree CC-11 Fit Pipeline | Meshy-Generated-Commercial | ~2275 KiB |
| `modular-top` | `oren-shirt` | Leinenhemd (Oren) | meshy-7.5-modular-oren-shirt | Meshy 7.5, SagaTree CC-11 Fit Pipeline | Meshy-Generated-Commercial | ~1887 KiB |
| `modular-top` | `selino-tunic` | Leinentunika (Selino) | meshy-7.5-modular-selino-tunic | Meshy 7.5, SagaTree CC-11 Fit Pipeline | Meshy-Generated-Commercial | ~2035 KiB |
| `outfit` | `armor` | Plattenrüstung | clothes/culturalibre_hero_suit_1/culturalibre_hero_suit_1.mhclo, clothes/matcreator_mc-scifi-armor_guardian/matcreator_mc-scifi-armor_guardian.mhclo | MatCreator, culturalibre | CC0-1.0 | ~539 KiB |
| `outfit` | `casual` | Alltag | clothes/female_casualsuit01/female_casualsuit01.mhclo, clothes/male_casualsuit01/male_casualsuit01.mhclo, clothes/shoes02/shoes02.mhclo | MakeHuman Community | CC0-1.0 | ~425 KiB |
| `outfit` | `corpo-suit` | Corpo-Anzug | clothes/shoes01/shoes01.mhclo, clothes/shoes03/shoes03.mhclo, clothes/toigo_female_suit/toigo_female_suit.mhclo, clothes/toigo_male_suit_tie_and_jacket/toigo_male_suit_tie_and_jacket.mhclo | MRT, MakeHuman Community | CC0-1.0 | ~488 KiB |
| `outfit` | `flight-suit` | Fluganzug | clothes/culturalibre_hero_suit_2/culturalibre_hero_suit_2.mhclo, clothes/shoes04/shoes04.mhclo | MakeHuman Community, culturalibre | CC0-1.0 | ~423 KiB |
| `outfit` | `lab-coat` | Laborkittel | clothes/male_worksuit01/male_worksuit01.mhclo, clothes/shoes02/shoes02.mhclo | MakeHuman Community | CC0-1.0 | ~489 KiB |
| `outfit` | `leather` | Lederwams | clothes/rehmanpolanski_viking_boots/rehmanpolanski_viking_boots.mhclo, clothes/rehmanpolanski_viking_pants/rehmanpolanski_viking_pants.mhclo, clothes/rehmanpolanski_viking_tunic/rehmanpolanski_viking_tunic.mhclo | Rehman Polanski | CC0-1.0 | ~504 KiB |
| `outfit` | `marine-armor` | Marine-Panzer | clothes/culturalibre_hero_suit_2/culturalibre_hero_suit_2.mhclo, clothes/matcreator_mc-scifi-armor_guardian/matcreator_mc-scifi-armor_guardian.mhclo | MatCreator, culturalibre | CC0-1.0 | ~558 KiB |
| `outfit` | `monk-wraps` | Mönchsbinden | clothes/donitz_monk_robe/donitz_monk_robe.mhclo | Donitz | CC0-1.0 | ~513 KiB |
| `outfit` | `noble` | Adelsgewand | clothes/female_elegantsuit01/female_elegantsuit01.mhclo, clothes/male_elegantsuit01/male_elegantsuit01.mhclo, clothes/shoes01/shoes01.mhclo, clothes/shoes03/shoes03.mhclo | MakeHuman Community | CC0-1.0 | ~515 KiB |
| `outfit` | `ranger-cloak` | Waldläufer | clothes/donitz_monk_robe/donitz_monk_robe.mhclo, clothes/donitz_monk_robe_hood/donitz_monk_robe_hood.mhclo | Donitz | CC0-1.0 | ~441 KiB |
| `outfit` | `robe` | Magierrobe | clothes/donitz_monk_robe/donitz_monk_robe.mhclo | Donitz | CC0-1.0 | ~582 KiB |
| `outfit` | `street-synth` | Street Synth | clothes/culturalibre_hero_suit_1/culturalibre_hero_suit_1.mhclo, clothes/shoes04/shoes04.mhclo | MakeHuman Community, culturalibre | CC0-1.0 | ~475 KiB |
| `outfit` | `void-cloak` | Void-Mantel | clothes/culturalibre_hero_suit_3/culturalibre_hero_suit_3.mhclo, clothes/matcreator_mc-scifi-armor_jupiter7/matcreator_mc-scifi-armor_jupiter7.mhclo | MatCreator, culturalibre | CC0-1.0 | ~695 KiB |
