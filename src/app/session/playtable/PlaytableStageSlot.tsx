/**
 * PlaytableStageSlot — Interchangeable stage slot routed by sceneRef.kind (MP-U01 / #1360).
 * Location: src/app/session/playtable/PlaytableStageSlot.tsx
 *
 * Strictly decoupled from Atlas and Three.js: renders scene image (via ProgramDisplayShell),
 * 2D board placeholder (MP-U05), or Atlas placeholder purely from opaque sceneRef.kind.
 */
import * as React from 'react';
import {
  Broadcast,
  Compass,
  GridFour,
  Image as ImageIcon,
  MapTrifold,
} from '@phosphor-icons/react';
import type { ProgramPresentationReadModel } from '../../../domains/session/presentation/program-presentation';
import {
  resolveStageSlotKind,
  type StageSlotOverride,
} from '../../../domains/session/contracts/playtable-shell';
import { Badge } from '../../../shared/ui/badge';
import { cn } from '../../../shared/ui/utils';
import { useLocale } from '../../../lib/i18n';

type PlaytableStageSlotProps = {
  readonly readModel: ProgramPresentationReadModel | null;
  readonly stageOverride?: StageSlotOverride;
  readonly focusLabel?: string | null;
  readonly compact?: boolean;
  readonly programContent: React.ReactNode;
  readonly boardContent?: React.ReactNode;
  readonly footerSlot?: React.ReactNode;
  readonly className?: string;
};

