/**
 * aiberto-tools schemas — Zod input contracts derived for registry tools.
 * Location: server/src/application/aiberto-tools/schemas.ts
 *
 * Single source for validation; JSON-Schema export via zod-to-json later / MCP.
 */
import { z } from 'zod';
import type { AibertoToolId } from './registry.ts';

const idempotencyKey = z.string().trim().min(1).max(128).optional();

export const AIBERTO_TOOL_INPUT_SCHEMAS = {
  'rulebook.search': z.object({
    query: z.string().trim().min(1),
    limit: z.number().finite().optional(),
  }),
  'rulebook.get_section': z.object({
    sectionId: z.string().trim().min(1),
  }),
  'character.list': z.object({}),
  'character.get': z.object({
    characterId: z.string().trim().min(1),
  }),
  'character.create': z.object({
    name: z.string().trim().min(1),
    description: z.string().optional(),
    level: z.number().finite().optional(),
    sheet: z.record(z.unknown()).optional(),
    idempotencyKey,
  }),
  'character.update': z.object({
    characterId: z.string().trim().min(1),
    name: z.string().trim().min(1).optional(),
    description: z.string().optional(),
    level: z.number().finite().optional(),
    skills: z.record(z.unknown()).optional(),
    attributes: z.record(z.unknown()).optional(),
    sheet: z.record(z.unknown()).optional(),
    sheetStatus: z.string().optional(),
  }),
  'inventory.list': z.object({
    characterId: z.string().trim().min(1),
  }),
  'item.list': z.object({
    query: z.string().optional(),
    worldProfileId: z.string().optional(),
  }),
  'item.get': z.object({
    definitionId: z.string().trim().min(1),
  }),
  'npc.list': z.object({
    scope: z.string().optional(),
    worldProfileId: z.string().optional(),
  }),
  'npc.get': z.object({
    definitionId: z.string().trim().min(1),
  }),
  'look.list': z.object({}),
  'look.get': z.object({
    profileId: z.string().trim().min(1),
  }),
  'world.list': z.object({}),
  'world.get': z.object({
    worldId: z.string().optional(),
    publicId: z.string().optional(),
  }),
  'project.list': z.object({}),
  'project.create': z.object({
    title: z.string().trim().min(1),
    description: z.string().optional(),
    worldId: z.string().optional(),
    idempotencyKey,
  }),
  'project.update': z.object({
    projectId: z.string().trim().min(1),
    title: z.string().optional(),
    description: z.string().optional(),
    status: z.string().optional(),
  }),
  'session.list': z.object({
    projectId: z.string().optional(),
  }),
  'session.get_state': z.object({
    sessionId: z.string().trim().min(1),
  }),
  'session.create': z.object({
    projectId: z.string().trim().min(1),
    name: z.string().optional(),
    openLive: z.union([z.boolean(), z.string()]).optional(),
    idempotencyKey,
  }),
  'app.navigate': z.object({
    route: z.string().trim().min(1),
    sagaPublicId: z.string().optional(),
  }),
  'lore.search': z.object({
    sagaPublicId: z.string().trim().min(1),
    query: z.string().trim().min(1),
    limit: z.number().finite().optional(),
  }),
  'lore.get_article': z.object({
    sagaPublicId: z.string().trim().min(1),
    articleId: z.string().trim().min(1),
  }),
} as const satisfies Record<AibertoToolId, z.ZodTypeAny>;

export function validateAibertoToolArgs(
  toolId: AibertoToolId,
  args: unknown,
):
  | { readonly ok: true; readonly args: Record<string, unknown> }
  | { readonly ok: false; readonly message: string } {
  const schema = AIBERTO_TOOL_INPUT_SCHEMAS[toolId];
  const parsed = schema.safeParse(args ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path?.length ? issue.path.join('.') : 'args';
    return {
      ok: false,
      message: `Ungültige Argumente (${path}): ${issue?.message ?? 'Schemafehler'}`,
    };
  }
  return { ok: true, args: parsed.data as Record<string, unknown> };
}

/** MCP / OpenAPI-style JSON Schema fragment (Zod → JSON Schema via toJSONSchema when available). */
export function aibertoToolArgsJsonSchema(toolId: AibertoToolId): Record<string, unknown> {
  const schema = AIBERTO_TOOL_INPUT_SCHEMAS[toolId];
  // zod 3.25+: zodToJsonSchema not bundled — emit a minimal description from shape keys.
  const def = (schema as z.ZodObject<z.ZodRawShape>).shape;
  if (!def) {
    return { type: 'object', additionalProperties: true };
  }
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const [key, value] of Object.entries(def)) {
    properties[key] = { description: String((value as z.ZodTypeAny)._def?.typeName ?? 'unknown') };
    const isOptional =
      value instanceof z.ZodOptional ||
      value instanceof z.ZodDefault ||
      (value as z.ZodTypeAny).isOptional?.() === true;
    if (!isOptional) required.push(key);
  }
  return {
    type: 'object',
    properties,
    ...(required.length > 0 ? { required } : {}),
    additionalProperties: false,
  };
}
