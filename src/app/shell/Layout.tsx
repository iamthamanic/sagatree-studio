/**
 * Layout — single shell with CSS desktop/mobile chrome; one children mount.
 * Chrome toggles via Tailwind `md:` so resize does not remount route state.
 * `data-app-shell` tracks viewport for e2e; Radix portals stay unduplicated.
 * Shows a compact logged-in name pill next to Settings (mobile header + desktop sidebar).
 * Page views own their titles — no duplicate desktop chrome title bar.
 * Location: src/app/shell/Layout.tsx
 */
import { useEffect, useState, type ReactNode } from 'react';
import {
  CaretLeft,
  CaretRight,
  SignOut,
} from '@phosphor-icons/react';
import { useAuth } from '../../lib/auth-context';
import { useLocale } from '../../lib/i18n';
import { toast } from 'sonner';
import {
  SagaDashboardIcon,
  SagaLibraryIcon,
  SagaMarketplaceIcon,
  SagaProfileIcon,
  SagaSettingsIcon,
} from '../../shared/ui';
import { Badge } from '../../shared/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '../../shared/ui/avatar';
import { isCompactBand, useAdaptiveBand } from '../../shared/ui/adaptive';
import { ImageWithFallback } from '../../shared/ui/figma/ImageWithFallback';
import logoImage from '../../assets/sagatree-logo.png';
import {
  initialsFromDisplayName,
  resolveAccountDisplayName,
} from '../../domains/user-profile';
import {
  AibertoCompanion,
  AibertoEggCoachmark,
  AibertoHatchModal,
  AibertoToggleButton,
  clearAibertoEggHint,
  isAibertoCompanionEnabled,
  patchAibertoPrefs,
  readAibertoPrefs,
  setAibertoMotionMode,
  subscribeAibertoPrefs,
  writeAibertoPrefs,
} from '../ai-assistant';
import { useAccountAvatar } from './useAccountAvatar';


/** Minimal auth shape for chrome identity — avoid app→@supabase import (#94). */
type AuthDisplayUser = {
  email?: string | null;
  user_metadata?: Record<string, unknown> | null;
};

/** Prefer display_name → username → email local-part for chrome identity chip. */
function resolveAuthDisplayName(user: AuthDisplayUser | null): string | null {
  if (!user) return null;
  const meta = user.user_metadata ?? {};
  return resolveAccountDisplayName({
    authDisplayName: typeof meta.display_name === 'string' ? meta.display_name : null,
    authUsername: typeof meta.username === 'string' ? meta.username : null,
    email: user.email ?? null,
  });
}

interface LayoutProps {
  children: ReactNode;
  currentView: string;
  onNavigate: (view: string) => void;
}

