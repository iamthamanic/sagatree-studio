#!/usr/bin/env python3
"""
Deterministic Pillow texture preprocessor for SagaTree CC-03 modular assets (PR 2).
Runs under host Python 3 (with Pillow) because Blender 5.0's bundled Python lacks PIL.

Reads CC0-1.0 textures from --assets-dir, writes compact preprocessed JPEG/PNG assets to
--out-dir, and emits <out-dir>/tex_index.json with relative filenames for
scripts/blender/build-avatar-content-pack.py.

0 Meshy credits. 100% CC0-1.0 local pipeline.
"""

from __future__ import annotations

import argparse
import json
import math
import re
from pathlib import Path
from typing import Dict, Optional, Tuple

from PIL import Image, ImageFilter

NON_CC0_RE = re.compile(
    r"(agpl|lgpl|gpl|cc[-_ /]?(?:by|nc|nd|sa)|attribution|sharealike|non[- ]?commercial|"
    r"no[- ]?derivatives|all rights reserved|proprietary|\b(?:mit|apache|bsd|mpl|isc)\b)"
)


def verify_cc0_mhclo(mhclo_path: Path) -> None:
    """Fail-fast unless leading header declares exact CC0 / CC0-1.0 with zero conflicting tokens."""
    if not mhclo_path.exists():
        raise FileNotFoundError(f"Missing CC0 asset: {mhclo_path}")
    text = mhclo_path.read_text(encoding="utf-8", errors="ignore")
    header_lines = []
    for raw in text.splitlines():
        s = raw.strip()
        if not s:
            continue
        if s.startswith("#"):
            header_lines.append(s)
            continue
        break
    header_low = "\n".join(header_lines).lower()
    if NON_CC0_RE.search(header_low):
        raise RuntimeError(f"LICENSE VIOLATION (non-CC0 token) in {mhclo_path}")
    explicit = [
        m.group(1).strip().lower()
        for line in header_lines
        if (m := re.match(r"^#\s*license\s*[: ]+\s*(.+?)\s*$", line, flags=re.I))
    ]
    if explicit:
        for val in explicit:
            if not re.match(r"^cc[- ]?0(?:[- ]1\.0)?$", val):
                raise RuntimeError(f"LICENSE VIOLATION (explicit license {val!r}) in {mhclo_path}")
    else:
        ok = any(
            not re.search(r"\b(?:not|never|no)\b", ln)
            and bool(
                re.search(r"explicitly released as cc0", ln)
                or re.search(r"^#\s*[^#\n]+?\s+-\s*cc[- ]?0(?:[- ]1\.0)?\s*$", ln)
            )
            for ln in (l.lower() for l in header_lines)
        )
        if not ok:
            raise RuntimeError(f"LICENSE VIOLATION (missing/ambiguous CC0 header) in {mhclo_path}")


def safe_under_dir(base_dir: Path, raw_rel: str) -> Optional[Path]:
    """Reject absolute paths, parent traversal, and symlinks outside base_dir."""
    val = raw_rel.strip()
    if not val:
        return None
    rel_p = Path(val)
    if rel_p.is_absolute() or ".." in rel_p.parts:
        raise RuntimeError(f"Unsafe texture/material path rejected: {raw_rel!r}")
    candidate = base_dir / rel_p
    if candidate.is_symlink():
        raise RuntimeError(f"Symlink texture/material path rejected: {candidate}")
    if not candidate.exists():
        return None
    resolved = candidate.resolve()
    if not resolved.is_relative_to(base_dir.resolve()):
        raise RuntimeError(f"Path escapes allowed directory ({base_dir}): {resolved}")
    return resolved if resolved.is_file() else None


