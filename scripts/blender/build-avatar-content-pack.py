#!/usr/bin/env python3
"""
SagaTree CC-03 — Reproducible Blender 5.0.1 + MPFB2 Modular Content Pack Generator.
0 Meshy credits. 100% local CC0-1.0 MakeHuman/MPFB2 assets + Blender-authored props/cyberware.

Outputs:
  - public/assets/avatars/wearables/outfits/<id>/<variant>.glb
  - public/assets/avatars/traits/hair/<id>/<variant>.glb
  - public/assets/avatars/traits/beard/<id>/<variant>.glb
  - public/assets/avatars/traits/head-props/<id>/<variant>.glb
  - public/assets/avatars/traits/cyberware/<id>/<variant>.glb
  - public/assets/avatars/traits/manifest.json

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background \
    --python scripts/blender/build-avatar-content-pack.py -- \
    --assets-dir /tmp/sagatree-cc0-extracted \
    --out-root public/assets/avatars \
    [--variants masculine,feminine,neutral] \
    [--only-category outfits|hair|beard|props] \
    [--render-previews .qa/runs/cc03-blender-previews]
"""

from __future__ import annotations

import importlib.util
import json
import math
import re
import sys
import time
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector
from mathutils.kdtree import KDTree

# ---------------------------------------------------------------------------
# Import canonical helpers from CC-01 build-master-avatar.py (single source of truth)
# ---------------------------------------------------------------------------

SCRIPT_DIR = Path(__file__).resolve().parent
_spec = importlib.util.spec_from_file_location(
    "build_master_avatar", SCRIPT_DIR / "build-master-avatar.py"
)
assert _spec and _spec.loader
_bma = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_bma)

GAME_ENGINE_TO_VRM_BONE: Dict[str, str] = _bma.GAME_ENGINE_TO_VRM_BONE
VARIANT_MACRO_MAP: Dict[str, dict] = _bma.VARIANT_MACRO_MAP
load_mpfb = _bma.load_mpfb
bake_master_shape_keys_before_strip = _bma.bake_master_shape_keys_before_strip
rename_rig_to_vrm_and_add_eyes = _bma.rename_rig_to_vrm_and_add_eyes

_bma_spec_hsb = importlib.util.spec_from_file_location(
    "hair_strand_builder", Path(__file__).parent / "hair_strand_builder.py"
)
_hsb = importlib.util.module_from_spec(_bma_spec_hsb)
_bma_spec_hsb.loader.exec_module(_hsb)

_bma_spec_hcb = importlib.util.spec_from_file_location(
    "hair_card_builder", Path(__file__).parent / "hair_card_builder.py"
)
_hcb = importlib.util.module_from_spec(_bma_spec_hcb)
_bma_spec_hcb.loader.exec_module(_hcb)

_bma_spec_tcob = importlib.util.spec_from_file_location(
    "terra_cona_outfit_builder", Path(__file__).parent / "terra_cona_outfit_builder.py"
)
_tcob = importlib.util.module_from_spec(_bma_spec_tcob)
_bma_spec_tcob.loader.exec_module(_tcob)

# Shape keys transferred onto skinned outfits so ALL 27 body morphs + 6 species deform live (60 keys)
OUTFIT_MORPH_KEYS: Tuple[str, ...] = (
    "sd_body_height",
    "sd_body_height_neg",
    "sd_body_headSize",
    "sd_body_headSize_neg",
    "sd_body_shoulderWidth",
    "sd_body_shoulderWidth_neg",
    "sd_body_chest",
    "sd_body_chest_neg",
    "sd_body_waist",
    "sd_body_waist_neg",
    "sd_body_hips",
    "sd_body_hips_neg",
    "sd_body_armLength",
    "sd_body_armLength_neg",
    "sd_body_legLength",
    "sd_body_legLength_neg",
    "sd_body_build",
    "sd_body_build_neg",
    "sd_body_muscularity",
    "sd_body_muscularity_neg",
    "sd_body_neckWidth",
    "sd_body_neckWidth_neg",
    "sd_body_neckLength",
    "sd_body_neckLength_neg",
    "sd_body_shoulderSlope",
    "sd_body_shoulderSlope_neg",
    "sd_body_bustSize",
    "sd_body_bustSize_neg",
    "sd_body_bustHeight",
    "sd_body_bustHeight_neg",
    "sd_body_backWidth",
    "sd_body_backWidth_neg",
    "sd_body_torsoDepth",
    "sd_body_torsoDepth_neg",
    "sd_body_stomach",
    "sd_body_stomach_neg",
    "sd_body_buttocks",
    "sd_body_buttocks_neg",
    "sd_body_pelvisWidth",
    "sd_body_pelvisWidth_neg",
    "sd_body_upperArmSize",
    "sd_body_upperArmSize_neg",
    "sd_body_forearmSize",
    "sd_body_forearmSize_neg",
    "sd_body_handSize",
    "sd_body_handSize_neg",
    "sd_body_fingerLength",
    "sd_body_fingerLength_neg",
    "sd_body_thighSize",
    "sd_body_thighSize_neg",
    "sd_body_calfSize",
    "sd_body_calfSize_neg",
    "sd_body_footSize",
    "sd_body_footSize_neg",
    "sd_species_elf",
    "sd_species_dwarf",
    "sd_species_halfling",
    "sd_species_orc",
    "sd_species_cyborg",
    "sd_species_alien",
)

EYEBROW_SPECS: List[dict] = [
    {"id": "eyebrow-natural", "label": "Natürlich"},
    {"id": "eyebrow-thick", "label": "Dicht"},
    {"id": "eyebrow-arched", "label": "Geschwungen"},
    {"id": "eyebrow-sharp", "label": "Markant"},
    {"id": "eyebrow-scarred", "label": "Vernarbt"},
    {"id": "eyebrow-noble", "label": "Edel"},
]

HEAD_MORPH_KEYS: Tuple[str, ...] = (
    "sd_body_height",
    "sd_body_height_neg",
    "sd_body_headSize",
    "sd_body_headSize_neg",
    "sd_species_elf",
    "sd_species_dwarf",
    "sd_species_halfling",
    "sd_species_orc",
    "sd_species_cyborg",
    "sd_species_alien",
)

# ---------------------------------------------------------------------------
# Strict CC0-1.0 License Verification Gate
# ---------------------------------------------------------------------------


def verify_cc0_mhclo(mhclo_path: Path) -> Dict[str, str]:
    """Fail-fast unless leading header declares exact CC0 / CC0-1.0 with zero conflicting licenses."""
    if not mhclo_path.exists():
        raise FileNotFoundError(f"Missing CC0 asset: {mhclo_path}")
    text = mhclo_path.read_text(encoding="utf-8", errors="ignore")
    # Collect ONLY leading comment header lines (stop at first non-empty non-comment line).
    header_lines: List[str] = []
    for raw in text.splitlines():
        stripped = raw.strip()
        if not stripped:
            continue
        if stripped.startswith("#"):
            header_lines.append(stripped)
            continue
        break
    header_low = "\n".join(header_lines).lower()
    if re.search(
        r"(agpl|lgpl|gpl|cc[-_ /]?(?:by|nc|nd|sa)|attribution|sharealike|non[- ]?commercial|no[- ]?derivatives|all rights reserved|proprietary|\b(?:mit|apache|bsd|mpl|isc)\b)",
        header_low,
    ):
        raise RuntimeError(f"LICENSE VIOLATION (non-CC0 token detected) in {mhclo_path}")

    explicit_licenses: List[str] = []
    author = "MakeHuman Community"
    found_author = False
    for line in header_lines:
        ml = re.match(r"^#\s*license\s*[: ]+\s*(.+?)\s*$", line, flags=re.I)
        if ml:
            explicit_licenses.append(ml.group(1).strip().lower())
        ma = re.match(r"^#\s*author\s*[: ]+\s*(.+?)\s*$", line, flags=re.I)
        if ma and not found_author:
            cleaned = ma.group(1).strip()
            if cleaned and cleaned.lower() != "unknown":
                author = cleaned
                found_author = True

    if explicit_licenses:
        # Never allow prose to override explicit # license line(s); every line must match CC0.
        for lic_val in explicit_licenses:
            if not re.match(r"^cc[- ]?0(?:[- ]1\.0)?$", lic_val):
                raise RuntimeError(
                    f"LICENSE VIOLATION (non-CC0 explicit license: {lic_val!r}) in {mhclo_path}"
                )
    else:
        ok_prose = any(
            not re.search(r"\b(?:not|never|no)\b", ln)
            and bool(
                re.search(r"explicitly released as cc0", ln)
                or re.search(r"^#\s*[^#\n]+?\s+-\s*cc[- ]?0(?:[- ]1\.0)?\s*$", ln)
            )
            for ln in (l.lower() for l in header_lines)
        )
        if not ok_prose:
            raise RuntimeError(
                f"LICENSE VIOLATION (missing or ambiguous CC0 license header) in {mhclo_path}"
            )
    if not found_author:
        print(f"[INFO] Generic author fallback for {mhclo_path.name}")
    return {"license": "CC0-1.0", "author": author}


# ---------------------------------------------------------------------------
# CLI Argument Parsing
# ---------------------------------------------------------------------------


def parse_args() -> dict:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    assets_dir: Optional[Path] = None
    out_root: Optional[Path] = None
    tex_cache: Optional[Path] = None
    allow_untextured = False
    variants = ["masculine", "feminine", "neutral"]
    only_cat: Optional[str] = None
    only_ids: Optional[set] = None
    export_scalp_caps_dir: Optional[Path] = None
    stylized_prototype_masculine = False
    stylized_prototype_mira_oren = False
    cc08a_hair_cards = False
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--assets-dir" and i + 1 < len(argv):
            assets_dir = Path(argv[i + 1]).resolve()
            i += 2
        elif a == "--out-root" and i + 1 < len(argv):
            out_root = Path(argv[i + 1]).resolve()
            i += 2
        elif a == "--tex-cache" and i + 1 < len(argv):
            tex_cache = Path(argv[i + 1]).resolve()
            i += 2
        elif a == "--allow-untextured":
            allow_untextured = True
            i += 1
        elif a == "--export-scalp-caps-only" and i + 1 < len(argv):
            export_scalp_caps_dir = Path(argv[i + 1]).resolve()
            i += 2
        elif a == "--stylized-prototype-masculine":
            stylized_prototype_masculine = True
            i += 1
        elif a == "--stylized-prototype-mira-oren":
            # CC-07: Mira Kell (short/feminine) + Oren Vask (short/masculine, beard-full/masculine) ONLY
            stylized_prototype_masculine = True
            stylized_prototype_mira_oren = True
            i += 1
        elif a == "--cc08a-hair-cards":
            # CC-08A STOP-RULE: short/{fem,masc}, long/{all 3}, ponytail-tech/{all 3}, beard-full/{all 3}
            cc08a_hair_cards = True
            i += 1
        elif a == "--variants" and i + 1 < len(argv):
            variants = [v.strip() for v in argv[i + 1].split(",") if v.strip()]
            i += 2
        elif a == "--only-category" and i + 1 < len(argv):
            only_cat = argv[i + 1].strip()
            if only_cat not in {"outfits", "hair", "beard", "eyebrows", "props"}:
                raise SystemExit(f"Invalid --only-category: {only_cat!r} (expected outfits|hair|beard|eyebrows|props)")
            i += 2
        elif a == "--only-ids" and i + 1 < len(argv):
            only_ids = {s.strip() for s in argv[i + 1].split(",") if s.strip()}
            i += 2
        else:
            raise SystemExit(f"Unknown CLI argument: {a!r}")
    if not assets_dir or not out_root:
        raise SystemExit("Usage: --assets-dir <dir> --out-root <public/assets/avatars> --tex-cache <dir>")
    if not tex_cache and not allow_untextured:
        raise SystemExit("Missing --tex-cache <dir> (pass --allow-untextured to intentionally build untextured GLBs)")
    return {
        "assets_dir": assets_dir,
        "out_root": out_root,
        "tex_cache": tex_cache,
        "allow_untextured": allow_untextured,
        "export_scalp_caps_dir": export_scalp_caps_dir,
        "stylized_prototype_masculine": stylized_prototype_masculine,
        "stylized_prototype_mira_oren": stylized_prototype_mira_oren,
        "cc08a_hair_cards": cc08a_hair_cards,
        "variants": variants,
        "only_cat": only_cat,
        "only_ids": only_ids,
    }


# ---------------------------------------------------------------------------
# Stylized PBR Material Helpers (Palworld x Overwatch 2 soft-real)
# ---------------------------------------------------------------------------


