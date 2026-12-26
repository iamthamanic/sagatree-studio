# SagaTree Live — Audience-Interaktion und Showmodus

> **Status: CONCEPT / PROPOSED / NICHT IMPLEMENTIERT.** Stand: 2026-12-19. Version: 0.1. Die folgenden Werte sind Playtest-Hypothesen, keine freigegebenen Regeln, Sicherheitsgarantien, implementierten Features oder Ergebnisse eines Lasttests. Das Modul darf erst nach Owner-Freigabe, Spieltests und den technischen Gates aktiviert werden. Dieses Dokument beauftragt noch keine Implementierung.

## 1. Produktidee und Abgrenzung

Ein eigenständiger, optionaler Live-Spielmodus für improvisiertes Actual Play, Bühnenshows, Twitch und hybride Veranstaltungen. Ein fortlaufendes Abenteuer kann durch Entscheidungen, begrenzte Eingriffe, Kooperation und kreative Beiträge der Zuschauer anders verlaufen als vorbereitet. Jede Aufführung kann eigene kanonische Folgen haben.

**Rollenteilung:** Spieler entscheiden über ihre Charaktere; die Spielleitung (GM) verantwortet Welt, NPCs, Regelauflösung und Sicherheit; das Publikum beeinflusst Umstände und Schicksal; ein Director/Showoperator steuert Timing und öffentliche Ausgabe; Moderatoren prüfen Beiträge und Missbrauch. Die Betreiberrolle ist keine freie GM-Rolle und ein Zuschauer ist kein Projektmitglied.

**Produktprinzip:** Die Show ist auch ohne Smartphone, Zuschauerstimme oder Twitch unterhaltsam und spielbar. Die Technik liefert einen Anlass zu Improvisation, nicht permanent Menüs oder Unterbrechungen. Zuschauer können Anstöße selbst nominieren; sie sollen nicht nur auf vorbereitete Antwortäste warten.

**Nichtziele:** Kein Nachbau fremder Shows/Designs, keine Live-Engine-Neuimplementierung, kein eigenes Ticketshop-, Zahlungs- oder Videostreaming-System, kein Zwang zur App-Installation, keine käuflichen Stimmen, keine automatische Freigabe ungeprüften Freitextes/KI-Inhalts, keine Core-Balance-Änderung und kein neues allgemein verpflichtendes Regelwerk.

## 2. Modulvertrag nach SagaTree Core §16.1

| Feld | Entwurf |
| --- | --- |
| Modul-ID | `sagatree-live-audience` (proposed, noch keine registrierte Ruleset-ID) |
| Version | 0.1-concept |
| Zweck | Audience als zusätzliche, begrenzte erzählerische Instanz |
| Veränderte Core-Abschnitte | Keine; optionaler Aufsatz zu §2.10–2.12, §7 (Proben), §15 (GM), §16 (Module) |
| Voraussetzungen | Aktive Saga/Session, zugelassener Moderator/GM, freigegebenes Weltprofil, bewusste Aktivierung pro Session, verständliche Show-/Sicherheitsregeln |
| Abhängigkeiten | Keine von Twitch, Internet, KI, Drive oder Gruppen-Momentum im analogen Modus. Digital: Session-Runtime, Policy Service, identitätsgebundene Teilnahme, öffentlich gefilterte Program-Projektion. Ticket-, Twitch- und OBS-Anbindung sind optionale Adapter. |
| Konflikte | Keine direkten erzwungenen PC-Entscheidungen, kein Rücksetzen aufgelöster Würfelproben, keine heimliche Änderung von Weltprofil, Regeln, Charakterwerten oder Geheimnissen. Stärkere Eingriffe dürfen keine bestehende Regel sprengen. §16.2 bleibt gültig. |
| Aktivierung | Standard aus; Owner/GM konfiguriert und startet explizit eine Show mit Version, Kohorten, Kapazität, Budget, erlaubten Eingriffen und Sicherheitsgrenzen; Regeln vor Teilnahme sichtbar; kein stilles Enable bestehender Kampagnen. |
| Ersatzregeln | Ohne Drive/Gruppen-Momentum keine automatische Umwandlung. Direkte Audience-Vorteile verwenden normale §7-Regeln, wenn erlaubt. Wenn Audience-Modul/Adapter ausfällt, normale Core-Session fortsetzen; kein Ersatz durch zusätzliche Core-Punkte. |
| Analog | Gemeinsames Punktekonto mit bis zu drei physischen Markern, sichtbare erlaubte Auswahl, Handzeichen/Karten/Stimmzettel in definiertem Fenster; Showleitung zählt bzw. beauftragt neutralen Zähler. |
| Digital | Browserbasierte Live-Teilnahme, Twitch-Adapter, Public Overlay, Host-seitiges Ledger und Moderation gemäß Kapitel 6–10. |

Unveränderte Ressourcen: **Drive** persönlich; **Gruppen-Momentum** §2.11 startet bei 0, maximal 3, am Szenenende verfällt 1 ungenutzter Punkt. Audience Momentum ist ein eigener, optionaler Session-Pool. Niemals aus einem Gruppen-Momentum-Ereignis ungefragt einen Audience-Punkt erzeugen; keine Übertragung auf Drive oder Gruppen-Momentum im v0.1-Entwurf.

## 3. Spiel- und Showloop

### 3.1 Vier Interaktionstypen

1. **Schicksalseingriff:** Audience nominiert oder unterstützt eine momentan zulässige Fähigkeit. Bei Erfolg bestimmt die Abstimmung den konkreten Eingriff. Der GM interpretiert die gültige Wirkung, Director bestimmt den angekündigten sicheren Ausführungszeitpunkt.
2. **Narrative Entscheidung:** zeitlich begrenzte Abstimmung über zugelassene Welt-/NPC-Optionen. Kann vom Director geöffnet werden. Keine Kosten für gewöhnliche Abstimmungen, aber keine verdeckte kostengünstige Umgehung eines Momentum-Eingriffs. Die Kategorie bestimmt Kosten und Grenzen vor Öffnung.
3. **Community-Kreation:** Vorschlagsbox für Namen, Figuren, Gegenstände, Gerüchte, Orte, Geheimnisse, Nebenquests, Zusammenhänge und Komplikationen. Individuelle Vorschläge sind noch nicht kanonisch. Moderation kuratiert eine kurze Auswahl, Publikum entscheidet. Der GM bestätigt und publiziert nur zulässige Inhalte.
4. **Challenges (später):** gemeinsame Rätsel, Quiz, Publikumsaufgaben, Wahl zwischen Fraktionen, Teamziele. Keine Reaktion auf Klickhäufigkeit und kein Sieg durch Netzgeschwindigkeit oder bezahlte Käufe. Zugängliche Alternativen ohne Zeitdruck bei Bedarf. Im v0.1 kein zusätzlicher Ressourcen-Recharge durch Challenges.