def parse_mhmat(mhclo_path: Path, assets_dir: Path) -> Dict[str, str]:
    """Read sibling .mhmat referenced by .mhclo (or first sorted .mhmat in directory)."""
    mhmat_path: Optional[Path] = None
    if mhclo_path.exists():
        for raw in mhclo_path.read_text(encoding="utf-8", errors="ignore").splitlines():
            s = raw.strip()
            if s.lower().startswith("material "):
                cand = safe_under_dir(mhclo_path.parent, s.split(None, 1)[1].strip())
                if cand is not None:
                    mhmat_path = cand
                    break
    if mhmat_path is None:
        mhmats = sorted(p for p in mhclo_path.parent.glob("*.mhmat") if not p.is_symlink())
        if mhmats:
            cand = mhmats[0].resolve()
            if not cand.is_relative_to(assets_dir.resolve()):
                raise RuntimeError(f"mhmat escapes assets_dir: {cand}")
            mhmat_path = cand
    if mhmat_path is None:
        return {}
    out: Dict[str, str] = {}
    for raw in mhmat_path.read_text(encoding="utf-8", errors="ignore").splitlines():
        s = raw.strip()
        if not s or s.startswith("#"):
            continue
        parts = s.split(None, 1)
        if len(parts) == 2:
            out[parts[0].lower()] = parts[1].strip()
    return out


def is_tangent_space_normal_map(src_path: Path) -> bool:
    """Validate numerically that a normal map is tangent-space Z-up blue (reject object-space maps)."""
    with Image.open(src_path) as raw:
        probe = raw.convert("RGB").resize((64, 64), Image.Resampling.BILINEAR)
        px = list(probe.getdata())
    n = len(px)
    if n == 0:
        return False
    mean_r = sum(c[0] for c in px) / n
    mean_g = sum(c[1] for c in px) / n
    mean_b = sum(c[2] for c in px) / n
    return mean_b >= 200.0 and abs(mean_r - 128.0) <= 30.0 and abs(mean_g - 128.0) <= 30.0


def normalize_hair_diffuse(
    src_path: Path,
    out_dir: Path,
    stem: str,
    *,
    size: int = 512,
    force_opaque: bool = False,
) -> Tuple[Path, bool]:
    """Convert hair/beard diffuse into neutral luminance-normalized strand map for live 3-color tinting."""
    with Image.open(src_path) as raw:
        im = raw.convert("RGBA").resize((size, size), Image.Resampling.LANCZOS)
    px = im.load()

    lums = []
    min_a = 255
    max_a = 0
    for y in range(size):
        for x in range(size):
            r, g, b, a = px[x, y]
            if a < min_a:
                min_a = a
            if a > max_a:
                max_a = a
            if a >= 96:
                lums.append(0.2126 * r + 0.7152 * g + 0.0722 * b)

    has_alpha = (not force_opaque) and (min_a < 245) and (max_a > 20)
    if lums:
        lums.sort()
        lo = lums[max(0, int(len(lums) * 0.05))]
        hi = lums[min(len(lums) - 1, int(len(lums) * 0.95))]
        span = max(24.0, hi - lo)
    else:
        lo, span = 0.0, 255.0

    alpha_scale = (255.0 / float(max(1, max_a))) if (has_alpha and max_a < 245) else 1.0

    out_im = Image.new("RGBA" if has_alpha else "RGB", (size, size))
    opx = out_im.load()
    for y in range(size):
        # Subtle root-to-tip luminance gradient (darker roots -> luminous mid-shaft -> soft tips)
        v = y / float(max(1, size - 1))
        root_ao = 0.72 + 0.28 * min(1.0, v / 0.35) - 0.12 * max(0.0, (v - 0.78) / 0.22)
        for x in range(size):
            r, g, b, a = px[x, y]
            lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
            norm = max(0.0, min(1.0, (lum - lo) / span))
            shade = min(255, int(round((0.50 + 0.50 * norm) * root_ao * 255.0)))
            if has_alpha:
                na = int(round(min(255.0, a * alpha_scale)))
                if na < 32:
                    na = 0
                elif na > 210:
                    na = 255
                opx[x, y] = (shade, shade, shade, na)
            else:
                opx[x, y] = (shade, shade, shade)

    if has_alpha:
        out_path = out_dir / f"{stem}_hair.png"
        out_im.save(out_path, format="PNG", optimize=True)
    else:
        out_path = out_dir / f"{stem}_hair.jpg"
        out_im.save(out_path, format="JPEG", quality=84, optimize=True)
    return out_path, has_alpha


