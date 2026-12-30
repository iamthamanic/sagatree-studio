/**
 * body-morph-balance — pure anti-stacking attenuation for additive torso/muscle morphs (CC-11 Teil A).
 * Location: src/domains/character/avatar/body-morph-balance.ts
 *
 * Prevents `muscularity + muscleDefinition + chestMuscle + absDefinition + backMuscle + shoulderMuscle`
 * from stacking additively on top of `sd_species_dwarf` / `sd_species_orc` into swayback, hunchback,
 * or bent-knee posture distortion. Shader-level `muscleVisibility` relief remains unaffected.
 */

const TORSO_MUSCLE_KEYS: ReadonlySet<string> = new Set([
  'muscularity',
  'muscleDefinition',
  'chestMuscle',
  'absDefinition',
  'backMuscle',
  'shoulderMuscle',
]);

/** Max combined sum of geometric torso/muscle weights per species (keeps upright plumb line). */
const SPECIES_MUSCLE_BUDGET: Readonly<Record<string, number>> = {
  dwarf: 1.45,
  orc: 1.65,
  halfling: 1.35,
};
const DEFAULT_MUSCLE_BUDGET = 1.95;

/** Species-specific gentle scalar when species shape-key already includes torso mass. */
const SPECIES_MUSCLE_SCALE: Readonly<Record<string, number>> = {
  dwarf: 0.72,
  orc: 0.78,
  halfling: 0.8,
};

export function resolveEffectiveBodyMorphWeights(
  bodyMorph: Readonly<Record<string, unknown>>,
  speciesId: string | null | undefined,
): Map<string, number> {
  const result = new Map<string, number>();
  const species = typeof speciesId === 'string' ? speciesId.trim().toLowerCase() : '';
  const speciesScale =
    species && Object.prototype.hasOwnProperty.call(SPECIES_MUSCLE_SCALE, species)
      ? SPECIES_MUSCLE_SCALE[species]
      : 1;
  const budget =
    species && Object.prototype.hasOwnProperty.call(SPECIES_MUSCLE_BUDGET, species)
      ? SPECIES_MUSCLE_BUDGET[species]
      : DEFAULT_MUSCLE_BUDGET;

  let positiveMuscleSum = 0;
  for (const [key, raw] of Object.entries(bodyMorph)) {
    if (typeof raw !== 'number' || !Number.isFinite(raw)) continue;
    let val = Math.max(-1, Math.min(1, raw));
    if (TORSO_MUSCLE_KEYS.has(key) && val > 0) {
      val *= speciesScale;
      positiveMuscleSum += val;
    }
    result.set(key, val);
  }

  if (positiveMuscleSum > budget && positiveMuscleSum > 1e-6) {
    const capScale = budget / positiveMuscleSum;
    for (const key of TORSO_MUSCLE_KEYS) {
      const cur = result.get(key);
      if (cur !== undefined && cur > 0) {
        result.set(key, cur * capScale);
      }
    }
  }

  return result;
}
