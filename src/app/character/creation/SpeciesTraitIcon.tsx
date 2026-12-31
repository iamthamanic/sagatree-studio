/**
 * SpeciesTraitIcon — Custom B2-Opt SVG icon for each SagaTree species trait.
 * Location: src/app/character/creation/SpeciesTraitIcon.tsx
 */
import type { SagaTreeSpeciesTraitKey } from '../../../domains/rules/sagatree/character-creation';
import { SpeciesTraitSvgIcon } from '../../../shared/ui';

type SpeciesTraitIconProps = {
  traitKey: SagaTreeSpeciesTraitKey;
  className?: string;
};

export function SpeciesTraitIcon({ traitKey, className = 'h-4 w-4' }: SpeciesTraitIconProps) {
  return <SpeciesTraitSvgIcon iconKey={traitKey} className={className} />;
}