### 3.2 Audience Momentum (AM) — erste Playtest-Parameter

- Start: 1; Kapazität: 3; nur ein gemeinsamer Pool pro Show, unabhängig von Zuschauerzahl. Refill +1 einmal pro neuer, tatsächlich gespielter Szene und höchstens alle 5 Minuten; Cap 3; kein Refund bei bereits erreichter Kapazität über 3. Neuer dramaturgischer Beat allein zählt nicht als neue Szene. Kein Tick pro Chatmessage, Like, Zuschauer, Follow, Sub, Bits, Raid, Ticketpreis oder Spende.
- Limit: maximal zwei bezahlte Eingriffe pro Szene; zwischen ausgeführten Eingriffen mindestens 120 s; Schicksalswende/andere 3-Punkt-Eingriffe maximal einmal pro Szene und global mindestens 5 min Abstand zueinander. Initiale Testwerte, offen für echte Showmessung.
- Unverbrauchte Punkte bleiben während derselben Show im eigenen Pool, verfallen am Showende. Keine Zuschauerinventare, Handel, Transfer, Zinsen oder Kauf von AM. Gruppen-Momentum bleibt davon unabhängig.
- Nur eine laufende bindende Abstimmung bzw. ein reservierter Eingriff. Vorschläge können weiter gesammelt werden, ohne live zu spielen.
- Reservieren erst nach gültigem Wahlabschluss (Kosten und Limits erneut im Host prüfen). Ausführung zieht genau einmal von der Reserve ab; Verfall, Abbruch, Moderationsveto, fehlende Voraussetzungen oder Technikstörung geben die Reserve genau einmal frei. Verworfenes Ereignis darf nicht nachträglich als angewandt erscheinen. Budget und Resultate sind transaktional und im Ledger nachvollziehbar.
- Keine automatische kanonische Mutation nach Klick. Jede Anwendung hat eine zulässige Kategorie, öffentliche Szene, gültiges Ziel, Ablaufdatum und Host-Bestätigung. Offensichtliche sichere Vorschläge dürfen nach expliziter Vorfreigabe in einer späteren Version automatisch einen Cue erzeugen; GM bleibt Autorität der Fiktion.

### 3.3 Fähigkeitenkatalog (Entwurf)

| Fähigkeit | Kosten | Zulässige Wirkung / Grenzen |
| --- | ---: | --- |
| Change | 1 | Unmittelbar letzte, noch nicht folgenwirksame Aussage/Handlungsankündigung neu improvisieren. Figur bestimmt die Alternative selbst; keine bereits aufgelöste Aktion, kein Würfel-Reroll. Einmal pro Sprecher/Szene. |
| Inspiration | 1 | Ein freiwilliges PC-Ziel erhält normalen Core-Vorteil auf den nächsten passenden, noch nicht gewürfelten Check dieser Szene; kein Stapeln/automatischer Erfolg. |
| Fundstück | 1 | Einen plausiblen neuen oder bisher nicht gezeigten Gegenstand entdecken; keine seltene, weltinkonsistente oder automatisch besessene Ausrüstung. |
| Komplikation | 1 | Ein zum Profil und Härtegrad passendes Hindernis einführen; keine direkte Tötung, Schadenszahl oder erzwungene Handlung. |
| Flashback | 2 | Einen offenen, konsistenten Moment der Vergangenheit improvisieren; betroffene Spieler stimmen bei persönlicher Vorgeschichte zu; kein Retro-Retcon etablierter Fakten. |
| Gerücht | 2 | Ein Gerücht wird in die Welt eingeführt; nicht automatisch wahr. Als unbestätigt markieren. |
| Enthüllung | 2 | Ein vom GM freigegebenes Geheimnis bzw. neues plausibles Detail offenbaren; keine Leaks aus privaten Kandidaten. |
| Verstärkung | 2 | Einen zulässigen NPC/Verbündeten/Gegner in die Szene bringen; GM wendet normale Encounter- und Bedrohungsgrenzen an. |
| NPC-Impuls | 2 | Zwischen plausiblen Absichten oder Reaktionen eines freigegebenen NPCs wählen; GM setzt sie entsprechend Handlung und Regeln um. Keine völlige Übernahme, keine PC-Zwangshandlung. |
| Nebenquest | 2 | Ein neuer glaubwürdiger Auftrag/Anreiz wird angeboten, nicht angenommen erzwungen. |
| Neue Verbindung | 3 | Eine bisher nicht definierte Beziehung zwischen NPCs, Orten, Fraktionen oder mit Zustimmung PCs ergänzen. |
| Schicksalswende | 3 | Eine einschneidende, konsistente Wendung einführen, die vorbereitete Handlungswege verändert; kein automatisch erzwungener Tod/Sieg, kein Umschreiben aufgelöster Proben, keine Auflösung der Kampagne per Klick. |

Jeder Katalogeintrag benötigt später strukturierte Kosten, Kontext-/Weltprofil-Gates, Zeitpunkt vor/nach Probe, Zieltypen, Limits, Ablauf, Sicherheitsregeln, öffentliches Label und klare Auflösungsregel. Fantasy, Gegenwart und Sci-Fi nutzen dieselbe Mechanik mit passenden Motiven. Realismusfilter bleibt unverändert. Keine Magie durch ein bloßes Publikumsvotum in ein Profil ohne Magie.

### 3.4 Beispiel und Spieltempo

Vor der Szene: Director aktiviert erlaubte Kategorien, z. B. Change, Fundstück, Enthüllung. Zuschauer sammeln Vorschläge auf dem Handy oder per Chat. Ein Ereignis erhält genügend eindeutige Nominierungen. Director wählt im nächsten dramaturgischen Fenster geprüfte Kandidaten (auch „kein Eingriff“) und öffnet die Abstimmung. Sobald geschlossen, gewinnt die gültige Option nach veröffentlichter Auswertung; GM improvisiert innerhalb der Wirkung. Erst tatsächlich angewandte Konsequenz wird im Public Feed und Eventlog bestätigt.

Beispiel: Ein Spieler stellt sich am Hof vor. Das Publikum nominiert Change, die Bühne signalisiert einen kurzen Rewrite. Die Figur formuliert selbst eine neue Aussage. Beim Vor-Ort-Modus ist ein kurzer direkter Cue möglich; beim Stream an einem vorausgeplanten offenen Dialogmoment, bevor die Handlung aufgelöst wird. Eine verspätete Stimme ändert den Dialog nicht rückwirkend.

