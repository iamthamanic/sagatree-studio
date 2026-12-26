/**
 * RulesetsTest — Vertical-slice screen listing official rulesets (catalog smoke UI).
 * Location: src/app/rulesets/RulesetsTest.tsx
 */
import {
  CircleNotch
} from '@phosphor-icons/react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../shared/ui/card';
import { useLocale } from '../../lib/i18n';
import { useOfficialRulesets } from './hooks/useRulesets';

export function RulesetsTest() {
  const { t } = useLocale();
  const { rulesets, loading, error } = useOfficialRulesets();

  if (loading) {
    return (
      <div className="p-8 flex items-center justify-center">
        <CircleNotch className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-8">
        <Card className="border-destructive">
          <CardHeader>
            <CardTitle className="text-destructive">{t('libraryItems.rulesets.loadErrorTitle')}</CardTitle>
            <CardDescription>{error.message}</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-8">
      <div className="max-w-4xl mx-auto">
        <h1 className="mb-2">{t('libraryItems.rulesets.title')}</h1>
        <p className="text-muted-foreground mb-6">
          {rulesets.length === 1
            ? t('libraryItems.rulesets.countOne', { count: rulesets.length })
            : t('libraryItems.rulesets.countMany', { count: rulesets.length })}
        </p>

        <div className="grid gap-4">
          {rulesets.map((ruleset) => (
            <Card key={ruleset.id}>
              <CardHeader>
                <CardTitle>{ruleset.name}</CardTitle>
                <CardDescription>{ruleset.description || t('libraryItems.common.noDescription')}</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-2 text-sm">
                  <div>
                    <span className="font-medium">{t('libraryItems.rulesets.version')}</span> {ruleset.version || t('libraryItems.rulesets.notAvailable')}
                  </div>
                  <div>
                    <span className="font-medium">{t('libraryItems.rulesets.attributes')}</span>{' '}
                    {ruleset.attributes_config.primary.join(', ')}
                  </div>
                  <div>
                    <span className="font-medium">{t('libraryItems.rulesets.classes')}</span>{' '}
                    {ruleset.classes_config.map((c) => c.name).join(', ')}
                  </div>
                  <div>
                    <span className="font-medium">{t('libraryItems.rulesets.races')}</span>{' '}
                    {ruleset.races_config.map((r) => r.name).join(', ')}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