const SIDEBAR_COLLAPSED_KEY = 'sagatree-sidebar-collapsed';
/** Tailwind `md` breakpoint — keep in sync with CSS. */
const DESKTOP_MQ = '(min-width: 768px)';

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(DESKTOP_MQ).matches : true,
  );

  useEffect(() => {
    const media = window.matchMedia(DESKTOP_MQ);
    const onChange = () => setIsDesktop(media.matches);
    onChange();
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  return isDesktop;
}

export function Layout({ children, currentView, onNavigate }: LayoutProps) {
  const { user, signOut } = useAuth();
  const { locale, setLocale, t } = useLocale();
  const nextLocale = locale === 'de' ? 'en' : 'de';
  const toggleLocale = () => setLocale(nextLocale);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [userExpandedDesktop, setUserExpandedDesktop] = useState(false);
  const [aibertoOpen, setAibertoOpen] = useState(false);
  /** One hatch dialog for desktop + mobile chrome — dual portals blanked the shell. */
  const [aibertoHatchOpen, setAibertoHatchOpen] = useState(false);
  const { avatarUrl } = useAccountAvatar();
  const isDesktop = useIsDesktop();
  const viewportBand = useAdaptiveBand();
  const aibertoEnabled = isAibertoCompanionEnabled();
  const displayName = resolveAuthDisplayName(user);
  const avatarInitial = displayName
    ? initialsFromDisplayName(displayName)
    : '?';

  useEffect(() => {
    try {
      setSidebarCollapsed(localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1');
    } catch {
      // ignore storage errors (private mode)
    }
  }, []);

  useEffect(() => {
    if (!aibertoEnabled) return;
    setAibertoOpen(readAibertoPrefs().open);
    return subscribeAibertoPrefs(() => {
      setAibertoOpen(readAibertoPrefs().open);
    });
  }, [aibertoEnabled]);

  const toggleAiberto = () => {
    setAibertoOpen((current) => {
      const next = !current;
      const prefs = readAibertoPrefs();
      writeAibertoPrefs({ ...prefs, open: next });
      return next;
    });
  };

  // Compact viewport bands: keep rail collapsed so Journey content keeps width
  // (IDE split panes / tablet). Desktop restores stored preference unless the
  // user explicitly expanded during this session.
  useEffect(() => {
    if (isCompactBand(viewportBand)) {
      setSidebarCollapsed(true);
      return;
    }
    if (userExpandedDesktop) return;
    try {
      setSidebarCollapsed(localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1');
    } catch {
      setSidebarCollapsed(false);
    }
  }, [viewportBand, userExpandedDesktop]);

  const toggleSidebar = () => {
    setSidebarCollapsed((current) => {
      const next = !current;
      if (viewportBand === 'desktop' && !next) {
        setUserExpandedDesktop(true);
      }
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleLogout = async () => {
    await signOut();
    toast.success(t('shell.nav.logoutSuccess'));
  };

  // Editors are reached via Bibliothek (create/edit), not as top-level nav
  const navItems = [
    { id: 'dashboard', label: t('shell.nav.dashboard'), icon: SagaDashboardIcon },
    { id: 'library', label: t('shell.nav.library'), icon: SagaLibraryIcon },
    { id: 'marketplace', label: t('shell.nav.marketplace'), icon: SagaMarketplaceIcon },
  ];

  const mobileNavItems = [
    { id: 'dashboard', label: t('shell.nav.home'), icon: SagaDashboardIcon },
    { id: 'library', label: t('shell.nav.library'), icon: SagaLibraryIcon },
    { id: 'marketplace', label: t('shell.nav.marketShort'), icon: SagaMarketplaceIcon },
    { id: 'profile', label: t('shell.nav.profile'), icon: SagaProfileIcon },
  ];

  const CollapseIcon = sidebarCollapsed ? CaretRight : CaretLeft;

  return (
    <div
      className="min-h-screen bg-background"
      data-app-shell={isDesktop ? 'desktop' : 'mobile'}
    >
      <div className="flex h-screen flex-col md:flex-row">
        <aside
          className={`hidden md:flex bg-sidebar border-r border-sidebar-border flex-col transition-[width] duration-200 ease-out ${
            sidebarCollapsed ? 'w-[4.5rem]' : 'w-64'
          }`}
          data-collapsed={sidebarCollapsed ? 'true' : 'false'}
        >
          <div className={`border-b border-sidebar-border ${sidebarCollapsed ? 'p-3' : 'p-4 pl-6 pr-3'}`}>
            <div className={`flex items-center ${sidebarCollapsed ? 'flex-col gap-2' : 'gap-2'}`}>
              <div className={`flex items-center min-w-0 ${sidebarCollapsed ? 'justify-center' : 'flex-1 gap-3'}`}>
                <div className={`flex-shrink-0 ${sidebarCollapsed ? 'w-10 h-10' : 'w-12 h-12'}`}>
                  <ImageWithFallback
                    src={logoImage}
                    alt="SagaTree Logo"
                    className="w-full h-full object-contain"
                  />
                </div>
                {!sidebarCollapsed && (
                  <div className="min-w-0">
                    <h1 className="text-sidebar-foreground truncate">SagaTree</h1>

                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={toggleSidebar}
                className="p-2 rounded-lg text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent/50 transition-colors flex-shrink-0"
                title={sidebarCollapsed ? t('shell.nav.sidebarExpand') : t('shell.nav.sidebarCollapse')}
                aria-label={sidebarCollapsed ? t('shell.nav.sidebarExpand') : t('shell.nav.sidebarCollapse')}
                aria-expanded={!sidebarCollapsed}
              >
                <CollapseIcon className="w-5 h-5" size={20} weight="regular" aria-hidden />
              </button>
            </div>
          </div>

          <nav
            aria-label={t('shell.nav.primaryNavAria')}
            className={`flex-1 overflow-y-auto overflow-x-visible ${sidebarCollapsed ? 'p-2' : 'p-4'}`}
          >
            <div className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = currentView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={item.label}
                    aria-label={item.label}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => onNavigate(item.id)}
                    className={`w-full flex items-center rounded-lg transition-colors text-sm ${
                      sidebarCollapsed ? 'justify-center px-2 py-3' : 'gap-3 px-4 py-3'
                    } ${
                      isActive
                        ? 'bg-primary text-primary-foreground hover:bg-accent hover:text-accent-foreground'
                        : 'text-sidebar-foreground hover:bg-accent/10 hover:text-accent'
                    }`}
                  >
                    <Icon
                      className="w-5 h-5 flex-shrink-0"
                      size={20}
                      weight="regular"
                      aria-hidden
                    />
                    {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}
              {aibertoEnabled ? (
                <AibertoToggleButton
                  open={aibertoOpen}
                  onToggle={toggleAiberto}
                  hatchOpen={aibertoHatchOpen}
                  onRequestHatch={() => setAibertoHatchOpen(true)}
                  compact={sidebarCollapsed}
                />
              ) : null}
            </div>
          </nav>

          <div className={`border-t border-sidebar-border ${sidebarCollapsed ? 'p-2' : 'p-3'}`}>
            {sidebarCollapsed ? (
              <div className="flex flex-col items-stretch gap-1">
                <button
                  type="button"
                  onClick={handleLogout}
                  title={t('shell.nav.logout')}
                  aria-label={t('shell.nav.logout')}
                  className="flex items-center justify-center rounded-lg px-2 py-3 text-sm text-destructive transition-colors hover:bg-destructive/10"
                >
                  <SignOut className="w-5 h-5 flex-shrink-0" size={20} weight="regular" aria-hidden />
                </button>
                {displayName ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('profile')}
                    className="flex min-h-11 min-w-11 justify-center items-center rounded-lg transition-colors hover:bg-accent/10 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    title={displayName}
                    aria-label={t('shell.nav.signedInAs', { name: displayName })}
                    data-shell-user-pill="desktop"
                    data-shell-user-avatar={avatarUrl ? '1' : '0'}
                  >
                    <Avatar className="size-9 rounded-md border border-sidebar-border bg-sidebar-accent/40 text-sidebar-foreground">
                      {avatarUrl ? (
                        <AvatarImage src={avatarUrl} alt="" data-shell-user-avatar-image />
                      ) : null}
                      <AvatarFallback className="rounded-md bg-sidebar-accent/40 text-xs font-medium uppercase text-sidebar-foreground">
                        {avatarInitial}
                      </AvatarFallback>
                    </Avatar>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={toggleLocale}
                  data-shell-language-switch="desktop-collapsed"
                  className="flex min-h-11 min-w-11 flex-shrink-0 items-center justify-center rounded-lg border border-sidebar-border font-mono text-xs font-semibold uppercase text-sidebar-foreground transition-colors hover:border-accent hover:bg-accent/10 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  title={t('shell.nav.languageSwitchTitle')}
                  aria-label={t('shell.nav.languageSwitchAria')}
                >
                  {locale.toUpperCase()}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('profile')}
                  className={`flex min-h-11 min-w-11 flex-shrink-0 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    currentView === 'profile'
                      ? 'bg-primary text-primary-foreground hover:bg-accent hover:text-accent-foreground'
                      : 'text-sidebar-foreground hover:bg-accent/10 hover:text-accent'
                  }`}
                  title={t('shell.nav.settings')}
                  aria-label={t('shell.nav.settings')}
                >
                  <SagaSettingsIcon
                    className="w-5 h-5"
                    size={20}
                    weight="regular"
                    aria-hidden
                  />
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {displayName ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('profile')}
                    className="flex min-h-11 w-full min-w-0 items-center rounded-lg transition-colors hover:bg-accent/10 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    title={displayName}
                    aria-label={t('shell.nav.signedInAs', { name: displayName })}
                    data-shell-user-pill="desktop"
                    data-shell-user-avatar={avatarUrl ? '1' : '0'}
                  >
                    <Badge
                      variant="outline"
                      className="block w-full min-w-0 truncate rounded-md border-sidebar-border bg-sidebar-accent/40 px-2.5 py-1.5 text-left text-sidebar-foreground"
                    >
                      {displayName}
                    </Badge>
                  </button>
                ) : null}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleLogout}
                    title={t('shell.nav.logout')}
                    aria-label={t('shell.nav.logout')}
                    className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2 text-sm text-destructive transition-colors hover:bg-destructive/10"
                  >
                    <SignOut className="w-5 h-5 flex-shrink-0" size={20} weight="regular" aria-hidden />
                    <span className="truncate">{t('shell.nav.logout')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={toggleLocale}
                    data-shell-language-switch="desktop"
                    className="flex min-h-11 min-w-11 flex-shrink-0 items-center justify-center rounded-lg border border-sidebar-border font-mono text-xs font-semibold uppercase text-sidebar-foreground transition-colors hover:border-accent hover:bg-accent/10 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    title={t('shell.nav.languageSwitchTitle')}
                    aria-label={t('shell.nav.languageSwitchAria')}
                  >
                    {locale.toUpperCase()}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('profile')}
                    className={`flex min-h-11 min-w-11 flex-shrink-0 items-center justify-center rounded-lg transition-colors ${
                      currentView === 'profile'
                        ? 'bg-primary text-primary-foreground hover:bg-accent hover:text-accent-foreground'
                        : 'text-sidebar-foreground hover:bg-accent/10 hover:text-accent'
                    }`}
                    title={t('shell.nav.settings')}
                    aria-label={t('shell.nav.settings')}
                  >
                    <SagaSettingsIcon
                      className="w-5 h-5"
                      size={20}
                      weight="regular"
                      aria-hidden
                    />
                  </button>
                </div>
              </div>
            )}
          </div>
        </aside>

        <div className="flex flex-1 flex-col overflow-hidden min-w-0">
          <header className="md:hidden bg-card border-b border-border px-2 py-2.5 flex-shrink-0 min-[360px]:px-3 min-[360px]:py-3">
            <div className="flex items-center justify-between gap-1.5 min-[360px]:gap-2">
              <div className="flex shrink-0 items-center gap-1.5 min-[360px]:gap-2">
                <div className="w-7 h-7 flex-shrink-0 min-[360px]:w-8 min-[360px]:h-8">
                  <ImageWithFallback
                    src={logoImage}
                    alt="SagaTree Logo"
                    className="w-full h-full object-contain"
                  />
                </div>
                <h1 className="hidden whitespace-nowrap text-sm min-[400px]:block min-[400px]:text-base">SagaTree</h1>

              </div>
              <div className="flex min-w-0 items-center gap-0.5 min-[360px]:gap-1">
                {displayName ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('profile')}
                    className="min-w-0"
                    title={displayName}
                    aria-label={t('shell.nav.signedInAs', { name: displayName })}
                    data-shell-user-pill="mobile"
                    data-shell-user-avatar={avatarUrl ? '1' : '0'}
                  >
                    {avatarUrl ? (
                      <Avatar className="size-8 rounded-md border border-border">
                        <AvatarImage src={avatarUrl} alt="" data-shell-user-avatar-image />
                        <AvatarFallback className="rounded-md text-xs font-medium uppercase">
                          {avatarInitial}
                        </AvatarFallback>
                      </Avatar>
                    ) : (
                      <Badge
                        variant="outline"
                        className="block max-w-[3.75rem] shrink min-[360px]:max-w-[5.5rem] min-[420px]:max-w-[8rem] truncate rounded-md bg-muted/50 px-1.5 py-1 min-[360px]:px-2"
                      >
                        {displayName}
                      </Badge>
                    )}
                  </button>
                ) : null}
                {aibertoEnabled ? (
                  <AibertoToggleButton
                    open={aibertoOpen}
                    onToggle={toggleAiberto}
                    hatchOpen={aibertoHatchOpen}
                    onRequestHatch={() => setAibertoHatchOpen(true)}
                    compact
                    data-aiberto-toggle="mobile-header"
                  />
                ) : null}
                <button
                  type="button"
                  onClick={toggleLocale}
                  data-shell-language-switch="mobile"
                  className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-border font-mono text-xs font-semibold uppercase text-foreground transition-colors hover:border-accent hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  title={t('shell.nav.languageSwitchTitle')}
                  aria-label={t('shell.nav.languageSwitchAria')}
                >
                  {locale.toUpperCase()}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('profile')}
                  className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  title={t('shell.nav.settings')}
                  aria-label={t('shell.nav.settings')}
                >
                  <SagaSettingsIcon className="w-5 h-5" size={20} weight="regular" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-destructive transition-colors hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  title={t('shell.nav.logout')}
                  aria-label={t('shell.nav.logout')}
                >
                  <SignOut className="w-5 h-5" size={20} weight="regular" aria-hidden />
                </button>
              </div>
            </div>
          </header>

          <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
            <main
              className="@container/main min-w-0 flex-1 overflow-y-auto overflow-x-hidden pb-20 md:pb-0"
              data-adaptive-main
              data-adaptive-viewport-band={viewportBand}
            >
              {children}
            </main>
            {aibertoEnabled ? (
              <>
                <AibertoCompanion open={aibertoOpen} onOpenChange={setAibertoOpen} />
                <AibertoEggCoachmark />
                <AibertoHatchModal
                  open={aibertoHatchOpen}
                  onOpenChange={setAibertoHatchOpen}
                  onAccepted={() => {
                    clearAibertoEggHint();
                    patchAibertoPrefs({ hatched: true, open: false });
                    setAibertoMotionMode('idle');
                  }}
                />
              </>
            ) : null}
          </div>
        </div>

        <nav
          aria-label={t('shell.nav.mobileNavAria')}
          className="md:hidden fixed bottom-0 left-0 right-0 bg-card border-t border-border safe-area-pb"
        >
          <div className="grid grid-cols-4 gap-1 px-2 py-2">
            {mobileNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = currentView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => onNavigate(item.id)}
                  className={`flex min-w-0 flex-col items-center justify-center py-2 px-1 rounded-lg transition-colors ${
                    isActive
                      ? 'bg-primary text-primary-foreground hover:bg-accent hover:text-accent-foreground'
                      : 'text-muted-foreground hover:bg-accent/10 hover:text-accent'
                  }`}
                >
                  <Icon
                    className="w-5 h-5 mb-1 shrink-0"
                    size={20}
                    weight="regular"
                    aria-hidden
                  />
                  <span className="max-w-full truncate text-xs">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}
