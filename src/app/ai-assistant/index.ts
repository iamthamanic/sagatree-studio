/**
 * ai-assistant area — Aiberto companion public barrel (AIB-02 / AIB-05 / AIB-06).
 * Location: src/app/ai-assistant/index.ts
 */
export { AibertoCompanion, AibertoToggleButton } from './AibertoCompanion';
export { AibertoDotFace } from './AibertoDotFace';
export { AibertoMascot } from './mascot/AibertoMascot';
export { AibertoGalaxyEgg } from './mascot/AibertoGalaxyEgg';
export { AibertoHatchModal } from './mascot/AibertoHatchModal';
export { AibertoEggCoachmark } from './mascot/AibertoEggCoachmark';
export {
  clearAibertoEggHint,
  startAibertoEggTutorial,
} from './mascot/aiberto-tutorial';
export { AibertoAppearanceSettings } from './mascot/AibertoAppearanceSettings';
export { AibertoChatPanel } from './AibertoChatPanel';
export {
  AibertoModeBadge,
  AibertoTierSelector,
  type AibertoModeBadgeInfo,
} from './AibertoTierHeader';
export {
  AibertoHardwareDiagnosticBody,
  AibertoHardwareDiagnosticCard,
  AibertoHardwarePopover,
} from './AibertoHardwarePopover';
export { AibertoScholarConsentCard } from './AibertoScholarConsentCard';
export { RulebookBrowser } from './RulebookBrowser';
export {
  AibertoToolActivityCard,
  AibertoToolActivityList,
  type AibertoToolActivity,
  type AibertoToolActivityStatus,
} from './AibertoToolActivityCard';
export {
  AibertoWriteConfirmationCard,
  AibertoWriteConfirmationList,
  type AibertoProposalUiState,
  type AibertoWriteCardItem,
} from './AibertoWriteConfirmationCard';
export {
  isAibertoChatEnabled,
  isAibertoCompanionEnabled,
  isAibertoToolsReadEnabled,
  isAibertoToolsWriteEnabled,
} from './aiberto-flags';
export {
  AI_ROUTE_EVENT,
  AI_ROUTE_KEY,
  parseAiRoute,
  readAiRoute,
  writeAiRoute,
  type AiRoute,
} from './ai-route-preference';
export {
  getAibertoLiveCharacter,
  setAibertoLiveCharacter,
  subscribeAibertoLiveCharacter,
  useAibertoLiveCharacter,
} from './aiberto-live-character-store';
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
  setAibertoPanelOpen,
  getAibertoRestMode,
  isAibertoBusy,
  settleAibertoIfIdle,
  markAibertoUserInteraction,
  type AibertoMotionMode,
} from './mascot/aiberto-runtime';
export { previewAibertoGesture } from './mascot/aiberto-mascot-engine';
