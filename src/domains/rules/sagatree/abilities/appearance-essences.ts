/**
 * Vivid scene-oriented visual appearance descriptions (DE/EN) for all 75 Essence abilities
 * (physical, mental, spiritual, bound, technological).
 * Location: src/domains/rules/sagatree/abilities/appearance-essences.ts
 */
import type { AbilityAppearancePair } from './appearance-archetypes.ts';

export const ESSENCE_ABILITY_APPEARANCES: Readonly<Record<string, AbilityAppearancePair>> =
  Object.freeze({
    // --- Körperlich / Physical (15) ---
    'p-impact': {
      de: 'Muskeln und Sehnen spannen sich ruckartig, dann explodiert der Treffer mit spürbarer Druckwelle in den Gegner und lässt Staub vom Boden auffliegen.',
      en: 'Tendons snap taut and release a concentrated shock of raw force that kicks dust across the floor behind the target.',
    },
    'p-balance': {
      de: 'Das Körpergewicht sinkt tief über den Schwerpunkt, während Zehen und Ballen selbst auf schmalem Sims oder rutschigem Schotter sicheren Halt finden.',
      en: 'Weight drops low over center as boots lock onto narrow ledges or loose gravel with effortless poise.',
    },
    'p-burstmove': {
      de: 'Ein kräftiger Abstoß treibt die Figur mit langen, explosiven Schritten über die gesamte Bahn, während Wind und aufgewirbelter Staub kurz zurückbleiben.',
      en: 'A coiled launch drives long, explosive strides across the ground, leaving a brief wake of air and grit behind.',
    },
    'p-shell': {
      de: 'Kurz vor dem Aufprall ziehen sich Muskeln und Haltung dicht zusammen; der Schlag prallt dumpf und spürbar abgestumpft ab, als träfe er gepacktes Leder.',
      en: 'Just before impact muscles coil tight; the blow rebounds with a dull thud as if striking cured armor.',
    },
    'p-grip': {
      de: 'Wie eiserne Zangen schließen sich Hände und Arme um Gliedmaßen oder Rüstung. Jeder Befreiungsversuch läuft gegen unnachgiebige Körperkraft.',
      en: 'Hands lock around limb or harness like iron clamps, stalling every yank against unyielding strength.',
    },
    'p-shock': {
      de: 'Faust, Schulter oder Waffe schmettern mit dumpfem Grollen gegen den Gegner: Eine sichtbare Erschütterung fegt über Bodenfugen und drückt das Ziel nach hinten.',
      en: 'Fist, shoulder, or haft slams home with a heavy boom, sending a tremor across the flagstones that staggers the target back.',
    },
    'p-renew': {
      de: 'Ein tiefer, kontrollierter Atemzug lässt Adern und Brustkorb kurz straffen; feine Schnitte schließen sich sichtbar rascher und der Puls beruhigt sich.',
      en: 'A deep, steady inhale steadies chest and pulse as shallow cuts visibly pull closed faster than normal.',
    },
    'p-bound': {
      de: 'Aus tiefer Hocke katapultiert sich der Körper mühelos über Hindernisse hinweg und landet federnd weich auf dem gewählten Zielpunkt.',
      en: 'From a coiled crouch the body vaults effortlessly clear of obstacles and touches down light on the target spot.',
    },
    'p-quake': {
      de: 'Ein wuchtiger Tritt oder Aufschlag reißt eine breite Druckwelle quer durch den Boden, die gleich zwei nahe Gegner aus dem Stand taumeln lässt.',
      en: 'A crushing stomp or strike sends a broad wave surging through the floor, pitching two nearby foes off balance.',
    },
    'p-smash': {
      de: 'Der gesamte Körper wird zum Rammbock: Ein gewaltiger, knirschender Volltreffer schleudert Späne, Funken oder Steinbrocken quer durch den Raum.',
      en: 'The entire frame becomes a battering ram, slamming home in a thunderous strike that blasts sparks or splinters outward.',
    },
    'p-resil': {
      de: 'Der Blick zuckt kaum, während selbst ein schwerer Hieb auf Schulter oder Rippen trifft und wirkungslos an übermenschlich gestählter Spannung verpufft.',
      en: 'Eyes barely blink as a punishing blow crashes into shoulder or ribs and dissipates against steel-hard resilience.',
    },
    'p-pass': {
      de: 'In flüssigen Sätzen überquert der Körper Abstände, Treppen und niedrige Deckungen so mühelos, dass Verfolger nur noch die Rückseite sehen.',
      en: 'Fluid bounds eat up distance, stairs, and low cover so effortlessly that pursuers only catch a flash of heels.',
    },
    'p-titan': {
      de: 'Ein kurzer, tiefer Aufschrei — dann kracht ein Schlag von monumentaler Wucht nieder, der den Boden unter beiden Füßen erbeben lässt.',
      en: 'One low breath breaks into a monumental strike that cracks the air and shudders the ground underfoot.',
    },
    'p-renewmax': {
      de: 'Körpertemperatur und Herzschlag schießen kurz hoch, bevor die erschöpfte Haltung sich dramatisch aufrichtet und tiefe Verletzungen wieder haltbar zusammenziehen.',
      en: 'Heat and pulse surge briefly before slumped posture snaps upright and deep wounds pull fiercely shut.',
    },
    'p-anchor': {
      de: 'Die Füße stehen wie eingemauert. Selbst der härteste Volltreffer prallt an der unerschütterlichen Masse ab, ohne die Position auch nur handbreit zu verschieben.',
      en: 'Feet stand bolted into the earth; even a devastating hit breaks harmlessly against immovable mass.',
    },

    // --- Mental (15) ---
    'm-focus': {
      de: 'Die Pupillen verengen sich leicht, der Lärm der Umgebung rückt gefühlt nach hinten, und selbst das winzigste Detail im Raum tritt gestochen scharf hervor.',
      en: 'Pupils narrow, background noise seems to fall away, and the tiniest detail snaps into razor-sharp relief.',
    },
    'm-pulse': {
      de: 'Ein kurzes Flimmern in den Augen genügt: Ein unsichtbarer Nadelstich trifft die Stirn des Ziels, sodass es zusammenzuckt und mit verzerrter Miene blinzelt.',
      en: 'One silent flicker in the gaze drives an invisible needle straight between the target’s eyes, making them recoil sharply.',
    },
    'm-shield': {
      de: 'Die Atmung glättet sich zu einem kühlen Takt. Jeder Versuch, in die Gedanken zu greifen, gleitet an einer glasklaren inneren Ruhe ab.',
      en: 'Breathing settles into an icy cadence as invasive pressure slides off a clear, glass-smooth focus.',
    },
    'm-fear': {
      de: 'Ein kalter Hauch streicht durch die Wahrnehmung des Gegners: Seine Augen weiten sich vor einem flüchtigen Schreckbild, die Hände zucken aus der Deckung.',
      en: 'A cold phantom flickers across the target’s mind; eyes widen and hands jerk reflexively out of guard.',
    },
    'm-echo': {
      de: 'Ein kaum spürbares Summen verbindet die Aufmerksamkeit zweier Gefährten, die gleichzeitig denselben Schatten im Augenwinkel erfassen.',
      en: 'A hushed resonance links two allies’ focus, snapping both heads toward the exact same threat at once.',
    },
    'm-illusion': {
      de: 'Luft oder Stille verziehen sich für einen Augenblick zu einem täuschend echten Trugbild oder falschen Schrittgeräusch, das den Blick des Ziels sofort einfängt.',
      en: 'Air or silence bends for a heartbeat into a lifelike phantom image or false footstep that steals the target’s gaze.',
    },
    'm-lance': {
      de: 'Ein schmaler, gnadenlos gebündelter Gedankenspeer bohrt sich schlagartig in das Bewusstsein des Ziels und zwingt es mit weißglühendem Druck auf ein Knie.',
      en: 'A narrow, white-hot spike of sheer focus spears into the target’s mind, buckling them briefly to one knee.',
    },
    'm-scan': {
      de: 'Der Blick hält die Augen des Gegenübers einen Moment länger fest; feinste Mikroregungen und ein dumpfes Echo verraten Angst, Gier oder feindselige Absicht.',
      en: 'The gaze holds a beat longer than expected, catching raw emotion and immediate intent like ripples beneath glass.',
    },
    'm-dampen': {
      de: 'Wie unter einer schweren Decke aus Watte versackt die Wahrnehmung zweier Gegner — Stimmen hallen verzögert nach, Reaktionen reißen ab.',
      en: 'Perception turns muffled as if wrapped in heavy wool; two foes blink sluggishly as cues drift out of sync.',
    },
    'm-wave': {
      de: 'Aus gesammelter Konzentration schwappt eine breite psionische Druckwelle nach vorn und lässt gleich zwei Ziele mit zusammengebissenen Zähnen zurücktaumeln.',
      en: 'Gathered focus breaks outward in a broad psychic surge that drives two targets stumbling backward with clenched jaws.',
    },
    'm-clear': {
      de: 'Ein klarer, kühler Impuls wäscht Panik und Benommenheit aus zwei angespannten Köpfen, bis beide Augenpaare wieder hell und gesammelt blicken.',
      en: 'One crisp mental wash clears panic and static from two rattled minds until both pairs of eyes burn sharp again.',
    },
    'm-veil': {
      de: 'Das ausgewählte Geräusch oder kleine Detail gleitet glatt am Bewusstsein des Ziels vorbei — es blickt direkt darüber hinweg, ohne etwas zu bemerken.',
      en: 'The chosen sound or detail slips smoothly past the target’s notice; their gaze glides right over it.',
    },
    'm-shatter': {
      de: 'Die Luft wirkt einen Moment statisch geladen — dann reißt eine gewaltige mentale Entladung die gesamte Konzentration des Ziels in Stücke.',
      en: 'Air goes eerily static for a fraction of a second before a shattering mental discharge blasts the target’s focus apart.',
    },
    'm-circle': {
      de: 'Drei Gefährten tauschen kaum ein Wort, und dennoch greifen Blicke, Deckung und Timing mit gespenstischer Präzision wie ein gemeinsamer Verstand.',
      en: 'Three allies exchange barely a word yet interlock sightlines, cover, and timing like a single shared mind.',
    },
    'm-fearmass': {
      de: 'Eine Welle eiskalter Beklemmung rollt durch den Raum und lässt bis zu drei Gegner synchron zurückweichen, als hätte ein Albtraum Gestalt angenommen.',
      en: 'A tide of dread rolls through the chamber, forcing up to three foes to recoil simultaneously as though a nightmare stepped near.',
    },

    // --- Spirituell / Spiritual (15) ---
    's-animal': {
      de: 'Schatten verdichten sich zu einer schemenhaften Tiergestalt, die mit leuchtendem Blick nach vorn schnellt und im Aufprall als kalter Nebel verweht.',
      en: 'Shadows condense into a spectral beast that lunges forward with pale eyes before dissolving into cold mist on impact.',
    },
    's-scout': {
      de: 'Ein durchscheinender Bote aus Rauch oder Licht gleitet lautlos über den Boden und verharrt schimmernd an einer versteckten Spur oder Lücke.',
      en: 'A translucent messenger of mist or soft light drifts silently across the room, pausing above an overlooked track or gap.',
    },
    's-blessing': {
      de: 'Ein warmes, kaum sichtbares Flimmern legt sich um Stirn und Schultern des Gefährten, wie ein leises Flüstern, das bösen Einfluss abhält.',
      en: 'A faint, warm shimmer settles over brow and shoulders like a quiet ward turning hostile whispers aside.',
    },
    's-companion': {
      de: 'Aus kalter Luft und Funken webt sich ein leuchtender Geisterbegleiter an deiner Seite, der geduldig auf deinen Befehl lauert und beim Angriff aufblitzt.',
      en: 'Cold air and embers knit into a luminous spirit companion beside you, coiled and watching until you command it to strike.',
    },
    's-ward': {
      de: 'Im Augenblick des Treffers blitzt ein durchscheinendes Geisterzeichen vor dem Verbündeten auf und schluckt die Wucht in einem leisen, gläsernen Hall.',
      en: 'At the instant of impact a ghostly sigil flashes before the ally, swallowing the strike’s sting in a glassy ring.',
    },
    's-step': {
      de: 'Die Silhouette zerfasert zu dunklem Rauch oder kaltem Sternenstaub und sammelt sich einen Wimpernschlag später lautlos an der neuen Position wieder.',
      en: 'The silhouette unravels into dark smoke or pale dust and snaps silently back together at the visible destination.',
    },
    's-pack': {
      de: 'Gleich zwei geisterhafte Schattenformen lösen sich aus dem Boden, umkreisen dich knisternd und stürzen auf dein Handzeichen in entgegengesetzte Richtungen los.',
      en: 'Two spectral shapes rise from the floor in circling wisps, darting apart toward twin targets at the flick of your hand.',
    },
    's-veil': {
      de: 'Feine Nebelfäden legen sich eng um Umriss und Schritte, verwischen Konturen im Halblicht und dämpfen das Rascheln von Stoff und Leder.',
      en: 'Thin wisps of shadow hug silhouette and stride, blurring edges in dim light and hushed movement.',
    },
    's-restore': {
      de: 'Klares, ruhiges Licht strömt über die Verletzung und füllt die ausgezehrten Züge mit spürbarer Wärme, bis der Atem wieder ruhig und tief geht.',
      en: 'Clear, gentle light pours across the wound, drawing color and quiet warmth back into pale, strained features.',
    },
    's-door': {
      de: 'Ein schmaler Riss aus Schatten und feinem Glimmen öffnet sich genau lange genug für einen Schritt und schließt sich hinter dir mit einem hohlen Zug.',
      en: 'A narrow rift of shadow and pale shimmer parts just long enough for one stride, sealing shut behind you in a hollow pull.',
    },
    's-circle': {
      de: 'Mehrere leuchtende Geisterspuren drehen sich blitzschnell um den bedrohten Verbündeten und fangen selbst gewaltige Schläge wie ein schimmerndes Netz ab.',
      en: 'Spinning arcs of spectral light weave tightly around the ally, catching heavy blows inside a radiant net.',
    },
    's-banish': {
      de: 'Ein schneidendes Bannzeichen flammt vor bis zu zwei Gegnern auf und treibt ihren Fokus mit einem hallenden Glockenton kurz auseinander.',
      en: 'A sharp warding sigil flares before up to two foes, scattering their concentration with a resonant chime.',
    },
    's-legend': {
      de: 'Ein ehrfurchtgebietender uralter Geist erhebt sich über deine Schulter, die Luft wird eiskalt — ein einziger Fingerzeig lässt seine volle Gewalt niedersausen.',
      en: 'An ancient, towering spirit unfolds behind your shoulder in a rush of cold air; one pointed command brings its full wrath crashing down.',
    },
    's-storm': {
      de: 'Ein Wirbel aus Schemen, Funken und peitschender Luft jagt in einem weiten Kreis durch bis zu vier Gegner und hinterlässt flackernde Stille.',
      en: 'A cyclone of phantoms, embers, and whipping air tears through up to four foes before fading into crackling stillness.',
    },
    's-cleansing': {
      de: 'Eine helle, ruhige Welle fegt von deiner Hand aus durch die Gruppe und löst kalte Furcht sowie geistige Erstarrung wie Morgennebel auf.',
      en: 'A calm bright wave sweeps outward from your palm, burning cold dread and numbness away like morning fog.',
    },

    // --- Gebunden / Bound (15) ---
    'b-strike': {
      de: 'Das gebundene Zeichen oder Artefakt glüht kurz warm auf, zieht einen scharfen Faden aus Energie zur Hand und entlädt sich wuchtig im Einschlag.',
      en: 'The bound mark or relic warms brightly, pulling a taut filament into your grip before erupting in a sharp kinetic strike.',
    },
    'b-link': {
      de: 'Für einen kurzen Atemzug zuckt ein Echo über die Bindungsschnur und trägt das nächste sichtbare Detail wie ein klares Flüstern direkt zurück.',
      en: 'A quick pulse travels along the bond tether, returning one immediate sensory detail like a crisp whisper.',
    },
    'b-guard': {
      de: 'Die Bindung spannt sich straff zwischen Artefakt und Verbündetem; beim Treffer leuchtet ein schmales Band auf und fängt den ersten Schlag spürbar ab.',
      en: 'The bond snaps taut between relic and ally, flaring briefly as a slender barrier absorbs the sting of the hit.',
    },
    'b-companion': {
      de: 'Direkt aus der Bindungsquelle schält sich ein geformter Begleiter — treu, klar umrissen und auf dein Handzeichen sofort einsatzbereit.',
      en: 'A sharply etched companion materializes straight from the bound source, poised on your mark until commanded.',
    },
    'b-bind': {
      de: 'Leuchtende Fesselfäden schießen aus dem Boden oder aus dem Fokus, schlingen sich eng um die Beine des Ziels und zerren es mit straffem Zug fest.',
      en: 'Luminous tether lines snap outward from ground or focus, coiling tight around the target’s stance and pinning them fast.',
    },
    'b-return': {
      de: 'Ein kräftiger Zug am unsichtbaren Ankerband reißt dich blitzartig auf ein freies Feld nahe deiner gebundenen Quelle zurück.',
      en: 'A crisp tug along the unseen anchor tether whips you sideways onto a clear square beside your bound source.',
    },
    'b-sharedshield': {
      de: 'Über beide Positionen spannt sich ein geschwungenes Band aus Runenlicht oder Kraftfäden, das den härtesten Teil des Treffers zuverlässig schluckt.',
      en: 'An arc of woven light bridges source and ally, soaking the sharpest bite of the incoming blow.',
    },
    'b-proxy': {
      de: 'Zwei gebundene Helfer springen spiegelbildlich aus dem Zeichen hervor, teilen die Flanken auf und schlagen auf deinen knappen Befehl synchron zu.',
      en: 'Twin bound proxies peel cleanly from the mark, splitting flanks to strike in unison on your command.',
    },
    'b-seal': {
      de: 'Ein feines Schwursiegel glimmt gleichzeitig über zwei Gefährten auf und koppelt ihr nächstes Zusammenspiel spürbar fest zusammen.',
      en: 'A delicate oath sigil ignites briefly above two allies, locking their next shared action tightly together.',
    },
    'b-burst': {
      de: 'Alle angestaute Kraft der Bindung bricht in einem einzigen gebündelten Stoß heraus und reißt eine sichtbare Lücke in die Verteidigung des Ziels.',
      en: 'Stored power erupts out of the bond in one violent surge, blowing a stark breach straight through the target’s guard.',
    },
    'b-exchange': {
      de: 'Zwei kurze Lichtpunkte tauschen flackernd die Bahn: Mit einem sauberen Ruck wird der Verbündete direkt an den sicheren freien Platz gezogen.',
      en: 'Two sharp sparks trace a crisp arc as the tether whisks the ally smoothly onto a safe open square.',
    },
    'b-restore': {
      de: 'Ein ruhiger, warmer Puls läuft von der Bindung in den Verletzten hinüber und füllt erschöpfte Züge spürbar mit neuer Stabilität.',
      en: 'A calm, warm pulse flows from the bound anchor into the patient, visibly steadying color and breath.',
    },
    'b-avatar': {
      de: 'Die Bindung selbst tritt in monumentaler Gestalt neben dich — scharf umrissen, summend vor Energie und bereit, auf einen einzigen Befehl zuzuschlagen.',
      en: 'The bond manifests in full towering stature beside you, humming with tethered weight until one gesture unleashes it.',
    },
    'b-fortress': {
      de: 'Ein gewaltiger Schild aus gebundenen Bahnen rastet schützend vor dem Verbündeten ein; selbst verheerende Angriffe sprühen daran wirkungslos zur Seite ab.',
      en: 'A massive bastion of bound lines locks before the ally, shearing devastating blows harmlessly wide in bright arcs.',
    },
    'b-chain': {
      de: 'Verzweigte Lichtfäden schnellen quer durch die Luft und überziehen gleich drei Ziele mit einem eng gespannten, ablenkenden Geflecht.',
      en: 'Branching filaments lash through the air, tangling up to three targets in a distracting web of bound light.',
    },

    // --- Technologisch / Technological (15) ---
    'x-scan': {
      de: 'Ein schmaler Rasterstrahl tastet Kanten, Materialstärke und Wärme ab; präzise Messwerte klären das nächste Detail innerhalb einer Sekunde.',
      en: 'A crisp scan fan sweeps seam, density, and heat signatures, resolving key physical data in under a second.',
    },
    'x-shot': {
      de: 'Ein knapper elektrischer Lichtbogen schnellt aus dem Gerät hervor, knallt mit trockenem Knistern ins Ziel und lässt feine Funken über die Oberfläche tanzen.',
      en: 'A sharp arc snaps out of the emitter, cracking into the target as thin sparks race across its surface.',
    },
    'x-protect': {
      de: 'Ein winziger Projektor blitzt auf und legt für den Bruchteil einer Sekunde ein wabenförmiges Schutzfeld quer in die Einschlaglinie.',
      en: 'A compact projector flashes, snapping a faint honeycomb barrier directly across the incoming hit for a split second.',
    },
    'x-drone': {
      de: 'Ein summender technischer Helfer löst sich aus dem Modul, richtet seine Sensoren ruhig auf das Feld aus und feuert nur auf dein klares Signal.',
      en: 'A compact mechanical helper lifts clear with a soft hum, locking its emitter forward until your command triggers it.',
    },
    'x-jam': {
      de: 'Kurze Störimpulse knacken durch Funk, Optik oder Gelenkmechanik und legen den Takt des Ziels mit ärgerlichem Flimmern lahm.',
      en: 'Burst interference rattles optics, comms, or servos until the target’s rhythm stutters to a halt.',
    },
    'x-aid': {
      de: 'Präzise Hilfsmarkierungen und saubere Kalibrierung greifen direkt an den Händen zweier Verbündeter ein, sodass jeder Griff doppelt sicher sitzt.',
      en: 'Crisp alignment cues and mechanical assist steady two allies’ hands so every adjustment clicks cleanly into place.',
    },
    'x-arc': {
      de: 'Kondensatoren singen kurz hoch, dann reißt ein blendender Blitzbogen quer durch die Luft und entlädt sich mit scharfem Knall im Ziel.',
      en: 'Capacitors whine briefly before a searing arc tears through the air and detonates cleanly on target.',
    },
    'x-repair': {
      de: 'Funkenarme Mikrowerkzeuge und Dichtmittel schließen Risse, ersetzen Steckkontakte und bringen beschädigte Technik rasch wieder auf Sollstärke.',
      en: 'Precision micro-tools and sealant bridge cracks, reseat leads, and restore damaged hardware back to working order.',
    },
    'x-lock': {
      de: 'Ein harter Sperrimpuls rastet direkt in Steuerung oder Relais ein: Anzeigen erlöschen kurz, Bewegungen frieren mit metallischem Klacken ein.',
      en: 'A hard lockout pulse strikes control or relay; status lights blink flat and movement locks with a crisp clack.',
    },
    'x-zone': {
      de: 'Zwei gezielte Stromfächer schießen breit über das Zielfeld, knistern über Deckungskanten und erwischen beide Ziele im selben Entladungsbogen.',
      en: 'Twin electric fans sweep cleanly across the zone, crackling off edges to catch two targets in the same discharge.',
    },
    'x-shield': {
      de: 'Ein kraftvolles Deflektorfeld wölbt sich kurz sichtbar vor dem Verbündeten, biegt den Aufprall in gleißenden Funken ab und erlischt wieder sauber.',
      en: 'A taut deflector field bows brightly in front of the ally, shearing impact into glancing sparks before blinking out.',
    },
    'x-move': {
      de: 'Antriebe oder Federmechanismen zünden mit trockenem Zischen unter den Fersen und tragen die Figur in rasendem Tempo sicher zur nächsten Deckung.',
      en: 'Thrusters or spring rigs hiss sharply under the heels, firing the user across the gap straight into fresh cover.',
    },
    'x-orbit': {
      de: 'Ein überladener Kern baut einen sekundenlangen, tiefen Ton auf — dann schlägt eine grelle Hochleistungsentladung mit ohrenbetäubendem Knall ein.',
      en: 'An overcharged core hums deep for a heartbeat before releasing a blinding high-output arc that slams the target hard.',
    },
    'x-network': {
      de: 'Ein ganzes synchronisiertes Geschwader kleiner Helfer fächert präzise aus, markiert vier Winkel gleichzeitig und feuert auf deinen einzigen Klick koordiniert.',
      en: 'A synchronized swarm of compact units fans out to cover four angles, firing together on a single crisp command.',
    },
    'x-shutdown': {
      de: 'Eine Kaskade blauer Störblitze springt von System zu System über und zwingt gleich drei Ziele gleichzeitig mit abfallendem Summen in den Stillstand.',
      en: 'A cascade of sharp blue interference arcs leaps between systems, dropping up to three targets into stuttering silence.',
    },
  });
