/**
 * LoreCanvasPane — modular whiteboard Canvas (< 430 LOC).
 * Location: src/app/lorekeeper/workspace/LoreCanvasPane.tsx
 */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Copy, PencilSimple, SquaresFour, Trash } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { Button } from '../../../shared/ui/button';
import { Badge } from '../../../shared/ui/badge';
import type { LoreCanvasBoard, LoreCanvasEdge, LoreCanvasNode, LoreMentionCandidate } from '../../../domains/lorekeeper';
import * as loreApi from '../../../infrastructure/lorekeeper/lorekeeper-service';
import { useAuth } from '../../../lib/auth-context';
import { useLocale } from '../../../lib/i18n';
import { VaultEmpty } from './lore-visual';
import { LoreCanvasToolbar } from './LoreCanvasToolbar';
import { LoreCanvasNodeCard } from './LoreCanvasNodeCard';
import { LoreCanvasEntityModal } from './LoreCanvasEntityModal';
import { LoreCanvasBoardModal, LoreCanvasSvgLayer, LoreCanvasTopBar } from './LoreCanvasBoardChrome';
import {
  MAX_DRAW_POINTS,
  STICKY_COLORS,
  STROKE_COLORS,
  autoNodePosition,
  cloneSnapshot,
  getNodeMinSize,
  parseDrawingPoints,
  toDbCanvasNodeKind,
  visualNodeKind,
  type CanvasPoint,
  type CanvasSnapshot,
  type CanvasTool,
} from './lore-canvas-types';

const MAX_UNDO = 30;

