/**
 * AibertoChatPanel — chatbox UI with text, image and voice attachments (AIB-05/06).
 * Location: src/app/ai-assistant/AibertoChatPanel.tsx
 *
 * Chat is RAM-only (reload clears). Media stays as session blob URLs.
 * AI ask remains text-based; attachments are shown in-thread and noted in the prompt.
 */
import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState } from 'react';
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
import { ScrollArea } from '../../shared/ui/scroll-area';
import { Badge } from '../../shared/ui/badge';
import {
  streamAibertoAsk,
  type AibertoAskCitation,
} from '../../infrastructure/ai/aiberto-ask-service';
import {
  confirmAibertoWriteProposal,
  dismissAibertoWriteProposal,
  invokeAibertoTool,
} from '../../infrastructure/ai/aiberto-tools-service';
import {
  probeAibertoHardware,
  type AibertoHardwareReport,
} from '../../infrastructure/ai/aiberto-hardware-probe';
import {
  getSharedAibertoScholarRuntime,
  type ScholarProgressSnapshot,
} from '../../infrastructure/ai/aiberto-scholar-webgpu-runtime';
import { runAibertoOrchestrator } from '../../infrastructure/ai/aiberto-orchestrator';
import {
  composeNovicePhrase,
  stripStreamingWidgetFences,
  type AibertoReplyBlock,
  type AibertoTier,
} from '../../domains/ai-providers/aiberto-tiers';
import { getSagaTreeCoreRulebookIndex } from '../../domains/rulebook';
import { useLocale } from '../../lib/i18n';
import { pathForSettingsTab, useAppLocation } from '../shell';
import {
  AI_ROUTE_EVENT,
  readAiRoute,
  writeAiRoute,
  type AiRoute,
} from './ai-route-preference';
import {
  patchAibertoPrefs,
  readAibertoPrefs,
  subscribeAibertoPrefs,
} from './aiberto-prefs';
import {
  AibertoModeBadge,
  AibertoTierSelector,
  type AibertoModeBadgeInfo,
} from './AibertoTierHeader';
import { AibertoScholarConsentCard } from './AibertoScholarConsentCard';
const AibertoWidgetRenderer = lazy(() =>
  import('./widgets/AibertoWidgetRenderer').then((m) => ({ default: m.AibertoWidgetRenderer })),
);
import { renderSafeChatMarkdown } from './safe-chat-markdown';
import {
  AibertoToolActivityList,
  type AibertoToolActivity,
  type AibertoToolActivityStatus,
} from './AibertoToolActivityCard';
import {
  AibertoWriteConfirmationList,
  type AibertoWriteCardItem,
} from './AibertoWriteConfirmationCard';
import type { AibertoWriteProposal } from '../../infrastructure/ai/aiberto-tools-service';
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
import {
  fetchLoreBootstrap,
  listMentionCandidates,
} from '../../infrastructure/lorekeeper/lorekeeper-service';
import type { LoreMentionCandidate } from '../../domains/lorekeeper';
import {
  extractActiveAtMentionQuery,
  getSetupShortcuts,
  insertAtMention,
  resolveAibertoSetupMode,
  type ActiveAtMention,
  type AibertoSetupShortcutDef,
} from './aiberto-setup-context';
import {
  AibertoMentionMenu,
  AibertoSetupShortcutsBar,
} from './AibertoSetupBarAndMentions';

export const AIBERTO_WRITE_PROPOSAL_EVENT = 'sagatree:aiberto-write-proposal';

export type AibertoChatPanelProps = {
  readonly onOpenSection: (sectionId: string) => void;
};

type ChatRole = 'user' | 'assistant' | 'system';

type ChatAttachment = {
  readonly id: string;
  readonly kind: 'image' | 'audio';
  readonly url: string;
  readonly name: string;
  readonly mime: string;
  readonly sizeBytes: number;
};

type ChatMessage = {
  readonly id: string;
  readonly role: ChatRole;
  readonly text: string;
  readonly attachments?: readonly ChatAttachment[];
  readonly citations?: readonly AibertoAskCitation[];
  readonly blocks?: readonly AibertoReplyBlock[];
  readonly modeBadge?: AibertoModeBadgeInfo;
  readonly streaming?: boolean;
};

