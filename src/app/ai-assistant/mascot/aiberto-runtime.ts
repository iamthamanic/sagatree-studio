/**
 * aiberto-runtime — shared functional mascot mode across all visible instances.
 * Location: src/app/ai-assistant/mascot/aiberto-runtime.ts
 *
 * One mode for every mount. Chat/tool lifecycle writes here; the mascot engine reads.
 * Stage: header dock vs in-chat presence (hops while busy).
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
  | 'sleep'
  /** External MCP tool activity — mascot holds MCP shield (not internal Aiberto tools). */
  | 'mcp-active';

/** Where the living mascot is rendered. */
export type AibertoStage = 'header' | 'chat';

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
  | 'scratch'
  | 'flip';

type Listener = () => void;

/** Modes that mean Aiberto is doing something — never replace with sleep. */
const ACTIVE_MODES: ReadonlySet<AibertoMotionMode> = new Set([
  'thinking',
  'working',
  'speaking',
  'waiting',
  'blocked',
  'mcp-active',
]);

/** Active + short success/error holds — do not interrupt with sleep/curious. */
const BUSY_MODES: ReadonlySet<AibertoMotionMode> = new Set([
  ...ACTIVE_MODES,
  'success',
  'error',
]);

let mode: AibertoMotionMode = 'sleep';
let modeToken = 0;
let stage: AibertoStage = 'header';
let panelOpen = false;
let idleReturnTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<Listener>();

function emit(): void {
  for (const listener of listeners) listener();
}

function stageForMode(next: AibertoMotionMode): AibertoStage {
  if (
    next === 'thinking' ||
    next === 'working' ||
    next === 'speaking' ||
    next === 'waiting' ||
    next === 'blocked' ||
    next === 'mcp-active' ||
    next === 'success' ||
    next === 'error'
  ) {
    return 'chat';
  }
  return 'header';
}

let mcpShieldVisible = false;
let mcpConfigured = false;

/** True while at least one external MCP run is active (aggregated). */
export function getAibertoMcpShieldVisible(): boolean {
  return mcpShieldVisible;
}

export function getAibertoMcpConfigured(): boolean {
  return mcpConfigured;
}

/**
 * Drive MCP shield from activity hub — never from “MCP enabled in settings” alone.
 * Internal Aiberto busy modes win over mcp-active.
 */
export function syncAibertoMcpActivity(input: {
  readonly activeExternalOps: number;
  readonly configured?: boolean;
  readonly lastStatus?: 'success' | 'error' | 'denied' | null;
}): void {
  if (typeof input.configured === 'boolean') mcpConfigured = input.configured;
  const active = input.activeExternalOps > 0;
  // Shield only for live external tool runs — never for “MCP configured” alone.
  mcpShieldVisible = active;
  if (ACTIVE_MODES.has(mode) && mode !== 'mcp-active') {
    emit();
    return;
  }
  if (active) {
    setAibertoMotionMode('mcp-active');
    return;
  }
  if (input.lastStatus === 'success') {
    setAibertoMotionMode('success', { holdMs: 1200 });
    return;
  }
  if (input.lastStatus === 'error' || input.lastStatus === 'denied') {
    setAibertoMotionMode('error', { holdMs: 1800 });
    return;
  }
  if (mode === 'mcp-active') {
    setAibertoMotionMode(getAibertoRestMode());
  } else {
    emit();
  }
}

function clearIdleReturn(): void {
  if (idleReturnTimer != null) {
    clearTimeout(idleReturnTimer);
    idleReturnTimer = null;
  }
}

export function getAibertoPanelOpen(): boolean {
  return panelOpen;
}

/** True while thinking/working/speaking/waiting/blocked or success/error hold. */
export function isAibertoBusy(): boolean {
  return BUSY_MODES.has(mode);
}

/** Rest pose when no AI work is running: awake idle if panel open, otherwise sleep. */
export function getAibertoRestMode(): AibertoMotionMode {
  return panelOpen ? 'idle' : 'sleep';
}

/**
 * Sync companion open state.
 * Closed → sleep only when idle (never while busy).
 * Open → wake from sleep to idle (busy modes stay).
 */
export function setAibertoPanelOpen(open: boolean): void {
  panelOpen = open;
  if (BUSY_MODES.has(mode)) return;
  if (!open) {
    setAibertoMotionMode('sleep');
    return;
  }
  if (mode === 'sleep' || mode === 'curious') {
    setAibertoMotionMode('idle');
  } else {
    stage = stageForMode(mode);
    emit();
  }
}

export function getAibertoMotionMode(): AibertoMotionMode {
  return mode;
}

export function getAibertoStage(): AibertoStage {
  return stage;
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
 * Set the functional animation mode. Ephemeral success/error return to rest pose.
 * Does not invent unavailable product states — callers only use real signals.
 */
export function setAibertoMotionMode(
  next: AibertoMotionMode,
  options?: { holdMs?: number },
): void {
  clearIdleReturn();
  if (mode === next && next !== 'success' && next !== 'error') return;
  mode = next;
  stage = stageForMode(next);
  modeToken += 1;
  emit();
  if (next === 'success' || next === 'error') {
    const hold = options?.holdMs ?? (next === 'success' ? 1850 : 3500);
    const token = modeToken;
    idleReturnTimer = setTimeout(() => {
      if (modeToken !== token) return;
      mode = getAibertoRestMode();
      stage = stageForMode(mode);
      modeToken += 1;
      emit();
    }, hold);
  }
}

/** Soft curious cue while the user focuses draft / adds context (idle only). */
export function nudgeAibertoCurious(): void {
  if (BUSY_MODES.has(mode)) return;
  if (mode !== 'idle' && mode !== 'curious' && mode !== 'sleep') return;
  if (!panelOpen && mode === 'sleep') return;
  setAibertoMotionMode('curious');
}

export function clearAibertoCuriousIfIdle(): void {
  if (mode === 'curious') setAibertoMotionMode(getAibertoRestMode());
}

/** Apply rest pose only when not mid-request (safe for hover-leave / panel close). */
export function settleAibertoIfIdle(): void {
  if (BUSY_MODES.has(mode)) return;
  setAibertoMotionMode(getAibertoRestMode());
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
