/**
 * ProgramGmControls — GM/Director Program source/layout switch (#365).
 * Location: src/app/session/program/ProgramGmControls.tsx
 */
import { useState } from 'react';
import { Button } from '../../../shared/ui/button';
import { useLocale } from '../../../lib/i18n';
import type {
  ProgramLayoutKind,
  ProgramPresentationCommandInput,
  ProgramSourceKind,
} from '../../../domains/session/presentation/program-presentation';
import type { SolavisStageSnapshot } from '../../../infrastructure/solavis-engine';
import { SolavisStageControls } from './SolavisStageControls';

type ProgramGmControlsProps = {
  sessionKey?: string | null;
  isSwitching: boolean;
  onSwitch: (input: ProgramPresentationCommandInput) => Promise<boolean>;
  solavisStage?: SolavisStageSnapshot | null;
  onPublishSolavisStage?: (stage: SolavisStageSnapshot) => Promise<boolean>;
};

export function ProgramGmControls({
  sessionKey = null,
  isSwitching,
  onSwitch,
  solavisStage = null,
  onPublishSolavisStage,
}: ProgramGmControlsProps) {
  const { t } = useLocale();
  const [sourceKind, setSourceKind] = useState<ProgramSourceKind>('shared-scene');
  const [layoutKind, setLayoutKind] = useState<ProgramLayoutKind>('fullscreen-16x9');
  const [overlayText, setOverlayText] = useState('');

  const publish = async () => {
    const source =
      sourceKind === 'look'
        ? ({ kind: 'look', lookId: null } as const)
        : ({ kind: sourceKind } as const);
    await onSwitch({
      source,
      layout: { kind: layoutKind },
      overlay: overlayText.trim()
        ? { kind: 'title', text: overlayText.trim() }
        : null,
    });
  };

  return (
    <section
      className="space-y-3 rounded-md border border-border p-3"
      data-program-gm="v1"
      aria-label={t('sagaSession.program.gm.aria')}
    >
      <h3 className="text-sm font-medium">{t('sagaSession.program.gm.title')}</h3>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="space-y-1 text-xs text-muted-foreground">
          {t('sagaSession.program.gm.sourceLabel')}
          <select
            className="select select-bordered select-sm w-full"
            value={sourceKind}
            onChange={(e) => setSourceKind(e.target.value as ProgramSourceKind)}
            data-program-source-select
          >
            <option value="shared-scene">{t('sagaSession.program.gm.sourceSharedScene')}</option>
            <option value="neutral">{t('sagaSession.program.gm.sourceNeutral')}</option>
            <option value="look">{t('sagaSession.program.gm.sourceLookFallback')}</option>
          </select>
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          {t('sagaSession.program.gm.layoutLabel')}
          <select
            className="select select-bordered select-sm w-full"
            value={layoutKind}
            onChange={(e) => setLayoutKind(e.target.value as ProgramLayoutKind)}
            data-program-layout-select
          >
            <option value="fullscreen-16x9">{t('sagaSession.program.gm.layoutFullscreen')}</option>
            <option value="letterbox">{t('sagaSession.program.gm.layoutLetterbox')}</option>
          </select>
        </label>
      </div>
      <label className="block space-y-1 text-xs text-muted-foreground">
        {t('sagaSession.program.gm.overlayLabel')}
        <input
          className="input input-bordered input-sm w-full"
          value={overlayText}
          onChange={(e) => setOverlayText(e.target.value)}
          maxLength={120}
          placeholder={t('sagaSession.program.gm.overlayPlaceholder')}
          data-program-overlay-input
        />
      </label>
      <Button
        type="button"
        size="sm"
        disabled={isSwitching}
        onClick={() => void publish()}
        data-program-publish
      >
        {isSwitching
          ? t('sagaSession.program.gm.switching')
          : t('sagaSession.program.gm.publishButton')}
      </Button>
      {onPublishSolavisStage ? (
        <SolavisStageControls
          sessionKey={sessionKey}
          programStage={solavisStage}
          isPublishing={isSwitching}
          onPublishProgramStage={onPublishSolavisStage}
        />
      ) : null}
    </section>
  );
}
