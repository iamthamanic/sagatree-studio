/**
 * GamemasterLiveViewAsCard — GM / View-as-Player knowledge projection toggle card.
 */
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
  return (
    <div className="space-y-2 rounded-xl border border-border bg-card p-3">
      <Label className="text-xs font-semibold">Ansicht</Label>
      <div className="flex gap-2" role="group" aria-label="Vorschau-Rolle">
        <Button
          type="button"
          size="sm"
          className="min-h-11 flex-1"
          variant={viewAs === 'gm' ? 'default' : 'outline'}
          aria-pressed={viewAs === 'gm'}
          onClick={() => onViewAsChange('gm')}
        >
          GM
        </Button>
        <Button
          type="button"
          size="sm"
          className="min-h-11 flex-1"
          variant={viewAs === 'player' ? 'default' : 'outline'}
          aria-pressed={viewAs === 'player'}
          onClick={() => onViewAsChange('player')}
        >
          View-as-Player
        </Button>
      </div>
      {viewAs === 'player' ? (
        <div className="space-y-1">
          <Label htmlFor="view-as-character" className="text-xs">
            Character ID (Read Projection)
          </Label>
          <Input
            id="view-as-character"
            className="min-h-11 w-full min-w-0 text-xs"
            value={viewAsCharacterId}
            onChange={(e) => onCharacterIdChange(e.target.value.trim())}
            placeholder="Charakter-ID"
            data-gm-view-as-character
          />
          <p className="text-[10px] text-muted-foreground">
            Ändert keine Membership — nur Knowledge-Projektion.
          </p>
        </div>
      ) : null}
    </div>
  );
}
