/**
 * Zero-AI deterministic Live-Tools & Lorekeeper Search handlers (TOOL-01).
 * Location: server/src/application/aiberto-tools/live-tools.ts
 *
 * Security & correctness invariants:
 * - Reuses ONLY public module ports (world, npc-creature, inventory, character, session, lorekeeper).
 * - Reuses pure domain logic from src/domains/world/live-tools/index.ts (zero duplication, zero LLM).
 * - Server-derived role/access ONLY; players/outsiders NEVER receive GM secrets (`secretMotive`,
 *   `gm_only` Lorekeeper entries, ungranted `selected_players` rows, or unrevealed Atlas places).
 * - Non-disclosing 403 FORBIDDEN on cross-owner/missing/unauthorized resource IDs.
 */
import type { Actor } from '../../modules/identity/index.ts';
import type { CharacterPorts } from '../../modules/character/index.ts';
import type { InventoryPorts } from '../../modules/inventory/index.ts';
import type { LorekeeperPorts } from '../../modules/lorekeeper/index.ts';
import type { NpcCreaturePorts } from '../../modules/npc-creature/index.ts';
import { actorIdsForGovernance } from '../../modules/permissions/index.ts';
import {
  buildRecapHighlightLines,
  type SessionPorts,
} from '../../modules/session/index.ts';
import type {
  WorldPlaceMapLinkVm,
  WorldPlaceVm,
  WorldPorts,
} from '../../modules/world/index.ts';
import {
  buildDeterministicSessionRecap,
  calculateEncounterBalance,
  calculateEncumbranceStatus,
  calculateQuickCheckMath,
  calculateTravelAndWeather,
  consultOracle,
  generateDangerTierLoot,
  generateInstantNpcDraft,
  generateShopOrTavern,
  getConditionCheatSheet,
  listConditionCheatSheet,
  rollDiceExpression,
  type EncounterEnemy,
  type EncounterPartyMember,
  type LiveToolCatalogItem,
  type RecapInputEntry,
} from '../../../../src/domains/world/live-tools/index.ts';
import { computeSagaTreeExperienceBonus } from '../../../../src/domains/rules/sagatree/derived-stats/core-formulas.ts';
import type { AibertoToolInvokeResult } from './index.ts';
import type { AibertoToolId } from './registry.ts';

export const LIVE_TOOL_READ_IDS = [
  'live_tools.instant_npc',
  'live_tools.shop_or_loot',
  'live_tools.travel_weather',
  'live_tools.quick_math',
  'live_tools.session_recap',
  'lorekeeper.search',
] as const;

export type LiveToolReadId = (typeof LIVE_TOOL_READ_IDS)[number];

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanStr(value: unknown, maxLen = 120): string | null {
  if (typeof value !== 'string') return null;
  if (CONTROL_CHAR_RE.test(value)) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLen) return null;
  return trimmed;
}

function finiteNum(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function errResult(
  toolId: AibertoToolId,
  code: 'INVALID_ARGS' | 'FORBIDDEN' | 'NOT_FOUND' | 'INTERNAL',
  message: string,
  httpStatus: number,
): AibertoToolInvokeResult {
  return { status: 'error', code, message, httpStatus, toolId };
}

function extractAnchorPoint(link: WorldPlaceMapLinkVm | undefined): { x: number; y: number } | null {
  if (!link || !isRecord(link.anchor)) return null;
  const x = finiteNum(link.anchor.x);
  const y = finiteNum(link.anchor.y);
  if (x === null || y === null) return null;
  return { x, y };
}

function extractNpcName(payload: Record<string, unknown>): string | null {
  const candidates = [payload.name, payload.displayName, payload.title];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim()) return c.trim();
  }
  return null;
}

function extractCatalogItem(row: {
  readonly id: string;
  readonly name: string;
  readonly payload?: unknown;
}): LiveToolCatalogItem {
  const payload = isRecord(row.payload) ? row.payload : {};
  const category = typeof payload.category === 'string' ? payload.category : typeof payload.type === 'string' ? payload.type : null;
  const basePrice = finiteNum(payload.price) ?? finiteNum(payload.basePrice) ?? finiteNum(payload.value) ?? finiteNum(payload.cost);
  const rarity = typeof payload.rarity === 'string' ? payload.rarity : null;
  const description = typeof payload.description === 'string' ? payload.description : null;
  return {
    id: row.id,
    name: row.name,
    category,
    basePrice,
    rarity,
    description,
  };
}

