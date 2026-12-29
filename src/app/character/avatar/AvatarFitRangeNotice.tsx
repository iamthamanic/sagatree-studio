/**
 * Compact localized warning for trait/wearable fit-range compatibility (#216 / CC-08C).
 * Location: src/app/character/avatar/AvatarFitRangeNotice.tsx
 */
import type { AvatarFitCompatibilityResult } from '../../../domains/character/avatar';
import { useLocale } from '../../../lib/i18n';

interface AvatarFitRangeNoticeProps {
  result: AvatarFitCompatibilityResult;
}

export function AvatarFitRangeNotice({ result }: AvatarFitRangeNoticeProps) {
  const { t } = useLocale();
  if (result.status === 'ready') return null;

  const tone =
    result.status === 'needs-review'
      ? 'border-amber-600/50 bg-amber-500/15 text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100'
      : 'border-red-600/50 bg-red-500/15 text-red-950 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-100';

  const message = result.versionMismatch
    ? t('editors.character.avatar.fitRange.versionMismatch')
    : result.status === 'needs-review'
      ? t('editors.character.avatar.fitRange.needsReview')
      : t('editors.character.avatar.fitRange.incompatible');

  return (
    <p
      className={`rounded-md border px-3 py-2 text-sm ${tone}`}
      data-testid="avatar-fit-range-notice"
      data-fit-status={result.status}
      role="status"
    >
      {message}
    </p>
  );
}
