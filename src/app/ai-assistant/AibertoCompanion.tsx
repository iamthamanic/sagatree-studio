/**
 * AibertoCompanion — shell-global rulebook + chat companion (AIB-02 / AIB-05).
 * Location: src/app/ai-assistant/AibertoCompanion.tsx
 *
 * Desktop/tablet: freestanding side panel (not a layout-pushing drawer).
 * Phone: AdaptiveSheet. Always Regeln + Chat tabs.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpenText, ChatCircleText, Gear, X } from '@phosphor-icons/react';
import { AibertoGalaxyEgg } from './mascot/AibertoGalaxyEgg';
import {
  AIBERTO_EGG_TRANSFORM_EVENT,
  clearAibertoEggHint,
} from './mascot/aiberto-tutorial';
import {
  AIBERTO_SIDEBAR_ARRIVE_EVENT,
  AIBERTO_SIDEBAR_LANDING_EVENT,
} from './mascot/AibertoHatchModal';
import './mascot/aiberto-galaxy-egg.css';
import {
  AdaptiveSheet,
  AdaptiveSheetContent,
  AdaptiveSheetHeader,
  AdaptiveSheetTitle,
  useAdaptiveBand,
} from '../../shared/ui/adaptive';
import { Button } from '../../shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../../shared/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../shared/ui/tabs';
import { AibertoDotFace } from './AibertoDotFace';
import { RulebookBrowser, type RulebookViewMode } from './RulebookBrowser';
import { AibertoChatPanel } from './AibertoChatPanel';
import { AibertoAppearanceSettings } from './mascot/AibertoAppearanceSettings';
import { previewAibertoGesture } from './mascot/aiberto-mascot-engine';
import {
  isAibertoBusy,
  markAibertoUserInteraction,
  settleAibertoIfIdle,
  setAibertoMotionMode,
  setAibertoPanelOpen,
  subscribeAibertoRuntime,
} from './mascot/aiberto-runtime';
import { isAibertoCompanionEnabled } from './aiberto-flags';
import { useLocale } from '../../lib/i18n';
import {
  probeAibertoHardware,
  type AibertoHardwareReport,
} from '../../infrastructure/ai/aiberto-hardware-probe';
import { AibertoHardwarePopover } from './AibertoHardwarePopover';
import {
  AIBERTO_DEFAULT_NAME,
  AIBERTO_DOCK_MAX_PX,
  AIBERTO_DOCK_MIN_PX,
  clampAibertoDockWidth,
  readAibertoPrefs,
  subscribeAibertoPrefs,
  writeAibertoPrefs,
  type AibertoPrefs,
} from './aiberto-prefs';
import './aiberto-companion.css';

export type AibertoCompanionProps = {
  /** Controlled open from shell chrome; falls back to prefs when omitted. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

type PanelTab = 'rules' | 'chat';

function AibertoSettingsGear() {
  const { t } = useLocale();
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-11 w-11 shrink-0"
          aria-label={t('aiberto.panel.settings')}
          data-aiberto-settings
        >
          <Gear size={18} weight="regular" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent
        className="z-[70] max-h-[min(85vh,42rem)] overflow-y-auto sm:max-w-xl"
        data-aiberto-settings-modal
      >
        <DialogHeader>
          <DialogTitle>{t('aiberto.panel.settingsTitle')}</DialogTitle>
          <DialogDescription>
            {t('aiberto.panel.settingsDescription')}
          </DialogDescription>
        </DialogHeader>
        <AibertoAppearanceSettings variant="panel" />
      </DialogContent>
    </Dialog>
  );
}

export function AibertoCompanion({ open: openProp, onOpenChange }: AibertoCompanionProps) {
  const { t } = useLocale();
  const enabled = isAibertoCompanionEnabled();
  const band = useAdaptiveBand();
  const phone = band === 'phone';
  const [prefs, setPrefs] = useState<AibertoPrefs>(() => readAibertoPrefs());
  const [tab, setTab] = useState<PanelTab>('chat');
  const [rulebookViewMode, setRulebookViewMode] = useState<RulebookViewMode>('fulltext');
  const [ruleSectionId, setRuleSectionId] = useState<string | null>(null);
  const [panelMotion, setPanelMotion] = useState<'enter' | 'exit' | 'idle' | 'hidden'>('idle');
  const [panelMounted, setPanelMounted] = useState(() => Boolean(openProp ?? readAibertoPrefs().open));
  const [busy, setBusy] = useState(() => isAibertoBusy());
  const [hardwareReport, setHardwareReport] = useState<AibertoHardwareReport | null>(null);
  const [hardwareLoading, setHardwareLoading] = useState(false);
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);
  const reduceMotionRef = useRef(false);

  const hatched = prefs.hatched;
  const open = hatched ? (openProp ?? prefs.open) : false;

  useEffect(() => {
    if (!open) return;
    let active = true;
    setHardwareLoading(true);
    void probeAibertoHardware()
      .then((res) => {
        if (active) setHardwareReport(res);
      })
      .catch(() => {
        // swallow unexpected probe errors cleanly
      })
      .finally(() => {
        if (active) setHardwareLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    setPrefs(readAibertoPrefs());
    return subscribeAibertoPrefs(() => setPrefs(readAibertoPrefs()));
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      reduceMotionRef.current = media.matches || readAibertoPrefs().reduceMotion;
    };
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    setAibertoPanelOpen(open);
  }, [enabled, open]);

  useEffect(() => {
    return subscribeAibertoRuntime(() => setBusy(isAibertoBusy()));
  }, []);

  useEffect(() => {
    if (phone) {
      setPanelMounted(open || busy);
      setPanelMotion('idle');
      return;
    }
    if (open) {
      setPanelMounted(true);
      setPanelMotion(reduceMotionRef.current ? 'idle' : 'enter');
      return;
    }
    // Closing: keep mounted while busy so chat/work continues in the background.
    setPanelMounted((mounted) => {
      if (!mounted) return busy;
      if (reduceMotionRef.current) {
        setPanelMotion(busy ? 'hidden' : 'idle');
        return busy;
      }
      setPanelMotion('exit');
      return true;
    });
  }, [open, phone, busy]);

  // Failsafe: if exit CSS/animationend never fires, still unmount the closed dock.
  useEffect(() => {
    if (phone || open || panelMotion !== 'exit') return;
    const t = window.setTimeout(() => {
      if (isAibertoBusy()) {
        setPanelMotion('hidden');
        return;
      }
      setPanelMounted(false);
      setPanelMotion('idle');
    }, 500);
    return () => window.clearTimeout(t);
  }, [open, phone, panelMotion]);

  // After background work finishes while panel stays closed, fully dismiss the host.
  useEffect(() => {
    if (phone || open || busy) return;
    if (panelMotion !== 'hidden') return;
    setPanelMounted(false);
    setPanelMotion('idle');
  }, [busy, open, phone, panelMotion]);

  const setOpen = useCallback(
    (next: boolean) => {
      setPrefs((current) => {
        const updated = { ...current, open: next };
        writeAibertoPrefs(updated);
        return updated;
      });
      onOpenChange?.(next);
    },
    [onOpenChange],
  );

  const setWidth = useCallback((widthPx: number) => {
    setPrefs((current) => {
      const updated = { ...current, widthPx: clampAibertoDockWidth(widthPx) };
      writeAibertoPrefs(updated);
      return updated;
    });
  }, []);

  const openSectionFromChat = useCallback((sectionId: string) => {
    setRulebookViewMode('fulltext');
    setRuleSectionId(sectionId);
    setTab('rules');
  }, []);

  const openLexiconFromChat = useCallback(() => {
    setRulebookViewMode('guides');
    setTab('rules');
  }, []);

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const delta = drag.startX - event.clientX;
      setWidth(drag.startWidth + delta);
    };
    const onUp = () => {
      dragRef.current = null;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [setWidth]);

  if (!enabled) return null;

  const body = (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <Tabs
        value={tab}
        onValueChange={(value) => setTab(value === 'chat' ? 'chat' : 'rules')}
        className="flex min-h-0 flex-1 flex-col gap-2"
        data-aiberto-tabs
      >
        <TabsList className="h-11 w-full shrink-0" aria-label={t('aiberto.tabs.ariaLabel')}>
          <TabsTrigger value="rules" className="min-h-11 flex-1" data-aiberto-tab="rules">
            <BookOpenText size={16} weight="regular" aria-hidden className="mr-1.5" />
            {t('aiberto.tabs.rules')}
          </TabsTrigger>
          <TabsTrigger value="chat" className="min-h-11 flex-1" data-aiberto-tab="chat">
            <ChatCircleText size={16} weight="regular" aria-hidden className="mr-1.5" />
            {t('aiberto.tabs.chat')}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="rules" className="mt-0 min-h-0 flex-1 overflow-hidden">
          <RulebookBrowser
            selectedSectionId={ruleSectionId}
            onSelectedSectionIdChange={setRuleSectionId}
            viewMode={rulebookViewMode}
            onViewModeChange={setRulebookViewMode}
          />
        </TabsContent>
        {/* forceMount: citation → Regeln must not unmount Chat (RAM history). */}
        <TabsContent
          value="chat"
          forceMount
          className="mt-0 min-h-0 flex-1 overflow-hidden data-[state=inactive]:hidden"
        >
          <AibertoChatPanel
            onOpenSection={openSectionFromChat}
            onOpenLexicon={openLexiconFromChat}
          />
        </TabsContent>
      </Tabs>
    </div>
  );

  if (phone) {
    return (
      <AdaptiveSheet open={open} onOpenChange={setOpen}>
        <AdaptiveSheetContent
          forceSide="bottom"
          className="flex h-[min(92dvh,920px)] flex-col gap-0 px-0 pt-0"
          data-aiberto-companion="sheet"
          aria-describedby={undefined}
        >
          <AdaptiveSheetHeader className="shrink-0 border-b border-border px-4 py-3 pr-12">
            <div className="flex items-center gap-2">
              <AdaptiveSheetTitle className="flex min-w-0 flex-1 items-center gap-2">
                <AibertoDotFace open={open} size="md" chrome="bare" />
                <span className="truncate">{prefs.customName || AIBERTO_DEFAULT_NAME}</span>
              </AdaptiveSheetTitle>
              <AibertoHardwarePopover report={hardwareReport} loading={hardwareLoading} />
              <AibertoSettingsGear />
            </div>
          </AdaptiveSheetHeader>
          <div className="min-h-0 flex-1 overflow-hidden p-4">{body}</div>
        </AdaptiveSheetContent>
      </AdaptiveSheet>
    );
  }

  if (!panelMounted) return null;

  return (
    <aside
      data-aiberto-companion="dock"
      data-aiberto-motion={panelMotion}
      data-adaptive-band={band}
      aria-label={`${prefs.customName || AIBERTO_DEFAULT_NAME} Companion`}
      aria-hidden={!open}
      data-aiberto-open={open ? 'true' : 'false'}
      onAnimationEnd={(event) => {
        if (event.currentTarget !== event.target) return;
        if (panelMotion === 'enter') setPanelMotion('idle');
        if (panelMotion === 'exit' && !open) {
          if (isAibertoBusy()) {
            // Stay mounted + invisible so background work keeps running.
            setPanelMotion('hidden');
            return;
          }
          setPanelMounted(false);
          setPanelMotion('idle');
        }
      }}
      className="pointer-events-auto fixed top-3 right-3 bottom-3 z-40 flex min-h-0 flex-col overflow-hidden rounded-2xl border border-border/80 bg-card/95 shadow-2xl shadow-black/40 backdrop-blur-md"
      style={{ width: prefs.widthPx }}
    >
      <button
        type="button"
        role="slider"
        aria-orientation="vertical"
        aria-label={t('aiberto.panel.resizeAria')}
        aria-valuemin={AIBERTO_DOCK_MIN_PX}
        aria-valuemax={AIBERTO_DOCK_MAX_PX}
        aria-valuenow={prefs.widthPx}
        aria-valuetext={`${prefs.widthPx}px`}
        title={t('aiberto.panel.resizeTitle', { min: AIBERTO_DOCK_MIN_PX, max: AIBERTO_DOCK_MAX_PX })}
        className="absolute top-3 bottom-3 left-0 z-10 w-2 -translate-x-1 cursor-col-resize touch-none rounded-full hover:bg-primary/30 focus-visible:bg-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        onPointerDown={(event) => {
          event.preventDefault();
          dragRef.current = { startX: event.clientX, startWidth: prefs.widthPx };
          document.body.style.cursor = 'col-resize';
          document.body.style.userSelect = 'none';
        }}
        onKeyDown={(event) => {
          const step = event.shiftKey ? 32 : 16;
          if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
            event.preventDefault();
            setWidth(prefs.widthPx + step);
          } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
            event.preventDefault();
            setWidth(prefs.widthPx - step);
          } else if (event.key === 'Home') {
            event.preventDefault();
            setWidth(AIBERTO_DOCK_MIN_PX);
          } else if (event.key === 'End') {
            event.preventDefault();
            setWidth(AIBERTO_DOCK_MAX_PX);
          }
        }}
        data-aiberto-resize
      />
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2 text-sm font-semibold">
          <AibertoDotFace open={open} size="md" chrome="bare" className="shrink-0" />
          <span className="truncate">{prefs.customName || AIBERTO_DEFAULT_NAME}</span>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <AibertoHardwarePopover report={hardwareReport} loading={hardwareLoading} />
          <AibertoSettingsGear />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-11 w-11 shrink-0"
            aria-label={t('aiberto.panel.close')}
            onClick={() => setOpen(false)}
          >
            <X size={18} weight="regular" aria-hidden />
          </Button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden p-3">{body}</div>
      <p className="sr-only">
        {t('aiberto.panel.resizeSrOnly', {
          width: prefs.widthPx,
          min: AIBERTO_DOCK_MIN_PX,
          max: AIBERTO_DOCK_MAX_PX,
        })}
      </p>
    </aside>
  );
}

