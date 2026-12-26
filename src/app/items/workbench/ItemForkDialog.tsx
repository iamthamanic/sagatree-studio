/**
 * ItemForkDialog — fork Core/builtin into Personal or World (#139).
 * Location: src/app/items/workbench/ItemForkDialog.tsx
 */
import { useState } from 'react';
import { Button } from '../../../shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../shared/ui/dialog';
import { Label } from '../../../shared/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';
import type { ForkDefinitionTarget } from '../../../infrastructure/inventory/item-catalog-service';
import type { WorldProfileVm } from '../../../domains/world/contracts/world.types';
import { useLocale } from '../../../lib/i18n';

export interface ItemForkDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  worlds: WorldProfileVm[];
  saving: boolean;
  onConfirm: (target: ForkDefinitionTarget) => void;
}

export function ItemForkDialog({
  open,
  onOpenChange,
  worlds,
  saving,
  onConfirm,
}: ItemForkDialogProps) {
  const { t } = useLocale();
  const [scope, setScope] = useState<'personal' | 'world'>('personal');
  const [worldProfileId, setWorldProfileId] = useState('');
  const [error, setError] = useState('');

  const handleConfirm = () => {
    if (scope === 'personal') {
      onConfirm({ scope: 'personal' });
      return;
    }
    if (!worldProfileId) {
      setError(t('libraryItems.itemWorkbench.fork.worldRequiredError'));
      return;
    }
    setError('');
    onConfirm({ scope: 'world', worldProfileId });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-item-workbench-fork>
        <DialogHeader>
          <DialogTitle>{t('libraryItems.itemWorkbench.fork.title')}</DialogTitle>
          <DialogDescription>
            {t('libraryItems.itemWorkbench.fork.description')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label>{t('libraryItems.itemWorkbench.fork.targetLabel')}</Label>
            <Select
              value={scope}
              onValueChange={(value) => setScope(value === 'world' ? 'world' : 'personal')}
            >
              <SelectTrigger className="h-11 min-h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="personal">{t('libraryItems.itemWorkbench.scope.personal')}</SelectItem>
                <SelectItem value="world">{t('libraryItems.itemWorkbench.scope.world')}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {scope === 'world' && (
            <div className="space-y-2">
              <Label>{t('libraryItems.itemWorkbench.availability.worldRequired')}</Label>
              <Select value={worldProfileId || undefined} onValueChange={setWorldProfileId}>
                <SelectTrigger className="h-11 min-h-11">
                  <SelectValue placeholder={t('libraryItems.itemWorkbench.availability.worldPlaceholder')} />
                </SelectTrigger>
                <SelectContent>
                  {worlds.map((world) => (
                    <SelectItem key={world.id} value={world.id}>
                      {world.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-11 min-h-11"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            {t('common.actions.cancel')}
          </Button>
          <Button
            type="button"
            className="h-11 min-h-11"
            onClick={handleConfirm}
            disabled={saving}
            data-item-workbench-fork-confirm
          >
            {saving ? t('libraryItems.itemWorkbench.fork.submitting') : t('libraryItems.itemWorkbench.fork.submit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
