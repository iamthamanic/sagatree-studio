/**
 * Swarm full-app DE/EN i18n QA audit — captures full-window EN screenshots across
 * all reachable main surfaces and checks visible DOM text for leaked German UI copy.
 * Location: e2e/i18n-swarm-en-audit.spec.ts
 */
import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { ensureLoggedIn, dashboardReadyLocator } from './helpers/auth';
import { seedAibertoHatched } from './helpers/aiberto-prefs';

const SCREENSHOT_DIR =
  process.env.SAGATREE_SWARM_I18N_SHOT_DIR ||
  path.join(process.cwd(), '.qa', 'test-results', 'i18n-swarm-en-audit');
const CAPTURE_SCREENSHOTS = Boolean(process.env.SAGATREE_SWARM_I18N_SHOT_DIR || !process.env.CI);

const GERMAN_UI_TERMS: readonly { readonly pattern: RegExp; readonly label: string }[] = [
  { pattern: /\bEinstellungen\b/i, label: 'Einstellungen' },
  { pattern: /\bBibliothek\b/i, label: 'Bibliothek' },
  { pattern: /\bÜbersicht\b/i, label: 'Übersicht' },
  { pattern: /\bWelt\b/i, label: 'Welt' },
  { pattern: /\bWelten\b/i, label: 'Welten' },
  { pattern: /\bAbenteuer\b/i, label: 'Abenteuer' },
  { pattern: /\bCharakter\b/i, label: 'Charakter' },
  { pattern: /\bCharaktere\b/i, label: 'Charaktere' },
  { pattern: /\bErstellen\b/i, label: 'Erstellen' },
  { pattern: /\bLöschen\b/i, label: 'Löschen' },
  { pattern: /\bBearbeiten\b/i, label: 'Bearbeiten' },
  { pattern: /\bSpeichern\b/i, label: 'Speichern' },
  { pattern: /\bAbbrechen\b/i, label: 'Abbrechen' },
  { pattern: /\bZurück\b/i, label: 'Zurück' },
  { pattern: /\bSchließen\b/i, label: 'Schließen' },
  { pattern: /\bÖffnen\b/i, label: 'Öffnen' },
  { pattern: /\bHinzufügen\b/i, label: 'Hinzufügen' },
  { pattern: /\bEntfernen\b/i, label: 'Entfernen' },
  { pattern: /\bSuchen\b/i, label: 'Suchen' },
  { pattern: /\bFiltern\b/i, label: 'Filtern' },
  { pattern: /\bNoch keine\b/i, label: 'Noch keine' },
  { pattern: /\bKeine Ergebnisse\b/i, label: 'Keine Ergebnisse' },
  { pattern: /\bNicht gefunden\b/i, label: 'Nicht gefunden' },
  { pattern: /\bWird geladen\b/i, label: 'Wird geladen' },
  { pattern: /\bFehler\b/i, label: 'Fehler' },
  { pattern: /\bErfolgreich\b/i, label: 'Erfolgreich' },
  { pattern: /\bBestätigen\b/i, label: 'Bestätigen' },
  { pattern: /\bAuswählen\b/i, label: 'Auswählen' },
  { pattern: /\bAnmelden\b/i, label: 'Anmelden' },
  { pattern: /\bAbmelden\b/i, label: 'Abmelden' },
  { pattern: /\bEinloggen\b/i, label: 'Einloggen' },
  { pattern: /\bAusloggen\b/i, label: 'Ausloggen' },
  { pattern: /\bSprache\b/i, label: 'Sprache' },
  { pattern: /\bErscheinungsbild\b/i, label: 'Erscheinungsbild' },
  { pattern: /\bDarstellung\b/i, label: 'Darstellung' },
  { pattern: /\bBenachrichtigungen\b/i, label: 'Benachrichtigungen' },
  { pattern: /\bGefahrenzone\b/i, label: 'Gefahrenzone' },
  { pattern: /\bSpielleiter\b/i, label: 'Spielleiter' },
  { pattern: /\bSpieler\b/i, label: 'Spieler' },
  { pattern: /\bSitzung\b/i, label: 'Sitzung' },
  { pattern: /\bSitzungen\b/i, label: 'Sitzungen' },
  { pattern: /\bSpieltisch\b/i, label: 'Spieltisch' },
  { pattern: /\bGegenstände\b/i, label: 'Gegenstände' },
  { pattern: /\bGegenstand\b/i, label: 'Gegenstand' },
  { pattern: /\bKreaturen\b/i, label: 'Kreaturen' },
  { pattern: /\bKreatur\b/i, label: 'Kreatur' },
  { pattern: /\bAufgaben\b/i, label: 'Aufgaben' },
  { pattern: /\bKarte\b/i, label: 'Karte' },
  { pattern: /\bKarten\b/i, label: 'Karten' },
  { pattern: /\bVerlauf\b/i, label: 'Verlauf' },
  { pattern: /\bRechte\b/i, label: 'Rechte' },
  { pattern: /\bMitglieder\b/i, label: 'Mitglieder' },
  { pattern: /\bEinladen\b/i, label: 'Einladen' },
  { pattern: /\bVerlassen\b/i, label: 'Verlassen' },
  { pattern: /\bHerunterladen\b/i, label: 'Herunterladen' },
  { pattern: /\bDemnächst\b/i, label: 'Demnächst' },
  { pattern: /\bVerfügbar\b/i, label: 'Verfügbar' },
  { pattern: /\bNicht verfügbar\b/i, label: 'Nicht verfügbar' },
  { pattern: /\bStarten\b/i, label: 'Starten' },
  { pattern: /\bBeitreten\b/i, label: 'Beitreten' },
  { pattern: /\bBeobachten\b/i, label: 'Beobachten' },
  { pattern: /\bDauer\b/i, label: 'Dauer' },
  { pattern: /\bDatum\b/i, label: 'Datum' },
  { pattern: /\bAktionen\b/i, label: 'Aktionen' },
  { pattern: /\bAktiv\b/i, label: 'Aktiv' },
  { pattern: /\bPausiert\b/i, label: 'Pausiert' },
  { pattern: /\bAbgeschlossen\b/i, label: 'Abgeschlossen' },
  { pattern: /\bEntwurf\b/i, label: 'Entwurf' },
  { pattern: /\bArchiviert\b/i, label: 'Archiviert' },
  { pattern: /\bDuplizieren\b/i, label: 'Duplizieren' },
  { pattern: /\bKopieren\b/i, label: 'Kopieren' },
  { pattern: /\bTeilen\b/i, label: 'Teilen' },
  { pattern: /\bVorschau\b/i, label: 'Vorschau' },
  { pattern: /\bHochladen\b/i, label: 'Hochladen' },
  { pattern: /\bAussehen\b/i, label: 'Aussehen' },
  { pattern: /\bÜbernehmen\b/i, label: 'Übernehmen' },
  { pattern: /\bAnzeigen\b/i, label: 'Anzeigen' },
  { pattern: /\bAusblenden\b/i, label: 'Ausblenden' },
  { pattern: /\bHilfe\b/i, label: 'Hilfe' },
  { pattern: /\bHinweis\b/i, label: 'Hinweis' },
  { pattern: /\bWarnung\b/i, label: 'Warnung' },
  { pattern: /\bUnbekannt\b/i, label: 'Unbekannt' },
  { pattern: /\bGesamt\b/i, label: 'Gesamt' },
  { pattern: /\bZurücksetzen\b/i, label: 'Zurücksetzen' },
  { pattern: /\bPasswort\b/i, label: 'Passwort' },
  { pattern: /\bKonto\b/i, label: 'Konto' },
  { pattern: /\bNachrichten\b/i, label: 'Nachrichten' },
  { pattern: /\bWürfel\b/i, label: 'Würfel' },
  { pattern: /\bWürfeln\b/i, label: 'Würfeln' },
  { pattern: /\bInventar\b/i, label: 'Inventar' },
  { pattern: /\bAusrüstung\b/i, label: 'Ausrüstung' },
  { pattern: /\bEigenschaften\b/i, label: 'Eigenschaften' },
  { pattern: /\bFähigkeiten\b/i, label: 'Fähigkeiten' },
  { pattern: /\bBeschreibung\b/i, label: 'Beschreibung' },
  { pattern: /\bNotizen\b/i, label: 'Notizen' },
  { pattern: /\bKategorie\b/i, label: 'Kategorie' },
  { pattern: /\bSeltenheit\b/i, label: 'Seltenheit' },
  { pattern: /\bGewicht\b/i, label: 'Gewicht' },
  { pattern: /\bSchaden\b/i, label: 'Schaden' },
  { pattern: /\bReichweite\b/i, label: 'Reichweite' },
  { pattern: /\bRüstung\b/i, label: 'Rüstung' },
  { pattern: /\bTrefferpunkte\b/i, label: 'Trefferpunkte' },
  { pattern: /\bGesundheit\b/i, label: 'Gesundheit' },
  { pattern: /\bHerausforderung\b/i, label: 'Herausforderung' },
  { pattern: /\bGeheim\b/i, label: 'Geheim' },
  { pattern: /\bÖffentlich\b/i, label: 'Öffentlich' },
  { pattern: /\bVerbunden\b/i, label: 'Verbunden' },
  { pattern: /\bGetrennt\b/i, label: 'Getrennt' },
  { pattern: /\bAnbieter\b/i, label: 'Anbieter' },
  { pattern: /\bSchlüssel\b/i, label: 'Schlüssel' },
  { pattern: /\bMikrofon\b/i, label: 'Mikrofon' },
  { pattern: /\bKamera\b/i, label: 'Kamera' },
  { pattern: /\bLautstärke\b/i, label: 'Lautstärke' },
  { pattern: /\bBildschirm\b/i, label: 'Bildschirm' },
  { pattern: /\bVollbild\b/i, label: 'Vollbild' },
  { pattern: /\bFarbschema\b/i, label: 'Farbschema' },
  { pattern: /\bDunkel\b/i, label: 'Dunkel' },
  { pattern: /\bAktuell\b/i, label: 'Aktuell' },
  { pattern: /\bSpäter\b/i, label: 'Später' },
  { pattern: /\bPflichtfeld\b/i, label: 'Pflichtfeld' },
  { pattern: /\bUngültig\b/i, label: 'Ungültig' },
  { pattern: /\bWiederholen\b/i, label: 'Wiederholen' },
  { pattern: /\bFortfahren\b/i, label: 'Fortfahren' },
  { pattern: /\bBeenden\b/i, label: 'Beenden' },
  { pattern: /\bVerwalten\b/i, label: 'Verwalten' },
  { pattern: /\bKonfigurieren\b/i, label: 'Konfigurieren' },
  { pattern: /\bAktualisieren\b/i, label: 'Aktualisieren' },
  { pattern: /\bBereit\b/i, label: 'Bereit' },
  { pattern: /\bGespeichert\b/i, label: 'Gespeichert' },
  { pattern: /\bGelöscht\b/i, label: 'Gelöscht' },
  { pattern: /\bOrte\b/i, label: 'Orte' },
  { pattern: /\bFraktionen\b/i, label: 'Fraktionen' },
  { pattern: /\bZeitlinie\b/i, label: 'Zeitlinie' },
  { pattern: /\bRolle\b/i, label: 'Rolle' },
  { pattern: /\bBesitzer\b/i, label: 'Besitzer' },
  { pattern: /\bZuschauer\b/i, label: 'Zuschauer' },
  { pattern: /\bZusammenfassung\b/i, label: 'Zusammenfassung' },
  { pattern: /\bVorbereitung\b/i, label: 'Vorbereitung' },
  { pattern: /\bAuswertung\b/i, label: 'Auswertung' },
  { pattern: /\bProtokoll\b/i, label: 'Protokoll' },
  { pattern: /\bÜberspringen\b/i, label: 'Überspringen' },
  { pattern: /\bKeine\b/i, label: 'Keine' },
  { pattern: /\bKein\b/i, label: 'Kein' },
  { pattern: /\bNeue\b/i, label: 'Neue' },
  { pattern: /\bNeuer\b/i, label: 'Neuer' },
  { pattern: /\bNeues\b/i, label: 'Neues' },
  { pattern: /\bÄndern\b/i, label: 'Ändern' },
  { pattern: /\bErstelle\b/i, label: 'Erstelle' },
  { pattern: /\bSuche\b/i, label: 'Suche' },
  { pattern: /\bLaden\b/i, label: 'Laden' },
  { pattern: /\bGesucht\b/i, label: 'Gesucht' },
  { pattern: /\bWähle\b/i, label: 'Wähle' },
  { pattern: /\bÖffne\b/i, label: 'Öffne' },
  { pattern: /\bFüge\b/i, label: 'Füge' },
  { pattern: /\bGib\b/i, label: 'Gib' },
  { pattern: /\bDein\b/i, label: 'Dein' },
  { pattern: /\bDeine\b/i, label: 'Deine' },
  { pattern: /\bDeinen\b/i, label: 'Deinen' },
  { pattern: /\bDeinem\b/i, label: 'Deinem' },
  { pattern: /\bDiese\b/i, label: 'Diese' },
  { pattern: /\bDieser\b/i, label: 'Dieser' },
  { pattern: /\bDieses\b/i, label: 'Dieses' },
  { pattern: /\bHier\b/i, label: 'Hier' },
  { pattern: /\bBitte\b/i, label: 'Bitte' },
  { pattern: /\bNicht\b/i, label: 'Nicht' },
  { pattern: /\bOder\b/i, label: 'Oder' },
  { pattern: /\bUnd\b/i, label: 'Und' },
  { pattern: /\bFür\b/i, label: 'Für' },
  { pattern: /\bMit\b/i, label: 'Mit' },
  { pattern: /\bOhne\b/i, label: 'Ohne' },
  { pattern: /\bNach\b/i, label: 'Nach' },
  { pattern: /\bÜber\b/i, label: 'Über' },
  { pattern: /\bUnter\b/i, label: 'Unter' },
  { pattern: /\bAus\b/i, label: 'Aus' },
  { pattern: /\bVon\b/i, label: 'Von' },
  { pattern: /\bZum\b/i, label: 'Zum' },
  { pattern: /\bZur\b/i, label: 'Zur' },
  { pattern: /\bBeim\b/i, label: 'Beim' },
  { pattern: /\bWird\b/i, label: 'Wird' },
  { pattern: /\bWurde\b/i, label: 'Wurde' },
  { pattern: /\bKann\b/i, label: 'Kann' },
  { pattern: /\bKonnte\b/i, label: 'Konnte' },
  { pattern: /\bMöchtest\b/i, label: 'Möchtest' },
  { pattern: /\bWillst\b/i, label: 'Willst' },
  { pattern: /\bSoll\b/i, label: 'Soll' },
  { pattern: /\bImmer\b/i, label: 'Immer' },
  { pattern: /\bNiemals\b/i, label: 'Niemals' },
  { pattern: /\bEinrichtung\b/i, label: 'Einrichtung' },
  { pattern: /\bStandard\b/i, label: 'Standard' },
  { pattern: /\bGröße\b/i, label: 'Größe' },
  { pattern: /\bBild\b/i, label: 'Bild' },
  { pattern: /\bTon\b/i, label: 'Ton' },
  { pattern: /\bGering\b/, label: 'Gering' },
  { pattern: /\bMittel\b/, label: 'Mittel' },
  { pattern: /\bLegendär\b/, label: 'Legendär' },
  { pattern: /\bWartend\b/i, label: 'Wartend' },
  { pattern: /\bSession starten\b/i, label: 'Session starten' },
  { pattern: /\bAthletik\b/i, label: 'Athletik' },
  { pattern: /\bWald\b/, label: 'Wald' },
  { pattern: /\bSchloss\b/, label: 'Schloss' },
  { pattern: /\bStadt\b/, label: 'Stadt' },
  { pattern: /\bCheck anfordern\b/i, label: 'Check anfordern' },
  { pattern: /\bSchaden anwenden\b/i, label: 'Schaden anwenden' },
  { pattern: /\bHeilung anwenden\b/i, label: 'Heilung anwenden' },
  { pattern: /Keine Datei ausgewählt/i, label: 'Keine Datei ausgewählt' },
  { pattern: /\bText\b/i, label: 'Text' },
];

