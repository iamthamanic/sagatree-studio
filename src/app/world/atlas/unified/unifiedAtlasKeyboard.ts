/**
 * unifiedAtlasKeyboard — Keyboard shortcut dispatcher for the 2D Unified Atlas editor
 * (Escape, Enter polygon close, Undo/Redo, Save, Hand tool, Hierarchy back).
 */
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import {
  applyMapEdit,
  canEditFeatureKind,
  parseHierarchyNavKey,
  roomFromValidatedPolygon,
  type UnifiedCanvasDoc,
  type UnifiedCanvasMaterial,
  type UnifiedCanvasTool,
} from '../../../../domains/world/atlas';
import { isAtlasCityBlueprintSurfaceActive } from './atlasThreeKeyboard';
import { uid, type DragState } from './unifiedAtlasTypes';

export function dispatchUnifiedAtlasKeydown(
  ev: KeyboardEvent,
  ctx: {
    readonly locateSession: { readonly childTitle: string } | null;
    readonly tool: UnifiedCanvasTool;
    readonly canEdit: boolean;
    readonly material: UnifiedCanvasMaterial;
    readonly activeFloorLevel: number | null;
    readonly docRef: MutableRefObject<UnifiedCanvasDoc>;
    readonly areaDraftRef: MutableRefObject<readonly (readonly [number, number])[]>;
    readonly dragRef: MutableRefObject<DragState>;
    readonly setMarqueeLive: Dispatch<
      SetStateAction<{ x: number; y: number; w: number; h: number } | null>
    >;
    readonly setAreaDraft: Dispatch<SetStateAction<readonly (readonly [number, number])[]>>;
    readonly setAreaHint: Dispatch<SetStateAction<string | null>>;
    readonly setTool: Dispatch<SetStateAction<UnifiedCanvasTool>>;
    readonly commit: (next: UnifiedCanvasDoc, push?: boolean) => void;
    readonly refresh: () => void;
    readonly onLocateCancel?: () => void;
    readonly onHierarchyBack?: () => void;
    readonly undo: () => void;
    readonly redo: () => void;
    readonly onRequestSave?: () => void;
  },
): void {
  if (isAtlasCityBlueprintSurfaceActive(ev.target as HTMLElement | null)) {
    return;
  }
  if (ctx.locateSession && ev.key === 'Escape') {
    ctx.setMarqueeLive(null);
    ctx.dragRef.current = null;
    ctx.onLocateCancel?.();
    ctx.refresh();
    return;
  }
  if (ctx.tool === 'area' && ctx.canEdit && ev.key === 'Escape') {
    ctx.setAreaDraft([]);
    ctx.setAreaHint(null);
    ctx.refresh();
    return;
  }
  if (ctx.tool === 'area' && ctx.canEdit && ev.key === 'Enter') {
    if (!canEditFeatureKind(ctx.docRef.current, 'room')) return;
    const draft = ctx.areaDraftRef.current;
    if (draft.length < 3) {
      ctx.setAreaHint('Noch mindestens 3 Punkte setzen, dann Enter zum Schließen.');
      return;
    }
    const built = roomFromValidatedPolygon(uid(), ctx.material, draft);
    if (built.ok === false) {
      ctx.setAreaHint(
        built.reason === 'self_intersecting'
          ? 'Fläche ungültig — selbstschneidende Polygone sind nicht erlaubt.'
          : 'Fläche ungültig — Punkte müssen eine Fläche bilden.',
      );
      return;
    }
    const roomNext =
      ctx.activeFloorLevel !== null && ctx.activeFloorLevel !== 0
        ? { ...built.room, floorLevel: ctx.activeFloorLevel }
        : built.room;
    ctx.commit(applyMapEdit(ctx.docRef.current, { op: 'add_room', room: roomNext }), true);
    ctx.setAreaDraft([]);
    ctx.setAreaHint(null);
    return;
  }
  const target = ev.target as HTMLElement | null;
  const tag = target?.tagName;
  const typing =
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    Boolean(target?.isContentEditable);
  if (!typing && !ev.defaultPrevented) {
    const mod = ev.metaKey || ev.ctrlKey;
    const key = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
    if (mod && key === 'z' && !ev.shiftKey && !ev.altKey) {
      ev.preventDefault();
      ctx.undo();
      return;
    }
    if (mod && ((key === 'z' && ev.shiftKey) || key === 'y') && !ev.altKey) {
      ev.preventDefault();
      ctx.redo();
      return;
    }
    if (mod && key === 's' && !ev.shiftKey && !ev.altKey) {
      ev.preventDefault();
      ctx.onRequestSave?.();
      return;
    }
    if (!mod && !ev.altKey && (key === 'h' || key === 'H')) {
      ev.preventDefault();
      ctx.setTool('hand');
      return;
    }
  }
  if (
    !ctx.locateSession &&
    ctx.tool !== 'area' &&
    ctx.onHierarchyBack &&
    parseHierarchyNavKey({
      key: ev.key,
      altKey: ev.altKey,
      metaKey: ev.metaKey,
      ctrlKey: ev.ctrlKey,
    }) === 'back'
  ) {
    if (typing || ev.defaultPrevented) return;
    ev.preventDefault();
    ctx.onHierarchyBack();
  }
}