def make_mat(
    name: str,
    color: Tuple[float, float, float],
    *,
    roughness: float = 0.62,
    metallic: float = 0.0,
    emission: Optional[Tuple[float, float, float]] = None,
    emission_strength: float = 0.0,
    alpha: float = 1.0,
    double_sided: bool = False,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = not double_sided
    nodes = mat.node_tree.nodes
    bsdf = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (color[0], color[1], color[2], alpha)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Alpha" in bsdf.inputs and alpha < 0.999:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"
    if emission is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (emission[0], emission[1], emission[2], 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


_IMAGE_CACHE: Dict[Tuple[str, str], bpy.types.Image] = {}


def resolve_cached_texture(tex_cache: Optional[Path], rel_name: Optional[str]) -> Optional[str]:
    """Strictly resolve a relative filename inside tex_cache, rejecting symlinks and traversal."""
    if not tex_cache or not rel_name:
        return None
    p = Path(rel_name)
    if p.is_absolute() or ".." in p.parts:
        raise RuntimeError(f"Unsafe tex_index.json path rejected: {rel_name!r}")
    cand = tex_cache / p
    if cand.is_symlink():
        raise RuntimeError(f"Symlink texture rejected in tex_cache: {cand}")
    resolved = cand.resolve()
    if not resolved.is_relative_to(tex_cache.resolve()) or not resolved.is_file():
        raise RuntimeError(f"Texture missing or escapes tex_cache ({tex_cache}): {resolved}")
    return str(resolved)


def load_packed_image(path_str: str, colorspace: str = "sRGB") -> bpy.types.Image:
    canon = str(Path(path_str).resolve())
    key = (canon, colorspace)
    cached = _IMAGE_CACHE.get(key)
    if cached is not None:
        try:
            if cached.name in bpy.data.images:
                return cached
        except ReferenceError:
            _IMAGE_CACHE.pop(key, None)
    img = bpy.data.images.load(canon, check_existing=False)
    img.colorspace_settings.name = colorspace
    img.pack()
    _IMAGE_CACHE[key] = img
    return img


def get_or_create_gltf_output_group() -> bpy.types.NodeTree:
    ng = bpy.data.node_groups.get("glTF Material Output")
    if ng is None:
        ng = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        ng.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    return ng


def wire_orm_and_normal(
    mat: bpy.types.Material,
    *,
    orm_path: Optional[str] = None,
    normal_path: Optional[str] = None,
    normal_strength: float = 0.65,
    sheen_weight: float = 0.0,
    sheen_roughness: float = 0.72,
) -> None:
    """Wire packed glTF ORM (R=AO, G=Roughness, B=Metallic) via SeparateColor + NormalMap."""
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        return
    if orm_path:
        otex = nodes.new("ShaderNodeTexImage")
        otex.image = load_packed_image(orm_path, "Non-Color")
        sep = nodes.new("ShaderNodeSeparateColor")
        links.new(otex.outputs["Color"], sep.inputs["Color"])
        links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
        gltf_out = nodes.new("ShaderNodeGroup")
        gltf_out.node_tree = get_or_create_gltf_output_group()
        links.new(sep.outputs["Red"], gltf_out.inputs["Occlusion"])
    if normal_path:
        ntex = nodes.new("ShaderNodeTexImage")
        ntex.image = load_packed_image(normal_path, "Non-Color")
        nmap = nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = normal_strength
        links.new(ntex.outputs["Color"], nmap.inputs["Color"])
        links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    if sheen_weight > 0.0 and "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen_weight
        if "Sheen Tint" in bsdf.inputs:
            # Blender 5.0 glTF exports Sheen Tint unscaled by Sheen Weight; scale color directly.
            st = bsdf.inputs["Sheen Tint"]
            if len(st.default_value) == 4:
                st.default_value = (sheen_weight, sheen_weight, sheen_weight, 1.0)
            else:
                st.default_value = sheen_weight
        if "Sheen Roughness" in bsdf.inputs:
            bsdf.inputs["Sheen Roughness"].default_value = sheen_roughness


def make_hair_material(
    name: str = "Hair",
    base: Tuple[float, float, float] = (0.28, 0.21, 0.16),
    *,
    tex_entry: Optional[dict] = None,
    strand_tex: Optional[Dict[str, Path]] = None,
) -> bpy.types.Material:
    """Named 'Hair' or 'Beard' so CC-02 AvatarCreatorShaderRuntime tints it live!"""
    has_alpha = bool(tex_entry and tex_entry.get("hasAlpha"))
    mat = make_mat(name, base, roughness=0.58, metallic=0.0, double_sided=True)
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    diff_path = None
    if has_alpha and tex_entry and tex_entry.get("diffuse"):
        diff_path = str(tex_entry["diffuse"])
    elif strand_tex and strand_tex.get("albedo"):
        diff_path = str(strand_tex["albedo"])
    elif tex_entry and tex_entry.get("diffuse"):
        diff_path = str(tex_entry["diffuse"])
    if diff_path:
        tex_node = nodes.new("ShaderNodeTexImage")
        tex_node.image = load_packed_image(diff_path, "sRGB")
        links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
        # Neutralize Base Color factor to white so runtime tints texture cleanly
        bsdf.inputs["Base Color"].default_value = (1.0, 1.0, 1.0, 1.0)
        if has_alpha and tex_entry and tex_entry.get("diffuse"):
            links.new(tex_node.outputs["Alpha"], bsdf.inputs["Alpha"])
            if hasattr(mat, "blend_method"):
                mat.blend_method = "CLIP"
            if hasattr(mat, "alpha_threshold"):
                mat.alpha_threshold = 0.42
            if hasattr(mat, "surface_render_method"):
                mat.surface_render_method = "DITHERED"
    orm_path = (
        str(strand_tex["orm"])
        if (strand_tex and strand_tex.get("orm"))
        else (str(tex_entry["orm"]) if (tex_entry and tex_entry.get("orm")) else None)
    )
    norm_path = (
        str(tex_entry["normal"])
        if (tex_entry and tex_entry.get("normal"))
        else (str(strand_tex["normal"]) if (strand_tex and strand_tex.get("normal")) else None)
    )
    wire_orm_and_normal(
        mat,
        orm_path=orm_path,
        normal_path=norm_path,
        normal_strength=0.45 if (tex_entry and tex_entry.get("normal")) else 0.72,
        sheen_weight=0.0,
    )
    return mat


def make_garment_pbr_material(
    name: str,
    *,
    diffuse_path: Optional[str] = None,
    normal_path: Optional[str] = None,
    orm_path: Optional[str] = None,
    fallback_color: Tuple[float, float, float] = (0.35, 0.35, 0.38),
    roughness: float = 0.72,
    metallic: float = 0.06,
    normal_strength: float = 0.65,
    sheen_weight: float = 0.0,
    double_sided: bool = True,
) -> bpy.types.Material:
    mat = make_mat(name, fallback_color, roughness=roughness, metallic=metallic, double_sided=double_sided)
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    if diffuse_path:
        dtex = nodes.new("ShaderNodeTexImage")
        dtex.image = load_packed_image(diffuse_path, "sRGB")
        links.new(dtex.outputs["Color"], bsdf.inputs["Base Color"])
    wire_orm_and_normal(
        mat,
        orm_path=orm_path,
        normal_path=normal_path,
        normal_strength=normal_strength,
        sheen_weight=sheen_weight,
    )
    return mat


def resolve_piece_material_params(
    outfit_id: str,
    spec: dict,
    mrel: str,
    tex_index: Optional[dict],
) -> bpy.types.Material:
    """Assign distinct CC0 PBR material zones per garment piece (tunic != pants != boots != plate)."""
    garments = (tex_index or {}).get("garments", {})
    graded = (tex_index or {}).get("graded", {})
    proc_norms = (tex_index or {}).get("procNormals", {})
    proc_orms = (tex_index or {}).get("procOrms", {})
    g_entry = garments.get(mrel, {})
    mlow = mrel.lower()

    is_shoe = "shoes" in mlow or "boots" in mlow
    is_pants = "pants" in mlow
    is_plate = "scifi-armor" in mlow
    is_hero_underlay = "hero_suit_" in mlow

    diff = g_entry.get("diffuse")
    norm = g_entry.get("normal")
    orm = g_entry.get("orm") or proc_orms.get("metal" if is_plate else ("leather" if is_shoe else "cloth"))
    sheen_weight = 0.0

    roughness = spec.get("roughness", 0.72)
    metallic = spec.get("metallic", 0.06)
    zone_tag = "main"

    if outfit_id == "robe" and "donitz_monk_robe" in mlow:
        diff = graded.get("robe", diff)
        orm = proc_orms.get("cloth", orm)
        sheen_weight = 0.10
        roughness, metallic, zone_tag = 0.78, 0.04, "robe"
    elif outfit_id == "ranger-cloak" and "donitz_monk_robe" in mlow:
        diff = graded.get("ranger-cloak", diff)
        orm = proc_orms.get("cloth", orm)
        sheen_weight = 0.10
        roughness, metallic, zone_tag = 0.82, 0.02, "cloak"
    elif outfit_id == "monk-wraps" and "donitz_monk_robe" in mlow:
        diff = graded.get("monk-wraps", diff)
        orm = proc_orms.get("cloth", orm)
        sheen_weight = 0.08
        roughness, metallic, zone_tag = 0.84, 0.02, "wraps"
    elif outfit_id == "noble" and "elegantsuit" in mlow:
        diff = graded.get("noble-fem" if "female_" in mlow else "noble-masc", diff)
        orm = proc_orms.get("cloth", orm)
        sheen_weight = 0.06
        roughness, metallic, zone_tag = 0.62, 0.12, "noble"
    elif outfit_id == "corpo-suit" and "toigo_" in mlow:
        diff = graded.get("corpo-fem" if "female_" in mlow else "corpo-masc", diff)
        orm = proc_orms.get("cloth", orm)
        sheen_weight = 0.06
        roughness, metallic, zone_tag = 0.44, 0.18, "corpo"
    elif outfit_id == "flight-suit" and is_hero_underlay:
        diff = graded.get("flight-base", diff)
        orm = proc_orms.get("leather", orm)
        roughness, metallic, zone_tag = 0.50, 0.22, "flight"
    elif outfit_id == "void-cloak" and is_hero_underlay:
        diff = graded.get("void-base", diff)
        orm = proc_orms.get("cloth", orm)
        sheen_weight = 0.06
        roughness, metallic, zone_tag = 0.58, 0.18, "void_under"
    elif outfit_id == "street-synth" and is_hero_underlay:
        diff = graded.get("street-base", diff)
        orm = proc_orms.get("leather", orm)
        roughness, metallic, zone_tag = 0.56, 0.0, "synth"
    elif outfit_id == "leather":
        if "tunic" in mlow:
            orm = proc_orms.get("leather", orm)
            roughness, metallic, zone_tag = 0.56, 0.08, "tunic"
        elif is_pants:
            orm = proc_orms.get("cloth", orm)
            sheen_weight = 0.06
            roughness, metallic, zone_tag = 0.84, 0.02, "pants"
        elif is_shoe:
            orm = proc_orms.get("leather", orm)
            roughness, metallic, zone_tag = 0.48, 0.10, "boots"
    elif outfit_id == "armor" and is_plate:
        diff = None
        orm = proc_orms.get("metal", orm)
        roughness, metallic, zone_tag = 0.32, 0.86, "plate"
        norm = norm or proc_norms.get("metal")
    elif is_plate:
        orm = proc_orms.get("metal", orm)
        roughness, metallic, zone_tag = 0.36, 0.84, "plate"
        norm = norm or proc_norms.get("metal")
    elif outfit_id == "armor" and is_hero_underlay:
        diff = graded.get("street-base", diff)
        orm = proc_orms.get("cloth", orm)
        sheen_weight = 0.06
        roughness, metallic, zone_tag = 0.78, 0.08, "gambeson"
        norm = proc_norms.get("cloth", norm)
    elif outfit_id == "marine-armor" and is_hero_underlay:
        diff = graded.get("flight-base", diff)
        orm = proc_orms.get("leather", orm)
        roughness, metallic, zone_tag = 0.62, 0.24, "underarmor"
    elif is_shoe:
        orm = proc_orms.get("leather", orm)
        roughness, metallic, zone_tag = 0.48, 0.10, "boots"
    elif not is_plate and not is_shoe:
        orm = orm or proc_orms.get("cloth")
        sheen_weight = 0.06

    return make_garment_pbr_material(
        f"Outfit_{outfit_id}_{zone_tag}",
        diffuse_path=diff,
        normal_path=norm,
        orm_path=orm,
        fallback_color=spec["color"],
        roughness=roughness,
        metallic=metallic,
        normal_strength=0.35 if is_plate else 0.42,
        sheen_weight=sheen_weight,
        double_sided=True,
    )


# ---------------------------------------------------------------------------
# Catalog Definitions (strictly audited CC0-1.0 sources)
# ---------------------------------------------------------------------------

HAIR_SPECS: List[dict] = [
    {"id": "short", "label": "Kurz", "mhclo": "hair/short01/short01.mhclo", "decimate": 0.72},
    {"id": "long", "label": "Lang", "mhclo": "hair/long01/long01.mhclo", "decimate": 0.62},
    {"id": "braided", "label": "Geflochten", "mhclo": "hair/braid01/braid01.mhclo", "decimate": 0.62},
    {"id": "wild", "label": "Wild", "mhclo": "hair/cortu_shaggy_green_hair/cortu_shaggy_green_hair.mhclo", "decimate": 0.55},
    {"id": "topknot", "label": "Topknot", "mhclo": "hair/ponytail01/ponytail01.mhclo", "decimate": 0.68},
    {"id": "silver-cascade", "label": "Silberkaskade", "mhclo": "hair/faydaen_hair_1/faydaen_hair_1.mhclo", "decimate": 0.58},
    {"id": "warrior-mohawk", "label": "Kriegs-Iro", "mhclo": "hair/short04/short04.mhclo", "decimate": 0.72},
    {"id": "dwarf-braids", "label": "Zwergenzöpfe", "mhclo": "hair/bob02/bob02.mhclo", "decimate": 0.65},
    {"id": "mage-hood-hair", "label": "Magierfrisur", "mhclo": "hair/toigo_curled_under_bob_with_bangs/toigo_curled_under_bob_with_bangs.mhclo", "decimate": 0.55},
    {"id": "buzz-undercut", "label": "Undercut", "mhclo": "hair/cortu_short_messy_hair/cortu_short_messy_hair.mhclo", "decimate": 0.60},
    {"id": "neon-spikes", "label": "Neon-Spikes", "mhclo": "hair/short03/short03.mhclo", "decimate": 0.72},
    {"id": "data-cables", "label": "Datenkabel", "mhclo": "hair/short02/short02.mhclo", "decimate": 0.72, "data_cables": True},
    {"id": "zero-g-float", "label": "Zero-G", "mhclo": "hair/cortu_strawberry_cloud_hair/cortu_strawberry_cloud_hair.mhclo", "decimate": 0.55},
    {"id": "crew-cut", "label": "Crew Cut", "mhclo": "hair/short02/short02.mhclo", "decimate": 0.75},
    {"id": "ponytail-tech", "label": "Tech-Pferdeschwanz", "mhclo": "hair/culturalibre_hair_05/culturalibre_hair_05.mhclo", "decimate": 0.60},
]

BEARD_SPECS: List[dict] = [
    {"id": "beard-short", "label": "Kurzer Bart", "mhclo": "clothes/culturalibre_faun_beard/culturalibre_faun_beard.mhclo", "decimate": 0.75},
    {"id": "beard-full", "label": "Vollbart", "mhclo": "clothes/rehmanpolanski_beard_viking/rehmanpolanski_beard_viking.mhclo", "decimate": 0.70},
    {"id": "beard-braided", "label": "Flechtbart", "mhclo": "clothes/rehmanpolanski_beard_viking/rehmanpolanski_beard_viking.mhclo", "decimate": 0.70},
    {"id": "goatee", "label": "Kinnbart", "mhclo": "clothes/culturalibre_faun_beard/culturalibre_faun_beard.mhclo", "decimate": 0.75},
    {"id": "stubble-cyber", "label": "Cyber-Stoppel", "mhclo": "clothes/rehmanpolanski_moustache_viking/rehmanpolanski_moustache_viking.mhclo", "decimate": 0.75, "cyber_chin": True},
    {"id": "mustache-thin", "label": "Schnurrbart", "mhclo": "clothes/rehmanpolanski_moustache_viking/rehmanpolanski_moustache_viking.mhclo", "decimate": 0.80},
]

OUTFIT_SPECS: List[dict] = [
    {
        "id": "robe",
        "label": "Magierrobe",
        "mhclo": ["clothes/donitz_monk_robe/donitz_monk_robe.mhclo"],
        "hideRegions": ["torso", "arms", "legs"],
        "color": (0.04, 0.24, 0.34),
        "accent": (0.86, 0.63, 0.22),
        "roughness": 0.72,
        "metallic": 0.08,
        "decimate": 0.42,
        "push": 0.008,
        "detail": "mage_robe",
    },
    {
        "id": "armor",
        "label": "Plattenrüstung",
        "mhclo": [
            "clothes/culturalibre_hero_suit_1/culturalibre_hero_suit_1.mhclo",
            "clothes/matcreator_mc-scifi-armor_guardian/matcreator_mc-scifi-armor_guardian.mhclo",
        ],
        "hideRegions": ["torso", "legs", "feet"],
        "color": (0.34, 0.38, 0.44),
        "accent": (0.85, 0.64, 0.24),
        "roughness": 0.32,
        "metallic": 0.80,
        "decimate": 0.42,
        "prune_noise": 0.0012,
        "push": 0.009,
        "detail": "fantasy_plate",
    },
    {
        "id": "leather",
        "label": "Lederwams",
        "mhclo": [
            "clothes/rehmanpolanski_viking_tunic/rehmanpolanski_viking_tunic.mhclo",
            "clothes/rehmanpolanski_viking_pants/rehmanpolanski_viking_pants.mhclo",
            "clothes/rehmanpolanski_viking_boots/rehmanpolanski_viking_boots.mhclo",
        ],
        "hideRegions": ["torso", "legs", "feet"],
        "color": (0.28, 0.16, 0.09),
        "accent": (0.76, 0.55, 0.24),
        "roughness": 0.58,
        "metallic": 0.10,
        "decimate": 0.55,
        "push": 0.008,
    },
    {
        "id": "noble",
        "label": "Adelsgewand",
        "mhclo": ["clothes/female_elegantsuit01/female_elegantsuit01.mhclo", "clothes/shoes03/shoes03.mhclo"],
        "mhclo_masculine": ["clothes/male_elegantsuit01/male_elegantsuit01.mhclo", "clothes/shoes01/shoes01.mhclo"],
        "hideRegions": ["torso", "arms", "feet"],
        "hideRegions_masculine": ["torso", "arms", "legs", "feet"],
        "color": (0.30, 0.08, 0.16),
        "accent": (0.86, 0.64, 0.22),
        "roughness": 0.58,
        "metallic": 0.12,
        "decimate": 0.58,
        "push": 0.007,
        "detail": "noble_trim",
    },
    {
        "id": "ranger-cloak",
        "label": "Waldläufer",
        "mhclo": [
            "clothes/donitz_monk_robe/donitz_monk_robe.mhclo",
            "clothes/donitz_monk_robe_hood/donitz_monk_robe_hood.mhclo",
        ],
        "hideRegions": ["torso", "arms", "legs"],
        "color": (0.10, 0.24, 0.13),
        "accent": (0.45, 0.30, 0.16),
        "roughness": 0.78,
        "metallic": 0.04,
        "decimate": 0.42,
        "push": 0.009,
    },
    {
        "id": "monk-wraps",
        "label": "Mönchsbinden",
        "mhclo": ["clothes/donitz_monk_robe/donitz_monk_robe.mhclo"],
        "hideRegions": ["torso", "arms", "legs"],
        "color": (0.58, 0.47, 0.34),
        "accent": (0.58, 0.16, 0.14),
        "roughness": 0.80,
        "metallic": 0.02,
        "decimate": 0.40,
        "push": 0.008,
    },
    {
        "id": "casual",
        "label": "Alltag",
        "mhclo": ["clothes/female_casualsuit01/female_casualsuit01.mhclo", "clothes/shoes02/shoes02.mhclo"],
        "mhclo_masculine": ["clothes/male_casualsuit01/male_casualsuit01.mhclo", "clothes/shoes02/shoes02.mhclo"],
        "hideRegions": ["torso", "arms", "legs", "feet"],
        "hideRegions_feminine": ["torso", "legs", "feet"],
        "hideRegions_neutral": ["torso", "legs", "feet"],
        "color": (0.18, 0.28, 0.38),
        "accent": (0.72, 0.76, 0.82),
        "roughness": 0.72,
        "metallic": 0.04,
        "decimate": 0.60,
        "push": 0.007,
    },
    {
        "id": "flight-suit",
        "label": "Fluganzug",
        "mhclo": ["clothes/culturalibre_hero_suit_2/culturalibre_hero_suit_2.mhclo", "clothes/shoes04/shoes04.mhclo"],
        "hideRegions": ["torso", "arms", "legs", "feet"],
        "color": (0.12, 0.22, 0.36),
        "accent": (0.95, 0.56, 0.16),
        "roughness": 0.45,
        "metallic": 0.28,
        "decimate": 0.52,
        "push": 0.007,
        "detail": "cyber_collar",
    },
    {
        "id": "corpo-suit",
        "label": "Corpo-Anzug",
        "mhclo": ["clothes/toigo_female_suit/toigo_female_suit.mhclo", "clothes/shoes03/shoes03.mhclo"],
        "mhclo_masculine": ["clothes/toigo_male_suit_tie_and_jacket/toigo_male_suit_tie_and_jacket.mhclo", "clothes/shoes01/shoes01.mhclo"],
        "hideRegions": ["torso", "arms", "legs", "feet"],
        "color": (0.07, 0.09, 0.13),
        "accent": (0.13, 0.83, 0.93),
        "roughness": 0.42,
        "metallic": 0.20,
        "decimate": 0.55,
        "push": 0.007,
        "detail": "corpo_accent",
    },
    {
        "id": "street-synth",
        "label": "Street Synth",
        "mhclo": ["clothes/culturalibre_hero_suit_1/culturalibre_hero_suit_1.mhclo", "clothes/shoes04/shoes04.mhclo"],
        "hideRegions": ["torso", "arms", "legs", "feet"],
        "color": (0.07, 0.09, 0.13),
        "accent": (0.08, 0.88, 0.96),
        "roughness": 0.34,
        "metallic": 0.46,
        "decimate": 0.52,
        "push": 0.007,
        "detail": "street_synth",
    },
    {
        "id": "marine-armor",
        "label": "Marine-Panzer",
        "mhclo": [
            "clothes/culturalibre_hero_suit_2/culturalibre_hero_suit_2.mhclo",
            "clothes/matcreator_mc-scifi-armor_guardian/matcreator_mc-scifi-armor_guardian.mhclo",
        ],
        "hideRegions": ["torso", "legs", "feet"],
        "color": (0.14, 0.18, 0.24),
        "accent": (0.13, 0.83, 0.93),
        "roughness": 0.30,
        "metallic": 0.78,
        "decimate": 0.42,
        "push": 0.010,
        "detail": "marine_core",
    },
    {
        "id": "lab-coat",
        "label": "Laborkittel",
        "mhclo": ["clothes/male_worksuit01/male_worksuit01.mhclo", "clothes/shoes02/shoes02.mhclo"],
        "hideRegions": ["torso", "arms", "legs", "feet"],
        "color": (0.80, 0.83, 0.86),
        "accent": (0.13, 0.83, 0.93),
        "roughness": 0.68,
        "metallic": 0.05,
        "decimate": 0.55,
        "push": 0.008,
        "detail": "corpo_accent",
    },
    {
        "id": "void-cloak",
        "label": "Void-Mantel",
        "mhclo": [
            "clothes/culturalibre_hero_suit_3/culturalibre_hero_suit_3.mhclo",
            "clothes/matcreator_mc-scifi-armor_jupiter7/matcreator_mc-scifi-armor_jupiter7.mhclo",
        ],
        "hideRegions": ["torso", "legs", "feet"],
        "color": (0.06, 0.05, 0.12),
        "accent": (0.68, 0.38, 0.96),
        "roughness": 0.35,
        "metallic": 0.62,
        "decimate": 0.30,
        "prune_noise": 0.0016,
        "push": 0.009,
        "detail": "void_trim",
    },
    # CC-09B canonical Terra Cona hero starter outfits (100% procedural CC0-1.0, weapon- & item-free)
    {
        "id": "mira-coat",
        "label": "Salzwege-Mantel",
        "terra_cona_procedural": True,
        "hideRegions": ["legs", "feet"],
    },
    {
        "id": "oren-brigandine",
        "label": "Schatten-Brigandine",
        "terra_cona_procedural": True,
        "hideRegions": ["torso", "arms", "legs", "feet"],
    },
    {
        "id": "brenna-cuirass",
        "label": "Schmiede-Kürass",
        "terra_cona_procedural": True,
        "hideRegions": ["torso", "legs", "feet"],
    },
    {
        "id": "selino-diplomat",
        "label": "Gesandten-Mantel",
        "terra_cona_procedural": True,
        "hideRegions": ["legs", "feet"],
    },
]


# ---------------------------------------------------------------------------
# Mesh Processing: Shape-Key Transfer, Weight Cleanup, Normal Push, Decimate
# ---------------------------------------------------------------------------


def build_body_kdtree(body: bpy.types.Object) -> Tuple[KDTree, List[Vector]]:
    basis = body.data.shape_keys.key_blocks["Basis"] if body.data.shape_keys else None
    n = len(body.data.vertices)
    kd = KDTree(n)
    coords: List[Vector] = []
    for i in range(n):
        co = basis.data[i].co.copy() if basis else body.data.vertices[i].co.copy()
        kd.insert(co, i)
        coords.append(co)
    kd.balance()
    return kd, coords


def build_head_kdtree(body: bpy.types.Object, lm: Dict[str, Vector]) -> Tuple[KDTree, List[int], Vector, Vector]:
    """Dedicated KDTree over Body_Base head/neck skin vertices (no helpers/eyes/teeth/tongue)."""
    basis = body.data.shape_keys.key_blocks["Basis"] if body.data.shape_keys else None
    body_vg = body.vertex_groups.get("body")
    cutoff_z = lm["neck_base"].z - 0.04
    pts: List[int] = []
    for i, v in enumerate(body.data.vertices):
        co = basis.data[i].co if basis else v.co
        if co.z < cutoff_z:
            continue
        if body_vg and not any(g.group == body_vg.index and g.weight > 0.5 for g in v.groups):
            continue
        pts.append(i)
    if not pts:
        raise ValueError("build_head_kdtree found zero head vertices on Body_Base")
    kd_head = KDTree(len(pts))
    xs, ys, zs = [], [], []
    for body_idx in pts:
        co = basis.data[body_idx].co if basis else body.data.vertices[body_idx].co
        kd_head.insert(co, body_idx)
        xs.append(co.x)
        ys.append(co.y)
        zs.append(co.z)
    kd_head.balance()
    b_min = Vector((min(xs), min(ys), min(zs)))
    b_max = Vector((max(xs), max(ys), max(zs)))
    return kd_head, pts, b_min, b_max


def compute_head_bbox_affine(
    src_sk,
    head_indices: Sequence[int],
    basis_min: Vector,
    basis_max: Vector,
) -> Tuple[Vector, Vector, Vector, float]:
    """Compute per-key head bounding-box center shift + per-axis scale relative to Basis."""
    basis_center = (basis_min + basis_max) * 0.5
    basis_size = Vector((
        max(0.05, basis_max.x - basis_min.x),
        max(0.05, basis_max.y - basis_min.y),
        max(0.05, basis_max.z - basis_min.z),
    ))
    xs = [src_sk.data[i].co.x for i in head_indices]
    ys = [src_sk.data[i].co.y for i in head_indices]
    zs = [src_sk.data[i].co.z for i in head_indices]
    k_min = Vector((min(xs), min(ys), min(zs)))
    k_max = Vector((max(xs), max(ys), max(zs)))
    k_center = (k_min + k_max) * 0.5
    k_size = Vector((
        max(0.05, k_max.x - k_min.x),
        max(0.05, k_max.y - k_min.y),
        max(0.05, k_max.z - k_min.z),
    ))
    scale = Vector((k_size.x / basis_size.x, k_size.y / basis_size.y, k_size.z / basis_size.z))
    shift = k_center - basis_center
    max_delta = max(
        shift.length,
        abs(scale.x - 1.0) * basis_size.x,
        abs(scale.y - 1.0) * basis_size.y,
        abs(scale.z - 1.0) * basis_size.z,
    )
    return basis_center, shift, scale, max_delta


def transfer_shape_keys_knn(
    target: bpy.types.Object,
    body: bpy.types.Object,
    kd: KDTree,
    key_names: Sequence[str],
    *,
    k: int = 4,
    rigid_head_group: bool = False,
    head_ctx: Optional[Tuple[KDTree, List[int], Vector, Vector]] = None,
    head_affine_only: bool = False,
    prune_noise: float = 0.0,
) -> int:
    """Transfer Body_Base shape keys via inverse-distance k-NN or head-surface + bbox-affine blend."""
    if not body.data.shape_keys:
        return 0
    src_basis = body.data.shape_keys.key_blocks["Basis"]
    t_verts = target.data.vertices
    n_t = len(t_verts)
    if n_t == 0:
        return 0

    neighbors: List[List[Tuple[int, float]]] = []
    tip_blends: List[float] = []
    if head_affine_only:
        if head_ctx is None:
            raise ValueError("head_affine_only requires head_ctx")
    elif rigid_head_group and head_ctx is not None:
        kd_head = head_ctx[0]
        # Smooth k=12 inverse-distance-squared weighting against head/neck skin;
        # long hair tips (nearest dist > 0.05 m) smoothly blend toward head bbox affine scale.
        for v in t_verts:
            found = kd_head.find_n(v.co, 12)
            nearest = found[0][2] if found else 0.0
            t = max(0.0, min(1.0, (nearest - 0.05) / 0.08))
            tip_blends.append(t)
            inv_sum = 0.0
            row: List[Tuple[int, float]] = []
            for _, idx, dist in found:
                d_s = dist + 0.015
                w = 1.0 / (d_s * d_s)
                inv_sum += w
                row.append((idx, w))
            neighbors.append([(idx, w / inv_sum) for idx, w in row])
    else:
        for v in t_verts:
            found = kd.find_n(v.co, k)
            inv_sum = 0.0
            row = []
            for _, idx, dist in found:
                w = 1.0 / max(dist, 0.003)
                inv_sum += w
                row.append((idx, w))
            neighbors.append([(idx, w / inv_sum) for idx, w in row])

    if not target.data.shape_keys:
        target.shape_key_add(name="Basis", from_mix=False)
    t_basis = target.data.shape_keys.key_blocks["Basis"]
    base_buf = [0.0] * (n_t * 3)
    t_basis.data.foreach_get("co", base_buf)

    skip_thresh = 1e-5 if (rigid_head_group or head_affine_only) else 1e-4
    transferred = 0
    for key_name in key_names:
        src_sk = body.data.shape_keys.key_blocks.get(key_name)
        if src_sk is None:
            continue

        affine = None
        if head_ctx is not None and (rigid_head_group or head_affine_only):
            affine = compute_head_bbox_affine(src_sk, head_ctx[1], head_ctx[2], head_ctx[3])

        if head_affine_only:
            if affine is None:
                raise ValueError("Missing head affine transform")
            b_center, shift, scale, aff_max = affine
            if aff_max < skip_thresh:
                continue
            out_buf = base_buf.copy()
            for vi in range(n_t):
                b = vi * 3
                ox = base_buf[b] - b_center.x
                oy = base_buf[b + 1] - b_center.y
                oz = base_buf[b + 2] - b_center.z
                out_buf[b] = b_center.x + ox * scale.x + shift.x
                out_buf[b + 1] = b_center.y + oy * scale.y + shift.y
                out_buf[b + 2] = b_center.z + oz * scale.z + shift.z
        else:
            deltas: Dict[int, Vector] = {}
            max_d = 0.0
            for row in neighbors:
                for sidx, _ in row:
                    if sidx not in deltas:
                        d = src_sk.data[sidx].co - src_basis.data[sidx].co
                        deltas[sidx] = d
                        if d.length > max_d:
                            max_d = d.length
            aff_max = affine[3] if affine is not None else 0.0
            if max(max_d, aff_max) < skip_thresh:
                continue
            out_buf = base_buf.copy()
            for vi, row in enumerate(neighbors):
                dx = dy = dz = 0.0
                for sidx, w in row:
                    d = deltas[sidx]
                    dx += d.x * w
                    dy += d.y * w
                    dz += d.z * w
                if affine is not None and tip_blends:
                    tb = tip_blends[vi]
                    if tb > 0.0:
                        b_center, shift, scale, _ = affine
                        b = vi * 3
                        adx = (base_buf[b] - b_center.x) * (scale.x - 1.0) + shift.x
                        ady = (base_buf[b + 1] - b_center.y) * (scale.y - 1.0) + shift.y
                        adz = (base_buf[b + 2] - b_center.z) * (scale.z - 1.0) + shift.z
                        dx = dx * (1.0 - tb) + adx * tb
                        dy = dy * (1.0 - tb) + ady * tb
                        dz = dz * (1.0 - tb) + adz * tb
                if prune_noise > 0.0:
                    if dx * dx + dy * dy + dz * dz < prune_noise * prune_noise:
                        continue
                b = vi * 3
                out_buf[b] += dx
                out_buf[b + 1] += dy
                out_buf[b + 2] += dz

        dst_sk = target.shape_key_add(name=key_name, from_mix=False)
        dst_sk.data.foreach_set("co", out_buf)
        dst_sk.value = 0.0
        transferred += 1
    return transferred


def rename_vgroups_to_vrm(obj: bpy.types.Object) -> None:
    keep_vrm = set(GAME_ENGINE_TO_VRM_BONE.values()) | {"leftEye", "rightEye"}
    for vg in list(obj.vertex_groups):
        if vg.name in GAME_ENGINE_TO_VRM_BONE:
            vg.name = GAME_ENGINE_TO_VRM_BONE[vg.name]
        elif vg.name not in keep_vrm:
            obj.vertex_groups.remove(vg)


def ensure_skinned_to_rig(obj: bpy.types.Object, rig: bpy.types.Object, fallback_bone: str = "head") -> None:
    obj.parent = rig
    obj.matrix_parent_inverse = rig.matrix_world.inverted()
    if len(obj.vertex_groups) == 0:
        vg = obj.vertex_groups.new(name=fallback_bone)
        vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
    has_arm = any(m.type == "ARMATURE" for m in obj.modifiers)
    if not has_arm:
        mod = obj.modifiers.new("Armature", "ARMATURE")
        mod.object = rig


def push_along_normals(obj: bpy.types.Object, amount: float) -> None:
    if amount <= 0.0:
        return
    obj.data.update()
    for v in obj.data.vertices:
        v.co += v.normal * amount
    obj.data.update()


def apply_decimate_without_losing_shape_keys(
    obj: bpy.types.Object,
    ratio: float,
    *,
    max_verts: int = 2800,
) -> None:
    n_verts = len(obj.data.vertices)
    if n_verts < 800:
        return
    if obj.data.shape_keys:
        return  # Run BEFORE transferring shape keys!
    effective_ratio = min(ratio, float(max_verts) / float(max(1, n_verts)))
    if effective_ratio >= 0.98:
        return
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new("CC03_Decimate", "DECIMATE")
    mod.ratio = max(0.03, effective_ratio)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    # If boundary/UV seams blocked COLLAPSE from reaching max_verts, gently dissolve coplanar faces.
    if len(obj.data.vertices) > int(max_verts * 1.4):
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(12.0), verts=bm.verts, edges=bm.edges, delimit={"UV", "MATERIAL"})
        bm.normal_update()
        bm.to_mesh(obj.data)
        bm.free()
        obj.data.update()


def join_meshes(objs: List[bpy.types.Object], name: str) -> bpy.types.Object:
    if len(objs) == 1:
        objs[0].name = name
        objs[0].data.name = name
        return objs[0]
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = name
    joined.data.name = name
    return joined


# ---------------------------------------------------------------------------
# Blender-Authored Outfit Hero Details (collars, trims, belts, pauldrons, LEDs)
# ---------------------------------------------------------------------------


def make_bmesh_object(name: str, bm: bmesh.types.BMesh, mat: bpy.types.Material, bone_name: str, rig: bpy.types.Object) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    if len(bm.faces) > 0:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    vg = obj.vertex_groups.new(name=bone_name)
    vg.add(list(range(len(mesh.vertices))), 1.0, "REPLACE")
    ensure_skinned_to_rig(obj, rig, bone_name)
    return obj


def add_torus_ring(
    bm: bmesh.types.BMesh,
    center: Vector,
    rx: float,
    ry: float,
    tube_r: float,
    tilt_x: float = 0.0,
    segments: int = 24,
    tube_segs: int = 8,
    arc_start: float = 0.0,
    arc_end: float = math.tau,
    cap_ends: bool = False,
) -> None:
    rot = Euler((tilt_x, 0.0, 0.0)).to_matrix()
    rings = []
    closed = abs((arc_end - arc_start) - math.tau) < 1e-3
    steps = segments if closed else segments + 1
    for i in range(steps):
        t = arc_start + (arc_end - arc_start) * (i / segments)
        p = Vector((math.cos(t) * rx, math.sin(t) * ry, 0.0))
        tang = Vector((-math.sin(t) * rx, math.cos(t) * ry, 0.0)).normalized()
        up = Vector((0.0, 0.0, 1.0))
        out = tang.cross(up).normalized()
        ring_verts = []
        for j in range(tube_segs):
            a = math.tau * j / tube_segs
            off = out * (math.cos(a) * tube_r) + up * (math.sin(a) * tube_r)
            v = bm.verts.new(center + rot @ (p + off))
            ring_verts.append(v)
        rings.append(ring_verts)
    limit = len(rings) if closed else len(rings) - 1
    for i in range(limit):
        r0 = rings[i]
        r1 = rings[(i + 1) % len(rings)]
        for j in range(tube_segs):
            jn = (j + 1) % tube_segs
            bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
    if cap_ends and not closed and len(rings) >= 2:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])


