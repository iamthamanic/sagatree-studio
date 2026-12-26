/**
 * copyLibraryField — clipboard helper + localized toast for Library corner menus.
 * Location: src/app/library/copyLibraryField.ts
 */
import { toast } from 'sonner';
import type { useLocale } from '../../lib/i18n';

export async function copyLibraryField(
  label: string,
  value: string,
  t: ReturnType<typeof useLocale>['t'],
): Promise<boolean> {
  const text = value.trim();
  if (!text) {
    toast.error(t('libraryItems.common.copyFailed', { label }));
    return false;
  }
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      toast.success(t('libraryItems.common.copied', { label }));
      return true;
    }
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
    toast.success(t('libraryItems.common.copied', { label }));
    return true;
  } catch {
    toast.error(t('libraryItems.common.copyFailed', { label }));
    return false;
  }
}
