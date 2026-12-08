/**
 * AibertoCompanion — shell-global rulebook + chat companion (AIB-02 / AIB-05).
 * Location: src/app/ai-assistant/AibertoCompanion.tsx
 *
 * Desktop/tablet: freestanding side panel (not a layout-pushing drawer).
 * Phone: AdaptiveSheet. Always Regeln + Chat tabs.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpenText, ChatCircleText, Gear, X } from '@phosphor-icons/react';
import {
  AdaptiveSheet,
  AdaptiveSheetContent,
  AdaptiveSheetHeader,
  AdaptiveSheetTitle,
  useAdaptiveBand,
} from '../../shared/ui/adaptive';
import { Button } from '../../shared/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '../../shared/ui/popover';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../shared/ui/tabs';
import { AibertoDotFace } from './AibertoDotFace';
import { RulebookBrowser } from './RulebookBrowser';
import { AibertoChatPanel } from './AibertoChatPanel';
import { AibertoAppearanceSettings } from './mascot/AibertoAppearanceSettings';
import { isAibertoCompanionEnabled } from './aiberto-flags';
import {
  AIBERTO_DOCK_MAX_PX,
  AIBERTO_DOCK_MIN_PX,
  clampAibertoDockWidth,
  readAibertoPrefs,
  writeAibertoPrefs,
  type AibertoPrefs,
} from './aiberto-prefs';

export type AibertoCompanionProps = {
  /** Controlled open from shell chrome; falls back to prefs when omitted. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

type PanelTab = 'rules' | 'chat';

function AibertoSettingsGear() {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-11 w-11 shrink-0"
          aria-label="Aiberto anpassen"
          data-aiberto-settings
        >
          <Gear size={18} weight="regular" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="bottom"
        sideOffset={8}
        className="z-[60] w-[min(22rem,calc(100vw-1.5rem))] max-h-[min(70vh,36rem)] overflow-y-auto p-4"
        data-aiberto-settings-panel
      >
        <p className="mb-3 text-sm font-semibold">Aiberto anpassen</p>
        <AibertoAppearanceSettings variant="panel" />
      </PopoverContent>
    </Popover>
  );
}

export function AibertoCompanion({ open: openProp, onOpenChange }: AibertoCompanionProps) {
  const enabled = isAibertoCompanionEnabled();
  const band = useAdaptiveBand();
  const phone = band === 'phone';
  const [prefs, setPrefs] = useState<AibertoPrefs>(() => readAibertoPrefs());
  const [tab, setTab] = useState<PanelTab>('chat');
  const [ruleSectionId, setRuleSectionId] = useState<string | null>(null);
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);

  useEffect(() => {
    setPrefs(readAibertoPrefs());
  }, []);

  const open = openProp ?? prefs.open;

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
    setRuleSectionId(sectionId);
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
        <TabsList className="h-11 w-full shrink-0" aria-label="Aiberto-Modus">
          <TabsTrigger value="rules" className="min-h-11 flex-1" data-aiberto-tab="rules">
            <BookOpenText size={16} weight="regular" aria-hidden className="mr-1.5" />
            Regeln
          </TabsTrigger>
          <TabsTrigger value="chat" className="min-h-11 flex-1" data-aiberto-tab="chat">
            <ChatCircleText size={16} weight="regular" aria-hidden className="mr-1.5" />
            Chat
          </TabsTrigger>
        </TabsList>
        <TabsContent value="rules" className="mt-0 min-h-0 flex-1 overflow-hidden">
          <RulebookBrowser
            selectedSectionId={ruleSectionId}
            onSelectedSectionIdChange={setRuleSectionId}
          />
        </TabsContent>
        {/* forceMount: citation → Regeln must not unmount Chat (RAM history). */}
        <TabsContent
          value="chat"
          forceMount
          className="mt-0 min-h-0 flex-1 overflow-hidden data-[state=inactive]:hidden"
        >
          <AibertoChatPanel onOpenSection={openSectionFromChat} />
        </TabsContent>
      </Tabs>
    </div>
  );

  if (phone) {
    return (
      <AdaptiveSheet open={open} onOpenChange={setOpen}>
        <AdaptiveSheetContent
          forceSide="bottom"
          className="flex h-[min(92dvh,920px)] flex-col gap-0 p-0"
          data-aiberto-companion="sheet"
          aria-describedby={undefined}
        >
          <AdaptiveSheetHeader className="shrink-0 border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <AdaptiveSheetTitle className="flex min-w-0 flex-1 items-center gap-2">
                <AibertoDotFace open={open} size="md" chrome="bare" />
                <span className="truncate">Aiberto</span>
              </AdaptiveSheetTitle>
              <AibertoSettingsGear />
            </div>
          </AdaptiveSheetHeader>
          <div className="min-h-0 flex-1 overflow-hidden p-4">{body}</div>
        </AdaptiveSheetContent>
      </AdaptiveSheet>
    );
  }

  if (!open) return null;

  return (
    <aside
      data-aiberto-companion="panel"
      data-adaptive-band={band}
      aria-label="Aiberto Companion"
      className="pointer-events-auto fixed top-3 right-3 bottom-3 z-40 flex min-h-0 flex-col overflow-hidden rounded-2xl border border-border/80 bg-card/95 shadow-2xl shadow-black/40 backdrop-blur-md"
      style={{ width: prefs.widthPx }}
    >
      <button
        type="button"
        role="slider"
        aria-orientation="vertical"
        aria-label="Aiberto-Breite anpassen"
        aria-valuemin={AIBERTO_DOCK_MIN_PX}
        aria-valuemax={AIBERTO_DOCK_MAX_PX}
        aria-valuenow={prefs.widthPx}
        aria-valuetext={`${prefs.widthPx} Pixel`}
        title="Breite ziehen oder Pfeiltasten (320–520px)"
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
          <span className="truncate">Aiberto</span>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <AibertoSettingsGear />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-11 w-11 shrink-0"
            aria-label="Aiberto schließen"
            onClick={() => setOpen(false)}
          >
            <X size={18} weight="regular" aria-hidden />
          </Button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden p-3">{body}</div>
      <p className="sr-only">
        Panelbreite {prefs.widthPx}px, erlaubt {AIBERTO_DOCK_MIN_PX}–{AIBERTO_DOCK_MAX_PX}px.
      </p>
    </aside>
  );
}

/** Chrome toggle control for shell nav / header. */
export function AibertoToggleButton({
  open,
  onToggle,
  compact = false,
}: {
  open: boolean;
  onToggle: () => void;
  compact?: boolean;
}) {
  if (!isAibertoCompanionEnabled()) return null;
  return (
    <button
      type="button"
      onClick={onToggle}
      title="Aiberto"
      aria-label="Aiberto Companion"
      aria-pressed={open}
      aria-expanded={open}
      data-aiberto-toggle
      className={`flex items-center rounded-lg text-sm transition-colors focus-visible:ring-2 focus-visible:ring-primary ${
        compact
          ? 'h-14 w-14 justify-center overflow-visible border-0 bg-transparent p-0 hover:bg-transparent'
          : 'min-h-14 gap-3 overflow-visible border border-transparent px-3 py-2 text-sidebar-foreground hover:bg-accent/10 hover:text-accent'
      }`}
    >
      <AibertoDotFace open={open} size="sm" chrome="tile" />
      {!compact ? <span className="truncate font-medium">Aiberto</span> : null}
    </button>
  );
}
