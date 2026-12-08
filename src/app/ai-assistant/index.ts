/**
 * ai-assistant area — Aiberto companion public barrel (AIB-02 / AIB-05 / AIB-06).
 * Location: src/app/ai-assistant/index.ts
 */
export { AibertoCompanion, AibertoToggleButton } from './AibertoCompanion';
export { AibertoDotFace } from './AibertoDotFace';
export { AibertoMascot } from './mascot/AibertoMascot';
export { AibertoAppearanceSettings } from './mascot/AibertoAppearanceSettings';
export { AibertoChatPanel } from './AibertoChatPanel';
export { RulebookBrowser } from './RulebookBrowser';
export {
  AibertoToolActivityCard,
  AibertoToolActivityList,
  type AibertoToolActivity,
  type AibertoToolActivityStatus,
} from './AibertoToolActivityCard';
export {
  isAibertoChatEnabled,
  isAibertoCompanionEnabled,
  isAibertoToolsReadEnabled,
} from './aiberto-flags';
export {
  AIBERTO_DOCK_DEFAULT_PX,
  AIBERTO_DOCK_MAX_PX,
  AIBERTO_DOCK_MIN_PX,
  AIBERTO_PREFS_KEY,
  clampAibertoDockWidth,
  defaultAibertoPrefs,
  patchAibertoPrefs,
  readAibertoPrefs,
  subscribeAibertoPrefs,
  writeAibertoPrefs,
  type AibertoPrefs,
} from './aiberto-prefs';
export {
  escapeHtml,
  extractDisplayCitationIds,
  renderSafeChatMarkdown,
  stripCitationMarkers,
} from './safe-chat-markdown';
export {
  setAibertoMotionMode,
  getAibertoMotionMode,
  type AibertoMotionMode,
} from './mascot/aiberto-runtime';
