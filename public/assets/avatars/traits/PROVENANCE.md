# SagaTree CC-03 Modular Avatar Traits & Wearables — Provenance

- **License:** `CC0-1.0` (100% public domain / CC0 community assets + procedural Blender 5.0.1 geometry)
- **Meshy credits used:** `0`
- **Generator script:** `scripts/blender/prepare-cc03-textures.py` + `scripts/blender/build-avatar-content-pack.py` + `scripts/blender/compact-cc03-glbs.mjs`
- **Total assets:** `141` GLBs (`41.00 MiB` / `42995996 B` total after `EXT_meshopt_compression`)
- **CC-04 PBR Map Coverage:** All `39` outfit GLBs, `45` hair GLBs, and `18` beard GLBs include OpenGL `+Y` `normalTexture` + packed ORM `metallicRoughnessTexture` / `occlusionTexture` (`subsampling=0`, tileable anisotropic procedural noise for cloth/leather/metal/hair, `0` white `[1,1,1]` `KHR_materials_sheen` washouts). The 6 non-PBR slots in `hair/data-cables` (`Cable_Black`, `Cable_Cyan_Tip` × 3 variants) and 3 in `beard/stubble-cyber` (`Beard_Cyber_LED` × 3) are emissive/accent materials. Nine hair GLBs (`braided`, `ponytail-tech`, `silver-cascade` × 3) use opaque JPEG diffuse without `alphaMode="MASK"`.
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
| `beard` | `beard-braided` | Flechtbart | clothes/rehmanpolanski_beard_viking/rehmanpolanski_beard_viking.mhclo | Rehman Polanski | CC0-1.0 | ~469 KiB |
| `beard` | `beard-full` | Vollbart | clothes/rehmanpolanski_beard_viking/rehmanpolanski_beard_viking.mhclo | Rehman Polanski | CC0-1.0 | ~469 KiB |
| `beard` | `beard-short` | Kurzer Bart | clothes/culturalibre_faun_beard/culturalibre_faun_beard.mhclo | culturalibre | CC0-1.0 | ~231 KiB |
| `beard` | `goatee` | Kinnbart | clothes/culturalibre_faun_beard/culturalibre_faun_beard.mhclo | culturalibre | CC0-1.0 | ~231 KiB |
| `beard` | `mustache-thin` | Schnurrbart | clothes/rehmanpolanski_moustache_viking/rehmanpolanski_moustache_viking.mhclo | Rehman Polanski | CC0-1.0 | ~203 KiB |
| `beard` | `stubble-cyber` | Cyber-Stoppel | clothes/rehmanpolanski_moustache_viking/rehmanpolanski_moustache_viking.mhclo | Rehman Polanski | CC0-1.0 | ~203 KiB |
| `cyberware` | `cranial-ports` | Schädelports | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~73 KiB |
| `cyberware` | `hud-lens` | HUD-Linse | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~29 KiB |
| `cyberware` | `jaw-plate` | Kieferplatte | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~39 KiB |
| `cyberware` | `neural-lace` | Neural Lace | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~53 KiB |
| `cyberware` | `optic-implant` | Optik-Implantat | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~50 KiB |
| `hair` | `braided` | Geflochten | hair/braid01/braid01.mhclo | MakeHuman Community | CC0-1.0 | ~357 KiB |
| `hair` | `buzz-undercut` | Undercut | hair/cortu_short_messy_hair/cortu_short_messy_hair.mhclo | MakeHuman Community | CC0-1.0 | ~357 KiB |
| `hair` | `crew-cut` | Crew Cut | hair/short02/short02.mhclo | MakeHuman Community | CC0-1.0 | ~437 KiB |
| `hair` | `data-cables` | Datenkabel | hair/short02/short02.mhclo | MakeHuman Community | CC0-1.0 | ~487 KiB |
| `hair` | `dwarf-braids` | Zwergenzöpfe | hair/bob02/bob02.mhclo | MakeHuman Community | CC0-1.0 | ~362 KiB |
| `hair` | `long` | Lang | hair/long01/long01.mhclo | MakeHuman Community | CC0-1.0 | ~450 KiB |
| `hair` | `mage-hood-hair` | Magierfrisur | hair/toigo_curled_under_bob_with_bangs/toigo_curled_under_bob_with_bangs.mhclo | MRT | CC0-1.0 | ~447 KiB |
| `hair` | `neon-spikes` | Neon-Spikes | hair/short03/short03.mhclo | MakeHuman Community | CC0-1.0 | ~286 KiB |
| `hair` | `ponytail-tech` | Tech-Pferdeschwanz | hair/culturalibre_hair_05/culturalibre_hair_05.mhclo | culturalibre | CC0-1.0 | ~206 KiB |
| `hair` | `short` | Kurz | hair/short01/short01.mhclo | MakeHuman Community | CC0-1.0 | ~580 KiB |
| `hair` | `silver-cascade` | Silberkaskade | hair/faydaen_hair_1/faydaen_hair_1.mhclo | MakeHuman Community | CC0-1.0 | ~161 KiB |
| `hair` | `topknot` | Topknot | hair/ponytail01/ponytail01.mhclo | MakeHuman Community | CC0-1.0 | ~541 KiB |
| `hair` | `warrior-mohawk` | Kriegs-Iro | hair/short04/short04.mhclo | MakeHuman Community | CC0-1.0 | ~386 KiB |
| `hair` | `wild` | Wild | hair/cortu_shaggy_green_hair/cortu_shaggy_green_hair.mhclo | MakeHuman Community | CC0-1.0 | ~308 KiB |
| `hair` | `zero-g-float` | Zero-G | hair/cortu_strawberry_cloud_hair/cortu_strawberry_cloud_hair.mhclo | MakeHuman Community | CC0-1.0 | ~422 KiB |
| `head-props` | `amulet` | Amulett | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~75 KiB |
| `head-props` | `antennae` | Antennen | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~48 KiB |
| `head-props` | `earring` | Ohrring | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~40 KiB |
| `head-props` | `eyepatch` | Augenklappe | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~50 KiB |
| `head-props` | `goggles` | Schutzbrille | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~58 KiB |
| `head-props` | `horns-curved` | Gebogene Hörner | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~37 KiB |
| `head-props` | `horns-small` | Kleine Hörner | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~34 KiB |
| `head-props` | `tiara` | Diadem | blender-5.0-procedural | SagaTree 0-Credit Pipeline | CC0-1.0 | ~57 KiB |
| `outfit` | `armor` | Plattenrüstung | clothes/culturalibre_hero_suit_1/culturalibre_hero_suit_1.mhclo, clothes/matcreator_mc-scifi-armor_helios/matcreator_mc-scifi-armor_helios.mhclo | MakeHuman Community, culturalibre | CC0-1.0 | ~692 KiB |
| `outfit` | `casual` | Alltag | clothes/female_casualsuit01/female_casualsuit01.mhclo, clothes/male_casualsuit01/male_casualsuit01.mhclo, clothes/shoes02/shoes02.mhclo | MakeHuman Community | CC0-1.0 | ~366 KiB |
| `outfit` | `corpo-suit` | Corpo-Anzug | clothes/shoes01/shoes01.mhclo, clothes/shoes03/shoes03.mhclo, clothes/toigo_female_suit/toigo_female_suit.mhclo, clothes/toigo_male_suit_tie_and_jacket/toigo_male_suit_tie_and_jacket.mhclo | MRT, MakeHuman Community | CC0-1.0 | ~401 KiB |
| `outfit` | `flight-suit` | Fluganzug | clothes/culturalibre_hero_suit_2/culturalibre_hero_suit_2.mhclo, clothes/shoes04/shoes04.mhclo | MakeHuman Community, culturalibre | CC0-1.0 | ~353 KiB |
| `outfit` | `lab-coat` | Laborkittel | clothes/male_worksuit01/male_worksuit01.mhclo, clothes/shoes02/shoes02.mhclo | MakeHuman Community | CC0-1.0 | ~386 KiB |
| `outfit` | `leather` | Lederwams | clothes/rehmanpolanski_viking_boots/rehmanpolanski_viking_boots.mhclo, clothes/rehmanpolanski_viking_pants/rehmanpolanski_viking_pants.mhclo, clothes/rehmanpolanski_viking_tunic/rehmanpolanski_viking_tunic.mhclo | Rehman Polanski | CC0-1.0 | ~428 KiB |
| `outfit` | `marine-armor` | Marine-Panzer | clothes/culturalibre_hero_suit_2/culturalibre_hero_suit_2.mhclo, clothes/matcreator_mc-scifi-armor_guardian/matcreator_mc-scifi-armor_guardian.mhclo | MatCreator, culturalibre | CC0-1.0 | ~449 KiB |
| `outfit` | `monk-wraps` | Mönchsbinden | clothes/donitz_monk_robe/donitz_monk_robe.mhclo | Donitz | CC0-1.0 | ~459 KiB |
| `outfit` | `noble` | Adelsgewand | clothes/female_elegantsuit01/female_elegantsuit01.mhclo, clothes/male_elegantsuit01/male_elegantsuit01.mhclo, clothes/shoes01/shoes01.mhclo, clothes/shoes03/shoes03.mhclo | MakeHuman Community | CC0-1.0 | ~401 KiB |
| `outfit` | `ranger-cloak` | Waldläufer | clothes/donitz_monk_robe/donitz_monk_robe.mhclo, clothes/donitz_monk_robe_hood/donitz_monk_robe_hood.mhclo | Donitz | CC0-1.0 | ~416 KiB |
| `outfit` | `robe` | Magierrobe | clothes/donitz_monk_robe/donitz_monk_robe.mhclo | Donitz | CC0-1.0 | ~480 KiB |
| `outfit` | `street-synth` | Street Synth | clothes/culturalibre_hero_suit_1/culturalibre_hero_suit_1.mhclo, clothes/shoes04/shoes04.mhclo | MakeHuman Community, culturalibre | CC0-1.0 | ~382 KiB |
| `outfit` | `void-cloak` | Void-Mantel | clothes/culturalibre_hero_suit_3/culturalibre_hero_suit_3.mhclo, clothes/matcreator_mc-scifi-armor_jupiter7/matcreator_mc-scifi-armor_jupiter7.mhclo | MatCreator, culturalibre | CC0-1.0 | ~549 KiB |
