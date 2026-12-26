/**
 * PlayerPanel — Slim live-session player surface (Epic #210 Phase 3–4 / #298–#299).
 * Location: src/app/session/PlayerPanel.tsx
 *
 * Read-first character + runtime state. Session play surface only (no full sheet editor).
 */
import { useMemo, useState } from 'react';
import type { SagaTreeSkillKey } from '../../domains/rules/sagatree/character-creation';
import type { ProbeGrade } from '../../domains/rules/sagatree/probe';
import { playerPanelCheckSkillOptions } from '../../domains/session/contracts/player-panel';
import type { RollMode } from '../../domains/session/contracts/shared-rolls';
import { Button } from '../../shared/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../shared/ui/select';
import { useLocale, type TranslationKey } from '../../lib/i18n';
import { usePlayerPanel, type UsePlayerPanelResult } from './hooks/usePlayerPanel';
import { PlayerPanelStatusBanner } from './PlayerPanelStatusBanner';
import { SharedScenePresentationView } from './SharedScenePresentationView';
import { LiveInventoryControls } from './LiveInventoryControls';
import { DiceConsole, GroupCheckBanner, RollFeed } from './playtable';

type PlayerPanelProps = {
  sagaPublicId: string;
  sessionPublicId: string;
  characterPublicId: string | null;
  onNavigateHome: () => void;
  /** `rail` omits duplicate scene chrome when embedded in Player Live V2 stage. */
  embedMode?: 'standalone' | 'rail';
  /** Reuse parent hook instance to avoid opening a second SSE runtime stream. */
  externalPanel?: UsePlayerPanelResult;
  /** Hide inline GroupCheckBanner when parent screen renders it on the main stage. */
  hideGroupCheckBanner?: boolean;
};

function gradeLabelKey(grade: ProbeGrade): TranslationKey {
  if (grade === 'crit-success') return 'sagaSession.session.playerPanel.gradeCritSuccess';
  if (grade === 'success') return 'sagaSession.session.playerPanel.gradeSuccess';
  if (grade === 'failure') return 'sagaSession.session.playerPanel.gradeFailure';
  return 'sagaSession.session.playerPanel.gradeCritFailure';
}

function modeLabelKey(mode: RollMode): TranslationKey {
  if (mode === 'advantage') return 'common.liveTools.player.toggles.advantage';
  if (mode === 'disadvantage') return 'common.liveTools.player.toggles.disadvantage';
  return 'sagaSession.session.playerPanel.modeNormal';
}

