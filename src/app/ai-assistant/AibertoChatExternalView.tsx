/**
 * AibertoChatExternalView — Empty/info state when the user routes AI externally.
 */
import { Button } from '../../shared/ui/button';
import { pathForSettingsTab } from '../shell';
import { writeAiRoute } from './ai-route-preference';

export function AibertoChatExternalView({
  onNavigate,
}: {
  readonly onNavigate: (path: string) => void;
}) {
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
          onClick={() => onNavigate(pathForSettingsTab('ai'))}
          data-aiberto-open-ai-settings
        >
          Verbindung ansehen
        </Button>
      </div>
    </div>
  );
}