def make_normal_from_height(height_img: Image.Image, strength: float = 2.0) -> Image.Image:
    """Convert grayscale height/bump image into tangent-space OpenGL normal map."""
    w, h = height_img.size
    g = height_img.convert("L").load()
    out = Image.new("RGB", (w, h))
    opx = out.load()
    for y in range(h):
        ym = (y - 1) % h
        yp = (y + 1) % h
        for x in range(w):
            xm = (x - 1) % w
            xp = (x + 1) % w
            dx = (g[xp, y] - g[xm, y]) * (strength / 255.0)
            dy = (g[x, yp] - g[x, ym]) * (strength / 255.0)
            # OpenGL/glTF +Y up (Pillow row index y increases downward): ny = +dy
            nx, ny, nz = -dx, dy, 1.0
            inv = 1.0 / math.sqrt(nx * nx + ny * ny + nz * nz)
            opx[x, y] = (
                int(max(0, min(255, (nx * inv * 0.5 + 0.5) * 255))),
                int(max(0, min(255, (ny * inv * 0.5 + 0.5) * 255))),
                int(max(0, min(255, (nz * inv * 0.5 + 0.5) * 255))),
            )
    return out


def _hash01(ix: int, iy: int, seed: int) -> float:
    """Deterministic integer hash mapped to [0, 1]."""
    n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFFFF) / float(0xFFFFFF)


def _periodic_value_noise(
    x: int, y: int, size: int, cells_x: int, seed: int, cells_y: Optional[int] = None
) -> float:
    """Smooth tileable 2D value noise in [0, 1] over a periodic size x size grid with anisotropic cells."""
    cy = cells_x if cells_y is None else cells_y
    fx = (x / float(size)) * cells_x
    fy = (y / float(size)) * cy
    x0 = int(math.floor(fx)) % cells_x
    y0 = int(math.floor(fy)) % cy
    x1 = (x0 + 1) % cells_x
    y1 = (y0 + 1) % cy
    tx = fx - math.floor(fx)
    ty = fy - math.floor(fy)
    ux = tx * tx * (3.0 - 2.0 * tx)
    uy = ty * ty * (3.0 - 2.0 * ty)
    c00 = _hash01(x0, y0, seed)
    c10 = _hash01(x1, y0, seed)
    c01 = _hash01(x0, y1, seed)
    c11 = _hash01(x1, y1, seed)
    nx0 = c00 + (c10 - c00) * ux
    nx1 = c01 + (c11 - c01) * ux
    return nx0 + (nx1 - nx0) * uy


