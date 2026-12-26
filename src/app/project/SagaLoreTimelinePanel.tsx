/**
 * SagaLoreTimelinePanel — Lore / Verlauf timeline from RPC (#617).
 * Location: src/app/project/SagaLoreTimelinePanel.tsx
 */
import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  CircleNotch
} from '@phosphor-icons/react';
import type { SagaLoreTimelineVm } from '../../domains/saga/permissions/lore-timeline';
import { sagaPermissionService } from '../../infrastructure/project/saga-permission-service';
import { useLocale } from '../../lib/i18n';

export type SagaLoreTimelinePanelProps = {
  sagaPublicId: string;
};

export function SagaLoreTimelinePanel({ sagaPublicId }: SagaLoreTimelinePanelProps) {
  const { t } = useLocale();
  const tRef = useRef(t);
  tRef.current = t;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [timeline, setTimeline] = useState<SagaLoreTimelineVm | null>(null);

  const kindLabel = (kind: string): string => {
    switch (kind) {
      case 'recap':
        return t('sagaSession.project.lore.kindRecap');
      case 'knowledge':
        return t('sagaSession.project.lore.kindKnowledge');
      case 'lore_binding':
        return t('sagaSession.project.lore.kindLore');
      default:
        return kind;
    }
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const data = await sagaPermissionService.getLoreTimeline(sagaPublicId);
        if (!cancelled) setTimeline(data);
      } catch (err) {
        if (!cancelled) {
          setTimeline(null);
          setError(err instanceof Error ? err.message : tRef.current('sagaSession.project.lore.loadFailed'));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sagaPublicId]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground" data-saga-lore-loading>
        <CircleNotch className="size-4 animate-spin" aria-hidden />
        {t('sagaSession.project.lore.loading')}
      </div>
    );
  }

  if (error) {
    return (
      <p className="text-sm text-destructive" role="alert" data-saga-lore-error>
        {error}
      </p>
    );
  }

  const entries = timeline?.entries ?? [];

  if (entries.length === 0) {
    return (
      <div
        className="rounded-lg border border-dashed border-border p-6 text-center"
        data-saga-catalog="lore"
        data-saga-lore-empty
      >
        <BookOpen className="mx-auto mb-2 size-8 text-muted-foreground" aria-hidden />
        <p className="text-sm font-medium text-foreground">{t('sagaSession.project.lore.title')}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {t('sagaSession.project.lore.empty')}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3" data-saga-catalog="lore" data-saga-lore-timeline>
      <p className="text-sm text-muted-foreground">
        {timeline?.canReadHidden
          ? t('sagaSession.project.lore.descriptionWithHidden')
          : t('sagaSession.project.lore.description')}
      </p>
      <ul className="space-y-2">
        {entries.map((entry) => (
          <li
            key={entry.id}
            className="rounded-lg border border-border px-3 py-2"
            data-saga-lore-entry={entry.kind}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm font-medium text-foreground">
                {entry.title || t('sagaSession.project.lore.entryFallback')}
              </p>
              <span className="text-xs text-muted-foreground">
                {kindLabel(entry.kind)} · {entry.visibility}
              </span>
            </div>
            {entry.summary ? (
              <p className="mt-1 text-sm text-muted-foreground">{entry.summary}</p>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