/** Chrome toggle control for shell nav / header (egg until first hatch). */
export function AibertoToggleButton({
  open,
  onToggle,
  hatchOpen = false,
  onRequestHatch,
  compact = false,
  'data-aiberto-toggle': toggleMarker = true,
}: {
  open: boolean;
  onToggle: () => void;
  /** Shared hatch dialog open — Layout owns the single modal (no dual portals). */
  hatchOpen?: boolean;
  onRequestHatch?: () => void;
  compact?: boolean;
  'data-aiberto-toggle'?: string | boolean;
}) {
  const { t } = useLocale();
  const [prefsState, setPrefsState] = useState(() => readAibertoPrefs());
  const hatched = prefsState.hatched;
  const displayName = prefsState.customName || AIBERTO_DEFAULT_NAME;
  const [morphing, setMorphing] = useState(false);
  const [eggArrive, setEggArrive] = useState(false);
  const [sidebarArrive, setSidebarArrive] = useState(false);
  const [sidebarLanding, setSidebarLanding] = useState(false);
  const eggLabel = t('aiberto.hatch.eggLabel');
  const eggShort = t('aiberto.hatch.eggShort');

  useEffect(() => {
    return subscribeAibertoPrefs(() => {
      const nextPrefs = readAibertoPrefs();
      setPrefsState((prev) => {
        if (prev.hatched && !nextPrefs.hatched) setEggArrive(true);
        return nextPrefs;
      });
    });
  }, []);

  useEffect(() => {
    if (!eggArrive) return;
    const t = window.setTimeout(() => setEggArrive(false), 900);
    return () => window.clearTimeout(t);
  }, [eggArrive]);

  useEffect(() => {
    const onTransform = () => {
      if (!readAibertoPrefs().hatched) return;
      setMorphing(true);
      setAibertoMotionMode('curious');
      previewAibertoGesture('magic');
    };
    window.addEventListener(AIBERTO_EGG_TRANSFORM_EVENT, onTransform);
    return () => window.removeEventListener(AIBERTO_EGG_TRANSFORM_EVENT, onTransform);
  }, []);

  useEffect(() => {
    let arriveTimer: number | null = null;
    const onArrive = () => {
      setSidebarArrive(true);
      setAibertoMotionMode('idle');
      previewAibertoGesture('hop');
      if (arriveTimer != null) window.clearTimeout(arriveTimer);
      arriveTimer = window.setTimeout(() => setSidebarArrive(false), 550);
    };
    const onLanding = (event: Event) => {
      const detail = (event as CustomEvent<{ active?: boolean }>).detail;
      setSidebarLanding(Boolean(detail?.active));
    };
    window.addEventListener(AIBERTO_SIDEBAR_ARRIVE_EVENT, onArrive);
    window.addEventListener(AIBERTO_SIDEBAR_LANDING_EVENT, onLanding);
    return () => {
      if (arriveTimer != null) window.clearTimeout(arriveTimer);
      window.removeEventListener(AIBERTO_SIDEBAR_ARRIVE_EVENT, onArrive);
      window.removeEventListener(AIBERTO_SIDEBAR_LANDING_EVENT, onLanding);
    };
  }, []);

  useEffect(() => {
    if (morphing && !hatched) setMorphing(false);
  }, [morphing, hatched]);

  useEffect(() => {
    if (!morphing) return;
    // Fallback if prefs never flip (should not happen).
    const t = window.setTimeout(() => setMorphing(false), 1600);
    return () => window.clearTimeout(t);
  }, [morphing]);

  if (!isAibertoCompanionEnabled()) return null;

  const onHoverEnter = () => {
    if (!hatched) return;
    markAibertoUserInteraction();
    if (isAibertoBusy()) return;
    if (!open) {
      setAibertoMotionMode('curious');
      previewAibertoGesture('peek');
    } else {
      previewAibertoGesture('wink');
    }
  };

  const onHoverLeave = () => {
    if (!hatched) return;
    if (!open) settleAibertoIfIdle();
  };

  const onClick = () => {
    markAibertoUserInteraction();
    if (!hatched) {
      clearAibertoEggHint();
      onRequestHatch?.();
      return;
    }
    if (open) {
      if (!isAibertoBusy()) previewAibertoGesture('nod');
    } else if (!isAibertoBusy()) {
      setAibertoMotionMode('idle');
      previewAibertoGesture('hop');
    }
    onToggle();
  };

  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={onHoverEnter}
      onMouseLeave={onHoverLeave}
      onFocus={onHoverEnter}
      onBlur={onHoverLeave}
      title={hatched ? displayName : eggLabel}
      aria-label={hatched ? `${displayName} Companion` : eggLabel}
      aria-pressed={hatched ? open : undefined}
      aria-expanded={hatched ? open : hatchOpen}
      data-aiberto-toggle={toggleMarker}
      data-aiberto-egg={hatched ? undefined : 'true'}
      className={`flex items-center rounded-lg text-sm transition-colors focus-visible:ring-2 focus-visible:ring-primary ${
        compact
          ? 'h-14 w-14 justify-center overflow-visible border-0 bg-transparent p-0 hover:bg-transparent'
          : 'min-h-14 gap-3 overflow-visible border border-transparent px-3 py-2 text-sidebar-foreground hover:bg-accent/10 hover:text-accent'
      }${sidebarArrive ? ' aiberto-sidebar-arrive' : ''}${
        sidebarLanding || hatchOpen ? ' aiberto-sidebar-landing' : ''
      }`}
    >
      <span
        className={
          sidebarLanding || hatchOpen
            ? 'aiberto-sidebar-slot aiberto-sidebar-slot--hidden'
            : 'aiberto-sidebar-slot'
        }
      >
        {morphing && hatched ? (
          <span className="aiberto-morph" data-aiberto-morph aria-hidden>
            <span className="aiberto-morph__ring" />
            <span className="aiberto-morph__spark" />
            <span className="aiberto-morph__spark" />
            <span className="aiberto-morph__spark" />
            <span className="aiberto-morph__spark" />
            <span className="aiberto-morph__spark" />
            <span className="aiberto-morph__spark" />
            <span className="aiberto-morph__subject">
              <AibertoDotFace open={open} size="sm" chrome="tile" />
            </span>
          </span>
        ) : hatched ? (
          <AibertoDotFace open={open} size="sm" chrome="tile" />
        ) : (
          <AibertoGalaxyEgg size="sm" arrive={eggArrive} />
        )}
      </span>
      {!compact ? (
        <span className="truncate font-medium">{hatched ? displayName : eggShort}</span>
      ) : null}
    </button>
  );
}
