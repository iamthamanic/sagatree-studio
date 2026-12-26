/**
 * gm-live-helpers — Pure types, participant/token builders, and sheet state resolvers
 * for GamemasterLiveScreen.
 */
import type { PlaytableParticipantTileModel } from '../../domains/session/contracts/playtable-shell';
import type { EncounterState, EncounterParticipant } from '../../domains/session/contracts/combat-encounter';
import type { SessionCharacterSheetEntry } from '../../infrastructure/session/session-character-sheets';
import type { I18nContextValue } from '../../lib/i18n';

export type NavTab = 'scenes' | 'npcs' | 'knowledge' | 'items' | 'world' | 'impro';
export const NAV_TABS: readonly NavTab[] = ['scenes', 'npcs', 'knowledge', 'items', 'world', 'impro'] as const;

export function isNavTab(value: string): value is NavTab {
  return (NAV_TABS as readonly string[]).includes(value);
}

export type ViewAsMode = 'gm' | 'player';

export const DEFAULT_OVERLAY_COUNTDOWN_SECONDS = 10;

export function makeGmRollKey(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}:${crypto.randomUUID()}`;
  }
  return `${prefix}:${Date.now()}:${performance.now()}`;
}

export function buildGmInitialBoardTokens(
  gmSheets: readonly SessionCharacterSheetEntry[],
  roster: readonly { readonly characterId?: string | null }[],
  t: I18nContextValue['t'],
) {
  const seenIds = new Set<string>();
  const rawList =
    gmSheets.length > 0
      ? gmSheets.map((s, idx) => ({
          id: `pc-${s.id}`,
          label: s.name || t('sagaSession.live.tokenPcFallback', { index: idx + 1 }),
          kind: 'pc' as const,
          characterId: s.id,
        }))
      : roster
          .filter((r) => typeof r.characterId === 'string' && r.characterId.trim())
          .map((r, idx) => ({
            id: `pc-${r.characterId}`,
            label: t('sagaSession.live.tokenPcFallback', { index: idx + 1 }),
            kind: 'pc' as const,
            characterId: r.characterId,
          }));
  return rawList
    .filter((t) => {
      if (seenIds.has(t.id)) return false;
      seenIds.add(t.id);
      return true;
    })
    .map((t, idx) => ({
      ...t,
      x: idx % 8,
      y: Math.min(5, 4 + Math.floor(idx / 8)),
      gmOnly: false,
      visibility: 'public' as const,
    }));
}

export function buildGmWebcamParticipants(
  roster: readonly {
    readonly userId: string;
    readonly characterId?: string | null;
    readonly isOnline: boolean;
  }[],
  presenceParticipants: readonly {
    readonly identity: string;
    readonly published: readonly string[];
  }[],
  t: I18nContextValue['t'],
): readonly PlaytableParticipantTileModel[] {
  const playerRole = t('sagaSession.live.playerRoleLabel');
  if (roster.length === 0) {
    return [
      {
        id: 'gm-seat-1',
        displayName: t('sagaSession.live.playerSeatLabel', { index: 1 }),
        characterName: t('sagaSession.live.waitingToJoin'),
        roleLabel: playerRole,
        avatarUrl: null,
        characterPortraitUrl: null,
        isOnline: false,
        isSelf: false,
        isSpeaking: false,
        micActive: false,
        cameraActive: false,
        isPlaceholder: true,
      },
      {
        id: 'gm-seat-2',
        displayName: t('sagaSession.live.playerSeatLabel', { index: 2 }),
        characterName: t('sagaSession.live.emptySeat'),
        roleLabel: playerRole,
        avatarUrl: null,
        characterPortraitUrl: null,
        isOnline: false,
        isSelf: false,
        isSpeaking: false,
        micActive: false,
        cameraActive: false,
        isPlaceholder: true,
      },
    ];
  }
  return roster.map((entry, idx) => {
    const mediaMatch = presenceParticipants.find((p) => p.identity === entry.userId);
    const published = mediaMatch?.published ?? [];
    return {
      id: entry.userId,
      displayName: t('sagaSession.live.playerSeatLabel', { index: idx + 1 }),
      characterName: entry.characterId
        ? t('sagaSession.live.pcLabel', { id: entry.characterId.slice(0, 6) })
        : t('sagaSession.live.seatLabel', { index: idx + 1 }),
      roleLabel: playerRole,
      avatarUrl: null,
      characterPortraitUrl: null,
      isOnline: entry.isOnline,
      isSelf: false,
      isSpeaking: false,
      micActive: published.includes('microphone'),
      cameraActive: published.includes('camera'),
      isPlaceholder: false,
    };
  });
}

export type ResolvedGmOpenSheetState = {
  readonly entry: SessionCharacterSheetEntry;
  readonly liveNote: string;
  readonly resources: {
    readonly tempHp: number;
    readonly drive: number;
    readonly driveMax: number;
    readonly lastRest: string | null;
  };
  readonly encounterPc: EncounterParticipant | null;
  readonly encounterNpcs: EncounterParticipant[];
};

export function resolveGmOpenSheetState(
  gmSheets: readonly SessionCharacterSheetEntry[],
  characterId: string,
  sharedGameplay: Readonly<Record<string, unknown>> | undefined,
  encounter: EncounterState | null,
): ResolvedGmOpenSheetState | null {
  const entry = gmSheets.find((s) => s.id === characterId) ?? null;
  if (!entry) return null;
  const notesMap =
    sharedGameplay?.gmNotesByCharacter
    && typeof sharedGameplay.gmNotesByCharacter === 'object'
    && !Array.isArray(sharedGameplay.gmNotesByCharacter)
      ? (sharedGameplay.gmNotesByCharacter as Record<string, unknown>)
      : {};
  const liveNote =
    Object.hasOwn(notesMap, entry.id) && typeof notesMap[entry.id] === 'string'
      ? (notesMap[entry.id] as string)
      : (entry.gmNotes ?? '');
  const resMap =
    sharedGameplay?.resourcesByCharacter
    && typeof sharedGameplay.resourcesByCharacter === 'object'
    && !Array.isArray(sharedGameplay.resourcesByCharacter)
      ? (sharedGameplay.resourcesByCharacter as Record<string, unknown>)
      : {};
  const driveMap =
    sharedGameplay?.driveByCharacter
    && typeof sharedGameplay.driveByCharacter === 'object'
    && !Array.isArray(sharedGameplay.driveByCharacter)
      ? (sharedGameplay.driveByCharacter as Record<string, unknown>)
      : {};
  const liveResRaw = Object.hasOwn(resMap, entry.id) ? resMap[entry.id] : null;
  const liveRes =
    liveResRaw && typeof liveResRaw === 'object' && !Array.isArray(liveResRaw)
      ? (liveResRaw as Record<string, unknown>)
      : {};
  const liveDrive = Object.hasOwn(driveMap, entry.id) ? driveMap[entry.id] : liveRes.drive;
  const encounterPc =
    encounter?.status === 'active'
      ? (encounter.participants.find((p) => p.kind === 'pc' && p.refId === entry.id) ?? null)
      : null;
  const encounterNpcs =
    encounter?.status === 'active'
      ? encounter.participants.filter((p) => p.kind === 'npc')
      : [];
  return {
    entry,
    liveNote,
    resources: {
      tempHp: typeof liveRes.tempHp === 'number' ? liveRes.tempHp : entry.resources.tempHp,
      drive: typeof liveDrive === 'number' ? liveDrive : entry.resources.drive,
      driveMax: typeof liveRes.driveMax === 'number' ? liveRes.driveMax : entry.resources.driveMax,
      lastRest: typeof liveRes.lastRest === 'string' ? liveRes.lastRest : entry.resources.lastRest,
    },
    encounterPc,
    encounterNpcs,
  };
}