def add_outfit_detail_parts(
    rig: bpy.types.Object,
    outfit_id: str,
    spec: dict,
    lm: Dict[str, Vector],
    garment_obj: Optional[bpy.types.Object] = None,
) -> List[bpy.types.Object]:
    detail = spec.get("detail")
    if not detail:
        return []
    parts: List[bpy.types.Object] = []
    neck_c = lm["neck_base"]
    chest_c = lm["chest_center"]
    waist_c = lm["waist_center"]
    sh_w = lm["shoulder_half_w"]
    chest_rx = lm["chest_rx"]
    chest_ry = lm["chest_ry"]
    waist_rx = lm["waist_rx"]
    waist_ry = lm["waist_ry"]

    accent = spec.get("accent", (0.85, 0.64, 0.24))
    is_scifi = detail in ("street_synth", "marine_core", "corpo_accent", "cyber_collar", "void_trim")

    if detail == "street_synth":
        # High sculpted cyberpunk collar + glowing cyan LED rim (no floating waist torus)
        bm = bmesh.new()
        add_torus_ring(bm, neck_c + Vector((0, 0.006, 0.018)), 0.084, 0.084, 0.018, tilt_x=0.18, segments=24, arc_start=-0.30, arc_end=math.pi + 0.30, cap_ends=True)
        mat_col = make_mat("Synth_Collar_Trim", (0.06, 0.08, 0.12), roughness=0.28, metallic=0.72)
        parts.append(make_bmesh_object(f"{outfit_id}_collar", bm, mat_col, "upperChest", rig))
        bm_led = bmesh.new()
        add_torus_ring(bm_led, neck_c + Vector((0, 0.006, 0.032)), 0.088, 0.088, 0.0045, tilt_x=0.18, segments=24, arc_start=-0.28, arc_end=math.pi + 0.28, cap_ends=True)
        mat_led = make_mat("Synth_Cyan_LED", accent, roughness=0.18, emission=accent, emission_strength=3.6)
        parts.append(make_bmesh_object(f"{outfit_id}_led", bm_led, mat_led, "upperChest", rig))

    elif detail == "mage_robe":
        # Fitted gold collar ring sitting flush on upper chest/shoulders (no floating waist torus — robe has sculpted rope belt)
        bm = bmesh.new()
        add_torus_ring(bm, neck_c + Vector((0, 0.008, -0.022)), 0.088, 0.082, 0.0095, tilt_x=0.22, segments=24)
        mat_gold = make_mat("Robe_Gold_Trim", accent, roughness=0.28, metallic=0.88)
        parts.append(make_bmesh_object(f"{outfit_id}_gold_trim", bm, mat_gold, "chest", rig))

    elif detail == "fantasy_plate":
        # Gold-trimmed pauldrons + collar trim (no floating waist torus)
        bm = bmesh.new()
        for side in (-1.0, 1.0):
            m = Matrix.Translation(Vector((side * (sh_w - 0.005), 0.0, lm["shoulder_z"] + 0.015)))
            bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=0.068, matrix=m @ Matrix.Diagonal((1.05, 0.92, 0.62, 1.0)))
        add_torus_ring(bm, neck_c + Vector((0, 0.006, -0.010)), 0.088, 0.085, 0.012, tilt_x=0.18, segments=16)
        mat_trim = make_mat("Plate_Gold_Trim", accent, roughness=0.26, metallic=0.90)
        parts.append(make_bmesh_object(f"{outfit_id}_plate_trim", bm, mat_trim, "upperChest", rig))

    elif detail == "marine_core":
        # Glowing cyan chest core + shoulder armor trim (no floating waist torus)
        bm_core = bmesh.new()
        m = Matrix.Translation(chest_c + Vector((0, -(chest_ry + 0.028), 0.055)))
        bmesh.ops.create_uvsphere(bm_core, u_segments=14, v_segments=10, radius=0.032, matrix=m @ Matrix.Diagonal((1.15, 0.45, 0.85, 1.0)))
        add_torus_ring(bm_core, neck_c + Vector((0, 0.0, 0.022)), 0.105, 0.105, 0.005, tilt_x=0.10, segments=22)
        mat_core = make_mat("Marine_Cyan_Core", accent, roughness=0.15, emission=accent, emission_strength=3.8)
        parts.append(make_bmesh_object(f"{outfit_id}_core", bm_core, mat_core, "upperChest", rig))

    elif detail == "void_trim":
        # Fitted collar trim + sleek arcane HDR glowing seams snapped to fitted garment surface (#1429 #26)
        bm = bmesh.new()
        add_torus_ring(bm, neck_c + Vector((0, 0.008, -0.012)), 0.078, 0.078, 0.0065, tilt_x=0.22, segments=22)
        mat_b = make_mat(f"{outfit_id}_Accent", accent, roughness=0.26, metallic=0.68)
        parts.append(make_bmesh_object(f"{outfit_id}_accent", bm, mat_b, "chest", rig))

        g_kd: Optional[KDTree] = None
        if garment_obj is not None and len(garment_obj.data.vertices) > 0:
            mw = garment_obj.matrix_world
            g_kd = KDTree(len(garment_obj.data.vertices))
            for gi, gv in enumerate(garment_obj.data.vertices):
                g_kd.insert(mw @ gv.co, gi)
            g_kd.balance()

        def snap_to_cloth(pt: Vector, offset_mm: float = 0.0022) -> Vector:
            if g_kd is None:
                return pt
            co, _idx, _dist = g_kd.find(pt)
            out_dir = Vector((pt.x, pt.y - chest_c.y, 0.0))
            if out_dir.length < 1e-4:
                out_dir = Vector((0.0, -1.0, 0.0))
            out_dir.normalize()
            return co + out_dir * offset_mm

        bm_seam = bmesh.new()
        for side in (-1.0, 1.0):
            s_pts = [
                snap_to_cloth(neck_c + Vector((side * 0.062, -0.042, -0.022))),
                snap_to_cloth(chest_c + Vector((side * 0.088, -(chest_ry + 0.012), 0.055))),
                snap_to_cloth(chest_c + Vector((side * 0.062, -(chest_ry + 0.014), -0.010))),
                snap_to_cloth(chest_c + Vector((side * 0.048, -(chest_ry + 0.016), -0.075))),
            ]
            make_curved_tube(bm_seam, s_pts, [0.0028, 0.0032, 0.0030, 0.0024], segs=6)
        mat_seam = make_mat("Void_Seam_HDR", (0.74, 0.36, 1.0), roughness=0.14, emission=(0.74, 0.36, 1.0), emission_strength=4.2)
        parts.append(make_bmesh_object(f"{outfit_id}_seam_hdr", bm_seam, mat_seam, "upperChest", rig))

    elif detail in ("noble_trim", "cyber_collar", "corpo_accent"):
        # Fitted collar/tie trims only — zero detached floating waist torus rings
        bm = bmesh.new()
        if detail in ("noble_trim", "cyber_collar"):
            add_torus_ring(bm, neck_c + Vector((0, 0.008, -0.012)), 0.078, 0.078, 0.0065, tilt_x=0.22, segments=22)
        if detail == "corpo_accent":
            m = Matrix.Translation(chest_c + Vector((0, -(chest_ry + 0.022), 0.02)))
            bmesh.ops.create_cube(bm, size=1.0, matrix=m @ Matrix.Diagonal((0.028, 0.009, 0.19, 1.0)))
        em = accent if is_scifi and detail == "corpo_accent" else None
        mat_b = make_mat(f"{outfit_id}_Accent", accent, roughness=0.32 if not em else 0.22, metallic=0.68 if not em else 0.2, emission=em, emission_strength=2.2 if em else 0.0)
        parts.append(make_bmesh_object(f"{outfit_id}_accent", bm, mat_b, "chest", rig))

    # Add sculpted KDTree-snapped front belt buckle + side pouch for grounded silhouette on fantasy/travel outfits
    if outfit_id in ("leather", "ranger-cloak", "monk-wraps", "armor", "robe", "noble", "casual", "lab-coat") and garment_obj is not None and len(garment_obj.data.vertices) > 0:
        mw = garment_obj.matrix_world
        g_kd = KDTree(len(garment_obj.data.vertices))
        for gi, gv in enumerate(garment_obj.data.vertices):
            g_kd.insert(mw @ gv.co, gi)
        g_kd.balance()
        front_co, _, _ = g_kd.find(waist_c + Vector((0.0, -(waist_ry + 0.05), 0.0)))
        bm_bk = bmesh.new()
        bmesh.ops.create_cube(bm_bk, size=1.0, matrix=Matrix.Translation(front_co + Vector((0.0, -0.005, 0.0))) @ Matrix.Diagonal((0.052, 0.012, 0.036, 1.0)))
        mat_bk = make_mat(f"{outfit_id}_Buckle_Metal", accent, roughness=0.28, metallic=0.86)
        parts.append(make_bmesh_object(f"{outfit_id}_buckle", bm_bk, mat_bk, "hips", rig))
        side_co, _, _ = g_kd.find(waist_c + Vector((waist_rx + 0.04, -0.015, -0.025)))
        bm_pc = bmesh.new()
        bmesh.ops.create_cube(bm_pc, size=1.0, matrix=Matrix.Translation(side_co + Vector((0.008, 0.0, -0.012))) @ Matrix.Diagonal((0.034, 0.052, 0.068, 1.0)))
        pouch_rgb = (0.18, 0.12, 0.08) if outfit_id != "lab-coat" else (0.24, 0.28, 0.34)
        mat_pc = make_mat(f"{outfit_id}_Pouch_Leather", pouch_rgb, roughness=0.68, metallic=0.04)
        parts.append(make_bmesh_object(f"{outfit_id}_pouch", bm_pc, mat_pc, "hips", rig))

    return parts


