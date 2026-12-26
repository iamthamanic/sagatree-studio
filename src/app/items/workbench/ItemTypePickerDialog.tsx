/**
 * ItemTypePickerDialog — Hick-law type entry modal for Item Workbench (#139).
 * Location: src/app/items/workbench/ItemTypePickerDialog.tsx
 */
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../../shared/ui/dialog';
import { WORKBENCH_TYPE_ENTRIES } from './workbenchLabels';
import type { WorkbenchTypeEntry } from './workbenchForm';
import { useLocale } from '../../../lib/i18n';

export interface ItemTypePickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (entry: WorkbenchTypeEntry) => void;
}

export function ItemTypePickerDialog({ open, onOpenChange, onSelect }: ItemTypePickerDialogProps) {
  const { t } = useLocale();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90dvh] w-[calc(100%-1rem)] overflow-y-auto sm:max-w-2xl"
        data-item-workbench-type-picker
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{t('libraryItems.itemWorkbench.typePicker.title')}</DialogTitle>
          <DialogDescription>
            {t('libraryItems.itemWorkbench.typePicker.description')}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {WORKBENCH_TYPE_ENTRIES.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className="flex min-h-11 flex-col items-start gap-0.5 rounded-lg border border-border/70 bg-background px-4 py-3 text-left transition hover:border-primary/60 hover:bg-muted/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => {
                // Single click: parent closes modal + switches to forge atomically.
                onSelect(entry);
              }}
              data-item-workbench-type-option={entry.id}
            >
              <span className="font-medium">{t(`libraryItems.itemWorkbench.typeEntry.${entry.id}.label`)}</span>
              <span className="text-xs text-muted-foreground">{t(`libraryItems.itemWorkbench.typeEntry.${entry.id}.desc`)}</span>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
