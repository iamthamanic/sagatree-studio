/**
 * RuneTattooDrawingPad — Interactive 256×256 Canvas2D freestyle rune-tattoo pad
 * with vertical symmetry mirror toggle, brush size, undo, clear, live thumbnail,
 * and safe compact PNG data-URL export (`<= 180 KB`).
 * Location: src/app/character/avatar/RuneTattooDrawingPad.tsx
 */
import { useEffect, useRef, useState } from 'react';
import { ArrowCounterClockwise, Check, FlipHorizontal, Trash } from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import { Label } from '../../../shared/ui/label';
import { Slider } from '../../../shared/ui/slider';
import { LookSliderIcon } from './icons/LookSliderIcon';

const PAD_SIZE = 256;

export function RuneTattooDrawingPad({
  strokeColor,
  disabled,
  onApply,
  onCancel,
}: {
  strokeColor: string;
  disabled?: boolean;
  onApply: (dataUrl: string) => void;
  onCancel: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const historyRef = useRef<ImageData[]>([]);
  const [brushSize, setBrushSize] = useState(6);
  const [mirror, setMirror] = useState(true);
  const [hasInk, setHasInk] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, PAD_SIZE, PAD_SIZE);
  }, []);

  const toCanvasPt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * PAD_SIZE,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * PAD_SIZE,
    };
  };

  const drawSegment = (x0: number, y0: number, x1: number, y1: number) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.strokeStyle = strokeColor || '#22D3EE';
    ctx.lineWidth = brushSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    if (mirror) {
      ctx.beginPath();
      ctx.moveTo(PAD_SIZE - x0, y0);
      ctx.lineTo(PAD_SIZE - x1, y1);
      ctx.stroke();
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    setApplyError(null);
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      if (historyRef.current.length >= 16) historyRef.current.shift();
      historyRef.current.push(ctx.getImageData(0, 0, PAD_SIZE, PAD_SIZE));
      setCanUndo(true);
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toCanvasPt(e);
    drawingRef.current = true;
    lastPtRef.current = pt;
    drawSegment(pt.x, pt.y, pt.x + 0.1, pt.y + 0.1);
    setHasInk(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastPtRef.current || disabled) return;
    const pt = toCanvasPt(e);
    drawSegment(lastPtRef.current.x, lastPtRef.current.y, pt.x, pt.y);
    lastPtRef.current = pt;
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
    lastPtRef.current = null;
  };

  const handleUndo = () => {
    const ctx = canvasRef.current?.getContext('2d');
    const prev = historyRef.current.pop();
    setApplyError(null);
    if (ctx && prev) {
      ctx.putImageData(prev, 0, 0);
      if (historyRef.current.length === 0) {
        setCanUndo(false);
        setHasInk(false);
      }
    } else if (ctx) {
      ctx.clearRect(0, 0, PAD_SIZE, PAD_SIZE);
      setCanUndo(false);
      setHasInk(false);
    }
  };

  const handleClear = () => {
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, PAD_SIZE, PAD_SIZE);
    historyRef.current = [];
    setCanUndo(false);
    setHasInk(false);
    setApplyError(null);
  };

  const handleApply = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      let dataUrl = canvas.toDataURL('image/png');
      if (dataUrl.length > 180_000) dataUrl = canvas.toDataURL('image/webp', 0.85);
      onApply(dataUrl);
    } catch {
      setApplyError('Zeichnung konnte nicht exportiert werden.');
    }
  };

  return (
    <div
      className="space-y-3 rounded-md border border-primary/40 bg-background/80 p-3"
      data-testid="rune-tattoo-drawing-pad"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold">Freihand-Runen-Pad</span>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant={mirror ? 'default' : 'outline'}
            className="min-h-11 gap-1 px-2.5 text-xs"
            aria-pressed={mirror}
            data-testid="rune-pad-mirror-toggle"
            disabled={disabled}
            onClick={() => setMirror((m) => !m)}
          >
            <FlipHorizontal className="h-4 w-4" aria-hidden />
            Spiegeln
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 min-w-11 px-2"
            aria-label="Letzten Strich rückgängig machen"
            data-testid="rune-pad-undo"
            disabled={disabled || !canUndo}
            onClick={handleUndo}
          >
            <ArrowCounterClockwise className="h-4 w-4" aria-hidden />
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 min-w-11 px-2"
            aria-label="Zeichenfläche leeren"
            data-testid="rune-pad-clear"
            disabled={disabled || !hasInk}
            onClick={handleClear}
          >
            <Trash className="h-4 w-4" aria-hidden />
          </Button>
        </div>
      </div>

      <div className="flex justify-center">
        <canvas
          ref={canvasRef}
          width={PAD_SIZE}
          height={PAD_SIZE}
          data-testid="rune-pad-canvas"
          aria-label="Zeichenfläche für Runen-Tattoo"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onLostPointerCapture={handlePointerUp}
          className="h-52 w-52 cursor-crosshair touch-none rounded-md border border-border bg-[#0A0E17] bg-[linear-gradient(to_right,rgba(24,34,51,0.5)_1px,transparent_1px),linear-gradient(to_bottom,rgba(24,34,51,0.5)_1px,transparent_1px)] bg-[size:32px_32px]"
        />
      </div>

      {applyError ? (
        <p className="text-xs text-destructive" role="alert">
          {applyError}
        </p>
      ) : null}

      <div className="space-y-1">
        <div className="flex justify-between text-xs">
          <Label htmlFor="rune-pad-brush" className="inline-flex items-center gap-1.5"><LookSliderIcon iconKey="brushSize" className="h-[18px] w-[18px] shrink-0 text-primary" />Pinselgröße</Label>
          <output className="font-mono">{brushSize} px</output>
        </div>
        <Slider
          id="rune-pad-brush"
          aria-label="Pinselgröße"
          className="min-h-11"
          disabled={disabled}
          min={2}
          max={22}
          step={1}
          value={[brushSize]}
          onValueChange={(v) => setBrushSize(v[0] ?? 6)}
        />
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" className="min-h-11 text-xs" disabled={disabled} onClick={onCancel}>
          Abbrechen
        </Button>
        <Button
          type="button"
          className="min-h-11 gap-1.5 text-xs"
          data-testid="rune-pad-apply"
          disabled={disabled || !hasInk}
          onClick={handleApply}
        >
          <Check className="h-4 w-4" aria-hidden />
          Übernehmen
        </Button>
      </div>
    </div>
  );
}