# ---------------------------------------------------------------------------
# Measure Exact Anatomical Landmarks on Body_Base (per variant!)
# ---------------------------------------------------------------------------


def measure_landmarks(body: bpy.types.Object, rig: bpy.types.Object) -> Dict[str, Vector]:
    bpy.context.view_layer.update()
    # Evaluate depsgraph so variant-specific morph/modifier deformations determine real head/crown height.
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_body = body.evaluated_get(depsgraph)
    eval_mesh = eval_body.to_mesh()
    mw = eval_body.matrix_world
    body_vg = body.vertex_groups.get("body")
    if body_vg:
        pts = [mw @ v.co for v in eval_mesh.vertices if any(g.group == body_vg.index and g.weight > 0.5 for g in v.groups)]
    else:
        pts = [mw @ v.co for v in eval_mesh.vertices]
    eval_body.to_mesh_clear()
    max_z = max(p.z for p in pts)
    min_z = min(p.z for p in pts)
    height = max_z - min_z

    # Exact eye centers from VRM leftEye / rightEye bones (already placed accurately by CC-01)
    def bone_world_head(name: str) -> Vector:
        b = rig.data.bones.get(name)
        return (rig.matrix_world @ b.head_local) if b else Vector((0, 0, max_z - 0.11))

    eye_l = bone_world_head("leftEye")
    eye_r = bone_world_head("rightEye")
    head_bone = bone_world_head("head")
    neck_bone = bone_world_head("neck")
    chest_bone = bone_world_head("chest")
    upper_chest = bone_world_head("upperChest")
    sh_l = bone_world_head("leftUpperArm")
    sh_r = bone_world_head("rightUpperArm")

    # Head width & front/back at eye height
    head_band = [p for p in pts if abs(p.z - eye_l.z) < 0.035]
    head_rx = max(abs(p.x) for p in head_band) if head_band else 0.08
    head_front_y = min(p.y for p in head_band) if head_band else -0.10
    head_back_y = max(p.y for p in head_band) if head_band else 0.08

    # Jaw bottom
    jaw_band = [p for p in pts if eye_l.z - 0.12 < p.z < eye_l.z - 0.03 and p.y < 0.0]
    jaw_z = min(p.z for p in jaw_band) if jaw_band else (eye_l.z - 0.095)
    jaw_front_y = min(p.y for p in jaw_band) if jaw_band else (head_front_y + 0.01)

    # Chest & waist ellipse radii
    chest_band = [p for p in pts if abs(p.z - upper_chest.z) < 0.05 and abs(p.x) < abs(sh_l.x) * 0.85]
    chest_rx = max(abs(p.x) for p in chest_band) if chest_band else 0.165
    chest_ry = max(abs(p.y - upper_chest.y) for p in chest_band) if chest_band else 0.115

    waist_z = (chest_bone.z + bone_world_head("spine").z) * 0.5
    waist_band = [p for p in pts if abs(p.z - waist_z) < 0.04 and abs(p.x) < chest_rx * 1.1]
    waist_rx = max(abs(p.x) for p in waist_band) if waist_band else 0.14
    waist_ry = max(abs(p.y - chest_bone.y) for p in waist_band) if waist_band else 0.105

    return {
        "max_z": Vector((0, 0, max_z)),
        "height": height,
        "head_bone": head_bone,
        "eye_l": eye_l,
        "eye_r": eye_r,
        "eye_mid": (eye_l + eye_r) * 0.5,
        "head_center": Vector((0.0, (head_front_y + head_back_y) * 0.5, eye_l.z + 0.025)),
        "head_rx": head_rx,
        "head_front_y": head_front_y,
        "head_back_y": head_back_y,
        "jaw_z": jaw_z,
        "jaw_front_y": jaw_front_y,
        "crown_z": max_z,
        "neck_base": neck_bone,
        "chest_center": upper_chest,
        "waist_center": Vector((0.0, chest_bone.y, waist_z)),
        "shoulder_half_w": max(0.15, abs(sh_l.x)),
        "shoulder_z": sh_l.z,
        "chest_rx": chest_rx,
        "chest_ry": chest_ry,
        "waist_rx": waist_rx,
        "waist_ry": waist_ry,
    }