Für die Abstimmungsvorbereitung nur öffentliche, spoilerfreie Informationen anzeigen. Routineinteraktion ohne Dialogpause; maximal 3–4 Wahloptionen inkl. „kein Eingriff“, eine gleichzeitig hervorgehobene Entscheidung. Der Director kann jede vorgeschlagene Aktion wegen Timing, Sicherheit oder Weltkonsistenz ablehnen, aber keine Abstimmung heimlich umwerten. Nur gültige Kandidaten zur bindenden Abstimmung stellen. Veto nach Abschluss nur begründet protokolliert, öffentlich als abgebrochen, keine Kosten.

### 3.5 Zuschauerfraktionen (optional, nach MVP)

Ordnung (helfen/schützen), Chaos (Hindernisse), Mysterium (Entdeckungen). Optional pro Folge Fraktion wählen; Teamziele und reputationsfreie Anerkennung. Kein multiplikativer Stimmenbonus, keine kumulative Macht, Belohnung kosmetisch oder erzählerisch unverbindlich. Einzelne Fraktionen dürfen Figuren nicht dauerhaft zum Ziel machen. Die Zuordnung kann in der Show veröffentlicht werden, eigene Abstimmung bleibt privat. Keine eigenständige zweite Punktewährung im MVP.

## 4. Teilnahme und Identität

### 4.1 Drei Betriebsmodi

| Modus | Teilnahmeberechtigung | Transport |
| --- | --- | --- |
| Venue | Eine bestätigte einzelne Eintrittsberechtigung je zugelassenem Platz, nicht je Bestellung | Web-App/PWA im Browser, Veranstaltungs-WLAN oder Mobilfunk, optional lokaler Host |
| Twitch | Verifizierte Twitch-Konto-ID via OAuth oder authentisch erhaltenem Chat-Ereignis; aktiver Show-Beitritt | Chatadapter und optionale Web-App; OBS Browser Source für öffentliche Ausgabe |
| Hybrid | Beides, ausdrücklich konfigurierte getrennte oder gemeinsame Runden | Gemeinsame autoritative Show-Runtime; separate Kohorten, verzögerungsgerechte Zeitfenster |

Lesender Zuschauerzugriff und aktive Wahlteilnahme sind getrennt. Stimmrechte folgen einem serververifizierten, sessiongebundenen Grant, nicht öffentlichem Eventcode, Projekt-/Session-Public-ID, Browserfingerabdruck, Anzeigenamen, Rollenparameter oder QR-Link.

### 4.2 Ticket-Flow vor Ort (keine native App nötig)

1. Ticketanbieter gibt pro Eintrittsberechtigung (nicht Sammelbestellung) ein normales Ticket aus.
2. Am Eingang scannt eine autorisierte Person mit dem Ticketanbieter-Scanner (z. B. pretix). Das Ticket wird serverseitig eingelöst/als gültig eingecheckt; stornierte, falsche Events oder bereits genutzte Tickets erhalten keine zweite Berechtigung.
3. Erst der bestätigte Check-in erlaubt die Ausgabe eines separaten, kryptografisch zufälligen, kurzlebigen **einmaligen Audience-Join-Tokens**. Das Einlass-Ticket-Geheimnis bleibt beim Ticketanbieter. Ein allgemeiner Saal-QR führt nur zum Event/Join-Screen. Der persönliche Claim wird am Einlass über separaten QR, Ausdruck oder staff-assisted Eingabe übergeben. Er ist event-/show-/ticketbezogen und wird nicht auf Leinwand/Stream gezeigt.
4. Browser öffnet mobile Teilnahmeoberfläche; der Server tauscht den einmaligen Token atomar gegen eine sichere, kurzlebige Audience-Session und einen pseudonymen Participant-Grant aus. Token im Speicher/Logs redigieren, nur Hash speichern, nach Claim aus URL entfernen, keine Werbe-/Dritttracker in Claim-View.
5. Ein Teilnehmer kann abstimmen, Vorschläge einsenden und sein gültiges Stimmrecht sehen. Eine zusätzliche Browser-Instanz ist keine zweite Stimme; dieselbe Ticket-ID kann nur einen Grant haben (DB-Unique-Constraint). Refresh/Reconnect behält die Identität; Gerätewechsel über staff-assisted Widerruf des bisherigen Session-Tokens, kein neuer Grant und keine zweite Stimme. Nie einen Ticketverkauf als Beleg physischer Anwesenheit ohne Check-in behandeln.
6. Ticketstorno/Entzug/Showende widerruft den Grant; Zugriff in anderen Sessions verweigern. Keine permanente Saga-Accountpflicht für Venue-only-Teilnahme; bei einer Sitzung mehrere Personen mit einem Kauf trotzdem einzelne gültige Tickets.

Externe Ticketanbieter nur über serverseitige Adapter; alternativ generiert der Veranstalter pro verifiziertem Einlass eine einmalige Berechtigung. pretix ist Kandidat (Ticket-Geheimnis, Check-in-API, Scanner), kein vorgeschriebener Anbieter. Scanner-/Adapter-Workflow und Lizenz für den tatsächlichen Einsatz erst vor Umsetzung prüfen. Claim darf nicht unbeabsichtigt den Einlass stornieren oder eine zweite Doorkontrolle auslösen.

### 4.3 Twitch-Flow

- Stream zeigt Show-Link/QR, aktuellen öffentlichen Entscheidungsstand und zulässige Optionen. Viewer tritt via Browser (Twitch OAuth) oder explizitem, authentisch empfangenem Chat-Befehl der Show bei. Keine Passwortabfrage in SagaTree.
- Adapter liest Twitch EventSub Chat Message; serverseitig feste broadcaster-ID prüfen. Chat-Nachrichten verwenden stabile Twitch-User-ID, nicht Nickname/Client-Angabe; OAuth-Web und Chat werden auf denselben Grant abgebildet. Bei späterer Twitch-Extension muss Identitätsfreigabe gewährleistet sein; anonyme IDs nur lesend/low-stakes, nicht bindend.
- Vorgeschlagene Eingaben: `!join`, `!change` (Nominierung), `!vote R12 B` (kurze Runde-ID + Option), `!suggest ...` (moderiert), `!status`. Vote-/Chat-Bestätigung ist privat via Web-App oder sparsam im Chat; keine Flut pro Stimmabgabe.
- Optionales Twitch-Channel-Points-Event kann eine unverbindliche Reaktion oder kosmetische Animation auslösen. Keine zusätzlichen bindenden Stimmen, kein AM-Refill, keine bezahlte Priorität und kein Zwang zur Einlösung für Teilnahme. Kostenlose Teilnahme muss gleichwertig bleiben. Reward-Support abhängig von Plattformfunktionen/Channel-Berechtigungen; aktuelle Developer-Regeln vor Implementierung erneut prüfen. Externe Events geben nie direkt Schreibrechte.
- Kontoalter optional als risikobezogenes Signal über Twitch Get Users (created_at); z. B. bei erhöhtem Risiko strengere Prüfung für neue Konten. Kein Beweis, dass jeder Account eine andere natürliche Person ist. Kein Follower-/Sub-Zwang für normales Voting.
- Verbindungs- und Authentifizierungsfehler fail closed für neue Votes; keine Stimme aufgrund eines unbestätigten lokalen Klicks. Zuschauer behalten lesende Teilnahme, wenn möglich.

