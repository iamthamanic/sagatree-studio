/**
 * LoreCanvasBoardChrome — top board bar, zoom/grid/undo controls, board modal, and SVG edge/stroke layer.
 * Location: src/app/lorekeeper/workspace/LoreCanvasBoardChrome.tsx
 */
import { useId } from 'react';
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  CornersOut,
  GridFour,
  Minus,
  PencilSimple,
  Plus,
  Trash,
  X,
} from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../../shared/ui/tooltip';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../shared/ui/dialog';
import type { LoreCanvasBoard, LoreCanvasEdge, LoreCanvasNode } from '../../../domains/lorekeeper';
import { useLocale } from '../../../lib/i18n';
import {
  buildEdgeBezierPath,
  parseDrawingPoints,
  pointsToSvgPolyline,
  safeStrokeColor,
  safeStrokeWidth,
  type CanvasPoint,
  type CanvasTool,
} from './lore-canvas-types';

export function LoreCanvasTopBar({
  boards,
  activeBoardId,
  activeBoard,
  canEditBoard,
  canUndo,
  canRedo,
  showGrid,
  zoom,
  onChangeBoard,
  onOpenBoardModal,
  onUndo,
  onRedo,
  onToggleGrid,
  onZoomChange,
  onFitView,
}: {
  boards: readonly LoreCanvasBoard[];
  activeBoardId: string | null;
  activeBoard: LoreCanvasBoard | null;
  canEditBoard: boolean;
  canUndo: boolean;
  canRedo: boolean;
  showGrid: boolean;
  zoom: number;
  onChangeBoard: (id: string | null) => void;
  onOpenBoardModal: (mode: 'create' | 'rename' | 'delete') => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleGrid: () => void;
  onZoomChange: (next: number) => void;
  onFitView: () => void;
}) {
  const { t } = useLocale();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select
        value={activeBoardId ?? '__none__'}
        onValueChange={(v) => onChangeBoard(v === '__none__' ? null : v)}
      >
        <SelectTrigger
          className="min-h-11 w-full @[36rem]:w-56"
          aria-label={t('workspace.lore.canvas.boardSelectAria')}
          data-testid="lore-canvas-board-select"
        >
          <SelectValue placeholder={t('workspace.lore.canvas.boardPlaceholder')} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__none__">{t('workspace.lore.canvas.boardPlaceholder')}</SelectItem>
          {boards.map((b) => (
            <SelectItem key={b.id} value={b.id}>
              /{b.title}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Button
        type="button"
        variant="outline"
        className="min-h-11 gap-1.5"
        data-testid="canvas-new-board-btn"
        onClick={() => onOpenBoardModal('create')}
      >
        <Plus size={16} aria-hidden />
        {t('workspace.lore.canvas.newBoard')}
      </Button>

      {activeBoard && canEditBoard ? (
        <>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="min-h-11 min-w-11"
            aria-label={t('workspace.lore.canvas.renameBoard')}
            onClick={() => onOpenBoardModal('rename')}
          >
            <PencilSimple size={16} aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="min-h-11 min-w-11 text-destructive hover:bg-destructive/10"
            aria-label={t('workspace.lore.canvas.deleteBoard')}
            onClick={() => onOpenBoardModal('delete')}
          >
            <Trash size={16} aria-hidden />
          </Button>
        </>
      ) : null}

      <div className="ml-auto flex flex-wrap items-center gap-1">
        <Tooltip pinOnClick={false}>
          <TooltipTrigger asChild>
            <Button type="button" variant="ghost" size="icon" className="min-h-11 min-w-11" disabled={!canUndo} aria-label={t('workspace.lore.canvas.undo')} onClick={onUndo}>
              <ArrowCounterClockwise size={16} aria-hidden />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t('workspace.lore.canvas.undo')}</TooltipContent>
        </Tooltip>
        <Tooltip pinOnClick={false}>
          <TooltipTrigger asChild>
            <Button type="button" variant="ghost" size="icon" className="min-h-11 min-w-11" disabled={!canRedo} aria-label={t('workspace.lore.canvas.redo')} onClick={onRedo}>
              <ArrowClockwise size={16} aria-hidden />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t('workspace.lore.canvas.redo')}</TooltipContent>
        </Tooltip>
        <Button type="button" variant={showGrid ? 'default' : 'outline'} size="icon" className="min-h-11 min-w-11" aria-label={t('workspace.lore.canvas.gridToggle')} aria-pressed={showGrid} onClick={onToggleGrid}>
          <GridFour size={16} aria-hidden />
        </Button>
        <Button type="button" variant="outline" size="icon" className="min-h-11 min-w-11" aria-label={t('workspace.lore.canvas.zoomOut')} onClick={() => onZoomChange(Math.max(0.4, Number((zoom - 0.1).toFixed(2))))}>
          <Minus size={15} aria-hidden />
        </Button>
        <span className="min-w-[3.2rem] text-center font-mono text-xs tabular-nums text-muted-foreground">
          {Math.round(zoom * 100)}%
        </span>
        <Button type="button" variant="outline" size="icon" className="min-h-11 min-w-11" aria-label={t('workspace.lore.canvas.zoomIn')} onClick={() => onZoomChange(Math.min(2, Number((zoom + 0.1).toFixed(2))))}>
          <Plus size={15} aria-hidden />
        </Button>
        <Button type="button" variant="outline" size="icon" className="min-h-11 min-w-11" aria-label={t('workspace.lore.canvas.zoomFit')} onClick={onFitView}>
          <CornersOut size={15} aria-hidden />
        </Button>
      </div>
    </div>
  );
}