# ---------------------------------------------------------------------------
# Blender-Authored Head Props & Cyberware (100% Skinned to head / upperChest)
# ---------------------------------------------------------------------------


def make_curved_tube(bm: bmesh.types.BMesh, points: Sequence[Vector], radii: Sequence[float], segs: int = 10) -> None:
    rings = []
    for i, p in enumerate(points):
        r = radii[i]
        if i == 0:
            t = (points[1] - points[0]).normalized()
        elif i == len(points) - 1:
            t = (points[-1] - points[-2]).normalized()
        else:
            t = (points[i + 1] - points[i - 1]).normalized()
        ref = Vector((0, 1, 0)) if abs(t.y) < 0.9 else Vector((1, 0, 0))
        u = t.cross(ref).normalized()
        v = t.cross(u).normalized()
        ring = [bm.verts.new(p + (u * math.cos(math.tau * j / segs) + v * math.sin(math.tau * j / segs)) * r) for j in range(segs)]
        rings.append(ring)
    for i in range(len(rings) - 1):
        for j in range(segs):
            jn = (j + 1) % segs
            bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][jn], rings[i][jn]))
    # Re-create clean closed faces on caps
    if len(rings) >= 2:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


def _snap_horn_base_to_skull(human: Optional[bpy.types.Object], approx: Vector, embed: float = 0.0065) -> Vector:
    """Snap a horn root onto the evaluated human skull surface, embedded inward to guarantee zero gap."""
    if human is None:
        return approx.copy()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_obj = human.evaluated_get(depsgraph)
    mesh = eval_obj.to_mesh()
    try:
        mw = eval_obj.matrix_world
        nm = mw.to_3x3().inverted_safe().transposed()
        kd = KDTree(len(mesh.vertices))
        for i, v in enumerate(mesh.vertices):
            kd.insert(mw @ v.co, i)
        kd.balance()
        co, idx, _dist = kd.find(approx)
        n = (nm @ mesh.vertices[idx].normal).normalized()
        return co - n * embed
    finally:
        eval_obj.to_mesh_clear()


def _make_ridged_horn_tube(
    bm: bmesh.types.BMesh,
    points: Sequence[Vector],
    radii: Sequence[float],
    segs: int = 16,
    ridge_amp: float = 0.075,
    ridge_freq: float = 2.6,
) -> None:
    """Build a smooth keratin-ridged horn with a flared brow-socket collar at ring 0."""
    uv_layer = bm.loops.layers.uv.verify()
    rings = []
    n_pts = len(points)
    prev_u: Optional[Vector] = None
    for i, p in enumerate(points):
        frac = i / max(1, n_pts - 1)
        if i == 0:
            t = (points[1] - points[0]).normalized()
        elif i == n_pts - 1:
            t = (points[-1] - points[-2]).normalized()
        else:
            t = (points[i + 1] - points[i - 1]).normalized()
        if prev_u is None:
            ref = Vector((0, 1, 0)) if abs(t.y) < 0.9 else Vector((1, 0, 0))
            u = t.cross(ref).normalized()
        else:
            # Parallel transport prevents 90-degree flip when tangent crosses axis threshold.
            u = prev_u - t * prev_u.dot(t)
            if u.length < 1e-5:
                ref = Vector((1, 0, 0)) if abs(t.x) < 0.9 else Vector((0, 0, 1))
                u = t.cross(ref).normalized()
            else:
                u.normalize()
        prev_u = u
        v = t.cross(u).normalized()
        collar = 1.24 if i == 0 else (1.08 if i == 1 else 1.0)
        ridge = 1.0 + ridge_amp * math.sin(frac * math.tau * ridge_freq) * (1.0 - frac * 0.72)
        r = radii[i] * collar * ridge
        ring = [
            bm.verts.new(p + (u * math.cos(math.tau * j / segs) + v * math.sin(math.tau * j / segs)) * r)
            for j in range(segs)
        ]
        rings.append(ring)
    for i in range(len(rings) - 1):
        v0 = i / max(1, len(rings) - 1)
        v1 = (i + 1) / max(1, len(rings) - 1)
        for j in range(segs):
            jn = (j + 1) % segs
            f = bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][jn], rings[i][jn]))
            u0 = j / segs
            u1 = (j + 1) / segs
            f.loops[0][uv_layer].uv = (u0, v0)
            f.loops[1][uv_layer].uv = (u0, v1)
            f.loops[2][uv_layer].uv = (u1, v1)
            f.loops[3][uv_layer].uv = (u1, v0)
    if len(rings) >= 2:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


def add_horn_shape_keys(
    obj: bpy.types.Object,
    lm: Dict[str, Vector],
    socket_pts: Optional[Sequence[Vector]] = None,
) -> int:
    """Bake 9 live horn-style shape keys anchored at the exact snapped skull socket."""
    me = obj.data
    if me.shape_keys is None:
        obj.shape_key_add(name="Basis", from_mix=False)
    basis = me.shape_keys.key_blocks[0].data
    hy = lm["head_front_y"]
    eye_z = lm["eye_l"].z
    hr = lm["head_rx"]

    def nearest_socket(co: Vector) -> Vector:
        if socket_pts:
            return min(socket_pts, key=lambda s: (co - s).length_squared)
        return Vector((math.copysign(hr * 0.50, co.x), hy + 0.055, eye_z + 0.062))

    def horn_root_dist(co: Vector) -> float:
        return (co - nearest_socket(co)).length

    def add_sk(name: str, fn) -> None:
        existing = me.shape_keys.key_blocks.get(name)
        if existing is not None:
            return
        sk = obj.shape_key_add(name=name, from_mix=False)
        for i, bv in enumerate(basis):
            co = bv.co
            d = horn_root_dist(co)
            w = max(0.0, min(1.0, (d - 0.018) / 0.065))
            w = w * w * (3.0 - 2.0 * w)
            if w <= 1e-4:
                sk.data[i].co = co
            else:
                sk.data[i].co = co + fn(co) * w

    def ram_delta(co: Vector) -> Vector:
        # Smooth C2 helical curl around the brow socket (no kink from hard max/cos transitions).
        s = max(0.0, min(1.0, horn_root_dist(co) / 0.19))
        curl = s * s
        return Vector((
            math.copysign(0.036 * s + 0.014 * curl, co.x),
            0.056 * s - 0.032 * curl,
            -0.012 * s - 0.058 * curl,
        ))

    add_sk("sd_horn_swept", lambda co: Vector((math.copysign(0.012, co.x), 0.072, -0.024)))
    add_sk("sd_horn_ram", ram_delta)
    add_sk("sd_horn_crown", lambda co: Vector((math.copysign(-0.016, co.x), -0.025, 0.078)))
    add_sk("sd_horn_spread_pos", lambda co: Vector((math.copysign(0.044, co.x), 0.008, -0.006)))
    add_sk("sd_horn_spread_neg", lambda co: Vector((math.copysign(-0.030, co.x), 0.004, 0.012)))

    def add_raw_sk(name: str, fn) -> None:
        if me.shape_keys.key_blocks.get(name) is not None:
            return
        sk = obj.shape_key_add(name=name, from_mix=False)
        for i, bv in enumerate(basis):
            sk.data[i].co = bv.co + fn(bv.co)

    def socket_delta(co: Vector, factor: float) -> Vector:
        return (co - nearest_socket(co)) * factor

    add_raw_sk("sd_horn_scale_pos", lambda co: socket_delta(co, 0.80))
    add_raw_sk("sd_horn_scale_neg", lambda co: socket_delta(co, -0.50))
    add_raw_sk("sd_horn_y_pos", lambda co: Vector((0.0, 0.008, 0.022)))
    add_raw_sk("sd_horn_y_neg", lambda co: Vector((0.0, -0.006, -0.022)))
    return len(me.shape_keys.key_blocks) - 1


def _sample_catmull_chain(ctrl: Sequence[Vector], r_ctrl: Sequence[float], steps: int = 12) -> Tuple[List[Vector], List[float]]:
    out_p: List[Vector] = []
    out_r: List[float] = []
    n = len(ctrl)
    for k in range(steps + 1):
        t_all = (k / steps) * (n - 1)
        seg = min(n - 2, int(t_all))
        t = t_all - seg
        p0 = ctrl[max(0, seg - 1)]
        p1 = ctrl[seg]
        p2 = ctrl[seg + 1]
        p3 = ctrl[min(n - 1, seg + 2)]
        t2 = t * t
        t3 = t2 * t
        pt = 0.5 * (
            (2.0 * p1)
            + (-p0 + p2) * t
            + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
            + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
        )
        out_p.append(pt)
        out_r.append(r_ctrl[seg] * (1.0 - t) + r_ctrl[seg + 1] * t)
    return out_p, out_r


def collect_head_preset_morph_keys(body: bpy.types.Object) -> List[str]:
    """Return HEAD_MORPH_KEYS + face-triangle presets + forehead/brow/eye-height morphs."""
    keys = list(HEAD_MORPH_KEYS)
    if not body.data.shape_keys:
        return keys
    for kb in body.data.shape_keys.key_blocks:
        nm = kb.name
        if nm in keys:
            continue
        if (
            nm.startswith("sd_face_preset_")
            or nm.startswith("sd_face_forehead")
            or nm.startswith("sd_face_brow")
            or nm.startswith("sd_face_eyeHeight")
            or nm.startswith("sd_face_temple")
        ):
            keys.append(nm)
    return keys


