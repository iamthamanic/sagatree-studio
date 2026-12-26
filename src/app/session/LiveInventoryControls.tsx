/**
 * LiveInventoryControls — Mobile-friendly inventory actions for Live Session (#372).
 * Location: src/app/session/LiveInventoryControls.tsx
 *
 * Buttons only (no drag-required). Uses Inventory V2 via useLiveInventory.
 */
import { useState } from 'react';
import { useLocale } from '../../lib/i18n';
import { Button } from '../../shared/ui/button';
import { Input } from '../../shared/ui/input';
import { Label } from '../../shared/ui/label';
import type { EquipmentSlot } from '../../domains/character/inventory-v2';
import type { LiveSessionAccess } from '../../domains/session/contracts/live-session-access';
import { useLiveInventory } from './hooks/useLiveInventory';

type LiveInventoryControlsProps = {
  sessionId: string | null;
  access: LiveSessionAccess | null;
  boundCharacterId: string | null;
  characterId: string | null;
};

export function LiveInventoryControls({
  sessionId,
  access,
  boundCharacterId,
  characterId,
}: LiveInventoryControlsProps) {
  const { t } = useLocale();
  const inventory = useLiveInventory({ sessionId, access, boundCharacterId });
  const [instanceId, setInstanceId] = useState('');
  const [slot, setSlot] = useState<EquipmentSlot>('mainHand');
  const [message, setMessage] = useState<string | null>(null);

  if (!characterId) {
    return (
      <p className="text-xs text-muted-foreground" data-live-inventory-controls="empty">
        {t('sagaSession.combat.inventory.noCharacter')}
      </p>
    );
  }

  return (
    <div className="space-y-2" data-live-inventory-controls="v1">
      <p className="text-xs text-muted-foreground">
        {t('sagaSession.combat.inventory.description')}
      </p>
      <div className="space-y-1">
        <Label htmlFor="live-inv-instance" className="text-xs">
          {t('sagaSession.combat.inventory.instanceIdLabel')}
        </Label>
        <Input
          id="live-inv-instance"
          className="min-h-11"
          value={instanceId}
          onChange={(e) => setInstanceId(e.target.value)}
          placeholder={t('sagaSession.combat.inventory.instanceIdPlaceholder')}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          className="min-h-11"
          disabled={inventory.isBusy || !instanceId}
          onClick={() => {
            void (async () => {
              const ok = await inventory.run({
                op: 'equip',
                characterId,
                instanceId,
                equipmentSlot: slot,
              });
              setMessage(ok ? t('sagaSession.combat.inventory.equipped') : inventory.error);
            })();
          }}
        >
          {t('sagaSession.combat.inventory.equipButton')}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={inventory.isBusy}
          onClick={() => {
            void (async () => {
              const ok = await inventory.run({
                op: 'unequip',
                characterId,
                equipmentSlot: slot,
              });
              setMessage(ok ? t('sagaSession.combat.inventory.unequipped') : inventory.error);
            })();
          }}
        >
          {t('sagaSession.combat.inventory.unequipButton')}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={inventory.isBusy || !instanceId}
          onClick={() => {
            void (async () => {
              const ok = await inventory.run({
                op: 'consume',
                characterId,
                instanceId,
              });
              setMessage(ok ? t('sagaSession.combat.inventory.consumed') : inventory.error);
            })();
          }}
        >
          {t('sagaSession.combat.inventory.consumeButton')}
        </Button>
      </div>
      <div className="space-y-1">
        <Label htmlFor="live-inv-slot" className="text-xs">
          {t('sagaSession.combat.inventory.slotLabel')}
        </Label>
        <select
          id="live-inv-slot"
          className="select select-bordered select-sm min-h-11 w-full"
          value={slot}
          onChange={(e) => setSlot(e.target.value as EquipmentSlot)}
        >
          {(
            [
              'mainHand',
              'offHand',
              'head',
              'body',
              'feet',
              'accessory1',
              'accessory2',
              'special',
            ] as const
          ).map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>
      {message ? (
        <p className="text-xs text-muted-foreground" role="status">
          {message}
        </p>
      ) : null}
      {inventory.error ? (
        <p className="text-xs text-destructive" role="alert">
          {inventory.error}
        </p>
      ) : null}
    </div>
  );
}
