/**
 * AibertoChatPanel — harness chat with inline tool calls (AIB-05 + harness-loop).
 * Location: src/app/ai-assistant/AibertoChatPanel.tsx
 *
 * Chat is RAM-only (reload clears). Media stays as session blob URLs.
 * Host `mode: chat` may emit SSE tool events → Cursor-like cards + navigate clientActions.
 * Voice → Host local Whisper when configured, else Web Speech fallback.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Image as ImageIcon,
  Microphone,
  PaperPlaneTilt,
  Stop,
  Trash,
  X,
} from '@phosphor-icons/react';
import { AibertoChatCopyButton } from './AibertoChatCopyButton';
import { Button } from '../../shared/ui/button';
import { Textarea } from '../../shared/ui/textarea';
import { Badge } from '../../shared/ui/badge';
import {
  streamAibertoAsk,
  type AibertoAskCitation,
  type AibertoAskFinal,
  type AibertoAskToolEvent,
} from '../../infrastructure/ai/aiberto-ask-service';
import {
  fetchAibertoTranscribeStatus,
  transcribeAibertoAudio,
} from '../../infrastructure/ai/aiberto-transcribe-service';
import { pathForSettingsTab, useAppLocation } from '../shell';
import {
  AI_ROUTE_EVENT,
  readAiRoute,
  writeAiRoute,
  type AiRoute,
} from './ai-route-preference';
import { AibertoOpenUiMessage } from './AibertoOpenUiMessage';
import { looksLikeOpenUiLang } from './openui/looks-like-openui';
import { isAibertoChatEnabled } from './aiberto-flags';
import {
  AibertoToolActivityCard,
  type AibertoToolActivity,
  type AibertoToolActivityStatus,
} from './AibertoToolActivityCard';
import { AibertoChatStageMascot } from './AibertoStageMascot';
import {
  historyTurnsForAsk,
  ingestAibertoExchange,
  readAibertoChatHistory,
  retrieveAibertoMemoryForQuery,
  subscribeAibertoChatHistory,
  writeAibertoChatHistory,
  type AibertoStoredChatMessage,
} from './aiberto-chat-store';
import {
  clearAibertoLiveChat,
  readAibertoLiveChat,
  writeAibertoLiveChat,
  type AibertoLiveMessage,
} from './aiberto-live-chat';
import {
  addAibertoSessionTokens,
  estimateModelContextWindow,
  estimateTokensFromText,
  setAibertoSessionProvider,
} from './aiberto-session-metrics';
import {
  clearAibertoCuriousIfIdle,
  markAibertoUserInteraction,
  nudgeAibertoCurious,
  getAibertoRestMode,
  setAibertoMotionMode,
} from './mascot/aiberto-runtime';
import { readAibertoPrefs } from './aiberto-prefs';
import { prefetchAibertoProjects } from './aiberto-library-cache';
import { runAibertoClientFastPath } from './aiberto-client-fast-path';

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

type ChatTextMessage = {
  readonly kind?: 'text';
  readonly id: string;
  readonly role: ChatRole;
  readonly text: string;
  readonly attachments?: readonly ChatAttachment[];
  readonly citations?: readonly AibertoAskCitation[];
  readonly streaming?: boolean;
};

type ChatToolMessage = {
  readonly kind: 'tool';
  readonly id: string;
  readonly activity: AibertoToolActivity;
};

type ChatMessage = ChatTextMessage | ChatToolMessage;

function isToolMessage(message: ChatMessage): message is ChatToolMessage {
  return message.kind === 'tool';
}

function toolStatusFromEvent(event: AibertoAskToolEvent): AibertoToolActivityStatus {
  if (event.phase === 'start') return 'pending';
  if (event.status === 'ok') return 'ok';
  if (event.status === 'denied') return 'denied';
  return 'error';
}

type PendingAttachment = ChatAttachment;

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_AUDIO_BYTES = 12 * 1024 * 1024;
const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif';

function newId(): string {
  return `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function statusMessage(final: AibertoAskFinal): string {
  if (final.status === 'unanswered') return final.message;
  if (final.status === 'disabled' || final.status === 'not-configured') return final.message;
  if (final.status === 'error') return final.message;
  return '';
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
  const parts = attachments.map((a) =>
    a.kind === 'image' ? `Bild „${a.name}“` : `Sprachnachricht „${a.name}“`,
  );
  return `[Anhang: ${parts.join(', ')}]`;
}

async function blobUrlToDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    if (!blob.type.startsWith('image/')) return null;
    if (blob.size > 180_000) return null;
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () =>
        resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  const w = window as Window & {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

type ContextChip = {
  readonly kind: string;
  readonly id: string;
  readonly label: string;
};

export function AibertoChatPanel({ onOpenSection }: AibertoChatPanelProps) {
  const chatAiEnabled = isAibertoChatEnabled();
  const { navigateToPath } = useAppLocation();
  const [route, setRoute] = useState<AiRoute>(() => readAiRoute());
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const live = readAibertoLiveChat();
    if (live.length > 0) return live as ChatMessage[];
    const stored = readAibertoChatHistory();
    return stored.map(
      (m): ChatTextMessage => ({
        id: m.id,
        role: m.role,
        text: m.text,
      }),
    );
  });
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [contextChips, setContextChips] = useState<ContextChip[]>([]);
  const [contextPicker, setContextPicker] = useState('');
  const [pending, setPending] = useState<PendingAttachment[]>([]);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [whisperReady, setWhisperReady] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const speechRef = useRef<SpeechRecognitionLike | null>(null);
  const whisperReadyRef = useRef(false);
  const objectUrlsRef = useRef<Set<string>>(new Set());

  // Settings „Gedächtnis & Chat leeren“ / „Nur Chat leeren“ → sichtbaren Chat mitleeren.
  useEffect(() => {
    return subscribeAibertoChatHistory(() => {
      if (readAibertoChatHistory().length === 0) {
        clearAibertoLiveChat();
        setMessages([]);
        setBanner(null);
      }
    });
  }, []);

  // Keep session transcript across route remounts.
  useEffect(() => {
    writeAibertoLiveChat(messages as AibertoLiveMessage[]);
  }, [messages]);

  const trackUrl = useCallback((url: string) => {
    objectUrlsRef.current.add(url);
    return url;
  }, []);

  const releaseUrl = useCallback((url: string) => {
    objectUrlsRef.current.delete(url);
    revokeUrl(url);
  }, []);

  const addContextChip = useCallback((chip: ContextChip) => {
    setContextChips((prev) => {
      if (prev.some((c) => c.kind === chip.kind && c.id === chip.id)) return prev;
      nudgeAibertoCurious();
      markAibertoUserInteraction();
      return [...prev, chip];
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
    let cancelled = false;
    const probe = async () => {
      const status = await fetchAibertoTranscribeStatus();
      if (cancelled) return;
      const ready = status.status === 'ok' && status.configured === true;
      whisperReadyRef.current = ready;
      setWhisperReady(ready);
    };
    void probe();
    return () => {
      cancelled = true;
    };
  }, []);

  // Warm project.list so „öffne mein Abenteuer“ can resolve without waiting on the model.
  useEffect(() => {
    if (!chatAiEnabled) return;
    void prefetchAibertoProjects();
  }, [chatAiEnabled]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy, pending]);

  useEffect(() => {
    // Persist text turns only (no tool cards / blob attachments).
    // Never write [] from this effect — remount races would wipe history.
    // Explicit clear goes through clearAibertoChatHistory().
    const storable: AibertoStoredChatMessage[] = [];
    for (const m of messages) {
      if (isToolMessage(m)) continue;
      if (m.streaming) continue;
      const text = m.text.trim();
      if (!text) continue;
      storable.push({
        id: m.id,
        role: m.role,
        text: text.slice(0, 4_000),
        at: new Date().toISOString(),
      });
    }
    if (storable.length === 0) return;
    writeAibertoChatHistory(storable);
  }, [messages]);

  useEffect(() => {
    return () => {
      // Do NOT abort in-flight ask on unmount — app.navigate / route swaps remount
      // the panel and were killing the harness mid-answer ("Stream fehlgeschlagen").
      // Explicit Stop still aborts via stop().
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      mediaRecorderRef.current?.stop();
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      for (const url of objectUrlsRef.current) revokeUrl(url);
      objectUrlsRef.current.clear();
    };
  }, []);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    setMessages((prev) =>
      prev.map((m) =>
        !isToolMessage(m) && m.streaming ? { ...m, streaming: false } : m,
      ),
    );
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
      const list = Array.from(files);
      for (const file of list) {
        if (!file.type.startsWith('image/')) {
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
    try {
      speechRef.current?.stop();
    } catch {
      /* ignore */
    }
    speechRef.current = null;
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

        // Prefer host local Whisper (OpenWhisper / whisper.cpp) over browser Web Speech.
        if (!whisperReadyRef.current) return;
        setTranscribing(true);
        setBanner('Transkribiere lokal mit Whisper…');
        void transcribeAibertoAudio(blob, {
          filename: attachment.name,
          language: 'de',
        })
          .then((result) => {
            if (result.status === 'ok' && result.text.trim()) {
              const text = result.text.trim();
              setDraft((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
              setBanner(null);
              return;
            }
            if (result.status === 'not-configured' || result.status === 'disabled') {
              whisperReadyRef.current = false;
              setWhisperReady(false);
              setBanner(
                result.message ||
                  'Lokales Whisper ist nicht konfiguriert — Sprachnachricht bleibt angehängt.',
              );
              return;
            }
            setBanner(
              (result.status === 'error' && result.message) ||
                'Lokale Transkription fehlgeschlagen — Sprachnachricht bleibt angehängt.',
            );
          })
          .finally(() => {
            setTranscribing(false);
          });
      };
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);

      // Fallback: browser Web Speech only when host Whisper is not configured.
      if (!whisperReadyRef.current) {
        const SpeechCtor = getSpeechRecognitionCtor();
        if (SpeechCtor) {
          try {
            const recognition = new SpeechCtor();
            recognition.lang = 'de-DE';
            recognition.continuous = true;
            recognition.interimResults = true;
            recognition.onresult = (event) => {
              let finalChunk = '';
              for (let i = 0; i < event.results.length; i += 1) {
                const row = event.results[i];
                if (row?.isFinal && row[0]?.transcript) finalChunk += row[0].transcript;
              }
              const text = finalChunk.trim();
              if (!text) return;
              setDraft((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
            };
            recognition.onerror = () => undefined;
            recognition.onend = () => undefined;
            speechRef.current = recognition;
            recognition.start();
          } catch {
            /* STT optional */
          }
        } else {
          setBanner((prev) =>
            prev ??
              'Sprachnachricht wird angehängt. Für lokales Whisper: AIBERTO_WHISPER_BASE_URL setzen (whisper.cpp / OpenWhisper-Speech).',
          );
        }
      }

      markAibertoUserInteraction();
    } catch {
      setBanner('Mikrofonzugriff wurde verweigert oder ist nicht verfügbar.');
      setRecording(false);
    }
  }, [busy, recording, trackUrl]);

  const send = useCallback(async () => {
    const question = draft.trim();
    const attachments = pending;
    if ((!question && attachments.length === 0) || busy) return;
    if (recording) stopRecording();

    const contextPrefix =
      contextChips.length > 0
        ? `Kontext: ${contextChips.map((c) => `${c.kind}:${c.id} (${c.label})`).join('; ')}\n\n`
        : '';
    const note = attachmentPromptNote(attachments);
    const displayText = question || (attachments.length > 0 ? note : '');
    const askBody = [contextPrefix.trim(), note, question].filter(Boolean).join('\n\n');
    // Keep in sync with server AIBERTO_ASK_MAX_QUESTION_CHARS (120_000).
    const maxQuestionChars = 120_000;
    if (askBody.length > maxQuestionChars) {
      setBanner(
        `Nachricht zu lang: ${askBody.length.toLocaleString('de-DE')} Zeichen (max. ${maxQuestionChars.toLocaleString('de-DE')}). Bitte kürzen oder in zwei Teile senden.`,
      );
      return;
    }

    setDraft('');
    setPending([]);
    setBanner(null);

    const userMsg: ChatMessage = {
      id: newId(),
      role: 'user',
      text: displayText,
      attachments,
    };

    // Local-only media message when AI chat is off or only attachments without text AI path.
    if (!chatAiEnabled) {
      setMessages((prev) => [
        ...prev,
        userMsg,
        {
          id: newId(),
          role: 'system',
          text:
            'Nachricht gespeichert. Aiberto-KI ist nicht freigeschaltet — Bilder und Sprache bleiben lokal in diesem Tab.',
        },
      ]);
      setAibertoMotionMode('success');
      return;
    }

    const assistantId = newId();
    setMessages((prev) => [
      ...prev,
      userMsg,
      { id: assistantId, role: 'assistant', text: '', streaming: true, citations: [] },
    ]);
    setBusy(true);
    setAibertoMotionMode('thinking');
    const controller = new AbortController();
    abortRef.current = controller;
    let sawToken = false;
    let terminal: 'success' | 'error' | 'idle' | null = null;

    const imageDataUrls: string[] = [];
    for (const att of attachments) {
      if (att.kind !== 'image') continue;
      const dataUrl = await blobUrlToDataUrl(att.url);
      if (dataUrl) imageDataUrls.push(dataUrl);
    }
    if (attachments.some((a) => a.kind === 'image') && imageDataUrls.length === 0) {
      setBanner(
        'Bild war zu groß für den Chat (kompakte Vorschaubilder, max. ~180 KB). Text wird ohne Bild gesendet.',
      );
    }

    addAibertoSessionTokens(estimateTokensFromText(askBody));

    let finalAssistantText = '';
    /** Navigate after the harness finishes — mid-stream route swaps aborted the SSE. */
    let pendingNavigatePath: string | null = null;

    // Client fast-path: known intents → tools.invoke only (no LLM / SSE wait).
    if (imageDataUrls.length === 0 && question.trim()) {
      setAibertoMotionMode('working');
      const fast = await runAibertoClientFastPath(question);
      if (fast) {
        const toolMsgs: ChatMessage[] = fast.activities.map((activity) => ({
          kind: 'tool' as const,
          id: activity.id,
          activity,
        }));
        // Commit chat UI first, then navigate — so a route remount still sees history.
        setMessages((prev) => {
          const out: ChatMessage[] = [];
          for (const m of prev) {
            if (!isToolMessage(m) && m.id === assistantId) {
              out.push(...toolMsgs);
              out.push({
                ...m,
                text: fast.answer,
                streaming: false,
              });
              continue;
            }
            out.push(m);
          }
          return out;
        });
        ingestAibertoExchange(displayText || askBody, fast.answer);
        finalAssistantText = fast.answer;
        terminal = 'success';
        abortRef.current = null;
        setBusy(false);
        setAibertoMotionMode('success');
        if (fast.navigatePath) {
          // Defer so message persist + paint happen before shell route swap.
          window.setTimeout(() => navigateToPath(fast.navigatePath!), 0);
        }
        return;
      }
    }

    const priorHistory = historyTurnsForAsk(
      messages.filter((m): m is ChatTextMessage => !isToolMessage(m)),
      10,
    );
    const memoryFacts = retrieveAibertoMemoryForQuery(askBody, 12).map((f) => ({
      text: f.text,
    }));

    await streamAibertoAsk(
      askBody || 'Beschreibe kurz, was du auf dem Bild siehst, und hilf im SagaTree-Kontext.',
      {
        onMeta: (meta) => {
          const provider = typeof meta.provider === 'string' ? meta.provider : null;
          const model = typeof meta.model === 'string' ? meta.model : null;
          if (provider || model) {
            setAibertoSessionProvider(provider, model, {
              contextWindow: estimateModelContextWindow(model, provider),
            });
          }
        },
        onTool: (event) => {
          setAibertoMotionMode('working');
          addAibertoSessionTokens(
            estimateTokensFromText(
              `${event.toolId} ${event.argsPreview ?? ''} ${event.resultPreview ?? ''}`,
            ),
          );
          // Navigate only after a confirmed successful navigate tool result.
          const navPath = event.clientAction?.path;
          if (
            navPath &&
            event.phase === 'result' &&
            event.status === 'ok' &&
            event.toolId === 'app.navigate'
          ) {
            pendingNavigatePath = navPath;
          } else if (
            event.phase === 'result' &&
            event.toolId === 'app.navigate' &&
            event.status !== 'ok'
          ) {
            pendingNavigatePath = null;
          }
          setMessages((prev) => {
            const existing = prev.findIndex(
              (m) => isToolMessage(m) && m.activity.id === event.id,
            );
            const activity: AibertoToolActivity = {
              id: event.id,
              toolId: event.toolId,
              labelDe: event.labelDe,
              status: toolStatusFromEvent(event),
              argsPreview: event.argsPreview,
              detail: event.resultPreview,
              clientPath: event.clientAction?.path,
            };
            if (existing >= 0) {
              return prev.map((m, i) =>
                i === existing ? { kind: 'tool' as const, id: event.id, activity } : m,
              );
            }
            // Insert tool card before the streaming assistant bubble.
            const out: ChatMessage[] = [];
            let inserted = false;
            for (const m of prev) {
              if (!inserted && m.id === assistantId) {
                out.push({ kind: 'tool', id: event.id, activity });
                inserted = true;
              }
              out.push(m);
            }
            if (!inserted) out.push({ kind: 'tool', id: event.id, activity });
            return out;
          });
        },
        onToken: (text) => {
          if (!sawToken) {
            sawToken = true;
            setAibertoMotionMode('speaking');
          }
          setMessages((prev) =>
            prev.map((m) =>
              !isToolMessage(m) && m.id === assistantId
                ? { ...m, text: `${m.text}${text}` }
                : m,
            ),
          );
        },
        onFinal: (data) => {
          if (data.status === 'ok') {
            if (data.provider || data.model) {
              setAibertoSessionProvider(data.provider ?? null, data.model ?? null, {
                contextWindow: estimateModelContextWindow(
                  data.model ?? null,
                  data.provider ?? null,
                ),
              });
            }
            addAibertoSessionTokens(estimateTokensFromText(data.answer));
            finalAssistantText = data.answer || '';
            setMessages((prev) =>
              prev.map((m) =>
                !isToolMessage(m) && m.id === assistantId
                  ? {
                      ...m,
                      text: data.answer || m.text,
                      citations: data.citations,
                      streaming: false,
                    }
                  : m,
              ),
            );
            terminal = 'success';
          } else {
            const msg = statusMessage(data);
            setBanner(msg);
            setMessages((prev) =>
              prev.map((m) =>
                !isToolMessage(m) && m.id === assistantId
                  ? {
                      ...m,
                      text: m.text.trim() || msg,
                      streaming: false,
                      role: 'system',
                    }
                  : m,
              ),
            );
            terminal = 'error';
          }
        },
        onError: (data) => {
          const msg = statusMessage(data) || 'Aiberto-Chat fehlgeschlagen.';
          setBanner(msg);
          setMessages((prev) =>
            prev.map((m) =>
              !isToolMessage(m) && m.id === assistantId
                ? { ...m, text: m.text.trim() || msg, streaming: false, role: 'system' }
                : m,
            ),
          );
          terminal = 'error';
        },
      },
      {
        signal: controller.signal,
        mode: 'chat',
        images: imageDataUrls.slice(0, 2),
        history: priorHistory,
        memory: memoryFacts,
        disabledToolIds: readAibertoPrefs().disabledToolIds,
        disabledNavRouteGroups: readAibertoPrefs().disabledNavRouteGroups,
      },
    );

    const wasAborted = controller.signal.aborted;
    abortRef.current = null;
    setBusy(false);
    if (!wasAborted && terminal === 'success' && finalAssistantText) {
      ingestAibertoExchange(displayText || askBody, finalAssistantText);
    }
    if (wasAborted) {
      setAibertoMotionMode(getAibertoRestMode());
    } else if (terminal === 'success' || terminal === 'error') {
      setAibertoMotionMode(terminal);
    } else {
      setAibertoMotionMode(getAibertoRestMode());
    }
    // Never navigate on aborted/error streams — success-only after validated tool result.
    if (!wasAborted && terminal === 'success' && pendingNavigatePath) {
      const path = pendingNavigatePath;
      window.setTimeout(() => navigateToPath(path), 0);
    }
  }, [
    busy,
    chatAiEnabled,
    contextChips,
    draft,
    navigateToPath,
    pending,
    recording,
    stopRecording,
  ]);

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
            onClick={() => navigateToPath(pathForSettingsTab('aiberto'))}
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
      {banner ? (
        <div
          role="status"
          className="mx-1 mb-2 shrink-0 rounded-md border border-border bg-muted/50 px-3 py-2 text-xs text-muted-foreground"
          data-aiberto-chat-banner
        >
          {banner}
        </div>
      ) : null}

      <div className="min-h-[12rem] flex-1 overflow-y-auto rounded-xl bg-muted/20">
        <ul className="flex flex-col gap-2 p-3" data-aiberto-chat-messages>
          {messages.length === 0 ? (
            <li className="rounded-xl border border-dashed border-border bg-card/60 px-4 py-6 text-center text-sm text-muted-foreground">
              Schreib Aiberto — er kann Tools in SagaTree aufrufen (sichtbar im Chat).
              <span className="mt-1 block text-xs">
                z. B. „öffne mein Abenteuer“, „zeig meine Charaktere“, „öffne Bibliothek“
              </span>
            </li>
          ) : null}
          {messages.map((message) => {
            if (isToolMessage(message)) {
              return (
                <li
                  key={message.id}
                  className="flex w-full justify-start"
                  data-aiberto-chat-role="tool"
                >
                  <AibertoToolActivityCard activity={message.activity} />
                </li>
              );
            }
            const isUser = message.role === 'user';
            const hideEmptyAssistant =
              message.role === 'assistant' &&
              message.streaming &&
              !message.text.trim() &&
              !message.attachments?.length;
            if (hideEmptyAssistant) {
              return (
                <li
                  key={message.id}
                  className="flex w-full justify-start"
                  data-aiberto-chat-role="assistant"
                >
                  <p className="px-1 text-xs text-muted-foreground" role="status">
                    Aiberto arbeitet…
                  </p>
                </li>
              );
            }
            const openUi =
              !isUser &&
              message.role === 'assistant' &&
              looksLikeOpenUiLang(message.text || '');
            return (
              <li
                key={message.id}
                className={`flex w-full ${isUser ? 'justify-end' : 'justify-start'}`}
                data-aiberto-chat-role={message.role}
              >
                <div
                  className={`group/bubble relative ${openUi ? 'max-w-full w-full' : 'max-w-[92%]'} rounded-2xl px-3 py-2 text-sm shadow-sm ${
                    isUser
                      ? 'rounded-br-md border border-cyan-500/40 bg-cyan-600 text-white dark:bg-cyan-500 dark:text-slate-950'
                      : message.role === 'system'
                        ? 'rounded-bl-md border border-border bg-muted/50 text-muted-foreground'
                        : 'rounded-bl-md border border-border bg-card text-foreground'
                  }`}
                >
                  {!message.streaming && message.text.trim() ? (
                    <div
                      className={`absolute top-1.5 ${isUser ? 'left-1.5' : 'right-1.5'} z-10 opacity-100 sm:opacity-0 sm:group-hover/bubble:opacity-100 sm:focus-within:opacity-100`}
                    >
                      <AibertoChatCopyButton
                        text={message.text}
                        label={isUser ? 'Nachricht' : 'Antwort'}
                        tone={isUser ? 'user' : 'assistant'}
                      />
                    </div>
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
                  {message.role === 'assistant' || message.role === 'system' ? (
                    <div className={message.text.trim() && !message.streaming ? 'pr-9' : undefined}>
                      <AibertoOpenUiMessage
                        text={message.text}
                        streaming={Boolean(message.streaming)}
                      />
                    </div>
                  ) : (
                    <p
                      className={`whitespace-pre-wrap break-words ${
                        message.text.trim() ? 'pl-9' : ''
                      }`}
                    >
                      {message.text.trim() || '(Nachricht)'}
                    </p>
                  )}
                  {message.streaming && message.text.trim() ? (
                    <p className="mt-1 text-xs opacity-70">Antwortet…</p>
                  ) : null}
                  {message.citations && message.citations.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-2" data-aiberto-citations>
                      {message.citations.map((cite) => (
                        <button
                          key={cite.sectionId}
                          type="button"
                          className="focus-visible:ring-2 focus-visible:ring-primary"
                          onClick={() => onOpenSection(cite.sectionId)}
                          aria-label={`Regelabschnitt ${cite.sectionId} öffnen`}
                        >
                          <Badge
                            variant="outline"
                            className="cursor-pointer hover:border-accent hover:text-accent"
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
          <li className="flex w-full justify-start">
            <AibertoChatStageMascot open />
          </li>
          <li aria-hidden className="h-0 w-0 overflow-hidden">
            <div ref={bottomRef} />
          </li>
        </ul>
      </div>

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

        <div className="flex items-end gap-2 rounded-2xl border border-border bg-card p-2 shadow-sm">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-11 w-11 shrink-0"
            disabled={busy}
            aria-label="Bild anhängen"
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
            disabled={busy || transcribing}
            aria-label={
              recording
                ? 'Aufnahme stoppen'
                : whisperReady
                  ? 'Sprachnachricht aufnehmen (lokales Whisper)'
                  : 'Sprachnachricht aufnehmen'
            }
            aria-pressed={recording}
            title={
              whisperReady
                ? 'Lokales Whisper (OpenWhisper / whisper.cpp)'
                : 'Sprachnachricht — lokales Whisper nicht konfiguriert'
            }
            data-aiberto-attach-voice
            data-aiberto-whisper={whisperReady ? 'ready' : 'off'}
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
                Aufnahme {formatDuration(recordSeconds)}
                {whisperReady ? ' · Whisper lokal' : ''} — erneut tippen zum Beenden
              </p>
            ) : transcribing ? (
              <p className="flex min-h-11 items-center gap-2 px-2 text-sm text-muted-foreground" role="status">
                Transkribiere lokal mit Whisper…
              </p>
            ) : (
              <>
                <label className="sr-only" htmlFor="aiberto-chat-input">
                  Nachricht an Aiberto
                </label>
                <Textarea
                  id="aiberto-chat-input"
                  value={draft}
                  onChange={(event) => {
                    const value = event.target.value;
                    setDraft(value);
                    markAibertoUserInteraction();
                    if (value.trim() || pending.length > 0) nudgeAibertoCurious();
                    else clearAibertoCuriousIfIdle();
                  }}
                  onFocus={() => {
                    markAibertoUserInteraction();
                    if (draft.trim() || pending.length > 0 || contextChips.length > 0) {
                      nudgeAibertoCurious();
                    }
                  }}
                  onBlur={() => {
                    if (!draft.trim() && pending.length === 0 && contextChips.length === 0) {
                      clearAibertoCuriousIfIdle();
                    }
                  }}
                  placeholder="Nachricht schreiben…"
                  className="min-h-11 max-h-32 resize-none border-0 bg-transparent px-2 py-2.5 shadow-none focus-visible:ring-0"
                  rows={1}
                  disabled={busy}
                  data-aiberto-chat-input
                  onKeyDown={(event) => {
                    markAibertoUserInteraction();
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
              aria-label="Antwort stoppen"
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
              aria-label="Nachricht senden"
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
              className="h-9 text-xs text-muted-foreground"
              onClick={() => {
                for (const att of pending) releaseUrl(att.url);
                setPending([]);
              }}
            >
              <Trash size={14} weight="regular" aria-hidden className="mr-1" />
              Anhänge verwerfen
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