def make_procedural_normal(kind: str, out_dir: Path, size: int = 256) -> Path:
    """Seamless CC0 procedural tangent-space normal map per material class (cloth/leather/metal/hair)."""
    out_path = out_dir / f"_proc_norm_{kind}_{size}.jpg"
    h_im = Image.new("L", (size, size))
    px = h_im.load()
    for y in range(size):
        for x in range(size):
            if kind == "cloth":
                # Crisp fine plain-weave threads with subtle fiber variance
                tx = x & 3
                ty = y & 3
                checker = ((x >> 2) + (y >> 2)) & 1
                thread = math.sin(tx * math.pi * 0.5) if checker == 0 else math.sin(ty * math.pi * 0.5)
                grain = _periodic_value_noise(x, y, size, 32, 11) - 0.5
                val = 128 + 24 * thread + 14 * grain
            elif kind == "leather":
                # Isotropic pebbled leather micro-grain (no diagonal sine waves)
                n1 = _periodic_value_noise(x, y, size, 48, 23)
                n2 = _periodic_value_noise(x, y, size, 96, 37)
                n3 = _periodic_value_noise(x, y, size, 16, 41)
                pebble = (1.0 - abs(n1 * 2.0 - 1.0)) ** 0.7
                val = 128 + 46 * (pebble - 0.5) + 18 * (n2 - 0.5) + 14 * (n3 - 0.5)
            elif kind == "metal":
                # Tileable horizontal brushed streaks + subtle micro-scratches (anisotropic cells, zero wrap seam)
                streak = _periodic_value_noise(x, y, size, 8, 53) * 0.35 + _periodic_value_noise(
                    x, y, size, 16, 59, cells_y=64
                ) * 0.65
                micro = _periodic_value_noise(x, y, size, 96, 61)
                val = 128 + 22 * (streak - 0.5) + 10 * (micro - 0.5)
            elif kind == "hair":
                # Tileable vertical micro-strands (anisotropic cells, zero wrap seam or stair-step banding)
                s_fine = _periodic_value_noise(x, y, size, 96, 71, cells_y=12)
                s_mid = _periodic_value_noise(x, y, size, 48, 79, cells_y=6)
                s_soft = _periodic_value_noise(x, y, size, 24, 83, cells_y=3)
                val = 128 + 24 * (s_fine - 0.5) + 18 * (s_mid - 0.5) + 10 * (s_soft - 0.5)
            else:
                val = 128
            px[x, y] = int(max(0, min(255, val)))
    blur_r = 0.45 if kind == "leather" else (0.35 if kind == "hair" else 0.5)
    h_im = h_im.filter(ImageFilter.GaussianBlur(radius=blur_r))
    strength = {"cloth": 1.35, "leather": 1.5, "metal": 1.05, "hair": 0.9}.get(kind, 1.3)
    n_im = make_normal_from_height(h_im, strength=strength)
    n_im.save(out_path, format="JPEG", quality=82, optimize=True)
    return out_path


def make_procedural_orm(kind: str, out_dir: Path, size: int = 256) -> Path:
    """Seamless CC0 packed ORM texture (R=AO, G=Roughness, B=Metallic) per material class."""
    out_path = out_dir / f"_proc_orm_{kind}_{size}.jpg"
    ao_im = Image.new("L", (size, size))
    r_im = Image.new("L", (size, size))
    m_im = Image.new("L", (size, size))
    apx, rpx, mpx = ao_im.load(), r_im.load(), m_im.load()
    for y in range(size):
        v = y / float(max(1, size - 1))
        for x in range(size):
            if kind == "cloth":
                tx = x & 3
                ty = y & 3
                checker = ((x >> 2) + (y >> 2)) & 1
                weave = 0.5 + 0.5 * (math.sin(tx * math.pi * 0.5) if checker == 0 else math.sin(ty * math.pi * 0.5))
                n = _periodic_value_noise(x, y, size, 24, 17)
                ao = 0.86 + 0.14 * weave
                rough = 0.82 + 0.10 * (1.0 - weave) + 0.04 * (n - 0.5)
                metal = 0.0
            elif kind == "leather":
                n1 = _periodic_value_noise(x, y, size, 48, 23)
                n2 = _periodic_value_noise(x, y, size, 16, 41)
                pebble = (1.0 - abs(n1 * 2.0 - 1.0)) ** 0.7
                ao = 0.84 + 0.16 * pebble
                rough = 0.48 + 0.16 * (1.0 - pebble) + 0.06 * (n2 - 0.5)
                metal = 0.0
            elif kind == "metal":
                streak = _periodic_value_noise(x, y, size, 16, 59, cells_y=64)
                patch = _periodic_value_noise(x, y, size, 12, 67)
                ao = 0.84 + 0.16 * (0.6 * streak + 0.4 * patch)
                rough = 0.32 + 0.14 * (1.0 - streak) + 0.06 * (patch - 0.5)
                metal = 0.86
            elif kind == "hair":
                # Matte-silky dielectric hair (no white sheen or metal reflection)
                strand = _periodic_value_noise(x, y, size, 64, 71, cells_y=8)
                root_ao = 0.68 + 0.32 * min(1.0, v / 0.32) - 0.08 * max(0.0, (v - 0.84) / 0.16)
                ao = max(0.60, min(1.0, root_ao * (0.88 + 0.12 * strand)))
                rough = 0.70 + 0.14 * (1.0 - strand)
                metal = 0.0
            else:
                ao, rough, metal = 1.0, 0.70, 0.0
            apx[x, y] = int(max(0, min(255, round(ao * 255.0))))
            rpx[x, y] = int(max(0, min(255, round(rough * 255.0))))
            mpx[x, y] = int(max(0, min(255, round(metal * 255.0))))
    Image.merge("RGB", (ao_im, r_im, m_im)).save(
        out_path, format="JPEG", quality=80, subsampling=0, optimize=True
    )
    return out_path


