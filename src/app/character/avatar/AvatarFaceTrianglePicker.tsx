/**
 * AvatarFaceTrianglePicker — Interactive 3-face morph triangle (Veilguard / BG3 / Elden Ring style).
 * Location: src/app/character/avatar/AvatarFaceTrianglePicker.tsx
 *
 * Blends 3 selectable CC-01 base face presets (`sd_face_preset_0..7`) with wA + wB + wC = 1,
 * plus "Ähnliche Variation" button, rAF-throttled pointer drag, and full keyboard navigation.
 */

import { useCallback, useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { ArrowCounterClockwise, Shuffle } from '@phosphor-icons/react';
import {
  FACE_PRESET_CATALOG,
  TRIANGLE_VERTICES,
  barycentricFromTrianglePoint,
  getFacePresetMeta,
  normalizeTriangleWeights,
  trianglePointFromWeights,
  type AvatarFaceTriangleStateV1,
  type FacePresetId,
} from '../../../domains/character/avatar';
import { Button } from '../../../shared/ui/button';
import { Label } from '../../../shared/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';

interface AvatarFaceTrianglePickerProps {
  triangle: AvatarFaceTriangleStateV1;
  onChange: (next: AvatarFaceTriangleStateV1) => void;
  onSimilarVariation: () => void;
  onFocusFace?: () => void;
  disabled?: boolean;
}

export function AvatarFaceTrianglePicker({
  triangle,
  onChange,
  onSimilarVariation,
  onFocusFace,
  disabled,
}: AvatarFaceTrianglePickerProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const pendingCoordsRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  const weights = normalizeTriangleWeights(
    triangle.weights[0],
    triangle.weights[1],
    triangle.weights[2],
  );
  const point = triangle.enabled
    ? trianglePointFromWeights(weights)
    : trianglePointFromWeights([1 / 3, 1 / 3, 1 / 3]);

  const commitClientCoords = useCallback(
    (clientX: number, clientY: number) => {
      const svg = svgRef.current;
      if (!svg || disabled) return;
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const px = (clientX - rect.left) / rect.width;
      const py = (clientY - rect.top) / rect.height;
      const nextWeights = barycentricFromTrianglePoint(px, py);
      onChange({
        enabled: true,
        corners: triangle.corners,
        weights: nextWeights,
      });
    },
    [disabled, onChange, triangle.corners],
  );

  const scheduleCoordsUpdate = useCallback(
    (clientX: number, clientY: number) => {
      pendingCoordsRef.current = { x: clientX, y: clientY };
      if (rafRef.current !== null) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        const pending = pendingCoordsRef.current;
        pendingCoordsRef.current = null;
        if (pending) {
          commitClientCoords(pending.x, pending.y);
        }
      });
    },
    [commitClientCoords],
  );

  const handlePointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (disabled || event.button !== 0) return;
    onFocusFace?.();
    draggingRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    commitClientCoords(event.clientX, event.clientY);
  };

  const handlePointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (!draggingRef.current || disabled) return;
    scheduleCoordsUpdate(event.clientX, event.clientY);
  };

  const handlePointerUp = (event: PointerEvent<SVGSVGElement>) => {
    if (draggingRef.current) {
      draggingRef.current = false;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      const pending = pendingCoordsRef.current;
      pendingCoordsRef.current = null;
      if (pending) {
        commitClientCoords(pending.x, pending.y);
      }
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore if capture was already released.
      }
    }
  };

  const handleKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    if (disabled) return;
    const step = event.shiftKey ? 0.1 : 0.04;
    let dx = 0;
    let dy = 0;
    if (event.key === 'ArrowLeft') dx = -step;
    else if (event.key === 'ArrowRight') dx = step;
    else if (event.key === 'ArrowUp') dy = -step;
    else if (event.key === 'ArrowDown') dy = step;
    else if (event.key === 'Home') {
      event.preventDefault();
      event.stopPropagation();
      onFocusFace?.();
      onChange({
        enabled: true,
        corners: triangle.corners,
        weights: [1 / 3, 1 / 3, 1 / 3],
      });
      return;
    } else if (event.key === '1') {
      event.preventDefault();
      event.stopPropagation();
      onFocusFace?.();
      onChange({ enabled: true, corners: triangle.corners, weights: [1, 0, 0] });
      return;
    } else if (event.key === '2') {
      event.preventDefault();
      event.stopPropagation();
      onFocusFace?.();
      onChange({ enabled: true, corners: triangle.corners, weights: [0, 1, 0] });
      return;
    } else if (event.key === '3') {
      event.preventDefault();
      event.stopPropagation();
      onFocusFace?.();
      onChange({ enabled: true, corners: triangle.corners, weights: [0, 0, 1] });
      return;
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    onFocusFace?.();
    onChange({
      enabled: true,
      corners: triangle.corners,
      weights: barycentricFromTrianglePoint(point.x + dx, point.y + dy),
    });
  };

  const setCorner = (idx: 0 | 1 | 2, presetId: FacePresetId) => {
    onFocusFace?.();
    const nextCorners: [FacePresetId, FacePresetId, FacePresetId] = [
      triangle.corners[0],
      triangle.corners[1],
      triangle.corners[2],
    ];
    nextCorners[idx] = presetId;
    onChange({
      enabled: true,
      corners: nextCorners,
      weights,
    });
  };

  const resetTriangle = () => {
    onChange({
      enabled: false,
      corners: ['heroic', 'noble', 'soft'],
      weights: [1 / 3, 1 / 3, 1 / 3],
    });
  };

  const labelA = getFacePresetMeta(triangle.corners[0]).labelDe;
  const labelB = getFacePresetMeta(triangle.corners[1]).labelDe;
  const labelC = getFacePresetMeta(triangle.corners[2]).labelDe;
  const pctA = triangle.enabled ? Math.round(weights[0] * 100) : 0;
  const pctB = triangle.enabled ? Math.round(weights[1] * 100) : 0;
  const pctC = triangle.enabled ? Math.round(weights[2] * 100) : 0;
  const valueText = triangle.enabled
    ? `Oben ${labelA} ${pctA} Prozent, Links ${labelB} ${pctB} Prozent, Rechts ${labelC} ${pctC} Prozent`
    : 'Neutral (kein Preset-Blend aktiv)';
  const duplicateCorners =
    triangle.corners[0] === triangle.corners[1] && triangle.corners[1] === triangle.corners[2];

  const pt = (v: { x: number; y: number }) => `${(v.x * 240).toFixed(1)},${(v.y * 200).toFixed(1)}`;
  const hx = point.x * 240;
  const hy = point.y * 200;

  return (
    <div
      className="w-full min-w-0 space-y-4 rounded-lg border border-border bg-card p-4"
      data-testid="avatar-face-triangle-panel"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h4 className="text-sm font-semibold">Gesichts-Dreieck</h4>
          <p className="text-xs text-muted-foreground" id="face-triangle-help">
            Mische drei Basis-Gesichter stufenlos per Ziehen, Pfeiltasten (Shift für große Schritte) oder 1/2/3 ({triangle.enabled ? 'aktiv' : 'neutral'}).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 gap-1.5 text-xs"
            data-testid="avatar-face-variation-button"
            disabled={disabled}
            onClick={() => {
              onFocusFace?.();
              onSimilarVariation();
            }}
          >
            <Shuffle className="h-4 w-4 shrink-0" aria-hidden />
            Ähnliche Variation
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="min-h-11 gap-1.5 text-xs"
            data-testid="avatar-face-triangle-reset"
            disabled={disabled || !triangle.enabled}
            onClick={resetTriangle}
          >
            <ArrowCounterClockwise className="h-4 w-4 shrink-0" aria-hidden />
            Zurücksetzen
          </Button>
        </div>
      </div>

      {/* Corner A (Top) */}
      <div className="mx-auto w-full max-w-[240px] space-y-1">
        <div className="flex items-center justify-between text-xs">
          <Label htmlFor="face-corner-a">Oben: {labelA}</Label>
          <output className="font-mono text-primary" data-testid="avatar-face-weight-a">
            {triangle.enabled ? `${pctA}%` : 'neutral'}
          </output>
        </div>
        <Select
          value={triangle.corners[0]}
          disabled={disabled}
          onValueChange={(v) => setCorner(0, v as FacePresetId)}
        >
          <SelectTrigger id="face-corner-a" className="min-h-11 w-full" data-testid="face-corner-select-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FACE_PRESET_CATALOG.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.labelDe}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Interactive barycentric triangle */}
      <div className="flex justify-center">
        <svg
          ref={svgRef}
          viewBox="0 0 240 200"
          className="h-48 w-full max-w-[260px] cursor-crosshair touch-none select-none rounded-md outline-none focus-visible:ring-2 focus-visible:ring-primary"
          role="application"
          tabIndex={disabled ? -1 : 0}
          aria-label="Interaktives Gesichts-Morph-Dreieck"
          aria-describedby="face-triangle-help"
          aria-valuetext={valueText}
          data-testid="avatar-face-triangle-svg"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onKeyDown={handleKeyDown}
        >
          <polygon
            points={`${pt(TRIANGLE_VERTICES.a)} ${pt(TRIANGLE_VERTICES.b)} ${pt(TRIANGLE_VERTICES.c)}`}
            className="fill-secondary/70 stroke-border"
            strokeWidth="2"
          />
          {/* Subtle axis guides (dimmed when neutral) */}
          {[TRIANGLE_VERTICES.a, TRIANGLE_VERTICES.b, TRIANGLE_VERTICES.c].map((v, i) => (
            <line
              key={`guide-${i}`}
              x1={v.x * 240}
              y1={v.y * 200}
              x2={hx}
              y2={hy}
              className={triangle.enabled ? 'stroke-primary/45' : 'stroke-border/60'}
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />
          ))}
          {/* Corner nodes (neutral foreground tokens — Gold reserved for hover/accent) */}
          {[TRIANGLE_VERTICES.a, TRIANGLE_VERTICES.b, TRIANGLE_VERTICES.c].map((v, i) => (
            <circle
              key={`corner-${i}`}
              cx={v.x * 240}
              cy={v.y * 200}
              r="5"
              className="fill-foreground/75 stroke-background"
              strokeWidth="1.5"
            />
          ))}
          {/* Draggable handle */}
          <circle
            cx={hx}
            cy={hy}
            r="10"
            className={
              triangle.enabled
                ? 'fill-primary stroke-primary-foreground'
                : 'fill-card stroke-foreground'
            }
            strokeWidth={triangle.enabled ? '2.5' : '2'}
            strokeDasharray={triangle.enabled ? undefined : '3 2'}
            data-testid="avatar-face-triangle-handle"
          />
        </svg>
      </div>
      <span className="sr-only" aria-live="polite" data-testid="avatar-face-triangle-live">
        {valueText}
      </span>
      {duplicateCorners ? (
        <p className="text-center text-xs text-muted-foreground" role="status">
          Alle drei Ecken zeigen dasselbe Preset — wähle unterschiedliche Gesichter für eine echte Mischung.
        </p>
      ) : null}

      {/* Corners B & C */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center justify-between text-xs">
            <Label htmlFor="face-corner-b">Links: {labelB}</Label>
            <output className="font-mono text-primary" data-testid="avatar-face-weight-b">
              {triangle.enabled ? `${pctB}%` : 'neutral'}
            </output>
          </div>
          <Select
            value={triangle.corners[1]}
            disabled={disabled}
            onValueChange={(v) => setCorner(1, v as FacePresetId)}
          >
            <SelectTrigger id="face-corner-b" className="min-h-11 w-full" data-testid="face-corner-select-1">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FACE_PRESET_CATALOG.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.labelDe}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="min-w-0 space-y-1">
          <div className="flex items-center justify-between text-xs">
            <Label htmlFor="face-corner-c">Rechts: {labelC}</Label>
            <output className="font-mono text-primary" data-testid="avatar-face-weight-c">
              {triangle.enabled ? `${pctC}%` : 'neutral'}
            </output>
          </div>
          <Select
            value={triangle.corners[2]}
            disabled={disabled}
            onValueChange={(v) => setCorner(2, v as FacePresetId)}
          >
            <SelectTrigger id="face-corner-c" className="min-h-11 w-full" data-testid="face-corner-select-2">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FACE_PRESET_CATALOG.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.labelDe}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );
}
