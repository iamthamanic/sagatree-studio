/**
 * Vivid scene-oriented visual appearance descriptions (DE/EN) for the 5 fixed core
 * abilities and all 75 Archetype abilities (fighter, thinker, healer, rebel, diplomat).
 * Location: src/domains/rules/sagatree/abilities/appearance-archetypes.ts
 */

export interface AbilityAppearancePair {
  readonly de: string;
  readonly en: string;
}

export const ARCHETYPE_ABILITY_APPEARANCES: Readonly<Record<string, AbilityAppearancePair>> =
  Object.freeze({
    // --- 5 Fixed Core Abilities ---
    'core-fighter': {
      de: 'Nach dem Treffer fließt die Bewegung ohne Stocken weiter: Die Waffe schwingt zurück in eine enge Deckung oder drängt den Gegner mit einem kurzen Ausfallschritt aus dem Gleichgewicht.',
      en: 'After landing a strike the motion never stalls: the weapon snaps back into tight guard or a crisp lunge pushes the foe off balance.',
    },
    'core-thinker': {
      de: 'Ein ruhiger Blick tastet Haltung, Nähte und Ausweichwinkel ab. Ein knapper Fingerzeig oder ein markiertes Detail genügt, damit die Gruppe sofort sieht, wo ein Angriff sitzen muss.',
      en: 'A steady gaze reads posture, seams, and retreat angles. One crisp gesture highlights the weak seam so allies instantly know where to press.',
    },
    'core-healer': {
      de: 'Mit sicheren Handgriffen wird die Wunde gereinigt, abgebunden und ruhig stabilisiert. Das Atmen des Verletzten glättet sich merklich, sobald das Feldset wieder geschlossen ist.',
      en: 'Steady hands clean, pack, and bind the wound in calm rhythm. The patient’s breathing levels out the moment the field kit snaps shut.',
    },
    'core-rebel': {
      de: 'Aus dem Augenwinkel wird ein schiefes Brett, ein loses Kabel oder ein schräger Stand genutzt, als wäre die improvisierte Lage exakt so geplant gewesen.',
      en: 'A crooked beam, loose cable, or awkward footing is turned into leverage without missing a beat, making improvisation look rehearsed.',
    },
    'core-diplomat': {
      de: 'Ein kurzer Blickkontakt, ein klares Stichwort im richtigen Augenblick — und zwei Verbündete handeln nahtlos wie eingespielte Partner im selben Takt.',
      en: 'One locked glance and a single cue at the exact second pull two allies into the same clean rhythm.',
    },

    // --- Kämpfer / Fighter (15) ---
    'f-precision': {
      de: 'Die Spitze zielt eine Handbreit unterhalb der Deckung auf eine offene Fuge. Ein trockener, knapper Stich — kein Ausholen, nur reine Treffgenauigkeit.',
      en: 'The tip threads a hand’s width beneath the guard straight into an open seam. One dry, compact thrust with zero wasted wind-up.',
    },
    'f-bodyguard': {
      de: 'Mit einem halben Schritt nach innen schiebt sich Schulter, Schild oder Waffe exakt in die Flugbahn des kommenden Schlages, sodass Funken und Wucht abgeleitet werden.',
      en: 'Half a step inward slips shoulder, shield, or haft directly across the incoming arc, shearing sparks and force away from the ally.',
    },
    'f-manoeuvre': {
      de: 'Staub wirbelt kurz unter dem abrollenden Fuß auf, während die Figur eng an einer Säule oder Deckung vorbeigleitet und sofort eine neue Flanke einnimmt.',
      en: 'Dust puffs beneath a pivoting heel as the fighter skims past cover or a column to claim a fresh flank.',
    },
    'f-sweep': {
      de: 'In einer einzigen tiefen Drehung fegt die Waffe in einem breiten Halbkreis über zwei Positionen hinweg und zwingt beide Gegner gleichzeitig zum Zurückreißen.',
      en: 'One low pivot sweeps the weapon in a wide crescent across two positions, forcing both foes to jerk back at once.',
    },
    'f-pin': {
      de: 'Griff, Schaft oder Knie keilen das Ziel eng an den Boden oder gegen ein Hindernis. Jede Fluchtbewegung erstickt im sofortigen Gegendruck.',
      en: 'Grip, haft, or knee wedges the target tight against ground or wall, choking every scramble under immediate counter-pressure.',
    },
    'f-hold': {
      de: 'Der Stand senkt sich schwer in den Boden, der Schildrand rastet fest ein. Der Hieb des Gegners prallt mit dumpfem Hall ab, ohne dass die Linie auch nur einen Zoll weicht.',
      en: 'Feet lock deep into the floor and the shield rim sets hard. The blow rings dull and heavy without shifting the line an inch.',
    },
    'f-break': {
      de: 'Mit vollem Körpergewicht fährt der Stoß frontal in Schild oder Deckung: Holz und Metall ächzen, Splitter fliegen auseinander, und die gesamte gegnerische Haltung bricht rückwärts auf.',
      en: 'Full body weight drives the blow straight through shield or cover: wood and metal shriek, splinters burst outward, and the foe’s stance collapses backward.',
    },
    'f-disarm': {
      de: 'Eine knappe Hebelbewegung verhakt sich an Parierstange oder Handgelenk. Mit trockenem Klirren wirbelt die gegnerische Waffe aus der Faust über den Boden.',
      en: 'A crisp lever hooks crossguard or wrist, sending the opponent’s weapon clattering across the floor in a bright arc.',
    },
    'f-rally': {
      de: 'Der Kämpfer klopft gegen Brustpanzer oder Schildrand und hält die Linie sichtbar ruhig. Die beiden Gefährten neben ihm ziehen die Schultern hoch und fassen wieder festen Stand.',
      en: 'A sharp strike against chest plate or shield rim breaks the panic; the two allies beside the fighter square their shoulders and lock their footing.',
    },
    'f-arc': {
      de: 'Aus gesenkter Hüfte schnellt ein runder Stoß quer über die gesamte Nahkampffront und reißt nacheinander zwei nahe Gegner mit voller Wucht aus dem Rhythmus.',
      en: 'Driven from dropped hips, a sweeping arc whips across the front and knocks two close foes off rhythm back to back.',
    },
    'f-rescue': {
      de: 'Ein Arm packt den Verbündeten am Riemen oder Harnisch und zieht ihn mit kräftigem Schwung aus der Gefahrenzone direkt in freie Deckung.',
      en: 'One arm catches harness or strap and hauls the ally in a clean swing out of the danger lane straight into open cover.',
    },
    'f-ironwall': {
      de: 'Unterarm, Klinge und Schild verschmelzen zu einer geschlossenen Wand. Selbst ein schwerer Treffer verebbt in einem harten metallischen Knirschen mit kaum mehr als einer Prellung.',
      en: 'Forearm, blade, and shield fold into one tight wall. Even a brutal strike fades into a metallic crunch, leaving barely a bruise.',
    },
    'f-finale': {
      de: 'Stille vor dem Schritt — dann entlädt sich die gesamte Spannung in einem einzigen vernichtenden Hieb, der Luft, Staub und Splitter kegelförmig hinter dem Ziel aufreißt.',
      en: 'A heartbeat of stillness before the step — then every ounce of tension erupts into one crushing blow that drives dust and debris behind the target.',
    },
    'f-cleave': {
      de: 'Zwei knallharte Schläge schneiden diagonal eine Gasse in die geschlossene Reihe. Wo eben noch eine Wand aus Waffen stand, klafft plötzlich eine breite Lücke.',
      en: 'Two brutal diagonal cuts shear an open lane straight through the rank, leaving a gaping breach where a wall of steel stood.',
    },
    'f-lastline': {
      de: 'Die Füße graben Furchen in den Untergrund, während die Figur sich unerschütterlich vor den Verbündeten wirft und den tödlichsten Schlag wie ein Wellenbrecher abfängt.',
      en: 'Boots carve grooves into the ground as the fighter plants squarely in front of an ally, breaking the deadliest blow like a seawall.',
    },

    // --- Denker / Thinker (15) ---
    't-read': {
      de: 'Die Augen springen rasch zwischen Tragegurt, Bodenspur und Gelenkpunkt. Ein leises Nicken markiert die einzige brüchige Stelle, an der der Plan des Gegners reißt.',
      en: 'Eyes flick between strap, scuffed track, and joint line until a slight nod marks the single brittle seam where the foe’s plan gives way.',
    },
    't-plan': {
      de: 'Mit ruhiger Stimme werden zwei Wegmarken und ein Timing benannt. Ein kurzer Blick auf den Grundriss genügt, damit der nächste Schritt sitzt wie auswendig gelernt.',
      en: 'Two landmarks and a timing cue are called out in a calm voice, turning the next maneuver into clockwork.',
    },
    't-appraise': {
      de: 'Die Fingerspitzen fahren prüfend über Gravur, Naht oder Wartungsklappe, während das Auge Gewicht, Alter und Materialspannung sofort abschätzt.',
      en: 'Fingertips trace seam, stamp, or latch while an experienced eye weighs age, load, and structural stress.',
    },
    't-weakness': {
      de: 'Kaum zeigt das Ziel seine Flanke, benennt der Denker laut den genauen Winkel. Beide Verbündeten senken sofort die Waffe auf denselben verwundbaren Punkt.',
      en: 'The instant the target exposes a flank, the thinker calls the exact angle; both allies drop their sights onto the same vulnerable seam.',
    },
    't-workaround': {
      de: 'Statt gegen das Schloss oder die Sperre zu kämpfen, greift ein kurzer Kniff an eine übersehene Lasche oder Nebenleitung — mit einem leisen Klicken öffnet sich der Weg.',
      en: 'Instead of forcing the main lock, a quick touch bypasses an overlooked latch or junction until the barrier clicks open.',
    },
    't-deduce': {
      de: 'Zwei widersprüchliche Spuren werden nebeneinandergehalten, bis das fehlende Detail wie ein eingerastetes Puzzleteil lautlos an seinen Platz fällt.',
      en: 'Two conflicting clues are held side by side until the false theory drops away and the real link snaps cleanly into view.',
    },
    't-counter': {
      de: 'Schon beim ersten Anzeichen des gegnerischen Manövers folgt die präzise Warnung. Der Verbündete weicht eine Sekunde früher aus, als der Angreifer erwartet.',
      en: 'At the first twitch of the enemy’s setup comes a sharp warning; the ally shifts a full beat before the strike lands.',
    },
    't-disrupt': {
      de: 'Ein gezielter Störstoß — Keil, Blendblitz oder Störsignal — trifft genau den Taktgeber der Aktion und bringt den Ablauf des Ziels für einen Atemzug ins Stocken.',
      en: 'A pinpoint interruption — wedge, glare, or interference pulse — hits the exact hinge of the enemy’s move and stalls it for a breath.',
    },
    't-project': {
      de: 'Überflüssige Zwischenschritte werden sauber gestrichen und Werkzeuge Griff an Griff bereitgelegt; die Arbeit fließt sichtbar doppelt so glatt voran.',
      en: 'Dead steps are stripped out and tools lined cleanly by reach; work visibly accelerates into a crisp rhythm.',
    },
    't-readfield': {
      de: 'Ein halber Blick über den Raum zeichnet unsichtbare Schusslinien und tote Winkel in die Luft. Beide Gefährten rücken synchron hinter die günstigste Deckung.',
      en: 'A sweeping glance maps fire lanes and blind spots across the room; both allies slide cleanly into the tightest cover.',
    },
    't-evidence': {
      de: 'Ein Siegelabdruck neben einem Fahrplan, ein Kratzer auf gleicher Höhe mit dem Griff: Die Verbindung zwischen beiden Beweisen springt mit einem Schlag ins Bewusstsein.',
      en: 'A wax smudge beside a timetable, a scratch at handle height — the thread linking both pieces of evidence snaps into sharp relief.',
    },
    't-override': {
      de: 'Ein einziger exakter Eingriff in Hebel, Relais oder Hauptventil legt den Mechanismus mit einem abfallenden Summen schlagartig lahm.',
      en: 'One exact adjustment at lever, relay, or main valve drains the mechanism’s hum until it locks completely still.',
    },
    't-masterplan': {
      de: 'Drei kurze Kommandos greifen wie Zahnräder ineinander: Jeder weiß exakt, wann er deckt, öffnet und vorstößt, bevor der Gegner das Muster begreift.',
      en: 'Three tight cues interlock like gears: every ally knows when to cover, breach, and strike before the opposition grasps the pattern.',
    },
    't-architect': {
      de: 'Was zuvor wie ein auswegloser Knoten wirkte, wird mit wenigen Skizzenstrichen in eine tragbare, verblüffend elegante Lösung zerlegt.',
      en: 'What looked like an impossible knot breaks cleanly under a few crisp marks into a surprisingly elegant solution.',
    },
    't-truth': {
      de: 'Alle losen Fäden laufen zu einem einzigen klaren Bild zusammen: Drei harte, überprüfbare Zusammenhänge liegen offen auf dem Tisch, ohne dass eine Ausrede übrig bleibt.',
      en: 'Every loose thread pulls taut into one sharp picture, laying three verifiable links plainly on the table.',
    },

    // --- Heiler / Healer (15) ---
    'h-care': {
      de: 'Ruhige Finger drücken Kompresse oder Bandage fest auf die blutende Stelle, fixieren sie sauber mit zwei Windungen und holen den Verletzten sicher aus dem Schock.',
      en: 'Calm fingers press pad or bandage firmly over the cut, lock it tight with two crisp wraps, and pull the patient back out of shock.',
    },
    'h-calm': {
      de: 'Die Hand ruht kurz auf dem Unterarm, die Stimme senkt sich spürbar. Das rasende Zittern ebbt ab, und der Blick des Gefährten fokussiert sich wieder klar.',
      en: 'A steady hand rests on the forearm and the voice drops low. Shaking shoulders settle and scattered eyes lock back into focus.',
    },
    'h-guard': {
      de: 'Zwischen Angriff und Verletztem geschoben, reißt der Heiler den Gefährten halb zur Seite und lenkt die schlimmste Wucht auf Ärmel oder eigene Deckung ab.',
      en: 'Sliding beside the patient, the healer angles shoulder and sleeve across the hit, pulling the worst of the impact safely wide.',
    },
    'h-treatment': {
      de: 'Sorgfältig gelegte Klammern, kühlende Tinktur oder frischer Bioverband schließen die tiefe Wunde spürbar; Farbe kehrt langsam in das blasse Gesicht zurück.',
      en: 'Careful clamps, cooling salve, or sealed biopatch close the deep cut while color creeps slowly back into pale cheeks.',
    },
    'h-clear': {
      de: 'Ein fester Druckpunkt, klares Licht vor den Augen und eine ruhige Atemvorgabe holen den benommenen Gefährten aus dem Nebel zurück in den Moment.',
      en: 'A steady pressure point, a focused beam, and paced breathing drag the dazed ally cleanly out of the fog.',
    },
    'h-extract': {
      de: 'Tiefe Knie, Griff unter Schulter und Gurt — mit sicherer Körperspannung wird die verletzte Person flüssig aus der Feuerlinie in ruhigeren Raum gezogen.',
      en: 'Low knees and a secure grip beneath shoulder and belt glide the injured ally smoothly out of the line of fire.',
    },
    'h-triage': {
      de: 'Ohne einen Handgriff zu verschenken, werden zwei Verletzte nacheinander stabilisiert: zuerst Druckverband, dann kurzer Pulsblick, dann weiter zum Nächsten.',
      en: 'Not a single motion is wasted as two patients are stabilized back to back: pressure wrap, pulse check, pivot to the next.',
    },
    'h-rest': {
      de: 'Wärme, klar dosierte Pause und sorgsame Nachsorge werden sauber eingeteilt, sodass die nächste Ruhephase sichtbar tiefer und erholsamer wirkt.',
      en: 'Warmth, pacing, and careful aftercare are laid out so the next full rest mends noticeably deeper.',
    },
    'h-recovery': {
      de: 'Eine knappe Berührung und eine feste, geerdete Stimme durchschneiden Panik und Schwindel gleichermaßen; der Gefährte atmet tief durch und steht wieder gerade.',
      en: 'One grounded touch and a clear voice cut cleanly through panic and vertigo alike until the ally stands steady again.',
    },
    'h-surgery': {
      de: 'Jeder Griff sitzt chirurgisch ruhig trotz des Lärms rundherum. Blutungen stoppen, Gewebe hält sicher, und selbst schwere Treffer werden wieder tragfähig versorgt.',
      en: 'Every gesture stays surgically steady amid surrounding chaos, halting bleeding and securing even severe wounds.',
    },
    'h-aidgroup': {
      de: 'Zwischen drei Positionen kreist die Versorgung in schnellen, ruhigen Bögen — Verband, Injektor, kurzer Check — bis alle drei wieder sicher stehen.',
      en: 'Care moves between three allies in calm, efficient arcs — wrap, injector, pulse check — until all three hold their footing.',
    },
    'h-exposure': {
      de: 'Ein schneller Blick auf Staub, Dampf oder Symptom reicht: Der Heiler warnt beide Gefährten knapp, wie sie sich abschirmen und flach atmen müssen.',
      en: 'One glance at haze, residue, or symptom triggers a brisk warning so both allies shield face and lungs against the threat.',
    },
    'h-life': {
      de: 'Alle Aufmerksamkeit verdichtet sich auf den letzten Herzschlag zwischen Leben und Kollaps. Die Hände arbeiten fieberhaft präzise, bis der Atem wieder tief und kräftig einsetzt.',
      en: 'All focus narrows onto the razor edge between life and collapse. Hands work with desperate precision until breath surges deep again.',
    },
    'h-restorative': {
      de: 'Aus dem Chaos formt sich ein provisorischer Ruhepunkt: Beide Verletzten werden nacheinander professionell gebunden, gewärmt und zurück ins Gefecht geholt.',
      en: 'A pocket of calm forms in the chaos as both injured allies are bound, warmed, and brought back into fighting shape.',
    },
    'h-recovergroup': {
      de: 'Ein ruhiger Ruf trägt über den Raum und holt gleich drei wankende Gefährten aus Schock und Angst zurück in eine geschlossene, klare Haltung.',
      en: 'One steady call carries across the room, pulling three faltering allies out of shock and dread back into a sharp stance.',
    },

    // --- Rebell / Rebel (15) ---
    'r-ambush': {
      de: 'Aus dem Schattenwinkel schnellt die Klinge auf kürzester Bahn hervor — kaum ein Flackern, bevor der präzise Treffer in der offenen Flanke sitzt.',
      en: 'From a dead angle the blade darts out along the shortest line — barely a flicker before striking straight into the exposed flank.',
    },
    'r-hide': {
      de: 'Die Schultern schrumpfen in die Linie von Wand und Schatten, jeder Schritt rollt lautlos über die Außenkante des Fußes ab.',
      en: 'Shoulders fold neatly along wall and shadow while every footstep rolls silently across the outer edge of the boot.',
    },
    'r-free': {
      de: 'Ein Federtritt gegen Kiste oder Geländer katapultiert die Figur spielend über kniehohe Hindernisse direkt aus der engen Ecke.',
      en: 'A spring step off crate or rail vaults the rebel cleanly over low obstacles straight out of the corner.',
    },
    'r-feint': {
      de: 'Eine halbe Drehung reißt den Blick des Gegners auf eine leere Handbewegung; für einen kostbaren Augenblick starrt er ins Falsche.',
      en: 'Half a twist drags the target’s gaze toward an empty flicker, freezing them on the wrong angle for a vital beat.',
    },
    'r-tools': {
      de: 'Mit zwei feinen Werkzeugspitzen oder einem gebogenen Draht ertasten die Finger das innere Klacken des Riegels, bis er fast geräuschlos nachgibt.',
      en: 'Two slim picks or a bent wire feel out the inner tongue of the latch until it yields with a whisper-soft click.',
    },
    'r-slip': {
      de: 'Im Moment des Zupackens tauchen Ellbogen und Schulter glatt durch die Lücke der Griffhand hindurch, als hätte der Rebell kein Gewicht.',
      en: 'Just as fingers close, elbow and shoulder slide clean through the gap as though the rebel weighed nothing.',
    },
    'r-killzone': {
      de: 'Ein leiser Atemzug in der toten Zone, dann trifft ein rasender, tief gezielter Stich exakt zwischen zwei Rippenbögen oder Panzerplatten.',
      en: 'One quiet breath in the blind spot precedes a blistering precision strike driven straight between plates.',
    },
    'r-misdirect': {
      de: 'Ein absichtlich gedrückter Abdruck, ein geknickter Zweig oder ein verschobener Marker lenkt jeden Verfolger sauber auf den falschen Korridor.',
      en: 'A deliberate boot print, snapped twig, or shifted marker peels pursuers neatly down the wrong corridor.',
    },
    'r-escape': {
      de: 'Mit einer fließenden Rolle über die Brüstung und einem Sprint dicht am Boden verschwindet die Silhouette zwischen den Hindernissen.',
      en: 'A fluid roll over the ledge flows straight into a low sprint that vanishes behind the clutter.',
    },
    'r-dual': {
      de: 'Zwei blitzartige Schattenstiche huschen fast gleichzeitig links und rechts an den Flanken vorbei, bevor die Getroffenen sich auch nur umdrehen können.',
      en: 'Two razor-fast strikes dart past left and right flanks nearly at once before either target can turn.',
    },
    'r-smoke': {
      de: 'Mit einem kurzen Handzeichen tauchen beide Figuren tief ab und wechseln lautlos von Deckung zu Deckung, fast unsichtbar im Halbdunkel.',
      en: 'At one low hand sign both allies drop deep and slip from shadow to shadow, nearly lost in the dim.',
    },
    'r-divert': {
      de: 'Ein geworfenes Steinchen, ein aufblitzender Spiegel oder ein falsches Echo zieht gleich zwei Blicke weg von der eigentlichen Lücke.',
      en: 'A tossed pebble, flashed mirror, or false echo peels two pairs of eyes away from the true opening.',
    },
    'r-finisher': {
      de: 'Die Figur taucht tief unter dem erwarteten Schlag durch, richtet sich federnd hinter dem Gegner auf und setzt den einen perfekten, gnadenlosen Stich.',
      en: 'Ducking clean beneath the expected swing, the rebel springs up behind the foe to deliver one surgical finisher.',
    },
    'r-ghost': {
      de: 'Wände, Geländer und Kanten wirken plötzlich wie Stufen: Mit schier unglaublicher Leichtigkeit überquert der Rebell die gesamte Szene in wenigen Atemzügen.',
      en: 'Walls, rails, and ledges turn into effortless stairs as the rebel ghosts across the entire scene in seconds.',
    },
    'r-infiltrate': {
      de: 'Drei Silhouetten gleiten hintereinander wie Schatten durch dieselbe Lücke — kein Klirren, kein hastiger Schritt, nur perfekte lautlose Abstimmung.',
      en: 'Three silhouettes thread the same gap in silent file — no clink, no rushed heel, pure hushed coordination.',
    },

    // --- Diplomat (15) ---
    'd-reassure': {
      de: 'Ein offener, ruhiger Blick und ein kurzes, warmes Wort reichen: Die verkrampfte Hand des Gefährten entspannt sich spürbar um den Griff.',
      en: 'An open gaze and a steady word unlock a cramped grip, pulling warmth back into a shaken ally’s stance.',
    },
    'd-presence': {
      de: 'Der Diplomat tritt gerade aufgerichtet ins Licht, lässt eine halbe Sekunde Stille wirken und spricht erst, als alle Blicke im Raum bei ihm liegen.',
      en: 'Stepping squarely into the light, the diplomat lets half a beat of silence settle until every eye in the room turns.',
    },
    'd-order': {
      de: 'Ein knapper Zuruf nennt Ziel und Lücke beim Namen; der Verbündete nimmt den Hinweis im Lauf auf und richtet den nächsten Treffer sofort danach aus.',
      en: 'A crisp callout names target and gap mid-stride; the ally catches the cue and snaps the next strike straight into it.',
    },
    'd-distract': {
      de: 'Ein scharfer Einwurf oder unerwarteter Satz reißt das Ziel aus seiner Deckung — sein Kopf schnellt irritiert herum, die Konzentration platzt.',
      en: 'A cutting remark or jarring interruption yanks the target’s focus wide, breaking concentration in a single blink.',
    },
    'd-mediate': {
      de: 'Die Hände öffnen sich ruhig auf Brusthöhe, beide Seiten werden gehört und in einem nüchternen Satz zusammengefasst, sodass die scharfe Spannung sichtbar sinkt.',
      en: 'Open palms rise calmly at chest height, reframing both sides in one fair sentence until the brittle edge drops from the room.',
    },
    'd-team': {
      de: 'Mit einem klaren Zeichen teilt der Diplomat das Zielfeld in zwei Hälften: Beide Verbündeten setzen im selben Augenblick koordiniert nach.',
      en: 'One clear hand signal splits the angle cleanly between two allies, sending both surging forward on the same count.',
    },
    'd-threat': {
      de: 'Die Stimme fällt tief und schneidend ruhig ab. Kein Schreien — nur eine eiskalte Warnung, die den Gegner unwillkürlich zurückzucken lässt.',
      en: 'The voice drops low and razor-calm — no shouting, just a cold warning that makes the foe flinch back half a step.',
    },
    'd-contact': {
      de: 'Ein kurzes Zeichen, ein vertrautes Codewort oder ein ruhiges Gespräch am Rande öffnet eine Tür, die Fremden den ganzen Abend verschlossen geblieben wäre.',
      en: 'A quiet sign, familiar passphrase, or brief aside opens a door that would have stayed bolted to outsiders.',
    },
    'd-steadfast': {
      de: 'Die Stimme legt sich fest über den Lärm des Raumes und erinnert beide Gefährten an ihren Grund hier zu stehen; die Furcht verliert sichtbar ihren Halt.',
      en: 'A firm voice cuts over the din to anchor two shaken allies to why they stand here; fear loosens its grip at once.',
    },
    'd-coordinate': {
      de: 'Drei Blicke, drei kurze Bestätigungen: Innerhalb von Sekunden greifen Ablenkung, Zugang und Zugriff als eine einzige geschlossene Bewegung ineinander.',
      en: 'Three nods lock in unison: distraction, entry, and follow-through fuse into one seamless three-person move.',
    },
    'd-cease': {
      de: 'Ein einziger gehobener Arm stoppt die Bewegung mitten im Atemzug. In der plötzlich geladenen Stille tritt die Gegenseite einen Schritt zurück und nennt ihren Preis.',
      en: 'One raised palm freezes momentum mid-breath; in the sudden charged hush the opposing side steps back to name its terms.',
    },
    'd-awe': {
      de: 'Mit unerschütterlicher Haltung und schneidender Klarheit füllt die Ansprache den ganzen Raum, bis gleich zwei Gegner zögernd ihre Waffen senken.',
      en: 'Commanding posture and incisive clarity fill the entire room until two foes hesitate and dip their guard.',
    },
    'd-inspire': {
      de: 'Alle Augen heben sich im selben Moment: Die Rede zündet nicht Lautstärke, sondern pure Entschlossenheit, mit der drei Gefährten gleichzeitig nach vorn brechen.',
      en: 'Every chin lifts together as crisp resolve—never empty noise—drives three allies forward in a single cresting wave.',
    },
    'd-consensus': {
      de: 'Komplexe Interessen werden sauber auf einen gemeinsamen Nenner geführt, bis misstrauische Parteien spürbar einlenken und den Fortschritt tragen.',
      en: 'Knotted demands align around one workable common ground until wary factions visibly nod and push the accord forward.',
    },
    'd-resolve': {
      de: 'Wie ein fester Anker hält der Diplomat die Gruppe zusammen: Drei erschöpfte oder erschreckte Gesichter straffen sich erneut zu einer geschlossenen Reihe.',
      en: 'Like an anchor in heavy surf, the diplomat steadies the party until three rattled faces harden back into a united front.',
    },
  });
