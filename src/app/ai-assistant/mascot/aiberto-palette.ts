/**
 * aiberto-palette — color variants + custom HEX derivation for the SVG mascot.
 * Location: src/app/ai-assistant/mascot/aiberto-palette.ts
 */

export type AibertoColorVariant = 'cyan' | 'gold' | 'custom';

export type AibertoPaletteOverrides = {
  /** Zauberhut — null = Standard dunkelblau */
  hatHex?: string | null;
  /** Hutgürtel / Band — null = aus Körpervariante ableiten */
  bandHex?: string | null;
  /** Hutsterne — null = aus Körpervariante ableiten */
  starHex?: string | null;
  /** Augen — null = Standard dunkel */
  eyeHex?: string | null;
};

export type AibertoPalette = {
  ghost: string;
  ghostShadow: string;
  magic: string;
  magicLight: string;
  magicDark: string;
  band: string;
  buckle: string;
  hat: string;
  /** Lower brim / hat plate — tracks hat color. */
  hatBrim: string;
  /** Hat stroke / under-edge / buckle well. */
  hatShadow: string;
  face: string;
  /** Slightly lifted tile behind the figure when contrast is weak. */
  tileBoost: boolean;
};

export const AIBERTO_DEFAULT_HAT = '#082f82';
export const AIBERTO_DEFAULT_HAT_BRIM = '#073487';
export const AIBERTO_DEFAULT_HAT_SHADOW = '#061a47';
const FACE = '#080d18';
const HAT = AIBERTO_DEFAULT_HAT;

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const raw = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(raw)) return null;
  return {
    r: parseInt(raw.slice(0, 2), 16),
    g: parseInt(raw.slice(2, 4), 16),
    b: parseInt(raw.slice(4, 6), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => clampByte(v).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

function mix(
  a: { r: number; g: number; b: number },
  b: { r: number; g: number; b: number },
  t: number,
): { r: number; g: number; b: number } {
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  };
}

function relativeLuminance({ r, g, b }: { r: number; g: number; b: number }): number {
  const lin = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lin[0]! + 0.7152 * lin[1]! + 0.0722 * lin[2]!;
}

/** Normalize user HEX input; returns null when invalid. */
export function normalizeAibertoHex(input: string): string | null {
  const trimmed = input.trim();
  const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
  const rgb = hexToRgb(withHash);
  if (!rgb) return null;
  return rgbToHex(rgb.r, rgb.g, rgb.b);
}

function lighten(hex: string, amount: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const mixed = mix(rgb, { r: 255, g: 255, b: 255 }, amount);
  return rgbToHex(mixed.r, mixed.g, mixed.b);
}

function darken(hex: string, amount: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const mixed = mix(rgb, { r: 0, g: 0, b: 0 }, amount);
  return rgbToHex(mixed.r, mixed.g, mixed.b);
}

function hatFamily(hatHex: string): Pick<AibertoPalette, 'hat' | 'hatBrim' | 'hatShadow'> {
  const hat = normalizeAibertoHex(hatHex) ?? AIBERTO_DEFAULT_HAT;
  if (hat === AIBERTO_DEFAULT_HAT) {
    return {
      hat: AIBERTO_DEFAULT_HAT,
      hatBrim: AIBERTO_DEFAULT_HAT_BRIM,
      hatShadow: AIBERTO_DEFAULT_HAT_SHADOW,
    };
  }
  return {
    hat,
    hatBrim: darken(hat, 0.14),
    hatShadow: darken(hat, 0.38),
  };
}

export const AIBERTO_CYAN_PALETTE: AibertoPalette = {
  ghost: '#06B6D4',
  ghostShadow: '#0891B2',
  magic: '#67e8f9',
  magicLight: '#a5f3fc',
  magicDark: '#075985',
  band: '#31d1f2',
  buckle: '#52def7',
  ...hatFamily(HAT),
  face: FACE,
  tileBoost: false,
};

export const AIBERTO_GOLD_PALETTE: AibertoPalette = {
  ghost: '#F59E0B',
  ghostShadow: '#D97706',
  magic: '#fcd34d',
  magicLight: '#fef3c7',
  magicDark: '#725015',
  band: '#fbbf24',
  buckle: '#fcd34d',
  ...hatFamily(HAT),
  face: FACE,
  tileBoost: false,
};

export const AIBERTO_DEFAULT_EYE = FACE;
export const AIBERTO_DEFAULT_BAND_CYAN = AIBERTO_CYAN_PALETTE.band;
export const AIBERTO_DEFAULT_STAR_CYAN = AIBERTO_CYAN_PALETTE.magic;

export function deriveCustomPalette(hex: string): AibertoPalette {
  const normalized = normalizeAibertoHex(hex) ?? AIBERTO_CYAN_PALETTE.ghost;
  const rgb = hexToRgb(normalized)!;
  const white = { r: 255, g: 255, b: 255 };
  const black = { r: 0, g: 0, b: 0 };
  const shadow = mix(rgb, black, 0.18);
  const magic = mix(rgb, white, 0.42);
  const magicLight = mix(rgb, white, 0.68);
  const magicDark = mix(rgb, black, 0.45);
  const band = mix(rgb, white, 0.22);
  const buckle = mix(rgb, white, 0.48);
  const face = { r: 8, g: 13, b: 24 };
  const contrast =
    (Math.max(relativeLuminance(rgb), relativeLuminance(face)) + 0.05) /
    (Math.min(relativeLuminance(rgb), relativeLuminance(face)) + 0.05);
  return {
    ghost: normalized,
    ghostShadow: rgbToHex(shadow.r, shadow.g, shadow.b),
    magic: rgbToHex(magic.r, magic.g, magic.b),
    magicLight: rgbToHex(magicLight.r, magicLight.g, magicLight.b),
    magicDark: rgbToHex(magicDark.r, magicDark.g, magicDark.b),
    band: rgbToHex(band.r, band.g, band.b),
    buckle: rgbToHex(buckle.r, buckle.g, buckle.b),
    ...hatFamily(HAT),
    face: FACE,
    tileBoost: contrast < 3 || relativeLuminance(rgb) < 0.12,
  };
}

function basePalette(variant: AibertoColorVariant, customHex: string): AibertoPalette {
  if (variant === 'gold') return { ...AIBERTO_GOLD_PALETTE };
  if (variant === 'custom') return deriveCustomPalette(customHex);
  return { ...AIBERTO_CYAN_PALETTE };
}

function applyOverrides(
  palette: AibertoPalette,
  overrides?: AibertoPaletteOverrides | null,
): AibertoPalette {
  if (!overrides) return palette;
  const next = { ...palette };

  const hat = normalizeAibertoHex(overrides.hatHex ?? '');
  if (hat) {
    Object.assign(next, hatFamily(hat));
  }

  const band = normalizeAibertoHex(overrides.bandHex ?? '');
  if (band) {
    next.band = band;
    next.buckle = lighten(band, 0.28);
  }

  const star = normalizeAibertoHex(overrides.starHex ?? '');
  if (star) {
    next.magic = star;
    next.magicLight = lighten(star, 0.35);
    next.magicDark = darken(star, 0.4);
  }

  const eye = normalizeAibertoHex(overrides.eyeHex ?? '');
  if (eye) {
    next.face = eye;
  }

  const body = hexToRgb(next.ghost);
  const faceRgb = hexToRgb(next.face);
  if (body && faceRgb) {
    const contrast =
      (Math.max(relativeLuminance(body), relativeLuminance(faceRgb)) + 0.05) /
      (Math.min(relativeLuminance(body), relativeLuminance(faceRgb)) + 0.05);
    next.tileBoost = contrast < 3 || relativeLuminance(body) < 0.12;
  }

  return next;
}

export function resolveAibertoPalette(
  variant: AibertoColorVariant,
  customHex: string,
  overrides?: AibertoPaletteOverrides | null,
): AibertoPalette {
  return applyOverrides(basePalette(variant, customHex), overrides);
}

/** Effective swatches for settings UI (auto = base palette value). */
export function effectiveDetailColors(
  variant: AibertoColorVariant,
  customHex: string,
  overrides?: AibertoPaletteOverrides | null,
): {
  body: string;
  hat: string;
  band: string;
  star: string;
  eye: string;
  hatAuto: boolean;
  bandAuto: boolean;
  starAuto: boolean;
  eyeAuto: boolean;
} {
  const base = basePalette(variant, customHex);
  const hat = normalizeAibertoHex(overrides?.hatHex ?? '');
  const band = normalizeAibertoHex(overrides?.bandHex ?? '');
  const star = normalizeAibertoHex(overrides?.starHex ?? '');
  const eye = normalizeAibertoHex(overrides?.eyeHex ?? '');
  return {
    body: base.ghost,
    hat: hat ?? base.hat,
    band: band ?? base.band,
    star: star ?? base.magic,
    eye: eye ?? base.face,
    hatAuto: !hat,
    bandAuto: !band,
    starAuto: !star,
    eyeAuto: !eye,
  };
}

export function applyPaletteToSvg(svg: SVGSVGElement, palette: AibertoPalette): void {
  svg.style.setProperty('--ghost', palette.ghost);
  svg.style.setProperty('--ghost-shadow', palette.ghostShadow);
  svg.style.setProperty('--magic', palette.magic);
  svg.style.setProperty('--magic-light', palette.magicLight);
  svg.style.setProperty('--magic-dark', palette.magicDark);
  svg.style.setProperty('--band', palette.band);
  svg.style.setProperty('--buckle', palette.buckle);
  svg.style.setProperty('--hat', palette.hat);
  svg.style.setProperty('--hat-brim', palette.hatBrim);
  svg.style.setProperty('--hat-shadow', palette.hatShadow);
  svg.style.setProperty('--face', palette.face);
  svg.dataset.tileBoost = palette.tileBoost ? 'true' : 'false';
}
