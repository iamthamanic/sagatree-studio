#!/usr/bin/env node
/**
 * canonical-saga-workspace-check — #489 Saga product surfaces + terminology.
 * Location: scripts/canonical-saga-workspace-check.mjs
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';

const root = process.cwd();

function read(rel) {
  return readFileSync(join(root, rel), 'utf8');
}

const deMessages = new Map();
for (const ns of ['common', 'sagaSession', 'shell', 'library']) {
  const file = join(root, `src/lib/i18n/locales/de/${ns}.ts`);
  if (!existsSync(file)) continue;
  const text = readFileSync(file, 'utf8');
  const re = /(?:^|\n)\s*(?:"([^"]+)"|'([^']+)')\s*:\s*(?:\r?\n\s*)?(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')\s*,?/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    deMessages.set(`${ns}.${m[1] ?? m[2]}`, (m[3] ?? m[4]).replace(/\\(['"\\])/g, '$1').replace(/\\n/g, '\n'));
  }
}

function withDe(src) {
  const values = [];
  for (const m of src.matchAll(/\bt\(\s*['"]([a-zA-Z0-9_.-]+)['"]/g)) {
    const v = deMessages.get(m[1]);
    if (v !== undefined) values.push(v);
  }
  return `${src}\n${values.join('\n')}`;
}

function mustInclude(file, needles, label, resolveDe = false) {
  const raw = read(file);
  const text = resolveDe ? withDe(raw) : raw;
  for (const needle of needles) {
    if (!text.includes(needle)) {
      throw new Error(`${label}: missing ${JSON.stringify(needle)} in ${file}`);
    }
  }
}

function mustNotInclude(file, needles, label) {
  const text = read(file);
  for (const needle of needles) {
    if (text.includes(needle)) {
      throw new Error(`${label}: forbidden ${JSON.stringify(needle)} in ${file}`);
    }
  }
}

mustInclude(
  'src/app/project/SagaCreateForm.tsx',
  ['createProject', 'onCreated', 'data-saga-create-form', 'Saga erstellen'],
  'Saga create form',
  true,
);

mustInclude(
  'src/app/project/SagaListPanel.tsx',
  ['useProjectSummaries', 'pathForSagaSection', 'data-saga-list', 'Saga erstellen'],
  'Saga list panel',
  true,
);

mustInclude(
  'src/app/project/SagaResourceScreen.tsx',
  [
    'SagaCreateForm',
    'SagaListPanel',
    'SagaWorkspaceChrome',
    'AdaptivePage',
    "mode === 'list'",
    "mode === 'new'",
    'pathForSagaSection(publicId, \'overview\')',
  ],
  'Saga resource screen',
);

mustInclude(
  'src/app/project/SagaWorkspaceChrome.tsx',
  ['SagaWorkspaceNav', 'data-saga-workspace-chrome'],
  'Saga workspace chrome',
);

mustInclude(
  'src/app/dashboard/Dashboard.tsx',
  ['pathForSagaNew', 'pathForSagaSection', "t('shell.dashboard.createSaga')", 'data-dashboard-saga-create'],
  'Dashboard Saga entry',
);
mustInclude(
  'src/lib/i18n/locales/de/shell.ts',
  ["'dashboard.createSaga': 'Saga erstellen'"],
  'Dashboard Saga DE label',
);

mustNotInclude(
  'src/app/dashboard/Dashboard.tsx',
  ['Projekt starten', "onNavigate('join')"],
  'Dashboard no ProjectJoin create path',
);

mustInclude(
  'src/app/library/Library.tsx',
  ['pathForSagaNew', "t('library.actions.newSaga')", 'data-library-saga-create'],
  'Library Saga CTAs',
);
mustInclude(
  'src/lib/i18n/locales/de/library.ts',
  ["'actions.newSaga': 'Neue Saga'"],
  'Library Saga DE label',
);

mustNotInclude(
  'src/app/library/Library.tsx',
  ['Projekt starten', "onNavigate('join')"],
  'Library no ProjectJoin create path',
);

mustInclude(
  'src/app/project/ProjectJoin.tsx',
  [
    'joinProject',
    'pathForSagaSection',
    'pathForSagaNew',
    'data-saga-join-panel',
    'onNavigate',
    'Saga beitreten',
  ],
  'ProjectJoin join-only',
  true,
);

mustNotInclude(
  'src/app/project/ProjectJoin.tsx',
  ['createProject', 'Neues Projekt', 'Projekt erstellen', 'onJoinAsGM'],
  'ProjectJoin no create path',
);

mustInclude(
  'src/app/session/SessionJoin.tsx',
  ['Saga *', 'Saga wählen', 'Bitte wähle eine Saga aus'],
  'SessionJoin Saga terminology',
  true,
);

mustNotInclude(
  'src/app/session/SessionJoin.tsx',
  ['Abenteuer (Projekt)', 'Projekt wählen', 'unter Projekte an'],
  'SessionJoin no legacy Project labels',
);

mustInclude(
  'src/App.tsx',
  ['SagaResourceScreen', 'onNavigate={handleNavigate}', 'case \'join\''],
  'App wiring',
);

mustInclude(
  '.qa/acceptance/canonical-saga-workspace.md',
  ['canonical-saga-workspace', '#489'],
  'acceptance doc',
);

const gate = read('scripts/test-gate.mjs');
if (!gate.includes('canonical-saga-workspace-check.mjs')) {
  throw new Error('test-gate must invoke canonical-saga-workspace-check.mjs');
}

const touched = [
  'src/app/project/SagaCreateForm.tsx',
  'src/app/project/SagaListPanel.tsx',
  'src/app/project/SagaWorkspaceNav.tsx',
  'src/app/project/SagaResourceScreen.tsx',
  'src/app/project/ProjectJoin.tsx',
  'src/app/dashboard/Dashboard.tsx',
  'src/app/library/Library.tsx',
  'src/app/session/SessionJoin.tsx',
];
for (const file of touched) {
  const text = read(file);
  for (const bad of ['as any', '@ts-ignore', '@ts-expect-error']) {
    if (text.includes(bad)) {
      throw new Error(`type escape hatch ${JSON.stringify(bad)} in ${file}`);
    }
  }
}

console.log('canonical-saga-workspace-check: OK');
process.exit(0);
