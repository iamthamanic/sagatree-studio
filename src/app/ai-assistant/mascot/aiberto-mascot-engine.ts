/**
 * aiberto-mascot-engine — SVG build + singleton rAF loop (ported from aiberto-animated.html).
 * Location: src/app/ai-assistant/mascot/aiberto-mascot-engine.ts
 *
 * Mutates SVG attributes in the paint loop — no React re-renders at 60fps.
 * All mounted figures share one scheduler and the same functional mode.
 */
import {
  applyPaletteToSvg,
  resolveAibertoPalette,
  type AibertoPalette,
} from './aiberto-palette';
import {
  consumeAibertoInteractionPending,
  getAibertoLastInteractionAt,
  getAibertoMotionMode,
  markAibertoUserInteraction,
  subscribeAibertoRuntime,
  type AibertoGestureId,
  type AibertoMotionMode,
} from './aiberto-runtime';
import { readAibertoPrefs, subscribeAibertoPrefs } from '../aiberto-prefs';
import {
  AIBERTO_FUNCTIONAL_STATES,
  AIBERTO_GESTURES,
  base,
  clamp,
  emptyGesturePose,
  fitHat,
  gestureInfo,
  gesturePose,
  lerp,
  outline,
  rand,
  smooth,
  type Figure,
  type GesturePose,
  type Pose,
} from './aiberto-mascot-poses';
import { buildFigure, propsPose } from './aiberto-mascot-svg';

export { AIBERTO_GESTURES, AIBERTO_FUNCTIONAL_STATES };

// Engine singleton state
const figures = new Map<string, Figure>();
let current: Pose = { ...base };
let mode: AibertoMotionMode = 'idle';
let modeStart = 0;
let elapsed = 0;
let last = 0;
let lastDraw = 0;
let activeGesture: AibertoGestureId | null = null;
let gestureStart = 0;
let nextIdleAt = 10;
let nextPlayAt = 36;
let lastBigAt = -140;
let recentGestures: string[] = [];
let nextBlink = 4.2;
let blinkStart = -10;
let mouse: { x: number; y: number } | null = null;
let rafId = 0;
let started = false;
let reducedMedia: MediaQueryList | null = null;
let unsubPrefs: (() => void) | null = null;
let unsubRuntime: (() => void) | null = null;
let palette: AibertoPalette = resolveAibertoPalette('cyan', '#06B6D4');
let playful = true;
let follow = true;
let forceReduce = false;

function scheduleIdle() {
  nextIdleAt = elapsed + rand(8, 15);
}
function schedulePlay() {
  nextPlayAt = elapsed + rand(34, 58);
}
function resetIdleSchedule() {
  scheduleIdle();
  nextPlayAt = elapsed + rand(28, 48);
}

function prefersReduced(): boolean {
  return forceReduce || Boolean(reducedMedia?.matches);
}

function syncPrefs() {
  const prefs = readAibertoPrefs();
  playful = prefs.playfulGestures;
  follow = prefs.mouseFollow;
  forceReduce = prefs.reduceMotion;
  palette = resolveAibertoPalette(prefs.colorVariant, prefs.customHex, {
    hatHex: prefs.hatHex,
    bandHex: prefs.bandHex,
    starHex: prefs.starHex,
    eyeHex: prefs.eyeHex,
  });
  for (const figure of figures.values()) applyPaletteToSvg(figure.svg, palette);
  if (!playful) activeGesture = null;
  if (prefersReduced()) activeGesture = null;
}

function syncModeFromRuntime() {
  const next = getAibertoMotionMode();
  if (next === mode) return;
  activeGesture = null;
  mode = next;
  modeStart = elapsed;
  if (mode === 'idle') resetIdleSchedule();
}

function finishGesture() {
  const group = gestureInfo(activeGesture)?.[4];
  activeGesture = null;
  scheduleIdle();
  if (group === 'play' || group === 'rare') schedulePlay();
}

