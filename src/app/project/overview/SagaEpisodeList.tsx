/**
 * SagaEpisodeList — Sessions table for saga hub overview (#saga-workspace-ia).
 * Columns: name, date, duration, open. Optional GM delete. Full-text filter in header.
 * Location: src/app/project/overview/SagaEpisodeList.tsx
 */
import { useMemo, useState } from 'react';
import {
  MagnifyingGlass,
  Trash
} from '@phosphor-icons/react';
import type {
  SagaEpisodeVm,
  SagaPrimaryAction,
} from '../../../domains/project/contracts/saga-overview';
import { useLocale } from '../../../lib/i18n';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../../shared/ui/table';
import { cn } from '../../../shared/ui/utils';

/** Visible rows before the session table scrolls (header stays in view). */
const SESSION_ROWS_BEFORE_SCROLL = 3;
/** ~header (2.5rem) + 3× row with min-h-11 actions (~3.25rem). */
const SESSION_SCROLL_MAX_CLASS = 'max-h-[12.25rem]';

export type SagaEpisodeListProps = {
  episodes: readonly SagaEpisodeVm[];
  sagaTitle: string;
  onOpenEpisode: (episode: SagaEpisodeVm) => void;
  /** GM-only: show Session löschen. */
  canDeleteEpisodes?: boolean;
  onDeleteEpisode?: (episode: SagaEpisodeVm) => void | Promise<void>;
  primaryAction?: SagaPrimaryAction;
  onPrimary?: () => void;
};

function primaryActionLabelKey(action: SagaPrimaryAction) {
  switch (action.kind) {
    case 'continue-session':
      return 'sagaSession.project.episodes.primaryContinue' as const;
    case 'host-session':
      return 'sagaSession.project.episodes.primaryHost' as const;
    case 'join-session':
      return action.labelDe === 'Session beobachten'
        ? ('sagaSession.project.episodes.primaryWatch' as const)
        : ('sagaSession.project.episodes.primaryJoin' as const);
    case 'wait':
      return 'sagaSession.project.episodes.primaryWait' as const;
  }
}