### 4.4 Hybrid und doppelte Identitäten

Default: abwechselnde Venue-only- und Twitch-only-Entscheidungen plus gemeinsam sichtbare Ergebnisse; venue-only ohne Twitch-Konto bleibt möglich. Gemeinsame Runden als optionales späteres Feature, nur mit vorher veröffentlichter Gewichtung und Quorum je Kohorte.

**Strikter Hybrid:** Für eine gemeinsam bindende Runde muss der Venue-Grant über OAuth mit der gleichen Twitch-Identität verknüpft sein, mit der auch Online abgestimmt werden könnte. Mapping 1:1, Venue-Zuordnung hat Vorrang, dieselbe ID nur in einer Kohorte; widersprüchliche Links verweigern/staff-assisted prüfen. Onsite-Gast ohne Twitch-Konto kann an Venue-only-Runden teilnehmen; niedrigschwellige gemischte Runden ohne diese Verknüpfung sind pro Credential fair, nicht nachweislich pro Mensch, und dürfen nicht als streng dedupliziert beworben werden. Verschiedene Twitch-Konten einer Person bleiben ein Restrisiko. Alternative in einer späteren Studie: gemeinsamer eigenständiger Identitätsprovider.

## 5. Voting, Nominierung und Fairness

- Eine gültige Identität pro Runde = eine bindende Stimme. Bis zum serverseitigen Deadline-Timestamp darf die letzte gültig bestätigte Wahl ersetzt werden, nicht zusätzliche Stimmen erzeugen. Stimmen werden nach Runden-ID und participant_id gespeichert (unique). Chat und App verwenden die gleiche Schreiblogik; clientseitige Uhr oder sichtbarer Chatverlauf entscheiden nicht.
- Nominierungen werden nach eindeutigen berechtigten Unterstützern gewertet, nicht nach Nachrichtenzahl. Max. ein aktiver Vorschlag pro Teilnehmer je Szene, höchstens eine Unterstützung pro Nominierung und Rate-Limits. Vorschlagsprüfung in Sammelphase, für spontanes Change können vordefinierte Kategorien vorab freigegeben werden. Keine Klickgeschwindigkeitsrennen.
- Playtest-Default: 20–30 s vor Ort, 45–60 s bei Twitch plus ermittelte Übertragungsverzögerung; bei Hybrid Deadline so ankündigen, dass beide Zuschauergruppen das volle effektive Fenster haben. Das Voting öffnet nach Public Cue, Host synchronisiert Browser-Countdown, der Stream-Overlay zeigt dieselbe Runde mit Live-Link, kein Ergebnis vor Deadline. Director kann vor Ergebnis einen einmaligen dokumentierten Zeitaufschub für technische Störung wählen; bei wesentlicher Störung abbrechen/neu öffnen, nicht selektiv Stimmen dazuaddieren.
- Quorum: eligible cohort snapshot N zu Beginn aktiv beigetretener, nicht gesperrter Teilnehmer mit serverseitig bestätigter Anwesenheit (z. B. letzte 5 min durch Join/Heartbeat oder zugelassene Chat-Aktivität; rein passives Zuschauen nicht zwangsweise als Teilnahme zählen). Testformel für N > 0: min(N, max(2, ceil(0,10 × N))). Für N=0 Runde nicht öffnen. Mindestzahl für Nominierungsunterstützung kann denselben Quorum-Wert nutzen oder separat vor Show konfiguriert werden. Neue Teilnehmer nach Öffnung dürfen erst an Folgerunde binden; Reconnect gleicher Grant bleibt berechtigt. Keine live geänderte Grundgesamtheit. Quorum ist kein Sicherheitsbeweis; echter Spieltest muss Akzeptanz und Ausfallquote prüfen.
- Entscheidet die einfache Mehrheit/Pluralität der gültigen Stimmen, inkl. „kein Eingriff“. Bei Stimmengleichheit: kein bezahlter Eingriff, alternativ kurze Stichwahl unter gleichauf liegenden Optionen, vorher angekündigt; keine GM-Geheimauswahl. Kein Quorum: kein bindender Eingriff. Keine laufenden Kandidatenergebnisse bis Abschluss im Standard, damit keine Mitläufereffekte/gezielte Endspurtmanipulation; Teilnahmezahl kann aggregiert angezeigt werden.
- Hybrid-Kohorten (gemeinsame strikte Runde): vor Show feste Gewichte, vorgeschlagen 50 % Venue / 50 % Twitch, jeweils normalisierte Anteile gültiger Stimmen. Beispiel: A hat 80 % vor Ort und 40 % online -> 60 % kombiniert. Beide Kohorten erfüllen separat Quorum, sonst kein bindendes gemeinsames Ergebnis; kein spontanes Umgewichten oder Übernehmen durch eine Gruppe. Bei nur einer Kohorte Venue-/Twitch-only-Runde, Gewicht 100 %, vor Öffnung bekannt. Große Twitch-Raids dürfen die Venue-Gruppe nicht rechnerisch überrennen. Kohorten, Quorum, Gewichte und Auswertungsregel vor Teilnahme sichtbar; nach Ende Rohzahlen und Gewichte publizieren (keine Einzelstimmen).
- Gültige organisierte Mehrheiten, unterschiedliche Meinungen und kooperatives Abstimmen sind nicht automatisch Missbrauch. Moderation darf keine Stimmen bloß wegen eines ungeliebten Ergebnisses ausschließen. Nachgewiesene Regelverletzung vor Abschluss quarantänisieren; bei unsicherer Integrität ganze bindende Runde abbrechen. Audit und Korrekturentscheidung begründen.

## 6. Manipulation, Belästigung, Datenschutz und Betrieb

