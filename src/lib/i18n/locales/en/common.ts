/**
 * English common namespace dictionary (I18N-01).
 * Location: src/lib/i18n/locales/en/common.ts
 */
import type { commonDe } from '../de/common';

export const commonEn = {
  'actions.close': 'Close',
  'actions.cancel': 'Cancel',
  'actions.save': 'Save',
  'actions.retry': 'Retry',
  'actions.loading': 'Loading…',
  'actions.error': 'Error',
  'settings.title': 'Profile & Settings',
  'settings.subtitle': 'Manage your account and preferences',
  'settings.tabs.profile': 'Profile',
  'settings.tabs.appearance': 'Appearance',
  'settings.tabs.notifications': 'Notifications',
  'settings.tabs.audioVideo': 'Audio & Video',
  'settings.tabs.language': 'Language',
  'settings.tabs.ai': 'AI',
  'settings.tabs.danger': 'Danger Zone',
  'language.title': 'Language',
  'language.description': 'Switch the app language immediately without reloading.',
  'language.label': 'Select app language',
  'language.activeHint': 'Active language: {language}. This selection is stored locally.',
  'language.option.de': 'Deutsch',
  'language.option.en': 'English',
  'language.option.deDescription': 'German interface & rules terminology',
  'language.option.enDescription': 'English UI & rules terminology',
  'language.selectedBadge': 'Active',
  'language.persistenceNote':
    'Applies immediately to supported areas (Language settings & settings navigation).',
} as const satisfies Record<keyof typeof commonDe, string>;
