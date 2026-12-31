/**
 * Unified appearance description resolver for all 155 SagaTree Core abilities.
 * Location: src/domains/rules/sagatree/abilities/appearance-descriptions.ts
 *
 * Pure TypeScript (erasable syntax, zero React/HTTP/Node imports).
 */
import {
  ARCHETYPE_ABILITY_APPEARANCES,
  type AbilityAppearancePair,
} from './appearance-archetypes.ts';
import { ESSENCE_ABILITY_APPEARANCES } from './appearance-essences.ts';

export type { AbilityAppearancePair };

export const CORE_ABILITY_APPEARANCES: Readonly<Record<string, AbilityAppearancePair>> =
  Object.freeze({
    ...ARCHETYPE_ABILITY_APPEARANCES,
    ...ESSENCE_ABILITY_APPEARANCES,
  });

export function getCoreAbilityAppearance(
  abilityId?: string | null,
  locale: 'de' | 'en' = 'de',
): string | undefined {
  if (!abilityId || !Object.hasOwn(CORE_ABILITY_APPEARANCES, abilityId)) return undefined;
  const entry = CORE_ABILITY_APPEARANCES[abilityId];
  return locale === 'en' ? entry.en : entry.de;
}

export function getCoreAbilitySettingFlavor(
  variantName: string,
  setting: 'fantasy' | 'gegenwart' | 'modern' | 'scifi',
  locale: 'de' | 'en' = 'de',
): string {
  const normalizedSetting = setting === 'modern' ? 'gegenwart' : setting;
  if (locale === 'en') {
    switch (normalizedSetting) {
      case 'fantasy':
        return `Appears as "${variantName}" — shaped by steel, wood, leather, cloth, or arcane sigils.`;
      case 'gegenwart':
        return `Appears as "${variantName}" — grounded in modern gear, street posture, and practical urban detail.`;
      case 'scifi':
        return `Appears as "${variantName}" — expressed through field emitters, holo-optics, composites, or neural hardware.`;
    }
  }
  switch (normalizedSetting) {
    case 'fantasy':
      return `Erscheint in der Szene als „${variantName}“ — geprägt von Stahl, Holz, Leder, Tuch oder arkanen Zeichen.`;
    case 'gegenwart':
      return `Erscheint in der Szene als „${variantName}“ — mit zeitgenössischer Ausrüstung, realistischer Haltung und urbanem Umfeld.`;
    case 'scifi':
      return `Erscheint in der Szene als „${variantName}“ — umgesetzt über Feldemitter, Optik, Verbundmaterial oder neuronale Technik.`;
  }
}
