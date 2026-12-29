# SagaTree CC-03 Modular Avatar Traits & Wearables — Provenance

- **License:** `CC0-1.0` (100% public domain / CC0 community assets + procedural Blender 5.0.1 geometry)
- **Meshy credits used:** `0`
- **Generator script:** `scripts/blender/prepare-cc03-textures.py` + `scripts/blender/build-avatar-content-pack.py` + `scripts/blender/compact-cc03-glbs.mjs`
- **Total assets:** `171` GLBs (`59.13 MiB` / `61999716 B` total after `EXT_meshopt_compression`)
- **CC-05C / CC-07 / CC-08A / CC-09A / CC-09B Hybrid Hair/Beards, Sculpted 3D Eyebrows & 53–60 Morph Outfits:** `28` MakeHuman CC0-1.0 `.mhclo` hair GLBs with repaired forehead/eye-cleared `Hair_Scalp_Cap` + `17` CC-08A/CC-09A multi-layer Hair-Card GLBs (`short/{masculine,feminine}`, `long/{all 3}`, `ponytail-tech/{all 3}`, `buzz-undercut/{all 3}`, `dwarf-braids/{all 3}`, `topknot/{all 3}`, smooth polar-dome scalp shell + `alphaMode="MASK"` strand cards upgraded to `SOLAVIS-05` `alpha-hash`; `short/neutral.glb` untouched); `15` `alphaMode="MASK"` `.mhclo` beards + `3` CC-08A Hair-Card beard GLBs (`beard-full/{all 3}`); `18` opaque sculpted 3D eyebrow ribbons (zero `alphaMode="MASK"`). All `51` outfits carry `53–60` sparse body/species shape keys: `39` MakeHuman/CC-03 outfits (incl. `guardian` brushed-steel `armor`) plus `12` bespoke CC-09B weapon- and item-free Terra Cona starter outfits (`mira-coat`, `oren-brigandine`, `brenna-cuirass`, `selino-diplomat`).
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
| `hair` | `buzz-undercut` | Undercut | blender-5.0-hair-cards-cc09a-buzz-undercut-feminine, blender-5.0-hair-cards-cc09a-buzz-undercut-masculine, blender-5.0-hair-cards-cc09a-buzz-undercut-neutral | SagaTree 0-Credit Pipeline | CC0-1.0 | ~481 KiB |
| `hair` | `crew-cut` | Crew Cut | blender-5.0-body-vg-scalp-cap, hair/short02/short02.mhclo | MakeHuman Community | CC0-1.0 | ~533 KiB |
| `hair` | `data-cables` | Datenkabel | blender-5.0-body-vg-scalp-cap, hair/short02/short02.mhclo | MakeHuman Community | CC0-1.0 | ~582 KiB |
| `hair` | `dwarf-braids` | Zwergenzöpfe | blender-5.0-hair-cards-cc09a-dwarf-braids-feminine, blender-5.0-hair-cards-cc09a-dwarf-braids-masculine, blender-5.0-hair-cards-cc09a-dwarf-braids-neutral | SagaTree 0-Credit Pipeline | CC0-1.0 | ~621 KiB |
| `hair` | `long` | Lang | blender-5.0-hair-cards-cc08a-long-feminine, blender-5.0-hair-cards-cc08a-long-masculine, blender-5.0-hair-cards-cc08a-long-neutral | SagaTree 0-Credit Pipeline | CC0-1.0 | ~554 KiB |
| `hair` | `mage-hood-hair` | Magierfrisur | blender-5.0-body-vg-scalp-cap, hair/toigo_curled_under_bob_with_bangs/toigo_curled_under_bob_with_bangs.mhclo | MRT | CC0-1.0 | ~573 KiB |
| `hair` | `neon-spikes` | Neon-Spikes | blender-5.0-body-vg-scalp-cap, hair/short03/short03.mhclo | MakeHuman Community | CC0-1.0 | ~408 KiB |
| `hair` | `ponytail-tech` | Tech-Pferdeschwanz | blender-5.0-hair-cards-cc08a-ponytail-tech-feminine, blender-5.0-hair-cards-cc08a-ponytail-tech-masculine, blender-5.0-hair-cards-cc08a-ponytail-tech-neutral | SagaTree 0-Credit Pipeline | CC0-1.0 | ~529 KiB |
| `hair` | `short` | Kurz | blender-5.0-body-vg-scalp-cap, blender-5.0-hair-cards-cc08a-short-feminine, blender-5.0-hair-cards-cc08a-short-masculine, hair/short01/short01.mhclo | MakeHuman Community, SagaTree 0-Credit Pipeline | CC0-1.0 | ~598 KiB |
| `hair` | `silver-cascade` | Silberkaskade | blender-5.0-body-vg-scalp-cap, hair/faydaen_hair_1/faydaen_hair_1.mhclo | MakeHuman Community | CC0-1.0 | ~248 KiB |
| `hair` | `topknot` | Topknot | blender-5.0-hair-cards-cc09a-topknot-feminine, blender-5.0-hair-cards-cc09a-topknot-masculine, blender-5.0-hair-cards-cc09a-topknot-neutral | SagaTree 0-Credit Pipeline | CC0-1.0 | ~514 KiB |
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
| `outfit` | `armor` | Plattenrüstung | clothes/culturalibre_hero_suit_1/culturalibre_hero_suit_1.mhclo, clothes/matcreator_mc-scifi-armor_guardian/matcreator_mc-scifi-armor_guardian.mhclo | MatCreator, culturalibre | CC0-1.0 | ~539 KiB |
| `outfit` | `brenna-cuirass` | Schmiede-Kürass | blender-5.0-terra-cona-outfit-cc09b-brenna-cuirass | SagaTree 0-Credit Pipeline | CC0-1.0 | ~642 KiB |
| `outfit` | `casual` | Alltag | clothes/female_casualsuit01/female_casualsuit01.mhclo, clothes/male_casualsuit01/male_casualsuit01.mhclo, clothes/shoes02/shoes02.mhclo | MakeHuman Community | CC0-1.0 | ~425 KiB |
| `outfit` | `corpo-suit` | Corpo-Anzug | clothes/shoes01/shoes01.mhclo, clothes/shoes03/shoes03.mhclo, clothes/toigo_female_suit/toigo_female_suit.mhclo, clothes/toigo_male_suit_tie_and_jacket/toigo_male_suit_tie_and_jacket.mhclo | MRT, MakeHuman Community | CC0-1.0 | ~488 KiB |
| `outfit` | `flight-suit` | Fluganzug | clothes/culturalibre_hero_suit_2/culturalibre_hero_suit_2.mhclo, clothes/shoes04/shoes04.mhclo | MakeHuman Community, culturalibre | CC0-1.0 | ~423 KiB |
| `outfit` | `lab-coat` | Laborkittel | clothes/male_worksuit01/male_worksuit01.mhclo, clothes/shoes02/shoes02.mhclo | MakeHuman Community | CC0-1.0 | ~489 KiB |
| `outfit` | `leather` | Lederwams | clothes/rehmanpolanski_viking_boots/rehmanpolanski_viking_boots.mhclo, clothes/rehmanpolanski_viking_pants/rehmanpolanski_viking_pants.mhclo, clothes/rehmanpolanski_viking_tunic/rehmanpolanski_viking_tunic.mhclo | Rehman Polanski | CC0-1.0 | ~504 KiB |
| `outfit` | `marine-armor` | Marine-Panzer | clothes/culturalibre_hero_suit_2/culturalibre_hero_suit_2.mhclo, clothes/matcreator_mc-scifi-armor_guardian/matcreator_mc-scifi-armor_guardian.mhclo | MatCreator, culturalibre | CC0-1.0 | ~558 KiB |
| `outfit` | `mira-coat` | Salzwege-Mantel | blender-5.0-terra-cona-outfit-cc09b-mira-coat | SagaTree 0-Credit Pipeline | CC0-1.0 | ~651 KiB |
| `outfit` | `monk-wraps` | Mönchsbinden | clothes/donitz_monk_robe/donitz_monk_robe.mhclo | Donitz | CC0-1.0 | ~513 KiB |
| `outfit` | `noble` | Adelsgewand | clothes/female_elegantsuit01/female_elegantsuit01.mhclo, clothes/male_elegantsuit01/male_elegantsuit01.mhclo, clothes/shoes01/shoes01.mhclo, clothes/shoes03/shoes03.mhclo | MakeHuman Community | CC0-1.0 | ~515 KiB |
| `outfit` | `oren-brigandine` | Schatten-Brigandine | blender-5.0-terra-cona-outfit-cc09b-oren-brigandine | SagaTree 0-Credit Pipeline | CC0-1.0 | ~666 KiB |
| `outfit` | `ranger-cloak` | Waldläufer | clothes/donitz_monk_robe/donitz_monk_robe.mhclo, clothes/donitz_monk_robe_hood/donitz_monk_robe_hood.mhclo | Donitz | CC0-1.0 | ~441 KiB |
| `outfit` | `robe` | Magierrobe | clothes/donitz_monk_robe/donitz_monk_robe.mhclo | Donitz | CC0-1.0 | ~582 KiB |
| `outfit` | `selino-diplomat` | Gesandten-Mantel | blender-5.0-terra-cona-outfit-cc09b-selino-diplomat | SagaTree 0-Credit Pipeline | CC0-1.0 | ~620 KiB |
| `outfit` | `street-synth` | Street Synth | clothes/culturalibre_hero_suit_1/culturalibre_hero_suit_1.mhclo, clothes/shoes04/shoes04.mhclo | MakeHuman Community, culturalibre | CC0-1.0 | ~475 KiB |
| `outfit` | `void-cloak` | Void-Mantel | clothes/culturalibre_hero_suit_3/culturalibre_hero_suit_3.mhclo, clothes/matcreator_mc-scifi-armor_jupiter7/matcreator_mc-scifi-armor_jupiter7.mhclo | MatCreator, culturalibre | CC0-1.0 | ~695 KiB |
