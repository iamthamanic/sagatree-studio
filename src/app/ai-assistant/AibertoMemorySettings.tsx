/**
 * AibertoMemorySettings — local memory + chat history controls.
 * Location: src/app/ai-assistant/AibertoMemorySettings.tsx
 */
import { useEffect, useState } from 'react';
import { DownloadSimple, Trash } from '@phosphor-icons/react';
import { Button } from '../../shared/ui/button';
import {
  clearAibertoChatHistory,
  clearAibertoConversation,
  downloadAibertoMemory,
  readAibertoChatHistory,
  readAibertoMemory,
  subscribeAibertoChatHistory,
  subscribeAibertoMemory,
  type AibertoMemoryFact,
  type AibertoStoredChatMessage,
} from './aiberto-chat-store';

export function AibertoMemorySettings() {
  const [facts, setFacts] = useState<AibertoMemoryFact[]>(() => readAibertoMemory());
  const [history, setHistory] = useState<AibertoStoredChatMessage[]>(() =>
    readAibertoChatHistory(),
  );

  useEffect(() => {
    const unsubMem = subscribeAibertoMemory(() => setFacts(readAibertoMemory()));
    const unsubHist = subscribeAibertoChatHistory(() => setHistory(readAibertoChatHistory()));
    return () => {
      unsubMem();
      unsubHist();
    };
  }, []);

  const confirmClearConversation = () => {
    const ok = window.confirm(
      'Gedächtnis und gesamten Chat wirklich löschen?\n\n' +
        'Das entfernt alle gespeicherten Fakten und den kompletten Chat-Verlauf auf diesem Gerät. Das lässt sich nicht rückgängig machen.',
    );
    if (ok) clearAibertoConversation();
  };

  const confirmClearChatOnly = () => {
    const ok = window.confirm(
      'Nur den Chat-Verlauf löschen?\n\n' +
        'Gedächtnis-Fakten bleiben erhalten. Der sichtbare Chat wird geleert.',
    );
    if (ok) clearAibertoChatHistory();
  };

  return (
    <div className="space-y-4" data-aiberto-memory-settings>
      <div className="space-y-1">
        <p className="text-sm font-medium text-foreground">Gedächtnis (lokal)</p>
        <p className="text-xs text-muted-foreground">
          Kompakte Fakten aus euren Chats — automatisch gespeichert und bei Fragen per Lexikal-RAG
          eingeblendet. Bleibt auf diesem Gerät, bis du exportierst oder löschst.
        </p>
        <p className="text-xs text-amber-700 dark:text-amber-400">
          „Gedächtnis leeren“ löscht immer auch den gesamten Chat — mit Bestätigung.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          className="h-11 gap-2"
          onClick={() => downloadAibertoMemory()}
          aria-label="Gedächtnis herunterladen"
        >
          <DownloadSimple size={16} weight="regular" aria-hidden />
          Herunterladen
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11 gap-2 text-destructive"
          onClick={confirmClearConversation}
          aria-label="Gedächtnis und Chat leeren"
        >
          <Trash size={16} weight="regular" aria-hidden />
          Gedächtnis & Chat leeren
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="h-11"
          onClick={confirmClearChatOnly}
          aria-label="Nur Chat-Verlauf leeren"
        >
          Nur Chat leeren
        </Button>
      </div>

      <div className="rounded-xl border border-border/70 bg-muted/20 p-3">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Fakten · {facts.length}
        </p>
        {facts.length === 0 ? (
          <p className="text-xs text-muted-foreground">Noch keine Fakten — einfach weiter chatten.</p>
        ) : (
          <ul className="max-h-40 space-y-1.5 overflow-y-auto text-xs">
            {facts.slice(0, 24).map((f) => (
              <li key={f.id} className="rounded-md bg-background/60 px-2 py-1.5 text-foreground/90">
                {f.text}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-xl border border-border/70 bg-muted/20 p-3">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Chat-Verlauf · {history.length} Nachrichten
        </p>
        {history.length === 0 ? (
          <p className="text-xs text-muted-foreground">Noch kein Verlauf.</p>
        ) : (
          <ul className="max-h-36 space-y-1 overflow-y-auto text-xs text-muted-foreground">
            {history.slice(-12).map((m) => (
              <li key={m.id} className="truncate">
                <span className="font-medium text-foreground/80">
                  {m.role === 'user' ? 'Du' : m.role === 'assistant' ? 'Aiberto' : 'System'}
                </span>
                {': '}
                {m.text}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
