/**
 * playtable-shell — Pure domain contract for Playtable Shell (MP-U01 / #1360).
 * Location: src/domains/session/contracts/playtable-shell.ts
 *
 * Hides: membership-based role gating (URL never grants rights), stage-slot routing
 * by sceneRef.kind (without Atlas/Three.js coupling), OBS 2x2 grid projection,
 * 6x4 RPG inventory grid, and GM desk recording/overlay state contracts.
 * Never imports React, Supabase, Atlas, or Three.js.
 */

import {
  parseSessionRole,
  type SessionCapability,
  type SessionRole,
} from './live-session-access.ts';
import type {
  SceneRef,
  SceneRefKind,
  SharedScenePresentation,
} from './shared-scene-presentation.ts';

export type PlaytableViewId = 'gamemaster' | 'player' | 'viewer' | 'lobby';

export type PlaytableDockId =
  | 'gm-webcam-strip'
  | 'gm-director-stage'
  | 'gm-character-carousel'
  | 'gm-world-facts'
  | 'gm-recording-overview'
  | 'player-obs-grid'
  | 'player-character-dock'
  | 'viewer-program'
  | 'lobby-preflight';

export type PlaytableMembershipInput = {
  readonly requestedView: PlaytableViewId;
  readonly membershipRole: SessionRole | string | null;
  readonly hasMembership: boolean;
  readonly capabilities?: readonly SessionCapability[];
  readonly characterId?: string | null;
};

export type PlaytableShellAccessDecision = {
  readonly requestedView: PlaytableViewId;
  readonly effectiveView: PlaytableViewId;
  readonly membershipRole: SessionRole | null;
  readonly canUseGmControls: boolean;
  readonly canUsePlayerControls: boolean;
  readonly isReadOnly: boolean;
  readonly allowedDocks: readonly PlaytableDockId[];
  readonly roleMismatchBanner: string | null;
};

const GM_DOCKS: readonly PlaytableDockId[] = [
  'gm-webcam-strip',
  'gm-director-stage',
  'gm-character-carousel',
  'gm-world-facts',
  'gm-recording-overview',
] as const;

const PLAYER_DOCKS: readonly PlaytableDockId[] = [
  'player-obs-grid',
  'player-character-dock',
] as const;

const VIEWER_DOCKS: readonly PlaytableDockId[] = ['viewer-program'] as const;

const LOBBY_DOCKS: readonly PlaytableDockId[] = ['lobby-preflight'] as const;

/**
 * Resolve effective view and allowed docks strictly from Session membership.
 * URL alone never grants Gamemaster or Player controls (fail-closed).
 */
export function resolvePlaytableShellAccess(
  input: PlaytableMembershipInput,
): PlaytableShellAccessDecision {
  const role = input.hasMembership ? parseSessionRole(input.membershipRole) : null;

  if (role === null) {
    return {
      requestedView: input.requestedView,
      effectiveView: 'viewer',
      membershipRole: null,
      canUseGmControls: false,
      canUsePlayerControls: false,
      isReadOnly: true,
      allowedDocks: VIEWER_DOCKS,
      roleMismatchBanner:
        input.requestedView === 'viewer'
          ? null
          : 'Keine bestätigte Session-Mitgliedschaft — URL gewährt keine Rechte. Nur Leseansicht aktiv.',
    };
  }

  if (input.requestedView === 'lobby') {
    return {
      requestedView: 'lobby',
      effectiveView: 'lobby',
      membershipRole: role,
      canUseGmControls: role === 'gamemaster',
      canUsePlayerControls: role === 'player',
      isReadOnly: role === 'viewer',
      allowedDocks: LOBBY_DOCKS,
      roleMismatchBanner: null,
    };
  }

  if (role === 'gamemaster') {
    if (input.requestedView === 'gamemaster') {
      return {
        requestedView: 'gamemaster',
        effectiveView: 'gamemaster',
        membershipRole: 'gamemaster',
        canUseGmControls: true,
        canUsePlayerControls: false,
        isReadOnly: false,
        allowedDocks: GM_DOCKS,
        roleMismatchBanner: null,
      };
    }
    if (input.requestedView === 'player') {
      return {
        requestedView: 'player',
        effectiveView: 'player',
        membershipRole: 'gamemaster',
        canUseGmControls: false,
        canUsePlayerControls: true,
        isReadOnly: false,
        allowedDocks: PLAYER_DOCKS,
        roleMismatchBanner: null,
      };
    }
    return {
      requestedView: input.requestedView,
      effectiveView: 'viewer',
      membershipRole: 'gamemaster',
      canUseGmControls: false,
      canUsePlayerControls: false,
      isReadOnly: true,
      allowedDocks: VIEWER_DOCKS,
      roleMismatchBanner: null,
    };
  }

  if (role === 'player') {
    if (input.requestedView === 'gamemaster') {
      return {
        requestedView: 'gamemaster',
        effectiveView: 'player',
        membershipRole: 'player',
        canUseGmControls: false,
        canUsePlayerControls: true,
        isReadOnly: false,
        allowedDocks: PLAYER_DOCKS,
        roleMismatchBanner:
          'Kein GM-Zugriff: Deine Session-Mitgliedschaft ist Spieler. GM-Regie-Docks bleiben gesperrt.',
      };
    }
    if (input.requestedView === 'viewer') {
      return {
        requestedView: 'viewer',
        effectiveView: 'viewer',
        membershipRole: 'player',
        canUseGmControls: false,
        canUsePlayerControls: false,
        isReadOnly: true,
        allowedDocks: VIEWER_DOCKS,
        roleMismatchBanner: null,
      };
    }
    return {
      requestedView: 'player',
      effectiveView: 'player',
      membershipRole: 'player',
      canUseGmControls: false,
      canUsePlayerControls: true,
      isReadOnly: false,
      allowedDocks: PLAYER_DOCKS,
      roleMismatchBanner: null,
    };
  }

  // role === 'viewer'
  return {
    requestedView: input.requestedView,
    effectiveView: 'viewer',
    membershipRole: 'viewer',
    canUseGmControls: false,
    canUsePlayerControls: false,
    isReadOnly: true,
    allowedDocks: VIEWER_DOCKS,
    roleMismatchBanner:
      input.requestedView === 'viewer'
        ? null
        : 'Kein Schreibzugriff: Deine Session-Mitgliedschaft ist Zuschauer. Nur Program-Ansicht aktiv.',
  };
}