| Risiko | Regel / Gegenmaßnahme | Restrisiko / Test |
| --- | --- | --- |
| Weitergegebener Saal-QR oder kopierter Ticket-Screenshot | Öffentlicher Link kein Stimmrecht, confirmed check-in + einmalige separate Claim-Credential, atomare Einlösung und staff-assisted Rebind | Diebstahl/Weitergabe eines noch nicht beanspruchten Tokens möglich; Einlassprozess und kurze TTL testen |
| Doppelte Browser, Tab, Reconnect, Chat/App | Einheitlicher Participant-Grant, Unique-Constraints, letzte Stimme vor Deadline; sichere Credential-Rotation | Gleichzeitige Claims/Votes und Replay in Lasttest injizieren |
| Bots, Multiaccount, Raids | OAuth/stabile ID, pro Teilnehmer/Route Rate-Limits, risikobezogene Kontoalter-/Challenge-Stufe für auffällige Zugriffe, Moderationsquarantäne; pre-enrol + eingefrorene Eligibility, getrennte Kohorten | Ein Konto ist nicht ein Mensch; vorbereitete Konten nicht vollständig erkennbar. IP-/Geräte-Signale niemals als alleinige Ausschlussregel (Saal-WLAN/NAT, Barrierefreiheit). |
| Pay-to-win, Klickspam | Ein Grant = eine Stimme; keine AM-Erzeugung/extra Stimmen durch Geld/Klicks/Follower; begrenzte Vorschläge; getrennte kosmetische Rewards | Keine Schicksalsmechanik als Monetarisierungsanreiz; Tests mit vielen Redemptions |
| Trolling, Hass, persönliche Angriffe | Sanitizing und serverseitige Längen-/Typ-Grenzen, Mod-Queue, Freigabe veröffentlichter Vorschläge, Wiederholungs-/Zielschutz, Kick/Grant-Revocation; keine unmoderierten Namen auf Bühne/Stream; Einwilligung der betroffenen Spieler | Filter allein unzureichend, menschliches Veto; Live-Schaden begrenzen |
| Fremde Projekte, gefälschte Moderatorrechte | Bounded audience session capability; Host Policy Service + owner-/session-scoped Use Cases; deny by default, Client niemals Rollenquelle; kein normaler Projektmitgliedszugang; separate öffentliche Projektion | IDOR-/cross-owner-/privilege-Tests |
| Replay, doppelte EventSub-Delivery, Rennen | Validierte OAuth-Tokens, bei Webhooks HMAC/raw body, Zeitprüfung, stabile provider event/message ID dedup; idempotente Commands; Transaction + Unique-Keys für Claim/Vote/Reserve/Cancel/Apply | Wiederholungen und verspätete Events, Restart, gleichzeitiger Abschluss |
| Spoiler oder private Playerdaten | Nur explizit öffentliche Query-/WebSocket-Projektionen; geheime Kandidaten nie clientseitig downloaden und verstecken; Moderation Preview ≠ Program | Hidden-info-Tests entsprechend IV-07 |
| Überlastung, Netz-/Twitch-Ausfall | globales Budget/Backpressure, Ratenlimit vor aufwendiger Verarbeitung, begrenzte Queue, aggregierte Broadcasts statt jede Stimme an jeden Client, Snapshots/Resync und Poll-Expiry; Stop-Taste / analoge Fallback-Runde | Stresstests 100/1.000/10.000 Teilnehmer, DDoS/Netzverlust nicht absolut vermeidbar |
| Manipulation durch Operator | Sichtbare Zustände, Rollenverteilung, revisionsfähiges append-only Ereignis-/Korrekturlog, serverseitige Ergebnisberechnung, öffentlich aggregierte Counts; Admin-Override nur Pause/Cancel mit Grund, keine unsichtbare Wahländerung | Privilegierter Host bleibt Vertrauensanker, keine kryptografische Unmanipulierbarkeit behaupten |

Sicherheitsmechaniken dürfen die Show nicht sabotieren. GM und Director können alle Publikumsaktionen mit einem sichtbaren Emergency Stop pausieren. Betroffene Cast-Mitglieder können eine Grenze setzen ohne sie vor Publikum begründen zu müssen. Grenzen (Content, Themen, Figuren, altersgerechter Showrahmen) vor Show definieren. Sicherheit geht vor bindender Wahl; Veto mit öffentlichem neutralem Status statt Details privater Grenzen.

Datensparsamkeit: Ticket-Geheimnis/QR und OAuth-Token nicht in Show-Audit, keine öffentliche Account-/Mail-/Stimmenliste, interne pseudonyme Grant-ID und verschlüsselte notwendige Adapter-Credentials. Keine Werbe-/Tracking-Pflicht für Voting. Zweck, Aufbewahrung, Widerruf, Rechte und Event-/Aufzeichnungsinformation vor Produktion klären; konkrete Rechts-/DSGVO-Prüfung und Veranstaltungsbedingungen vor Launch (kein Rechtsgutachten). Log-Entwurf: operative Identitätszuordnung/Stimmereignisse zeitlich begrenzt (vorgeschlagen 30 Tage nach Show, soweit notwendig und zulässig); aggregierte Ergebnisse/anonymisierte Canon-Ereignisse länger; tatsächliche Fristen und Löschung testen und freigeben. Publikumsbeiträge unter Pseudonym und ausdrücklicher Freigabe für mögliche Show-/Aufzeichnungsnutzung; möglichst keine Veröffentlichung persönlicher Daten. Zuschauerkamera/Audio-Aufzeichnung und Aufnahmeveröffentlichung separat organisieren, nicht durch Voting-Zustimmung ersetzen.

## 7. Software-Architektur (Zielbild, keine Implementierung)

Ein eigener optionaler Host-Domain-Bereich für Audience-Show/Interaktionen unter der bestehenden modularen Monolith-Architektur (endgültige Modul-ID nach Architektur-Review). Aktuelles Repo: React/Vite/TS + Node/Hono, Better Auth, Policy Service, SQLite/WAL. Keine Legacy-Supabase-Rückkehr, kein neuer Pflicht-Microservice. Reine Spielregeln UI-unabhängig im Domain/Rules-Kernel, Infrastruktur-Adapter für Ticket, Twitch, Public Feed, App-Slices für Teilnahme und Director/Moderation. Bestehende Session-/Program-Runtime über öffentliche Module/APIs konsumieren, keine direkten fremden Repository-Imports. Neue Security-Boundary vor Host-Routing prüfen; keine öffentlich freigegebenen Owner-Cookies für Audience. Session Public-ID (SE-...) nur Locator, niemals Auth.

