/**
 * AibertoStageMascot — renders mascot in header or chat based on runtime stage.
 * Location: src/app/ai-assistant/AibertoStageMascot.tsx
 */
import { useEffect, useState } from 'react';
import { AibertoDotFace } from './AibertoDotFace';
import {
  getAibertoMotionMode,
  getAibertoStage,
  subscribeAibertoRuntime,
  type AibertoMotionMode,
  type AibertoStage,
} from './mascot/aiberto-runtime';
import './aiberto-stage.css';

function useAibertoStage(): { stage: AibertoStage; mode: AibertoMotionMode } {
  const [state, setState] = useState(() => ({
    stage: getAibertoStage(),
    mode: getAibertoMotionMode(),
  }));
  useEffect(
    () =>
      subscribeAibertoRuntime(() =>
        setState({ stage: getAibertoStage(), mode: getAibertoMotionMode() }),
      ),
    [],
  );
  return state;
}

function modeLabelDe(mode: AibertoMotionMode): string {
  switch (mode) {
    case 'thinking':
      return 'Denkt nach…';
    case 'working':
      return 'Arbeitet (Tools)…';
    case 'speaking':
      return 'Antwortet…';
    case 'waiting':
      return 'Wartet…';
    case 'blocked':
      return 'Blockiert…';
    case 'success':
      return 'Fertig';
    case 'error':
      return 'Fehler';
    default:
      return 'Aiberto';
  }
}

export function AibertoHeaderMascotSlot({
  open,
  size = 'md',
}: {
  readonly open: boolean;
  readonly size?: 'sm' | 'md' | 'lg';
}) {
  const { stage } = useAibertoStage();
  const active = stage === 'header';

  return (
    <span
      className="aiberto-stage-slot aiberto-stage-slot--header"
      data-aiberto-stage-slot="header"
      data-active={active ? 'true' : 'false'}
      aria-hidden={!active}
    >
      {active ? (
        <AibertoDotFace open={open} size={size} chrome="bare" className="aiberto-stage-mascot" />
      ) : (
        <span className="aiberto-stage-ghost" title="Aiberto ist im Chat unterwegs" />
      )}
    </span>
  );
}

/** Floating mascot beside the latest chat activity while busy. */
export function AibertoChatStageMascot({ open }: { readonly open?: boolean }) {
  const { stage, mode } = useAibertoStage();
  if (stage !== 'chat') return null;

  return (
    <div
      className="aiberto-stage-slot aiberto-stage-slot--chat"
      data-aiberto-stage-slot="chat"
      data-mode={mode}
      role="status"
      aria-live="polite"
      aria-label={modeLabelDe(mode)}
    >
      <AibertoDotFace open={open ?? true} size="md" chrome="bare" className="aiberto-stage-mascot" />
      <span className="aiberto-stage-caption">{modeLabelDe(mode)}</span>
    </div>
  );
}
