/**
 * KnowledgeGmControls — GM reveal UI for knowledge facts (#367).
 * Location: src/app/session/knowledge/KnowledgeGmControls.tsx
 */
import { useState } from 'react';
import { Button } from '../../../shared/ui/button';
import { useLocale } from '../../../lib/i18n';
import type { RevealTarget } from '../../../domains/session/knowledge';

type KnowledgeGmControlsProps = {
  isBusy: boolean;
  onReveal: (input: {
    factId: string;
    target: RevealTarget;
    title?: string;
    body?: string;
    visibility?: string;
    characterId?: string | null;
  }) => Promise<boolean>;
};

export function KnowledgeGmControls({ isBusy, onReveal }: KnowledgeGmControlsProps) {
  const { t } = useLocale();
  const [factId, setFactId] = useState('fact-secret-1');
  const [title, setTitle] = useState(() => t('sagaSession.knowledge.gm.defaultTitle'));
  const [body, setBody] = useState(() => t('sagaSession.knowledge.gm.defaultBody'));
  const [targetKind, setTargetKind] = useState<'everyone' | 'program' | 'players' | 'character'>(
    'everyone',
  );
  const [characterId, setCharacterId] = useState('');

  const submit = async () => {
    const target: RevealTarget =
      targetKind === 'character'
        ? { kind: 'character', characterId: characterId.trim() }
        : { kind: targetKind };
    await onReveal({
      factId: factId.trim(),
      target,
      title: title.trim(),
      body,
      visibility: 'gm_only',
      characterId: targetKind === 'character' ? characterId.trim() : null,
    });
  };

  return (
    <section
      className="space-y-3 rounded-md border border-border p-3"
      data-knowledge-gm="v1"
      aria-label={t('sagaSession.knowledge.gm.aria')}
    >
      <h3 className="text-sm font-medium">{t('sagaSession.knowledge.gm.title')}</h3>
      <label className="block space-y-1 text-xs text-muted-foreground">
        {t('sagaSession.knowledge.gm.factIdLabel')}
        <input
          className="input input-bordered input-sm w-full"
          value={factId}
          onChange={(e) => setFactId(e.target.value)}
          data-knowledge-fact-id
        />
      </label>
      <label className="block space-y-1 text-xs text-muted-foreground">
        {t('workspace.saga.titleLabel')}
        <input
          className="input input-bordered input-sm w-full"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label className="block space-y-1 text-xs text-muted-foreground">
        {t('sagaSession.knowledge.gm.bodyLabel')}
        <textarea
          className="textarea textarea-bordered textarea-sm w-full"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={3}
          data-knowledge-body
        />
      </label>
      <label className="block space-y-1 text-xs text-muted-foreground">
        {t('sagaSession.knowledge.gm.targetLabel')}
        <select
          className="select select-bordered select-sm w-full"
          value={targetKind}
          onChange={(e) =>
            setTargetKind(e.target.value as 'everyone' | 'program' | 'players' | 'character')
          }
          data-knowledge-target
        >
          <option value="everyone">{t('sagaSession.knowledge.gm.targetEveryone')}</option>
          <option value="players">{t('sagaSession.knowledge.gm.targetPlayers')}</option>
          <option value="character">{t('editors.character.fallbackName')}</option>
          <option value="program">{t('sagaSession.knowledge.gm.targetProgram')}</option>
        </select>
      </label>
      {targetKind === 'character' ? (
        <label className="block space-y-1 text-xs text-muted-foreground">
          {t('sagaSession.knowledge.gm.characterIdLabel')}
          <input
            className="input input-bordered input-sm w-full"
            value={characterId}
            onChange={(e) => setCharacterId(e.target.value)}
            data-knowledge-character-id
          />
        </label>
      ) : null}
      <Button
        type="button"
        size="sm"
        disabled={isBusy || !factId.trim()}
        onClick={() => void submit()}
        data-knowledge-reveal
      >
        {isBusy ? t('sagaSession.knowledge.gm.revealing') : t('sagaSession.knowledge.gm.revealButton')}
      </Button>
    </section>
  );
}