type PendingAttachment = ChatAttachment;

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_AUDIO_BYTES = 12 * 1024 * 1024;
const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif';
const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `msg-${crypto.randomUUID()}`;
  }
  return `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function sanitizeUntrustedLabel(raw: string, maxLen = 80): string {
  let out = '';
  for (let i = 0; i < raw.length && out.length < maxLen; i += 1) {
    const code = raw.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      out += ' ';
    } else {
      out += raw[i] ?? '';
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

function applyClientNavigate(path: string, navigateToPath: (path: string) => void): void {
  navigateToPath(path);
}

function revokeUrl(url: string): void {
  try {
    URL.revokeObjectURL(url);
  } catch {
    // ignore
  }
}

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function attachmentPromptNote(attachments: readonly ChatAttachment[]): string {
  if (attachments.length === 0) return '';
  const parts = attachments.map((a) => {
    const safeName = sanitizeUntrustedLabel(a.name, 64) || 'attachment';
    return a.kind === 'image' ? `Bild „${safeName}“` : `Sprachnachricht „${safeName}“`;
  });
  return `[Anhang: ${parts.join(', ')}]`;
}

type ContextChip = {
  readonly kind: string;
  readonly id: string;
  readonly label: string;
};

export function AibertoChatPanel({ onOpenSection }: AibertoChatPanelProps) {
  const { locale, t } = useLocale();
  const chatAiEnabled = isAibertoChatEnabled();
  const toolsEnabled = isAibertoToolsReadEnabled();
  const writeToolsEnabled = isAibertoToolsWriteEnabled();
  const {
    navigateToPath,
    pathname,
    route: appRoute,
    currentView,
    sagaPublicId,
  } = useAppLocation();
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
  const mentionRafRef = useRef<number | null>(null);
  const [mentionMatch, setMentionMatch] = useState<ActiveAtMention | null>(null);
  const [mentionCandidates, setMentionCandidates] = useState<LoreMentionCandidate[]>([]);
  const [mentionLoading, setMentionLoading] = useState(false);
  const [mentionActiveIndex, setMentionActiveIndex] = useState(0);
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
  const [writeProposals, setWriteProposals] = useState<AibertoWriteCardItem[]>([]);
  const [contextChips, setContextChips] = useState<ContextChip[]>([]);
  const [contextPicker, setContextPicker] = useState('');
  const [pending, setPending] = useState<PendingAttachment[]>([]);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLLIElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const objectUrlsRef = useRef<Set<string>>(new Set());
  const inFlightProposalsRef = useRef<Set<string>>(new Set());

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

  const isLiveSurface = preliminarySetupMode.isLiveSession;
  const needsSagaGmCheck = Boolean(sagaPublicId) && preliminarySetupMode.surface === 'gm-prep';
  const mentionOpen = Boolean(mentionMatch);
  const mentionQuery = mentionMatch?.query ?? '';

  // Role-gate saga-scoped GM-prep shortcuts via Lorekeeper bootstrap (fail-closed to non-GM).
  useEffect(() => {
    if (!sagaPublicId || !needsSagaGmCheck) {
      return;
    }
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

  // Strictly dismiss @-autocomplete when entering any live PERFORMANCE route (R1-#10).
  useEffect(() => {
    if (isLiveSurface) {
      setMentionMatch(null);
      setMentionCandidates([]);
      setMentionLoading(false);
    }
  }, [isLiveSurface]);

  useEffect(() => {
    return () => {
      if (mentionRafRef.current !== null) {
        cancelAnimationFrame(mentionRafRef.current);
        mentionRafRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (isLiveSurface || !mentionOpen || !sagaPublicId) {
      setMentionCandidates([]);
      setMentionLoading(false);
      return;
    }
    let active = true;
    setMentionCandidates([]);
    setMentionLoading(true);
    const timer = setTimeout(() => {
      void listMentionCandidates(sagaPublicId, mentionQuery || undefined)
        .then((items) => {
          if (!active) return;
          setMentionCandidates(items.slice(0, 8));
          setMentionActiveIndex(0);
          setMentionLoading(false);
        })
        .catch(() => {
          if (!active) return;
          setMentionCandidates([]);
          setMentionLoading(false);
        });
    }, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [isLiveSurface, mentionQuery, mentionOpen, sagaPublicId]);

  const syncMentionFromElement = useCallback(
    (el: HTMLTextAreaElement, value: string) => {
      if (isLiveSurface) {
        setMentionMatch(null);
        setMentionCandidates([]);
        return;
      }
      const caret = el.selectionStart ?? value.length;
      const activeMention = extractActiveAtMentionQuery(value, caret);
      setMentionMatch(activeMention);
      if (!activeMention) setMentionCandidates([]);
    },
    [isLiveSurface],
  );

  const handlePickMention = useCallback(
    (candidate: LoreMentionCandidate) => {
      if (!mentionMatch) return;
      const { nextDraft, nextCaret } = insertAtMention(draft, mentionMatch, candidate.label);
      setDraft(nextDraft);
      setMentionMatch(null);
      setMentionCandidates([]);
      if (mentionRafRef.current !== null) {
        cancelAnimationFrame(mentionRafRef.current);
      }
      mentionRafRef.current = requestAnimationFrame(() => {
        mentionRafRef.current = null;
        const el = composerRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(nextCaret, nextCaret);
        }
      });
    },
    [draft, mentionMatch],
  );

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
    if (!writeToolsEnabled) return;
    const onProposal = (event: Event) => {
      const detail = (event as CustomEvent<AibertoWriteProposal>).detail;
      if (
        !detail ||
        typeof detail !== 'object' ||
        detail.status !== 'pending' ||
        typeof detail.proposalId !== 'string' ||
        !detail.proposalId.trim() ||
        typeof detail.toolId !== 'string' ||
        !detail.toolId.trim() ||
        typeof detail.nonce !== 'string' ||
        !detail.nonce.trim() ||
        typeof detail.argsHash !== 'string' ||
        !detail.argsHash.trim() ||
        typeof detail.expectedRevision !== 'string' ||
        !detail.expectedRevision.trim() ||
        typeof detail.summaryDe !== 'string' ||
        !detail.summaryDe.trim() ||
        typeof detail.expiresAt !== 'string' ||
        !Number.isFinite(Date.parse(detail.expiresAt)) ||
        typeof detail.createdAt !== 'string' ||
        !Number.isFinite(Date.parse(detail.createdAt)) ||
        !detail.preview ||
        typeof detail.preview !== 'object' ||
        Array.isArray(detail.preview)
      ) {
        return;
      }
      const key =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `idem-${crypto.randomUUID()}`
          : `idem-${detail.proposalId}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      setWriteProposals((prev) => {
        if (prev.some((entry) => entry.proposal.proposalId === detail.proposalId)) {
          return prev;
        }
        return [
          {
            proposal: detail,
            clientIdempotencyKey: key,
            uiState: 'pending' as const,
          },
          ...prev,
        ].slice(0, 12);
      });
    };
    window.addEventListener(AIBERTO_WRITE_PROPOSAL_EVENT, onProposal);
    return () => {
      window.removeEventListener(AIBERTO_WRITE_PROPOSAL_EVENT, onProposal);
    };
  }, [writeToolsEnabled]);

  useEffect(() => {
    const reduce =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    bottomRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'end' });
  }, [messages.length, busy, activities.length, pending.length]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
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
    setMessages((prev) =>
      prev.map((m) => (m.streaming ? { ...m, streaming: false } : m)),
    );
    setAibertoMotionMode(getAibertoRestMode());
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => composerRef.current?.focus());
    }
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
      const list = Array.from(files);
      for (const file of list) {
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
      const mime =
        MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/webm')
            ? 'audio/webm'
            : '';
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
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
    const activityId = newId();
    const pendingSearch: AibertoToolActivity = {
      id: activityId,
      toolId: 'rulebook.search',
      labelDe: 'Regelbuch suchen',
      status: 'pending',
    };
    setActivities((prev) => [pendingSearch, ...prev].slice(0, 12));
    setBusy(true);
    setAibertoMotionMode('working');
    const result = await invokeAibertoTool('rulebook.search', { query, limit: 5 });
    if (result.status === 'ok') {
      const hits =
        result.data &&
        typeof result.data === 'object' &&
        result.data !== null &&
        'hits' in result.data &&
        Array.isArray((result.data as { hits: unknown }).hits)
          ? (result.data as { hits: readonly { sectionId?: string; title?: string }[] }).hits
          : [];
      setActivities((prev) =>
        prev.map((a) =>
          a.id === activityId
            ? {
                ...a,
                status: 'ok' satisfies AibertoToolActivityStatus,
                detail: `${hits.length} Treffer`,
              }
            : a,
        ),
      );
      setMessages((prev) => [
        ...prev,
        {
          id: newId(),
          role: 'system',
          text:
            hits.length > 0
              ? `Tool rulebook.search: ${hits
                  .slice(0, 5)
                  .map((h) => h.title || h.sectionId || '?')
                  .join(' · ')}`
              : 'Tool rulebook.search: keine Treffer.',
        },
      ]);
    } else {
      const denied = result.status === 'error' && result.code === 'FORBIDDEN';
      const nextStatus: AibertoToolActivityStatus = denied ? 'denied' : 'error';
      setActivities((prev) =>
        prev.map((a) =>
          a.id === activityId
            ? {
                ...a,
                status: nextStatus,
                detail: result.message,
              }
            : a,
        ),
      );
      setBanner(result.message);
      setAibertoMotionMode('error');
      setBusy(false);
      return;
    }
    setAibertoMotionMode('success');
    setBusy(false);
  }, [busy, draft, toolsEnabled]);

  const runToolNavigate = useCallback(
    async (route: string) => {
      if (!toolsEnabled || busy) return;
      const activityId = newId();
      const pendingNav: AibertoToolActivity = {
        id: activityId,
        toolId: 'app.navigate',
        labelDe: 'Navigieren',
        status: 'pending',
      };
      setActivities((prev) => [pendingNav, ...prev].slice(0, 12));
      setBusy(true);
      setAibertoMotionMode('working');
      const result = await invokeAibertoTool('app.navigate', { route });
      if (result.status === 'ok' && result.clientAction) {
        setActivities((prev) =>
          prev.map((a) =>
            a.id === activityId
              ? {
                  ...a,
                  status: 'ok' satisfies AibertoToolActivityStatus,
                  detail: result.clientAction?.path,
                }
              : a,
          ),
        );
        applyClientNavigate(result.clientAction.path, navigateToPath);
        setAibertoMotionMode('success');
      } else {
        setActivities((prev) =>
          prev.map((a) =>
            a.id === activityId
              ? {
                  ...a,
                  status: 'error' satisfies AibertoToolActivityStatus,
                  detail: result.status === 'ok' ? 'Keine ClientAction' : result.message,
                }
              : a,
          ),
        );
        if (result.status !== 'ok') setBanner(result.message);
        setAibertoMotionMode('error');
      }
      setBusy(false);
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
      setMentionMatch(null);
      setMentionCandidates([]);
      setBanner(null);
      const contextPrefix =
        contextChips.length > 0
          ? `Kontext: ${contextChips.map((c) => `${c.kind}:${c.id} (${c.label})`).join('; ')}\n\n`
          : '';
      const note = attachmentPromptNote(attachments);
      const displayText = question || (attachments.length > 0 ? note : '');
      const askBody = [contextPrefix.trim(), note, question]
        .filter(Boolean)
        .join('\n\n')
        .slice(0, 2_000);

      const userMsg: ChatMessage = {
        id: newId(),
        role: 'user',
        text: displayText,
        attachments,
      };

      const isStreamingCandidate =
        activeTier === 'sage'
          ? chatAiEnabled
          : activeTier === 'scholar' && scholarRuntimeRef.current.getSnapshot().status === 'ready';

      // Attachment-only messages on offline/fallback paths stay local text-only.
      if (!question && attachments.length > 0 && !isStreamingCandidate) {
        setMessages((prev) => [
          ...prev,
          userMsg,
          {
            id: newId(),
            role: 'assistant',
            text:
              locale === 'en'
                ? 'Attachments are stored locally in this tab. Offline mode is text-only — switch to Sage with an active provider to analyze attachments.'
                : 'Anhänge bleiben lokal in diesem Tab. Der Offline-Modus arbeitet textbasiert — wechsle zu Weiser mit aktivem Provider für Anhänge.',
            modeBadge: { kind: activeTier === 'novice' ? 'novice' : 'novice-fallback' },
          },
        ]);
        setAibertoMotionMode('success');
        return;
      }

      if (!isStreamingCandidate) {
        try {
          const result = await runAibertoOrchestrator({
            tier: activeTier,
            prompt: question,
            askBody,
            locale,
            index: getSagaTreeCoreRulebookIndex(),
            recentPhraseIds: recentPhraseIdsRef.current,
            tableContext: { activeRoute: pathname },
            chatAiEnabled,
            scholarRuntime: scholarRuntimeRef.current,
            streamAskFn: streamAibertoAsk,
          });
          if (result.usedPhraseIds && result.usedPhraseIds.length > 0) {
            recentPhraseIdsRef.current = [...result.usedPhraseIds];
          }
          if (result.bannerMessage) setBanner(result.bannerMessage);
          setMessages((prev) => [
            ...prev,
            userMsg,
            {
              id: newId(),
              role: result.status === 'error' ? 'system' : 'assistant',
              text: result.text,
              blocks: result.blocks.length > 0 ? result.blocks : undefined,
              citations: result.citations,
              modeBadge: result.modeBadge,
            },
          ]);
          setAibertoMotionMode(result.status === 'error' ? 'error' : 'success');
        } catch {
          const fallbackPhrase = composeNovicePhrase({
            category: 'context_error',
            locale,
            seed: question,
            recentPhraseIds: recentPhraseIdsRef.current,
            context: { activeRoute: pathname },
            includeOpener: false,
          });
          recentPhraseIdsRef.current = [...fallbackPhrase.usedPhraseIds];
          setMessages((prev) => [
            ...prev,
            userMsg,
            {
              id: newId(),
              role: 'system',
              text: fallbackPhrase.text,
            },
          ]);
          setAibertoMotionMode('error');
        }
        return;
      }

      const assistantId = newId();
      const initialBadge =
        activeTier === 'scholar'
          ? {
              kind: 'scholar' as const,
              modelName: scholarRuntimeRef.current.getSnapshot().modelId ?? 'WebGPU',
            }
          : { kind: 'sage' as const };

      setMessages((prev) => [
        ...prev,
        userMsg,
        {
          id: assistantId,
          role: 'assistant',
          text: '',
          streaming: true,
          citations: [],
          modeBadge: initialBadge,
        },
      ]);
      setBusy(true);
      setAibertoMotionMode('thinking');
      const controller = new AbortController();
      abortRef.current = controller;
      let sawToken = false;

      try {
        const result = await runAibertoOrchestrator({
          tier: activeTier,
          prompt: question,
          askBody,
          locale,
          index: getSagaTreeCoreRulebookIndex(),
          recentPhraseIds: recentPhraseIdsRef.current,
          tableContext: { activeRoute: pathname },
          chatAiEnabled,
          scholarRuntime: scholarRuntimeRef.current,
          signal: controller.signal,
          streamAskFn: streamAibertoAsk,
          onMeta: (meta) => {
            if (abortRef.current !== controller || controller.signal.aborted) return;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      modeBadge: {
                        kind: 'sage',
                        provider: meta.provider,
                        model: meta.model,
                      },
                    }
                  : m,
              ),
            );
          },
          onToken: (chunk) => {
            if (abortRef.current !== controller || controller.signal.aborted) return;
            if (!sawToken) {
              sawToken = true;
              setAibertoMotionMode('speaking');
            }
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, text: `${m.text}${chunk}` } : m,
              ),
            );
          },
        });

        const wasAborted = controller.signal.aborted || result.status === 'aborted';
        if (result.usedPhraseIds && result.usedPhraseIds.length > 0 && !wasAborted) {
          recentPhraseIdsRef.current = [...result.usedPhraseIds];
        }
        if (result.bannerMessage && !wasAborted) setBanner(result.bannerMessage);
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== assistantId) return m;
            if (wasAborted) {
              const cleaned = stripStreamingWidgetFences(result.text || m.text).displayText;
              return {
                ...m,
                role: cleaned ? 'assistant' : 'system',
                text: cleaned || t('aiberto.composer.aborted'),
                blocks: undefined,
                citations: [],
                modeBadge: cleaned ? result.modeBadge : undefined,
                streaming: false,
              };
            }
            const nextText =
              !result.text && result.blocks.length === 0 && (result.droppedWidgetCount ?? 0) > 0
                ? t('aiberto.widgets.droppedNotice')
                : result.text;
            return {
              ...m,
              role: result.status === 'error' ? 'system' : 'assistant',
              text: nextText,
              blocks: result.blocks.length > 0 ? result.blocks : undefined,
              citations: result.citations,
              modeBadge: result.status === 'error' ? undefined : result.modeBadge,
              streaming: false,
            };
          }),
        );
        if (abortRef.current === controller) {
          setAibertoMotionMode(
            wasAborted ? getAibertoRestMode() : result.status === 'error' ? 'error' : 'success',
          );
        }
      } catch {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  role: 'system',
                  text: t('aiberto.composer.aborted'),
                  blocks: undefined,
                  citations: [],
                  modeBadge: undefined,
                  streaming: false,
                }
              : m,
          ),
        );
        if (abortRef.current === controller) {
          setAibertoMotionMode('error');
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setBusy(false);
          if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(() => composerRef.current?.focus());
          }
        }
      }
    },
    [
      activeTier,
      busy,
      chatAiEnabled,
      contextChips,
      draft,
      locale,
      pathname,
      pending,
      recording,
      stopRecording,
      t,
    ],
  );

  const send = useCallback(() => sendPromptText(), [sendPromptText]);

  const handleSelectSetupShortcut = useCallback(
    (shortcut: AibertoSetupShortcutDef) => {
      void sendPromptText(locale === 'en' ? shortcut.promptEn : shortcut.promptDe);
    },
    [locale, sendPromptText],
  );

  const handleConfirmProposal = useCallback(async (item: AibertoWriteCardItem) => {
    const proposalId = item.proposal.proposalId;
    if (inFlightProposalsRef.current.has(proposalId)) return;
    inFlightProposalsRef.current.add(proposalId);
    setWriteProposals((prev) =>
      prev.map((entry) =>
        entry.proposal.proposalId === proposalId
          ? { ...entry, uiState: 'submitting', message: undefined }
          : entry,
      ),
    );
    setAibertoMotionMode('working');
    try {
      const result = await confirmAibertoWriteProposal({
        proposalId,
        nonce: item.proposal.nonce,
        argsHash: item.proposal.argsHash,
        expectedRevision: item.proposal.expectedRevision,
        idempotencyKey: item.clientIdempotencyKey,
      });
      if (result.status === 'ok') {
        setWriteProposals((prev) =>
          prev.map((entry) =>
            entry.proposal.proposalId === proposalId
              ? {
                  ...entry,
                  uiState: 'applied',
                  message: result.idempotentReplay
                    ? 'Bereits übernommen (idempotente Wiederholung).'
                    : 'Änderung erfolgreich übernommen.',
                }
              : entry,
          ),
        );
        setAibertoMotionMode('success');
        return;
      }
      const nextState =
        result.code === 'STALE_REVISION'
          ? 'stale'
          : result.code === 'PROPOSAL_EXPIRED'
            ? 'expired'
            : 'error';
      setWriteProposals((prev) =>
        prev.map((entry) =>
          entry.proposal.proposalId === proposalId
            ? { ...entry, uiState: nextState, message: result.message }
            : entry,
        ),
      );
      setBanner(result.message);
      setAibertoMotionMode('error');
    } finally {
      inFlightProposalsRef.current.delete(proposalId);
    }
  }, []);

  const handleDismissProposal = useCallback(async (item: AibertoWriteCardItem) => {
    const proposalId = item.proposal.proposalId;
    if (inFlightProposalsRef.current.has(proposalId)) return;
    inFlightProposalsRef.current.add(proposalId);
    try {
      const result = await dismissAibertoWriteProposal(proposalId);
      if (result.status === 'ok') {
        setWriteProposals((prev) =>
          prev.map((entry) =>
            entry.proposal.proposalId === proposalId
              ? { ...entry, uiState: 'dismissed', message: 'Vorschlag verworfen.' }
              : entry,
          ),
        );
        return;
      }
      setBanner(result.message);
    } finally {
      inFlightProposalsRef.current.delete(proposalId);
    }
  }, []);

  const canSend = !busy && (draft.trim().length > 0 || pending.length > 0);

  if (route === 'external') {
    return (
      <div
        className="flex h-full min-h-0 flex-col justify-center gap-4 p-3"
        data-aiberto-chat
        data-aiberto-external
      >
        <div className="space-y-2 rounded-lg border border-foreground/10 bg-muted/20 p-4">
          <p className="text-base font-medium text-foreground">Aiberto spricht hier nicht</p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Du nutzt die KI außerhalb. ChatGPT oder Claude stellt die Fragen, SagaTree
            liefert Regeln und Figuren. Aiberto bekommt dadurch kein Modell.
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            type="button"
            className="min-h-11"
            onClick={() => writeAiRoute('aiberto')}
            data-aiberto-use-in-app
          >
            Doch mit Aiberto sprechen
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => navigateToPath(pathForSettingsTab('ai'))}
            data-aiberto-open-ai-settings
          >
            Verbindung ansehen
          </Button>
        </div>
      </div>
    );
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

      <ScrollArea className="min-h-0 flex-1 overflow-hidden rounded-xl bg-muted/20">
        <ul
          className="flex flex-col gap-2 p-3"
          role="log"
          aria-live="polite"
          data-aiberto-chat-messages
        >
          {messages.length === 0 ? (
            <li className="space-y-3 rounded-xl border border-dashed border-border bg-card/60 px-4 py-5 text-center text-sm text-muted-foreground">
              <p>{t('aiberto.composer.emptyTitle')}</p>
              <span className="block text-xs">{t('aiberto.composer.emptyHint')}</span>
              {activeTier === 'novice' ? (
                <div className="flex flex-wrap justify-center gap-1.5 pt-1" data-aiberto-starters>
                  {(
                    [
                      t('aiberto.widgets.noviceStarterStealth'),
                      t('aiberto.widgets.noviceStarterStats'),
                      t('aiberto.widgets.noviceStarterInventory'),
                    ] as const
                  ).map((starter) => (
                    <Button
                      key={starter}
                      type="button"
                      variant="outline"
                      className="min-h-11 whitespace-normal text-xs"
                      onClick={() => void sendPromptText(starter)}
                    >
                      {starter}
                    </Button>
                  ))}
                </div>
              ) : null}
            </li>
          ) : null}
          {messages.map((message) => {
            const isUser = message.role === 'user';
            return (
              <li
                key={message.id}
                className={`flex w-full ${isUser ? 'justify-end' : 'justify-start'}`}
                data-aiberto-chat-role={message.role}
              >
                <div
                  className={`${
                    message.blocks && message.blocks.length > 0 ? 'w-full max-w-full' : 'max-w-[92%]'
                  } min-w-0 rounded-2xl px-3 py-2 text-sm shadow-sm ${
                    isUser
                      ? 'rounded-br-md bg-primary text-primary-foreground'
                      : message.role === 'system'
                        ? 'rounded-bl-md border border-border bg-muted/50 text-muted-foreground'
                        : 'rounded-bl-md border border-border bg-card text-foreground'
                  }`}
                >
                  {!isUser && message.modeBadge ? (
                    <AibertoModeBadge info={message.modeBadge} />
                  ) : null}
                  {message.attachments && message.attachments.length > 0 ? (
                    <div className="mb-2 space-y-2">
                      {message.attachments.map((att) =>
                        att.kind === 'image' ? (
                          <a
                            key={att.id}
                            href={att.url}
                            target="_blank"
                            rel="noreferrer"
                            className="block overflow-hidden rounded-xl"
                          >
                            <img
                              src={att.url}
                              alt={att.name}
                              className="max-h-56 w-full object-cover"
                            />
                          </a>
                        ) : (
                          <div key={att.id} className="rounded-xl bg-black/10 p-2 dark:bg-white/10">
                            <audio controls src={att.url} className="w-full" preload="metadata">
                              Sprachnachricht
                            </audio>
                            <p className="mt-1 truncate text-[11px] opacity-80">{att.name}</p>
                          </div>
                        ),
                      )}
                    </div>
                  ) : null}
                  {(() => {
                    const hasBlocks = Boolean(message.blocks && message.blocks.length > 0);
                    const hasLeadingMarkdownBlock = Boolean(
                      hasBlocks && message.blocks?.[0]?.type === 'markdown',
                    );
                    if (isUser) {
                      return message.text ? (
                        <p className="whitespace-pre-wrap">{message.text}</p>
                      ) : null;
                    }
                    const streamSafe = message.streaming
                      ? stripStreamingWidgetFences(message.text)
                      : { displayText: message.text, pendingWidget: false };
                    return (
                      <>
                        {!hasLeadingMarkdownBlock && (streamSafe.displayText || message.streaming) ? (
                          <div data-aiberto-safe-markdown className="space-y-1.5">
                            {renderSafeChatMarkdown(
                              streamSafe.displayText || (message.streaming ? '…' : ''),
                            )}
                            {message.streaming ? (
                              <span
                                aria-hidden
                                className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse rounded-xs bg-primary align-middle motion-reduce:animate-none"
                              />
                            ) : null}
                          </div>
                        ) : null}
                        {streamSafe.pendingWidget ? (
                          <p
                            role="status"
                            className="mt-1.5 inline-flex items-center gap-1.5 rounded-md border border-primary/40 bg-primary/10 px-2 py-1 text-[11px] font-medium text-cyan-800 dark:text-primary"
                          >
                            {t('aiberto.widgets.buildingWidget')}
                          </p>
                        ) : null}
                        {hasBlocks && message.blocks ? (
                          <div className={!hasLeadingMarkdownBlock && streamSafe.displayText ? 'mt-2' : undefined}>
                            <Suspense fallback={<span role="status" className="text-xs text-muted-foreground">…</span>}>
                              <AibertoWidgetRenderer
                              blocks={message.blocks}
                              onOpenSection={onOpenSection}
                              onNavigate={navigateToPath}
                              onPrompt={(promptText) => void sendPromptText(promptText)}
                              onSelectTier={handleSelectTier}
                            />
                            </Suspense>
                          </div>
                        ) : null}
                      </>
                    );
                  })()}
                  {message.streaming ? (
                    <p className="mt-1 text-xs opacity-70">{t('aiberto.composer.answering')}</p>
                  ) : null}
                  {message.citations && message.citations.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-2" data-aiberto-citations>
                      {message.citations.map((cite) => (
                        <button
                          key={cite.sectionId}
                          type="button"
                          className="inline-flex min-h-11 items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          onClick={() => onOpenSection(cite.sectionId)}
                          aria-label={t('aiberto.composer.openSectionAria', {
                            sectionId: cite.sectionId,
                          })}
                        >
                          <Badge
                            variant="outline"
                            className="cursor-pointer hover:border-accent hover:bg-accent/15 hover:text-amber-800 dark:hover:text-accent"
                          >
                            {cite.number ? `§${cite.number}` : cite.sectionId}
                            {cite.title ? ` · ${cite.title}` : ''}
                          </Badge>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
          <li aria-hidden="true" ref={bottomRef} className="list-none" />
        </ul>
      </ScrollArea>

      <div
        className="mt-2 shrink-0 space-y-2 border-t border-border pt-2"
        data-aiberto-context-dropzone
        onDragOver={(event) => {
          event.preventDefault();
        }}
        onDrop={(event) => {
          event.preventDefault();
          const files = event.dataTransfer.files;
          if (files?.length) {
            addImageFiles(files);
            return;
          }
          const kind = event.dataTransfer.getData('application/x-sagatree-entity-kind');
          const id = event.dataTransfer.getData('application/x-sagatree-entity-id');
          const label =
            event.dataTransfer.getData('application/x-sagatree-entity-label') || id;
          if (!kind || !id) return;
          addContextChip({ kind, id, label });
        }}
      >
        {contextChips.length > 0 ? (
          <div className="flex flex-wrap gap-2 px-1" data-aiberto-context-chips>
            {contextChips.map((chip) => (
              <Badge
                key={`${chip.kind}:${chip.id}`}
                variant="secondary"
                className="gap-1"
                data-aiberto-context-chip={chip.kind}
              >
                <span>
                  {chip.kind}: {chip.label}
                </span>
                <button
                  type="button"
                  className="ml-1 underline-offset-2 hover:underline"
                  aria-label={`${chip.label} entfernen`}
                  onClick={() =>
                    setContextChips((prev) =>
                      prev.filter((c) => !(c.kind === chip.kind && c.id === chip.id)),
                    )
                  }
                >
                  Entfernen
                </button>
              </Badge>
            ))}
          </div>
        ) : null}

        {pending.length > 0 ? (
          <div className="flex flex-wrap gap-2 px-1" data-aiberto-pending-attachments>
            {pending.map((att) => (
              <div
                key={att.id}
                className="relative overflow-hidden rounded-lg border border-border bg-card"
              >
                {att.kind === 'image' ? (
                  <img src={att.url} alt={att.name} className="h-16 w-16 object-cover" />
                ) : (
                  <div className="flex h-16 min-w-[9rem] items-center gap-2 px-2">
                    <Microphone size={18} weight="regular" aria-hidden />
                    <span className="max-w-[6rem] truncate text-xs">{att.name}</span>
                  </div>
                )}
                <button
                  type="button"
                  className="absolute right-1 top-1 flex size-7 items-center justify-center rounded-full bg-background/90 text-foreground shadow"
                  aria-label="Anhang entfernen"
                  onClick={() => removePending(att.id)}
                >
                  <X size={14} weight="bold" aria-hidden />
                </button>
              </div>
            ))}
          </div>
        ) : null}

        <div className="hidden">
          <label className="sr-only" htmlFor="aiberto-context-picker">
            Kontext anhängen
          </label>
          <input
            id="aiberto-context-picker"
            className="min-h-11 flex-1 rounded-md border border-border bg-background px-3 text-sm"
            placeholder="Kontext: art:ID Titel (Enter)"
            value={contextPicker}
            onChange={(event) => setContextPicker(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              const raw = contextPicker.trim();
              const match = raw.match(/^([a-z_]+):([^\s]+)\s*(.*)$/i);
              if (!match) return;
              addContextChip({
                kind: match[1]!,
                id: match[2]!,
                label: match[3]?.trim() || match[2]!,
              });
              setContextPicker('');
            }}
            data-aiberto-context-picker
          />
        </div>

        <input
          ref={fileRef}
          type="file"
          accept={IMAGE_ACCEPT}
          className="sr-only"
          multiple
          data-aiberto-image-input
          onChange={(event) => {
            if (event.target.files) addImageFiles(event.target.files);
            event.target.value = '';
          }}
        />

        <AibertoSetupShortcutsBar
          isLiveSession={setupMode.isLiveSession}
          shortcuts={setupShortcuts}
          disabled={busy}
          onSelectShortcut={handleSelectSetupShortcut}
        />

        <AibertoMentionMenu
          open={mentionOpen && !setupMode.isLiveSession && Boolean(sagaPublicId)}
          loading={mentionLoading}
          candidates={mentionCandidates}
          activeIndex={mentionActiveIndex}
          listboxId={mentionListboxId}
          optionIdPrefix={mentionOptionPrefix}
          onPick={handlePickMention}
        />

        <div className="flex items-end gap-2 rounded-2xl border border-border bg-card p-2 shadow-sm focus-within:border-primary focus-within:ring-2 focus-within:ring-primary">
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
                <span className="size-2 animate-pulse rounded-full bg-destructive" aria-hidden />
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
                  aria-expanded={mentionOpen && !setupMode.isLiveSession && Boolean(sagaPublicId)}
                  aria-controls={
                    mentionOpen && !setupMode.isLiveSession && sagaPublicId
                      ? mentionListboxId
                      : undefined
                  }
                  aria-activedescendant={
                    mentionOpen &&
                    !setupMode.isLiveSession &&
                    sagaPublicId &&
                    !mentionLoading &&
                    mentionCandidates[mentionActiveIndex]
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
                    setMentionMatch(null);
                    setMentionCandidates([]);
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
                    if (
                      mentionOpen &&
                      !setupMode.isLiveSession &&
                      sagaPublicId &&
                      !mentionLoading &&
                      mentionCandidates.length > 0
                    ) {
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
                      setMentionMatch(null);
                      setMentionCandidates([]);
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