function startGesture(id: AibertoGestureId) {
  if (prefersReduced() || !gestureInfo(id)) return;
  activeGesture = id;
  gestureStart = elapsed;
  recentGestures = [...recentGestures, id].slice(-2);
  if (id === 'flip') lastBigAt = elapsed;
}

/** Dev / settings preview of a one-shot gesture while idle. */
export function previewAibertoGesture(id: AibertoGestureId): void {
  if (mode !== 'idle' && mode !== 'curious') return;
  // Same gesture already playing — restarting reads as a hard cut (hatch evolve).
  if (activeGesture === id) return;
  startGesture(id);
}

function maybeIdleGesture() {
  if (!playful || mode !== 'idle' || activeGesture || document.hidden || prefersReduced()) return;
  const quietFor = elapsed - getAibertoLastInteractionAt();
  const active = document.activeElement as HTMLElement | null;
  const editing =
    active != null &&
    (['INPUT', 'TEXTAREA'].includes(active.tagName) || Boolean(active.isContentEditable));
  if (editing || quietFor < 3) return;
  let choices: AibertoGestureId[] = [];
  if (elapsed >= nextPlayAt && quietFor >= 10) {
    // Scratch is weighted by appearing twice — cozy idle signature when awake.
    choices = [
      'stretch',
      'hatplay',
      'stargaze',
      'reading',
      'magic',
      'bow',
      'hop',
      'scratch',
      'scratch',
      'startled',
    ];
    if (elapsed - lastBigAt >= 140 && elapsed >= 120) choices.push('flip');
  } else if (elapsed >= nextIdleAt) {
    choices = ['doubleblink', 'glance', 'peek', 'nod', 'wink'];
    if (quietFor >= 60) choices.push('doze');
  } else return;
  const fresh = choices.filter((x) => !recentGestures.includes(x));
  if (fresh.length) choices = fresh;
  startGesture(choices[Math.floor(Math.random() * choices.length)]!);
}

function target(t: number, u: number): Pose {
  const v: Pose = { ...base };
  v.lift = 0.18 * Math.sin(t * 0.65);
  if (t >= nextBlink) {
    blinkStart = t;
    nextBlink = t + rand(4.5, 9.5);
  }
  const blink = t - blinkStart;
  v.eyeH = blink >= 0 && blink < 0.22 ? 1 - 0.91 * Math.sin((Math.PI * blink) / 0.22) ** 2 : 1;
  const onset = smooth(u / 0.32);
  const settle = 1 - smooth((u - 0.35) / 0.8);
  if (mode === 'working') {
    v.sceneScale = 0.88;
    v.sceneX = -3;
  } else if (['thinking', 'curious', 'speaking', 'blocked'].includes(mode)) {
    v.sceneScale = 0.92;
    v.sceneX = -2;
  }
  if (mode === 'curious') {
    v.rot = (8 * settle + 3) * onset;
    v.sk = 2.2 * settle;
    v.eyeH *= 1 + 0.18 * onset;
    v.eyeW = 1 + 0.1 * onset;
    v.ex = 2.8 * onset;
    v.ey = -1.8 * onset;
    v.ry += 2 * settle;
  }
  if (mode === 'thinking') {
    v.ex = 3.5 * onset;
    v.ey = -4.5 * onset;
    v.rx -= 0.6;
    v.ry += 1;
    v.rot = -3;
    v.eyeH *= 0.9;
  }
  if (mode === 'working') {
    const phase = (u % 0.78) / 0.78;
    const impact = Math.exp(-(((phase - 0.4) / 0.062) ** 2));
    v.lift = 0.15 + 1.8 * impact;
    v.eyeH *= 0.88 - 0.28 * impact;
    v.ey = 1;
    v.rot = -2 - 3.1 * impact;
    v.rx += 1.2 * impact;
    v.ry -= 1.3 * impact;
  }
  if (mode === 'speaking') {
    const a = Math.max(0, Math.sin(u * 6.7)) ** 3;
    v.lift = 1.6 * a;
    v.eyeH *= 0.96 + 0.07 * a;
    v.ry += 0.7 * a;
    v.rot = 1.7 * a;
  }
  if (mode === 'success') {
    const anticipation = Math.sin(Math.PI * clamp(u / 0.16, 0, 1));
    v.eyeH = 1 - 0.6 * anticipation;
    v.eyeW = 1 + 0.1 * anticipation;
    v.ey = -1;
  }
  if (mode === 'error') {
    v.rot = -7 * onset;
    v.lift = -2.2 * onset;
    v.rx += 3.8 * onset;
    v.ry -= 4.2 * onset;
    v.eyeH *= 0.48;
    v.eyeW = 1.15;
    v.ey = 5;
    v.hatAngle = -3 * onset;
  }
  if (mode === 'waiting') {
    v.eyeH *= 0.78;
    v.ey = 2;
    v.rot = 1.2;
  }
  if (mode === 'blocked') {
    v.eyeH *= 1.14;
    v.eyeW = 1.07;
    v.rot = -7;
    v.ex = 3;
    v.ey = -2;
  }
  if (mode === 'sleep') {
    // Dreamy slumber: soft compound breath, head droop, rounded body.
    const breath = 0.72 * Math.sin(t * 0.55) + 0.28 * Math.sin(t * 1.05 + 0.4);
    const sway = Math.sin(t * 0.33);
    const settle = smooth(Math.min(1, u / 0.9));
    v.rx += (3.4 + 0.55 * breath) * settle;
    v.ry -= (4.8 - 0.4 * breath) * settle;
    v.eyeH = 0.06;
    v.eyeW = 1.22;
    v.ey = 2.2 * settle;
    v.ex = 0.6 * sway * settle;
    v.lift = (-1.15 + 0.42 * breath) * settle;
    v.rot = (6.5 + 1.4 * sway + 0.35 * breath) * settle;
    v.hatAngle = (2.8 + 0.9 * sway) * settle;
    v.sk = 0.55 * sway * settle;
  }
  return v;
}

