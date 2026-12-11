/**
 * AibertoSettingsPanel — companion modal settings (same workspace as /settings/aiberto).
 * Location: src/app/ai-assistant/AibertoSettingsPanel.tsx
 */
import { AibertoSettingsWorkspace } from './AibertoSettingsWorkspace';

export function AibertoSettingsPanel() {
  return <AibertoSettingsWorkspace variant="panel" defaultTab="look" />;
}
