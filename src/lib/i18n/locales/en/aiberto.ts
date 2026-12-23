/**
 * English Aiberto namespace dictionary (I18N-01 foundation for AIB-T1..T3).
 * Location: src/lib/i18n/locales/en/aiberto.ts
 */
import type { aibertoDe } from '../de/aiberto';

export const aibertoEn = {
  'tabs.chat': 'Chat',
  'tabs.rules': 'Rules',
  'tiers.label': 'Aiberto tier',
  'tiers.novice': 'Novice',
  'tiers.scholar': 'Scholar',
  'tiers.sage': 'Sage',
  'tiers.noviceShort': 'Offline rules',
  'tiers.scholarShort': 'Local (WebGPU)',
  'tiers.sageShort': 'BYOK / Ollama',
  'badge.novice': 'Novice · Rules Engine',
  'badge.noviceFallback': 'Novice · Fallback',
  'badge.scholar': 'Scholar · Local (WebGPU)',
  'badge.sage': 'Sage · {provider}',
  'composer.placeholder': 'Write a message…',
  'composer.send': 'Send message',
  'composer.stop': 'Stop response',
  'composer.inputLabel': 'Message to Aiberto',
  'panel.close': 'Close Aiberto',
  'panel.settings': 'Customize Aiberto',
  'settings.hint': 'Language, color, and motion behavior for the companion.',
  'greeting.bonusExample': 'Current bonus for {skill}: +{bonus}',
} as const satisfies Record<keyof typeof aibertoDe, string>;
