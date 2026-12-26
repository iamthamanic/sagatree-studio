/**
 * saga-editor-sections — Section nav for Saga Editor (#575 / #579).
 * Location: src/app/saga/editor/saga-editor-sections.ts
 */

export type SagaEditorSectionId =
  | 'general'
  | 'locations'
  | 'secrets'
  | 'pregens'
  | 'threats'
  | 'deadlines'
  | 'rules'
  | 'factions';

export type SagaEditorNavLabelKey =
  | 'sagaSession.saga.editor.nav.general'
  | 'sagaSession.saga.editor.nav.locations'
  | 'sagaSession.saga.editor.nav.secrets'
  | 'sagaSession.saga.editor.nav.pregens'
  | 'sagaSession.saga.editor.nav.threats'
  | 'sagaSession.saga.editor.nav.deadlines'
  | 'sagaSession.saga.editor.nav.rules'
  | 'sagaSession.saga.editor.nav.factions';

export type SagaEditorNavItem = {
  readonly id: SagaEditorSectionId;
  readonly labelKey: SagaEditorNavLabelKey;
};

export const SAGA_EDITOR_NAV: readonly SagaEditorNavItem[] = [
  { id: 'general', labelKey: 'sagaSession.saga.editor.nav.general' },
  { id: 'locations', labelKey: 'sagaSession.saga.editor.nav.locations' },
  { id: 'secrets', labelKey: 'sagaSession.saga.editor.nav.secrets' },
  { id: 'pregens', labelKey: 'sagaSession.saga.editor.nav.pregens' },
  { id: 'threats', labelKey: 'sagaSession.saga.editor.nav.threats' },
  { id: 'deadlines', labelKey: 'sagaSession.saga.editor.nav.deadlines' },
  { id: 'rules', labelKey: 'sagaSession.saga.editor.nav.rules' },
  { id: 'factions', labelKey: 'sagaSession.saga.editor.nav.factions' },
];
