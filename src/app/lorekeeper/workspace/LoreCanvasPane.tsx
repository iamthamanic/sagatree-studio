/**
 * LoreCanvasPane — saga whiteboard: pen, shapes, images, and text cards.
 * Location: src/app/lorekeeper/workspace/LoreCanvasPane.tsx
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import {
  ArrowUpRight,
  CaretDown,
  CaretUp,
  Circle,
  Cursor,
  DownloadSimple,
  FileImage,
  FileJpg,
  FilePdf,
  FilePng,
  GearSix,
  HandGrabbing,
  Hexagon,
  Image as ImageIcon,
  Minus,
  PencilSimple,
  Plus,
  Square,
  SquaresFour,
  Stack,
  Table as TableIcon,
  TextT,
  Triangle,
  X,
} from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../../shared/ui/dialog';
import { Input } from '../../../shared/ui/input';
import type { LoreCanvasBoard, LoreCanvasNode } from '../../../domains/lorekeeper';
import * as loreApi from '../../../infrastructure/lorekeeper/lorekeeper-service';
import { toast } from 'sonner';
import { VaultEmpty } from './lore-visual';
import './lorekeeper-craft.css';

type CanvasTool = 'select' | 'pan' | 'pen' | 'shape' | 'arrow' | 'text';
type ShapeKind = 'rect' | 'ellipse' | 'polygon';
type PenStyle = 'solid' | 'dashed' | 'marker';
type Point = { x: number; y: number };
type Draft =
  | { kind: 'pen'; points: Point[] }
  | { kind: 'rect' | 'ellipse' | 'arrow' | 'polygon'; start: Point; end: Point };

const DRAW_TOOLS = new Set<CanvasTool>(['pen', 'shape', 'arrow']);
const MAX_IMAGE_BYTES = 1_500_000;
const DEFAULT_BOARD_COLOR = '#FFFFFF';
const DEFAULT_INK = '#0F172A';
const BOARD_SWATCHES = ['#FFFFFF', '#F5F0E6', '#E2E8F0', '#0F172A'] as const;
const INK_SWATCHES = ['#0F172A', '#06B6D4', '#F59E0B', '#EF4444', '#FFFFFF'] as const;

type BoardSort = 'updated' | 'created' | 'name';

function boardInk(hex: string): string {
  const raw = hex.replace('#', '');
  if (raw.length !== 6) return '#0F172A';
  const r = Number.parseInt(raw.slice(0, 2), 16);
  const g = Number.parseInt(raw.slice(2, 4), 16);
  const b = Number.parseInt(raw.slice(4, 6), 16);
  const luminance = (r * 299 + g * 587 + b * 114) / 1000;
  return luminance > 150 ? '#0F172A' : '#F8FAFC';
}

function readBoardColor(board: LoreCanvasBoard | undefined): string {
  const value = board?.viewport.background;
  return typeof value === 'string' && /^#[0-9A-Fa-f]{6}$/.test(value)
    ? value.toUpperCase()
    : DEFAULT_BOARD_COLOR;
}

function isFilledShape(kind: string): boolean {
  return kind === 'rect' || kind === 'ellipse' || kind === 'polygon';
}

function polygonPoints(sides: number, width: number, height: number): string {
  const count = Math.max(3, Math.min(12, Math.round(sides)));
  const cx = width / 2;
  const cy = height / 2;
  const rx = Math.max(1, width / 2 - 1);
  const ry = Math.max(1, height / 2 - 1);
  return Array.from({ length: count }, (_, index) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
    return `${cx + rx * Math.cos(angle)},${cy + ry * Math.sin(angle)}`;
  }).join(' ');
}

function nodeColor(node: LoreCanvasNode, fallback: string): string {
  const value = node.meta.color;
  return typeof value === 'string' && /^#[0-9A-Fa-f]{6}$/.test(value) ? value.toUpperCase() : fallback;
}

function pointsFromMeta(meta: Record<string, unknown>): Point[] {
  const raw = meta.points;
  if (!Array.isArray(raw)) return [];
  const points: Point[] = [];
  for (let i = 0; i < raw.length - 1; i += 2) {
    const x = raw[i];
    const y = raw[i + 1];
    if (typeof x === 'number' && typeof y === 'number') points.push({ x, y });
  }
  return points;
}

function boxOf(points: Point[]) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const maxX = Math.max(...xs);
  const maxY = Math.max(...ys);
  return {
    x: minX,
    y: minY,
    width: Math.max(8, maxX - minX),
    height: Math.max(8, maxY - minY),
  };
}

export function LoreCanvasPane({ sagaPublicId }: { sagaPublicId: string }) {
  const [boards, setBoards] = useState<LoreCanvasBoard[]>([]);
  const [activeBoardId, setActiveBoardId] = useState<string | null>(null);
  const [nodes, setNodes] = useState<LoreCanvasNode[]>([]);
  const [tool, setTool] = useState<CanvasTool>('select');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [panning, setPanning] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [boardColor, setBoardColor] = useState(DEFAULT_BOARD_COLOR);
  const [inkColor, setInkColor] = useState(DEFAULT_INK);
  const [penWidth, setPenWidth] = useState(3);
  const [penStyle, setPenStyle] = useState<PenStyle>('solid');
  const [shapeKind, setShapeKind] = useState<ShapeKind>('rect');
  const [polygonSides, setPolygonSides] = useState(6);
  const [fillColor, setFillColor] = useState('#06B6D4');
  const [strokeColor, setStrokeColor] = useState(DEFAULT_INK);
  const [strokeWidth, setStrokeWidth] = useState(2);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [boardsOpen, setBoardsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [boardName, setBoardName] = useState('');
  const [boardQuery, setBoardQuery] = useState('');
  const [previews, setPreviews] = useState<Record<string, LoreCanvasNode[]>>({});
  const stageRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const panOrigin = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const dragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    x: number;
    y: number;
  } | null>(null);

  const boardMemoryKey = `sagatree-whiteboard-board:${sagaPublicId}`;

  const reloadBoards = async (preferId?: string) => {
    const rows = await loreApi.listBoards(sagaPublicId);
    setBoards(rows);
    setActiveBoardId((current) => {
      const wanted = preferId ?? current;
      if (wanted && rows.some((board) => board.id === wanted)) return wanted;
      const remembered = localStorage.getItem(boardMemoryKey);
      if (remembered && rows.some((board) => board.id === remembered)) return remembered;
      return rows[0]?.id ?? null;
    });
  };

  const reloadBoard = async (boardId: string) => {
    const bundle = await loreApi.getBoard(sagaPublicId, boardId);
    setNodes(bundle.nodes);
  };

  useEffect(() => {
    void reloadBoards().catch((err) =>
      toast.error(err instanceof Error ? err.message : 'Whiteboard fehlgeschlagen'),
    );
  }, [sagaPublicId]);

  useEffect(() => {
    if (!activeBoardId) return;
    localStorage.setItem(boardMemoryKey, activeBoardId);
    void reloadBoard(activeBoardId).catch((err) =>
      toast.error(err instanceof Error ? err.message : 'Board fehlgeschlagen'),
    );
  }, [activeBoardId, sagaPublicId]);

  useEffect(() => {
    const board = boards.find((item) => item.id === activeBoardId);
    setBoardColor(readBoardColor(board));
    setBoardName(board?.title ?? '');
  }, [activeBoardId, boards]);

  const ensureBoard = async () => {
    if (activeBoardId) return activeBoardId;
    const board = await loreApi.createBoard(sagaPublicId, {
      title: 'Whiteboard',
      visibility: 'private',
    });
    await reloadBoards(board.id);
    return board.id;
  };

  const startNewBoard = async () => {
    try {
      const board = await loreApi.createBoard(sagaPublicId, {
        title: `Board ${boards.length + 1}`,
        visibility: 'private',
      });
      await reloadBoards(board.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Board konnte nicht angelegt werden');
    }
  };

  const paintBoard = async (next: string) => {
    const color = next.toUpperCase();
    if (!/^#[0-9A-F]{6}$/.test(color)) return;
    setBoardColor(color);
    try {
      const boardId = activeBoardId ?? (await ensureBoard());
      const item = await loreApi.updateBoard(sagaPublicId, boardId, { background: color });
      setBoards((prev) => {
        const exists = prev.some((board) => board.id === item.id);
        return exists ? prev.map((board) => (board.id === item.id ? item : board)) : [item, ...prev];
      });
      setActiveBoardId(item.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Farbe konnte nicht gespeichert werden');
    }
  };

  const renameBoard = async () => {
    const title = boardName.trim();
    if (!activeBoardId || !title) return;
    const current = boards.find((board) => board.id === activeBoardId);
    if (current?.title === title) return;
    try {
      const item = await loreApi.updateBoard(sagaPublicId, activeBoardId, { title });
      setBoards((prev) => prev.map((board) => (board.id === item.id ? item : board)));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Name konnte nicht gespeichert werden');
    }
  };

  const exportCurrent = async (format: 'png' | 'jpeg' | 'webp' | 'pdf') => {
    setExportOpen(false);
    try {
      await downloadBoard(format, nodes, boardColor, boardName.trim() || 'Whiteboard');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Export fehlgeschlagen');
    }
  };

  const worldPoint = (event: ReactPointerEvent<HTMLElement>): Point => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (event.clientX - rect.left - pan.x) / zoom,
      y: (event.clientY - rect.top - pan.y) / zoom,
    };
  };

  const removeNode = async (nodeId: string) => {
    if (!activeBoardId) return;
    setNodes((prev) => prev.filter((row) => row.id !== nodeId));
    if (editingId === nodeId) setEditingId(null);
    try {
      await loreApi.deleteCanvasNode(sagaPublicId, activeBoardId, nodeId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Entfernen fehlgeschlagen');
      await reloadBoard(activeBoardId);
    }
  };

  const saveNode = async (node: LoreCanvasNode) => {
    if (!activeBoardId) return;
    await loreApi.upsertCanvasNode(sagaPublicId, activeBoardId, {
      id: node.id,
      kind: node.kind,
      refId: node.refId,
      title: node.title,
      body: node.body,
      x: node.x,
      y: node.y,
      width: node.width,
      height: node.height,
      meta: node.meta,
    });
  };

  const placeText = async (point: Point) => {
    try {
      const boardId = await ensureBoard();
      const item = await loreApi.upsertCanvasNode(sagaPublicId, boardId, {
        kind: 'text',
        title: '',
        body: '',
        x: point.x,
        y: point.y,
        width: 220,
        height: 64,
        meta: { color: inkColor },
      });
      setTool('select');
      setSelectedId(item.id);
      setEditingId(item.id);
      await reloadBoard(boardId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Text konnte nicht angelegt werden');
    }
  };

  const applyInk = async (next: string) => {
    const color = next.toUpperCase();
    if (!/^#[0-9A-F]{6}$/.test(color)) return;
    setInkColor(color);
    if (!selectedId || !activeBoardId) return;
    const node = nodes.find((row) => row.id === selectedId);
    if (!node || node.kind === 'image') return;
    const updated = { ...node, meta: { ...node.meta, color } };
    setNodes((prev) => prev.map((row) => (row.id === node.id ? updated : row)));
    try {
      await saveNode(updated);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Farbe konnte nicht gesetzt werden');
      await reloadBoard(activeBoardId);
    }
  };

  const updateSelected = async (patch: { kind?: string; meta?: Record<string, unknown> }) => {
    if (!selectedId || !activeBoardId) return;
    const node = nodes.find((row) => row.id === selectedId);
    if (!node) return;
    const updated = {
      ...node,
      kind: patch.kind ?? node.kind,
      meta: patch.meta ? { ...node.meta, ...patch.meta } : node.meta,
    };
    setNodes((prev) => prev.map((row) => (row.id === node.id ? updated : row)));
    try {
      await saveNode(updated);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Änderung konnte nicht gespeichert werden');
      await reloadBoard(activeBoardId);
    }
  };

  const addImage = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      toast.error('Bitte ein Bild wählen.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      toast.error('Das Bild ist größer als 1,5 MB.');
      return;
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(new Error('Bild konnte nicht gelesen werden'));
      reader.readAsDataURL(file);
    });
    try {
      const boardId = await ensureBoard();
      await loreApi.upsertCanvasNode(sagaPublicId, boardId, {
        kind: 'image',
        title: file.name,
        body: dataUrl,
        x: (160 - pan.x) / zoom,
        y: (120 - pan.y) / zoom,
        width: 240,
        height: 180,
      });
      setTool('select');
      await reloadBoard(boardId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Bild konnte nicht gelegt werden');
    }
  };

  const commitDraft = async (next: Draft) => {
    const boardId = await ensureBoard();
    if (next.kind === 'pen') {
      if (next.points.length < 2) return;
      const box = boxOf(next.points);
      const flat = next.points.flatMap((point) => [point.x - box.x, point.y - box.y]);
      await loreApi.upsertCanvasNode(sagaPublicId, boardId, {
        kind: 'stroke',
        title: '',
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
        meta: { points: flat, color: inkColor, width: penWidth, style: penStyle },
      });
    } else {
      const x = Math.min(next.start.x, next.end.x);
      const y = Math.min(next.start.y, next.end.y);
      const width = Math.max(8, Math.abs(next.end.x - next.start.x));
      const height = Math.max(8, Math.abs(next.end.y - next.start.y));
      await loreApi.upsertCanvasNode(sagaPublicId, boardId, {
        kind: next.kind,
        title: '',
        x,
        y,
        width,
        height,
        meta: {
          fill: fillColor,
          stroke: strokeColor,
          strokeWidth,
          ...(next.kind === 'polygon' ? { sides: polygonSides } : {}),
          x1: next.start.x - x,
          y1: next.start.y - y,
          x2: next.end.x - x,
          y2: next.end.y - y,
        },
      });
    }
    await reloadBoard(boardId);
  };

  const onStagePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('.lore-canva-node, .lore-canva-options')) return;
    setSelectedId(null);
    if (tool === 'text') {
      void placeText(worldPoint(event));
      return;
    }
    if (tool === 'pan') {
      event.currentTarget.setPointerCapture(event.pointerId);
      panOrigin.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y };
      setPanning(true);
      return;
    }
    if (!DRAW_TOOLS.has(tool)) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = worldPoint(event);
    if (tool === 'pen') setDraft({ kind: 'pen', points: [point] });
    else if (tool === 'shape' || tool === 'arrow') {
      setDraft({ kind: tool === 'shape' ? shapeKind : 'arrow', start: point, end: point });
    }
  };

  const onStagePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (tool === 'pan' && panOrigin.current) {
      setPan({
        x: panOrigin.current.panX + (event.clientX - panOrigin.current.x),
        y: panOrigin.current.panY + (event.clientY - panOrigin.current.y),
      });
      return;
    }
    const drag = dragRef.current;
    if (tool === 'select' && drag) {
      drag.x = drag.origX + (event.clientX - drag.startX) / zoom;
      drag.y = drag.origY + (event.clientY - drag.startY) / zoom;
      setNodes((prev) =>
        prev.map((node) => (node.id === drag.id ? { ...node, x: drag.x, y: drag.y } : node)),
      );
      return;
    }
    if (!draft) return;
    const point = worldPoint(event);
    if (draft.kind === 'pen') {
      const last = draft.points[draft.points.length - 1];
      if (last && Math.hypot(point.x - last.x, point.y - last.y) < 1.5 / zoom) return;
      setDraft({ kind: 'pen', points: [...draft.points, point] });
      return;
    }
    setDraft({ ...draft, end: point });
  };

  const onStagePointerUp = async () => {
    panOrigin.current = null;
    setPanning(false);
    const finished = draft;
    setDraft(null);
    const drag = dragRef.current;
    dragRef.current = null;
    if (finished) {
      try {
        await commitDraft(finished);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Zeichnung konnte nicht gespeichert werden');
      }
      return;
    }
    if (!drag || !activeBoardId) return;
    const node = nodes.find((row) => row.id === drag.id);
    if (!node) return;
    try {
      await saveNode({ ...node, x: drag.x, y: drag.y });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Position konnte nicht gespeichert werden');
      await reloadBoard(activeBoardId);
    }
  };

  return (
    <div className="lore-vault space-y-2" data-lorekeeper-canvas>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          className="min-h-11 max-w-[16rem]"
          onClick={() => setBoardsOpen(true)}
        >
          <Stack size={16} className="mr-1.5 shrink-0" aria-hidden />
          Meine Boards
        </Button>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => void startNewBoard()}>
          <Plus size={16} className="mr-1.5" aria-hidden />
          Neues Board
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          aria-label="Whiteboard-Einstellungen"
          onClick={() => setSettingsOpen(true)}
        >
          <GearSix size={16} className="mr-1.5" aria-hidden />
          Einstellungen
        </Button>
        <label className="flex min-h-11 items-center gap-2 rounded-lg border border-border bg-card px-3">
          <PencilSimple size={16} className="shrink-0 text-muted-foreground" aria-hidden />
          <span className="text-xs font-semibold text-muted-foreground">Name</span>
          <input
            value={boardName}
            onChange={(event) => setBoardName(event.target.value)}
            onBlur={() => void renameBoard()}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
            aria-label="Boardname"
            placeholder="Name des Boards"
            disabled={!activeBoardId}
            className="w-40 bg-transparent text-sm font-semibold text-foreground outline-none placeholder:font-normal placeholder:text-muted-foreground disabled:opacity-50"
          />
        </label>
        <div className="relative">
          <Button type="button" variant="outline" className="min-h-11" onClick={() => setExportOpen((open) => !open)}>
            <DownloadSimple size={16} className="mr-1.5" aria-hidden />
            Export
          </Button>
          {exportOpen ? (
            <div className="absolute top-12 left-0 z-20 flex min-w-32 flex-col rounded-md border border-border bg-card p-1 shadow-lg">
              {(
                [
                  ['png', 'PNG', FilePng],
                  ['jpeg', 'JPEG', FileJpg],
                  ['webp', 'WEBP', FileImage],
                  ['pdf', 'PDF', FilePdf],
                ] as const
              ).map(([format, label, Icon]) => (
                <button
                  key={format}
                  type="button"
                  className="inline-flex items-center gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-accent/10 hover:text-accent"
                  onClick={() => void exportCurrent(format)}
                >
                  <Icon size={16} aria-hidden />
                  {label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <div className="ml-auto flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-10 w-10 px-0"
            aria-label="Verkleinern"
            onClick={() => setZoom((value) => Math.max(0.4, Number((value - 0.1).toFixed(2))))}
          >
            <Minus size={16} />
          </Button>
          <span className="min-w-[3.5rem] text-center text-xs tabular-nums text-muted-foreground">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-10 w-10 px-0"
            aria-label="Vergrößern"
            onClick={() => setZoom((value) => Math.min(2, Number((value + 0.1).toFixed(2))))}
          >
            <Plus size={16} />
          </Button>
        </div>
      </div>

      <div className="lore-canva" data-lorekeeper-canvas-surface>
        <div className="lore-canva-rail" role="toolbar" aria-label="Whiteboard-Werkzeuge">
          <ToolButton label="Auswählen" active={tool === 'select'} onClick={() => setTool('select')}>
            <Cursor size={18} />
          </ToolButton>
          <ToolButton label="Verschieben" active={tool === 'pan'} onClick={() => setTool('pan')}>
            <HandGrabbing size={18} />
          </ToolButton>
          <ToolButton label="Stift" active={tool === 'pen'} onClick={() => setTool('pen')}>
            <PencilSimple size={18} />
          </ToolButton>
          <ToolButton label="Form" active={tool === 'shape'} onClick={() => setTool('shape')}>
            <span className="lore-form-mark" aria-hidden>
              <Triangle size={11} />
              <Square size={11} />
              <Circle size={11} />
            </span>
          </ToolButton>
          <ToolButton label="Pfeil" active={tool === 'arrow'} onClick={() => setTool('arrow')}>
            <ArrowUpRight size={18} />
          </ToolButton>
          <ToolButton label="Text" active={tool === 'text'} onClick={() => setTool('text')}>
            <TextT size={18} />
          </ToolButton>
          <ToolButton label="Bild" active={false} onClick={() => fileRef.current?.click()}>
            <ImageIcon size={18} />
          </ToolButton>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="sr-only"
            aria-label="Bild hinzufügen"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void addImage(file);
            }}
          />
        </div>

        <div
          ref={stageRef}
          className="lore-canva-stage"
          style={{ ['--lore-board' as string]: boardColor, ['--lore-ink' as string]: boardInk(boardColor) }}
          data-tool={tool}
          data-panning={panning ? 'true' : 'false'}
          onPointerDown={onStagePointerDown}
          onPointerMove={onStagePointerMove}
          onPointerUp={() => void onStagePointerUp()}
          onPointerCancel={() => void onStagePointerUp()}
        >
          {tool === 'pen' ? (
            <PenOptions
              color={inkColor}
              width={penWidth}
              style={penStyle}
              onColor={(value) => {
                setInkColor(value);
                const node = nodes.find((row) => row.id === selectedId);
                if (node?.kind === 'stroke') void updateSelected({ meta: { color: value } });
              }}
              onWidth={(value) => {
                setPenWidth(value);
                const node = nodes.find((row) => row.id === selectedId);
                if (node?.kind === 'stroke') void updateSelected({ meta: { width: value } });
              }}
              onStyle={(value) => {
                setPenStyle(value);
                const node = nodes.find((row) => row.id === selectedId);
                if (node?.kind === 'stroke') void updateSelected({ meta: { style: value } });
              }}
            />
          ) : null}
          {tool === 'shape' ? (
            <ShapeOptions
              kind={shapeKind}
              sides={polygonSides}
              fill={fillColor}
              stroke={strokeColor}
              strokeWidth={strokeWidth}
              onKind={(value, sides) => {
                setShapeKind(value);
                if (sides) setPolygonSides(sides);
                const node = nodes.find((row) => row.id === selectedId);
                if (node && isFilledShape(node.kind)) {
                  void updateSelected({ kind: value, meta: sides ? { sides } : undefined });
                }
              }}
              onSides={(value) => {
                setPolygonSides(value);
                setShapeKind('polygon');
                const node = nodes.find((row) => row.id === selectedId);
                if (node && isFilledShape(node.kind)) void updateSelected({ kind: 'polygon', meta: { sides: value } });
              }}
              onFill={(value) => {
                setFillColor(value);
                const node = nodes.find((row) => row.id === selectedId);
                if (node && isFilledShape(node.kind)) void updateSelected({ meta: { fill: value } });
              }}
              onStroke={(value) => {
                setStrokeColor(value);
                const node = nodes.find((row) => row.id === selectedId);
                if (node && isFilledShape(node.kind)) void updateSelected({ meta: { stroke: value } });
              }}
              onStrokeWidth={(value) => {
                setStrokeWidth(value);
                const node = nodes.find((row) => row.id === selectedId);
                if (node && isFilledShape(node.kind)) void updateSelected({ meta: { strokeWidth: value } });
              }}
            />
          ) : null}
          {tool === 'text' ? (
            <div className="lore-canva-options" role="toolbar" aria-label="Text">
              <span>Farbe</span>
              <ColorField label="Textfarbe" value={inkColor} onChange={(value) => void applyInk(value)} />
            </div>
          ) : null}
          {!activeBoardId && nodes.length === 0 ? (
            <div className="relative z-[2] flex h-full min-h-[20rem] items-center justify-center p-6">
              <VaultEmpty
                icon={SquaresFour}
                title="Leeres Whiteboard"
                hint="Stift, Formen und Bilder links. Die Hand schiebt die Fläche."
                actionLabel="Board anlegen"
                onAction={() => void ensureBoard()}
              />
            </div>
          ) : null}
          <div
            className="lore-canva-world z-[1]"
            style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
          >
            {nodes.map((node) => (
              <CanvasNodeView
                key={node.id}
                node={node}
                tool={tool}
                selected={selectedId === node.id}
                color={nodeColor(node, boardInk(boardColor))}
                editing={editingId === node.id}
                onEdit={() => setEditingId(node.id)}
                onChange={(patch) =>
                  setNodes((prev) => prev.map((row) => (row.id === node.id ? { ...row, ...patch } : row)))
                }
                onDragStart={(event) => {
                  if (tool !== 'select') return;
                  setSelectedId(node.id);
                  const chosen = nodeColor(node, inkColor);
                  setInkColor(chosen);
                  event.stopPropagation();
                  event.currentTarget.setPointerCapture(event.pointerId);
                  dragRef.current = {
                    id: node.id,
                    startX: event.clientX,
                    startY: event.clientY,
                    origX: node.x,
                    origY: node.y,
                    x: node.x,
                    y: node.y,
                  };
                }}
                onDelete={() => void removeNode(node.id)}
                onSave={() => {
                  const current = nodes.find((row) => row.id === node.id);
                  if (!current) return;
                  void saveNode(current)
                    .then(() => {
                      setEditingId(null);
                      toast.success('Karte gespeichert');
                    })
                    .catch((err) => toast.error(err instanceof Error ? err.message : 'Fehler'));
                }}
              />
            ))}
            {draft ? (
              <DraftShape
                draft={draft}
                color={draft.kind === 'pen' ? inkColor : strokeColor}
                sides={polygonSides}
                strokeWidth={draft.kind === 'pen' ? penWidth : strokeWidth}
              />
            ) : null}
          </div>
        </div>
      </div>
      <BoardLibrary
        open={boardsOpen}
        boards={boards}
        activeId={activeBoardId}
        query={boardQuery}
        previews={previews}
        onQuery={setBoardQuery}
        onOpenChange={(open) => {
          setBoardsOpen(open);
          if (!open) return;
          void Promise.all(
            boards.map(async (board) => {
              const bundle = await loreApi.getBoard(sagaPublicId, board.id);
              return [board.id, bundle.nodes] as const;
            }),
          )
            .then((rows) => setPreviews(Object.fromEntries(rows)))
            .catch(() => toast.error('Vorschauen konnten nicht geladen werden'));
        }}
        onSelect={(id) => {
          setActiveBoardId(id);
          setBoardsOpen(false);
        }}
      />
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Whiteboard</DialogTitle>
            <DialogDescription>Farbe der Fläche. Formen und Text haben ihre eigene Farbe in der Leiste.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Flächenfarbe">
            {BOARD_SWATCHES.map((swatch) => (
              <button
                key={swatch}
                type="button"
                className="size-10 rounded-md border border-border"
                style={{ background: swatch }}
                aria-label={`Fläche ${swatch}`}
                aria-pressed={boardColor === swatch}
                onClick={() => void paintBoard(swatch)}
              />
            ))}
            <label className="inline-flex items-center gap-2 text-sm text-muted-foreground">
              Eigene Farbe
              <input
                type="color"
                value={boardColor}
                aria-label="Flächenfarbe wählen"
                className="size-10 cursor-pointer border-0 bg-transparent p-0"
                onChange={(event) => void paintBoard(event.target.value)}
              />
            </label>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ToolButton({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" data-active={active ? 'true' : 'false'} aria-label={label} title={label} onClick={onClick}>
      {children}
    </button>
  );
}

function CanvasNodeView({
  node,
  tool,
  color,
  selected,
  editing,
  onEdit,
  onChange,
  onDragStart,
  onDelete,
  onSave,
}: {
  node: LoreCanvasNode;
  tool: CanvasTool;
  color: string;
  selected: boolean;
  editing: boolean;
  onEdit: () => void;
  onChange: (patch: Partial<LoreCanvasNode>) => void;
  onDragStart: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onDelete: () => void;
  onSave: () => void;
}) {
  const frame = {
    left: node.x,
    top: node.y,
    width: Math.max(node.width, node.kind === 'text' ? 160 : 8),
    height: Math.max(node.height, node.kind === 'text' ? 48 : 8),
  };
  return (
    <div
      className="lore-canva-node absolute"
      data-selected={selected ? 'true' : 'false'}
      style={{
        ...frame,
        color,
        cursor: tool === 'select' ? 'grab' : 'inherit',
        outline: selected ? '2px solid var(--primary)' : undefined,
        outlineOffset: 2,
      }}
      onPointerDown={onDragStart}
      onDoubleClick={(event) => {
        if (node.kind !== 'text') return;
        event.stopPropagation();
        onEdit();
      }}
    >
      <button
        type="button"
        className="absolute -top-2 -right-2 z-10 inline-flex size-7 items-center justify-center rounded-md border border-border bg-card text-muted-foreground hover:border-destructive hover:text-destructive"
        aria-label="Entfernen"
        title="Entfernen"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          onDelete();
        }}
      >
        <X size={14} aria-hidden />
      </button>
      {node.kind === 'text' && editing ? (
        <textarea
          autoFocus
          value={node.body || node.title}
          placeholder="Text"
          aria-label="Text"
          className="h-full w-full resize-none bg-transparent text-xl font-semibold outline-none placeholder:text-current/40"
          style={{ color }}
          onPointerDown={(event) => event.stopPropagation()}
          onChange={(event) => onChange({ title: '', body: event.target.value })}
          onBlur={onSave}
        />
      ) : node.kind === 'text' ? (
        <p className="whitespace-pre-wrap text-xl font-semibold leading-tight" style={{ color }}>
          {node.body || node.title || 'Text'}
        </p>
      ) : (
        <NodeGraphic node={node} />
      )}
    </div>
  );
}

function NodeGraphic({ node }: { node: LoreCanvasNode }) {
  if (node.kind === 'image' && node.body.startsWith('data:image/')) {
    return <img src={node.body} alt={node.title || 'Bild'} className="h-full w-full object-contain" draggable={false} />;
  }
  if (node.kind === 'stroke') {
    const points = pointsFromMeta(node.meta)
      .map((point) => `${point.x},${point.y}`)
      .join(' ');
    const width = typeof node.meta.width === 'number' ? node.meta.width : 3;
    const style = node.meta.style === 'dashed' || node.meta.style === 'marker' ? node.meta.style : 'solid';
    return (
      <svg className="h-full w-full overflow-visible" aria-hidden>
        <polyline
          points={points}
          fill="none"
          stroke="currentColor"
          strokeWidth={style === 'marker' ? Math.max(width, 14) : width}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={style === 'dashed' ? '10 8' : undefined}
          opacity={style === 'marker' ? 0.45 : 1}
        />
      </svg>
    );
  }
  if (node.kind === 'rect' || node.kind === 'ellipse' || node.kind === 'polygon') {
    const fill = typeof node.meta.fill === 'string' ? node.meta.fill : 'transparent';
    const stroke = typeof node.meta.stroke === 'string' ? node.meta.stroke : 'currentColor';
    const width = typeof node.meta.strokeWidth === 'number' ? node.meta.strokeWidth : 2;
    if (node.kind === 'polygon') {
      const sides = typeof node.meta.sides === 'number' ? node.meta.sides : 6;
      return (
        <svg className="h-full w-full overflow-visible" aria-hidden>
          <polygon points={polygonPoints(sides, node.width, node.height)} fill={fill} stroke={stroke} strokeWidth={width} />
        </svg>
      );
    }
    return (
      <div
        className="h-full w-full"
        style={{
          background: fill,
          borderRadius: node.kind === 'ellipse' ? 9999 : 8,
          border: `${width}px solid ${stroke}`,
        }}
      />
    );
  }
  if (node.kind === 'arrow') {
    const x1 = typeof node.meta.x1 === 'number' ? node.meta.x1 : 0;
    const y1 = typeof node.meta.y1 === 'number' ? node.meta.y1 : node.height / 2;
    const x2 = typeof node.meta.x2 === 'number' ? node.meta.x2 : node.width;
    const y2 = typeof node.meta.y2 === 'number' ? node.meta.y2 : node.height / 2;
    return (
      <svg className="h-full w-full overflow-visible" aria-hidden>
        <defs>
          <marker id={`arrow-${node.id}`} markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto">
            <path d="M0,0 L7,3 L0,6 Z" fill="currentColor" />
          </marker>
        </defs>
        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth={2} markerEnd={`url(#arrow-${node.id})`} />
      </svg>
    );
  }
  return (
    <>
      <p className="text-sm font-semibold">{node.title || 'Karte'}</p>
      <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">{node.body}</p>
    </>
  );
}

function DraftShape({
  draft,
  color,
  sides,
  strokeWidth,
}: {
  draft: Draft;
  color: string;
  sides: number;
  strokeWidth: number;
}) {
  if (draft.kind === 'pen') {
    const box = boxOf(draft.points);
    const points = draft.points.map((point) => `${point.x - box.x},${point.y - box.y}`).join(' ');
    return (
      <svg className="pointer-events-none absolute overflow-visible" style={{ left: box.x, top: box.y, width: box.width, height: box.height, color }} aria-hidden>
        <polyline points={points} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  const left = Math.min(draft.start.x, draft.end.x);
  const top = Math.min(draft.start.y, draft.end.y);
  const width = Math.max(8, Math.abs(draft.end.x - draft.start.x));
  const height = Math.max(8, Math.abs(draft.end.y - draft.start.y));
  if (draft.kind === 'polygon') {
    return (
      <svg className="pointer-events-none absolute overflow-visible" style={{ left, top, width, height, color }} aria-hidden>
        <polygon points={polygonPoints(sides, width, height)} fill="transparent" stroke="currentColor" strokeWidth={strokeWidth} />
      </svg>
    );
  }
  if (draft.kind === 'ellipse') {
    return <div className="pointer-events-none absolute rounded-full border-2 border-current" style={{ left, top, width, height, color }} />;
  }
  if (draft.kind === 'arrow') {
    return (
      <svg className="pointer-events-none absolute overflow-visible" style={{ left, top, width, height, color }} aria-hidden>
        <line
          x1={draft.start.x - left}
          y1={draft.start.y - top}
          x2={draft.end.x - left}
          y2={draft.end.y - top}
          stroke="currentColor"
          strokeWidth={2}
        />
      </svg>
    );
  }
  return <div className="pointer-events-none absolute rounded-md border-2 border-current" style={{ left, top, width, height, color }} />;
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [hex, setHex] = useState(value);
  useEffect(() => setHex(value.toUpperCase()), [value]);
  const commit = (raw: string) => {
    const next = raw.trim().toUpperCase();
    setHex(next.startsWith('#') ? next : `#${next}`);
    const normalized = next.startsWith('#') ? next : `#${next}`;
    if (/^#[0-9A-F]{6}$/.test(normalized)) onChange(normalized);
  };
  return (
    <label className="inline-flex items-center gap-1">
      <span>{label}</span>
      <input
        type="color"
        value={/^#[0-9A-F]{6}$/.test(value) ? value : '#0F172A'}
        aria-label={label}
        onChange={(event) => onChange(event.target.value.toUpperCase())}
      />
      <input
        type="text"
        value={hex}
        spellCheck={false}
        aria-label={`${label} Hex`}
        className="w-[5.5rem] rounded-md border border-border bg-background px-2 py-1 font-mono text-xs uppercase text-foreground"
        onChange={(event) => setHex(event.target.value.toUpperCase())}
        onBlur={(event) => commit(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit((event.target as HTMLInputElement).value);
        }}
      />
    </label>
  );
}

function Swatches({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <span className="flex items-center gap-1" role="group" aria-label="Farbfelder">
      {INK_SWATCHES.map((swatch) => (
        <button
          key={swatch}
          type="button"
          className="size-5 rounded-full border border-border"
          style={{ background: swatch, outline: value === swatch ? '2px solid var(--primary)' : undefined, outlineOffset: 1 }}
          aria-label={swatch}
          aria-pressed={value === swatch}
          onClick={() => onChange(swatch)}
        />
      ))}
    </span>
  );
}

function StrokePreview({ style, color }: { style: PenStyle; color: string }) {
  return (
    <svg width="40" height="16" aria-hidden>
      <line
        x1="2"
        y1="8"
        x2="38"
        y2="8"
        stroke={color}
        strokeWidth={style === 'marker' ? 8 : 2}
        strokeLinecap="round"
        strokeDasharray={style === 'dashed' ? '5 4' : undefined}
        opacity={style === 'marker' ? 0.45 : 1}
      />
    </svg>
  );
}

function PenOptions({
  color,
  width,
  style,
  onColor,
  onWidth,
  onStyle,
}: {
  color: string;
  width: number;
  style: PenStyle;
  onColor: (value: string) => void;
  onWidth: (value: number) => void;
  onStyle: (value: PenStyle) => void;
}) {
  const setWidth = (raw: string) => {
    const value = Number(raw);
    if (!Number.isFinite(value)) return;
    onWidth(Math.max(1, Math.min(48, Math.round(value))));
  };
  return (
    <div className="lore-canva-options" role="toolbar" aria-label="Stift">
      <span>Stift</span>
      <label className="inline-flex items-center gap-2 text-xs">
        Dicke
        <input type="range" min={1} max={32} value={width} aria-label="Strichdicke" onChange={(event) => setWidth(event.target.value)} />
        <input
          type="number"
          min={1}
          max={48}
          value={width}
          aria-label="Strichdicke in Pixel"
          className="w-14 rounded-md border border-border bg-background px-2 py-1 text-foreground"
          onChange={(event) => setWidth(event.target.value)}
        />
        px
      </label>
      <Swatches value={color} onChange={onColor} />
      <ColorField label="Farbe" value={color} onChange={onColor} />
      <span className="flex gap-1" role="group" aria-label="Stiftart">
        {(['solid', 'dashed', 'marker'] as const).map((entry) => (
          <button
            key={entry}
            type="button"
            className="lore-option-choice lore-stroke-choice"
            aria-label={entry === 'solid' ? 'Durchgezogen' : entry === 'dashed' ? 'Gestrichelt' : 'Marker'}
            title={entry === 'solid' ? 'Durchgezogen' : entry === 'dashed' ? 'Gestrichelt' : 'Marker'}
            aria-pressed={style === entry}
            onClick={() => onStyle(entry)}
          >
            <StrokePreview style={entry} color="#0F172A" />
          </button>
        ))}
      </span>
    </div>
  );
}

function ShapeOptions({
  kind,
  sides,
  fill,
  stroke,
  strokeWidth,
  onKind,
  onSides,
  onFill,
  onStroke,
  onStrokeWidth,
}: {
  kind: ShapeKind;
  sides: number;
  fill: string;
  stroke: string;
  strokeWidth: number;
  onKind: (value: ShapeKind, sides?: number) => void;
  onSides: (value: number) => void;
  onFill: (value: string) => void;
  onStroke: (value: string) => void;
  onStrokeWidth: (value: number) => void;
}) {
  const setWidth = (raw: string) => {
    const value = Number(raw);
    if (!Number.isFinite(value)) return;
    onStrokeWidth(Math.max(0, Math.min(64, Math.round(value))));
  };
  return (
    <div className="lore-canva-options" role="toolbar" aria-label="Form">
      <span className="flex gap-1" role="group" aria-label="Formart">
        <button type="button" className="lore-option-choice" aria-label="Quadrat" title="Quadrat" aria-pressed={kind === 'rect'} onClick={() => onKind('rect')}>
          <Square size={18} />
        </button>
        <button type="button" className="lore-option-choice" aria-label="Kreis" title="Kreis" aria-pressed={kind === 'ellipse'} onClick={() => onKind('ellipse')}>
          <Circle size={18} />
        </button>
        <button type="button" className="lore-option-choice" aria-label="Dreieck" title="Dreieck" aria-pressed={kind === 'polygon' && sides === 3} onClick={() => onKind('polygon', 3)}>
          <Triangle size={18} />
        </button>
        <button type="button" className="lore-option-choice" aria-label="Sechseck" title="Sechseck" aria-pressed={kind === 'polygon' && sides === 6} onClick={() => onKind('polygon', 6)}>
          <Hexagon size={18} />
        </button>
      </span>
      <label className="inline-flex items-center gap-2 text-xs">
        Ecken
        <input
          type="number"
          min={3}
          max={12}
          value={kind === 'polygon' ? sides : kind === 'rect' ? 4 : sides}
          aria-label="Anzahl der Ecken"
          className="w-14 rounded-md border border-border bg-background px-2 py-1 text-foreground"
          onChange={(event) => {
            const value = Number(event.target.value);
            if (Number.isFinite(value)) onSides(Math.max(3, Math.min(12, Math.round(value))));
          }}
        />
      </label>
      <ColorField label="Füllung" value={fill} onChange={onFill} />
      <ColorField label="Rahmen" value={stroke} onChange={onStroke} />
      <label className="inline-flex items-center gap-2 text-xs">
        Rahmen
        <input type="range" min={0} max={32} value={strokeWidth} aria-label="Rahmendicke" onChange={(event) => setWidth(event.target.value)} />
        <input
          type="number"
          min={0}
          max={64}
          value={strokeWidth}
          aria-label="Rahmendicke in Pixel"
          className="w-14 rounded-md border border-border bg-background px-2 py-1 text-foreground"
          onChange={(event) => setWidth(event.target.value)}
        />
        px
      </label>
    </div>
  );
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function jpegToPdf(jpeg: Uint8Array, width: number, height: number): Blob {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  let length = 0;
  const offsets = [0];
  const add = (value: string | Uint8Array) => {
    const bytes = typeof value === 'string' ? encoder.encode(value) : value;
    parts.push(bytes);
    length += bytes.length;
  };
  const obj = () => offsets.push(length);
  add('%PDF-1.3\n');
  obj();
  add('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  obj();
  add('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
  obj();
  add(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Contents 4 0 R /Resources << /XObject << /Im0 5 0 R >> >> >>\nendobj\n`,
  );
  const content = `q ${width} 0 0 ${height} 0 0 cm /Im0 Do Q\n`;
  obj();
  add(`4 0 obj\n<< /Length ${encoder.encode(content).length} >>\nstream\n${content}endstream\nendobj\n`);
  obj();
  add(
    `5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
  );
  add(jpeg);
  add('\nendstream\nendobj\n');
  const xref = length;
  add('xref\n0 6\n0000000000 65535 f \n');
  for (let index = 1; index <= 5; index += 1) {
    add(`${String(offsets[index]).padStart(10, '0')} 00000 n \n`);
  }
  add(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}

async function paintExportCanvas(nodes: LoreCanvasNode[], background: string): Promise<HTMLCanvasElement> {
  const images = new Map<string, HTMLImageElement>();
  await Promise.all(
    nodes
      .filter((node) => node.kind === 'image' && node.body.startsWith('data:image/'))
      .map(
        (node) =>
          new Promise<void>((resolve) => {
            const image = new Image();
            image.onload = () => {
              images.set(node.id, image);
              resolve();
            };
            image.onerror = () => resolve();
            image.src = node.body;
          }),
      ),
  );
  const pad = 48;
  const minX = nodes.length ? Math.min(...nodes.map((node) => node.x)) - pad : 0;
  const minY = nodes.length ? Math.min(...nodes.map((node) => node.y)) - pad : 0;
  const maxX = nodes.length ? Math.max(...nodes.map((node) => node.x + node.width)) + pad : 960;
  const maxY = nodes.length ? Math.max(...nodes.map((node) => node.y + node.height)) + pad : 540;
  const width = Math.max(1, Math.ceil(maxX - minX));
  const height = Math.max(1, Math.ceil(maxY - minY));
  const canvas = document.createElement('canvas');
  canvas.width = width * 2;
  canvas.height = height * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Export nicht möglich');
  ctx.scale(2, 2);
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);
  for (const node of nodes) {
    ctx.save();
    ctx.translate(node.x - minX, node.y - minY);
    const fill = typeof node.meta.fill === 'string' ? node.meta.fill : '#06B6D4';
    const stroke = typeof node.meta.stroke === 'string' ? node.meta.stroke : nodeColor(node, '#0F172A');
    const line = typeof node.meta.strokeWidth === 'number' ? node.meta.strokeWidth : 2;
    if (node.kind === 'rect' || node.kind === 'ellipse') {
      ctx.fillStyle = fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = line;
      ctx.beginPath();
      if (node.kind === 'ellipse') ctx.ellipse(node.width / 2, node.height / 2, node.width / 2, node.height / 2, 0, 0, Math.PI * 2);
      else ctx.roundRect(0, 0, node.width, node.height, 8);
      ctx.fill();
      if (line > 0) ctx.stroke();
    } else if (node.kind === 'polygon') {
      const sides = typeof node.meta.sides === 'number' ? node.meta.sides : 6;
      const pairs = polygonPoints(sides, node.width, node.height).split(' ');
      ctx.fillStyle = fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = line;
      ctx.beginPath();
      pairs.forEach((pair, index) => {
        const [x, y] = pair.split(',').map(Number);
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.fill();
      if (line > 0) ctx.stroke();
    } else if (node.kind === 'stroke') {
      const points = pointsFromMeta(node.meta);
      const pen = typeof node.meta.width === 'number' ? node.meta.width : 3;
      ctx.strokeStyle = nodeColor(node, '#0F172A');
      ctx.lineWidth = node.meta.style === 'marker' ? Math.max(pen, 14) : pen;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalAlpha = node.meta.style === 'marker' ? 0.45 : 1;
      ctx.setLineDash(node.meta.style === 'dashed' ? [10, 8] : []);
      ctx.beginPath();
      points.forEach((point, index) => (index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y)));
      ctx.stroke();
    } else if (node.kind === 'arrow') {
      const x1 = typeof node.meta.x1 === 'number' ? node.meta.x1 : 0;
      const y1 = typeof node.meta.y1 === 'number' ? node.meta.y1 : node.height / 2;
      const x2 = typeof node.meta.x2 === 'number' ? node.meta.x2 : node.width;
      const y2 = typeof node.meta.y2 === 'number' ? node.meta.y2 : node.height / 2;
      ctx.strokeStyle = nodeColor(node, '#0F172A');
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    } else if (node.kind === 'image') {
      const image = images.get(node.id);
      if (image) ctx.drawImage(image, 0, 0, node.width, node.height);
    } else {
      ctx.fillStyle = nodeColor(node, '#0F172A');
      ctx.font = '700 20px sans-serif';
      ctx.fillText(node.body || node.title || '', 0, 24);
    }
    ctx.restore();
  }
  return canvas;
}

async function downloadBoard(
  format: 'png' | 'jpeg' | 'webp' | 'pdf',
  nodes: LoreCanvasNode[],
  background: string,
  title: string,
) {
  const canvas = await paintExportCanvas(nodes, background);
  const safe = title.replace(/[^\w\-äöüÄÖÜß ]+/g, '').trim() || 'Whiteboard';
  if (format === 'pdf') {
    const jpeg = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('JPEG fehlgeschlagen'))), 'image/jpeg', 0.92);
    });
    downloadBlob(jpegToPdf(new Uint8Array(await jpeg.arrayBuffer()), canvas.width, canvas.height), `${safe}.pdf`);
    return;
  }
  const mime = format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((file) => (file ? resolve(file) : reject(new Error('Export fehlgeschlagen'))), mime, 0.92);
  });
  downloadBlob(blob, `${safe}.${format === 'jpeg' ? 'jpg' : format}`);
}

function formatWhen(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
}

function BoardThumb({ color, nodes }: { color: string; nodes: LoreCanvasNode[] | undefined }) {
  const bounds = (nodes ?? []).reduce(
    (box, node) => ({
      minX: Math.min(box.minX, node.x),
      minY: Math.min(box.minY, node.y),
      maxX: Math.max(box.maxX, node.x + node.width),
      maxY: Math.max(box.maxY, node.y + node.height),
    }),
    { minX: 0, minY: 0, maxX: 320, maxY: 180 },
  );
  const spanX = Math.max(40, bounds.maxX - bounds.minX);
  const spanY = Math.max(40, bounds.maxY - bounds.minY);
  return (
    <div className="relative h-24 w-full overflow-hidden rounded-md border border-border" style={{ background: color }}>
      {(nodes ?? []).slice(0, 24).map((node) => (
        <span
          key={node.id}
          className="absolute rounded-sm"
          style={{
            left: `${((node.x - bounds.minX) / spanX) * 100}%`,
            top: `${((node.y - bounds.minY) / spanY) * 100}%`,
            width: `${Math.max(4, (node.width / spanX) * 100)}%`,
            height: `${Math.max(4, (node.height / spanY) * 100)}%`,
            background: node.kind === 'text' ? 'transparent' : nodeColor(node, '#0F172A'),
            border: node.kind === 'text' ? '0' : '1px solid currentColor',
            color: nodeColor(node, '#0F172A'),
            opacity: 0.85,
          }}
        />
      ))}
    </div>
  );
}

function BoardLibrary({
  open,
  boards,
  activeId,
  query,
  previews,
  onQuery,
  onOpenChange,
  onSelect,
}: {
  open: boolean;
  boards: LoreCanvasBoard[];
  activeId: string | null;
  query: string;
  previews: Record<string, LoreCanvasNode[]>;
  onQuery: (value: string) => void;
  onOpenChange: (open: boolean) => void;
  onSelect: (id: string) => void;
}) {
  const [view, setView] = useState<'table' | 'cards'>('table');
  const [sort, setSort] = useState<{ key: BoardSort; dir: 'asc' | 'desc' }>({ key: 'updated', dir: 'desc' });
  const [dateField, setDateField] = useState<'updated' | 'created'>('updated');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const needle = query.trim().toLowerCase();
  const rows = boards
    .filter((board) => !needle || board.title.toLowerCase().includes(needle))
    .filter((board) => {
      const day = (dateField === 'created' ? board.createdAt : board.updatedAt).slice(0, 10);
      if (dateFrom && day < dateFrom) return false;
      if (dateTo && day > dateTo) return false;
      return true;
    })
    .slice()
    .sort((a, b) => {
      const factor = sort.dir === 'asc' ? 1 : -1;
      if (sort.key === 'name') return a.title.localeCompare(b.title, 'de') * factor;
      if (sort.key === 'created') return a.createdAt.localeCompare(b.createdAt) * factor;
      return a.updatedAt.localeCompare(b.updatedAt) * factor;
    });
  const toggleSort = (key: BoardSort) => {
    setSort((current) =>
      current.key === key ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'name' ? 'asc' : 'desc' },
    );
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Meine Boards</DialogTitle>
          <DialogDescription>Wähle ein Board.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
        <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <label className="lore-field min-w-0">
            <span>Suche</span>
            <Input
              value={query}
              onChange={(event) => onQuery(event.target.value)}
              placeholder="Board suchen"
              aria-label="Boards filtern"
              className="min-h-11"
            />
          </label>
          <div className="lore-field">
            <span>Ansicht</span>
          <div className="flex gap-1" role="group" aria-label="Darstellung">
            <button
              type="button"
              className="lore-vault-item lore-view-toggle"
              data-active={view === 'table' ? 'true' : 'false'}
              aria-pressed={view === 'table'}
              aria-label="Tabelle"
              onClick={() => setView('table')}
            >
              <TableIcon size={20} aria-hidden />
            </button>
            <button
              type="button"
              className="lore-vault-item lore-view-toggle"
              data-active={view === 'cards' ? 'true' : 'false'}
              aria-pressed={view === 'cards'}
              aria-label="Karten"
              onClick={() => setView('cards')}
            >
              <SquaresFour size={20} aria-hidden />
            </button>
          </div>
          </div>
        </div>
        <div className="grid items-end gap-3 sm:grid-cols-3">
          <label className="lore-field min-w-0">
            <span>Datum</span>
            <select
              value={dateField}
              aria-label="Datum filtern nach"
              onChange={(event) => setDateField(event.target.value as 'updated' | 'created')}
            >
              <option value="updated">Bearbeitet</option>
              <option value="created">Erstellt</option>
            </select>
          </label>
          <label className="lore-field min-w-0">
            <span>Von</span>
            <input
              type="date"
              value={dateFrom}
              aria-label="Datum von"
              className="min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground"
              style={{ colorScheme: 'dark' }}
              onChange={(event) => setDateFrom(event.target.value)}
            />
          </label>
          <label className="lore-field min-w-0">
            <span>Bis</span>
            <input
              type="date"
              value={dateTo}
              aria-label="Datum bis"
              className="min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground"
              style={{ colorScheme: 'dark' }}
              onChange={(event) => setDateTo(event.target.value)}
            />
          </label>
        </div>
        </div>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Keine Boards für diesen Filter.</p>
        ) : view === 'cards' ? (
          <ul className="grid max-h-[60vh] gap-3 overflow-y-auto sm:grid-cols-2">
            {rows.map((board) => (
              <li key={board.id}>
                <button
                  type="button"
                  className="flex w-full flex-col gap-2 rounded-lg border border-border bg-card p-3 text-left hover:border-accent"
                  data-active={board.id === activeId ? 'true' : 'false'}
                  onClick={() => onSelect(board.id)}
                >
                  <BoardThumb color={readBoardColor(board)} nodes={previews[board.id]} />
                  <span className="font-semibold">{board.title}</span>
                  <span className="text-xs text-muted-foreground">Erstellt {formatWhen(board.createdAt)}</span>
                  <span className="text-xs text-muted-foreground">Bearbeitet {formatWhen(board.updatedAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="max-h-[60vh] overflow-auto rounded-lg border border-border">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="px-3 py-2 font-semibold">Vorschau</th>
                  <SortHeader label="Name" active={sort.key === 'name'} dir={sort.dir} onClick={() => toggleSort('name')} />
                  <SortHeader label="Erstellt" active={sort.key === 'created'} dir={sort.dir} onClick={() => toggleSort('created')} />
                  <SortHeader label="Bearbeitet" active={sort.key === 'updated'} dir={sort.dir} onClick={() => toggleSort('updated')} />
                </tr>
              </thead>
              <tbody>
                {rows.map((board) => (
                  <tr
                    key={board.id}
                    className="cursor-pointer border-b border-border last:border-b-0 hover:bg-accent/10"
                    data-active={board.id === activeId ? 'true' : 'false'}
                    onClick={() => onSelect(board.id)}
                  >
                    <td className="w-28 px-3 py-2">
                      <BoardThumb color={readBoardColor(board)} nodes={previews[board.id]} />
                    </td>
                    <td className="px-3 py-2 font-semibold">{board.title}</td>
                    <td className="px-3 py-2 text-muted-foreground">{formatWhen(board.createdAt)}</td>
                    <td className="px-3 py-2 text-muted-foreground">{formatWhen(board.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function SortHeader({
  label,
  active,
  dir,
  onClick,
}: {
  label: string;
  active: boolean;
  dir: 'asc' | 'desc';
  onClick: () => void;
}) {
  return (
    <th className="px-3 py-2 font-semibold">
      <button type="button" className="inline-flex items-center gap-1 hover:text-accent" onClick={onClick}>
        {label}
        {active ? (dir === 'asc' ? <CaretUp size={12} aria-hidden /> : <CaretDown size={12} aria-hidden />) : null}
      </button>
    </th>
  );
}
