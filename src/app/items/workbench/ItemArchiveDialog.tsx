/**
 * ItemArchiveDialog — archive confirmation; instances remain resolvable (#139).
 * Location: src/app/items/workbench/ItemArchiveDialog.tsx
 */
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../../shared/ui/alert-dialog';
import { useLocale } from '../../../lib/i18n';

export interface ItemArchiveDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  saving: boolean;
}

export function ItemArchiveDialog({
  open,
  onOpenChange,
  onConfirm,
  saving,
}: ItemArchiveDialogProps) {
  const { t } = useLocale();
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent data-item-workbench-archive>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('libraryItems.itemWorkbench.archive.title')}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('libraryItems.itemWorkbench.archive.description')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="h-11 min-h-11" disabled={saving}>
            {t('common.actions.cancel')}
          </AlertDialogCancel>
          <AlertDialogAction
            className="h-11 min-h-11"
            disabled={saving}
            onClick={(event) => {
              event.preventDefault();
              onConfirm();
            }}
            data-item-workbench-archive-confirm
          >
            {saving ? t('libraryItems.itemWorkbench.archive.submitting') : t('libraryItems.itemWorkbench.archive.submit')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
