/**
 * AtlasThreeToolsSections — renders Worldbuilding, Play/Inspector, and
 * Atmosphere/Search sections inside #atlas-tools-drawer.
 * Location: src/app/world/atlas/unified/AtlasThreeToolsSections.tsx
 */
import type { ComponentProps } from 'react';
import { AtlasThreeWorldbuildingPanels } from './AtlasThreeWorldbuildingPanels';
import { AtlasThreePlayAndInspectors } from './AtlasThreePlayAndInspectors';
import { AtlasThreeAtmosphereAndSearch } from './AtlasThreeAtmosphereAndSearch';

export function AtlasThreeToolsSections({
  worldbuilding,
  playAndInspectors,
  atmosphereAndSearch,
}: {
  readonly worldbuilding: ComponentProps<typeof AtlasThreeWorldbuildingPanels>;
  readonly playAndInspectors: ComponentProps<typeof AtlasThreePlayAndInspectors>;
  readonly atmosphereAndSearch: ComponentProps<typeof AtlasThreeAtmosphereAndSearch>;
}) {
  return (
    <>
      <AtlasThreeWorldbuildingPanels {...worldbuilding} />
      <AtlasThreePlayAndInspectors {...playAndInspectors} />
      <AtlasThreeAtmosphereAndSearch {...atmosphereAndSearch} />
    </>
  );
}