export function PlayerPanel({
  sagaPublicId,
  sessionPublicId,
  characterPublicId,
  onNavigateHome,
  embedMode = 'standalone',
  externalPanel,
  hideGroupCheckBanner = false,
}: PlayerPanelProps) {
  const { t } = useLocale();
  const internalPanel = usePlayerPanel({
    sagaPublicId,
    sessionPublicId,
    characterPublicId,
    enabled: !externalPanel,
  });
  const panel = externalPanel ?? internalPanel;
  const {
    model,
    sessionId,
    selfUserId,
    rollFeed,
    activeGroupCheck,
    commandError,
    resync,
    requestCheck,
    rollFormula,
    answerGroupCheck,
  } = panel;
  const isRail = embedMode === 'rail';
  const skillOptions = playerPanelCheckSkillOptions(model);
  const [selectedSkill, setSelectedSkill] = useState<string>('');
  const [selectedMode, setSelectedMode] = useState<RollMode>('normal');
  const [useDrive, setUseDrive] = useState(false);
  const [checkBusy, setCheckBusy] = useState(false);
  const [checkMessage, setCheckMessage] = useState<string | null>(null);

  const lastCheckEntry = useMemo(() => {
    for (let i = rollFeed.length - 1; i >= 0; i -= 1) {
      const entry = rollFeed[i];
      if (entry.kind !== 'check' || entry.redacted || entry.isSecret) continue;
      const isOwn =
        (selfUserId !== null && entry.actorUserId === selfUserId) ||
        (model.characterPublicId !== null &&
          entry.characterPublicId !== null &&
          entry.characterPublicId.toUpperCase() === model.characterPublicId.toUpperCase());
      if (isOwn) return entry;
    }
    return null;
  }, [rollFeed, selfUserId, model.characterPublicId]);

  const hideLastRollTarget = Boolean(
    activeGroupCheck && model.lastRoll && model.lastRoll.skill === activeGroupCheck.skill,
  );

  const effectiveSkill =
    selectedSkill ||
    (skillOptions[0] ? skillOptions[0].key : '');

  const onCheck = async () => {
    if (!effectiveSkill || !model.canAttemptCheck) return;
    setCheckBusy(true);
    setCheckMessage(null);
    try {
      const ok = await requestCheck(effectiveSkill as SagaTreeSkillKey, {
        mode: selectedMode,
        useDrive,
      });
      setCheckMessage(
        ok
          ? t('sagaSession.session.playerPanel.checkResolved')
          : t('sagaSession.session.playerPanel.checkSendFailed'),
      );
      if (ok) setUseDrive(false);
    } finally {
      setCheckBusy(false);
    }
  };

  return (
    <div
      className="flex h-full min-h-0 flex-col"
      data-player-panel="v1"
      data-player-panel-embed={embedMode}
    >
      {!isRail ? (
        <div className="border-b border-border px-4 py-2 text-xs text-muted-foreground">
          {characterPublicId
            ? t('sagaSession.session.playerPanel.headerMetaWithCharacter', {
                sagaId: sagaPublicId,
                sessionId: sessionPublicId,
                characterId: characterPublicId,
              })
            : t('sagaSession.session.playerPanel.headerMeta', {
                sagaId: sagaPublicId,
                sessionId: sessionPublicId,
              })}
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div
          className={
            isRail
              ? 'flex flex-col gap-3 p-3'
              : 'mx-auto flex max-w-3xl flex-col gap-4 p-4 md:p-6'
          }
        >
          <PlayerPanelStatusBanner
            kind={model.connection}
            label={model.connectionLabel}
            detail={model.connectionDetail}
            onResync={() => {
              void resync();
            }}
          />

          {!isRail ? (
            <SharedScenePresentationView
              presentation={model.scenePresentation}
              sceneIdFallback={model.sceneId}
              compact
            />
          ) : null}

          <header className="flex flex-wrap items-start gap-4">
            <div className="h-20 w-20 shrink-0 overflow-hidden rounded-md border border-border bg-muted">
              {model.portraitUrl ? (
                <img
                  src={model.portraitUrl}
                  alt={t('sagaSession.session.playerPanel.portraitAlt', {
                    name: model.characterName,
                  })}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xs text-muted-foreground">
                  {t('sagaSession.session.playerPanel.portraitPlaceholder')}
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <h1 className="text-2xl font-semibold text-foreground">{model.characterName}</h1>
              <p className="text-sm text-muted-foreground">
                {t('sagaSession.session.playerPanel.characterSubtitle', {
                  level: model.level,
                  classLabel: model.classLabel,
                  raceLabel: model.raceLabel,
                })}
              </p>
              <p className="text-xs text-muted-foreground">
                {t('sagaSession.session.playerPanel.scenePrefix', {
                  scene: model.sceneId ?? '—',
                })}
                {model.combatActive ? ` · ${t('sagaSession.session.playerPanel.combatActive')}` : ''}
                {model.encounterRound !== null
                  ? ` · ${t('sagaSession.session.playerPanel.roundLabel', {
                      round: model.encounterRound,
                    })}`
                  : ''}
                {model.encounterCurrentName
                  ? ` · ${t('sagaSession.session.playerPanel.turnLabel', {
                      name: model.encounterCurrentName,
                    })}`
                  : ''}
                {model.encounterIsMyTurn ? ` · ${t('sagaSession.session.playerPanel.yourTurn')}` : ''}
                {model.checkTarget !== null
                  ? ` · ${t('sagaSession.session.playerPanel.targetValue', {
                      target: model.checkTarget,
                    })}`
                  : ''}
              </p>
            </div>
          </header>

          <section
            aria-label={t('sagaSession.session.playerPanel.combatStatsAria')}
            className="grid grid-cols-2 gap-3 sm:grid-cols-4"
          >
            <StatChip
              label={t('sagaSession.session.playerPanel.hpShort')}
              value={`${model.hpCurrent}/${model.hpMax}`}
            />
            <StatChip
              label={t('editors.character.stats.defense')}
              value={String(model.defense)}
            />
            <StatChip
              label={t('sagaSession.session.playerPanel.driveLabel')}
              value={String(model.drive)}
            />
            <StatChip
              label={
                model.momentumShared
                  ? t('sagaSession.session.playerPanel.momentumShared')
                  : t('sagaSession.session.playerPanel.momentumLabel')
              }
              value={String(model.momentum)}
            />
          </section>

          <section
            aria-label={t('sagaSession.session.playerPanel.lifeStatusTitle')}
            className="space-y-1"
            data-death-lifecycle-player="v1"
            data-life-status={model.lifeStatus}
          >
            <h2 className="text-sm font-medium text-foreground">
              {t('sagaSession.session.playerPanel.lifeStatusTitle')}
            </h2>
            <p className="text-sm tabular-nums" data-death-lifecycle-player-label>
              {model.lifeLabel}
              {model.life && model.life.status === 'downed'
                ? ` · ${t('sagaSession.session.playerPanel.dyingLevel', {
                    level: model.life.dyingLevel,
                  })}`
                : ''}
              {model.lifeStatus === 'dead'
                ? ` — ${t('sagaSession.session.playerPanel.deadHint')}`
                : ''}
            </p>
          </section>

          <section
            aria-label={t('sagaSession.session.playerPanel.resistancesTitle')}
            className="space-y-2"
          >
            <h2 className="text-sm font-medium text-foreground">
              {t('sagaSession.session.playerPanel.resistancesTitle')}
            </h2>
            {model.resistances.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t('sagaSession.session.playerPanel.noResistances')}
              </p>
            ) : (
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {model.resistances.map((line) => (
                  <li
                    key={line.key}
                    className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm"
                  >
                    <span>{line.label}</span>
                    <span className="font-medium tabular-nums">{line.value}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section
            aria-label={t('sagaSession.session.playerPanel.attributesTitle')}
            className="space-y-2"
          >
            <h2 className="text-sm font-medium text-foreground">
              {t('sagaSession.session.playerPanel.attributesTitle')}
            </h2>
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {model.attributes.map((attr) => (
                <li
                  key={attr.key}
                  className="rounded-md border border-border px-2 py-2 text-center"
                  title={attr.label}
                >
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    {attr.shortLabel}
                  </div>
                  <div className="text-base font-semibold tabular-nums">{attr.value}</div>
                </li>
              ))}
            </ul>
          </section>

          <section
            aria-label={t('sagaSession.session.playerPanel.skillsTitle')}
            className="space-y-2"
          >
            <h2 className="text-sm font-medium text-foreground">
              {t('sagaSession.session.playerPanel.skillsTitle')}
            </h2>
            {model.skills.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t('sagaSession.session.playerPanel.noSkills')}
              </p>
            ) : (
              <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                {model.skills.map((skill) => (
                  <li
                    key={skill.key}
                    className="flex items-center justify-between rounded-md border border-border/70 px-3 py-1.5 text-sm"
                  >
                    <span>{skill.label}</span>
                    <span className="tabular-nums text-muted-foreground">{skill.rank}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section
            aria-label={t('sagaSession.session.playerPanel.checkSectionAria')}
            className="space-y-2 rounded-md border border-border p-3"
            data-shared-rolls="v1"
          >
            <h2 className="text-sm font-medium text-foreground">
              {t('sagaSession.session.playerPanel.checkTitle')}
            </h2>
            <p className="text-xs text-muted-foreground">
              {t('sagaSession.session.playerPanel.checkHint')}
            </p>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-[10rem] flex-1 space-y-1">
                <label className="text-xs text-muted-foreground" htmlFor="player-panel-skill">
                  {t('sagaSession.session.playerPanel.skillLabel')}
                </label>
                <Select
                  value={effectiveSkill}
                  onValueChange={setSelectedSkill}
                  disabled={!model.canAttemptCheck || skillOptions.length === 0}
                >
                  <SelectTrigger id="player-panel-skill">
                    <SelectValue
                      placeholder={t('sagaSession.session.playerPanel.skillPlaceholder')}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {skillOptions.map((skill) => (
                      <SelectItem key={skill.key} value={skill.key}>
                        {skill.label} ({skill.rank})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-[8rem] space-y-1">
                <label className="text-xs text-muted-foreground" htmlFor="player-panel-mode">
                  {t('sagaSession.session.playerPanel.modeLabel')}
                </label>
                <Select
                  value={selectedMode}
                  onValueChange={(value) => setSelectedMode(value as RollMode)}
                  disabled={!model.canAttemptCheck}
                >
                  <SelectTrigger id="player-panel-mode">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="normal">
                      {t('sagaSession.session.playerPanel.modeNormal')}
                    </SelectItem>
                    <SelectItem value="advantage">
                      {t('common.liveTools.player.toggles.advantage')}
                    </SelectItem>
                    <SelectItem value="disadvantage">
                      {t('common.liveTools.player.toggles.disadvantage')}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <label className="flex items-center gap-2 pb-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={useDrive}
                  disabled={!model.canAttemptCheck || model.drive < 1}
                  onChange={(event) => setUseDrive(event.target.checked)}
                />
                {t('sagaSession.session.playerPanel.driveReroll')}
              </label>
              <Button
                type="button"
                className="min-h-11"
                disabled={!model.canAttemptCheck || !effectiveSkill || checkBusy}
                onClick={() => {
                  void onCheck();
                }}
                data-player-check-roll
              >
                {checkBusy
                  ? t('sagaSession.session.playerPanel.sending')
                  : t('sagaSession.session.playerPanel.rollCheck')}
              </Button>
            </div>
            {checkMessage ? (
              <p className="text-xs text-muted-foreground" role="status">
                {checkMessage}
              </p>
            ) : null}
            {model.lastRoll ? (
              <div
                className="rounded-md border border-border/80 bg-muted/20 px-3 py-2 text-sm"
                data-last-shared-roll="true"
                role="status"
              >
                <p className="font-medium text-foreground">
                  {t('sagaSession.session.playerPanel.lastRollTitle', {
                    grade: t(gradeLabelKey(model.lastRoll.grade)),
                  })}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t('sagaSession.session.playerPanel.lastRollSummary', {
                    skill: model.lastRoll.skill,
                    mode: t(modeLabelKey(model.lastRoll.mode)),
                    total: model.lastRoll.total,
                  })}
                  {!hideLastRollTarget
                    ? ` ${t('sagaSession.session.playerPanel.lastRollTarget', {
                        target: model.lastRoll.target,
                      })}`
                    : ''}
                  {model.lastRoll.natural !== null
                    ? ` · ${t('sagaSession.session.playerPanel.lastRollDie', {
                        natural: model.lastRoll.natural,
                      })}`
                    : ''}
                  {model.lastRoll.driveSpent > 0
                    ? ` · ${t('sagaSession.session.playerPanel.lastRollDriveSpent')}`
                    : ''}
                </p>
              </div>
            ) : null}
          </section>

          {!hideGroupCheckBanner && activeGroupCheck ? (
            <GroupCheckBanner
              key={activeGroupCheck.id}
              prompt={activeGroupCheck}
              characterPublicId={model.characterPublicId}
              characterId={model.characterId}
              selfUserId={selfUserId}
              driveAvailable={model.drive}
              canRoll={model.canAttemptCheck}
              errorDetail={commandError}
              onAnswerGroupCheck={answerGroupCheck}
            />
          ) : null}

          <DiceConsole
            disabled={!model.canAttemptCheck}
            compact={isRail}
            errorDetail={commandError}
            lastCheckRollId={lastCheckEntry?.id ?? null}
            lastCheckLabel={lastCheckEntry?.skillLabel ?? lastCheckEntry?.skill ?? null}
            onRollFormula={rollFormula}
          />

          <RollFeed
            entries={rollFeed}
            role="player"
            activeGroupCheckId={activeGroupCheck?.id ?? null}
            disabled={!model.canAttemptCheck}
            onFollowUpDamage={(rollId, dmgFormula) =>
              rollFormula({
                formula: dmgFormula,
                mode: 'normal',
                label: t('sagaSession.session.playerPanel.damageLabel'),
                followUpToRollId: rollId,
              })
            }
          />

          <section
            aria-label={t('sagaSession.session.playerPanel.conditionsTitle')}
            className="space-y-2"
          >
            <h2 className="text-sm font-medium text-foreground">
              {t('sagaSession.session.playerPanel.conditionsTitle')}
            </h2>
            {model.conditions.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t('sagaSession.session.playerPanel.noConditions')}
              </p>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {model.conditions.map((condition) => (
                  <li
                    key={condition}
                    className="rounded-full border border-border px-2 py-0.5 text-xs"
                  >
                    {condition}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section
            aria-label={t('editors.character.tabs.inventory')}
            className="space-y-2"
            data-live-inventory-slot="v1"
          >
            <h2 className="text-sm font-medium text-foreground">
              {t('editors.character.tabs.inventory')}
            </h2>
            {model.inventory.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t('sagaSession.session.playerPanel.noInventory')}
              </p>
            ) : (
              <ul className="space-y-1 text-sm">
                {model.inventory.map((line) => (
                  <li key={`${line.slot}-${line.name}`} className="flex justify-between gap-2">
                    <span className="text-muted-foreground">{line.label}</span>
                    <span>{line.name}</span>
                  </li>
                ))}
              </ul>
            )}
            {isRail ? (
              <LiveInventoryControls
                sessionId={sessionId}
                access={
                  model.characterId
                    ? { role: 'player', capabilities: [], characterId: model.characterId }
                    : null
                }
                boundCharacterId={model.characterId}
                characterId={model.characterId}
              />
            ) : null}
          </section>

          <section
            aria-label={t('sagaSession.session.playerPanel.rosterAria')}
            className="space-y-2"
          >
            <h2 className="text-sm font-medium text-foreground">
              {t('sagaSession.session.playerPanel.rosterTitle')}
            </h2>
            {model.roster.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t('sagaSession.session.common.noTeammates')}
              </p>
            ) : (
              <ul className="space-y-1 text-sm">
                {model.roster.map((entry) => (
                  <li key={entry.userId} className="flex items-center justify-between gap-2">
                    <span>
                      {entry.isSelf ? t('sagaSession.session.common.you') : entry.userId.slice(0, 8)}
                      {entry.characterId ? ` · ${entry.characterId.slice(0, 8)}` : ''}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {entry.isOnline
                        ? t('sagaSession.session.common.onlineLower')
                        : t('sagaSession.session.common.offlineLower')}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="pb-4">
            <Button type="button" variant="outline" onClick={onNavigateHome}>
              {t('workspace.saga.back')}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function StatChip({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border px-3 py-2">
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold tabular-nums">{value}</div>
    </div>
  );
}
