/**
 * Locale dictionary registry — flattens namespaces into typed dotted keys (I18N-01 / I18N-02).
 * Location: src/lib/i18n/locales/index.ts
 */
import type { Locale } from '../types';
import { commonDe } from './de/common';
import { aibertoDe } from './de/aiberto';
import { shellDe } from './de/shell';
import { libraryDe } from './de/library';
import { workspaceDe } from './de/workspace';
import { editorsDe } from './de/editors';
import { shellHubDe } from './de/shellHub';
import { libraryItemsDe } from './de/libraryItems';
import { sagaSessionDe } from './de/sagaSession';
import { worldToolsDe } from './de/worldTools';
import { homebrewDe } from './de/homebrew';
import { commonEn } from './en/common';
import { aibertoEn } from './en/aiberto';
import { shellEn } from './en/shell';
import { libraryEn } from './en/library';
import { workspaceEn } from './en/workspace';
import { editorsEn } from './en/editors';
import { shellHubEn } from './en/shellHub';
import { libraryItemsEn } from './en/libraryItems';
import { sagaSessionEn } from './en/sagaSession';
import { worldToolsEn } from './en/worldTools';
import { homebrewEn } from './en/homebrew';

type PrefixKeys<Prefix extends string, Dict extends Record<string, string>> = {
  readonly [K in keyof Dict & string as `${Prefix}.${K}`]: string;
};

function prefixNamespace<Prefix extends string, Dict extends Record<string, string>>(
  prefix: Prefix,
  dict: Dict,
): PrefixKeys<Prefix, Dict> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(dict)) {
    out[`${prefix}.${key}`] = value;
  }
  return out as PrefixKeys<Prefix, Dict>;
}

const DE_MESSAGES = Object.freeze({
  ...prefixNamespace('common', commonDe),
  ...prefixNamespace('aiberto', aibertoDe),
  ...prefixNamespace('shell', shellDe),
  ...prefixNamespace('library', libraryDe),
  ...prefixNamespace('workspace', workspaceDe),
  ...prefixNamespace('editors', editorsDe),
  ...prefixNamespace('shellHub', shellHubDe),
  ...prefixNamespace('libraryItems', libraryItemsDe),
  ...prefixNamespace('sagaSession', sagaSessionDe),
  ...prefixNamespace('worldTools', worldToolsDe),
  ...prefixNamespace('homebrew', homebrewDe),
} as const);

export type TranslationKey = keyof typeof DE_MESSAGES;

const EN_MESSAGES = Object.freeze({
  ...prefixNamespace('common', commonEn),
  ...prefixNamespace('aiberto', aibertoEn),
  ...prefixNamespace('shell', shellEn),
  ...prefixNamespace('library', libraryEn),
  ...prefixNamespace('workspace', workspaceEn),
  ...prefixNamespace('editors', editorsEn),
  ...prefixNamespace('shellHub', shellHubEn),
  ...prefixNamespace('libraryItems', libraryItemsEn),
  ...prefixNamespace('sagaSession', sagaSessionEn),
  ...prefixNamespace('worldTools', worldToolsEn),
  ...prefixNamespace('homebrew', homebrewEn),
} as const satisfies Record<TranslationKey, string>);

export const MESSAGES: Readonly<Record<Locale, Readonly<Record<TranslationKey, string>>>> =
  Object.freeze({
    de: DE_MESSAGES,
    en: EN_MESSAGES,
  });

export const NAMESPACE_KEYS = Object.freeze({
  de: {
    common: Object.keys(commonDe),
    aiberto: Object.keys(aibertoDe),
    shell: Object.keys(shellDe),
    library: Object.keys(libraryDe),
    workspace: Object.keys(workspaceDe),
    editors: Object.keys(editorsDe),
    shellHub: Object.keys(shellHubDe),
    libraryItems: Object.keys(libraryItemsDe),
    sagaSession: Object.keys(sagaSessionDe),
    worldTools: Object.keys(worldToolsDe),
    homebrew: Object.keys(homebrewDe),
  },
  en: {
    common: Object.keys(commonEn),
    aiberto: Object.keys(aibertoEn),
    shell: Object.keys(shellEn),
    library: Object.keys(libraryEn),
    workspace: Object.keys(workspaceEn),
    editors: Object.keys(editorsEn),
    shellHub: Object.keys(shellHubEn),
    libraryItems: Object.keys(libraryItemsEn),
    sagaSession: Object.keys(sagaSessionEn),
    worldTools: Object.keys(worldToolsEn),
    homebrew: Object.keys(homebrewEn),
  },
} as const satisfies Record<
  Locale,
  {
    readonly common: readonly string[];
    readonly aiberto: readonly string[];
    readonly shell: readonly string[];
    readonly library: readonly string[];
    readonly workspace: readonly string[];
    readonly editors: readonly string[];
    readonly shellHub: readonly string[];
    readonly libraryItems: readonly string[];
    readonly sagaSession: readonly string[];
    readonly worldTools: readonly string[];
    readonly homebrew: readonly string[];
  }
>);