export function LoreCanvasPane({
  sagaPublicId,
  isGm = false,
}: {
  sagaPublicId: string;
  isGm?: boolean;
}) {
  const { user } = useAuth();
  const { t } = useLocale();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [boards, setBoards] = useState<LoreCanvasBoard[]>([]);
  const [activeBoardId, setActiveBoardId] = useState<string | null>(null);
  const [nodes, setNodes] = useState<LoreCanvasNode[]>([]);
  const [edges, setEdges] = useState<LoreCanvasEdge[]>([]);
  const [tool, setTool] = useState<CanvasTool>('select');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [showGrid, setShowGrid] = useState(true);
  const [panning, setPanning] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [connectFromId, setConnectFromId] = useState<string | null>(null);
  const [strokeColor, setStrokeColor] = useState<string>(STROKE_COLORS[0].hex);
  const [draftStroke, setDraftStroke] = useState<CanvasPoint[]>([]);
  const [history, setHistory] = useState<{ undo: CanvasSnapshot[]; redo: CanvasSnapshot[] }>({ undo: [], redo: [] });
  const [entityModalOpen, setEntityModalOpen] = useState(false);
  const [boardModal, setBoardModal] = useState<'create' | 'rename' | 'delete' | null>(null);
  const [boardTitleInput, setBoardTitleInput] = useState('');

  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const edgesRef = useRef(edges);
  edgesRef.current = edges;
  const historyRef = useRef(history);
  historyRef.current = history;
  const syncGenRef = useRef(0);
  const boardSeqRef = useRef(0);
  const syncQueueRef = useRef<Promise<void>>(Promise.resolve());
  const skipNextBoardResetRef = useRef<string | null>(null);
  const panOrigin = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const dragRef = useRef<{ id: string; startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null);
  const resizeRef = useRef<{ id: string; startX: number; startY: number; origW: number; origH: number; moved: boolean } | null>(null);
  const drawRef = useRef<CanvasPoint[]>([]);

  const pushHistory = useCallback(() => {
    const next = {
      undo: [...historyRef.current.undo.slice(-(MAX_UNDO - 1)), cloneSnapshot(nodesRef.current, edgesRef.current)],
      redo: [],
    };
    historyRef.current = next;
    setHistory(next);
  }, []);

  const reloadBoards = useCallback(async () => {
    const rows = await loreApi.listBoards(sagaPublicId);
    setBoards(rows);
    setActiveBoardId((cur) => (cur && rows.some((b) => b.id === cur) ? cur : (rows[0]?.id ?? null)));
  }, [sagaPublicId]);

  const reloadBoard = useCallback(async (boardId: string) => {
    const seq = ++boardSeqRef.current;
    const bundle = await loreApi.getBoard(sagaPublicId, boardId);
    if (seq !== boardSeqRef.current) return;
    setNodes(bundle.nodes);
    setEdges(bundle.edges);
  }, [sagaPublicId]);

  useEffect(() => {
    let cancelled = false;
    void loreApi.listBoards(sagaPublicId)
      .then((rows) => {
        if (cancelled) return;
        setBoards(rows);
        setActiveBoardId((cur) => (cur && rows.some((b) => b.id === cur) ? cur : (rows[0]?.id ?? null)));
      })
      .catch((err) => {
        if (!cancelled) toast.error(err instanceof Error ? err.message : t('workspace.lore.canvas.loadError'));
      });
    return () => { cancelled = true; };
  }, [sagaPublicId, t]);

  useEffect(() => {
    if (!activeBoardId) { setNodes([]); setEdges([]); return; }
    if (skipNextBoardResetRef.current === activeBoardId) {
      skipNextBoardResetRef.current = null;
      return;
    }
    const cleared = { undo: [], redo: [] };
    historyRef.current = cleared;
    setHistory(cleared);
    setSelectedId(null);
    setEditingId(null);
    setConnectFromId(null);
    void reloadBoard(activeBoardId).catch((err) =>
      toast.error(err instanceof Error ? err.message : t('workspace.lore.canvas.boardLoadError')),
    );
  }, [activeBoardId, reloadBoard, t]);

  useEffect(() => {
    dragRef.current = null;
    resizeRef.current = null;
    panOrigin.current = null;
    drawRef.current = [];
    setDraftStroke([]);
    setPanning(false);
  }, [tool, activeBoardId]);

  const activeBoard = useMemo(() => boards.find((b) => b.id === activeBoardId) ?? null, [boards, activeBoardId]);
  const canEditBoard = !activeBoard || isGm || activeBoard.ownerUserId === user?.id;
  const selectedNode = useMemo(() => nodes.find((n) => n.id === selectedId) ?? null, [nodes, selectedId]);
  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const cardNodes = useMemo(() => nodes.filter((n) => visualNodeKind(n) !== 'drawing'), [nodes]);
  const drawingNodes = useMemo(() => nodes.filter((n) => visualNodeKind(n) === 'drawing'), [nodes]);

  const ensureBoard = useCallback(async (): Promise<string> => {
    if (activeBoardId) return activeBoardId;
    const board = await loreApi.createBoard(sagaPublicId, {
      title: t('workspace.lore.canvas.defaultBoardTitle'),
      visibility: 'private',
    });
    skipNextBoardResetRef.current = board.id;
    setActiveBoardId(board.id);
    setBoards((prev) => [board, ...prev]);
    return board.id;
  }, [activeBoardId, sagaPublicId, t]);

  const persistNode = useCallback(async (boardId: string, node: LoreCanvasNode) => {
    await loreApi.upsertCanvasNode(sagaPublicId, boardId, {
      id: node.id,
      kind: toDbCanvasNodeKind(node.kind),
      refId: node.refId,
      title: node.title,
      body: node.body,
      x: Math.round(node.x),
      y: Math.round(node.y),
      width: Math.round(node.width),
      height: Math.round(node.height),
      meta: node.meta,
    });
  }, [sagaPublicId]);

  const addNode = useCallback(async (kind: 'text' | 'sticky' | 'frame') => {
    try {
      const boardId = await ensureBoard();
      const pos = autoNodePosition(nodesRef.current.length, pan, zoom);
      pushHistory();
      const item = await loreApi.upsertCanvasNode(sagaPublicId, boardId, {
        kind: toDbCanvasNodeKind(kind),
        title: kind === 'sticky' ? t('workspace.lore.canvas.stickyDefaultTitle') : kind === 'frame' ? t('workspace.lore.canvas.frameDefaultTitle') : t('workspace.lore.canvas.cardDefaultTitle'),
        body: kind === 'sticky' ? t('workspace.lore.canvas.stickyDefaultBody') : kind === 'frame' ? '' : t('workspace.lore.canvas.cardDefaultBody'),
        x: pos.x,
        y: pos.y,
        width: kind === 'frame' ? 340 : 200,
        height: kind === 'frame' ? 220 : kind === 'sticky' ? 140 : 108,
        meta: kind === 'sticky' || kind === 'frame' ? { nodeType: kind, color: 'gold' } : { nodeType: kind },
      });
      setSelectedId(item.id);
      setTool('select');
      await reloadBoard(boardId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('workspace.lore.common.error'));
    }
  }, [ensureBoard, pan, pushHistory, reloadBoard, sagaPublicId, t, zoom]);

  const addEntityCard = useCallback(async (candidate: LoreMentionCandidate) => {
    try {
      const boardId = await ensureBoard();
      const pos = autoNodePosition(nodesRef.current.length, pan, zoom);
      pushHistory();
      const item = await loreApi.upsertCanvasNode(sagaPublicId, boardId, {
        kind: toDbCanvasNodeKind(candidate.kind),
        refId: candidate.id,
        title: candidate.label,
        body: candidate.subtitle ?? '',
        x: pos.x,
        y: pos.y,
        width: 210,
        height: 98,
        meta: { entityKind: candidate.kind, nodeType: candidate.kind },
      });
      setSelectedId(item.id);
      setTool('select');
      await reloadBoard(boardId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('workspace.lore.common.error'));
    }
  }, [ensureBoard, pan, pushHistory, reloadBoard, sagaPublicId, t, zoom]);

  const deleteNode = useCallback(async (nodeId: string) => {
    if (!activeBoardId || !canEditBoard) return;
    pushHistory();
    try {
      await loreApi.deleteCanvasNode(sagaPublicId, activeBoardId, nodeId);
      setSelectedId(null);
      setEditingId(null);
      toast.success(t('workspace.lore.canvas.cardDeleted'));
      await reloadBoard(activeBoardId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('workspace.lore.common.error'));
    }
  }, [activeBoardId, canEditBoard, pushHistory, reloadBoard, sagaPublicId, t]);

  const duplicateSelected = async () => {
    if (!selectedNode || !activeBoardId || !canEditBoard) return;
    pushHistory();
    try {
      const isDrawing = visualNodeKind(selectedNode) === 'drawing';
      const nextMeta = isDrawing
        ? { ...selectedNode.meta, points: parseDrawingPoints(selectedNode.meta).map((p) => ({ x: p.x + 28, y: p.y + 28 })) }
        : { ...selectedNode.meta };
      const copy = await loreApi.upsertCanvasNode(sagaPublicId, activeBoardId, {
        kind: toDbCanvasNodeKind(selectedNode.kind),
        refId: selectedNode.refId,
        title: selectedNode.title,
        body: selectedNode.body,
        x: selectedNode.x + 28,
        y: selectedNode.y + 28,
        width: selectedNode.width,
        height: selectedNode.height,
        meta: nextMeta,
      });
      setSelectedId(copy.id);
      await reloadBoard(activeBoardId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('workspace.lore.common.error'));
    }
  };

  const updateSelectedColor = async (colorId: string) => {
    if (!selectedNode || !activeBoardId || !canEditBoard) return;
    pushHistory();
    const updated: LoreCanvasNode = { ...selectedNode, meta: { ...selectedNode.meta, color: colorId } };
    setNodes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    try { await persistNode(activeBoardId, updated); } catch (err) {
      toast.error(err instanceof Error ? err.message : t('workspace.lore.common.error'));
      await reloadBoard(activeBoardId);
    }
  };

  const handleConnectClick = async (targetId: string) => {
    if (!activeBoardId || !canEditBoard) return;
    if (!connectFromId) { setConnectFromId(targetId); return; }
    if (connectFromId === targetId) { setConnectFromId(null); return; }
    pushHistory();
    try {
      await loreApi.createCanvasEdge(sagaPublicId, activeBoardId, { fromNodeId: connectFromId, toNodeId: targetId, label: '' });
      toast.success(t('workspace.lore.canvas.edgeCreated'));
      setConnectFromId(null);
      await reloadBoard(activeBoardId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('workspace.lore.common.error'));
    }
  };

  const deleteEdge = async (edgeId: string) => {
    if (!activeBoardId || !canEditBoard) return;
    pushHistory();
    try {
      await loreApi.deleteCanvasEdge(sagaPublicId, activeBoardId, edgeId);
      toast.success(t('workspace.lore.canvas.edgeDeleted'));
      await reloadBoard(activeBoardId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('workspace.lore.common.error'));
    }
  };

  const syncSnapshot = useCallback((target: CanvasSnapshot) => {
    if (!activeBoardId) return;
    const boardId = activeBoardId;
    const gen = ++syncGenRef.current;
    syncQueueRef.current = syncQueueRef.current.then(async () => {
      if (gen !== syncGenRef.current) return;
      try {
        const serverBundle = await loreApi.getBoard(sagaPublicId, boardId);
        if (gen !== syncGenRef.current) return;
        const curNodes = serverBundle.nodes;
        const curEdges = serverBundle.edges;
        const targetNodeIds = new Set(target.nodes.map((n) => n.id));
        const targetEdgeIds = new Set(target.edges.map((e) => e.id));
        const curEdgeIds = new Set(curEdges.map((e) => e.id));
        for (const e of curEdges) {
          if (!targetEdgeIds.has(e.id)) await loreApi.deleteCanvasEdge(sagaPublicId, boardId, e.id);
        }
        for (const n of curNodes) {
          if (!targetNodeIds.has(n.id)) await loreApi.deleteCanvasNode(sagaPublicId, boardId, n.id);
        }
        for (const n of target.nodes) {
          await persistNode(boardId, n);
        }
        for (const e of target.edges) {
          if (!curEdgeIds.has(e.id)) {
            await loreApi.createCanvasEdge(sagaPublicId, boardId, {
              id: e.id,
              fromNodeId: e.fromNodeId,
              toNodeId: e.toNodeId,
              label: e.label,
            });
          }
        }
        if (gen === syncGenRef.current) await reloadBoard(boardId);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t('workspace.lore.common.error'));
        if (gen === syncGenRef.current) await reloadBoard(boardId).catch(() => {});
      }
    });
  }, [activeBoardId, persistNode, reloadBoard, sagaPublicId, t]);

  const undo = useCallback(() => {
    const prevUndo = historyRef.current.undo;
    if (prevUndo.length === 0) return;
    const snap = prevUndo[prevUndo.length - 1];
    const current = cloneSnapshot(nodesRef.current, edgesRef.current);
    const nextHistory = { undo: prevUndo.slice(0, -1), redo: [...historyRef.current.redo, current] };
    historyRef.current = nextHistory;
    setHistory(nextHistory);
    nodesRef.current = snap.nodes;
    edgesRef.current = snap.edges;
    setNodes(snap.nodes);
    setEdges(snap.edges);
    void syncSnapshot(snap);
  }, [syncSnapshot]);

  const redo = useCallback(() => {
    const prevRedo = historyRef.current.redo;
    if (prevRedo.length === 0) return;
    const snap = prevRedo[prevRedo.length - 1];
    const current = cloneSnapshot(nodesRef.current, edgesRef.current);
    const nextHistory = { undo: [...historyRef.current.undo, current], redo: prevRedo.slice(0, -1) };
    historyRef.current = nextHistory;
    setHistory(nextHistory);
    nodesRef.current = snap.nodes;
    edgesRef.current = snap.edges;
    setNodes(snap.nodes);
    setEdges(snap.edges);
    void syncSnapshot(snap);
  }, [syncSnapshot]);

  const fitView = () => {
    if (nodes.length === 0 || !stageRef.current) { setZoom(1); setPan({ x: 0, y: 0 }); return; }
    const rect = stageRef.current.getBoundingClientRect();
    if (rect.width < 120 || rect.height < 120) return;
    const minX = Math.min(...nodes.map((n) => n.x));
    const minY = Math.min(...nodes.map((n) => n.y));
    const maxX = Math.max(...nodes.map((n) => n.x + Math.max(n.width, getNodeMinSize(visualNodeKind(n)).minW)));
    const maxY = Math.max(...nodes.map((n) => n.y + Math.max(n.height, getNodeMinSize(visualNodeKind(n)).minH)));
    const nextZoom = Math.max(0.4, Math.min(1.5, Number(Math.min((rect.width - 80) / Math.max(maxX - minX, 200), (rect.height - 80) / Math.max(maxY - minY, 160)).toFixed(2))));
    setZoom(nextZoom);
    setPan({ x: Math.round(40 - minX * nextZoom), y: Math.round(40 - minY * nextZoom) });
  };

  const handleSelectTool = useCallback((next: CanvasTool) => {
    if (next !== 'connect') setConnectFromId(null);
    if (!canEditBoard && next !== 'select' && next !== 'pan') return;
    if (next === 'text') { void addNode('text'); return; }
    if (next === 'sticky') { void addNode('sticky'); return; }
    if (next === 'frame') { void addNode('frame'); return; }
    if (next === 'entity') { setEntityModalOpen(true); return; }
    setTool(next);
  }, [addNode, canEditBoard]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable || target.closest('[role="dialog"],[role="combobox"],[role="listbox"]'))) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo(); else undo();
        return;
      }
      if (e.key === 'Escape') { setConnectFromId(null); setEditingId(null); setSelectedId(null); setTool('select'); return; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId && !editingId) { e.preventDefault(); void deleteNode(selectedId); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'v') handleSelectTool('select');
      else if (k === 'h') handleSelectTool('pan');
      else if (k === 't') handleSelectTool('text');
      else if (k === 's') handleSelectTool('sticky');
      else if (k === 'c') handleSelectTool('connect');
      else if (k === 'f') handleSelectTool('frame');
      else if (k === 'p') handleSelectTool('draw');
      else if (k === 'l') handleSelectTool('entity');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deleteNode, editingId, handleSelectTool, redo, selectedId, undo]);

  const stageToWorld = (clientX: number, clientY: number): CanvasPoint => {
    const rect = stageRef.current?.getBoundingClientRect();
    return rect ? { x: (clientX - rect.left - pan.x) / zoom, y: (clientY - rect.top - pan.y) / zoom } : { x: 0, y: 0 };
  };

  const onStagePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if (tool === 'pan') {
      try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* ignore */ }
      panOrigin.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
      setPanning(true);
      return;
    }
    if (tool === 'draw' && canEditBoard) {
      try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* ignore */ }
      const pt = stageToWorld(e.clientX, e.clientY);
      drawRef.current = [pt];
      setDraftStroke([pt]);
      return;
    }
    setSelectedId(null);
    setEditingId(null);
  };

  const onStagePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (tool === 'pan' && panOrigin.current) {
      setPan({ x: panOrigin.current.panX + (e.clientX - panOrigin.current.x), y: panOrigin.current.panY + (e.clientY - panOrigin.current.y) });
      return;
    }
    if (tool === 'draw' && drawRef.current.length > 0 && drawRef.current.length < MAX_DRAW_POINTS) {
      const pt = stageToWorld(e.clientX, e.clientY);
      const last = drawRef.current[drawRef.current.length - 1];
      if (Math.hypot(pt.x - last.x, pt.y - last.y) >= 3) {
        drawRef.current.push(pt);
        setDraftStroke(drawRef.current.slice());
      }
      return;
    }
    const resize = resizeRef.current;
    if (resize) {
      const dx = (e.clientX - resize.startX) / zoom;
      const dy = (e.clientY - resize.startY) / zoom;
      if (Math.hypot(dx, dy) > 3) resize.moved = true;
      setNodes((prev) => prev.map((n) => {
        if (n.id !== resize.id) return n;
        const { minW, minH } = getNodeMinSize(visualNodeKind(n));
        return { ...n, width: Math.max(minW, resize.origW + dx), height: Math.max(minH, resize.origH + dy) };
      }));
      return;
    }
    const drag = dragRef.current;
    if (tool === 'select' && drag) {
      const dx = (e.clientX - drag.startX) / zoom;
      const dy = (e.clientY - drag.startY) / zoom;
      if (Math.hypot(dx, dy) > 3) drag.moved = true;
      setNodes((prev) => prev.map((n) => (n.id === drag.id ? { ...n, x: drag.origX + dx, y: drag.origY + dy } : n)));
    }
  };

  const onStagePointerCancel = () => {
    panOrigin.current = null;
    dragRef.current = null;
    resizeRef.current = null;
    drawRef.current = [];
    setDraftStroke([]);
    setPanning(false);
    if (activeBoardId) void reloadBoard(activeBoardId).catch(() => {});
  };

  const onStagePointerUp = async () => {
    panOrigin.current = null;
    setPanning(false);
    if (drawRef.current.length >= 2) {
      const points = drawRef.current;
      drawRef.current = [];
      setDraftStroke([]);
      try {
        const boardId = await ensureBoard();
        const xs = points.map((p) => p.x);
        const ys = points.map((p) => p.y);
        pushHistory();
        await loreApi.upsertCanvasNode(sagaPublicId, boardId, {
          kind: toDbCanvasNodeKind('drawing'),
          title: t('workspace.lore.canvas.drawingLabel'),
          x: Math.round(Math.min(...xs)),
          y: Math.round(Math.min(...ys)),
          width: Math.max(40, Math.round(Math.max(...xs) - Math.min(...xs))),
          height: Math.max(40, Math.round(Math.max(...ys) - Math.min(...ys))),
          meta: { nodeType: 'drawing', points, strokeColor, strokeWidth: 2.5 },
        });
        await reloadBoard(boardId);
      } catch (err) { toast.error(err instanceof Error ? err.message : t('workspace.lore.common.error')); }
      return;
    }
    drawRef.current = [];
    setDraftStroke([]);
    const active = dragRef.current ?? resizeRef.current;
    dragRef.current = null;
    resizeRef.current = null;
    if (!active || !active.moved || !activeBoardId) return;
    const node = nodesRef.current.find((n) => n.id === active.id);
    if (!node) return;
    try { await persistNode(activeBoardId, node); } catch (err) {
      toast.error(err instanceof Error ? err.message : t('workspace.lore.common.error'));
      await reloadBoard(activeBoardId);
    }
  };

  const submitBoardModal = async () => {
    const clean = boardTitleInput.trim();
    try {
      if (boardModal === 'create' && clean) {
        const b = await loreApi.createBoard(sagaPublicId, { title: clean, visibility: 'private' });
        setActiveBoardId(b.id);
        toast.success(t('workspace.lore.canvas.boardCreated'));
      } else if (boardModal === 'rename' && activeBoardId && clean) {
        await loreApi.updateBoard(sagaPublicId, activeBoardId, { title: clean });
        toast.success(t('workspace.lore.canvas.boardRenamed'));
      } else if (boardModal === 'delete' && activeBoardId) {
        await loreApi.updateBoard(sagaPublicId, activeBoardId, { archived: true });
        setActiveBoardId(null);
        toast.success(t('workspace.lore.canvas.boardDeleted'));
      }
      setBoardModal(null);
      await reloadBoards();
    } catch (err) { toast.error(err instanceof Error ? err.message : t('workspace.lore.common.error')); }
  };

  return (
    <div className="lore-vault space-y-2.5" data-lorekeeper-canvas>
      <LoreCanvasTopBar boards={boards} activeBoardId={activeBoardId} activeBoard={activeBoard} canEditBoard={canEditBoard} canUndo={history.undo.length > 0 && canEditBoard} canRedo={history.redo.length > 0 && canEditBoard} showGrid={showGrid} zoom={zoom} onChangeBoard={setActiveBoardId} onOpenBoardModal={(m) => { if (m === 'create') setBoardTitleInput(''); if (m === 'rename' && activeBoard) setBoardTitleInput(activeBoard.title); setBoardModal(m); }} onUndo={undo} onRedo={redo} onToggleGrid={() => setShowGrid((g) => !g)} onZoomChange={setZoom} onFitView={fitView} />

      {tool === 'connect' ? (
        <div className="flex items-center justify-between gap-2 rounded-md border border-primary/40 bg-primary/10 px-3 py-2 text-xs">
          <span>{t('workspace.lore.canvas.connectHint')}</span>
          <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={() => { setConnectFromId(null); setTool('select'); }}>{t('workspace.lore.canvas.connectCancel')}</Button>
        </div>
      ) : null}

      {tool === 'draw' ? (
        <div className="flex flex-wrap items-center gap-1 rounded-md border border-border bg-card px-3 py-1 text-xs">
          <span className="mr-1">{t('workspace.lore.canvas.colorLabel')}</span>
          {STROKE_COLORS.map((sc) => (
            <button key={sc.id} type="button" className="flex min-h-11 min-w-11 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={sc.id} aria-pressed={strokeColor === sc.hex} onClick={() => setStrokeColor(sc.hex)}>
              <span className={`size-6 rounded-full border-2 ${strokeColor === sc.hex ? 'border-foreground' : 'border-border'}`} style={{ backgroundColor: sc.hex }} />
            </button>
          ))}
        </div>
      ) : null}

      {selectedNode && canEditBoard ? (
        <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1 text-xs" data-testid="canvas-node-context-bar">
          <span className="mr-1 max-w-[10rem] truncate font-semibold">{selectedNode.title || visualNodeKind(selectedNode)}</span>
          {(visualNodeKind(selectedNode) === 'sticky' || visualNodeKind(selectedNode) === 'frame') ? STICKY_COLORS.map((c) => (
            <button key={c.id} type="button" className="flex min-h-11 min-w-11 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={c.id} aria-pressed={selectedNode.meta.color === c.id} onClick={() => void updateSelectedColor(c.id)}>
              <span className={`size-5 rounded-full border ${selectedNode.meta.color === c.id ? 'ring-2 ring-primary' : 'border-border'}`} style={{ backgroundColor: c.border }} />
            </button>
          )) : null}
          {visualNodeKind(selectedNode) !== 'drawing' ? (
            <Button type="button" variant="outline" size="sm" className="ml-auto min-h-11 gap-1" onClick={() => { pushHistory(); setEditingId(selectedNode.id); }}>
              <PencilSimple size={14} aria-hidden />{t('workspace.lore.common.edit')}
            </Button>
          ) : null}
          <Button type="button" variant="outline" size="sm" className={visualNodeKind(selectedNode) === 'drawing' ? 'ml-auto min-h-11 gap-1' : 'min-h-11 gap-1'} onClick={() => void duplicateSelected()}>
            <Copy size={14} aria-hidden />{t('workspace.lore.canvas.duplicate')}
          </Button>
          <Button type="button" variant="ghost" size="sm" className="min-h-11 gap-1 text-destructive hover:bg-destructive/10" onClick={() => void deleteNode(selectedNode.id)}>
            <Trash size={14} aria-hidden />{t('workspace.lore.common.delete')}
          </Button>
        </div>
      ) : null}

      <div className="lore-canva" data-lorekeeper-canvas-surface>
        <LoreCanvasToolbar tool={tool} onSelectTool={handleSelectTool} />
        <div ref={stageRef} className="lore-canva-stage" role="region" aria-label={t('workspace.lore.canvas.boardSelectAria')} data-tool={tool} data-grid={showGrid ? 'true' : 'false'} data-panning={panning ? 'true' : 'false'} onPointerDown={onStagePointerDown} onPointerMove={onStagePointerMove} onPointerUp={() => void onStagePointerUp()} onPointerCancel={onStagePointerCancel}>
          {!activeBoardId && nodes.length === 0 ? (
            <div className="relative z-[2] flex h-full min-h-[20rem] items-center justify-center p-6">
              <VaultEmpty icon={SquaresFour} title={t('workspace.lore.canvas.emptyTitle')} hint={t('workspace.lore.canvas.emptyHint')} actionLabel={t('workspace.lore.canvas.emptyAction')} onAction={() => void addNode('text')} />
            </div>
          ) : null}
          <div className="lore-canva-world z-[1]" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
            <LoreCanvasSvgLayer tool={tool} selectedId={selectedId} drawingNodes={drawingNodes} draftStroke={draftStroke} strokeColor={strokeColor} edges={edges} nodeById={nodeById} canEditBoard={canEditBoard} onSelectDrawing={setSelectedId} onDeleteEdge={(id) => void deleteEdge(id)} />
            {cardNodes.map((n) => (
              <LoreCanvasNodeCard key={n.id} node={n} tool={tool} selected={selectedId === n.id} editing={editingId === n.id} connectSource={connectFromId === n.id} canEdit={canEditBoard} onSelect={() => setSelectedId(n.id)} onConnectClick={() => void handleConnectClick(n.id)} onStartDrag={(e) => { pushHistory(); try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* ignore */ } dragRef.current = { id: n.id, startX: e.clientX, startY: e.clientY, origX: n.x, origY: n.y, moved: false }; }} onStartResize={(e) => { pushHistory(); try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* ignore */ } resizeRef.current = { id: n.id, startX: e.clientX, startY: e.clientY, origW: n.width, origH: n.height, moved: false }; }} onStartEdit={() => { pushHistory(); setEditingId(n.id); }} onChangeDraft={(patch) => setNodes((prev) => prev.map((row) => (row.id === n.id ? { ...row, ...patch } : row)))} onSaveEdit={() => { if (!activeBoardId) return; void persistNode(activeBoardId, n).then(() => { setEditingId(null); toast.success(t('workspace.lore.canvas.cardSaved')); }).catch((err) => toast.error(err instanceof Error ? err.message : t('workspace.lore.common.error'))); }} />
            ))}
          </div>
          {edges.length > 0 ? <Badge variant="outline" className="absolute bottom-3 left-3 z-[8] bg-card">{t('workspace.lore.canvas.edgeCount', { count: edges.length })}</Badge> : null}
        </div>
      </div>

      <LoreCanvasEntityModal open={entityModalOpen} onOpenChange={setEntityModalOpen} sagaPublicId={sagaPublicId} onPick={(c) => void addEntityCard(c)} />
      <LoreCanvasBoardModal mode={boardModal} title={boardTitleInput} activeBoardTitle={activeBoard?.title ?? ''} onTitleChange={setBoardTitleInput} onClose={() => setBoardModal(null)} onSubmit={() => void submitBoardModal()} />
    </div>
  );
}