def build_procedural_prop(
    prop_id: str,
    rig: bpy.types.Object,
    lm: Dict[str, Vector],
    human: Optional[bpy.types.Object] = None,
    horn_tex: Optional[Dict[str, Path]] = None,
) -> Tuple[bpy.types.Object, str, str]:
    """Returns (joined_mesh, category, display_label)."""
    hc = lm["head_center"]
    hr = lm["head_rx"]
    eye_l = lm["eye_l"]
    eye_r = lm["eye_r"]
    eye_mid = lm["eye_mid"]
    hy = lm["head_front_y"]
    hb = lm["head_back_y"]
    cz = lm["crown_z"]
    jz = lm["jaw_z"]
    jy = lm["jaw_front_y"]

    parts: List[bpy.types.Object] = []
    category = "head-props"
    label = prop_id
    bone = "head"

    if prop_id == "horns-curved":
        label = "Gebogene Hörner"
        bm = bmesh.new()
        for side in (-1.0, 1.0):
            root_pt = _snap_horn_base_to_skull(
                human, Vector((side * hr * 0.52, hy + 0.048, eye_l.z + 0.064)), embed=0.007
            )
            ctrl = [
                root_pt,
                root_pt + Vector((side * hr * 0.28, 0.016, 0.034)),
                root_pt + Vector((side * hr * 0.54, 0.040, 0.064)),
                root_pt + Vector((side * hr * 0.74, 0.068, 0.090)),
                root_pt + Vector((side * hr * 0.82, 0.088, 0.112)),
                root_pt + Vector((side * hr * 0.74, 0.096, 0.128)),
            ]
            r_ctrl = [0.021, 0.016, 0.0115, 0.0078, 0.0044, 0.0016]
            pts, radii = _sample_catmull_chain(ctrl, r_ctrl, steps=18)
            _make_ridged_horn_tube(bm, pts, radii, segs=16, ridge_amp=0.115 if horn_tex else 0.085, ridge_freq=6.5 if horn_tex else 4.5)
        if horn_tex is not None:
            mat = make_garment_pbr_material(
                "Horn_Keratin_Tintable",
                diffuse_path=horn_tex["albedo"],
                normal_path=horn_tex["normal"],
                orm_path=horn_tex["orm"],
                fallback_color=(0.78, 0.76, 0.74),
                roughness=0.44,
                metallic=0.06,
                normal_strength=0.85,
                double_sided=True,
            )
        else:
            mat = make_mat("Horn_Keratin_Tintable", (0.78, 0.76, 0.74), roughness=0.46, metallic=0.06, double_sided=True)
        parts.append(make_bmesh_object("horns_curved", bm, mat, bone, rig))

    elif prop_id == "horns-small":
        label = "Kleine Hörner"
        bm = bmesh.new()
        for side in (-1.0, 1.0):
            root_pt = _snap_horn_base_to_skull(
                human, Vector((side * hr * 0.48, hy + 0.036, eye_l.z + 0.068)), embed=0.0065
            )
            ctrl = [
                root_pt,
                root_pt + Vector((side * hr * 0.16, 0.002, 0.040)),
                root_pt + Vector((side * hr * 0.26, 0.018, 0.076)),
                root_pt + Vector((side * hr * 0.22, 0.038, 0.104)),
            ]
            r_ctrl = [0.016, 0.012, 0.0072, 0.0018]
            pts, radii = _sample_catmull_chain(ctrl, r_ctrl, steps=12)
            _make_ridged_horn_tube(bm, pts, radii, segs=14, ridge_amp=0.07, ridge_freq=3.0)
        mat = make_mat("Horn_Keratin_Tintable", (0.78, 0.76, 0.74), roughness=0.44, metallic=0.08, double_sided=True)
        parts.append(make_bmesh_object("horns_small", bm, mat, bone, rig))

    elif prop_id == "antennae":
        label = "Antennen"
        bm = bmesh.new()
        bm_tip = bmesh.new()
        for side in (-1.0, 1.0):
            pts = [
                Vector((side * hr * 0.34, hy + 0.052, cz - 0.025)),
                Vector((side * hr * 0.54, hy + 0.040, cz + 0.045)),
                Vector((side * hr * 0.78, hy + 0.055, cz + 0.115)),
                Vector((side * hr * 0.96, hy + 0.035, cz + 0.160)),
            ]
            make_curved_tube(bm, pts, [0.005, 0.004, 0.003, 0.0025], segs=8)
            bmesh.ops.create_uvsphere(bm_tip, u_segments=10, v_segments=8, radius=0.009, matrix=Matrix.Translation(pts[-1]))
        parts.append(make_bmesh_object("ant_stalks", bm, make_mat("Ant_Chitin", (0.09, 0.24, 0.28), roughness=0.35, metallic=0.40), bone, rig))
        parts.append(make_bmesh_object("ant_tips", bm_tip, make_mat("Ant_Glow", (0.15, 0.95, 0.85), roughness=0.15, emission=(0.15, 0.95, 0.85), emission_strength=3.5), bone, rig))

    elif prop_id == "tiara":
        label = "Diadem"
        bm = bmesh.new()
        rx = hr * 1.04
        ry = (hb - hy) * 0.51
        add_torus_ring(bm, Vector((0, hc.y + 0.003, eye_l.z + 0.058)), rx, ry, 0.0048, tilt_x=0.12, segments=28)
        # Central crown peak
        crest_p = Vector((0, hy - 0.006, eye_l.z + 0.072))
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=4, radius1=0.015, radius2=0.002, depth=0.044, matrix=Matrix.Translation(crest_p) @ Matrix.Diagonal((0.8, 0.35, 1.0, 1.0)))
        parts.append(make_bmesh_object("tiara_gold", bm, make_mat("Tiara_Gold", (0.86, 0.66, 0.22), roughness=0.22, metallic=0.92), bone, rig))
        bm_gem = bmesh.new()
        bmesh.ops.create_uvsphere(bm_gem, u_segments=10, v_segments=8, radius=0.0085, matrix=Matrix.Translation(crest_p + Vector((0, -0.004, -0.006))))
        parts.append(make_bmesh_object("tiara_gem", bm_gem, make_mat("Tiara_Cyan_Gem", (0.10, 0.85, 0.95), roughness=0.10, emission=(0.10, 0.85, 0.95), emission_strength=2.8), bone, rig))

    elif prop_id == "eyepatch":
        label = "Augenklappe"
        bm = bmesh.new()
        patch_p = eye_l + Vector((0.002, -0.018, 0.001))
        bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=10, radius=0.024, matrix=Matrix.Translation(patch_p) @ Matrix.Diagonal((1.05, 0.38, 0.92, 1.0)))
        add_torus_ring(bm, Vector((0, hc.y, eye_l.z + 0.015)), hr * 1.05, (hb - hy) * 0.54, 0.004, tilt_x=0.28, segments=26)
        parts.append(make_bmesh_object("eyepatch_leather", bm, make_mat("Eyepatch_Leather", (0.11, 0.08, 0.07), roughness=0.62, metallic=0.05), bone, rig))

    elif prop_id == "goggles":
        label = "Schutzbrille"
        bm_frame = bmesh.new()
        bm_lens = bmesh.new()
        gy = hy - 0.010
        gz = eye_l.z + 0.055
        add_torus_ring(bm_frame, Vector((0, hc.y + 0.004, gz - 0.008)), hr * 1.06, (hb - hy) * 0.54, 0.008, tilt_x=0.12, segments=28)
        for ex in (eye_l.x, eye_r.x):
            m = Matrix.Translation(Vector((ex, gy, gz))) @ Euler((math.pi / 2, 0, 0)).to_matrix().to_4x4()
            bmesh.ops.create_cone(bm_frame, cap_ends=True, segments=16, radius1=0.024, radius2=0.024, depth=0.022, matrix=m)
            bmesh.ops.create_cone(bm_lens, cap_ends=True, segments=16, radius1=0.019, radius2=0.019, depth=0.025, matrix=m)
        parts.append(make_bmesh_object("goggles_brass", bm_frame, make_mat("Goggles_Brass", (0.70, 0.50, 0.22), roughness=0.30, metallic=0.86), bone, rig))
        parts.append(make_bmesh_object("goggles_lens", bm_lens, make_mat("Goggles_Cyan_Lens", (0.12, 0.85, 0.95), roughness=0.08, emission=(0.12, 0.85, 0.95), emission_strength=2.2), bone, rig))

    elif prop_id == "earring":
        label = "Ohrring"
        bm = bmesh.new()
        mw = human.matrix_world if human is not None else Matrix.Identity(4)
        body_vg = human.vertex_groups.get("body") if human is not None else None
        for side in (-1.0, 1.0):
            lobe: Optional[Vector] = None
            if human is not None:
                cands = []
                for v in human.data.vertices:
                    if body_vg is not None and not any(g.group == body_vg.index for g in v.groups):
                        continue
                    co = mw @ v.co
                    # Strict anatomical ear-band: outer skull width scaled by hr, front/back near hc.y, Z below eye level.
                    if (
                        co.x * side > hr * 0.80
                        and abs(co.y - hc.y) < 0.032
                        and (eye_l.z - 0.048) <= co.z <= (eye_l.z - 0.012)
                    ):
                        cands.append(co)
                if cands:
                    # Anchor flush beneath the outer-lowest earlobe vertex.
                    best = min(cands, key=lambda p: p.z - abs(p.x) * 0.20)
                    lobe = Vector((best.x - side * 0.001, best.y, best.z - 0.0055))
            if lobe is None:
                lobe = Vector((side * hr * 0.94, hc.y - 0.004, eye_l.z - 0.036))
            # Hang hoops parallel to cheek/jaw plane (YZ plane).
            add_torus_ring(bm, lobe, 0.0065, 0.0065, 0.0018, tilt_x=0.0, segments=16)
        parts.append(make_bmesh_object("earring_gold", bm, make_mat("Earring_Gold", (0.88, 0.67, 0.22), roughness=0.20, metallic=0.95), bone, rig))

    elif prop_id == "amulet":
        label = "Amulett"
        bone = "upperChest"
        cc = lm["chest_center"]
        cry = lm["chest_ry"]
        bm_ch = bmesh.new()
        add_torus_ring(bm_ch, lm["neck_base"] + Vector((0, -0.008, -0.004)), 0.086, 0.088, 0.0032, tilt_x=0.38, segments=26)
        parts.append(make_bmesh_object("amulet_chain", bm_ch, make_mat("Amulet_Gold", (0.85, 0.64, 0.22), roughness=0.22, metallic=0.92), bone, rig))
        bm_p = bmesh.new()
        bmesh.ops.create_uvsphere(bm_p, u_segments=12, v_segments=10, radius=0.018, matrix=Matrix.Translation(cc + Vector((0, -(cry + 0.018), 0.055))) @ Matrix.Diagonal((0.85, 0.35, 1.15, 1.0)))
        parts.append(make_bmesh_object("amulet_gem", bm_p, make_mat("Amulet_Cyan_Gem", (0.08, 0.85, 0.94), roughness=0.10, emission=(0.08, 0.85, 0.94), emission_strength=3.0), bone, rig))

    # --- Cyberware ---
    elif prop_id == "optic-implant":
        category = "cyberware"
        label = "Optik-Implantat"
        bm_h = bmesh.new()
        bm_l = bmesh.new()
        op = eye_r + Vector((-0.002, -0.020, 0.0))
        m = Matrix.Translation(op) @ Euler((math.pi / 2, 0, 0)).to_matrix().to_4x4()
        bmesh.ops.create_cone(bm_h, cap_ends=True, segments=18, radius1=0.023, radius2=0.019, depth=0.020, matrix=m)
        bmesh.ops.create_cone(bm_l, cap_ends=True, segments=16, radius1=0.011, radius2=0.011, depth=0.023, matrix=m)
        # Rim glow seam around optic housing (#1429 #26)
        add_torus_ring(bm_l, op + Vector((0.0, -0.008, 0.0)), 0.0205, 0.0205, 0.0022, tilt_x=math.pi / 2, segments=18)
        # Temple housing arm
        make_curved_tube(bm_h, [op + Vector((-0.018, 0.005, 0.004)), Vector((-hr * 1.03, eye_r.y + 0.015, eye_r.z + 0.008)), Vector((-hr * 0.98, hc.y + 0.055, eye_r.z + 0.018))], [0.009, 0.008, 0.006], segs=8)
        parts.append(make_bmesh_object("optic_housing", bm_h, make_mat("Cyber_Chrome", (0.30, 0.34, 0.40), roughness=0.22, metallic=0.92), bone, rig))
        parts.append(make_bmesh_object("optic_lens", bm_l, make_mat("Cyber_Optic_Cyan", (0.10, 0.92, 1.0), roughness=0.06, emission=(0.10, 0.92, 1.0), emission_strength=4.8), bone, rig))

    elif prop_id == "jaw-plate":
        category = "cyberware"
        label = "Kieferplatte"
        bm = bmesh.new()
        pts = [
            Vector((-hr * 0.88, hc.y + 0.012, jz + 0.052)),
            Vector((-hr * 0.56, jy + 0.012, jz + 0.012)),
            Vector((0.0, jy - 0.008, jz + 0.008)),
            Vector((hr * 0.56, jy + 0.012, jz + 0.012)),
            Vector((hr * 0.88, hc.y + 0.012, jz + 0.052)),
        ]
        make_curved_tube(bm, pts, [0.013, 0.016, 0.019, 0.016, 0.013], segs=10)
        parts.append(make_bmesh_object("jaw_plate_chrome", bm, make_mat("Cyber_Jaw_Steel", (0.28, 0.31, 0.36), roughness=0.25, metallic=0.90), bone, rig))
        # Offset both LED seams cleanly outside the 0.019m steel tube surface (#1429 #26)
        bm_s = bmesh.new()
        make_curved_tube(bm_s, [p + Vector((0, -0.0205, 0.0075)) for p in pts[1:4]], [0.0028, 0.0032, 0.0028], segs=6)
        make_curved_tube(bm_s, [p + Vector((0, -0.0205, -0.0055)) for p in pts[1:4]], [0.0024, 0.0028, 0.0024], segs=6)
        parts.append(make_bmesh_object("jaw_plate_led", bm_s, make_mat("Cyber_Jaw_LED", (0.13, 0.85, 0.96), roughness=0.14, emission=(0.13, 0.85, 0.96), emission_strength=3.8), bone, rig))

    elif prop_id == "cranial-ports":
        category = "cyberware"
        label = "Schädelports"
        bm_p = bmesh.new()
        bm_l = bmesh.new()
        for side in (-1.0, 1.0):
            for idx, dz in enumerate((0.030, 0.008)):
                base = Vector((side * hr * 0.96, hc.y - 0.015 + idx * 0.028, eye_l.z + dz))
                m = Matrix.Translation(base) @ Euler((0, math.pi / 2, 0)).to_matrix().to_4x4()
                bmesh.ops.create_cone(bm_p, cap_ends=True, segments=12, radius1=0.012, radius2=0.009, depth=0.022, matrix=m)
                bmesh.ops.create_uvsphere(bm_l, u_segments=8, v_segments=6, radius=0.0045, matrix=Matrix.Translation(base + Vector((side * 0.012, 0, 0))))
                # Closed manifold socket glow ring (no single-sided backface culling) (#1429 #26)
                bm_r = bmesh.new()
                add_torus_ring(bm_r, Vector((0, 0, 0)), 0.0125, 0.0125, 0.0018, tilt_x=0.0, segments=14, tube_segs=6)
                bmesh.ops.transform(bm_r, matrix=Matrix.Translation(base + Vector((side * 0.005, 0, 0))) @ Euler((0, math.pi / 2, 0)).to_matrix().to_4x4(), verts=bm_r.verts)
                vmap = {v: bm_l.verts.new(v.co) for v in bm_r.verts}
                for f in bm_r.faces:
                    bm_l.faces.new([vmap[v] for v in f.verts])
                bm_r.free()
        parts.append(make_bmesh_object("cranial_ports_metal", bm_p, make_mat("Cyber_Port_Steel", (0.34, 0.37, 0.42), roughness=0.20, metallic=0.94), bone, rig))
        parts.append(make_bmesh_object("cranial_ports_led", bm_l, make_mat("Cyber_Port_LED", (0.12, 0.90, 0.98), roughness=0.12, emission=(0.12, 0.90, 0.98), emission_strength=4.2), bone, rig))

    elif prop_id == "hud-lens":
        category = "cyberware"
        label = "HUD-Linse"
        bm_f = bmesh.new()
        bm_v = bmesh.new()
        visor_p = eye_mid + Vector((0, -0.044, 0.001))
        m_v = Matrix.Translation(visor_p) @ Matrix.Diagonal((0.095, 0.006, 0.028, 1.0))
        bmesh.ops.create_cube(bm_v, size=1.0, matrix=m_v)
        # Side frame strut
        make_curved_tube(bm_f, [visor_p + Vector((0.048, 0.002, 0)), Vector((hr * 1.02, eye_l.y + 0.012, eye_l.z + 0.006)), Vector((hr * 1.00, hc.y + 0.048, eye_l.z + 0.016))], [0.005, 0.0045, 0.004], segs=6)
        parts.append(make_bmesh_object("hud_frame", bm_f, make_mat("HUD_Frame", (0.20, 0.24, 0.28), roughness=0.25, metallic=0.90), bone, rig))
        parts.append(make_bmesh_object("hud_glass", bm_v, make_mat("HUD_Holo_Cyan", (0.12, 0.88, 0.98), roughness=0.05, emission=(0.12, 0.88, 0.98), emission_strength=3.2, alpha=0.58, double_sided=True), bone, rig))

    elif prop_id == "neural-lace":
        category = "cyberware"
        label = "Neural Lace"
        bm = bmesh.new()
        bm_seam = bmesh.new()
        add_torus_ring(bm, Vector((0, hc.y + 0.008, eye_l.z + 0.048)), hr * 1.03, (hb - hy) * 0.51, 0.0038, tilt_x=0.14, segments=28)
        for side in (-1.0, 1.0):
            pts = [
                Vector((side * hr * 0.86, hy + 0.05, eye_l.z + 0.052)),
                Vector((side * hr * 0.98, hc.y + 0.03, eye_l.z + 0.088)),
                Vector((side * hr * 0.35, hc.y + 0.06, cz - 0.015)),
            ]
            make_curved_tube(bm, pts, [0.0035, 0.0032, 0.0028], segs=8)
            make_curved_tube(bm_seam, [p + Vector((side * 0.0018, -0.0018, 0.0015)) for p in pts], [0.0018, 0.0016, 0.0015], segs=6)
        parts.append(make_bmesh_object("neural_lace_gold", bm, make_mat("Neural_Gold_Cyan", (0.86, 0.68, 0.24), roughness=0.20, metallic=0.92), bone, rig))
        parts.append(make_bmesh_object("neural_lace_seam", bm_seam, make_mat("Neural_Synapse_HDR", (0.12, 0.90, 1.0), roughness=0.12, emission=(0.12, 0.90, 1.0), emission_strength=3.8), bone, rig))

    else:
        raise ValueError(f"Unknown procedural prop: {prop_id}")

    joined = join_meshes(parts, f"Prop_{prop_id}")
    return joined, category, label


PROC_PROP_IDS: List[str] = [
    "horns-curved",
    "horns-small",
    "antennae",
    "tiara",
    "eyepatch",
    "goggles",
    "earring",
    "amulet",
    "optic-implant",
    "jaw-plate",
    "cranial-ports",
    "hud-lens",
    "neural-lace",
]