// Out-of-scope forbidden areas (logged separately, NOT silently ignored).
const OUT_OF_SCOPE_OWNERS: Readonly<Record<string, string>> = {
  'Saga / World': 'src/app/world/atlas/** (forbidden)',
  'Saga / Quests': 'src/app/lorekeeper/** (forbidden)',
  'Saga / Lore': 'src/app/lorekeeper/** (forbidden)',
};

const AIBERTO_POSE_TERMS = new Set([
  'Fehler',
  'Nicht',
  'Aus',
]);

// Known seeded SagaTree Native item names (DB content, not UI chrome).
const SEEDED_ITEM_NAME_SNIPPET_RE = /(Leichte Rüstung|Erste-Hilfe-Set|Erste-Hilfe-Koffer|Siegel-Amulett von Glastard|d8\+2 Karte SagaTree Native|Actions for Karte)/;

// Exclude intentionally neutral/German labels or proper names where applicable
const IGNORE_PATTERNS: readonly RegExp[] = [
  /\bText\b/i,
  /\bStandard\b/i,
  /\bDeutsch\b/g,
  /\bSprache wählen\b/gi, // only on language selector if native name? Flag if found!
];

type LeakFinding = {
  screen: string;
  url: string;
  screenshot: string;
  source: 'body' | 'placeholder' | 'title' | 'aria-label';
  term: string;
  snippet: string;
};

