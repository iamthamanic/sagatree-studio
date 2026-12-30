/**
 * validateItemDefinitionMetadata — fail-closed taxonomy checks (#134).
 * Does not require combat fields; allows kindKey=device with any inventory type.
 * Location: src/domains/items/validate.ts
 *
 * Domain-pure: no React, no Supabase, no UI imports.
 */

import type { ItemDefinition } from './definition';
import {
  isItemCapability,
  isItemContext,
  isItemDyeZone,
  isItemInteractionKind,
  isItemKindKey,
  isItemOrigin,
  isItemRole,
  isItemSettingTag,
  isItemTechLevel,
  isItemWearableSlot,
} from './taxonomy';

const EQUIVALENCE_GROUP_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

/** Result of pure metadata validation. */
export type ItemDefinitionMetadataValidation =
  | { ok: true }
  | { ok: false; errors: string[] };

function validateTagList(
  values: readonly unknown[] | undefined,
  label: string,
  isKnown: (value: unknown) => boolean,
  errors: string[],
): void {
  if (values === undefined) return;
  for (const value of values) {
    if (!isKnown(value)) {
      errors.push(`${label}: unknown value ${JSON.stringify(value)}`);
    }
  }
}

/**
 * Rejects unknown taxonomy tags fail-closed. Absent optional fields are fine.
 * Combat mechanics are never required. kindKey=device is valid for any type.
 */
export function validateItemDefinitionMetadata(
  def: ItemDefinition,
): ItemDefinitionMetadataValidation {
  const errors: string[] = [];

  if (def.kindKey !== undefined && !isItemKindKey(def.kindKey)) {
    errors.push(`kindKey: unknown value ${JSON.stringify(def.kindKey)}`);
  }

  validateTagList(def.settingTags, 'settingTags', isItemSettingTag, errors);
  validateTagList(def.contexts, 'contexts', isItemContext, errors);
  validateTagList(def.capabilities, 'capabilities', isItemCapability, errors);
  validateTagList(def.roles, 'roles', isItemRole, errors);

  if (def.techLevel !== undefined && !isItemTechLevel(def.techLevel)) {
    errors.push(`techLevel: unknown value ${JSON.stringify(def.techLevel)}`);
  }

  if (def.origin !== undefined && !isItemOrigin(def.origin)) {
    errors.push(`origin: unknown value ${JSON.stringify(def.origin)}`);
  }

  if (def.basedOnDefinitionId !== undefined) {
    if (typeof def.basedOnDefinitionId !== 'string' || def.basedOnDefinitionId.length === 0) {
      errors.push('basedOnDefinitionId: must be a non-empty string when present');
    }
  }

  if (def.isRuleTemplate !== undefined && typeof def.isRuleTemplate !== 'boolean') {
    errors.push(`isRuleTemplate: must be a boolean, got ${typeof def.isRuleTemplate}`);
  }

  if (def.equivalenceGroupId !== undefined) {
    if (
      typeof def.equivalenceGroupId !== 'string' ||
      !EQUIVALENCE_GROUP_PATTERN.test(def.equivalenceGroupId)
    ) {
      errors.push(
        `equivalenceGroupId: must match ${EQUIVALENCE_GROUP_PATTERN.source}, got ${JSON.stringify(def.equivalenceGroupId)}`,
      );
    }
  }

  if (def.interactionKind !== undefined && !isItemInteractionKind(def.interactionKind)) {
    errors.push(`interactionKind: unknown value ${JSON.stringify(def.interactionKind)}`);
  }

  if (def.wearableSlot !== undefined && !isItemWearableSlot(def.wearableSlot)) {
    errors.push(`wearableSlot: unknown value ${JSON.stringify(def.wearableSlot)}`);
  }

  if (def.dyeProfile !== undefined) {
    if (!def.dyeProfile || typeof def.dyeProfile !== 'object' || Array.isArray(def.dyeProfile)) {
      errors.push('dyeProfile: must be an object when present');
    } else {
      if (typeof def.dyeProfile.dyeable !== 'boolean') {
        errors.push('dyeProfile.dyeable: must be a boolean');
      }
      if (
        def.dyeProfile.defaultHex !== undefined &&
        (typeof def.dyeProfile.defaultHex !== 'string' ||
          !HEX_COLOR_PATTERN.test(def.dyeProfile.defaultHex))
      ) {
        errors.push(
          `dyeProfile.defaultHex: must be #RRGGBB, got ${JSON.stringify(def.dyeProfile.defaultHex)}`,
        );
      }
      validateTagList(def.dyeProfile.zones, 'dyeProfile.zones', isItemDyeZone, errors);
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }
  return { ok: true };
}
