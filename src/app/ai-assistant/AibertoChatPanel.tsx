/**
 * AibertoChatPanel — chatbox UI with text, image and voice attachments (AIB-05/06).
 * Location: src/app/ai-assistant/AibertoChatPanel.tsx
 *
 * Chat is RAM-only (reload clears). Media stays as session blob URLs.
 * AI ask remains text-based; attachments are shown in-thread and noted in the prompt.
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  Image as ImageIcon,
  Microphone,
  PaperPlaneTilt,
  Stop,
  Trash,
  Wrench,
  X,
} from '@phosphor-icons/react';
import { Button } from '../../shared/ui/button';
import { Textarea } from '../../shared/ui/textarea';
import { streamAibertoAsk } from '../../infrastructure/ai/aiberto-ask-service';
import { invokeAibertoTool } from '../../infrastructure/ai/aiberto-tools-service';
import {
  probeAibertoHardware,
  type AibertoHardwareReport,
} from '../../infrastructure/ai/aiberto-hardware-probe';
import {
  getSharedAibertoScholarRuntime,
  type ScholarProgressSnapshot,
} from '../../infrastructure/ai/aiberto-scholar-webgpu-runtime';
import type { AibertoTier } from '../../domains/ai-providers/aiberto-tiers';
import { useLocale } from '../../lib/i18n';
import { pathForSettingsTab, useAppLocation } from '../shell';
import { AI_ROUTE_EVENT, readAiRoute, type AiRoute } from './ai-route-preference';
import { patchAibertoPrefs, readAibertoPrefs, subscribeAibertoPrefs } from './aiberto-prefs';
import { AibertoTierSelector } from './AibertoTierHeader';
import { AibertoScholarConsentCard } from './AibertoScholarConsentCard';
import { renderSafeChatMarkdown } from './safe-chat-markdown';
import { AibertoToolActivityList, type AibertoToolActivity } from './AibertoToolActivityCard';
import { AibertoWriteConfirmationList } from './AibertoWriteConfirmationCard';
import {
  isAibertoChatEnabled,
  isAibertoToolsReadEnabled,
  isAibertoToolsWriteEnabled,
} from './aiberto-flags';
import {
  clearAibertoCuriousIfIdle,
  markAibertoUserInteraction,
  nudgeAibertoCurious,
  getAibertoRestMode,
  setAibertoMotionMode,
} from './mascot/aiberto-runtime';
import { fetchLoreBootstrap } from '../../infrastructure/lorekeeper/lorekeeper-service';
import {
  getSetupShortcuts,
  resolveAibertoSetupMode,
  type AibertoSetupShortcutDef,
} from './aiberto-setup-context';
import {
  AibertoMentionMenu,
  AibertoSetupShortcutsBar,
} from './AibertoSetupBarAndMentions';
import {
  ALLOWED_IMAGE_MIMES,
  MAX_AUDIO_BYTES,
  MAX_IMAGE_BYTES,
  formatDuration,
  newId,
  revokeUrl,
  sanitizeUntrustedLabel,
  type ChatMessage,
  type ContextChip,
  type PendingAttachment,
} from './aiberto-chat-helpers';
import {
  AIBERTO_WRITE_PROPOSAL_EVENT,
  useAibertoWriteProposals,
} from './useAibertoWriteProposals';
import { useAibertoMentionMenu } from './useAibertoMentionMenu';
import { executeAibertoToolNavigate, executeAibertoToolSearch } from './aiberto-chat-tools';
import { buildConversationHistory, executeAibertoSend } from './aiberto-chat-send';
import { AibertoChatExternalView } from './AibertoChatExternalView';
import { AibertoChatMessageList } from './AibertoChatMessageList';
import { AibertoChatContextBar } from './AibertoChatContextBar';
import { useAibertoLiveCharacter } from './aiberto-live-character-store';
import { buildInteractiveRollCalcMessage, buildLiveBuildCheckMessage } from './aiberto-shortcut-actions';

export { AIBERTO_WRITE_PROPOSAL_EVENT };

export type AibertoChatPanelProps = {
  readonly onOpenSection: (sectionId: string) => void;
  readonly onOpenLexicon?: () => void;
};

export function AibertoChatPanel({ onOpenSection, onOpenLexicon }: AibertoChatPanelProps) {
  const { locale, t } = useLocale();
  const liveCharacter = useAibertoLiveCharacter();
  const [chatAiEnabled, toolsEnabled, writeToolsEnabled] = [
    isAibertoChatEnabled(),
    isAibertoToolsReadEnabled(),
    isAibertoToolsWriteEnabled(),
  ];
  const { navigateToPath, pathname, route: appRoute, currentView, sagaPublicId } = useAppLocation();
  const recentPhraseIdsRef = useRef<string[]>([]);
  const lastLocaleRef = useRef(locale);
  if (lastLocaleRef.current !== locale) {
    lastLocaleRef.current = locale;
    recentPhraseIdsRef.current = [];
  }
  const [sagaGmState, setSagaGmState] = useState<{
    readonly sagaPublicId: string;
    readonly isGm: boolean;
  } | null>(null);
  // Synchronously fail closed on cross-saga switches (zero 1-frame stale GM-prep flash).
  const sagaIsGm = sagaPublicId
    ? sagaGmState?.sagaPublicId === sagaPublicId
      ? sagaGmState.isGm
      : null
    : undefined;
  const preliminarySetupMode = resolveAibertoSetupMode({
    routeKind: appRoute?.kind ?? null,
    currentView,
    sagaSection: appRoute?.kind === 'saga-section' ? appRoute.section : null,
    sessionPhase: appRoute?.kind === 'session-phase' ? appRoute.phase : null,
    liveView: appRoute?.kind === 'session-live' ? appRoute.liveView : null,
    characterMode: appRoute?.kind === 'character-public' ? appRoute.mode : null,
    isSagaGm: sagaPublicId ? true : undefined,
  });
  const setupMode = resolveAibertoSetupMode({
    routeKind: appRoute?.kind ?? null,
    currentView,
    sagaSection: appRoute?.kind === 'saga-section' ? appRoute.section : null,
    sessionPhase: appRoute?.kind === 'session-phase' ? appRoute.phase : null,
    liveView: appRoute?.kind === 'session-live' ? appRoute.liveView : null,
    characterMode: appRoute?.kind === 'character-public' ? appRoute.mode : null,
    isSagaGm: sagaIsGm,
  });
  const setupShortcuts = getSetupShortcuts(setupMode.surface);
  const mentionListboxId = useId();
  const mentionOptionPrefix = useId();
  const [activeTier, setActiveTier] = useState<AibertoTier>(() => readAibertoPrefs().tier);
  const [hardwareReport, setHardwareReport] = useState<AibertoHardwareReport | null>(null);
  const scholarRuntimeRef = useRef(getSharedAibertoScholarRuntime());
  const [scholarSnapshot, setScholarSnapshot] = useState<ScholarProgressSnapshot>(() =>
    scholarRuntimeRef.current.getSnapshot(),
  );
  const [route, setRoute] = useState<AiRoute>(() => readAiRoute());
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [activities, setActivities] = useState<AibertoToolActivity[]>([]);
  const [contextChips, setContextChips] = useState<ContextChip[]>([]);
  const [contextPicker, setContextPicker] = useState('');
  const [pending, setPending] = useState<PendingAttachment[]>([]);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const messagesRef = useRef<ChatMessage[]>(messages);
  messagesRef.current = messages;
  const bottomRef = useRef<HTMLLIElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const objectUrlsRef = useRef<Set<string>>(new Set());

  const { writeProposals, handleConfirmProposal, handleDismissProposal } =
    useAibertoWriteProposals({ writeToolsEnabled, onBanner: setBanner });

  const isLiveSurface = preliminarySetupMode.isLiveSession;
  const needsSagaGmCheck = Boolean(sagaPublicId) && preliminarySetupMode.surface === 'gm-prep';
  const {
    mentionOpen,
    mentionCandidates,
    mentionLoading,
    mentionActiveIndex,
    setMentionActiveIndex,
    clearMentions,
    syncMentionFromElement,
    handlePickMention,
  } = useAibertoMentionMenu({ isLiveSurface, sagaPublicId, draft, setDraft, composerRef });

  const trackUrl = useCallback((url: string) => {
    objectUrlsRef.current.add(url);
    return url;
  }, []);

  const releaseUrl = useCallback((url: string) => {
    objectUrlsRef.current.delete(url);
    revokeUrl(url);
  }, []);

  const addContextChip = useCallback((chip: ContextChip) => {
    const safeKind = chip.kind.trim();
    const safeId = chip.id.trim();
    const safeLabel = sanitizeUntrustedLabel(chip.label, 80);
    if (
      !/^[a-z_]{1,24}$/.test(safeKind) ||
      !/^[a-zA-Z0-9_-]{1,64}$/.test(safeId) ||
      !safeLabel
    ) {
      return;
    }
    setContextChips((prev) => {
      if (prev.length >= 8 || prev.some((c) => c.kind === safeKind && c.id === safeId)) return prev;
      nudgeAibertoCurious();
      markAibertoUserInteraction();
      return [...prev, { kind: safeKind, id: safeId, label: safeLabel }];
    });
  }, []);

  useEffect(() => {
    const sync = () => setRoute(readAiRoute());
    window.addEventListener(AI_ROUTE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(AI_ROUTE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  useEffect(() => {
    return subscribeAibertoPrefs(() => {
      const nextTier = readAibertoPrefs().tier;
      setActiveTier((prev) => {
        if (prev !== nextTier) {
          abortRef.current?.abort();
          scholarRuntimeRef.current.cancelActiveAsk();
        }
        return nextTier;
      });
    });
  }, []);

  useEffect(() => {
    const runtime = scholarRuntimeRef.current;
    setScholarSnapshot(runtime.getSnapshot());
    return runtime.subscribe((next) => setScholarSnapshot(next));
  }, []);

  useEffect(() => {
    if (activeTier !== 'scholar') return;
    let active = true;
    void probeAibertoHardware()
      .then((report) => {
        if (!active) return;
        setHardwareReport(report);
        if (report.scholar.status === 'unsupported') {
          scholarRuntimeRef.current.markUnsupported();
        } else {
          scholarRuntimeRef.current.requestConsent(report.scholar.recommendedModel);
        }
      })
      .catch(() => {
        // leave report null cleanly
      });
    return () => {
      active = false;
    };
  }, [activeTier]);

  // Role-gate saga-scoped GM-prep shortcuts via Lorekeeper bootstrap (fail-closed to non-GM).
  useEffect(() => {
    if (!sagaPublicId || !needsSagaGmCheck) return;
    let active = true;
    const targetSagaId = sagaPublicId;
    void fetchLoreBootstrap(targetSagaId)
      .then((boot) => {
        if (!active) return;
        setSagaGmState({ sagaPublicId: targetSagaId, isGm: boot.access?.isGm === true });
      })
      .catch(() => {
        if (active) setSagaGmState({ sagaPublicId: targetSagaId, isGm: false });
      });
    return () => {
      active = false;
    };
  }, [sagaPublicId, needsSagaGmCheck]);

  const handleSelectTier = useCallback((tier: AibertoTier) => {
    abortRef.current?.abort();
    scholarRuntimeRef.current.cancelActiveAsk();
    setActiveTier(tier);
    patchAibertoPrefs({ tier });
    setBanner(null);
  }, []);

  const handleScholarConfirmDownload = useCallback(() => {
    if (!hardwareReport || hardwareReport.scholar.status === 'unsupported') return;
    void scholarRuntimeRef.current.confirmDownload(hardwareReport.scholar.recommendedModel);
  }, [hardwareReport]);

  const handleScholarCancelDownload = useCallback(() => {
    scholarRuntimeRef.current.cancelDownload();
  }, []);

  const handleScholarClearCache = useCallback(() => {
    void scholarRuntimeRef.current.clearCache();
  }, []);

  useEffect(() => {
    // Message list handles smart bottom-sticking auto-scroll internally during streaming.
    if (pending.length === 0 && activities.length === 0) return;
    const reduce =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    bottomRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'end' });
  }, [activities.length, pending.length]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      scholarRuntimeRef.current.cancelActiveAsk();
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      for (const url of objectUrlsRef.current) revokeUrl(url);
      objectUrlsRef.current.clear();
    };
  }, []);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    scholarRuntimeRef.current.cancelActiveAsk();
    setMessages((prev) => prev.map((m) => (m.streaming ? { ...m, streaming: false } : m)));
    setAibertoMotionMode(getAibertoRestMode());
  }, []);

  const removePending = useCallback(
    (id: string) => {
      setPending((prev) => {
        const target = prev.find((p) => p.id === id);
        if (target) releaseUrl(target.url);
        return prev.filter((p) => p.id !== id);
      });
    },
    [releaseUrl],
  );

  const addImageFiles = useCallback(
    (files: FileList | File[]) => {
      for (const file of Array.from(files)) {
        if (!ALLOWED_IMAGE_MIMES.has(file.type)) {
          setBanner('Nur Bilddateien (PNG, JPEG, WebP, GIF) sind erlaubt.');
          continue;
        }
        if (file.size > MAX_IMAGE_BYTES) {
          setBanner('Bild ist zu groß (max. 8 MB).');
          continue;
        }
        const url = trackUrl(URL.createObjectURL(file));
        const attachment: PendingAttachment = {
          id: newId(),
          kind: 'image',
          url,
          name: file.name || 'bild.png',
          mime: file.type || 'image/png',
          sizeBytes: file.size,
        };
        setPending((prev) => [...prev, attachment].slice(-6));
        nudgeAibertoCurious();
        markAibertoUserInteraction();
      }
    },
    [trackUrl],
  );

  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    setRecording(false);
  }, []);

  const startRecording = useCallback(async () => {
    if (recording || busy) return;
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setBanner('Sprachnachrichten werden in diesem Browser nicht unterstützt.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      recordChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) recordChunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        mediaRecorderRef.current = null;
        const blob = new Blob(recordChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        recordChunksRef.current = [];
        if (blob.size === 0) return;
        if (blob.size > MAX_AUDIO_BYTES) {
          setBanner('Sprachnachricht ist zu groß (max. 12 MB).');
          return;
        }
        const url = trackUrl(URL.createObjectURL(blob));
        const attachment: PendingAttachment = {
          id: newId(),
          kind: 'audio',
          url,
          name: `sprachnachricht-${Date.now()}.webm`,
          mime: blob.type || 'audio/webm',
          sizeBytes: blob.size,
        };
        setPending((prev) => [...prev, attachment].slice(-6));
        nudgeAibertoCurious();
        markAibertoUserInteraction();
      };
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
      markAibertoUserInteraction();
    } catch {
      setBanner('Mikrofonzugriff wurde verweigert oder ist nicht verfügbar.');
      setRecording(false);
    }
  }, [busy, recording, trackUrl]);

  const runToolSearch = useCallback(async () => {
    const query = draft.trim();
    if (!query || !toolsEnabled || busy) return;
    await executeAibertoToolSearch({
      query,
      invokeTool: invokeAibertoTool,
      setActivities,
      setMessages,
      setBanner,
      setBusy,
    });
  }, [busy, draft, toolsEnabled]);

  const runToolNavigate = useCallback(
    async (targetRoute: string) => {
      if (!toolsEnabled || busy) return;
      await executeAibertoToolNavigate({
        route: targetRoute,
        invokeTool: invokeAibertoTool,
        navigateToPath,
        setActivities,
        setBanner,
        setBusy,
      });
    },
    [busy, navigateToPath, toolsEnabled],
  );

  const sendPromptText = useCallback(
    async (explicitPrompt?: string) => {
      const question = (explicitPrompt ?? draft).trim();
      const attachments = explicitPrompt ? [] : pending;
      if ((!question && attachments.length === 0) || busy) return;
      if (recording) stopRecording();
      if (!explicitPrompt) {
        setDraft('');
        setPending([]);
      }
      clearMentions();
      setBanner(null);
      await executeAibertoSend({
        question,
        attachments,
        contextChips,
        history: buildConversationHistory(messagesRef.current),
        activeTier,
        character: liveCharacter,
        chatAiEnabled,
        locale,
        pathname,
        t,
        streamAskFn: streamAibertoAsk,
        createAbortController: () => new AbortController(),
        scholarRuntime: scholarRuntimeRef.current,
        recentPhraseIdsRef,
        abortRef,
        composerRef,
        setMessages,
        setBanner,
        setBusy,
      });
    },
    [activeTier, busy, chatAiEnabled, clearMentions, contextChips, draft, liveCharacter, locale, pathname, pending, recording, stopRecording, t],
  );

  const send = useCallback(() => sendPromptText(), [sendPromptText]);
  const handleSelectSetupShortcut = useCallback(
    (shortcut: AibertoSetupShortcutDef) => {
      if (shortcut.action === 'open-lexicon') { onOpenLexicon?.(); return; }
      if (shortcut.action === 'open-roll-calc') { setMessages((prev) => [...prev, buildInteractiveRollCalcMessage(liveCharacter, locale)]); return; }
      if (shortcut.action === 'run-build-check') { setMessages((prev) => [...prev, buildLiveBuildCheckMessage(liveCharacter, locale)]); return; }
      void sendPromptText(locale === 'en' ? shortcut.promptEn : shortcut.promptDe);
    },
    [liveCharacter, locale, onOpenLexicon, sendPromptText],
  );

  const canSend = !busy && (draft.trim().length > 0 || pending.length > 0);
  const showMentionMenu = mentionOpen && !setupMode.isLiveSession && Boolean(sagaPublicId);

  if (route === 'external') {
    return <AibertoChatExternalView onNavigate={navigateToPath} />;
  }

  return (
    <div className="flex h-full min-h-0 flex-col" data-aiberto-chat>
      <AibertoTierSelector activeTier={activeTier} onSelectTier={handleSelectTier} />

      {activeTier === 'scholar' ? (
        <AibertoScholarConsentCard
          hardware={hardwareReport}
          snapshot={scholarSnapshot}
          onConfirmDownload={handleScholarConfirmDownload}
          onCancelDownload={handleScholarCancelDownload}
          onClearCache={handleScholarClearCache}
          onSwitchToNovice={() => handleSelectTier('novice')}
          onOpenSageSetup={() => navigateToPath(pathForSettingsTab('ai'))}
        />
      ) : null}

      {banner ? (
        <div
          role="alert"
          className="mx-1 mb-2 flex shrink-0 items-center justify-between gap-2 rounded-md border border-border bg-muted/50 px-3 py-1.5 text-xs text-foreground"
          data-aiberto-chat-banner
        >
          <span className="min-w-0 flex-1 break-words">{banner}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-11 w-11 shrink-0"
            aria-label={t('aiberto.composer.dismissBanner')}
            onClick={() => setBanner(null)}
          >
            <X size={16} weight="regular" aria-hidden />
          </Button>
        </div>
      ) : null}

      {writeToolsEnabled && writeProposals.length > 0 ? (
        <div className="mb-2 max-h-52 shrink-0 overflow-y-auto px-1" data-aiberto-write-tools-surface>
          <AibertoWriteConfirmationList
            items={writeProposals}
            onConfirm={(item) => void handleConfirmProposal(item)}
            onDismiss={(item) => void handleDismissProposal(item)}
          />
        </div>
      ) : null}

      {toolsEnabled ? (
        <div className="mb-2 shrink-0 space-y-2 px-1" data-aiberto-tools-surface>
          <AibertoToolActivityList activities={activities} />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={busy || !draft.trim()}
              onClick={() => void runToolSearch()}
              aria-label="Regelbuch-Tool suchen"
              data-aiberto-tool-run="rulebook.search"
            >
              <Wrench size={16} weight="regular" aria-hidden className="mr-1.5" />
              Tool: Suche
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={busy}
              onClick={() => void runToolNavigate('library')}
              aria-label="Zur Bibliothek navigieren"
              data-aiberto-tool-run="app.navigate"
            >
              Tool: Bibliothek
            </Button>
          </div>
        </div>
      ) : null}

      <AibertoChatMessageList
        messages={messages}
        activeTier={activeTier}
        t={t}
        bottomRef={bottomRef}
        renderMarkdown={renderSafeChatMarkdown}
        onSendPrompt={(promptText) => void sendPromptText(promptText)}
        onOpenSection={onOpenSection}
        onNavigate={navigateToPath}
        onSelectTier={handleSelectTier}
      />

      <div
        className="mt-2 shrink-0 space-y-2 border-t border-border pt-2"
        data-aiberto-context-dropzone
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          const files = event.dataTransfer.files;
          if (files?.length) {
            addImageFiles(files);
            return;
          }
          const kind = event.dataTransfer.getData('application/x-sagatree-entity-kind');
          const id = event.dataTransfer.getData('application/x-sagatree-entity-id');
          const label = event.dataTransfer.getData('application/x-sagatree-entity-label') || id;
          if (!kind || !id) return;
          addContextChip({ kind, id, label });
        }}
      >
        <AibertoChatContextBar
          contextChips={contextChips}
          pending={pending}
          contextPicker={contextPicker}
          fileRef={fileRef}
          onRemoveChip={(chip) =>
            setContextChips((prev) =>
              prev.filter((c) => !(c.kind === chip.kind && c.id === chip.id)),
            )
          }
          onRemovePending={removePending}
          onContextPickerChange={setContextPicker}
          onAddChip={addContextChip}
          onAddImageFiles={addImageFiles}
        />

        <AibertoSetupShortcutsBar
          isLiveSession={setupMode.isLiveSession}
          shortcuts={setupShortcuts}
          disabled={busy}
          liveCharacterLabel={setupMode.surface === 'character-build' && liveCharacter ? t('aiberto.setupShortcuts.liveHeroLabel', { name: liveCharacter.name, level: liveCharacter.level }) : null}
          onSelectShortcut={handleSelectSetupShortcut}
        />

        <AibertoMentionMenu
          open={showMentionMenu}
          loading={mentionLoading}
          candidates={mentionCandidates}
          activeIndex={mentionActiveIndex}
          listboxId={mentionListboxId}
          optionIdPrefix={mentionOptionPrefix}
          onPick={handlePickMention}
        />

        <div className="flex items-end gap-2 rounded-2xl border border-border bg-card p-2 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-11 w-11 shrink-0"
            disabled={busy}
            aria-label={t('aiberto.composer.attachImage')}
            data-aiberto-attach-image
            onClick={() => fileRef.current?.click()}
          >
            <ImageIcon size={20} weight="regular" aria-hidden />
          </Button>
          <Button
            type="button"
            variant={recording ? 'destructive' : 'ghost'}
            size="icon"
            className="h-11 w-11 shrink-0"
            disabled={busy}
            aria-label={
              recording ? t('aiberto.composer.stopRecording') : t('aiberto.composer.recordVoice')
            }
            aria-pressed={recording}
            data-aiberto-attach-voice
            onClick={() => {
              if (recording) stopRecording();
              else void startRecording();
            }}
          >
            {recording ? (
              <Stop size={20} weight="fill" aria-hidden />
            ) : (
              <Microphone size={20} weight="regular" aria-hidden />
            )}
          </Button>
          <div className="min-w-0 flex-1">
            {recording ? (
              <p className="flex min-h-11 items-center gap-2 px-2 text-sm text-destructive" role="status">
                <span className="size-2 animate-pulse rounded-full bg-destructive motion-reduce:animate-none" aria-hidden />
                {t('aiberto.composer.recordingStatus', {
                  duration: formatDuration(recordSeconds),
                })}
              </p>
            ) : (
              <>
                <label className="sr-only" htmlFor="aiberto-chat-input">
                  {t('aiberto.composer.inputLabel')}
                </label>
                <Textarea
                  ref={composerRef}
                  id="aiberto-chat-input"
                  value={draft}
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={showMentionMenu}
                  aria-controls={showMentionMenu ? mentionListboxId : undefined}
                  aria-activedescendant={
                    showMentionMenu && !mentionLoading && mentionCandidates[mentionActiveIndex]
                      ? `${mentionOptionPrefix}-${mentionActiveIndex}`
                      : undefined
                  }
                  onChange={(event) => {
                    const value = event.target.value;
                    setDraft(value);
                    syncMentionFromElement(event.target, value);
                    markAibertoUserInteraction();
                    if (value.trim() || pending.length > 0) nudgeAibertoCurious();
                    else clearAibertoCuriousIfIdle();
                  }}
                  onClick={(event) => {
                    syncMentionFromElement(event.currentTarget, event.currentTarget.value);
                  }}
                  onKeyUp={(event) => {
                    if (
                      event.key === 'ArrowLeft' ||
                      event.key === 'ArrowRight' ||
                      event.key === 'Home' ||
                      event.key === 'End'
                    ) {
                      syncMentionFromElement(event.currentTarget, event.currentTarget.value);
                    }
                  }}
                  onFocus={() => {
                    markAibertoUserInteraction();
                    if (draft.trim() || pending.length > 0 || contextChips.length > 0) {
                      nudgeAibertoCurious();
                    }
                  }}
                  onBlur={() => {
                    clearMentions();
                    if (!draft.trim() && pending.length === 0 && contextChips.length === 0) {
                      clearAibertoCuriousIfIdle();
                    }
                  }}
                  placeholder={
                    activeTier === 'novice'
                      ? t('aiberto.composer.placeholderNovice')
                      : t('aiberto.composer.placeholder')
                  }
                  className="min-h-11 max-h-32 resize-none border-0 bg-transparent px-2 py-2.5 shadow-none focus-visible:ring-0"
                  rows={1}
                  disabled={busy}
                  data-aiberto-chat-input
                  onKeyDown={(event) => {
                    markAibertoUserInteraction();
                    if (showMentionMenu && !mentionLoading && mentionCandidates.length > 0) {
                      if (event.key === 'ArrowDown') {
                        event.preventDefault();
                        setMentionActiveIndex((i) => (i + 1) % mentionCandidates.length);
                        return;
                      }
                      if (event.key === 'ArrowUp') {
                        event.preventDefault();
                        setMentionActiveIndex((i) => (i - 1 + mentionCandidates.length) % mentionCandidates.length);
                        return;
                      }
                      if (event.key === 'Enter' || event.key === 'Tab') {
                        const chosen = mentionCandidates[mentionActiveIndex];
                        if (chosen) {
                          event.preventDefault();
                          handlePickMention(chosen);
                          return;
                        }
                      }
                    }
                    if (event.key === 'Escape' && mentionOpen && !setupMode.isLiveSession) {
                      event.preventDefault();
                      clearMentions();
                      return;
                    }
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault();
                      void send();
                    }
                  }}
                />
              </>
            )}
          </div>
          {busy ? (
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-11 w-11 shrink-0"
              onClick={stop}
              aria-label={t('aiberto.composer.stop')}
              data-aiberto-chat-stop
            >
              <Stop size={18} weight="regular" aria-hidden />
            </Button>
          ) : (
            <Button
              type="button"
              size="icon"
              className="h-11 w-11 shrink-0"
              onClick={() => void send()}
              disabled={!canSend || recording}
              aria-label={t('aiberto.composer.send')}
              data-aiberto-chat-send
            >
              <PaperPlaneTilt size={18} weight="regular" aria-hidden />
            </Button>
          )}
        </div>
        {pending.length > 0 ? (
          <div className="flex justify-end px-1">
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 text-xs text-muted-foreground"
              onClick={() => {
                for (const att of pending) releaseUrl(att.url);
                setPending([]);
              }}
            >
              <Trash size={16} weight="regular" aria-hidden className="mr-1" />
              {t('aiberto.composer.discardAttachments')}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