```text
Ticket-/Check-in-Adapter    Twitch OAuth/EventSub/Chat    Analog-Operator
          |                         |                         |
          +----------- Join / Grants / Commands -------------+
                                    |
                            Policy + Validation
                                    |
                   Host Audience-Runtime + durable ledger
                           |                    |
                    Moderator/Director     Public projection (read-only)
                           |                    |
                    GM approves/apply       Web player / OBS / Leinwand
                           |
                   Existing session/world domain public API
                           |
                   Canon event + recap / history
```

Datenobjekte (Vorschlag, alles owner-/session-scoped): ShowSession (mode, config/version, public join locator, state, scene), ParticipantGrant (pseudonymous ID, proof kind/reference hash, cohort, status), JoinClaim (expiry/redeemed/revoked), ProviderIdentityLink (unique session/provider identity, credential linkage), Nomination (category, proposer, context, moderation, supports), VoteRound (options public, eligible snapshot, weights, opens/closes, quorum, status), Ballot (round, participant, option, committed timestamp/version), MomentumLedgerEntry (idempotency key, delta/reservation, reason), AudienceIntervention (cost, target, state, public outcome), ModerationEvent (reason/role), PublicProjection (sequence, whitelist fields), CanonEventLink (authoritative session event id). Keine persistenten Audience-Privilegien einer Saga durch einmaliges Event.

**State machines:**
- Show: draft -> admission_open -> live -> paused -> live -> ended; ended terminal; laufende Runden sauber stornieren/settlen.
- Poll: prepared -> open -> closed -> decided | no_quorum | tied | cancelled; reopen immer neue Runde, kein Umschreiben eines geschlossenen Ergebnisses.
- Intervention: nominated -> moderated/eligible -> selected -> reserved -> applied | rejected | expired | cancelled; nur applied beeinflusst Canon. Exactly-once-Logik über persistente Idempotenz, nicht Behauptung exactly-once Netzdelivery.
- Vorschlag/Canon: submitted -> quarantined/approved -> publicly nominated -> selected -> GM-approved + applied -> linked Canon; fiktive Gerüchte bleiben unbestätigt.

Host-Writes transaktional, monotone Event-Sequenz, Broadcast erst nach Commit; authoritative clock + server deadline, persistente Idempotency Keys/unique scopes, keine optimistic domain mutation bei bindenden Entscheidungen. Normale SQLite/WAL erst messen; bei sehr großen Shows vorab Kapazitätsgrenze anhand Loadtest festlegen, mögliche spätere verteilte Broadcast-/Queue-Schicht erst nach Profiling/ADR. Read-only Clients erhalten aggregierten Snapshot, Folgeevents mit Sequence/Resume; reconnect with backoff and jitter; keine privaten/nicht publizierten Daten im OBS Feed. Stream-Overlay per Browser Source, keine Videoübertragung im Audience-Backend. Adapter isoliert und per Feature Flag deaktivierbar.

## 8. Oberflächen und Ablauf der Produktion

- **Setup (Workstation):** Host/Director konfiguriert Modus, Veranstaltung/Ticketadapter, Twitch-Channel, Cast, Eingriffskatalog, Szenengates, Kohorten, Quorum, Limits, Zeitfenster, Content-Grenzen, Zuschauerlink, Overlay-Test und Probelauf. Preview und Program getrennt.
- **Zuschauer (Journey Join / Live):** Mobile Browser/PWA ohne Installation, Einlass-Claim/Join, Rules/Consent, eindeutige Show-ID, AM-Anzeige, aktuelle Wahl mit max. 3–4 Optionen, Vorschlags-/Challenge-Funktion, sichtbar bindend/gesendet/verbucht, nächster Cue und finale Wirkung. Keine Texteingabe für jede Runde. Low-stimulation screen, gut lesbar, Touch, Screenreader, Keyboard, sichere Reconnect-Ansicht.
- **Director / GM (Performance/Live Workstation):** bestehende Stage bleibt gemountet; ausgewählte Szene und erlaubte Optionen, Moderation, Vote Open/Close, Vorschlag einbringen, validen Eingriff ausführen oder begründet abbrechen, Pause/Stop. 2 Klicks nach Target, 3 von neutralem Kontext; kein Navigationssprung. Klare Stati armed/pending/live/settled/degraded. Top-5 Live-Aktionen Hotkeys/Command Palette. GM verfügt über private Daten, Program übernimmt nur explizite Reveals.
- **Moderation:** separate, begrenzte Queue und Rechte (Approve, redact, reject, quarantine, revoke); nicht automatisch ein GM. Deduplizierte Vorschläge; sichere Texte; keine Besucher müssen Inhalte auf dem öffentlichen Screen moderieren.
- **Player (Live):** Cue zeigt Ziel/Einschränkung, nie auto-control; Opt-out oder alternative plausible Interpretation mit GM; Core-Proben bleiben sichtbar, Auflösung läuft wie bisher.
- **Program/Overlay (read-only Live Overlay):** große Bühne/Stream-Ausgabe: aktueller AM-Stand, ein aktiver Poll, Countdown und bestätigtes Ergebnis, Cue/Canon-Reaktion; keine Browser-Cookies mit Owner-Rechten, keine Moderations- oder GM-Daten. Broadcast Output ist nicht die Uhr für Voting; Browser-Countdown maßgeblich.
- Für analog bzw. Netzverlust: laufende digitale Runde abbrechen/refund, Pause sichtbar; wenn GM/Director möchte, neue separate, vollständig analoge Venue-Runde mit ausschließlich Karten/Handzeichen/Stimmzetteln eröffnen. Nicht rohe analoge und digitale Stimmen ungeprüft addieren. Remote-audience bei Verbindungsverlust keine bindenden Stimmen simulieren. Spiel geht ohne App weiter. Für lokale Events optional vorab lokales WLAN/Host testen; Offline-Client allein darf keine verbindliche Stimme behaupten.

Verbindliche UX-Referenzen: [Conductor Experience Contract](conductor-experience-contract.md) (CE-01–08, CE-10–13, CE-16, CE-20), [Adaptive UI](adaptive-ui-experience-contract.md) (AU-01–10, AU-CONTENT-WIDTH, AU-12–15), [Imagination-First](imagination-first-visualization-contract.md) (IV-02, IV-07, IV-08, IV-15, IV-18). 44×44 px Hauptziele, 320px Breite/enge Content-Pane, Reduced Motion, Fokus, WCAG-AA, sichtbare lokale Bestätigung <=100 ms p95, Pending sofort, keine Dekoration als Vollzug. Private Option nie bloß per CSS verstecken. Reale Menschen/Reaktionen vor Spiel-Overlay. Cyan/Gold-Theme und bestehende Controls beibehalten; keine fremden Designs kopieren.

