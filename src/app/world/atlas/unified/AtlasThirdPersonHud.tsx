/**
 * AtlasThirdPersonHud — Floating overlay bar while walking in Third-Person (`Spaziergang`) mode.
 * Location: src/app/world/atlas/unified/AtlasThirdPersonHud.tsx
 */
import { PersonSimpleWalk, SignOut } from '@phosphor-icons/react';
import { useLocale } from '../../../../lib/i18n';

export type ThirdPersonAvatarChoice = 'feminine' | 'masculine' | 'neutral';

export function AtlasThirdPersonHud(props: {
  readonly avatarId: ThirdPersonAvatarChoice;
  readonly onSelectAvatar: (avatarId: ThirdPersonAvatarChoice) => void;
  readonly onExit: () => void;
}) {
  const { t } = useLocale();
  const choices: ReadonlyArray<{ readonly id: ThirdPersonAvatarChoice; readonly label: string }> = [
    { id: 'feminine', label: t('editors.atlas.walkAvatarMira') },
    { id: 'masculine', label: t('editors.atlas.walkAvatarMasculine') },
    { id: 'neutral', label: t('editors.atlas.walkAvatarNeutral') },
  ];

  return (
    <div
      data-atlas-third-person-hud
      role="region"
      aria-label={t('editors.atlas.cameraWalk')}
      className="pointer-events-auto absolute bottom-24 left-1/2 z-20 flex max-w-[calc(100vw-1.5rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-xl border border-border bg-card/95 px-2.5 py-1.5 text-foreground backdrop-blur-sm sm:bottom-20"
    >
      <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
        <PersonSimpleWalk className="size-4 shrink-0 text-primary" weight="regular" aria-hidden />
        <span>{t('editors.atlas.cameraWalk')}</span>
      </div>

      <div className="hidden h-5 w-px bg-border sm:block" aria-hidden />

      <div
        className="flex items-center rounded-lg border border-border bg-background p-0.5"
        role="group"
        aria-label={t('editors.atlas.walkAvatarAria')}
      >
        {choices.map((c) => {
          const active = props.avatarId === c.id;
          return (
            <button
              key={c.id}
              type="button"
              data-atlas-tp-avatar={c.id}
              aria-pressed={active}
              onClick={() => props.onSelectAvatar(c.id)}
              className={`min-h-11 min-w-11 rounded-md px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                active
                  ? 'bg-primary text-primary-foreground hover:bg-accent hover:text-accent-foreground'
                  : 'text-foreground/80 hover:bg-accent hover:text-accent-foreground'
              }`}
            >
              {c.label}
            </button>
          );
        })}
      </div>

      <span className="hidden text-[11px] text-muted-foreground md:inline">
        {t('editors.atlas.walkHint')}
      </span>

      <button
        type="button"
        data-atlas-tp-exit
        onClick={props.onExit}
        className="flex min-h-11 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold text-foreground transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <SignOut className="size-4 shrink-0" weight="regular" aria-hidden />
        <span>{t('editors.atlas.walkExit')}</span>
      </button>
    </div>
  );
}