export type StageSlotKind =
  | 'scene-image'
  | 'board-2d'
  | 'atlas-placeholder'
  | 'empty-stage';

export type StageSlotOverride = 'auto' | 'scene-image' | 'board-2d' | 'atlas-placeholder';

export type ResolvedStageSlot = {
  readonly kind: StageSlotKind;
  readonly sceneRefKind: SceneRefKind | null;
  readonly label: string;
  readonly subtitle: string;
  readonly badge: string;
  readonly isAtlasPlaceholder: boolean;
};

/**
 * Route the interchangeable stage slot strictly from opaque sceneRef.kind
 * (shared-scene-presentation.ts) without any Atlas or Three.js dependency.
 */
export function resolveStageSlotKind(input: {
  readonly scene: SharedScenePresentation | null;
  readonly sceneRef?: SceneRef | null;
  readonly override?: StageSlotOverride;
}): ResolvedStageSlot {
  const ref = input.sceneRef ?? input.scene?.sceneRef ?? null;
  const refKind = ref?.kind ?? null;
  const override = input.override ?? 'auto';

  if (override === 'board-2d' || (override === 'auto' && ref?.id?.startsWith('board:'))) {
    return {
      kind: 'board-2d',
      sceneRefKind: refKind,
      label: input.scene?.title ?? '2D-Brett',
      subtitle: 'Taktisches 2D-Brett für Figuren und Raumpositionen.',
      badge: '2D-BRETT',
      isAtlasPlaceholder: false,
    };
  }

  if (override === 'atlas-placeholder' || (override === 'auto' && refKind === 'world-location')) {
    return {
      kind: 'atlas-placeholder',
      sceneRefKind: refKind ?? 'world-location',
      label: input.scene?.locationLabel ?? input.scene?.title ?? 'Welt-Standort',
      subtitle: 'Kartenansicht für diesen Welt-Standort wird als Vorschau angezeigt.',
      badge: 'ATLAS',
      isAtlasPlaceholder: true,
    };
  }

  if (
    override === 'scene-image' ||
    refKind === 'adventure-scene' ||
    refKind === 'session-local' ||
    input.scene !== null
  ) {
    return {
      kind: 'scene-image',
      sceneRefKind: refKind,
      label: input.scene?.title ?? 'Live Bild vom Geschehen',
      subtitle: input.scene?.locationLabel ?? 'Gemeinsame Szenen-Ansicht',
      badge: 'SZENE',
      isAtlasPlaceholder: false,
    };
  }

  return {
    kind: 'empty-stage',
    sceneRefKind: null,
    label: 'Live Bild vom Geschehen',
    subtitle: 'Wartet auf freigegebene Szene der Spielleitung.',
    badge: 'BEREIT',
    isAtlasPlaceholder: false,
  };
}