async function waitForSettle(page: Page, ms = 700) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(ms);
}

async function scanAndCapture(
  page: Page,
  findings: LeakFinding[],
  screen: string,
  filename: string,
) {
  await waitForSettle(page, 900);
  const filePath = path.join(SCREENSHOT_DIR, filename);
  if (CAPTURE_SCREENSHOTS) {
    await page.screenshot({
      path: filePath,
      fullPage: false,
      animations: 'disabled',
      timeout: 60_000,
    });
  }

  const snapshot = await page.evaluate(() => {
    const bodyText = document.body?.innerText ?? '';
    const placeholders = Array.from(
      document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input[placeholder], textarea[placeholder]'),
    )
      .filter((el) => el.offsetParent !== null)
      .map((el) => el.getAttribute('placeholder') || '')
      .filter(Boolean);
    const titles = Array.from(document.querySelectorAll<HTMLElement>('[title]'))
      .filter((el) => el.offsetParent !== null)
      .map((el) => el.getAttribute('title') || '')
      .filter(Boolean);
    const ariaLabels = Array.from(document.querySelectorAll<HTMLElement>('[aria-label]'))
      .filter((el) => el.offsetParent !== null)
      .map((el) => el.getAttribute('aria-label') || '')
      .filter(Boolean);
    return { bodyText, placeholders, titles, ariaLabels, htmlLang: document.documentElement.lang };
  });

  const checkText = (source: LeakFinding['source'], raw: string) => {
    const cleaned = raw.replace(/Audit Horizon/g, '').replace(/Dornhain/g, '').replace(/Auenwelt/g, '');
    for (const { pattern, label } of GERMAN_UI_TERMS) {
      if (label === 'Text' || label === 'Standard') continue;
      if (pattern.test(cleaned)) {
        const match = cleaned.match(pattern);
        const idx = match?.index ?? 0;
        const start = Math.max(0, idx - 30);
        const end = Math.min(cleaned.length, idx + 50);
        const snippet = cleaned.slice(start, end).replace(/\s+/g, ' ').trim();
        // Avoid duplicate reports for same screen+source+term
        if (!findings.some((f) => f.screen === screen && f.source === source && f.term === label)) {
          findings.push({
            screen,
            url: page.url(),
            screenshot: filePath,
            source,
            term: label,
            snippet,
          });
        }
      }
    }
  };

  checkText('body', snapshot.bodyText);
  for (const p of snapshot.placeholders) checkText('placeholder', p);
  for (const t of snapshot.titles) checkText('title', t);
  for (const a of snapshot.ariaLabels) checkText('aria-label', a);

  expect(snapshot.htmlLang, `${screen}: html[lang] should stay 'en'`).toBe('en');
  void IGNORE_PATTERNS;
}

