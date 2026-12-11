/**
 * execution-budget — adaptive tool-round / write caps for Aiberto harness (Phase 3.4).
 * Location: server/src/application/aiberto-ask/execution-budget.ts
 */
import { AIBERTO_HARNESS_MAX_TOOL_ROUNDS } from './tool-protocol.ts';

export type AibertoExecutionBudget = {
  readonly maxToolRounds: number;
  readonly maxWriteTools: number;
  readonly reason: string;
};

/** Derive a controlled budget from question complexity (no fake completion on exhaust). */
export function resolveAibertoExecutionBudget(question: string): AibertoExecutionBudget {
  const q = question.replace(/\s+/g, ' ').trim();
  const len = q.length;
  const multiStep =
    /(und|dann|danach|anschließend|analys|erstell|anleg|prüf|validier|vergleiche)/i.test(q) &&
    len >= 80;

  if (len >= 2_000 || multiStep) {
    return {
      maxToolRounds: Math.min(AIBERTO_HARNESS_MAX_TOOL_ROUNDS + 4, 12),
      maxWriteTools: 3,
      reason: 'complex-multi-step',
    };
  }
  if (len >= 400) {
    return {
      maxToolRounds: Math.min(AIBERTO_HARNESS_MAX_TOOL_ROUNDS + 2, 8),
      maxWriteTools: 2,
      reason: 'medium',
    };
  }
  return {
    maxToolRounds: AIBERTO_HARNESS_MAX_TOOL_ROUNDS,
    maxWriteTools: 2,
    reason: 'simple',
  };
}
