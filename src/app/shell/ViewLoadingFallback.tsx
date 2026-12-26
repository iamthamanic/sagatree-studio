/**
 * Lightweight fallback while lazy-loaded views are fetched.
 * Location: src/app/shell/ViewLoadingFallback.tsx
 */
import { useLocale } from '../../lib/i18n';
import { SagaTreeLogo } from './SagaTreeLogo';

export function ViewLoadingFallback() {
  const { t } = useLocale();
  return (
    <div className="flex min-h-[50vh] items-center justify-center" role="status" aria-live="polite" aria-busy="true">
      <div className="space-y-3 text-center">
        <SagaTreeLogo className="mx-auto h-16 w-16" />

        <p className="text-sm text-muted-foreground">{t('shellHub.loading.view')}</p>
      </div>
    </div>
  );
}