export function LoreCanvasBoardModal({
  mode,
  title,
  activeBoardTitle,
  onTitleChange,
  onClose,
  onSubmit,
}: {
  mode: 'create' | 'rename' | 'delete' | null;
  title: string;
  activeBoardTitle: string;
  onTitleChange: (val: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}) {
  const { t } = useLocale();
  return (
    <Dialog open={mode !== null} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="border-border bg-card sm:max-w-md">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (mode !== 'delete' && !title.trim()) return;
            onSubmit();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {mode === 'create'
                ? t('workspace.lore.canvas.newBoardTitle')
                : mode === 'rename'
                  ? t('workspace.lore.canvas.renameBoard')
                  : t('workspace.lore.canvas.deleteBoard')}
            </DialogTitle>
            <DialogDescription>
              {mode === 'delete'
                ? t('workspace.lore.canvas.deleteBoardConfirm', { title: activeBoardTitle })
                : t('workspace.lore.canvas.boardModalDesc')}
            </DialogDescription>
          </DialogHeader>
          {mode !== 'delete' ? (
            <label className="lore-field">
              <span>{t('workspace.lore.canvas.newBoardPlaceholder')}</span>
              <Input
                className="min-h-11"
                value={title}
                onChange={(e) => onTitleChange(e.target.value)}
                placeholder={t('workspace.lore.canvas.newBoardPlaceholder')}
                autoFocus
              />
            </label>
          ) : null}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>
              {t('workspace.lore.common.cancel')}
            </Button>
            <Button
              type="submit"
              variant={mode === 'delete' ? 'destructive' : 'default'}
              className="min-h-11"
              disabled={mode !== 'delete' && !title.trim()}
            >
              {mode === 'delete'
                ? t('workspace.lore.common.delete')
                : mode === 'rename'
                  ? t('workspace.lore.common.save')
                  : t('workspace.lore.common.create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function LoreCanvasSvgLayer({
  tool,
  selectedId,
  drawingNodes,
  draftStroke,
  strokeColor,
  edges,
  nodeById,
  canEditBoard,
  onSelectDrawing,
  onDeleteEdge,
}: {
  tool: CanvasTool;
  selectedId: string | null;
  drawingNodes: readonly LoreCanvasNode[];
  draftStroke: readonly CanvasPoint[];
  strokeColor: string;
  edges: readonly LoreCanvasEdge[];
  nodeById: ReadonlyMap<string, LoreCanvasNode>;
  canEditBoard: boolean;
  onSelectDrawing: (nodeId: string) => void;
  onDeleteEdge: (edgeId: string) => void;
}) {
  const { t } = useLocale();
  const arrowId = useId();

  const resolvedEdges = edges
    .map((edge) => {
      const from = nodeById.get(edge.fromNodeId);
      const to = nodeById.get(edge.toNodeId);
      if (!from || !to) return null;
      return { edge, geom: buildEdgeBezierPath(from, to) };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  return (
    <>
      <svg className="pointer-events-none absolute inset-0 h-[4000px] w-[4000px] overflow-visible" style={{ zIndex: 2 }} role="presentation">
        <defs>
          <marker id={arrowId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" style={{ fill: 'var(--primary)' }} />
          </marker>
        </defs>
        {drawingNodes.map((dn) => {
          const pts = parseDrawingPoints(dn.meta);
          if (pts.length < 2) return null;
          const svgPts = pointsToSvgPolyline(pts);
          const strokeW = safeStrokeWidth(dn.meta.strokeWidth);
          const isSelected = selectedId === dn.id;
          return (
            <g key={dn.id}>
              {isSelected ? (
                <polyline
                  points={svgPts}
                  fill="none"
                  style={{ stroke: 'var(--primary)' }}
                  strokeOpacity={0.35}
                  strokeWidth={strokeW + 8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : null}
              <polyline
                points={svgPts}
                fill="none"
                stroke={safeStrokeColor(dn.meta.strokeColor)}
                strokeWidth={strokeW}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {canEditBoard && tool === 'select' ? (
                <polyline
                  points={svgPts}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={18}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
                  role="button"
                  tabIndex={0}
                  aria-label={dn.title || t('workspace.lore.canvas.drawingLabel')}
                  data-testid={`canvas-drawing-${dn.id}`}
                  onPointerDown={(e) => { e.stopPropagation(); onSelectDrawing(dn.id); }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectDrawing(dn.id);
                    }
                  }}
                />
              ) : null}
            </g>
          );
        })}
        {draftStroke.length >= 2 ? (
          <polyline points={pointsToSvgPolyline(draftStroke)} fill="none" stroke={safeStrokeColor(strokeColor)} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
        ) : null}
        {resolvedEdges.map(({ edge, geom }) => (
          <path key={edge.id} d={geom.d} fill="none" style={{ stroke: 'var(--primary)' }} strokeWidth={2} markerEnd={`url(#${arrowId})`} />
        ))}
      </svg>

      {resolvedEdges.map(({ edge, geom }) => (
        <div
          key={`edge-ctrl-${edge.id}`}
          className="absolute z-[5] flex -translate-x-1/2 -translate-y-1/2 items-center gap-1"
          style={{ left: geom.midX, top: geom.midY }}
        >
          {edge.label ? (
            <span className="rounded-md border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-foreground">
              {edge.label}
            </span>
          ) : null}
          {canEditBoard ? (
            <button
              type="button"
              className="flex min-h-11 min-w-11 items-center justify-center rounded-full text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={t('workspace.lore.canvas.edgeDeleteAria')}
              onClick={(e) => { e.stopPropagation(); onDeleteEdge(edge.id); }}
            >
              <span className="flex size-6 items-center justify-center rounded-full border border-border bg-card">
                <X size={12} aria-hidden />
              </span>
            </button>
          ) : null}
        </div>
      ))}
    </>
  );
}
