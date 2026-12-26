/**
 * QuestWorkspace — secure host-backed quest editor (replaces quarantined Edge quests).
 * Location: src/app/lorekeeper/workspace/QuestWorkspace.tsx
 */
import { useEffect, useState } from 'react';
import { Plus } from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Textarea } from '../../../shared/ui/textarea';
import { Badge } from '../../../shared/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';
import type { LoreQuest, LoreQuestObjective } from '../../../domains/lorekeeper';
import * as loreApi from '../../../infrastructure/lorekeeper/lorekeeper-service';
import { useLocale } from '../../../lib/i18n';
import { toast } from 'sonner';

const STATUSES: LoreQuest['status'][] = [
  'draft',
  'available',
  'active',
  'completed',
  'failed',
  'cancelled',
  'archived',
];

export function QuestWorkspace({ sagaPublicId }: { sagaPublicId: string }) {
  const { t } = useLocale();
  const [items, setItems] = useState<LoreQuest[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [objectiveText, setObjectiveText] = useState('');
  const [status, setStatus] = useState<LoreQuest['status']>('draft');
  const [rewardsDescription, setRewardsDescription] = useState('');
  const [gmNotes, setGmNotes] = useState('');
  const [objectives, setObjectives] = useState<LoreQuestObjective[]>([]);
  const [isGm, setIsGm] = useState(false);

  const reload = async () => {
    const boot = await loreApi.fetchLoreBootstrap(sagaPublicId);
    setIsGm(boot.access.isGm);
    setItems(await loreApi.listQuests(sagaPublicId));
  };

  useEffect(() => {
    void reload().catch((err) =>
      toast.error(err instanceof Error ? err.message : t('workspace.lore.quests.loadError')),
    );
  }, [sagaPublicId, t]);

  useEffect(() => {
    const selected = items.find((q) => q.id === selectedId);
    if (!selected) return;
    setTitle(selected.title);
    setDescription(selected.description);
    setStatus(selected.status);
    setRewardsDescription(selected.rewardsDescription);
    setGmNotes(selected.gmNotes);
    setObjectives([...selected.objectives]);
  }, [selectedId, items]);

  return (
    <div className="grid gap-4 @[48rem]:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]" data-quest-workspace>
      <aside className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">{t('workspace.lore.quests.title')}</h2>
          {isGm ? (
            <Button
              type="button"
              size="sm"
              className="min-h-11"
              onClick={() => {
                void (async () => {
                  try {
                    const item = await loreApi.createQuest(sagaPublicId, {
                      title: t('workspace.lore.quests.defaultTitle'),
                      status: 'draft',
                      visibility: 'gm',
                      objectives: [],
                    });
                    toast.success(t('workspace.lore.quests.created'));
                    await reload();
                    setSelectedId(item.id);
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : t('workspace.lore.common.error'));
                  }
                })();
              }}
            >
              <Plus className="mr-1 size-4" aria-hidden />
              {t('workspace.lore.quests.new')}
            </Button>
          ) : null}
        </div>
        <ul className="space-y-2">
          {items.map((q) => (
            <li key={q.id}>
              <button
                type="button"
                className={`min-h-11 w-full rounded-md border border-border px-3 py-2 text-left ${
                  selectedId === q.id ? 'border-primary bg-primary/5' : 'bg-card'
                }`}
                onClick={() => setSelectedId(q.id)}
              >
                <p className="font-medium">{q.title}</p>
                <Badge variant="secondary" className="mt-1">
                  {q.status}
                </Badge>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className="space-y-3 rounded-lg border border-border bg-card p-4">
        {!selectedId ? (
          <p className="text-sm text-muted-foreground">{t('workspace.lore.quests.empty')}</p>
        ) : (
          <>
            <Input
              className="min-h-11"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={!isGm}
            />
            <Textarea
              className="min-h-28"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={!isGm}
              placeholder={t('workspace.lore.quests.descPlaceholder')}
            />
            <div className="block space-y-1 text-sm">
              <span className="text-muted-foreground">{t('workspace.lore.quests.statusLabel')}</span>
              <Select
                value={status}
                disabled={!isGm}
                onValueChange={(v) => setStatus(v as LoreQuest['status'])}
              >
                <SelectTrigger className="min-h-11 w-full" aria-label={t('workspace.lore.quests.statusLabel')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">{t('workspace.lore.quests.objectivesTitle')}</p>
              <ul className="space-y-2">
                {objectives.map((o) => (
                  <li key={o.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={o.completed}
                      disabled={!isGm}
                      onChange={(e) => {
                        setObjectives((prev) =>
                          prev.map((x) =>
                            x.id === o.id ? { ...x, completed: e.target.checked } : x,
                          ),
                        );
                      }}
                    />
                    <span>{o.description}</span>
                  </li>
                ))}
              </ul>
              {isGm ? (
                <div className="flex gap-2">
                  <Input
                    className="min-h-11"
                    value={objectiveText}
                    onChange={(e) => setObjectiveText(e.target.value)}
                    placeholder={t('workspace.lore.quests.newObjectivePlaceholder')}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    disabled={!objectiveText.trim()}
                    onClick={() => {
                      setObjectives((prev) => [
                        ...prev,
                        {
                          id: `obj-${crypto.randomUUID()}`,
                          description: objectiveText.trim(),
                          completed: false,
                        },
                      ]);
                      setObjectiveText('');
                    }}
                  >
                    {t('workspace.lore.quests.addObjective')}
                  </Button>
                </div>
              ) : null}
            </div>
            <Textarea
              className="min-h-20"
              value={rewardsDescription}
              onChange={(e) => setRewardsDescription(e.target.value)}
              disabled={!isGm}
              placeholder={t('workspace.lore.quests.rewardsPlaceholder')}
            />
            {isGm ? (
              <Textarea
                className="min-h-20"
                value={gmNotes}
                onChange={(e) => setGmNotes(e.target.value)}
                placeholder={t('workspace.lore.quests.gmNotesPlaceholder')}
              />
            ) : null}
            {isGm ? (
              <Button
                type="button"
                className="min-h-11"
                onClick={() => {
                  void (async () => {
                    try {
                      await loreApi.updateQuest(sagaPublicId, selectedId, {
                        title: title.trim(),
                        description,
                        status,
                        objectives,
                        rewardsDescription,
                        gmNotes,
                      });
                      toast.success(t('workspace.lore.quests.saved'));
                      await reload();
                    } catch (err) {
                      toast.error(err instanceof Error ? err.message : t('workspace.lore.common.error'));
                    }
                  })();
                }}
              >
                {t('workspace.lore.common.save')}
              </Button>
            ) : null}
            <p className="text-xs text-muted-foreground">
              {t('workspace.lore.quests.rewardsHint')}
            </p>
          </>
        )}
      </section>
    </div>
  );
}