export type PlayerCameraDisplayMode = 'player' | 'character';

export type GmOverlayOption = 'map' | 'live' | 'character';

export const GM_OVERLAY_OPTIONS: readonly {
  readonly id: GmOverlayOption;
  readonly label: string;
}[] = [
  { id: 'map', label: 'Karte' },
  { id: 'live', label: 'LIVE' },
  { id: 'character', label: 'Charakter' },
] as const;

export const OBS_GRID_PARTICIPANT_SLOTS = 3 as const;

export type PlaytableParticipantTileModel = {
  readonly id: string;
  readonly displayName: string;
  readonly characterName: string;
  readonly roleLabel: string;
  readonly avatarUrl: string | null;
  readonly characterPortraitUrl: string | null;
  readonly isOnline: boolean;
  readonly isSelf: boolean;
  readonly isSpeaking: boolean;
  readonly micActive: boolean;
  readonly cameraActive: boolean;
  readonly isPlaceholder: boolean;
};

/**
 * Always return exactly 3 participant tiles for the 2x2 OBS player grid
 * (3 participant tiles + 1 "Live Bild vom Geschehen" stage tile).
 */
export function buildObsGridParticipants(
  participants: readonly PlaytableParticipantTileModel[],
): readonly PlaytableParticipantTileModel[] {
  const out: PlaytableParticipantTileModel[] = participants.slice(0, OBS_GRID_PARTICIPANT_SLOTS);
  while (out.length < OBS_GRID_PARTICIPANT_SLOTS) {
    const idx = out.length + 1;
    out.push({
      id: `seat-placeholder-${idx}`,
      displayName: `Platz ${idx}`,
      characterName: 'Freier Sitz',
      roleLabel: 'Spieler',
      avatarUrl: null,
      characterPortraitUrl: null,
      isOnline: false,
      isSelf: false,
      isSpeaking: false,
      micActive: false,
      cameraActive: false,
      isPlaceholder: true,
    });
  }
  return out;
}

export const INVENTORY_GRID_COLS = 6 as const;
export const INVENTORY_GRID_ROWS = 4 as const;
export const INVENTORY_GRID_SLOTS = 24 as const;

export type InventoryGridSlotModel = {
  readonly index: number;
  readonly label: string | null;
  readonly slotKind: string | null;
  readonly isEmpty: boolean;
};

export function buildInventoryGridSlots(
  items: readonly { readonly label: string; readonly name: string; readonly slot: string }[],
): readonly InventoryGridSlotModel[] {
  const slots: InventoryGridSlotModel[] = [];
  for (let i = 0; i < INVENTORY_GRID_SLOTS; i += 1) {
    const item = items[i];
    if (item) {
      slots.push({
        index: i,
        label: item.name,
        slotKind: item.label,
        isEmpty: false,
      });
    } else {
      slots.push({
        index: i,
        label: null,
        slotKind: null,
        isEmpty: true,
      });
    }
  }
  return slots;
}

export const RECORDING_MIC_CHANNEL_COUNT = 4 as const;

export type RecordingMicChannel = {
  readonly index: number;
  readonly participantId: string | null;
  readonly channelCode: string;
  readonly label: string;
  readonly levelPercent: number;
  readonly active: boolean;
  readonly muted: boolean;
};

export function buildRecordingMicChannels(input: {
  readonly participants: readonly { readonly id: string; readonly name: string; readonly micActive: boolean }[];
  readonly mutedById?: Readonly<Record<string, boolean>>;
  readonly mutedByIndex?: Readonly<Record<number, boolean>>;
}): readonly RecordingMicChannel[] {
  const channels: RecordingMicChannel[] = [];
  for (let i = 0; i < RECORDING_MIC_CHANNEL_COUNT; i += 1) {
    const p = input.participants[i];
    const muteKey = p?.id ?? `slot-${i}`;
    const muted =
      input.mutedById?.[muteKey] === true ||
      (p?.id !== undefined && input.mutedById?.[p.id] === true) ||
      (input.mutedById === undefined && input.mutedByIndex?.[i] === true);
    const active = Boolean(p?.micActive) && !muted;
    channels.push({
      index: i,
      participantId: p?.id ?? null,
      channelCode: `MIC ${i + 1}`,
      label: p?.name ?? `Kanal ${i + 1}`,
      levelPercent: muted ? 0 : active ? 62 - i * 8 : 0,
      active,
      muted,
    });
  }
  return channels;
}
