/**
 * LoreWorldSettingsBar — compact world-agnostic setting metadata bar & GM editor (LORE-01).
 * Location: src/app/lorekeeper/workspace/LoreWorldSettingsBar.tsx
 */
import { useEffect, useState } from 'react';
import { Check, GlobeHemisphereWest, SlidersHorizontal, X } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';
import { useLocale } from '../../../lib/i18n';
import {
  WORLD_NAMING_STYLE_TAGS,
  WORLD_SETTING_GENRES,
  WORLD_SETTING_PRESETS,
  defaultCurrencyForGenre,
  type WorldNamingStyleTag,
  type WorldSettingGenre,
} from '../../../domains/world';
import type { LoreWorldSettings } from '../../../domains/lorekeeper';
import * as loreApi from '../../../infrastructure/lorekeeper/lorekeeper-service';

export function LoreWorldSettingsBar({
  sagaPublicId,
  worldSettings,
  onChange,
}: {
  sagaPublicId: string;
  worldSettings: LoreWorldSettings;
  onChange: (next: LoreWorldSettings) => void;
}) {
  const { locale, t } = useLocale();
  const [open, setOpen] = useState(false);
  const [genre, setGenre] = useState<WorldSettingGenre>(worldSettings.settingGenre);
  const [currency, setCurrency] = useState(worldSettings.currencyLabel);
  const [tags, setTags] = useState<WorldNamingStyleTag[]>([...worldSettings.namingStyleTags]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setGenre(worldSettings.settingGenre);
    setCurrency(worldSettings.currencyLabel);
    setTags([...worldSettings.namingStyleTags]);
  }, [worldSettings]);

  const toggleTag = (tag: WorldNamingStyleTag) => {
    setTags((prev) => (prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag]));
  };

  const applyPreset = (presetId: string) => {
    const preset = WORLD_SETTING_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setGenre(preset.settingGenre);
    setCurrency(preset.currencyLabel);
    setTags([...preset.namingStyleTags]);
  };

  const resetDraft = () => {
    setGenre(worldSettings.settingGenre);
    setCurrency(worldSettings.currencyLabel);
    setTags([...worldSettings.namingStyleTags]);
  };

  const save = async () => {
    setSaving(true);
    try {
      const updated = await loreApi.updateWorldSettings(sagaPublicId, {
        settingGenre: genre,
        currencyLabel: currency.trim() || defaultCurrencyForGenre(genre),
        namingStyleTags: tags,
      });
      onChange(updated);
      setOpen(false);
      toast.success(t('common.lore.worldSettings.saved'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('common.actions.error'));
    } finally {
      setSaving(false);
    }
  };

  const editorId = `lore-world-settings-editor-${worldSettings.worldId}`;

  return (
    <div
      className="lore-note-card w-full min-w-0 space-y-3 p-3"
      data-testid="lore-world-settings-bar"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="lore-icon-well">
            <GlobeHemisphereWest size={16} weight="regular" aria-hidden />
          </span>
          <span
            className="truncate text-sm font-semibold text-foreground"
            title={worldSettings.title}
          >
            {worldSettings.title}
          </span>
          <Badge
            variant="outline"
            className="border-primary/40 bg-primary/10 text-cyan-800 dark:text-primary"
          >
            {worldSettings.settingGenre}
          </Badge>
          <Badge variant="secondary">{worldSettings.currencyLabel}</Badge>
          {worldSettings.namingStyleTags.map((tag) => (
            <Badge key={tag} variant="outline" className="text-xs text-muted-foreground">
              #{tag}
            </Badge>
          ))}
        </div>
        {worldSettings.canEdit ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 gap-1.5"
            aria-expanded={open}
            aria-controls={open ? editorId : undefined}
            data-testid="lore-world-settings-toggle"
            onClick={() => {
              if (open) resetDraft();
              setOpen((v) => !v);
            }}
          >
            <SlidersHorizontal size={16} weight="regular" aria-hidden />
            {open ? t('common.actions.close') : t('common.lore.worldSettings.edit')}
          </Button>
        ) : null}
      </div>

      {open && worldSettings.canEdit ? (
        <div
          id={editorId}
          className="space-y-3 border-t border-border/70 pt-3"
          data-testid="lore-world-settings-editor"
        >
          <div className="space-y-1.5" role="group" aria-label={t('common.lore.worldSettings.presets')}>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t('common.lore.worldSettings.presets')}
            </p>
            <div className="flex flex-wrap gap-2">
              {WORLD_SETTING_PRESETS.map((preset) => (
                <Button
                  key={preset.id}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11"
                  data-testid={`lore-preset-${preset.id}`}
                  onClick={() => applyPreset(preset.id)}
                >
                  {locale === 'en' ? preset.labelEn : preset.labelDe}
                </Button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 @[32rem]:grid-cols-2">
            <div className="lore-field">
              <span>{t('common.lore.worldSettings.genre')}</span>
              <Select value={genre} onValueChange={(v) => setGenre(v as WorldSettingGenre)}>
                <SelectTrigger
                  className="min-h-11"
                  aria-label={t('common.lore.worldSettings.genre')}
                  data-testid="lore-world-genre-select"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {WORLD_SETTING_GENRES.map((g) => (
                    <SelectItem key={g} value={g}>
                      {g}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <label className="lore-field">
              <span>{t('common.lore.worldSettings.currency')}</span>
              <Input
                value={currency}
                data-testid="lore-world-currency-input"
                maxLength={40}
                className="min-h-11 border-border"
                onChange={(e) => setCurrency(e.target.value)}
              />
            </label>
          </div>

          <div className="space-y-1.5" role="group" aria-label={t('common.lore.worldSettings.namingTags')}>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t('common.lore.worldSettings.namingTags')}
            </p>
            <div className="flex flex-wrap gap-2">
              {WORLD_NAMING_STYLE_TAGS.map((tag) => {
                const active = tags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={active}
                    data-testid={`lore-naming-tag-${tag}`}
                    onClick={() => toggleTag(tag)}
                    className={`min-h-11 rounded-md border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      active
                        ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                        : 'border-border bg-background text-foreground hover:border-accent hover:bg-accent/10 hover:text-foreground'
                    }`}
                  >
                    #{tag}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="min-h-11 gap-1.5"
              disabled={saving}
              data-testid="lore-world-settings-save"
              onClick={() => void save()}
            >
              <Check size={16} weight="regular" aria-hidden />
              {t('common.actions.save')}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 gap-1.5"
              onClick={() => {
                resetDraft();
                setOpen(false);
              }}
            >
              <X size={16} weight="regular" aria-hidden />
              {t('common.actions.cancel')}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