# ---------------------------------------------------------------------------
# Build Variant Batch
# ---------------------------------------------------------------------------


def export_glb(rig: bpy.types.Object, mesh_obj: bpy.types.Object, out_path: Path, sagatree_meta: dict) -> int:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    mesh_obj["sagatree"] = sagatree_meta
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_image_format="AUTO",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_skins=True,
        export_all_influences=False,
        export_def_bones=False,
        export_morph=True,
        export_morph_normal=False,
        export_morph_tangent=False,
        export_extras=True,
    )
    return out_path.stat().st_size


def add_data_cables_to_hair(rig: bpy.types.Object, lm: Dict[str, Vector]) -> bpy.types.Object:
    bm = bmesh.new()
    bm_glow = bmesh.new()
    hc = lm["head_center"]
    hr = lm["head_rx"]
    hb = lm["head_back_y"]
    for side in (-1.0, 1.0):
        for k in (0, 1, 2):
            x0 = side * (hr * (0.45 + 0.18 * k))
            y0 = hb - 0.01 - 0.018 * k
            z0 = lm["crown_z"] - 0.055 - 0.025 * k
            pts = [
                Vector((x0, y0, z0)),
                Vector((x0 + side * 0.025, y0 + 0.055, z0 - 0.045)),
                Vector((x0 + side * 0.040, y0 + 0.072, z0 - 0.140)),
                Vector((x0 + side * 0.030, y0 + 0.052, z0 - 0.255)),
            ]
            make_curved_tube(bm, pts, [0.0085, 0.0078, 0.0070, 0.0062], segs=8)
            bmesh.ops.create_uvsphere(bm_glow, u_segments=8, v_segments=6, radius=0.0075, matrix=Matrix.Translation(pts[-1]))
    cables = make_bmesh_object("data_cables_tubes", bm, make_mat("Cable_Black", (0.06, 0.07, 0.09), roughness=0.35, metallic=0.65), "head", rig)
    tips = make_bmesh_object("data_cables_tips", bm_glow, make_mat("Cable_Cyan_Tip", (0.10, 0.90, 1.0), roughness=0.12, emission=(0.10, 0.90, 1.0), emission_strength=3.6), "head", rig)
    return join_meshes([cables, tips], "Hair_data_cables_extra")