## 9. Inspiration und technische Wiederverwendung (Recherche 2026-12-19)

| Referenz | Belegt durch verlinkte Projektquelle | Relevanz |
| --- | --- | --- |
| [The Twenty-Sided Tavern](https://thetwentysidedtavern.com/faqs-2) / [Playbill](https://playbill.com/article/how-the-twenty-sided-tavern-lets-audiences-choose-their-own-adventure) | Interaktive D&D-Bühnenshow: Handyentscheidungen, Zurufe; Browser statt Download | Näherliegender Formatreferenzfall, Kombination analog/digital |
| [Gamiotics](https://www.gamiotics.com/about), [Features](https://www.gamiotics.com/) | Browserbasierte Plattform für Narrative, Abstimmung, Minigames und Hybrid; bei Twenty-Sided Tavern benutzt | Fertige kommerzielle Referenz, nicht behauptet Open Source oder kostenfrei; Preis/Vertrags-/API-/Rechteprüfung separat |
| [The Jury Experience](https://thejuryexperience.com/) | Zuschauer bilden Geschworenengruppe und stimmen über Handlung/Urteil ab, bei digitalem Voting QR | Niedrige Einstiegshürde, episodische Entscheidungen |
| [Actual Chaos](https://www.actualchaos.com/) | D&D-Livestream, Channel-Points-Eingriffe | Ressourcengebundener Einfluss; nicht Übernahme fremder Belohnungslogik |
| [Please Don't Kill Us](https://www.patreon.com/cw/pdkushow) | Actual-Play-Livestream mit Einfluss durch Abstimmung | Wiederkehrende Kampagnen, Community |
| [The Alchemyths](https://www.jjsaunders.info/copy-of-the-alchemyths) | Stream-Theater, Voting und Mini-Games, verzweigte Geschichten | Konkrete interaktive, auch vorbereitete Narrative |
| [Crowd Control](https://crowdcontrol.live/) | Stream-Effekte/Ereignisse, externe Interaktionen | Cues/Action-Queue als Produktinspiration; bezahlte Effekte nicht für SagaTree-Voting übernehmen |
| [OpenStreamPoll](https://github.com/yoanbernabeu/OpenStreamPoll), [Docs](https://yoanbernabeu.github.io/OpenStreamPoll/) | MIT laut Repo, self-hostable Live Polls, QR, OBS | Prüfenswert für schnellen Poll-/Overlay-PoC; Symfony/PHP anderer Stack, keine unkritische Codeintegration oder Sicherheitsannahme |
| [Live-Poll](https://github.com/yf19770/Live-Poll) | Repo beschreibt Self-Hosting, QR, Presenter View | Funktionsreferenz/Polling-Kandidat; Lizenz, Wartung, Tests und Security vor Reuse überprüfen |
| [Doot](https://github.com/virgilvox/doot-games) | Repo beschreibt modulare Party-Games, Raumcode/QR, Teams, Watch-along | Party-/Challenge-Patterns; kein Autorisierungsnachweis, Lizenz/Architektur prüfen |
| [pretix](https://github.com/pretix/pretix), [Ticket secrets](https://docs.pretix.eu/guides/ticket-secrets/), [Check-in API](https://docs.pretix.eu/dev/api/resources/checkin.html) | Ticketing/Check-in pro Ticket; API-Adapter möglich | Externen Einlassadapter evaluieren; AGPLv3 + [zusätzliche Bedingungen/Ausnahmen](https://github.com/pretix/pretix/blob/master/LICENSE), API-Version/Lizenz vor tatsächlicher Nutzung prüfen |
| [Streamer.bot](https://docs.streamer.bot/guide/platforms/twitch/), [Commands](https://docs.streamer.bot/guide/core/commands), [OBS](https://docs.streamer.bot/get-started/setup/broadcasters) | Lokales Tool für Chat, Rewards, Commands/Cooldowns, OBS | Show-Prototyp / optionaler Adapter, nicht Autorität für Stimme/Momentum; nicht als Open Source bewertet |
| [OBS Studio Browser Source](https://obsproject.com/kb/browser-source) | Browser-URL als Streaming-Quelle | Eigenen Public Overlay implementieren, keine eigene Broadcast-Engine |
| [Twitch EventSub](https://dev.twitch.tv/docs/eventsub/), [Chat](https://dev.twitch.tv/docs/chat/send-receive-messages), [OAuth/Chat Auth](https://dev.twitch.tv/docs/chat/authenticating), [Get Users](https://dev.twitch.tv/docs/api/reference/users), [Webhook Verification](https://dev.twitch.tv/docs/eventsub/handling-webhook-events), [WebSocket Messages](https://dev.twitch.tv/docs/eventsub/websocket-reference), [Channel Points](https://dev.twitch.tv/docs/eventsub/reference/channel-points) | Offizielle Provider-Events, IDs, Auth, Account-Erstellung, duplizierbare Delivery, Signatur | Offizielle Adapter-Quelle; Scope, Limits und Plattformbedingungen erneut verifizieren vor Entwicklung |

Diese Recherche ist eine Funktions-/Quellenprüfung, kein technisches Reuse-, Code-, Patent-, Lizenz-, Sicherheits- oder Marktvollständigkeits-Audit. Kein Dienst installiert, kein Code importiert, kein kommerzielles Angebot angenommen. Externe Tools nicht als Komponente übernehmen, wenn sie die Autorität über die SagaTree-Regeln oder Stimmrechte unterlaufen. Eigene schlanke Rules-/Identity-/Moderation-/Voting-/Ledger-Engine ist aufgrund bestehender Repo-Schichten vorzuziehen; externe Tools für Standardschnittstellen und PoCs nutzen. Keine Aussage, dass kein vergleichbares vollständiges Produkt existiert.

## 10. Phasen und Freigabe

**P0 – Design/Playtest (kein Code):** Module-Entwurf, Entscheidung zu Budget/Kosten/Cooldown/Quorum und Bestimmung zulässiger Cues. Analog-Probe mit z. B. 4 Spielern/1 GM/1 Director/10–30 Teilnehmern; mehrere Welten und Szenen. Beobachten: tatsächliche Interaktionszahl, Dauer, abgelehnte Eingriffe, unausführbare Optionen, subjektive Unterbrechung, Gleichbehandlung, PC-Autonomie und wiederkehrende Trolling-Muster. GM und Owner geben überarbeitete Regeln frei.

**P1 – lokale Venue-MVP-Engine:** opt-in Session, Browser-Join mit staff-issued Einzel-Grant, sichere Autorisierung, AM, nominieren/voten/cancel/refund/apply, Mod-Queue, Public Presenter/Overlay, Audit, Offline-Fallback. Keine externe Ticketintegration nötig, um grundlegende Spielbarkeit zu testen.

**P2 – Ticket-Adapter & Venue-Pilot:** bestätigter Ticket-Check-in, individuelle Claims, Rebind, Wi-Fi-Last-/Fallbackprobe am Veranstaltungsort; kein eigener Ticketshop.

**P3 – Twitch-MVP:** OAuth + EventSub, Chat/Browser-Parität, sichere dedup und Reconnect, Delay-angepasste Polls, OBS Program-Overlay, live Moderator. Kein zwingender nativer Extension-Review für ersten Web-/Chat-MVP.

**P4 – Hybrid & Skalierung:** wechselnde Kohorten als erste Version, anschließend striktes gemeinsames Voting mit expliziter Identitäts-/Gewichtungspolitik; Last- und Ausfalltests. Separate Event-/Provider-Adapter statt Verzweigung des Regelwerks.

**P5 – Erweiterungen:** Fraktionen, kollaborative Minigames, optionale Twitch-Extension, öffentliche Recap/Chronik-Ansicht; persistent bestätigte Weltbeiträge mit Moderation/Rechten. Ausbau erst nach belastbaren Pilotdaten. Keine Zuschauer-Monetarisierung der Entscheidungsstärke.

### Akzeptanzgates (vorgeschlagen, mit Evidenz statt Versprechen)

| ID | Erwartete Probe |
| --- | --- |
| AL-01 | Normale Core-Session unverändert mit Live-Modul aus; ohne Drive/Gruppen-Momentum kein impliziter Ersatz. Analoger Playtest mit 3 Weltprofilen, PC-Autonomie, keine retroaktiven Würfeländerungen. |
| AL-02 | 100 parallele Claims desselben Venue-Tokens/Tickets -> genau ein Grant; Rebind widerruft alte Credential; unbekannte/abgelaufene/anderem Event zugehörige Tokens abgelehnt. Keine Geheimnisse im Frontend/Logs. |
| AL-03 | 1000 wiederholte Chat/App-Votes derselben Identität -> genau eine gültige Stimme pro Runde; letzte vor Deadline, keine verspätete; Retry/Restart/Out-of-order, provider duplicates getestete Idempotenz. |
| AL-04 | AM stets 0..3, Reservierungen nie negativ, Refill/Scene IDs singleton, Apply/Cancel/Refund genau einmal bei konkurrierenden Commands. Ungültiger Eingriff wirkt nicht in Core/Canon. |
| AL-05 | Hybrid snapshot/weighting reproduzierbar, Quorum fail closed, Gleichstand/„kein Eingriff“ korrekt, Kohortenverknüpfung verhindert Doppelgrant im strikten Modus; normal/offen kommuniziert verbleibendes Multiaccount-Risiko. |
| AL-06 | Kritische Rechte- und Missbrauchsprüfungen: cross-owner, cross-event, audience-to-GM, leaked secrets, forged/expired/replayed webhook, mass submissions, token misuse, content injection/XSS, abuse quarantine, audit. Schwachstellen aller Schweregrade erfassen inkl. Low/Info. |
| AL-07 | Nur freigegebene Inhalte im Program; GM/private Candidate nicht im Audience Wire Payload; Veto/Stop ohne Core-Session-Reset, öffentliche neutrale Anzeige, keine persönliche Begründung erzwungen. |
| AL-08 | Performance-PoC mit 100, dann 1.000 gleichzeitigen Teilnehmern; 10.000 als spätere Belastungsstufe, nicht aktuell zugesagte Kapazität. Pro Stufe Lastprofil, Netzwerk, Host, Rate-Limits, p95/p99, Fehlerquote und verlorene/duplizierte Stimmen veröffentlichen. Ziel p95 lokale ACK <=100 ms; Host acceptance <=500 ms, aggregierte Public-Projektion <=1 s unter freigegebener Last (separate Stream-Latenz). Nie silent lost confirmed ballot. |
| AL-09 | Netzverlust, Provider-Ausfall, Serverrestart, stale public projection, analoger Wechsel und Reconnect sauber; keine nachträgliche Stimme aus abgelaufener Runde, keine Mischung alter Online-/neuer Analog-Runde. Tests für reale Streamverzögerung, MC/Director erkennt geschlossen. |
| AL-10 | Reale Browser-/Phone-/Tablet-/Desktop- und Overlay-Proben nach CE/AU/IV, mindestens 320px, 44px Touch, Keyboard, reduced motion, public-only, klare pending/error/reconnecting states. |
| AL-11 | Mindestens je zwei echte Venue-/Twitch-Proben und ein Hybrid-Pilot vor Produktionsfreigabe; Spieler/GM, Moderation und Operator prüfen Ablauf, Budget, Verständlichkeit, Missbrauch und Abbruch. Zahlen/Schwellen aus Tests anpassen, nicht aus hypothetischem Engagement behaupten. |
| AL-12 | Datenlöschung/Retention, Join- und Aufnahmeinformationen, Anbieter-Verträge/Lizenzen, Plattform-Policy, ggf. PWA/Extension-Zulassung vor Launch überprüft; Profil und öffentliche Aggregation datensparsam. |

Repo-Umsetzung erst über einzeln reviewbare Tickets, Architekturgrenzen, aktuelles Test-/Composition-/ECC-Gate und CI. Dieses Dokument ist kein Ersatz für die in AGENTS.md geforderten Produkt-/Code-/Migration-Reviews.

## 11. Offene Entscheidungen vor Umsetzung

- Welche Eingriffe und Kosten funktionieren tatsächlich für Comedy, ernste Geschichten, Kampf und unterschiedliche Weltprofile? Addieren/ersetzen/entfernen auf Basis P0.
- Wie viel Macht soll eine bindende Wahl vs. kreative Nominierung haben? Welche vorab genehmigten Auto-Cues sind sicher?
- Geeignete lokale vs. online Participation Windows, Mindestquorum, Refill und Cooldowns; wie viele Entscheidungen pro Stunde ohne Ablenkung.
- Default Hybrid-Runden und Gewichte; freiwillige identitätsverknüpfte gemeinsame Abstimmung vs. alternative Provider.
- Welche Ticketanbieter, Venue-Infrastruktur und maximal getestete Teilnehmerzahlen; Modulgrenzen und Kosten.
- Datenschutz, Lizenz, Content- und Aufzeichnungskonzept; Rechte an Zuschauerbeiträgen, Löschung und Audit.
- Rollout-Roadmap/Timing separat durch Owner entscheiden. Kein kurzfristiger Entwicklungsauftrag und keine Änderung bestehender Core-Regeln.