function extractSheetNumber(sheet: unknown, keys: readonly string[]): number | null {
  if (!isRecord(sheet)) return null;
  for (const k of keys) {
    const direct = finiteNum(sheet[k]);
    if (direct !== null) return direct;
  }
  if (isRecord(sheet.attributes)) {
    for (const k of keys) {
      const nested = finiteNum(sheet.attributes[k]);
      if (nested !== null) return nested;
    }
  }
  return null;
}

type WorldReadAccess = {
  readonly allowed: boolean;
  readonly canEdit: boolean;
  readonly settingGenre: string;
  readonly currencyLabel: string;
  readonly namingStyleTags: readonly string[];
};

function resolveWorldAccess(
  deps: LiveToolHandlerDeps,
  actor: Actor,
  worldProfileId: string | null,
  sagaPublicId: string | null,
): WorldReadAccess {
  if (!worldProfileId) {
    return {
      allowed: true,
      canEdit: false,
      settingGenre: 'fantasy',
      currencyLabel: 'Gold',
      namingStyleTags: [],
    };
  }
  const canEdit = deps.world.canEditWorld(actorIdsForGovernance(actor), worldProfileId);
  if (canEdit) {
    const worldRes = deps.world.read.getWorld(actor, worldProfileId);
    if (!worldRes.ok) {
      return { allowed: false, canEdit: false, settingGenre: 'fantasy', currencyLabel: 'Gold', namingStyleTags: [] };
    }
    return {
      allowed: true,
      canEdit: true,
      settingGenre: worldRes.value.settingGenre,
      currencyLabel: worldRes.value.currencyLabel,
      namingStyleTags: worldRes.value.namingStyleTags,
    };
  }
  // Non-owner must prove saga membership for this exact worldId.
  if (!sagaPublicId || !deps.lorekeeper) {
    return { allowed: false, canEdit: false, settingGenre: 'fantasy', currencyLabel: 'Gold', namingStyleTags: [] };
  }
  const accessRes = deps.lorekeeper.resolveAccess(actor, sagaPublicId);
  if (!accessRes.ok || accessRes.value.worldId !== worldProfileId) {
    return { allowed: false, canEdit: false, settingGenre: 'fantasy', currencyLabel: 'Gold', namingStyleTags: [] };
  }
  const settings = deps.lorekeeper.getWorldSettings(actor, worldProfileId);
  return {
    allowed: true,
    canEdit: false,
    settingGenre: settings?.settingGenre ?? 'fantasy',
    currencyLabel: settings?.currencyLabel ?? 'Gold',
    namingStyleTags: settings?.namingStyleTags ?? [],
  };
}

function parseOptionalBoolean(value: unknown): { ok: true; value: boolean } | { ok: false } {
  if (value === undefined || value === null) return { ok: true, value: false };
  if (typeof value === 'boolean') return { ok: true, value };
  return { ok: false };
}

function parseOptionalBooleanDefaultTrue(value: unknown): { ok: true; value: boolean } | { ok: false } {
  if (value === undefined || value === null) return { ok: true, value: true };
  if (typeof value === 'boolean') return { ok: true, value };
  return { ok: false };
}

const PLAYER_VISIBLE_ROLL_SCOPES = new Set(['public', 'shared', 'party']);

function isRollVisibleToPlayer(roll: unknown): boolean {
  if (!isRecord(roll)) return false;
  if (roll.gmOnly === true || roll.gm_only === true || roll.hidden === true || roll.isSecret === true) {
    return false;
  }
  if (roll.visibility === undefined || roll.visibility === null) return true;
  if (typeof roll.visibility !== 'string') return false;
  return PLAYER_VISIBLE_ROLL_SCOPES.has(roll.visibility.trim().toLowerCase());
}