def build_for_variant(
    variant: str,
    assets_dir: Path,
    out_root: Path,
    hs,
    ts,
    targets_root: Path,
    only_cat: Optional[str],
    only_ids: Optional[set],
    tex_index: Optional[dict],
    manifest_entries: List[dict],
    strand_tex: Optional[Dict[str, Path]] = None,
    horn_tex: Optional[Dict[str, Path]] = None,
    export_scalp_caps_dir: Optional[Path] = None,
    stylized_prototype_masculine: bool = False,
    stylized_prototype_mira_oren: bool = False,
    cc08a_hair_cards: bool = False,
    hair_card_atlas_dir: Optional[Path] = None,
) -> None:
    t0 = time.time()
    print(f"\n=== CC-03 Building variant: {variant} ===")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _IMAGE_CACHE.clear()
    macro = ts.get_default_macro_info_dict()
    macro.update(VARIANT_MACRO_MAP[variant])
    macro["race"] = {"asian": 0.25, "caucasian": 0.50, "african": 0.25}

    human = hs.create_human(
        mask_helpers=False,
        detailed_helpers=True,
        extra_vertex_groups=True,
        feet_on_ground=True,
        scale=0.1,
        macro_detail_dict=macro,
    )
    human.name = "Body_Base"
    bake_master_shape_keys_before_strip(human, targets_root, variant)
    rig = hs.add_builtin_rig(human, "game_engine", import_weights=True)
    rig.name = "SagaTree_Master_Rig"
    rename_rig_to_vrm_and_add_eyes(rig, human)
    # Build KDTree on Body_Base Basis before stripping helpers
    kd, _ = build_body_kdtree(human)
    lm = measure_landmarks(human, rig)
    head_ctx = build_head_kdtree(human, lm)
    head_preset_keys = collect_head_preset_morph_keys(human)

    # CC-06 Block A.1: export ONLY repaired high-hairline scalp caps for surgical GLB patching.
    if export_scalp_caps_dir is not None:
        if strand_tex is None:
            raise SystemExit("--export-scalp-caps-only requires --tex-cache for strand PBR maps")
        export_scalp_caps_dir.mkdir(parents=True, exist_ok=True)
        for cap_kind, sw in (("full", 0.98), ("shaved", 0.45)):
            cap = _hsb.build_scalp_under_cap(
                human,
                rig,
                lm,
                strand_tex,
                side_width_frac=sw,
                forehead_drop=0.0,
                nape_drop=0.008 if cap_kind == "full" else 0.0,
                offset_m=0.0022,
            )
            n_sk = transfer_shape_keys_knn(
                cap, human, head_ctx[0], head_preset_keys, k=6, prune_noise=0.0002
            )
            cap_path = export_scalp_caps_dir / f"{variant}-{cap_kind}.glb"
            cap_sz = export_glb(rig, cap, cap_path, {"role": "scalp-cap", "variant": variant, "kind": cap_kind})
            print(f"  [cap]    {variant}/{cap_kind}: {cap_sz // 1024} KB, {len(cap.data.vertices)}v, {n_sk}sk -> {cap_path.name}")
            bpy.data.objects.remove(cap, do_unlink=True)
        print(f"=== Scalp caps for {variant} done in {time.time() - t0:.1f}s ===")
        return

    def fit_mhclo(rel_path: str, asset_type: str) -> Tuple[bpy.types.Object, Dict[str, str]]:
        p = assets_dir / rel_path
        lic = verify_cc0_mhclo(p)
        # Note: pass basemesh while helpers intact so MPFB2 mhclo indices match 1:1!
        obj = hs.add_mhclo_asset(
            str(p),
            human,
            asset_type=asset_type,
            subdiv_levels=0,
            set_up_rigging=True,
            interpolate_weights=True,
            import_subrig=False,
            import_weights=True,
        )
        # Preserve UVs and geometry; clear only unused MPFB shader nodes (we assign compact PBR below)
        obj.data.materials.clear()
        rename_vgroups_to_vrm(obj)
        ensure_skinned_to_rig(obj, rig, "head" if asset_type == "Hair" else "chest")
        return obj, lic

    # 1) OUTFITS (multi-zone CC0 PBR per garment piece)
    if only_cat in (None, "outfits"):
        import tempfile
        tc_tex_sets: Optional[Dict[str, Dict[str, str]]] = None
        tc_temp_dir: Optional[tempfile.TemporaryDirectory] = None
        try:
            for spec in OUTFIT_SPECS:
                oid = spec["id"]
                if only_ids is not None and oid not in only_ids:
                    continue
                if spec.get("terra_cona_procedural"):
                    if tc_tex_sets is None:
                        if hair_card_atlas_dir:
                            tc_cache_dir = hair_card_atlas_dir.parent
                        else:
                            tc_temp_dir = tempfile.TemporaryDirectory(prefix="sagatree-cc09b-tex-")
                            tc_cache_dir = Path(tc_temp_dir.name)
                        tc_tex_sets = _tcob.ensure_cc09b_textures(tc_cache_dir)
                    joined = _tcob.build_terra_cona_outfit(
                        oid, rig, human, tc_tex_sets, make_garment_pbr_material, join_meshes
                    )
                    sources = [f"blender-5.0-terra-cona-outfit-cc09b-{oid}"]
                    authors = ["SagaTree 0-Credit Pipeline"]
                    n_sk = transfer_shape_keys_knn(
                        joined, human, kd, OUTFIT_MORPH_KEYS, k=4, prune_noise=0.0012
                    )
                    hide_regions = spec.get(f"hideRegions_{variant}", spec["hideRegions"])
                    out_path = out_root / "wearables" / "outfits" / oid / f"{variant}.glb"
                    meta = {
                        "contractVersion": "SagaTreeModularAvatarGlbV1",
                        "role": "wearable",
                        "slot": "torso",
                        "bodyFamily": "standard",
                        "hideRegions": hide_regions,
                        "displayName": spec["label"],
                    }
                    size = export_glb(rig, joined, out_path, meta)
                    manifest_entries.append({
                        "id": oid,
                        "category": "outfit",
                        "variant": variant,
                        "label": spec["label"],
                        "path": f"/assets/avatars/wearables/outfits/{oid}/{variant}.glb",
                        "bytes": size,
                        "verts": len(joined.data.vertices),
                        "shapeKeys": n_sk,
                        "hideRegions": hide_regions,
                        "sources": sources,
                        "authors": authors,
                        "license": "CC0-1.0",
                    })
                    print(f"  [outfit] {oid}/{variant}: {size // 1024} KB, {len(joined.data.vertices)}v, {n_sk}sk")
                    bpy.data.objects.remove(joined, do_unlink=True)
                    continue
                mhclos = spec.get(f"mhclo_{variant}", spec["mhclo"])
                parts: List[bpy.types.Object] = []
                sources = []
                authors = []
                # Keep vertex count compact so 60 morph targets fit cleanly <= 700 KiB after Meshopt.
                per_piece_budget = spec.get("per_piece_max_verts", max(420, 1280 // max(1, len(mhclos))))
                for mrel in mhclos:
                    part, lic = fit_mhclo(mrel, "Clothes")
                    apply_decimate_without_losing_shape_keys(part, min(0.65, spec.get("decimate", 0.45)), max_verts=per_piece_budget)
                    push_along_normals(part, spec.get("push", 0.008))
                    mat_piece = resolve_piece_material_params(oid, spec, mrel, tex_index)
                    part.data.materials.clear()
                    part.data.materials.append(mat_piece)
                    for poly in part.data.polygons:
                        poly.material_index = 0
                        poly.use_smooth = True
                    parts.append(part)
                    sources.append(mrel)
                    authors.append(lic["author"])
                joined = join_meshes(parts, f"Outfit_{oid}")
                # Attach custom Blender-authored collar/belt/buckle/pauldron/LED details snapped via KDTree
                detail_objs = add_outfit_detail_parts(rig, oid, spec, lm, garment_obj=joined)
                if detail_objs:
                    joined = join_meshes([joined] + detail_objs, f"Outfit_{oid}")
                n_sk = transfer_shape_keys_knn(
                    joined, human, kd, OUTFIT_MORPH_KEYS, k=4, prune_noise=max(0.0005, spec.get("prune_noise", 0.0005))
                )
                hide_regions = spec.get(f"hideRegions_{variant}", spec["hideRegions"])
                out_path = out_root / "wearables" / "outfits" / oid / f"{variant}.glb"
                meta = {
                    "contractVersion": "SagaTreeModularAvatarGlbV1",
                    "role": "wearable",
                    "slot": "torso",
                    "bodyFamily": "standard",
                    "hideRegions": hide_regions,
                    "displayName": spec["label"],
                }
                size = export_glb(rig, joined, out_path, meta)
                manifest_entries.append({
                    "id": oid,
                    "category": "outfit",
                    "variant": variant,
                    "label": spec["label"],
                    "path": f"/assets/avatars/wearables/outfits/{oid}/{variant}.glb",
                    "bytes": size,
                    "verts": len(joined.data.vertices),
                    "shapeKeys": n_sk,
                    "hideRegions": hide_regions,
                    "sources": sources,
                    "authors": sorted(set(authors)),
                    "license": "CC0-1.0",
                })
                print(f"  [outfit] {oid}/{variant}: {size // 1024} KB, {len(joined.data.vertices)}v, {n_sk}sk")
                bpy.data.objects.remove(joined, do_unlink=True)
        finally:
            if tc_temp_dir is not None:
                tc_temp_dir.cleanup()

    # 2) HYBRID HAIR (or opt-in CC-06 Block B sculpted prototype ONLY for short/masculine)
    if only_cat in (None, "hair"):
        for spec in HAIR_SPECS:
            hid = spec["id"]
            if only_ids is not None and hid not in only_ids:
                continue
            # CC-06 Block B diagnosis: build_sculpted_hair() was previously dead code while the
            # loop always imported MakeHuman alpha planes. Opt-in ONLY for 1-figure prototype!
            use_hair_cards = (
                cc08a_hair_cards
                and (
                    (hid == "short" and variant in ("feminine", "masculine"))
                    or hid in ("long", "ponytail-tech", "buzz-undercut", "dwarf-braids", "topknot")
                )
            )
            use_sculpt_proto = (
                not use_hair_cards
                and stylized_prototype_masculine
                and (variant == "masculine" or (stylized_prototype_mira_oren and variant == "feminine"))
                and hid == "short"
                and strand_tex is not None
            )
            if use_hair_cards:
                atlas_dir = hair_card_atlas_dir or _hcb.ATLAS_DIR
                h_obj, extras = _hcb.build_hair_card_asset(
                    hid,
                    human,
                    rig,
                    lm,
                    lambda name, color, **kw: make_mat(name, color, **kw),
                    variant=variant,
                    atlas_dir=atlas_dir,
                )
                if extras:
                    h_obj = join_meshes([h_obj, *extras], f"Hair_{hid}")
                n_sk = transfer_shape_keys_knn(
                    h_obj, human, kd, head_preset_keys, rigid_head_group=True, head_ctx=head_ctx, prune_noise=0.0002
                )
                h_sources = [
                    f"blender-5.0-hair-cards-cc09a-{hid}-{variant}"
                    if hid in ("buzz-undercut", "dwarf-braids", "topknot")
                    else f"blender-5.0-hair-cards-cc08a-{hid}-{variant}"
                ]
                h_authors = ["SagaTree 0-Credit Pipeline"]
            elif use_sculpt_proto:
                h_obj, extras = _hsb.build_sculpted_hair(
                    hid,
                    human,
                    rig,
                    lm,
                    strand_tex,
                    lambda name, color, **kw: make_mat(name, color, **kw),
                    variant=variant,
                )
                if extras:
                    h_obj = join_meshes([h_obj, *extras], f"Hair_{hid}")
                n_sk = transfer_shape_keys_knn(
                    h_obj, human, kd, head_preset_keys, rigid_head_group=True, head_ctx=head_ctx, prune_noise=0.0002
                )
                if stylized_prototype_mira_oren:
                    h_sources = [
                        "blender-5.0-sculpted-hair-mira-kell"
                        if variant == "feminine"
                        else "blender-5.0-sculpted-hair-oren-vask"
                    ]
                else:
                    h_sources = ["blender-5.0-sculpted-hair-prototype"]
                h_authors = ["SagaTree 0-Credit Pipeline"]
            else:
                mrel = spec["mhclo"]
                h_obj, lic = fit_mhclo(mrel, "Hair")
                apply_decimate_without_losing_shape_keys(h_obj, min(0.75, spec.get("decimate", 0.62)), max_verts=1200)
                push_along_normals(h_obj, 0.003)
                h_tex = (tex_index or {}).get("hair", {}).get(mrel)
                mat_h = make_hair_material("Hair", (1.0, 1.0, 1.0), tex_entry=h_tex, strand_tex=strand_tex)
                h_obj.data.materials.clear()
                h_obj.data.materials.append(mat_h)
                for poly in h_obj.data.polygons:
                    poly.material_index = 0
                    poly.use_smooth = True
                join_list = [h_obj]
                if strand_tex is not None:
                    is_shaved = hid in ("warrior-mohawk", "buzz-undercut")
                    cap = _hsb.build_scalp_under_cap(
                        human,
                        rig,
                        lm,
                        strand_tex,
                        side_width_frac=0.45 if is_shaved else 0.98,
                        forehead_drop=0.0,
                        nape_drop=0.008 if hid in ("long", "silver-cascade", "dwarf-braids") else 0.0,
                        offset_m=0.0022,
                    )
                    join_list.append(cap)
                if len(join_list) > 1:
                    h_obj = join_meshes(join_list, f"Hair_{hid}")
                n_sk = transfer_shape_keys_knn(
                    h_obj, human, kd, head_preset_keys, rigid_head_group=True, head_ctx=head_ctx, prune_noise=0.0002
                )
                if spec.get("data_cables"):
                    cables = add_data_cables_to_hair(rig, lm)
                    transfer_shape_keys_knn(
                        cables, human, kd, HEAD_MORPH_KEYS, head_affine_only=True, head_ctx=head_ctx
                    )
                    h_obj = join_meshes([h_obj, cables], f"Hair_{hid}")
                h_sources = [mrel, "blender-5.0-body-vg-scalp-cap"]
                h_authors = [lic["author"]]
            out_path = out_root / "traits" / "hair" / hid / f"{variant}.glb"
            meta = {
                "contractVersion": "SagaTreeModularAvatarGlbV1",
                "role": "trait",
                "slot": "hair",
                "bodyFamily": "standard",
                "displayName": spec["label"],
            }
            size = export_glb(rig, h_obj, out_path, meta)
            manifest_entries.append({
                "id": hid,
                "category": "hair",
                "variant": variant,
                "label": spec["label"],
                "path": f"/assets/avatars/traits/hair/{hid}/{variant}.glb",
                "bytes": size,
                "verts": len(h_obj.data.vertices),
                "shapeKeys": n_sk,
                "sources": h_sources,
                "authors": h_authors,
                "license": "CC0-1.0",
            })
            print(f"  [hair]   {hid}/{variant}: {size // 1024} KB, {len(h_obj.data.vertices)}v, {n_sk}sk ({h_sources[0]})")
            bpy.data.objects.remove(h_obj, do_unlink=True)

    # 3) HYBRID BEARDS (or opt-in CC-06 Block B sculpted prototype ONLY for beard-full/masculine)
    if only_cat in (None, "beard"):
        for spec in BEARD_SPECS:
            bid = spec["id"]
            if only_ids is not None and bid not in only_ids:
                continue
            use_beard_cards = cc08a_hair_cards and bid == "beard-full"
            use_sculpt_proto = (
                not use_beard_cards
                and stylized_prototype_masculine
                and variant == "masculine"
                and bid == "beard-full"
                and strand_tex is not None
            )
            if use_beard_cards:
                atlas_dir = hair_card_atlas_dir or _hcb.ATLAS_DIR
                b_obj, extras = _hcb.build_beard_card_asset(
                    bid,
                    human,
                    rig,
                    lm,
                    atlas_dir=atlas_dir,
                )
                if extras:
                    b_obj = join_meshes([b_obj, *extras], f"Beard_{bid}")
                n_sk = transfer_shape_keys_knn(
                    b_obj, human, head_ctx[0], head_preset_keys, k=6, prune_noise=0.0002
                )
                b_sources = [f"blender-5.0-beard-cards-cc08a-{bid}-{variant}"]
                b_authors = ["SagaTree 0-Credit Pipeline"]
            elif use_sculpt_proto:
                b_obj, extras = _hsb.build_sculpted_beard(
                    bid,
                    human,
                    rig,
                    lm,
                    strand_tex,
                    lambda name, color, **kw: make_mat(name, color, **kw),
                )
                if extras:
                    b_obj = join_meshes([b_obj, *extras], f"Beard_{bid}")
                n_sk = transfer_shape_keys_knn(
                    b_obj, human, head_ctx[0], head_preset_keys, k=6, prune_noise=0.0002
                )
                b_sources = ["blender-5.0-sculpted-beard-prototype"]
                b_authors = ["SagaTree 0-Credit Pipeline"]
            else:
                mrel = spec["mhclo"]
                b_obj, lic = fit_mhclo(mrel, "Clothes")
                apply_decimate_without_losing_shape_keys(b_obj, min(0.80, spec.get("decimate", 0.72)), max_verts=950)
                push_along_normals(b_obj, 0.0028)
                b_tex = (tex_index or {}).get("hair", {}).get(mrel)
                mat_b = make_hair_material("Beard", (1.0, 1.0, 1.0), tex_entry=b_tex, strand_tex=strand_tex)
                b_obj.data.materials.clear()
                b_obj.data.materials.append(mat_b)
                for poly in b_obj.data.polygons:
                    poly.material_index = 0
                    poly.use_smooth = True
                n_sk = transfer_shape_keys_knn(
                    b_obj, human, kd, HEAD_MORPH_KEYS, rigid_head_group=True, head_ctx=head_ctx
                )
                if spec.get("cyber_chin"):
                    bm_led = bmesh.new()
                    bmesh.ops.create_cube(
                        bm_led,
                        size=1.0,
                        matrix=Matrix.Translation(Vector((0.0, lm["jaw_front_y"] - 0.006, lm["jaw_z"] + 0.015)))
                        @ Matrix.Diagonal((0.036, 0.007, 0.006, 1.0)),
                    )
                    led_obj = make_bmesh_object(
                        "beard_cyber_led",
                        bm_led,
                        make_mat("Beard_Cyber_LED", (0.12, 0.88, 0.98), roughness=0.15, emission=(0.12, 0.88, 0.98), emission_strength=3.2),
                        "head",
                        rig,
                    )
                    transfer_shape_keys_knn(led_obj, human, kd, HEAD_MORPH_KEYS, head_affine_only=True, head_ctx=head_ctx)
                    b_obj = join_meshes([b_obj, led_obj], f"Beard_{bid}")
                b_sources = [mrel]
                b_authors = [lic["author"]]
            out_path = out_root / "traits" / "beard" / bid / f"{variant}.glb"
            meta = {
                "contractVersion": "SagaTreeModularAvatarGlbV1",
                "role": "trait",
                "slot": "hair",
                "bodyFamily": "standard",
                "displayName": spec["label"],
            }
            size = export_glb(rig, b_obj, out_path, meta)
            manifest_entries.append({
                "id": bid,
                "category": "beard",
                "variant": variant,
                "label": spec["label"],
                "path": f"/assets/avatars/traits/beard/{bid}/{variant}.glb",
                "bytes": size,
                "verts": len(b_obj.data.vertices),
                "shapeKeys": n_sk,
                "sources": b_sources,
                "authors": b_authors,
                "license": "CC0-1.0",
            })
            print(f"  [beard]  {bid}/{variant}: {size // 1024} KB, {len(b_obj.data.vertices)}v, {n_sk}sk ({b_sources[0]})")
            bpy.data.objects.remove(b_obj, do_unlink=True)

    # 3b) SCULPTED 3D EYEBROWS (CC0-1.0 brow-conforming strand clumps synced to hair color)
    if only_cat in (None, "eyebrows") and strand_tex is not None:
        for spec in EYEBROW_SPECS:
            ebid = spec["id"]
            if only_ids is not None and ebid not in only_ids:
                continue
            eb_obj = _hsb.build_sculpted_eyebrows(ebid, human, rig, lm, strand_tex, variant=variant)
            eyebrow_keys = list(HEAD_MORPH_KEYS) + [
                kb.name
                for kb in (human.data.shape_keys.key_blocks if human.data.shape_keys else ())
                if kb.name.startswith("sd_face_") and kb.name not in HEAD_MORPH_KEYS
            ]
            n_sk = transfer_shape_keys_knn(
                eb_obj, human, head_ctx[0], eyebrow_keys, k=6, prune_noise=0.0002
            )
            out_path = out_root / "traits" / "eyebrows" / ebid / f"{variant}.glb"
            meta = {
                "contractVersion": "SagaTreeModularAvatarGlbV1",
                "role": "trait",
                "slot": "hair",
                "bodyFamily": "standard",
                "displayName": spec["label"],
            }
            size = export_glb(rig, eb_obj, out_path, meta)
            manifest_entries.append({
                "id": ebid,
                "category": "eyebrows",
                "variant": variant,
                "label": spec["label"],
                "path": f"/assets/avatars/traits/eyebrows/{ebid}/{variant}.glb",
                "bytes": size,
                "verts": len(eb_obj.data.vertices),
                "shapeKeys": n_sk,
                "sources": ["blender-5.0-sculpted-eyebrows"],
                "authors": ["SagaTree 0-Credit Pipeline"],
                "license": "CC0-1.0",
            })
            print(f"  [brows]  {ebid}/{variant}: {size // 1024} KB, {len(eb_obj.data.vertices)}v, {n_sk}sk")
            bpy.data.objects.remove(eb_obj, do_unlink=True)

    # 4) BLENDER-AUTHORED HEAD PROPS & CYBERWARE (with species morph conformance)
    if only_cat in (None, "props"):
        for pid in PROC_PROP_IDS:
            if only_ids is not None and pid not in only_ids:
                continue
            p_obj, cat, label = build_procedural_prop(
                pid,
                rig,
                lm,
                human,
                horn_tex=(horn_tex if (stylized_prototype_masculine and variant == "masculine" and pid == "horns-curved") else None),
            )
            if pid == "amulet":
                n_sk = transfer_shape_keys_knn(p_obj, human, kd, OUTFIT_MORPH_KEYS, k=4)
            else:
                prop_keys = head_preset_keys if (stylized_prototype_masculine and variant == "masculine" and pid == "horns-curved") else HEAD_MORPH_KEYS
                n_sk = transfer_shape_keys_knn(
                    p_obj, human, kd, prop_keys, head_affine_only=True, head_ctx=head_ctx
                )
            if pid in ("horns-curved", "horns-small"):
                if pid == "horns-curved":
                    h_socks = [
                        _snap_horn_base_to_skull(human, Vector((s * lm["head_rx"] * 0.52, lm["head_front_y"] + 0.048, lm["eye_l"].z + 0.064)), embed=0.007)
                        for s in (-1.0, 1.0)
                    ]
                else:
                    h_socks = [
                        _snap_horn_base_to_skull(human, Vector((s * lm["head_rx"] * 0.48, lm["head_front_y"] + 0.036, lm["eye_l"].z + 0.068)), embed=0.0065)
                        for s in (-1.0, 1.0)
                    ]
                n_sk = add_horn_shape_keys(p_obj, lm, socket_pts=h_socks)
            out_path = out_root / "traits" / cat / pid / f"{variant}.glb"
            meta = {
                "contractVersion": "SagaTreeModularAvatarGlbV1",
                "role": "trait" if cat == "head-props" else "prop",
                "slot": "ears" if pid in ("horns-curved", "horns-small", "antennae") else "accessory",
                "bodyFamily": "standard",
                "attachmentAnchor": "upperChest" if pid == "amulet" else "head",
                "displayName": label,
            }
            size = export_glb(rig, p_obj, out_path, meta)
            manifest_entries.append({
                "id": pid,
                "category": cat,
                "variant": variant,
                "label": label,
                "path": f"/assets/avatars/traits/{cat}/{pid}/{variant}.glb",
                "bytes": size,
                "verts": len(p_obj.data.vertices),
                "shapeKeys": n_sk,
                "sources": ["blender-5.0-procedural"],
                "authors": ["SagaTree 0-Credit Pipeline"],
                "license": "CC0-1.0",
            })
            print(f"  [prop]   {cat}/{pid}/{variant}: {size // 1024} KB, {len(p_obj.data.vertices)}v, {n_sk}sk")
            bpy.data.objects.remove(p_obj, do_unlink=True)

    print(f"=== Variant {variant} done in {time.time() - t0:.1f}s ===")


def main() -> None:
    args = parse_args()
    hs, ts, targets_root = load_mpfb()
    tex_index: Optional[dict] = None
    tex_cache = args.get("tex_cache")
    if tex_cache:
        idx_file = tex_cache / "tex_index.json"
        if not idx_file.exists():
            raise SystemExit(f"Missing tex_index.json at {idx_file} — run scripts/blender/prepare-cc03-textures.py first!")
        raw_index = json.loads(idx_file.read_text(encoding="utf-8"))
        # Resolve every relative filename strictly inside tex_cache (reject symlinks & traversal).
        tex_index = {
            "hair": {
                k: {
                    "diffuse": resolve_cached_texture(tex_cache, v.get("diffuse")),
                    "normal": resolve_cached_texture(tex_cache, v.get("normal")),
                    "orm": resolve_cached_texture(tex_cache, v.get("orm")),
                    "hasAlpha": bool(v.get("hasAlpha")),
                }
                for k, v in raw_index.get("hair", {}).items()
            },
            "garments": {
                k: {
                    "diffuse": resolve_cached_texture(tex_cache, v.get("diffuse")),
                    "normal": resolve_cached_texture(tex_cache, v.get("normal")),
                    "orm": resolve_cached_texture(tex_cache, v.get("orm")),
                }
                for k, v in raw_index.get("garments", {}).items()
            },
            "graded": {
                k: resolve_cached_texture(tex_cache, v)
                for k, v in raw_index.get("graded", {}).items()
            },
            "procNormals": {
                k: resolve_cached_texture(tex_cache, v)
                for k, v in raw_index.get("procNormals", {}).items()
            },
            "procOrms": {
                k: resolve_cached_texture(tex_cache, v)
                for k, v in raw_index.get("procOrms", {}).items()
            },
        }
        print(f"Loaded texture cache: {idx_file}")
    elif args.get("allow_untextured"):
        print("[INFO] --allow-untextured set: building without PBR texture cache.")
    strand_tex = _hsb.ensure_strand_textures(tex_cache) if tex_cache else None
    horn_tex = _hsb.ensure_horn_keratin_textures(tex_cache) if (tex_cache and args.get("stylized_prototype_masculine")) else None
    manifest_entries: List[dict] = []
    for variant in args["variants"]:
        if variant not in VARIANT_MACRO_MAP:
            raise SystemExit(f"Unknown variant: {variant}")
        build_for_variant(
            variant,
            args["assets_dir"],
            args["out_root"],
            hs,
            ts,
            targets_root,
            args["only_cat"],
            args["only_ids"],
            tex_index,
            manifest_entries,
            strand_tex=strand_tex,
            horn_tex=horn_tex,
            export_scalp_caps_dir=args.get("export_scalp_caps_dir"),
            stylized_prototype_masculine=bool(args.get("stylized_prototype_masculine")),
            stylized_prototype_mira_oren=bool(args.get("stylized_prototype_mira_oren")),
            cc08a_hair_cards=bool(args.get("cc08a_hair_cards")),
            hair_card_atlas_dir=(tex_cache / "hair_cards") if tex_cache else None,
        )
    if args.get("export_scalp_caps_dir") is not None:
        print(f"\nCC-06 scalp caps exported -> {args['export_scalp_caps_dir']}")
        return
    manifest_path = args["out_root"] / "traits" / "manifest.json"
    if args["only_cat"] or args["only_ids"] or set(args["variants"]) != {"masculine", "feminine", "neutral"}:
        print(f"\nCC-03 filtered run complete ({len(manifest_entries)} GLBs) — skipping full manifest.json overwrite.")
        return
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    total_bytes = sum(e["bytes"] for e in manifest_entries)
    payload = {
        "contractVersion": "SagaTreeModularContentPackV1",
        "license": "CC0-1.0",
        "meshyCreditsUsed": 0,
        "count": len(manifest_entries),
        "totalBytes": total_bytes,
        "assets": manifest_entries,
    }
    manifest_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print(f"\nCC-03 content pack complete: {len(manifest_entries)} GLBs, {total_bytes / (1024 * 1024):.2f} MB -> {manifest_path}")


if __name__ == "__main__":
    main()
