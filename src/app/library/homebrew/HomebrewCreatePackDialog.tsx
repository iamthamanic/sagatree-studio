/**
 * HomebrewCreatePackDialog — Create pack modal with starter picker and Geisterjäger dedup banner.
 * Location: src/app/library/homebrew/HomebrewCreatePackDialog.tsx
 */
import type { HomebrewPackRecord } from '../../../domains/homebrew';
import { useLocale } from '../../../lib/i18n';
import { Button } from '../../../shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../shared/ui/dialog';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import { Textarea } from '../../../shared/ui/textarea';
import { StarterPackPicker } from './HomebrewVisualPickers';

export interface HomebrewCreatePackDialogProps {
  readonly open: boolean;
  readonly name: string;
  readonly description: string;
  readonly starter: 'blank' | 'geisterjaeger';
  readonly isCreating: boolean;
  readonly existingGeisterjaegerPack?: HomebrewPackRecord;
  readonly onOpenChange: (open: boolean) => void;
  readonly onNameChange: (next: string) => void;
  readonly onDescriptionChange: (next: string) => void;
  readonly onStarterChange: (next: 'blank' | 'geisterjaeger') => void;
  readonly onSubmit: () => void;
  readonly onOpenExisting: (publicId: string) => void;
}

export function HomebrewCreatePackDialog({
  open,
  name,
  description,
  starter,
  isCreating,
  existingGeisterjaegerPack,
  onOpenChange,
  onNameChange,
  onDescriptionChange,
  onStarterChange,
  onSubmit,
  onOpenExisting,
}: HomebrewCreatePackDialogProps) {
  const { t } = useLocale();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('homebrew.create.title')}</DialogTitle>
          <DialogDescription>{t('homebrew.create.description')}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="hb-create-name">{t('homebrew.create.nameLabel')}</Label>
            <Input
              id="hb-create-name"
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder={t('homebrew.create.namePlaceholder')}
              className="min-h-11"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="hb-create-desc">{t('homebrew.create.descLabel')}</Label>
            <Textarea
              id="hb-create-desc"
              value={description}
              onChange={(e) => onDescriptionChange(e.target.value)}
              placeholder={t('homebrew.create.descPlaceholder')}
              rows={3}
            />
          </div>
          <div className="space-y-1.5">
            <Label>{t('homebrew.create.starterLabel')}</Label>
            <StarterPackPicker
              value={starter}
              ariaLabel={t('homebrew.create.starterLabel')}
              onChange={onStarterChange}
            />
            {starter === 'geisterjaeger' && existingGeisterjaegerPack ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-accent/50 bg-accent/10 px-3 py-2 text-xs text-foreground">
                <span>{t('homebrew.geisterjaeger.alreadyExistsToast')}</span>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 hover:text-[#7F5109] dark:hover:text-accent"
                  onClick={() => {
                    onOpenChange(false);
                    onOpenExisting(existingGeisterjaegerPack.publicId);
                  }}
                >
                  {t('homebrew.actions.openGeisterjaeger')}
                </Button>
              </div>
            ) : null}
          </div>
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 hover:text-[#7F5109] dark:hover:text-accent"
            onClick={() => onOpenChange(false)}
          >
            {t('homebrew.actions.cancel')}
          </Button>
          <Button
            type="button"
            className="min-h-11"
            disabled={isCreating || !name.trim()}
            onClick={onSubmit}
          >
            {t('homebrew.actions.create')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