export function PlaytableStageSlot({
  readModel,
  stageOverride = 'auto',
  focusLabel,
  compact = false,
  programContent,
  boardContent,
  footerSlot,
  className,
}: PlaytableStageSlotProps) {
  const { t } = useLocale();
  const scene = readModel?.scene ?? null;
  const resolved = resolveStageSlotKind({
    scene,
    sceneRef: scene?.sceneRef ?? null,
    override: stageOverride,
  });

  const stageLabel =
    resolved.kind === 'board-2d'
      ? (scene?.title ?? t('sagaSession.playtable.stage.board2dLabel'))
      : resolved.kind === 'atlas-placeholder'
        ? (scene?.locationLabel ?? scene?.title ?? t('sagaSession.playtable.stage.atlasLabel'))
        : resolved.kind === 'scene-image'
          ? (scene?.title ?? t('sagaSession.playtable.stage.liveLabel'))
          : t('sagaSession.playtable.stage.liveLabel');
  const stageSubtitle =
    resolved.kind === 'board-2d'
      ? t('sagaSession.playtable.stage.board2dSubtitle')
      : resolved.kind === 'atlas-placeholder'
        ? t('sagaSession.playtable.stage.atlasSubtitle')
        : resolved.kind === 'scene-image'
          ? (scene?.locationLabel ?? t('sagaSession.playtable.stage.sceneSubtitle'))
          : t('sagaSession.playtable.stage.emptySubtitle');
  const stageBadge =
    resolved.kind === 'board-2d'
      ? t('sagaSession.playtable.stage.badgeBoard2d')
      : resolved.kind === 'atlas-placeholder'
        ? t('sagaSession.playtable.stage.badgeAtlas')
        : resolved.kind === 'scene-image'
          ? t('sagaSession.playtable.stage.badgeScene')
          : t('sagaSession.playtable.stage.badgeReady');

  const activeFocus = focusLabel?.trim() || stageLabel;
  const isStageLive = readModel?.status === 'live' && resolved.kind === 'scene-image';

  const hasActiveBoard = resolved.kind === 'board-2d' && Boolean(boardContent);

  return (
    <section
      aria-label={t('sagaSession.playtable.stage.liveLabel')}
      data-playtable-stage-slot="v1"
      data-stage-slot-kind={resolved.kind}
      data-stage-scene-ref-kind={resolved.sceneRefKind ?? 'none'}
      className={cn(
        'relative flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-sm',
        hasActiveBoard ? 'shrink-0' : 'min-h-0',
        className,
      )}
    >
      {/* Top LIVE + Focus bar */}
      <div className="flex items-center justify-between gap-2 border-b border-border bg-card/95 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Badge
            variant={isStageLive ? 'destructive' : 'outline'}
            className="shrink-0 gap-1 px-2 py-0.5 text-[11px] font-semibold tracking-wide"
            data-stage-live-badge="true"
            data-stage-is-live={isStageLive ? 'true' : 'false'}
          >
            <Broadcast className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
            <span>
              {isStageLive
                ? t('sagaSession.playtable.stage.statusLive')
                : resolved.kind === 'atlas-placeholder'
                  ? t('sagaSession.playtable.stage.statusPreview')
                  : t('sagaSession.playtable.stage.badgeReady')}
            </span>
          </Badge>
          <span
            className="truncate text-sm font-semibold text-foreground"
            data-stage-focus={activeFocus}
          >
            {activeFocus}
          </span>
        </div>
        <Badge
          variant="outline"
          className="shrink-0 border-primary/40 bg-primary/10 text-[10px] font-semibold uppercase tracking-wider text-primary"
        >
          {stageBadge}
        </Badge>
      </div>

      {/* Main interchangeable stage body */}
      <div
        className={cn(
          'relative flex flex-1 flex-col bg-background',
          hasActiveBoard ? 'min-h-[26rem] overflow-y-auto' : 'min-h-0 overflow-hidden',
        )}
      >
        {resolved.kind === 'board-2d' ? (
          boardContent ? (
            <div className="flex h-full min-h-[11rem] flex-1 flex-col overflow-y-auto" data-stage-board-2d-active="mp-u05">
              {boardContent}
            </div>
          ) : (
            <div
              className="flex h-full min-h-[11rem] flex-col items-center justify-center gap-3 p-4 text-center"
              data-stage-board-2d-placeholder="mp-u05"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-primary/35 bg-primary/10 text-primary">
                <GridFour className="h-6 w-6" weight="duotone" aria-hidden="true" />
              </div>
              <div className="max-w-md space-y-1">
                <p className="text-base font-semibold text-foreground">{stageLabel}</p>
                <p className="text-xs text-muted-foreground">{stageSubtitle}</p>
              </div>
              <div
                aria-hidden="true"
                className="grid w-full max-w-xs grid-cols-6 gap-1 rounded-lg border border-dashed border-border bg-muted/40 p-2"
              >
                {Array.from({ length: 18 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="aspect-square rounded-sm border border-border/60 bg-card/70"
                  />
                ))}
              </div>
            </div>
          )
        ) : resolved.kind === 'atlas-placeholder' ? (
          <div
            className="flex h-full min-h-[11rem] flex-col items-center justify-center gap-3 p-4 text-center"
            data-stage-atlas-placeholder="v1"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-primary/35 bg-primary/10 text-primary">
              <MapTrifold className="h-6 w-6" weight="duotone" aria-hidden="true" />
            </div>
            <div className="max-w-md space-y-1">
              <p className="text-base font-semibold text-foreground">{stageLabel}</p>
              <p className="text-xs text-muted-foreground">{stageSubtitle}</p>
              <p className="inline-flex items-center justify-center gap-1.5 pt-1 text-[11px] font-medium text-primary">
                <Compass className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                <span>{t('sagaSession.playtable.stage.atlasPreviewHint')}</span>
              </p>
            </div>
          </div>
        ) : (
          <div
            className={cn(
              'relative flex min-h-0 flex-1 flex-col',
              compact ? 'min-h-[10rem]' : 'min-h-[14rem]',
            )}
            data-stage-scene-surface="v1"
          >
            {programContent}
            {resolved.kind === 'empty-stage' ? (
              <div className="pointer-events-none absolute bottom-2 right-2 flex items-center gap-1 rounded-md border border-border bg-card/90 px-2 py-1 text-[11px] text-muted-foreground">
                <ImageIcon className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                <span>{t('sagaSession.playtable.stage.liveLabel')}</span>
              </div>
            ) : null}
          </div>
        )}
      </div>

      {footerSlot ? (
        <div className="border-t border-border bg-card/95 px-3 py-2">{footerSlot}</div>
      ) : null}
    </section>
  );
}
