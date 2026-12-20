/**
 * Host bridge to the shared Ruleset Kernel (#1354).
 * Location: server/src/modules/rulesets/kernel.ts
 *
 * Re-exports directly from src/domains/rules/kernel/index.ts via explicit .ts import.
 * No duplicated mirror logic: Node Host (--experimental-strip-types) and Vite Frontend
 * execute the exact same source file.
 */
export * from '../../../../src/domains/rules/kernel/index.ts';