def process_outfit_diffuse(
    src_path: Path,
    out_dir: Path,
    stem: str,
    *,
    ao_path: Optional[Path] = None,
    tint_rgb: Optional[Tuple[float, float, float]] = None,
    tint_mode: str = "none",
    size: int = 384,
) -> Path:
    """Resize garment diffuse, optionally multiply AO and grade color cleanly."""
    with Image.open(src_path) as raw:
        im = raw.convert("RGB").resize((size, size), Image.Resampling.LANCZOS)
    if ao_path is not None and ao_path.exists():
        with Image.open(ao_path) as raw_ao:
            ao = raw_ao.convert("L").resize((size, size), Image.Resampling.LANCZOS)
        ipx = im.load()
        apx = ao.load()
        for y in range(size):
            for x in range(size):
                r, g, b = ipx[x, y]
                f = 0.55 + 0.45 * (apx[x, y] / 255.0)
                ipx[x, y] = (int(r * f), int(g * f), int(b * f))
    if tint_rgb is not None and tint_mode != "none":
        ipx = im.load()
        tr, tg, tb = tint_rgb
        if tint_mode == "recolor":
            lums = [
                0.2126 * ipx[x, y][0] + 0.7152 * ipx[x, y][1] + 0.0722 * ipx[x, y][2]
                for y in range(0, size, 4)
                for x in range(0, size, 4)
            ]
            lums.sort()
            med = max(40.0, lums[len(lums) // 2]) if lums else 128.0
            for y in range(size):
                for x in range(size):
                    r, g, b = ipx[x, y]
                    lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
                    f = max(0.32, min(1.55, lum / med))
                    ipx[x, y] = (
                        int(max(0, min(255, tr * 255.0 * f))),
                        int(max(0, min(255, tg * 255.0 * f))),
                        int(max(0, min(255, tb * 255.0 * f))),
                    )
        elif tint_mode == "multiply":
            for y in range(size):
                for x in range(size):
                    r, g, b = ipx[x, y]
                    ipx[x, y] = (
                        int(max(0, min(255, r * tr))),
                        int(max(0, min(255, g * tg))),
                        int(max(0, min(255, b * tb))),
                    )
    out_path = out_dir / f"{stem}_diff.jpg"
    im.save(out_path, format="JPEG", quality=82, optimize=True)
    return out_path


def process_normal_map(src_path: Path, out_dir: Path, stem: str, *, size: int = 256, is_bump: bool = False) -> Path:
    with Image.open(src_path) as raw:
        if is_bump:
            im = make_normal_from_height(raw.convert("L").resize((size, size), Image.Resampling.LANCZOS), strength=2.4)
        else:
            im = raw.convert("RGB").resize((size, size), Image.Resampling.LANCZOS)
    out_path = out_dir / f"{stem}_norm.jpg"
    im.save(out_path, format="JPEG", quality=80, optimize=True)
    return out_path


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--assets-dir", required=True)
    parser.add_argument("--out-dir", required=True)
    args = parser.parse_args()

    assets_dir = Path(args.assets_dir).resolve()
    out_dir = Path(args.out_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    hair_entries = {
        "hair/short01/short01.mhclo": 512,
        "hair/long01/long01.mhclo": 512,
        "hair/braid01/braid01.mhclo": 512,
        "hair/cortu_shaggy_green_hair/cortu_shaggy_green_hair.mhclo": 512,
        "hair/ponytail01/ponytail01.mhclo": 512,
        "hair/faydaen_hair_1/faydaen_hair_1.mhclo": 512,
        "hair/short04/short04.mhclo": 512,
        "hair/bob02/bob02.mhclo": 512,
        "hair/toigo_curled_under_bob_with_bangs/toigo_curled_under_bob_with_bangs.mhclo": 512,
        "hair/cortu_short_messy_hair/cortu_short_messy_hair.mhclo": 512,
        "hair/short03/short03.mhclo": 512,
        "hair/short02/short02.mhclo": 512,
        "hair/cortu_strawberry_cloud_hair/cortu_strawberry_cloud_hair.mhclo": 512,
        "hair/culturalibre_hair_05/culturalibre_hair_05.mhclo": 256,
        # Beards
        "clothes/culturalibre_faun_beard/culturalibre_faun_beard.mhclo": 384,
        "clothes/rehmanpolanski_beard_viking/rehmanpolanski_beard_viking.mhclo": 512,
        "clothes/rehmanpolanski_moustache_viking/rehmanpolanski_moustache_viking.mhclo": 256,
    }

    proc_norms = {
        "cloth": make_procedural_normal("cloth", out_dir, 256).name,
        "leather": make_procedural_normal("leather", out_dir, 256).name,
        "metal": make_procedural_normal("metal", out_dir, 256).name,
        "hair": make_procedural_normal("hair", out_dir, 256).name,
    }
    proc_orms = {
        "cloth": make_procedural_orm("cloth", out_dir, 256).name,
        "leather": make_procedural_orm("leather", out_dir, 256).name,
        "metal": make_procedural_orm("metal", out_dir, 256).name,
        "hair": make_procedural_orm("hair", out_dir, 256).name,
    }

    hair_index: Dict[str, dict] = {}
    for rel, sz in hair_entries.items():
        mhclo = safe_under_dir(assets_dir, rel)
        if mhclo is None:
            print(f"[WARN] Missing hair mhclo: {rel}")
            continue
        verify_cc0_mhclo(mhclo)
        meta = parse_mhmat(mhclo, assets_dir)
        diff = safe_under_dir(mhclo.parent, meta["diffusetexture"]) if meta.get("diffusetexture") else None
        norm = safe_under_dir(mhclo.parent, meta["normalmaptexture"]) if meta.get("normalmaptexture") else None
        stem = mhclo.stem.replace(" ", "_")
        entry: Dict[str, object] = {"diffuse": None, "normal": proc_norms["hair"], "orm": proc_orms["hair"], "hasAlpha": False}
        if diff:
            out_p, has_alpha = normalize_hair_diffuse(diff, out_dir, stem, size=sz)
            entry["diffuse"] = out_p.name
            entry["hasAlpha"] = has_alpha
        if norm:
            if "objnorm" in norm.name.lower() or not is_tangent_space_normal_map(norm):
                print(f"  [fallback-norm] {rel}: non-tangent-space normal replaced with flow-normal ({norm.name})")
            else:
                entry["normal"] = process_normal_map(norm, out_dir, f"{stem}_h", size=256).name
        hair_index[rel] = entry
        diff_kb = (out_dir / str(entry["diffuse"])).stat().st_size // 1024 if entry["diffuse"] else 0
        print(f"  [hair-tex] {rel}: alpha={entry['hasAlpha']} diff={diff_kb}KB norm={entry['normal']} orm=hair")

    garment_sources = [
        ("clothes/donitz_monk_robe/donitz_monk_robe.mhclo", "cloth"),
        ("clothes/donitz_monk_robe_hood/donitz_monk_robe_hood.mhclo", "cloth"),
        ("clothes/rehmanpolanski_viking_tunic/rehmanpolanski_viking_tunic.mhclo", "leather"),
        ("clothes/rehmanpolanski_viking_pants/rehmanpolanski_viking_pants.mhclo", "cloth"),
        ("clothes/rehmanpolanski_viking_boots/rehmanpolanski_viking_boots.mhclo", "leather"),
        ("clothes/female_casualsuit01/female_casualsuit01.mhclo", "cloth"),
        ("clothes/male_casualsuit01/male_casualsuit01.mhclo", "cloth"),
        ("clothes/female_elegantsuit01/female_elegantsuit01.mhclo", "cloth"),
        ("clothes/male_elegantsuit01/male_elegantsuit01.mhclo", "cloth"),
        ("clothes/toigo_female_suit/toigo_female_suit.mhclo", "cloth"),
        ("clothes/toigo_male_suit_tie_and_jacket/toigo_male_suit_tie_and_jacket.mhclo", "cloth"),
        ("clothes/male_worksuit01/male_worksuit01.mhclo", "cloth"),
        ("clothes/culturalibre_hero_suit_1/culturalibre_hero_suit_1.mhclo", "leather"),
        ("clothes/culturalibre_hero_suit_2/culturalibre_hero_suit_2.mhclo", "cloth"),
        ("clothes/culturalibre_hero_suit_3/culturalibre_hero_suit_3.mhclo", "cloth"),
        ("clothes/matcreator_mc-scifi-armor_helios/matcreator_mc-scifi-armor_helios.mhclo", "metal"),
        ("clothes/matcreator_mc-scifi-armor_guardian/matcreator_mc-scifi-armor_guardian.mhclo", "metal"),
        ("clothes/matcreator_mc-scifi-armor_jupiter7/matcreator_mc-scifi-armor_jupiter7.mhclo", "metal"),
        ("clothes/shoes01/shoes01.mhclo", "leather"),
        ("clothes/shoes02/shoes02.mhclo", "leather"),
        ("clothes/shoes03/shoes03.mhclo", "leather"),
        ("clothes/shoes04/shoes04.mhclo", "leather"),
    ]

    garment_index: Dict[str, dict] = {}
    for rel, fallback_kind in garment_sources:
        mhclo = safe_under_dir(assets_dir, rel)
        if mhclo is None:
            print(f"[WARN] Missing garment mhclo: {rel}")
            continue
        verify_cc0_mhclo(mhclo)
        meta = parse_mhmat(mhclo, assets_dir)
        diff = safe_under_dir(mhclo.parent, meta["diffusetexture"]) if meta.get("diffusetexture") else None
        norm = safe_under_dir(mhclo.parent, meta["normalmaptexture"]) if meta.get("normalmaptexture") else None
        bump = safe_under_dir(mhclo.parent, meta["bumpmaptexture"]) if meta.get("bumpmaptexture") else None
        ao = safe_under_dir(mhclo.parent, meta["aomaptexture"]) if meta.get("aomaptexture") else None
        if bump is None:
            bump_cands = sorted(p for p in mhclo.parent.glob("*bump*") if not p.is_symlink())
            if bump_cands:
                cand = bump_cands[0].resolve()
                if not cand.is_relative_to(assets_dir.resolve()):
                    raise RuntimeError(f"bump escapes assets_dir: {cand}")
                bump = cand
        stem = mhclo.stem.replace(" ", "_")
        entry: Dict[str, Optional[str]] = {
            "diffuse": None,
            "normal": None,
            "orm": proc_orms[fallback_kind],
            "normalSource": "procedural",
            "matClass": fallback_kind,
        }
        if diff:
            entry["diffuse"] = process_outfit_diffuse(diff, out_dir, stem, ao_path=ao, size=384).name
        if norm and is_tangent_space_normal_map(norm):
            entry["normal"] = process_normal_map(norm, out_dir, stem, size=256).name
            entry["normalSource"] = "cc0"
        elif bump:
            entry["normal"] = process_normal_map(bump, out_dir, stem, size=256, is_bump=True).name
            entry["normalSource"] = "cc0-bump"
        else:
            entry["normal"] = proc_norms[fallback_kind]
        garment_index[rel] = entry
        print(f"  [garment-tex] {rel}: diff={bool(entry['diffuse'])} norm={entry['normal']} ({entry['normalSource']})")

    graded_variants = {
        "robe": ("clothes/donitz_monk_robe/donitz_monk_robe.mhclo", (0.08, 0.34, 0.44), "recolor"),
        "ranger-cloak": ("clothes/donitz_monk_robe_hood/donitz_monk_robe_hood.mhclo", (0.16, 0.34, 0.20), "recolor"),
        "monk-wraps": ("clothes/donitz_monk_robe/donitz_monk_robe.mhclo", (0.66, 0.54, 0.38), "recolor"),
        "noble-fem": ("clothes/female_elegantsuit01/female_elegantsuit01.mhclo", (0.42, 0.12, 0.22), "recolor"),
        "noble-masc": ("clothes/male_elegantsuit01/male_elegantsuit01.mhclo", (0.40, 0.11, 0.20), "recolor"),
        "corpo-fem": ("clothes/toigo_female_suit/toigo_female_suit.mhclo", (0.12, 0.15, 0.20), "recolor"),
        "corpo-masc": ("clothes/toigo_male_suit_tie_and_jacket/toigo_male_suit_tie_and_jacket.mhclo", (0.12, 0.15, 0.20), "recolor"),
        "flight-base": ("clothes/culturalibre_hero_suit_2/culturalibre_hero_suit_2.mhclo", (0.18, 0.28, 0.42), "recolor"),
        "void-base": ("clothes/culturalibre_hero_suit_3/culturalibre_hero_suit_3.mhclo", (0.14, 0.10, 0.22), "recolor"),
        "street-base": ("clothes/culturalibre_hero_suit_1/culturalibre_hero_suit_1.mhclo", (0.16, 0.18, 0.24), "recolor"),
    }
    graded_index: Dict[str, str] = {}
    for key, (rel, rgb, mode) in graded_variants.items():
        mhclo = safe_under_dir(assets_dir, rel)
        if mhclo is None:
            continue
        verify_cc0_mhclo(mhclo)
        meta = parse_mhmat(mhclo, assets_dir)
        diff = safe_under_dir(mhclo.parent, meta["diffusetexture"]) if meta.get("diffusetexture") else None
        ao = safe_under_dir(mhclo.parent, meta["aomaptexture"]) if meta.get("aomaptexture") else None
        if diff:
            out_p = process_outfit_diffuse(
                diff, out_dir, f"graded_{key}", ao_path=ao, tint_rgb=rgb, tint_mode=mode, size=384
            )
            graded_index[key] = out_p.name
            print(f"  [graded] {key}: {out_p.stat().st_size // 1024}KB")

    index_path = out_dir / "tex_index.json"
    index_path.write_text(
        json.dumps(
            {
                "hair": hair_index,
                "garments": garment_index,
                "graded": graded_index,
                "procNormals": proc_norms,
                "procOrms": proc_orms,
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    print(f"Wrote {index_path} ({len(hair_index)} hair/beard, {len(garment_index)} garments, {len(graded_index)} graded)")


if __name__ == "__main__":
    main()
