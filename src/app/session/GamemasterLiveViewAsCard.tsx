/**
 * GamemasterLiveViewAsCard — GM / View-as-Player knowledge projection toggle card.
 */
import { useLocale } from '../../lib/i18n';
import { Button } from '../../shared/ui/button';
import { Input } from '../../shared/ui/input';
import { Label } from '../../shared/ui/label';
import type { ViewAsMode } from './gm-live-helpers';

export function GamemasterLiveViewAsCard({
  viewAs,
  viewAsCharacterId,
  onViewAsChange,
  onCharacterIdChange,
}: {
  readonly viewAs: ViewAsMode;
  readonly viewAsCharacterId: string;
  readonly onViewAsChange: (mode: ViewAsMode) => void;
  readonly onCharacterIdChange: (value: string) => void;
}) {
  const { t } = useLocale();
  return (
    <div className="space-y-2 rounded-xl border border-border bg-card p-3">
      <Label className="text-xs font-semibold">{t('sagaSession.live.viewAsLabel')}</Label>
      <div className="flex gap-2" role="group" aria-label={t('sagaSession.live.viewAsAria')}>
        <Button
          type="button"
          size="sm"
          className="min-h-11 flex-1"
          variant={viewAs === 'gm' ? 'default' : 'outline'}
          aria-pressed={viewAs === 'gm'}
          onClick={() => onViewAsChange('gm')}
        >
          {t('sagaSession.live.viewAsGm')}
        </Button>
        <Button
          type="button"
          size="sm"
          className="min-h-11 flex-1"
          variant={viewAs === 'player' ? 'default' : 'outline'}
          aria-pressed={viewAs === 'player'}
          onClick={() => onViewAsChange('player')}
        >
          {t('sagaSession.live.viewAsPlayer')}
        </Button>
      </div>
      {viewAs === 'player' ? (
        <div className="space-y-1">
          <Label htmlFor="view-as-character" className="text-xs">
            {t('sagaSession.live.viewAsCharacterIdLabel')}
          </Label>
          <Input
            id="view-as-character"
            className="min-h-11 w-full min-w-0 text-xs"
            value={viewAsCharacterId}
            onChange={(e) => onCharacterIdChange(e.target.value.trim())}
            placeholder={t('sagaSession.live.viewAsCharacterIdPlaceholder')}
            data-gm-view-as-character
          />
          <p className="text-[10px] text-muted-foreground">
            {t('sagaSession.live.viewAsHint')}
          </p>
        </div>
      ) : null}
    </div>
  );
}
