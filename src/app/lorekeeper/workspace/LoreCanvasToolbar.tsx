/**
 * LoreCanvasToolbar — full whiteboard left tool rail with Phosphor icons & non-pinning tooltips.
 * Location: src/app/lorekeeper/workspace/LoreCanvasToolbar.tsx
 */
import {
  ArrowRight,
  Cursor,
  FrameCorners,
  HandGrabbing,
  LinkSimple,
  NoteBlank,
  PencilSimpleLine,
  TextT,
} from '@phosphor-icons/react';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../../shared/ui/tooltip';
import { useLocale } from '../../../lib/i18n';
import type { CanvasTool } from './lore-canvas-types';

type ToolDef = {
  id: CanvasTool;
  Icon: typeof Cursor;
  labelKey:
    | 'workspace.lore.canvas.toolSelect'
    | 'workspace.lore.canvas.toolPan'
    | 'workspace.lore.canvas.toolText'
    | 'workspace.lore.canvas.toolSticky'
    | 'workspace.lore.canvas.toolConnect'
    | 'workspace.lore.canvas.toolFrame'
    | 'workspace.lore.canvas.toolDraw'
    | 'workspace.lore.canvas.toolEntity';
  testId: string;
};

const TOOLS: readonly ToolDef[] = [
  { id: 'select', Icon: Cursor, labelKey: 'workspace.lore.canvas.toolSelect', testId: 'canvas-tool-select' },
  { id: 'pan', Icon: HandGrabbing, labelKey: 'workspace.lore.canvas.toolPan', testId: 'canvas-tool-pan' },
  { id: 'text', Icon: TextT, labelKey: 'workspace.lore.canvas.toolText', testId: 'canvas-tool-text' },
  { id: 'sticky', Icon: NoteBlank, labelKey: 'workspace.lore.canvas.toolSticky', testId: 'canvas-tool-sticky' },
  { id: 'connect', Icon: ArrowRight, labelKey: 'workspace.lore.canvas.toolConnect', testId: 'canvas-tool-connect' },
  { id: 'frame', Icon: FrameCorners, labelKey: 'workspace.lore.canvas.toolFrame', testId: 'canvas-tool-frame' },
  { id: 'draw', Icon: PencilSimpleLine, labelKey: 'workspace.lore.canvas.toolDraw', testId: 'canvas-tool-draw' },
  { id: 'entity', Icon: LinkSimple, labelKey: 'workspace.lore.canvas.toolEntity', testId: 'canvas-tool-entity' },
];

export function LoreCanvasToolbar({
  tool,
  onSelectTool,
}: {
  tool: CanvasTool;
  onSelectTool: (tool: CanvasTool) => void;
}) {
  const { t } = useLocale();

  return (
    <div
      className="lore-canva-rail"
      role="toolbar"
      aria-orientation="vertical"
      aria-label={t('workspace.lore.canvas.toolbarAria')}
    >
      {TOOLS.map(({ id, Icon, labelKey, testId }) => {
        const label = t(labelKey);
        return (
          <Tooltip key={id} pinOnClick={false}>
            <TooltipTrigger asChild>
              <button
                type="button"
                className="min-h-11 min-w-11"
                data-active={tool === id ? 'true' : 'false'}
                data-testid={testId}
                aria-label={label}
                aria-pressed={tool === id}
                onClick={() => onSelectTool(id)}
              >
                <Icon size={18} weight={tool === id ? 'fill' : 'regular'} aria-hidden />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right" sideOffset={8}>
              {label}
            </TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}
