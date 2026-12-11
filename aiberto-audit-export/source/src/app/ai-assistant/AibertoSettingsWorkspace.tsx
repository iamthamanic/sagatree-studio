/**
 * AibertoSettingsWorkspace — full Aiberto settings surface (settings tab + companion modal).
 * Location: src/app/ai-assistant/AibertoSettingsWorkspace.tsx
 *
 * Sections: Aussehen · AI & MCP · Fähigkeiten · Gedächtnis
 */
import {
  Brain,
  Lightning,
  PaintBrush,
  Plugs,
} from '@phosphor-icons/react';
import { OllamaOrganizePanel } from '../profile';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../shared/ui/tabs';
import { AibertoAppearanceSettings } from './mascot/AibertoAppearanceSettings';
import { AibertoCapabilitiesSettings } from './AibertoCapabilitiesSettings';
import { AibertoMemorySettings } from './AibertoMemorySettings';

export type AibertoSettingsWorkspaceProps = {
  readonly defaultTab?: 'look' | 'ai-mcp' | 'organize' | 'capabilities' | 'memory';
  /** `page` = settings route; `panel` = companion gear modal. */
  readonly variant?: 'page' | 'panel';
};

function resolveDefaultTab(
  tab: AibertoSettingsWorkspaceProps['defaultTab'],
): 'look' | 'ai-mcp' | 'capabilities' | 'memory' {
  if (tab === 'organize') return 'ai-mcp';
  return tab ?? 'look';
}

export function AibertoSettingsWorkspace({
  defaultTab = 'look',
  variant = 'page',
}: AibertoSettingsWorkspaceProps) {
  return (
    <Tabs
      defaultValue={resolveDefaultTab(defaultTab)}
      className="w-full"
      data-aiberto-settings-workspace
      data-variant={variant}
    >
      <TabsList
        className="grid h-auto w-full gap-1 grid-cols-2 sm:grid-cols-4"
        aria-label="Aiberto-Einstellungen"
      >
        <TabsTrigger value="look" className="gap-1.5 text-xs sm:text-sm">
          <PaintBrush size={16} weight="regular" aria-hidden />
          Aussehen
        </TabsTrigger>
        <TabsTrigger value="ai-mcp" className="gap-1.5 text-xs sm:text-sm">
          <Plugs size={16} weight="regular" aria-hidden />
          AI & MCP
        </TabsTrigger>
        <TabsTrigger value="capabilities" className="gap-1.5 text-xs sm:text-sm">
          <Lightning size={16} weight="regular" aria-hidden />
          Fähigkeiten
        </TabsTrigger>
        <TabsTrigger value="memory" className="gap-1.5 text-xs sm:text-sm">
          <Brain size={16} weight="regular" aria-hidden />
          Gedächtnis
        </TabsTrigger>
      </TabsList>

      <TabsContent value="look" className="mt-4 space-y-2 outline-none">
        <p className="text-xs text-muted-foreground">
          Farbe, Details und Gesten des Aiberto-Maskottchens — nur Optik, keine Rechte.
        </p>
        <AibertoAppearanceSettings variant={variant === 'panel' ? 'panel' : 'full'} />
      </TabsContent>

      <TabsContent value="ai-mcp" className="mt-4 space-y-2 outline-none">
        <p className="text-xs text-muted-foreground">
          Text-Provider und Modell für Aiberto (Ollama / BYOK) sowie Hinweis zu MCP außerhalb
          des Hosts. Medien-Provider (Bild, 3D, Video, Audio) liegen unter Einstellungen → AI.
        </p>
        <OllamaOrganizePanel />
      </TabsContent>

      <TabsContent value="capabilities" className="mt-4 space-y-2 outline-none">
        <p className="text-xs text-muted-foreground">
          Welche Read/Nav-Tools Aiberto im Chat nutzen darf. Ausgeschaltete Tools fehlen im
          Harness und werden vom Host abgelehnt.
        </p>
        <AibertoCapabilitiesSettings />
      </TabsContent>

      <TabsContent value="memory" className="mt-4 space-y-2 outline-none">
        <p className="text-xs text-muted-foreground">
          Lokale Chat-Fakten und Verlauf. „Gedächtnis leeren“ löscht immer auch den sichtbaren
          Chat — mit Bestätigung.
        </p>
        <AibertoMemorySettings />
      </TabsContent>
    </Tabs>
  );
}