function paint(now: number) {
  rafId = requestAnimationFrame(paint);
  if (now - lastDraw < 1000 / 60 - 1) return;
  lastDraw = now;
  const dt = last ? Math.min((now - last) / 1000, 0.08) : 0;
  last = now;
  const motion = !prefersReduced() && !document.hidden;
  if (document.hidden) return;
  syncModeFromRuntime();
  if (motion) {
    elapsed += dt;
    consumeAibertoInteractionPending(elapsed);
    if (activeGesture) {
      const duration = gestureInfo(activeGesture)?.[3] ?? 1;
      if (elapsed - gestureStart >= duration) finishGesture();
    }
    maybeIdleGesture();
  }
  const t = elapsed;
  const u = elapsed - modeStart;
  const v = target(t, u);
  let g: GesturePose;
  if (motion && activeGesture) {
    g = gesturePose(
      activeGesture,
      (elapsed - gestureStart) / (gestureInfo(activeGesture)?.[3] ?? 1),
    );
  } else if (motion && mode === 'success' && u >= 0.21 && u <= 1.26) {
    g = gesturePose('hop', (u - 0.21) / 1.05);
  } else {
    g = emptyGesturePose();
  }
  if (prefersReduced()) {
    activeGesture = null;
    v.lift = 0;
    v.rot = 0;
    v.sk = 0;
    v.hatAngle = 0;
    v.eyeH = mode === 'sleep' ? 0.12 : 1;
    v.rx = base.rx;
    v.ry = base.ry;
    v.w = base.w;
  }
  // Sleep eases softer so breath/droop never feels snappy.
  const blendRate = mode === 'sleep' ? 7.5 : 19;
  const blend = prefersReduced() ? 1 : 1 - Math.exp(-dt * blendRate);
  for (const k of Object.keys(current) as (keyof Pose)[]) {
    current[k] = lerp(current[k], v[k], blend);
  }
  const c = current;
  g.scale *= c.sceneScale;
  g.dx = c.sceneX;
  const centerX = 64;
  const centerY = 75;
  const gp = activeGesture
    ? clamp((elapsed - gestureStart) / (gestureInfo(activeGesture)?.[3] ?? 1), 0, 1)
    : 0;
  const armPulse = activeGesture ? Math.sin(Math.PI * gp) : 0;
  const rise = mode === 'success' ? smooth(u / 0.16) * (1 - smooth((u - 0.85) / 0.55)) : 0;
  const reach =
    activeGesture === 'reading' ? smooth(gp / 0.15) * (1 - smooth((gp - 0.85) / 0.15)) : 0;
  const sleepBreath =
    mode === 'sleep' ? 0.72 * Math.sin(t * 0.55) + 0.28 * Math.sin(t * 1.05 + 0.4) : 0;
  const sleepTuck = mode === 'sleep' ? 2.8 + 0.55 * sleepBreath : 0;
  const armL =
    (mode === 'curious' ? 3 * smooth(u / 0.3) : 0) +
    (mode === 'success' ? 8 * rise : 0) +
    (activeGesture === 'hatplay' ? 10 * armPulse : 0) +
    (activeGesture === 'magic' ? 8 * armPulse : 0) +
    (activeGesture === 'hop' ? 11 * armPulse : 0) +
    (activeGesture === 'bow' ? 2 * armPulse : 0) +
    g.armL -
    sleepTuck -
    9 * reach;
  const armR =
    (mode === 'working'
      ? 8 - 11 * Math.exp(-(((((u % 0.78) / 0.78 - 0.4) / 0.16) ** 2)))
      : 0) +
    (mode === 'success' ? 8 * rise : 0) +
    (activeGesture === 'hatplay' ? 6 * armPulse : 0) +
    (activeGesture === 'hop' ? 11 * armPulse : 0) +
    g.armR -
    sleepTuck * 0.85 -
    9 * reach;
  const compact =
    activeGesture === 'flip' ? smooth(gp / 0.15) * (1 - smooth((gp - 0.85) / 0.15)) : 0;
  const path = outline(
    centerX,
    centerY,
    c.rx + g.rx,
    c.ry + g.ry,
    c.p,
    c.w,
    c.sk,
    0,
    armL,
    armR,
    compact,
    reach,
  );
  const fitted = fitHat(path, c.hatAngle + g.hatAngle + 10, c.rx + g.rx);
  for (const f of figures.values()) {
    f.grip = path.grip;
    f.body.setAttribute('d', path.d);
    f.bodyLight.setAttribute('d', path.d);
    f.bodyClipShape.setAttribute('d', path.d);
    f.g.setAttribute(
      'transform',
      `translate(${g.dx || 0} ${(g.dy - c.lift).toFixed(2)}) translate(64 64) rotate(${g.spin.toFixed(2)}) scale(${g.scale.toFixed(4)}) translate(-64 -64) rotate(${(c.rot + g.rot).toFixed(2)} 64 75)`,
    );
    f.hat.setAttribute('transform', fitted.transform);
    f.clipRect.setAttribute('transform', fitted.transform);
    let x = c.ex + g.ex;
    let y = c.ey + g.ey;
    let lx = 0;
    let ly = 0;
    // Eyes track the pointer whenever open (not sleeping / star-eyes / reduced motion).
    if (
      mouse &&
      follow &&
      !activeGesture &&
      mode !== 'sleep' &&
      mode !== 'success' &&
      !prefersReduced()
    ) {
      const b = f.svg.getBoundingClientRect();
      const dx = mouse.x - (b.left + b.width * 0.5);
      const dy = mouse.y - (b.top + b.height * 0.55);
      // Wide radius so far-away cursor still yanks the gaze hard.
      const radius = Math.max(280, b.width * 4.2);
      const distance = Math.hypot(dx, dy);
      const influence = 1 - smooth(clamp((distance - radius * 0.08) / (radius * 0.92), 0, 1));
      const gain = mode === 'working' || mode === 'thinking' ? 0.88 : 1;
      const denom = Math.max(28, b.width * 0.32);
      lx = clamp((dx / denom) * 11.5, -10.5, 10.5) * influence * gain;
      ly = clamp((dy / denom) * 9.2, -8.2, 8.2) * influence * gain;
    }
    // Snappier than body pose — pupils should feel glued to the cursor.
    const lookBlend = prefersReduced() ? 1 : 1 - Math.exp(-dt * 32);
    f.lookX = lerp(f.lookX, lx, lookBlend);
    f.lookY = lerp(f.lookY, ly, lookBlend);
    x += f.lookX;
    y += f.lookY;
    f.eyes.setAttribute(
      'transform',
      `translate(${(centerX + x + c.sk * 0.12).toFixed(2)} ${(centerY + y - 5).toFixed(2)})`,
    );
    const ew = 10.4 * c.eyeW;
    for (const [i, e] of [f.eye1, f.eye2].entries()) {
      const eh = Math.max(2.5, 14 * c.eyeH * g.eyeH * (i === 0 ? g.eyeL : g.eyeR));
      e.setAttribute('x', ((i === 0 ? -13 : 13) - ew / 2).toFixed(2));
      e.setAttribute('y', (-eh / 2).toFixed(2));
      e.setAttribute('width', ew.toFixed(2));
      e.setAttribute('height', eh.toFixed(2));
      e.setAttribute('rx', Math.min(ew / 2, eh / 2).toFixed(2));
      e.setAttribute(
        'transform',
        mode === 'error' ? `rotate(${i === 0 ? -27 : 27} ${i === 0 ? -13 : 13} 0)` : '',
      );
    }
    propsPose(f, mode, activeGesture, elapsed, gestureStart, u, motion);
    for (const [i, star] of f.stars.entries()) {
      const glow =
        g.star *
        Math.pow(Math.max(0, Math.sin(Math.PI * clamp((g.starPhase - i * 0.105) / 0.43, 0, 1))), 2);
      star.setAttribute('opacity', (1 - 0.12 * g.star + 0.12 * glow).toFixed(3));
      star.setAttribute(
        'fill',
        glow > 0.28 ? 'var(--magic-light)' : i === 2 || i === 3 ? 'var(--magic-light)' : 'var(--magic)',
      );
    }
  }
}

