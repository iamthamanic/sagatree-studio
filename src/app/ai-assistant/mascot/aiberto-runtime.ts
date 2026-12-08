/**
 * aiberto-runtime — shared functional mascot mode across all visible instances.
 * Location: src/app/ai-assistant/mascot/aiberto-runtime.ts
 *
 * One mode for every mount. Chat/tool lifecycle writes here; the mascot engine reads.
 */

export type AibertoMotionMode =
  | 'idle'
  | 'curious'
  | 'thinking'
  | 'working'
  | 'speaking'
  | 'success'
  | 'error'
  | 'waiting'
  | 'blocked'
  | 'sleep';

export type AibertoGestureId =
  | 'doubleblink'
  | 'glance'
  | 'peek'
  | 'nod'
  | 'wink'
  | 'doze'
  | 'stretch'
  | 'hatplay'
  | 'stargaze'
  | 'reading'
  | 'magic'
  | 'startled'
  | 'bow'
  | 'hop'
  | 'flip';

type Listener = () => void;

let mode: AibertoMotionMode = 'idle';
let modeToken = 0;
let idleReturnTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<Listener>();

function emit(): void {
  for (const listener of listeners) listener();
}

function clearIdleReturn(): void {
  if (idleReturnTimer != null) {
    clearTimeout(idleReturnTimer);
    idleReturnTimer = null;
  }
}

export function getAibertoMotionMode(): AibertoMotionMode {
  return mode;
}

export function getAibertoMotionToken(): number {
  return modeToken;
}

export function subscribeAibertoRuntime(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Set the functional animation mode. Ephemeral success/error return to idle.
 * Does not invent unavailable product states — callers only use real signals.
 */
export function setAibertoMotionMode(
  next: AibertoMotionMode,
  options?: { holdMs?: number },
): void {
  clearIdleReturn();
  if (mode === next && next !== 'success' && next !== 'error') return;
  mode = next;
  modeToken += 1;
  emit();
  if (next === 'success' || next === 'error') {
    const hold = options?.holdMs ?? (next === 'success' ? 1850 : 3500);
    const token = modeToken;
    idleReturnTimer = setTimeout(() => {
      if (modeToken !== token) return;
      mode = 'idle';
      modeToken += 1;
      emit();
    }, hold);
  }
}

/** Soft curious cue while the user focuses draft / adds context (idle only). */
export function nudgeAibertoCurious(): void {
  if (mode !== 'idle' && mode !== 'curious') return;
  setAibertoMotionMode('curious');
}

export function clearAibertoCuriousIfIdle(): void {
  if (mode === 'curious') setAibertoMotionMode('idle');
}

/**
 * Interaction timestamp in the mascot engine clock (seconds since engine start).
 * Engine calls markAibertoUserInteraction(elapsed); UI may call without arg → flag for engine.
 */
let lastInteractionAt = 0;
let interactionPending = false;

export function markAibertoUserInteraction(engineElapsed?: number): void {
  if (typeof engineElapsed === 'number' && Number.isFinite(engineElapsed)) {
    lastInteractionAt = engineElapsed;
    interactionPending = false;
    return;
  }
  interactionPending = true;
}

export function consumeAibertoInteractionPending(engineElapsed: number): void {
  if (!interactionPending) return;
  lastInteractionAt = engineElapsed;
  interactionPending = false;
}

export function getAibertoLastInteractionAt(): number {
  return lastInteractionAt;
}