function redactLoreRowForViewer<T extends object>(row: T, isGm: boolean): T {
  if (isGm) return row;
  if ('visibleToUserIds' in row) {
    return { ...row, visibleToUserIds: [] };
  }
  return row;
}

export type LiveToolHandlerDeps = {
  readonly world: WorldPorts;
  readonly character: CharacterPorts;
  readonly inventory: InventoryPorts;
  readonly session: SessionPorts | null;
  readonly npcCreature: NpcCreaturePorts | null;
  readonly lorekeeper: LorekeeperPorts | null;
};

export function dispatchLiveReadTool(
  deps: LiveToolHandlerDeps,
  toolId: LiveToolReadId,
  actor: Actor,
  userId: string,
  args: Record<string, unknown>,
): AibertoToolInvokeResult {
  switch (toolId) {
    case 'live_tools.instant_npc': {
      const worldProfileId = cleanStr(args.worldProfileId);
      const sagaPublicId = cleanStr(args.sagaPublicId, 64);
      const placeId = cleanStr(args.placeId);
      const pvParsed = parseOptionalBoolean(args.playerView);
      if (!pvParsed.ok) {
        return errResult(toolId, 'INVALID_ARGS', 'playerView muss ein Boolean sein.', 400);
      }
      const playerView = pvParsed.value;
      const locale = cleanStr(args.locale, 12);
      const roleHint = cleanStr(args.roleHint, 80);
      const seed = typeof args.seed === 'number' && Number.isFinite(args.seed)
        ? args.seed
        : cleanStr(args.seed, 120);

      const access = resolveWorldAccess(deps, actor, worldProfileId, sagaPublicId);
      if (!access.allowed) {
        return errResult(toolId, 'FORBIDDEN', 'Welt nicht gefunden oder kein Zugriff.', 403);
      }

      // Standalone (no worldProfileId): only redact when caller requests playerView: true.
      const partyOnly = worldProfileId ? (!access.canEdit || playerView) : playerView;
      let namingStyleTags: readonly string[] = access.namingStyleTags;

      if (placeId) {
        if (!worldProfileId) {
          return errResult(toolId, 'INVALID_ARGS', 'placeId erfordert worldProfileId.', 400);
        }
        const placesRes = deps.world.listWorldPlaces(actor, worldProfileId, partyOnly, sagaPublicId);
        if (!placesRes.ok) {
          return errResult(toolId, 'FORBIDDEN', 'Ort nicht gefunden oder kein Zugriff.', 403);
        }
        const matched = placesRes.value.find((p) => p.id === placeId);
        if (!matched) {
          return errResult(toolId, 'FORBIDDEN', 'Ort nicht gefunden oder kein Zugriff.', 403);
        }
        if (Array.isArray(matched.namingStyleTags) && matched.namingStyleTags.length > 0) {
          namingStyleTags = matched.namingStyleTags;
        }
      }

      // When worldProfileId is set, keep world genre; explicit namingStyleTags may override style tags for ad-hoc flavor.
      const argGenre = cleanStr(args.settingGenre, 24);
      const argTags = Array.isArray(args.namingStyleTags)
        ? args.namingStyleTags.filter((t): t is string => typeof t === 'string').slice(0, 10)
        : null;
      const effectiveGenre = worldProfileId ? access.settingGenre : (argGenre ?? access.settingGenre);
      const effectiveTags = argTags && argTags.length > 0 ? argTags : namingStyleTags;

      const existingNames: string[] = [];
      if (deps.npcCreature && worldProfileId && access.canEdit) {
        const listRes = deps.npcCreature.listDefinitions(actor, { worldProfileId });
        if (listRes.ok) {
          for (const def of listRes.value) {
            const name = extractNpcName(def.payload);
            if (name) existingNames.push(name);
          }
        }
      }

      const draft = generateInstantNpcDraft({
        settingGenre: effectiveGenre,
        namingStyleTags: effectiveTags,
        existingNames,
        roleHint,
        seed,
        locale,
      });

      const projected = partyOnly
        ? {
            ...draft,
            secretMotive: null,
            savePayload: {
              ...draft.savePayload,
              gmSecret: null,
            },
          }
        : draft;

      return { status: 'ok', toolId, data: { npc: projected } };
    }

    case 'live_tools.shop_or_loot': {
      const worldProfileId = cleanStr(args.worldProfileId);
      const sagaPublicId = cleanStr(args.sagaPublicId, 64);
      const modeRaw = cleanStr(args.mode, 16)?.toLowerCase() ?? 'shop';
      if (modeRaw !== 'shop' && modeRaw !== 'loot') {
        return errResult(toolId, 'INVALID_ARGS', 'mode muss shop oder loot sein.', 400);
      }
      const locale = cleanStr(args.locale, 12);
      const seed = typeof args.seed === 'number' && Number.isFinite(args.seed)
        ? args.seed
        : cleanStr(args.seed, 120);

      const access = resolveWorldAccess(deps, actor, worldProfileId, sagaPublicId);
      if (!access.allowed) {
        return errResult(toolId, 'FORBIDDEN', 'Welt nicht gefunden oder kein Zugriff.', 403);
      }

      const argGenre = cleanStr(args.settingGenre, 24);
      const argCurrency = cleanStr(args.currencyLabel, 40);
      const effectiveGenre = worldProfileId ? access.settingGenre : (argGenre ?? access.settingGenre);
      const effectiveCurrency = worldProfileId ? access.currencyLabel : (argCurrency ?? access.currencyLabel);

      const catalogItems: LiveToolCatalogItem[] = [];
      const actorIds = actorIdsForGovernance(actor);
      if (actorIds.length > 0) {
        // Scope strictly to the requested world + standard SRD items (avoid mixing unrelated personal/other-world items).
        const catRes = deps.inventory.listCatalog(actorIds, {
          worldProfileId: worldProfileId ?? null,
          origins: worldProfileId ? ['world', 'standard'] : ['standard'],
          includeArchived: false,
        });
        if (catRes.ok) {
          for (const row of catRes.value.slice(0, 100)) {
            catalogItems.push(extractCatalogItem(row));
          }
        }
      }

      if (modeRaw === 'loot') {
        const tier = cleanStr(args.tier, 16) ?? 'standard';
        const loot = generateDangerTierLoot({
          tier,
          settingGenre: effectiveGenre,
          currencyLabel: effectiveCurrency,
          catalogItems,
          seed,
          locale,
        });
        return { status: 'ok', toolId, data: { mode: 'loot', loot } };
      }

      const stockSize = finiteNum(args.stockSize);
      const shop = generateShopOrTavern({
        settingGenre: effectiveGenre,
        currencyLabel: effectiveCurrency,
        catalogItems,
        stockSize,
        seed,
        locale,
      });
      return { status: 'ok', toolId, data: { mode: 'shop', shop } };
    }

    case 'live_tools.travel_weather': {
      const worldProfileId = cleanStr(args.worldProfileId);
      const sagaPublicId = cleanStr(args.sagaPublicId, 64);
      const fromPlaceId = cleanStr(args.fromPlaceId);
      const toPlaceId = cleanStr(args.toPlaceId);
      const pvParsed = parseOptionalBoolean(args.playerView);
      if (!pvParsed.ok) {
        return errResult(toolId, 'INVALID_ARGS', 'playerView muss ein Boolean sein.', 400);
      }
      const playerView = pvParsed.value;
      const evParsed = parseOptionalBooleanDefaultTrue(args.includeEvent);
      if (!evParsed.ok) {
        return errResult(toolId, 'INVALID_ARGS', 'includeEvent muss ein Boolean sein.', 400);
      }
      const includeEvent = evParsed.value;
      const locale = cleanStr(args.locale, 12);
      const seed = typeof args.seed === 'number' && Number.isFinite(args.seed)
        ? args.seed
        : cleanStr(args.seed, 120);

      let effectiveGenre = cleanStr(args.settingGenre, 24) ?? 'fantasy';
      let mapScale = cleanStr(args.mapScale, 24) ?? 'world';
      let fromPoint = {
        name: cleanStr(args.fromName, 80) ?? undefined,
        x: finiteNum(args.fromX) ?? 0,
        y: finiteNum(args.fromY) ?? 0,
      };
      let toPoint = {
        name: cleanStr(args.toName, 80) ?? undefined,
        x: finiteNum(args.toX) ?? 0,
        y: finiteNum(args.toY) ?? 0,
      };

      if (fromPlaceId || toPlaceId) {
        if (!worldProfileId) {
          return errResult(toolId, 'INVALID_ARGS', 'Place-IDs erfordern worldProfileId.', 400);
        }
        const access = resolveWorldAccess(deps, actor, worldProfileId, sagaPublicId);
        if (!access.allowed) {
          return errResult(toolId, 'FORBIDDEN', 'Ort nicht gefunden oder kein Zugriff.', 403);
        }
        effectiveGenre = access.settingGenre;
        const partyOnly = !access.canEdit || playerView;
        const placesRes = deps.world.listWorldPlaces(actor, worldProfileId, partyOnly, sagaPublicId);
        const linksRes = deps.world.listWorldPlaceMapLinks(actor, worldProfileId, partyOnly, sagaPublicId);
        if (!placesRes.ok || !linksRes.ok) {
          return errResult(toolId, 'FORBIDDEN', 'Ort nicht gefunden oder kein Zugriff.', 403);
        }
        const placesById = new Map<string, WorldPlaceVm>(placesRes.value.map((p) => [p.id, p]));
        const linksByPlace = new Map<string, WorldPlaceMapLinkVm>();
        for (const link of linksRes.value) {
          if (!linksByPlace.has(link.placeId)) linksByPlace.set(link.placeId, link);
        }

        let fromMapId: string | null = null;
        let toMapId: string | null = null;

        if (fromPlaceId) {
          const place = placesById.get(fromPlaceId);
          const link = linksByPlace.get(fromPlaceId);
          if (!place) {
            return errResult(toolId, 'FORBIDDEN', 'Ort nicht gefunden oder kein Zugriff.', 403);
          }
          const pt = extractAnchorPoint(link);
          if (!pt) {
            return errResult(toolId, 'INVALID_ARGS', 'Start-Ort besitzt keine Atlas-Koordinaten.', 400);
          }
          fromPoint = { name: place.name, x: pt.x, y: pt.y };
          fromMapId = link?.mapId ?? null;
        }
        if (toPlaceId) {
          const place = placesById.get(toPlaceId);
          const link = linksByPlace.get(toPlaceId);
          if (!place) {
            return errResult(toolId, 'FORBIDDEN', 'Ort nicht gefunden oder kein Zugriff.', 403);
          }
          const pt = extractAnchorPoint(link);
          if (!pt) {
            return errResult(toolId, 'INVALID_ARGS', 'Ziel-Ort besitzt keine Atlas-Koordinaten.', 400);
          }
          toPoint = { name: place.name, x: pt.x, y: pt.y };
          toMapId = link?.mapId ?? null;
        }
        if (fromMapId && toMapId && fromMapId !== toMapId) {
          return errResult(
            toolId,
            'INVALID_ARGS',
            'Start- und Ziel-Ort liegen auf unterschiedlichen Atlas-Karten (inkompatible Maßstäbe).',
            400,
          );
        }
        const scaleMapId = fromMapId ?? toMapId;
        if (scaleMapId) {
          const mapRes = deps.world.getWorldAtlasMap(actor, scaleMapId, partyOnly, sagaPublicId);
          if (mapRes.ok && mapRes.value.kind !== 'legacy_tiles') {
            mapScale = mapRes.value.kind;
          }
        }
      } else if (worldProfileId) {
        const access = resolveWorldAccess(deps, actor, worldProfileId, sagaPublicId);
        if (!access.allowed) {
          return errResult(toolId, 'FORBIDDEN', 'Welt nicht gefunden oder kein Zugriff.', 403);
        }
        effectiveGenre = access.settingGenre;
      }

      const travel = calculateTravelAndWeather({
        from: fromPoint,
        to: toPoint,
        mapScale,
        unitsPerKm: finiteNum(args.unitsPerKm),
        biome: cleanStr(args.biome, 24),
        mode: cleanStr(args.mode, 24),
        pace: cleanStr(args.pace, 24),
        partySize: finiteNum(args.partySize),
        settingGenre: effectiveGenre,
        includeEvent,
        seed,
        locale,
      });

      return { status: 'ok', toolId, data: { travel } };
    }

    case 'live_tools.quick_math': {
      const mode = cleanStr(args.mode, 24)?.toLowerCase() ?? 'check';
      const locale = cleanStr(args.locale, 12);
      const characterId = cleanStr(args.characterId);
      let loadedSheet: unknown = null;
      let loadedLevel: number | null = null;

      if (characterId) {
        const ownerIds = actorIdsForGovernance(actor);
        let found = false;
        for (const ownerId of ownerIds) {
          const res = deps.character.getOwnedCharacter(ownerId, characterId);
          if (!res.ok) {
            if (res.error === 'not-authorized') continue;
            return errResult(toolId, 'INTERNAL', 'Charakter nicht verfügbar.', 503);
          }
          if (res.value) {
            loadedSheet = res.value.sheet;
            loadedLevel = res.value.level;
            found = true;
            break;
          }
        }
        if (!found) {
          return errResult(toolId, 'FORBIDDEN', 'Charakter nicht gefunden oder kein Zugriff.', 403);
        }
      }

      if (mode === 'check') {
        const circ = isRecord(args.circumstances) ? args.circumstances : {};
        const result = calculateQuickCheckMath({
          attribute: finiteNum(args.attribute) ?? 2,
          skill: finiteNum(args.skill) ?? 1,
          experienceBonus:
            finiteNum(args.experienceBonus) ??
            (loadedLevel !== null ? computeSagaTreeExperienceBonus(loadedLevel) : 0),
          specialization: finiteNum(args.specialization) ?? 0,
          target: finiteNum(args.target) ?? 12,
          rulesetKey: cleanStr(args.rulesetKey, 64),
          circumstances: {
            advantage: circ.advantage === true,
            disadvantage: circ.disadvantage === true,
            opportunity: circ.opportunity === true,
            coverHalf: circ.coverHalf === true,
            coverThreeQuarters: circ.coverThreeQuarters === true,
            exhausted: circ.exhausted === true,
            customModifier: finiteNum(circ.customModifier) ?? 0,
          },
        });
        return { status: 'ok', toolId, data: { mode, check: result } };
      }

      if (mode === 'encounter') {
        const rawParty = Array.isArray(args.party) ? args.party.slice(0, 20) : [];
        const rawEnemies = Array.isArray(args.enemies) ? args.enemies.slice(0, 40) : [];
        const party: EncounterPartyMember[] = rawParty
          .filter(isRecord)
          .map((p) => ({
            level: finiteNum(p.level) ?? 1,
            count: finiteNum(p.count) ?? 1,
          }));
        const enemies: EncounterEnemy[] = rawEnemies
          .filter(isRecord)
          .map((e) => ({
            name: cleanStr(e.name, 80) ?? undefined,
            level: finiteNum(e.level) ?? 1,
            role: e.role === 'elite' || e.role === 'boss' ? e.role : 'standard',
            count: finiteNum(e.count) ?? 1,
          }));
        const balance = calculateEncounterBalance({ party, enemies });
        return { status: 'ok', toolId, data: { mode, encounter: balance } };
      }

      if (mode === 'conditions') {
        const condId = cleanStr(args.conditionId, 40);
        if (condId) {
          const card = getConditionCheatSheet(condId, locale);
          if (!card) {
            return errResult(toolId, 'NOT_FOUND', 'Zustand nicht gefunden.', 404);
          }
          return { status: 'ok', toolId, data: { mode, condition: card } };
        }
        return { status: 'ok', toolId, data: { mode, conditions: listConditionCheatSheet(locale) } };
      }

      if (mode === 'dice') {
        const expression = cleanStr(args.expression, 120);
        if (!expression) {
          return errResult(toolId, 'INVALID_ARGS', 'expression erforderlich (z. B. 3W6+2).', 400);
        }
        const seed = typeof args.seed === 'number' && Number.isFinite(args.seed)
          ? args.seed
          : cleanStr(args.seed, 120);
        const rolled = rollDiceExpression(expression, seed);
        if (!rolled.ok) {
          return errResult(toolId, 'INVALID_ARGS', rolled.error, 400);
        }
        return { status: 'ok', toolId, data: { mode, dice: rolled } };
      }

      if (mode === 'oracle') {
        const seed = typeof args.seed === 'number' && Number.isFinite(args.seed)
          ? args.seed
          : cleanStr(args.seed, 120);
        const oracle = consultOracle(cleanStr(args.odds, 32), seed);
        return { status: 'ok', toolId, data: { mode, oracle } };
      }

      if (mode === 'encumbrance') {
        const strength =
          finiteNum(args.strength) ??
          extractSheetNumber(loadedSheet, ['strength', 'str', 'staerke', 'STR']) ??
          1;
        const currentLoad =
          finiteNum(args.currentLoad) ??
          extractSheetNumber(loadedSheet, ['currentLoad', 'load', 'totalLoad']) ??
          0;
        const encumbrance = calculateEncumbranceStatus({ strength, currentLoad });
        return { status: 'ok', toolId, data: { mode, encumbrance } };
      }

      return errResult(
        toolId,
        'INVALID_ARGS',
        'mode muss check, encounter, conditions, dice, oracle oder encumbrance sein.',
        400,
      );
    }

    case 'live_tools.session_recap': {
      const sessionId = cleanStr(args.sessionId);
      if (!sessionId) {
        return errResult(toolId, 'INVALID_ARGS', 'live_tools.session_recap erfordert sessionId.', 400);
      }
      if (!deps.session) {
        return errResult(toolId, 'INTERNAL', 'Session-Modul nicht verfügbar.', 503);
      }
      const locale = cleanStr(args.locale, 12);
      const snap = deps.session.queries.getSnapshot(actor, sessionId);
      if (!snap.ok) {
        return errResult(toolId, 'FORBIDDEN', 'Session nicht gefunden oder kein Zugriff.', 403);
      }
      const membership = deps.session.store.resolveMembership(userId, sessionId);
      if (!membership.ok) {
        return errResult(toolId, 'FORBIDDEN', 'Session nicht gefunden oder kein Zugriff.', 403);
      }
      const sagaPublicId = cleanStr(args.sagaPublicId, 64);
      let loreAccessValue: { readonly projectId: string; readonly access: { readonly isGm: boolean; readonly isMember: boolean; readonly actorIds: readonly string[] } } | null = null;
      if (sagaPublicId && deps.lorekeeper) {
        const loreAccess = deps.lorekeeper.resolveAccess(actor, sagaPublicId);
        if (!loreAccess.ok || loreAccess.value.projectId !== snap.projectId) {
          return errResult(toolId, 'FORBIDDEN', 'Saga nicht gefunden oder kein Zugriff.', 403);
        }
        loreAccessValue = loreAccess.value;
      }

      // Narrow GM check: when saga access is resolved, require both session canWrite AND saga isGm.
      const isGm = loreAccessValue ? (membership.canWrite && loreAccessValue.access.isGm) : membership.canWrite;
      const viewerRole = isGm ? 'gm' : 'player';

      const gameplay = isRecord(snap.snapshot.gameplay) ? snap.snapshot.gameplay : {};
      const highlightLines = buildRecapHighlightLines(gameplay, isGm);
      const recapRes = deps.session.recap.getSessionRecap(actor, sessionId);
      const storedHighlights = recapRes.ok && recapRes.value ? recapRes.value.highlightLines : [];
      const seenHighlightIds = new Set<string>();
      const mergedHighlights: RecapInputEntry[] = [];
      for (const h of [...highlightLines, ...storedHighlights]) {
        if (h.id && seenHighlightIds.has(h.id)) continue;
        if (h.id) seenHighlightIds.add(h.id);
        mergedHighlights.push({
          id: h.id,
          kind: h.kind,
          summary: h.summary,
          visibility: h.visibility,
        });
      }

      // Fail-closed allowlist for player roll counts.
      const rollsRaw = Array.isArray(gameplay.rolls) ? gameplay.rolls : [];
      const visibleRollsCount = isGm
        ? rollsRaw.length
        : rollsRaw.filter((r) => isRollVisibleToPlayer(r)).length;
      const combatsCount = gameplay.combatActive === true ? 1 : 0;

      const recentLoreEntries: RecapInputEntry[] = [];
      const openDeadlines: RecapInputEntry[] = [];
      if (loreAccessValue && deps.lorekeeper) {
        const articles = deps.lorekeeper.store.listArticles(loreAccessValue.projectId, loreAccessValue.access, {});
        const visibleArticles = isGm
          ? articles
          : articles.filter((a) => PLAYER_VISIBLE_ROLL_SCOPES.has(String(a.visibility ?? '').trim().toLowerCase()) || String(a.visibility ?? '').trim().toLowerCase() === 'public_candidate');
        for (const a of visibleArticles.slice(0, 3)) {
          recentLoreEntries.push({
            id: a.id,
            summary: a.title,
            visibility: a.visibility,
          });
        }
        // Only treat Lorekeeper timeline events as deadlines when explicitly flagged; otherwise include them neutrally in recentLoreEntries.
        const events = deps.lorekeeper.store.listEvents(loreAccessValue.projectId, loreAccessValue.access);
        const visibleEvents = isGm
          ? events
          : events.filter((ev) => PLAYER_VISIBLE_ROLL_SCOPES.has(String(ev.visibility ?? '').trim().toLowerCase()));
        for (const ev of visibleEvents.slice(0, 3)) {
          const evRec = ev as Record<string, unknown>;
          const isDeadline = evRec.eventKind === 'deadline' || evRec.isDeadline === true || evRec.status === 'open';
          if (isDeadline) {
            openDeadlines.push({
              id: ev.id,
              summary: ev.title,
              visibility: ev.visibility,
            });
          } else {
            recentLoreEntries.push({
              id: ev.id,
              summary: ev.title,
              visibility: ev.visibility,
            });
          }
        }
      }

      const recap = buildDeterministicSessionRecap({
        viewerRole,
        sessionName: cleanStr(args.sessionName, 100) ?? sessionId,
        locationName: cleanStr(gameplay.sceneId, 100),
        recentHighlights: mergedHighlights,
        recentRollsCount: visibleRollsCount,
        recentCombatsCount: combatsCount,
        recentLoreEntries,
        openDeadlines,
        locale,
      });

      return { status: 'ok', toolId, data: { recap } };
    }

    case 'lorekeeper.search': {
      const sagaPublicId = cleanStr(args.sagaPublicId, 64);
      const query = cleanStr(args.query, 200);
      if (!sagaPublicId || !query) {
        return errResult(toolId, 'INVALID_ARGS', 'lorekeeper.search erfordert sagaPublicId und query.', 400);
      }
      if (!deps.lorekeeper) {
        return errResult(toolId, 'INTERNAL', 'Lorekeeper-Modul nicht verfügbar.', 503);
      }
      const accessRes = deps.lorekeeper.resolveAccess(actor, sagaPublicId);
      if (!accessRes.ok) {
        return errResult(toolId, 'FORBIDDEN', 'Saga nicht gefunden oder kein Zugriff.', 403);
      }
      const { projectId, access } = accessRes.value;
      const results = deps.lorekeeper.store.search(projectId, access, query);
      return {
        status: 'ok',
        toolId,
        data: {
          sagaPublicId,
          query,
          isGm: access.isGm,
          results: {
            articles: results.articles.map((r) => redactLoreRowForViewer(r, access.isGm)),
            notes: results.notes.map((r) => redactLoreRowForViewer(r, access.isGm)),
            events: results.events.map((r) => redactLoreRowForViewer(r, access.isGm)),
            quests: results.quests.map((r) => redactLoreRowForViewer(r, access.isGm)),
          },
        },
      };
    }

    default: {
      const _exhaustive: never = toolId;
      return errResult(_exhaustive, 'INVALID_ARGS', 'Unbekanntes Live-Tool.', 400);
    }
  }
}
