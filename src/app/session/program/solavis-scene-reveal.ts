/**
 * solavis-scene-reveal — Shared IV-10 Fog of Imagination scene projection helper (`#1464`).
 * Location: src/app/session/program/solavis-scene-reveal.ts
 *
 * Used by both `useProgramPresentation` (redacting `readModel.scene` before
 * `PlaytableStageSlot`, `PlayerLiveScreen`, `ViewerLiveScreen`, and `/live/display`)
 * and `ProgramOutputView` (defense-in-depth for direct callers).
 */
import type { SharedScenePresentation } from '../../../domains/session/contracts/shared-scene-presentation';
import type { SolavisRevealLevel } from '../../../infrastructure/solavis-engine';

export function projectSharedSceneForRevealLevel(
  scene: SharedScenePresentation | null,
  revealLevel: SolavisRevealLevel,
  silhouetteLabel: string,
): SharedScenePresentation | null {
  if (!scene || revealLevel >= 5) return scene;
  if (revealLevel <= 1) {
    return {
      ...scene,
      title: silhouetteLabel,
      locationLabel: null,
      description: null,
      backdropUrl: revealLevel === 1 ? scene.backdropUrl : null,
      visibleActors: [],
    };
  }
  if (revealLevel === 2) {
    return {
      ...scene,
      description: null,
      visibleActors: scene.visibleActors.map((a) => ({
        ...a,
        displayName: silhouetteLabel,
        portraitUrl: null,
      })),
    };
  }
  if (revealLevel === 3) {
    return {
      ...scene,
      description: null,
    };
  }
  return scene;
}