test.describe('I18N Swarm full-app EN visual & DOM audit', () => {
  test.use({ locale: 'en-US', viewport: { width: 1440, height: 900 } });

  test('captures all reachable main surfaces in EN and reports German UI leaks', async ({ page }) => {
    test.setTimeout(240_000);
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    const findings: LeakFinding[] = [];

    await seedAibertoHatched(page);
    await page.addInitScript(() => {
      window.localStorage.setItem('sagatree-locale', 'en');
    });

    // 0. Login + switch check
    await page.goto('/');
    await expect(page.getByRole('tab', { name: 'Sign in' })).toBeVisible({ timeout: 20_000 });
    await scanAndCapture(page, findings, 'Login', '00-login.png');

    await ensureLoggedIn(page);
    await expect(dashboardReadyLocator(page)).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    // 1. Dashboard
    await scanAndCapture(page, findings, 'Dashboard', '01-dashboard.png');

    // 2. Library main + tabs
    await page.goto('/library');
    await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible({ timeout: 20_000 });
    await scanAndCapture(page, findings, 'Library / Characters', '02-library-characters.png');

    const libraryTabs = [
      { id: 'npcs', screen: 'Library / NPCs & Creatures', file: '03-library-npcs.png' },
      { id: 'adventures', screen: 'Library / Sagas', file: '04-library-adventures.png' },
      { id: 'worlds', screen: 'Library / Worlds', file: '05-library-worlds.png' },
      { id: 'items', screen: 'Library / Items', file: '06-library-items.png' },
      { id: 'looks', screen: 'Library / Looks', file: '07-library-looks.png' },
    ];
    for (const tab of libraryTabs) {
      const btn = page.locator(`[data-library-tab="${tab.id}"]`);
      if (await btn.count()) {
        await btn.click();
        await waitForSettle(page, 1200);
        await scanAndCapture(page, findings, tab.screen, tab.file);
      }
    }

    // 3. Hub / Marketplace
    await page.goto('/marketplace');
    await expect(page.locator('[data-marketplace-hub]')).toBeVisible({ timeout: 20_000 });
    await scanAndCapture(page, findings, 'Hub / Marketplace', '08-hub-marketplace.png');

    // 4. Saga creation + Overview & all tabs
    await page.goto('/sagas/new');
    await expect(page.locator('[data-saga-create-form]')).toBeVisible({ timeout: 20_000 });
    await scanAndCapture(page, findings, 'Saga / New', '09-saga-new.png');

    await page.locator('[data-saga-create-name]').fill('Audit Horizon');
    await page.locator('[data-saga-create-submit]').click();
    await page.waitForURL(/\/sagas\/SA-[A-Z0-9]+/, { timeout: 20_000 });
    const sagaMatch = page.url().match(/\/sagas\/(SA-[A-Z0-9]+)/);
    const sagaPublicId = sagaMatch?.[1] ?? null;
    expect(sagaPublicId, 'created saga public ID').toBeTruthy();

    if (sagaPublicId) {
      const sagaSections = [
        { section: 'overview', screen: 'Saga / Overview', file: '10-saga-overview.png' },
        { section: 'world', screen: 'Saga / World', file: '11-saga-world.png' },
        { section: 'settings', screen: 'Saga / Settings', file: '12-saga-settings.png' },
        { section: 'items', screen: 'Saga / Items', file: '13-saga-items.png' },
        { section: 'quests', screen: 'Saga / Quests', file: '14-saga-quests.png' },
        { section: 'npc-creatures', screen: 'Saga / NPCs & Creatures', file: '15-saga-npcs.png' },
        { section: 'lore', screen: 'Saga / Lore', file: '16-saga-lore.png' },
      ];
      for (const s of sagaSections) {
        await page.goto(`/sagas/${sagaPublicId}/${s.section}`);
        await waitForSettle(page, 1400);
        await scanAndCapture(page, findings, s.screen, s.file);
      }

      // 5. Session Lobby / Prepare / Live Playtable (via Host Session primary CTA + create form)
      await page.goto(`/sagas/${sagaPublicId}/overview`);
      await waitForSettle(page, 1200);
      const hostBtn = page.locator('[data-saga-overview-primary="host-session"]');
      if (await hostBtn.count()) {
        await hostBtn.click();
        await waitForSettle(page, 1500);
        await scanAndCapture(page, findings, 'Session / Initial Entry', '17-session-entry.png');

        let sessionMatch = page.url().match(/\/sagas\/(SA-[A-Z0-9]+)\/sessions\/(SE-[A-Z0-9]+)/);
        if (!sessionMatch) {
          const createSessionBtn = page.getByRole('button', { name: 'Create session' });
          if (await createSessionBtn.count()) {
            await createSessionBtn.click();
            await page.waitForURL(/\/sagas\/SA-[A-Z0-9]+\/sessions\/SE-[A-Z0-9]+/, {
              timeout: 20_000,
            }).catch(() => {});
            await waitForSettle(page, 1800);
            sessionMatch = page.url().match(/\/sagas\/(SA-[A-Z0-9]+)\/sessions\/(SE-[A-Z0-9]+)/);
          }
        }

        if (sessionMatch) {
          const [, sa, se] = sessionMatch;
          await page.goto(`/sagas/${sa}/sessions/${se}/prepare`);
          await waitForSettle(page, 1400);
          await scanAndCapture(page, findings, 'Session / Prepare', '18-session-prepare.png');

          await page.goto(`/sagas/${sa}/sessions/${se}/lobby`);
          await waitForSettle(page, 1400);
          await scanAndCapture(page, findings, 'Session / Lobby', '19-session-lobby.png');

          await page.goto(`/sagas/${sa}/sessions/${se}/live/gamemaster`);
          await waitForSettle(page, 2200);
          await scanAndCapture(page, findings, 'Session / Live Gamemaster', '20-session-live-gm.png');

          await page.goto(`/sagas/${sa}/sessions/${se}/live/player`);
          await waitForSettle(page, 1800);
          await scanAndCapture(page, findings, 'Session / Live Player', '20b-session-live-player.png');
        } else {
          console.log(`SESSION_CREATE_UNRESOLVED url=${page.url()}`);
        }
      }
    }

    // 6. Profile / Settings (all 7 tabs)
    const settingsTabs = [
      { id: 'profile', screen: 'Settings / Profile', file: '21-settings-profile.png' },
      { id: 'appearance', screen: 'Settings / Appearance', file: '22-settings-appearance.png' },
      { id: 'notifications', screen: 'Settings / Notifications', file: '23-settings-notifications.png' },
      { id: 'audio-video', screen: 'Settings / Audio & Video', file: '24-settings-audio-video.png' },
      { id: 'language', screen: 'Settings / Language', file: '25-settings-language.png' },
      { id: 'ai', screen: 'Settings / AI', file: '26-settings-ai.png' },
      { id: 'danger', screen: 'Settings / Danger Zone', file: '27-settings-danger.png' },
    ];
    for (const st of settingsTabs) {
      await page.goto(`/settings/${st.id}`);
      await expect(page.locator('[data-settings-tabs]')).toBeVisible({ timeout: 20_000 });
      await waitForSettle(page, 1000);
      await scanAndCapture(page, findings, st.screen, st.file);
    }

    // 7. Download screen
    await page.goto('/download');
    await expect(page.locator('[data-au-surface="download"]')).toBeVisible({ timeout: 20_000 });
    await waitForSettle(page, 1200);
    await scanAndCapture(page, findings, 'Download', '28-download.png');

    // Classify findings: in-scope UI chrome vs forbidden out-of-scope / seeded DB content
    const outOfScopeFindings: Array<LeakFinding & { owner: string }> = [];
    const seededFindings: LeakFinding[] = [];
    const inScopeFindings: LeakFinding[] = [];

    for (const f of findings) {
      const forbiddenOwner = OUT_OF_SCOPE_OWNERS[f.screen];
      if (forbiddenOwner) {
        outOfScopeFindings.push({ ...f, owner: forbiddenOwner });
      } else if (
        f.screen === 'Settings / Appearance' &&
        AIBERTO_POSE_TERMS.has(f.term) &&
        /(Leerlauf|Doppelblinzeln|Gesten)/.test(f.snippet)
      ) {
        outOfScopeFindings.push({ ...f, owner: 'src/app/ai-assistant/** (forbidden)' });
      } else if (f.screen === 'Library / Items' && SEEDED_ITEM_NAME_SNIPPET_RE.test(f.snippet)) {
        seededFindings.push(f);
      } else {
        inScopeFindings.push(f);
      }
    }

    // Write structured findings JSON for easy review
    fs.writeFileSync(
      path.join(SCREENSHOT_DIR, 'findings.json'),
      JSON.stringify(
        { inScopeFindings, outOfScopeFindings, seededFindings },
        null,
        2,
      ),
      'utf8',
    );
    console.log(
      `I18N_SWARM_SUMMARY inScope=${inScopeFindings.length} outOfScope=${outOfScopeFindings.length} seeded=${seededFindings.length}`,
    );
    for (const f of inScopeFindings) {
      console.log(`IN_SCOPE_LEAK [${f.screen}] (${f.source}) "${f.term}": ${f.snippet}`);
    }
    for (const f of outOfScopeFindings) {
      console.log(`OUT_OF_SCOPE_DE [${f.screen}] (${f.owner}) "${f.term}": ${f.snippet}`);
    }

    expect(
      inScopeFindings,
      `Found ${inScopeFindings.length} in-scope German UI leak(s) in EN mode:\n` +
        inScopeFindings.map((f) => `- [${f.screen}] (${f.source}) "${f.term}": ${f.snippet}`).join('\n'),
    ).toEqual([]);
  });
});
