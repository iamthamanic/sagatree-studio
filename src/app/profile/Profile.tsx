/**
 * Profile — Account settings under `/settings/:tab` + AI sub-tabs (Organize/Bild/3D/Video/Audio).
 * Location: src/app/profile/Profile.tsx
 */
import { useEffect, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../shared/ui/card';
import { Button } from '../../shared/ui/button';
import { Input } from '../../shared/ui/input';
import { Label } from '../../shared/ui/label';
import { Switch } from '../../shared/ui/switch';
import { Separator } from '../../shared/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../shared/ui/tabs';
import {
  User,
  Bell,
  Palette,
  SpeakerHigh,
  Translate,
  SignOut,
  Sparkle,
  Image,
  Cube,
  VideoCamera,
  Waveform,
  Warning,
  Check,
  Copy,
  Folders,
  Scales,
  Gauge,
} from '@phosphor-icons/react';
import { useAuth } from '../../lib/auth-context';
import { useLocale, type Locale } from '../../lib/i18n';
import { useTheme } from '../../lib/theme-provider';
import {
  detectMobileDeviceSignals,
  detectPrefersReducedMotion,
  getSolavisQualityProfile,
  isMobileOrLowMemoryDevice,
  readSolavisQualityPreference,
  resolveSolavisQualityTier,
  writeSolavisQualityPreference,
  type SolavisQualityPreference,
} from '../../lib/graphics-quality';
import { toast } from 'sonner';
import {
  pathForSettingsTab,
  parseSettingsTabFromPathname,
  useAppLocation,
  type SettingsTabId,
} from '../shell';
import { AiProviderCredentialsPanel } from './AiProviderCredentialsPanel';
import { OllamaOrganizePanel } from './OllamaOrganizePanel';
import { AccountAvatarSection } from './AccountAvatarSection';
import { LicensesAttributionDialog } from './LicensesAttributionDialog';
import {
  SRD_5_2_LICENSE,
  SRD_5_2_VERSION,
} from '../../domains/rules/dnd5e';
import { DEFERRED_SETTING_HINT_DE } from '../../domains/session/contracts/production-ux-integrity';
import { AibertoAppearanceSettings, isAibertoCompanionEnabled } from '../ai-assistant';

type AiSubTab = 'organize' | 'bild' | '3d' | 'video' | 'audio';

function readSettingsTabFromLocation(): SettingsTabId {
  if (typeof window === 'undefined') return 'profile';
  return parseSettingsTabFromPathname(window.location.pathname) ?? 'profile';
}

export function Profile() {
  const { user, signOut } = useAuth();
  const { locale, setLocale, t, supportedLocales } = useLocale();
  const { theme, setTheme } = useTheme();
  const { pathname, navigateToPath } = useAppLocation();
  const [settingsTab, setSettingsTab] = useState<SettingsTabId>(readSettingsTabFromLocation);
  const [aiSubTab, setAiSubTab] = useState<AiSubTab>('organize');
  const [userIdCopied, setUserIdCopied] = useState(false);
  const [licensesOpen, setLicensesOpen] = useState(false);
  const [graphicsPref, setGraphicsPref] = useState<SolavisQualityPreference>(() =>
    readSolavisQualityPreference(),
  );
  const mobileSignals = detectMobileDeviceSignals();
  const isMobileDetected = isMobileOrLowMemoryDevice(mobileSignals);
  const resolvedGraphicsTier = resolveSolavisQualityTier({
    requested: 'high',
    userOverride: graphicsPref,
    prefersReducedMotion: detectPrefersReducedMotion(),
    mobileDevice: mobileSignals,
  });
  const resolvedGraphicsProfile = getSolavisQualityProfile(resolvedGraphicsTier);
  const handleSelectGraphicsPref = (next: SolavisQualityPreference) => {
    setGraphicsPref(next);
    writeSolavisQualityPreference(next);
  };
  const graphicsTierLabel = (tier: SolavisQualityPreference): string => {
    if (tier === 'auto') return t('shellHub.profile.graphicsQualityAuto');
    if (tier === 'lite') return t('shellHub.profile.graphicsQualityLite');
    if (tier === 'balanced') return t('shellHub.profile.graphicsQualityBalanced');
    return t('shellHub.profile.graphicsQualityHigh');
  };

  // Keep tab + URL in sync (`/settings/ai`, legacy `/profile`, bare `/settings`).
  useEffect(() => {
    const tab = parseSettingsTabFromPathname(pathname) ?? 'profile';
    setSettingsTab(tab);
    const canonical = pathForSettingsTab(tab);
    if (pathname !== canonical) {
      navigateToPath(canonical, { replace: true });
    }
  }, [pathname, navigateToPath]);

  const handleCopyUserId = async () => {
    const id = user?.id?.trim();
    if (!id) {
      toast.error(t('shellHub.profile.userIdUnavailable'));
      return;
    }
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(id);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = id;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setUserIdCopied(true);
      toast.success(t('shellHub.profile.userIdCopied'));
      window.setTimeout(() => setUserIdCopied(false), 2000);
    } catch {
      toast.error(t('shellHub.profile.userIdCopyFailed'));
    }
  };

  const isDarkMode =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const deferredHint = locale === 'de' ? DEFERRED_SETTING_HINT_DE : t('shellHub.profile.deferredHint');

  const handleSignOut = async () => {
    await signOut();
    toast.success(t('shell.nav.logoutSuccess'));
  };

  return (
    <div className="h-full w-full overflow-y-auto">
      <div className="mx-auto max-w-2xl space-y-4 p-4 md:space-y-6 md:p-8">
        <div>
          <h1 className="text-xl md:text-2xl">{t('common.settings.title')}</h1>
          <p className="text-sm text-muted-foreground md:text-base">
            {t('common.settings.subtitle')}
          </p>
        </div>

        <Tabs
          value={settingsTab}
          onValueChange={(value) => {
            const tab = value as SettingsTabId;
            setSettingsTab(tab);
            navigateToPath(pathForSettingsTab(tab));
          }}
          className="gap-4"
          data-settings-tabs
        >
          <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1">
            <TabsTrigger value="profile" className="gap-1.5" data-settings-tab="profile">
              <User className="size-3.5" aria-hidden="true" />
              {t('common.settings.tabs.profile')}
            </TabsTrigger>
            <TabsTrigger value="appearance" className="gap-1.5" data-settings-tab="appearance">
              <Palette className="size-3.5" aria-hidden="true" />
              {t('common.settings.tabs.appearance')}
            </TabsTrigger>
            <TabsTrigger
              value="notifications"
              className="gap-1.5"
              data-settings-tab="notifications"
            >
              <Bell className="size-3.5" aria-hidden="true" />
              {t('common.settings.tabs.notifications')}
            </TabsTrigger>
            <TabsTrigger value="audio-video" className="gap-1.5" data-settings-tab="audio-video">
              <SpeakerHigh className="size-3.5" aria-hidden="true" />
              {t('common.settings.tabs.audioVideo')}
            </TabsTrigger>
            <TabsTrigger value="language" className="gap-1.5" data-settings-tab="language">
              <Translate className="size-3.5" aria-hidden="true" />
              {t('common.settings.tabs.language')}
            </TabsTrigger>
            <TabsTrigger value="ai" className="gap-1.5" data-settings-tab="ai" data-settings-tab-ai>
              <Sparkle className="size-3.5" aria-hidden="true" />
              {t('common.settings.tabs.ai')}
            </TabsTrigger>
            <TabsTrigger
              value="danger"
              className="gap-1.5 text-destructive"
              data-settings-tab="danger"
            >
              <Warning className="size-3.5" aria-hidden="true" />
              {t('common.settings.tabs.danger')}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="profile">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base md:text-lg">
                  <User className="size-5" />
                  {t('common.settings.tabs.profile')}
                </CardTitle>
                <CardDescription className="text-xs md:text-sm">
                  {t('shellHub.profile.profileDescription')}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <AccountAvatarSection />

                <Separator />

                <div className="space-y-3">
                  <div className="space-y-2">
                    <Label htmlFor="email">{t('shellHub.profile.emailLabel')}</Label>
                    <Input id="email" type="email" defaultValue={user?.email} disabled />
                    <p className="text-xs text-muted-foreground">
                      {t('shellHub.profile.emailImmutable')}
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="user-id">{t('shellHub.profile.userIdLabel')}</Label>
                    <div className="flex min-w-0 items-center gap-2">
                      <Input
                        id="user-id"
                        defaultValue={user?.id}
                        disabled
                        className="min-w-0 flex-1 font-mono text-xs sm:text-sm"
                        data-account-user-id
                      />
                      <Button
                        type="button"
                        variant="outline"
                        className="size-11 shrink-0 px-0"
                        onClick={() => void handleCopyUserId()}
                        disabled={!user?.id}
                        aria-label={t('shellHub.profile.userIdCopyAria')}
                        data-account-user-id-copy
                      >
                        {userIdCopied ? (
                          <Check className="size-4" aria-hidden />
                        ) : (
                          <Copy className="size-4" aria-hidden />
                        )}
                      </Button>
                    </div>
                  </div>
                </div>

                <Button
                  onClick={handleSignOut}
                  variant="outline"
                  className="w-full"
                  data-profile-sign-out
                >
                  <SignOut className="mr-2 size-4" />
                  {t('shell.nav.logout')}
                </Button>
              </CardContent>
            </Card>
            <Card className="mt-4">
              <CardHeader className="pb-3">
                <CardTitle className="flex flex-wrap items-center gap-2 text-base md:text-lg">
                  <Scales className="size-5 shrink-0" aria-hidden />
                  <span>{t('shellHub.licenses.cardTitle')}</span>
                </CardTitle>
                <CardDescription className="text-xs md:text-sm">
                  {t('shellHub.licenses.cardDescription')}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="font-mono text-xs text-muted-foreground">
                  {t('shellHub.licenses.srdBadge', {
                    version: SRD_5_2_VERSION,
                    license: SRD_5_2_LICENSE,
                  })}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 w-full"
                  onClick={() => setLicensesOpen(true)}
                  data-open-licenses-dialog
                >
                  <Scales className="mr-2 size-4 shrink-0" aria-hidden />
                  {t('shellHub.licenses.openButton')}
                </Button>
              </CardContent>
            </Card>
            <LicensesAttributionDialog open={licensesOpen} onOpenChange={setLicensesOpen} />
          </TabsContent>

          <TabsContent value="appearance">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base md:text-lg">
                  <Palette className="size-5" />
                  {t('common.settings.tabs.appearance')}
                </CardTitle>
                <CardDescription className="text-xs md:text-sm">
                  {t('shellHub.profile.appearanceDescription')}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium md:text-base">
                      {t('shellHub.profile.darkModeLabel')}
                    </p>
                    <p className="text-xs text-muted-foreground md:text-sm">
                      {t('shellHub.profile.darkModeDescription')}
                    </p>
                  </div>
                  <Switch
                    checked={isDarkMode}
                    onCheckedChange={(checked) => setTheme(checked ? 'dark' : 'light')}
                    aria-label={t('shell.login.darkModeToggle')}
                  />
                </div>
                <Separator />
                <div className="space-y-3" data-graphics-quality-settings="">
                  <div className="flex items-start gap-2.5">
                    <Gauge className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                    <div className="min-w-0">
                      <p className="text-sm font-medium md:text-base">
                        {t('shellHub.profile.graphicsQualityLabel')}
                      </p>
                      <p className="text-xs text-muted-foreground md:text-sm">
                        {t('shellHub.profile.graphicsQualityDescription')}
                      </p>
                    </div>
                  </div>
                  <div
                    role="radiogroup"
                    aria-label={t('shellHub.profile.graphicsQualityLabel')}
                    className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                  >
                    {(
                      [
                        { id: 'auto', descKey: 'shellHub.profile.graphicsQualityAutoDesc' },
                        { id: 'lite', descKey: 'shellHub.profile.graphicsQualityLiteDesc' },
                        { id: 'balanced', descKey: 'shellHub.profile.graphicsQualityBalancedDesc' },
                        { id: 'high', descKey: 'shellHub.profile.graphicsQualityHighDesc' },
                      ] as const
                    ).map((option) => {
                      const active = graphicsPref === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          data-graphics-quality-option={option.id}
                          onClick={() => handleSelectGraphicsPref(option.id)}
                          className={
                            active
                              ? 'flex min-h-11 w-full flex-col items-start justify-center rounded-md border border-primary bg-primary px-3 py-2 text-left text-primary-foreground transition-colors'
                              : 'flex min-h-11 w-full flex-col items-start justify-center rounded-md border border-border bg-background px-3 py-2 text-left text-foreground transition-colors hover:border-[#DBA038]'
                          }
                        >
                          <span className="text-sm font-semibold leading-tight">
                            {graphicsTierLabel(option.id)}
                          </span>
                          <span
                            className={
                              active
                                ? 'mt-0.5 text-xs text-primary-foreground/85'
                                : 'mt-0.5 text-xs text-muted-foreground'
                            }
                          >
                            {t(option.descKey)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="space-y-1 rounded-md border border-border bg-background px-3 py-2">
                    <p
                      className="font-mono text-xs leading-relaxed text-muted-foreground"
                      data-graphics-quality-resolved={resolvedGraphicsTier}
                    >
                      {t('shellHub.profile.graphicsQualityActive', {
                        tier: graphicsTierLabel(resolvedGraphicsTier),
                        dpr: String(resolvedGraphicsProfile.maxPixelRatio),
                        vram: String(resolvedGraphicsProfile.vramBudgetMb),
                      })}
                    </p>
                    {isMobileDetected && graphicsPref === 'auto' ? (
                      <p
                        className="font-mono text-xs leading-relaxed text-primary"
                        data-graphics-quality-mobile-detected=""
                      >
                        {t('shellHub.profile.graphicsQualityMobileDetected')}
                      </p>
                    ) : null}
                  </div>
                </div>
                <Separator />
                <div className="flex items-center justify-between gap-3 opacity-70">
                  <div>
                    <p className="text-sm font-medium md:text-base">
                      {t('shellHub.profile.compactViewLabel')}
                    </p>
                    <p className="text-xs text-muted-foreground md:text-sm">
                      {deferredHint}
                    </p>
                  </div>
                  <Switch
                    disabled
                    aria-label={t('shellHub.profile.compactViewAria')}
                    title={deferredHint}
                    data-settings-deferred="compact"
                  />
                </div>
              </CardContent>
            </Card>
            {isAibertoCompanionEnabled() ? (
              <Card className="mt-4">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base md:text-lg">
                    <Sparkle className="size-5" />
                    Aiberto
                  </CardTitle>
                  <CardDescription className="text-xs md:text-sm">
                    {t('shellHub.profile.aibertoDescription')}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <AibertoAppearanceSettings />
                </CardContent>
              </Card>
            ) : null}
          </TabsContent>

          <TabsContent value="notifications">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base md:text-lg">
                  <Bell className="size-5" />
                  {t('common.settings.tabs.notifications')}
                </CardTitle>
                <CardDescription className="text-xs md:text-sm">
                  {t('shellHub.profile.notificationsDescription')}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between gap-3 opacity-70">
                  <div>
                    <p className="text-sm font-medium md:text-base">
                      {t('shellHub.profile.sessionInvitesLabel')}
                    </p>
                    <p className="text-xs text-muted-foreground md:text-sm">
                      {deferredHint}
                    </p>
                  </div>
                  <Switch
                    disabled
                    aria-label={t('shellHub.profile.sessionInvitesLabel')}
                    title={deferredHint}
                    data-settings-deferred="session-invites"
                  />
                </div>
                <Separator />
                <div className="flex items-center justify-between gap-3 opacity-70">
                  <div>
                    <p className="text-sm font-medium md:text-base">
                      {t('shellHub.profile.communityUpdatesLabel')}
                    </p>
                    <p className="text-xs text-muted-foreground md:text-sm">
                      {deferredHint}
                    </p>
                  </div>
                  <Switch
                    disabled
                    aria-label={t('shellHub.profile.communityUpdatesLabel')}
                    title={deferredHint}
                    data-settings-deferred="community-updates"
                  />
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="audio-video">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base md:text-lg">
                  <SpeakerHigh className="size-5" />
                  {t('common.settings.tabs.audioVideo')}
                </CardTitle>
                <CardDescription className="text-xs md:text-sm">
                  {t('shellHub.profile.audioVideoDescription')}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between gap-3 opacity-70">
                  <div>
                    <p className="text-sm font-medium md:text-base">
                      {t('shellHub.profile.micEnableLabel')}
                    </p>
                    <p className="text-xs text-muted-foreground md:text-sm">
                      {deferredHint}
                    </p>
                  </div>
                  <Switch
                    disabled
                    aria-label={t('shellHub.profile.micEnableLabel')}
                    title={deferredHint}
                    data-settings-deferred="mic-auto"
                  />
                </div>
                <Separator />
                <div className="flex items-center justify-between gap-3 opacity-70">
                  <div>
                    <p className="text-sm font-medium md:text-base">
                      {t('shellHub.profile.cameraEnableLabel')}
                    </p>
                    <p className="text-xs text-muted-foreground md:text-sm">
                      {deferredHint}
                    </p>
                  </div>
                  <Switch
                    disabled
                    aria-label={t('shellHub.profile.cameraEnableLabel')}
                    title={deferredHint}
                    data-settings-deferred="camera-auto"
                  />
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="language">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base md:text-lg">
                  <Translate className="size-5" aria-hidden="true" />
                  {t('common.language.title')}
                </CardTitle>
                <CardDescription className="text-xs md:text-sm">
                  {t('common.language.description')}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div
                  role="group"
                  aria-label={t('common.language.label')}
                  className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                  data-settings-language-switcher
                >
                  {supportedLocales.map((optionId) => {
                    const labels: Record<Locale, { readonly label: string; readonly description: string }> = {
                      de: {
                        label: t('common.language.option.de'),
                        description: t('common.language.option.deDescription'),
                      },
                      en: {
                        label: t('common.language.option.en'),
                        description: t('common.language.option.enDescription'),
                      },
                    };
                    const option = labels[optionId];
                    const selected = locale === optionId;
                    return (
                      <Button
                        key={optionId}
                        type="button"
                        variant={selected ? 'default' : 'outline'}
                        aria-pressed={selected}
                        data-settings-language-option={optionId}
                        onClick={() => {
                          if (!selected) setLocale(optionId);
                        }}
                        className="h-auto min-h-11 w-full min-w-0 items-start justify-between gap-3 whitespace-normal px-4 py-3 text-left"
                      >
                        <span className="min-w-0 flex-1 space-y-0.5">
                          <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                            <span lang={optionId}>{option.label}</span>
                            {selected ? (
                              <>
                                {' '}
                                <span className="rounded border border-current/40 px-1.5 py-0.5 text-[11px] font-medium leading-none">
                                  {t('common.language.selectedBadge')}
                                </span>
                              </>
                            ) : null}
                          </span>
                          <span className="block text-xs font-normal opacity-90">
                            {option.description}
                          </span>
                        </span>
                        <span className="flex size-5 shrink-0 items-center justify-center pt-0.5">
                          {selected ? (
                            <Check className="size-4" weight="regular" aria-hidden="true" />
                          ) : null}
                        </span>
                      </Button>
                    );
                  })}
                </div>
                <p
                  className="text-xs text-muted-foreground"
                  role="status"
                  data-settings-language-status
                >
                  {t('common.language.activeHint', {
                    language: (
                      {
                        de: t('common.language.option.de'),
                        en: t('common.language.option.en'),
                      } satisfies Record<Locale, string>
                    )[locale],
                  })}{' '}
                  {t('common.language.persistenceNote')}
                </p>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="ai">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base md:text-lg">
                  <Sparkle className="size-5" />
                  {t('common.settings.tabs.ai')}
                </CardTitle>
                <CardDescription className="text-xs md:text-sm">
                  {t('shellHub.profile.aiDescription')}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Tabs
                  value={aiSubTab}
                  onValueChange={(value) => setAiSubTab(value as AiSubTab)}
                  className="gap-4"
                  data-settings-ai-tabs
                >
                  <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1">
                    <TabsTrigger value="organize" className="gap-1.5" data-settings-ai-tab="organize">
                      <Folders className="size-3.5" aria-hidden="true" />
                      {t('shellHub.profile.aiTabOrganize')}
                    </TabsTrigger>
                    <TabsTrigger value="bild" className="gap-1.5" data-settings-ai-tab="bild">
                      <Image className="size-3.5" aria-hidden="true" />
                      {t('shellHub.profile.aiTabImage')}
                    </TabsTrigger>
                    <TabsTrigger value="3d" className="gap-1.5" data-settings-ai-tab="3d">
                      <Cube className="size-3.5" aria-hidden="true" />
                      {t('shellHub.profile.aiTab3d')}
                    </TabsTrigger>
                    <TabsTrigger value="video" className="gap-1.5" data-settings-ai-tab="video">
                      <VideoCamera className="size-3.5" aria-hidden="true" />
                      {t('shellHub.profile.aiTabVideo')}
                    </TabsTrigger>
                    <TabsTrigger value="audio" className="gap-1.5" data-settings-ai-tab="audio">
                      <Waveform className="size-3.5" aria-hidden="true" />
                      {t('shellHub.profile.aiTabAudio')}
                    </TabsTrigger>
                  </TabsList>

                  <TabsContent value="organize" className="space-y-4">
                    <OllamaOrganizePanel />
                  </TabsContent>

                  <TabsContent value="bild" className="space-y-4">
                    <p className="text-sm text-muted-foreground">
                      {t('shellHub.profile.aiDescImage')}
                    </p>
                    <AiProviderCredentialsPanel tab="bild" />
                  </TabsContent>

                  <TabsContent value="3d" className="space-y-4">
                    <p className="text-sm text-muted-foreground">
                      {t('shellHub.profile.aiDesc3d')}
                    </p>
                    <AiProviderCredentialsPanel tab="3d" />
                  </TabsContent>

                  <TabsContent value="video" className="space-y-4">
                    <p className="text-sm text-muted-foreground">
                      {t('shellHub.profile.aiDescVideo')}
                    </p>
                    <AiProviderCredentialsPanel tab="video" />
                  </TabsContent>

                  <TabsContent value="audio" className="space-y-4">
                    <p className="text-sm text-muted-foreground">
                      {t('shellHub.profile.aiDescAudio')}
                    </p>
                    <AiProviderCredentialsPanel tab="audio" />
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="danger">
            <Card className="border-destructive">
              <CardHeader className="pb-3">
                <CardTitle className="text-base text-destructive md:text-lg">
                  {t('common.settings.tabs.danger')}
                </CardTitle>
                <CardDescription className="text-xs md:text-sm">
                  {t('shellHub.profile.dangerDescription')}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Button variant="destructive" className="w-full">
                  {t('shellHub.profile.deleteAccount')}
                </Button>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