export function SagaEpisodeList({
  episodes,
  onOpenEpisode,
  canDeleteEpisodes = false,
  onDeleteEpisode,
  primaryAction,
  onPrimary,
}: SagaEpisodeListProps) {
  const { t, locale } = useLocale();
  const [searchQuery, setSearchQuery] = useState('');
  const completed = episodes.filter((e) => e.status === 'completed').length;
  const primaryWait = primaryAction?.kind === 'wait';

  const episodeTitle = (episode: SagaEpisodeVm): string =>
    episode.name?.trim() || t('sagaSession.project.common.sessionTitle', { number: episode.sessionNumber });

  const formatSessionDate = (iso: string | null): string => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString(locale === 'en' ? 'en-US' : 'de-DE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  };

  const formatSessionDuration = (startedAt: string | null, endedAt: string | null): string => {
    if (!startedAt) return '—';
    const start = new Date(startedAt);
    if (Number.isNaN(start.getTime())) return '—';
    const end = endedAt ? new Date(endedAt) : null;
    const endMs = end && !Number.isNaN(end.getTime()) ? end.getTime() : Date.now();
    const minutes = Math.max(0, Math.round((endMs - start.getTime()) / 60_000));
    if (minutes < 60) return t('sagaSession.project.episodes.durationMin', { minutes });
    const hours = Math.floor(minutes / 60);
    const rem = minutes % 60;
    return rem === 0
      ? t('sagaSession.project.episodes.durationHours', { hours })
      : t('sagaSession.project.episodes.durationHoursMin', { hours, minutes: rem });
  };

  const episodeSearchHaystack = (episode: SagaEpisodeVm): string => {
    const title = episodeTitle(episode);
    const dateIso = episode.startedAt ?? episode.endedAt;
    return [
      title,
      episode.sessionPublicId,
      `E${String(episode.sessionNumber).padStart(3, '0')}`,
      String(episode.sessionNumber),
      episode.status,
      formatSessionDate(dateIso),
      formatSessionDuration(episode.startedAt, episode.endedAt),
      episode.recapSnippet ?? '',
    ]
      .join(' ')
      .toLowerCase();
  };

  const filtered = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();
    if (!needle) return episodes;
    return episodes.filter((episode) => episodeSearchHaystack(episode).includes(needle));
  }, [episodes, searchQuery, locale, t]);

  const scrollSessions = filtered.length >= SESSION_ROWS_BEFORE_SCROLL;

  return (
    <section
      className="@container flex min-h-0 min-w-0 flex-col rounded-xl border border-border bg-card"
      data-saga-overview-episodes
      data-saga-overview-episodes-scroll={scrollSessions ? '1' : '0'}
      aria-labelledby="saga-overview-episodes-title"
    >
      <div className="flex shrink-0 flex-col gap-2.5 px-4 pb-2.5 pt-3.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <h3
              id="saga-overview-episodes-title"
              className="text-[1.05rem] font-bold text-foreground"
            >
              {t('sagaSession.project.resource.sections.sessions')}
            </h3>
            <p className="text-[13px] text-muted-foreground">
              {episodes.length === 0
                ? t('sagaSession.project.episodes.emptySubtitle')
                : searchQuery.trim()
                  ? t('sagaSession.project.episodes.filteredSummary', {
                      filtered: filtered.length,
                      total: episodes.length,
                      completed,
                    })
                  : t('sagaSession.project.episodes.summary', {
                      completed,
                      total: episodes.length,
                    })}
            </p>
          </div>
          {primaryAction && onPrimary ? (
            <Button
              type="button"
              className="h-11 min-h-11 shrink-0 px-3 text-xs font-semibold sm:text-sm"
              disabled={primaryWait}
              onClick={onPrimary}
              data-saga-overview-primary={primaryAction.kind}
            >
              {t(primaryActionLabelKey(primaryAction))}
            </Button>
          ) : null}
        </div>
        <div className="relative min-w-0">
          <MagnifyingGlass
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder={t('sagaSession.project.episodes.searchPlaceholder')}
            className="pl-10"
            aria-label={t('sagaSession.project.episodes.searchAria')}
            data-saga-hub-sessions-search
          />
        </div>
      </div>

      <div
        className={cn(
          'min-h-0 overscroll-contain px-3 pb-3',
          scrollSessions && `${SESSION_SCROLL_MAX_CLASS} overflow-y-auto`,
        )}
      >
        <Table data-saga-overview-episodes-table>
          <TableHeader className={scrollSessions ? 'sticky top-0 z-10 bg-card' : undefined}>
            <TableRow>
              <TableHead>{t('sagaSession.project.episodes.colName')}</TableHead>
              <TableHead>{t('sagaSession.project.episodes.colDate')}</TableHead>
              <TableHead>{t('sagaSession.project.episodes.colDuration')}</TableHead>
              <TableHead className="text-right">{t('sagaSession.project.episodes.colAction')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {episodes.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={4}
                  className="py-6 text-muted-foreground whitespace-normal"
                  data-saga-overview-episodes-empty
                >
                  {t('sagaSession.project.episodes.emptyBody')}
                </TableCell>
              </TableRow>
            ) : filtered.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={4}
                  className="py-6 text-muted-foreground whitespace-normal"
                  data-saga-overview-episodes-search-empty
                >
                  {t('sagaSession.project.common.noMatches', { query: searchQuery.trim() })}
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((episode) => {
                const title = episodeTitle(episode);
                const dateIso = episode.startedAt ?? episode.endedAt;
                return (
                  <TableRow
                    key={episode.sessionId}
                    data-saga-overview-episode-row={episode.sessionPublicId}
                  >
                    <TableCell className="max-w-[12rem] truncate font-medium text-foreground">
                      {title}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatSessionDate(dateIso)}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatSessionDuration(episode.startedAt, episode.endedAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <Button
                          type="button"
                          size="sm"
                          className="min-h-11 px-3"
                          onClick={() => onOpenEpisode(episode)}
                          data-saga-overview-episode={episode.sessionPublicId}
                        >
                          {t('sagaSession.project.common.open')}
                        </Button>
                        {canDeleteEpisodes && onDeleteEpisode ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-11 shrink-0 text-muted-foreground hover:text-destructive"
                            aria-label={t('sagaSession.project.episodes.deleteAria', { title })}
                            onClick={() => {
                              void onDeleteEpisode(episode);
                            }}
                            data-saga-overview-episode-delete={episode.sessionPublicId}
                          >
                            <Trash className="size-4" aria-hidden />
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
