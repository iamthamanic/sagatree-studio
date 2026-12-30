# Atlas CC0-1.0 PBR Ground, Bark, Foliage & Interior Textures

All WebP files in this directory are **512×512 WebP** public-domain **CC0-1.0** PBR textures sourced from [Poly Haven](https://polyhaven.com/textures) or deterministically authored original alpha-foliage sheets for SagaTree (no attribution required; redistributed under CC0-1.0).

| Local prefix | Source / Asset ID | Source page | License | Conversion |
| :--- | :--- | :--- | :--- | :--- |
| `grass_{diff,nor,rough}.webp` | `aerial_grass_rock` | https://polyhaven.com/a/aerial_grass_rock | CC0-1.0 | 1k JPG → 512×512 WebP (`cwebp -q 82/88`) |
| `forest_{diff,nor,rough}.webp` | `forest_leaves_02` | https://polyhaven.com/a/forest_leaves_02 | CC0-1.0 | 1k JPG → 512×512 WebP (`cwebp -q 82/88`) |
| `sand_{diff,nor,rough}.webp` | `aerial_sand` | https://polyhaven.com/a/aerial_sand | CC0-1.0 | 1k JPG → 512×512 WebP (`cwebp -q 82/88`) |
| `rock_{diff,nor,rough}.webp` | `rock_face` | https://polyhaven.com/a/rock_face | CC0-1.0 | 1k JPG → 512×512 WebP (`cwebp -q 82/88`) |
| `snow_{diff,nor,rough}.webp` | `snow_02` | https://polyhaven.com/a/snow_02 | CC0-1.0 | 1k JPG → 512×512 WebP (`cwebp -q 82/88`) |
| `cobble_{diff,nor,rough}.webp` | `cobblestone_floor_04` | https://polyhaven.com/a/cobblestone_floor_04 | CC0-1.0 | 1k JPG → 512×512 WebP (`cwebp -q 82/88`) |
| `wood_{diff,nor,rough}.webp` | `wood_floor_deck` | https://polyhaven.com/a/wood_floor_deck | CC0-1.0 | 1k JPG → 512×512 WebP (`cwebp -q 82/88`) |
| `bark_{diff,nor,rough}.webp` | `bark_brown_02` | https://polyhaven.com/a/bark_brown_02 | CC0-1.0 | 1k JPG → 512×512 WebP (`cwebp -q 82/88`) |
| `foliage_broadleaf_alpha.webp` | SagaTree procedural botanical sheet | SagaTree Original | CC0-1.0 | 512×512 RGBA WebP (`alphaTest`) |
| `foliage_pine_alpha.webp` | SagaTree procedural botanical sheet | SagaTree Original | CC0-1.0 | 512×512 RGBA WebP (`alphaTest`) |
| `foliage_cypress_alpha.webp` | SagaTree procedural botanical sheet | SagaTree Original | CC0-1.0 | 512×512 RGBA WebP (`alphaTest`) |
| `foliage_palm_alpha.webp` | SagaTree procedural botanical sheet | SagaTree Original | CC0-1.0 | 512×512 RGBA WebP (`alphaTest`) |
| `foliage_cherry_alpha.webp` | SagaTree procedural botanical sheet | SagaTree Original | CC0-1.0 | 512×512 RGBA WebP (`alphaTest`) |
| `foliage_volcanic_alpha.webp` | SagaTree procedural botanical sheet | SagaTree Original | CC0-1.0 | 512×512 RGBA WebP (`alphaTest`) |

Normal maps use OpenGL (`nor_gl`) tangent-space convention matching Three.js `normalMap`.

## Hi-Res Benchmark Sources (Spike #1522, generated on demand)

For the #1522 Terra Cona texture workshop comparison, `scripts/texture-workshop/prepare-assets.mjs` downloads the identical **CC0-1.0** Poly Haven sources in **1k (1024×1024)** and **2k (2048×2048)** into `$TMPDIR/sagatree-texture-workshop/` (not committed to Git to keep repository size lean):

- `cobblestone_floor_04` (https://polyhaven.com/a/cobblestone_floor_04, CC0-1.0) — Pflaster (`cobble`)
- `rock_face` (https://polyhaven.com/a/rock_face, CC0-1.0) — Fels (`rock`)
- `forest_leaves_02` (https://polyhaven.com/a/forest_leaves_02, CC0-1.0) — Waldboden (`forest`)