function onPointerMove(e: PointerEvent) {
  mouse = { x: e.clientX, y: e.clientY };
}
function onPointerLeave() {
  mouse = null;
}
function onInteract() {
  markAibertoUserInteraction(elapsed);
}

function ensureStarted() {
  if (started) return;
  started = true;
  syncPrefs();
  reducedMedia = window.matchMedia('(prefers-reduced-motion: reduce)');
  reducedMedia.addEventListener('change', syncPrefs);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('pointerleave', onPointerLeave);
  document.addEventListener('pointerdown', onInteract, { passive: true });
  unsubPrefs = subscribeAibertoPrefs(syncPrefs);
  unsubRuntime = subscribeAibertoRuntime(syncModeFromRuntime);
  rafId = requestAnimationFrame(paint);
}

function maybeStop() {
  if (figures.size > 0) return;
  if (!started) return;
  started = false;
  cancelAnimationFrame(rafId);
  rafId = 0;
  window.removeEventListener('pointermove', onPointerMove);
  document.removeEventListener('pointerleave', onPointerLeave);
  document.removeEventListener('pointerdown', onInteract);
  reducedMedia?.removeEventListener('change', syncPrefs);
  unsubPrefs?.();
  unsubRuntime?.();
  unsubPrefs = null;
  unsubRuntime = null;
  reducedMedia = null;
}

export function registerAibertoMascot(svg: SVGSVGElement, id: string): () => void {
  ensureStarted();
  const figure = buildFigure(svg, id);
  applyPaletteToSvg(svg, palette);
  figures.set(id, figure);
  return () => {
    figures.delete(id);
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    maybeStop();
  };
}

export function getActiveAibertoPalette(): AibertoPalette {
  return palette;
}
