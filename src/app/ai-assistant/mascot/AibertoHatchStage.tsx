/**
 * AibertoHatchStage — Animated egg / birth pulse / light core / hero mascot stage
 * shared across intro, step 1, and return-to-egg outro.
 */
import type { RefObject } from 'react';
import { AibertoGalaxyEgg } from './AibertoGalaxyEgg';
import { AibertoMascot } from './AibertoMascot';
import type { HatchPhase, Outro } from './AibertoHatchTeleport';

export function AibertoHatchStage({
  phase,
  outro,
  wizardVisible,
  eggPhase,
  showEggDebris,
  showBirthPulse,
  lightCore,
  silhouetteActive,
  returnEggVisible,
  showReturnEgg,
  heroGone,
  showHero,
  curlingToEgg,
  eggBeamRef,
  heroRef,
}: {
  phase: HatchPhase;
  outro: Outro;
  wizardVisible: boolean;
  eggPhase: 'idle' | 'crack' | 'split' | 'gone';
  showEggDebris: boolean;
  showBirthPulse: boolean;
  lightCore: boolean;
  silhouetteActive: boolean;
  returnEggVisible: boolean;
  showReturnEgg: boolean;
  heroGone: boolean;
  showHero: boolean;
  curlingToEgg: boolean;
  eggBeamRef: RefObject<HTMLDivElement | null>;
  heroRef: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div
      className={`aiberto-hatch-stage ${wizardVisible ? '!h-auto !min-h-[104px] py-2' : ''}`}
      data-phase={phase}
      data-outro={outro}
    >
      {showEggDebris ? (
        <div className="aiberto-hatch-egg" data-phase={phase}>
          <AibertoGalaxyEgg size="lg" phase={eggPhase} framed={false} />
        </div>
      ) : null}

      {showBirthPulse ? (
        <div className="aiberto-hatch-pulse" data-phase={phase} aria-hidden>
          <span className="aiberto-hatch-pulse__core" />
          <span className="aiberto-hatch-pulse__ring aiberto-hatch-pulse__ring--a" />
          <span className="aiberto-hatch-pulse__ring aiberto-hatch-pulse__ring--b" />
          <span className="aiberto-hatch-pulse__ring aiberto-hatch-pulse__ring--c" />
        </div>
      ) : null}

      {lightCore ? (
        <div
          className={[
            'aiberto-hatch-light-core',
            silhouetteActive ? 'aiberto-hatch-light-core--collapse' : '',
            returnEggVisible ? 'aiberto-hatch-light-core--bloom' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          aria-hidden
        >
          <span className="aiberto-hatch-light-core__orb" />
          <span className="aiberto-hatch-light-core__ring" />
          <span className="aiberto-hatch-light-core__ring aiberto-hatch-light-core__ring--b" />
          <span className="aiberto-hatch-light-core__flare" />
        </div>
      ) : null}

      {showReturnEgg ? (
        <div
          ref={eggBeamRef}
          className={[
            'aiberto-hatch-return-egg',
            'aiberto-hatch-return-egg--from-light',
            heroGone ? 'aiberto-hatch-return-egg--solo' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          aria-hidden
        >
          <AibertoGalaxyEgg size="lg" phase="idle" framed={false} />
        </div>
      ) : null}

      {showHero ? (
        <div
          ref={heroRef}
          className={[
            'aiberto-hatch-magic',
            curlingToEgg ? 'aiberto-hatch-magic--return' : '',
            silhouetteActive ? 'aiberto-hatch-magic--silhouette' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          aria-hidden
        >
          <div className="aiberto-hatch-magic__subject">
            <AibertoMascot open size={wizardVisible ? 'lg' : 'xl'} chrome="bare" />
          </div>
        </div>
      ) : null}
    </div>
  );
}
