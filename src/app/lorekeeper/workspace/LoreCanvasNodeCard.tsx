/**
 * LoreCanvasNodeCard — renders text, sticky, frame, and linked SagaTree entity cards on the board.
 * Location: src/app/lorekeeper/workspace/LoreCanvasNodeCard.tsx
 */
import type { PointerEvent as ReactPointerEvent } from 'react';
import { At, MapPin, Scroll } from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Textarea } from '../../../shared/ui/textarea';
import { Badge } from '../../../shared/ui/badge';
import type { LoreCanvasNode } from '../../../domains/lorekeeper';
import { useLocale } from '../../../lib/i18n';
import { getNodeColorSpec, getNodeMinSize, visualNodeKind, type CanvasTool } from './lore-canvas-types';

export function LoreCanvasNodeCard({
  node,
  tool,
  selected,
  editing,
  connectSource,
  canEdit,
  onSelect,
  onStartDrag,
  onStartResize,
  onStartEdit,
  onChangeDraft,
  onSaveEdit,
  onConnectClick,
}: {
  node: LoreCanvasNode;
  tool: CanvasTool;
  selected: boolean;
  editing: boolean;
  connectSource: boolean;
  canEdit: boolean;
  onSelect: () => void;
  onStartDrag: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onStartResize: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onStartEdit: () => void;
  onChangeDraft: (patch: { title?: string; body?: string }) => void;
  onSaveEdit: () => void;
  onConnectClick: () => void;
}) {
  const { t } = useLocale();
  const vKind = visualNodeKind(node);
  const isFrame = vKind === 'frame';
  const isSticky = vKind === 'sticky';
  const isEntity =
    vKind === 'entity' ||
    vKind === 'lore_article' ||
    vKind === 'world_place' ||
    vKind === 'lore_quest' ||
    typeof node.meta.entityKind === 'string';
  const colorSpec = getNodeColorSpec(node.meta.color);
  const { minW, minH } = getNodeMinSize(vKind);
  const entityKind = typeof node.meta.entityKind === 'string' ? node.meta.entityKind : vKind;

  const EntityIcon =
    entityKind === 'world_place' ? MapPin : entityKind === 'lore_quest' ? Scroll : At;
  const entityBadge =
    entityKind === 'world_place'
      ? t('workspace.lore.canvas.entityPlace')
      : entityKind === 'lore_quest'
        ? t('workspace.lore.canvas.entityQuest')
        : t('workspace.lore.canvas.entityArticle');

  const style: React.CSSProperties = {
    left: node.x,
    top: node.y,
    width: Math.max(node.width, minW),
    height: isFrame ? Math.max(node.height, minH) : undefined,
    minHeight: Math.max(node.height, minH),
    cursor: tool === 'connect' ? 'crosshair' : tool === 'select' && canEdit ? 'grab' : 'default',
    touchAction: tool === 'select' && canEdit ? 'none' : 'auto',
    zIndex: isFrame ? 1 : selected ? 6 : 3,
    ...(isSticky
      ? { backgroundColor: colorSpec.bg, borderColor: selected ? 'var(--primary)' : colorSpec.border }
      : {}),
    ...(isFrame
      ? { backgroundColor: colorSpec.frameBg, borderColor: selected ? 'var(--primary)' : colorSpec.border }
      : {}),
  };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={node.title || vKind}
      className={`lore-canva-node absolute rounded-lg border p-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        isFrame
          ? 'border-dashed'
          : isSticky
            ? 'border-solid'
            : 'border-border bg-card text-card-foreground'
      } ${selected ? 'ring-2 ring-primary' : ''} ${connectSource ? 'ring-2 ring-accent' : ''}`}
      style={style}
      data-canvas-node-id={node.id}
      data-canvas-node-kind={isEntity ? entityKind : vKind}
      onClick={(e) => {
        e.stopPropagation();
        if (tool === 'connect' && canEdit) {
          onConnectClick();
          return;
        }
        onSelect();
      }}
      onKeyDown={(e) => {
        if (editing) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          if (tool === 'connect' && canEdit) {
            onConnectClick();
          } else if (selected && canEdit) {
            onStartEdit();
          } else {
            onSelect();
          }
        }
      }}
      onPointerDown={(e) => {
        if (e.button !== 0 || tool === 'connect' || tool !== 'select' || !canEdit) return;
        e.stopPropagation();
        onSelect();
        onStartDrag(e);
      }}
      onDoubleClick={(e) => {
        if (!canEdit) return;
        e.stopPropagation();
        onStartEdit();
      }}
    >
      {editing ? (
        <div className="space-y-2" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
          <Input
            className="min-h-11 text-sm font-semibold"
            aria-label={t('workspace.lore.wiki.titleLabel')}
            value={node.title}
            onChange={(e) => onChangeDraft({ title: e.target.value })}
            autoFocus
          />
          {!isFrame ? (
            <Textarea
              className="min-h-20 text-xs"
              aria-label={t('workspace.lore.wiki.bodyLabel')}
              value={node.body}
              onChange={(e) => onChangeDraft({ body: e.target.value })}
            />
          ) : null}
          <Button type="button" size="sm" className="min-h-11" onClick={onSaveEdit}>
            {t('workspace.lore.canvas.done')}
          </Button>
        </div>
      ) : (
        <>
          <div className="flex items-start justify-between gap-1.5">
            <p className={`truncate font-semibold ${isFrame ? 'text-xs uppercase tracking-wider text-muted-foreground' : 'text-sm'}`}>
              {node.title || vKind}
            </p>
            {isEntity ? (
              <Badge variant="outline" className="shrink-0 gap-1 border-primary/40 bg-primary/10 px-1.5 py-0.5 text-[10px] text-cyan-800 dark:text-cyan-300">
                <EntityIcon size={10} aria-hidden />
                {entityBadge}
              </Badge>
            ) : null}
          </div>
          {!isFrame && node.body ? (
            <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
              {node.body}
            </p>
          ) : null}
        </>
      )}

      {selected && !editing && tool === 'select' && canEdit ? (
        <button
          type="button"
          className="absolute -bottom-1 -right-1 flex min-h-11 min-w-11 cursor-nwse-resize items-end justify-end p-2 text-primary"
          style={{ touchAction: 'none' }}
          aria-label={t('workspace.lore.canvas.resizeAria')}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            onStartResize(e);
          }}
        >
          <span className="size-3 rounded-sm border-b-2 border-r-2 border-current" />
        </button>
      ) : null}
    </div>
  );
}
