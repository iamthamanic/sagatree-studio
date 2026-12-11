/**
 * NpcCreatureStatblockPanel — compact live Statblock body for Library + Editor (#197/#198).
 * Uses deriveNpcCreaturePower + optional Advanced overrides; no Dialog chrome.
 * Location: src/app/library/npc-creatures/NpcCreatureStatblockPanel.tsx
 */
import {
  deriveNpcCreaturePower,
  librarySourceOf,
  resolveNpcCreatureEffectiveStats,
  type NpcCreatureDefinition,
} from '../../../domains/npc-creature';
import { Badge } from '../../../shared/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../../shared/ui/tooltip';
import {
  formatNpcCombatMetaLine,
  formatNpcLevelMachtgradLine,
  LIBRARY_NPC_SOURCE_LABELS,
  NPC_ATTRIBUTE_SHORT_LABELS,
  NPC_CREATURE_CATEGORY_LABELS,
  NPC_CREATURE_KIND_LABELS,
  NPC_CREATURE_SHEET_MODE_LABELS,
} from './npcCreatureLibraryLabels';

export interface NpcCreatureStatblockPanelProps {
  definition: NpcCreatureDefinition;
  /** When true, omit identity header (editor already shows name). */
  compactHeader?: boolean;
  className?: string;
}

function HintText({ label, hint }: { label: string; hint: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className="cursor-help text-left underline decoration-dotted decoration-muted-foreground/60 underline-offset-2"
          title={hint}
        >
          {label}
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs text-left">{hint}</TooltipContent>
    </Tooltip>
  );
}

const ATTRIBUTE_HINTS = [
  'Stärke. Körperkraft und unmittelbare physische Leistung. Geht direkt als Bonus in den Wurf.',
  'Geschicklichkeit. Koordination, Präzision und Reaktion. Geht in Verteidigung und Reflexwiderstand.',
  'Ausdauer. Belastbarkeit und Durchhaltevermögen. Geht in Gesundheit und Körperwiderstand.',
  'Verstand. Analyse, Wissen und Planung. Geht in den Geistwiderstand.',
  'Wahrnehmung. Aufmerksamkeit und das Erkennen von Details. Geht in die Initiative.',
  'Charisma. Präsenz, Ausdruck und sozialer Einfluss. Direkter Bonus auf passende Würfe.',
] as const;

const STAT_HINTS: Record<string, string> = {
  Gesundheit:
    'Schadenspuffer. Kernregel: 12 + 2×Ausdauer + 2×globaler Erfahrungsbonus. Sinkt sie auf 0, ist die Figur kampfunfähig.',
  Verteidigung:
    'Zielzahl für Angriffe. Kernregel: 10 + Geschicklichkeit + Erfahrungsbonus + der höhere Rang aus Nahkampf oder Akrobatik. Rüstung erhöht die Verteidigung nicht.',
  Bewegung:
    'Meter, die die Figur in einem Zug normal zurücklegen kann. Standard sind 9 Meter. Klettern und Schwimmen kosten ohne Merkmal die doppelte Bewegung.',
  Primärangriff:
    'Bonus auf den Angriffswurf des Hauptangriffs, also d20 plus diesen Wert gegen die Verteidigung des Ziels.',
  Primärschaden:
    'Schaden des Hauptangriffs. Bei einem Krit werden nur die Würfel verdoppelt, nicht der feste Bonus. Rüstung senkt danach den erlittenen Schaden.',
  Primärskill:
    'Fertigkeitsrang, der im Hauptangriff steckt. Der Rang geht in den Wurf ein, Spezialisierungen nicht zusätzlich in die Verteidigung.',
  Körper:
    'Körperwiderstand gegen Gift, Krankheit, Erschöpfung und ähnliches. Kernregel: 10 + Ausdauer + globaler Erfahrungsbonus.',
  Reflex:
    'Reflexwiderstand gegen Ausweichen, Fallen und schnelle Effekte. Kernregel: 10 + Geschicklichkeit + globaler Erfahrungsbonus.',
  Geist:
    'Geistwiderstand gegen Furcht, Beeinflussung und Kontrolle. Kernregel: 10 + Verstand + globaler Erfahrungsbonus.',
  'Impulse / Runde':
    'Zusätzliche kleine Kampfaktionen pro Runde. Standard hat keine, Elite eine, Boss zwei. Ein Impuls ist schwächer als der Hauptangriff.',
  Wendepunkt:
    'Einmal pro Kampf nutzbare Wendung, typisch für Bosse. Sie ändert die Lage, ersetzt aber nicht den normalen Angriff.',
  'Signatur-Budget':
    'Wie viele besondere Fähigkeiten die Figur haben soll. Gering 1, Mittel und Hoch 2, Extrem und Legendär 3, plus Zuschlag der Kampfrolle.',
};

const KIND_HINTS = {
  npc: 'Person, die keine Spielerfigur ist.',
  creature: 'Tier, Monster oder anderes nicht-menschliches Wesen.',
} as const;

const CATEGORY_HINTS: Record<string, string> = {
  npc: 'Person mit einer Rolle in der Welt.',
  tier: 'Gewöhnliches Tier ohne übernatürliche Eigenschaften.',
  kreatur: 'Wildes oder fantastisches Wesen.',
  konstrukt: 'Erschaffenes Wesen, zum Beispiel ein Golem.',
  untot: 'Untoter Körper, zum Beispiel Skelett oder Zombie.',
  geist: 'Körperloses oder geisterhaftes Wesen.',
  sonstige: 'Passt in keine andere Kategorie.',
};

const SHEET_HINTS: Record<string, string> = {
  compact: 'Kompakter Statblock für die Spielleitung, ohne vollen Charakterbogen.',
  full: 'Vollständiger Bogen wie bei einer Spielerfigur.',
};

const SOURCE_HINTS: Record<string, string> = {
  core: 'Grundfigur aus dem Core-Katalog. Immer vorhanden, nicht an eine Welt gebunden.',
  pack: 'Figur aus einem Themenpaket.',
  personal: 'Von dir selbst angelegt.',
  world: 'An eine bestimmte Welt gebunden.',
};

const PROFILE_HINTS: Record<string, string> = {
  noncombat: 'Kein Kämpfer. Verteidigung ist um 1 niedriger, eine Kampfsignatur ist nicht nötig.',
  balanced: 'Ausgewogene Werte, ohne Verschiebung zu Angriff, Schutz oder Bewegung.',
  tough: 'Mehr Gesundheit und Körperwiderstand, dafür 3 Meter weniger Bewegung und eine Schadensstufe weniger.',
  offensive: 'Angriff +1 und eine Schadensstufe mehr, dafür Verteidigung −1 und der schwächste Widerstand −1.',
  mobile: 'Verteidigung +1, Reflex +1 und 3 Meter mehr Bewegung, dafür weniger Gesundheit.',
  ranged: 'Fernkampf ist der Hauptangriff, mehr Bewegung, Nahkampf −1 und weniger Gesundheit.',
  control_support: 'Bessere Kontrolle und Geistwiderstand, dafür schwächerer Angriff und weniger Schaden.',
};

const ROLE_HINTS: Record<string, string> = {
  standard: 'Normaler Gegner dieser Stufe. Gesundheit unverändert, keine Impulse.',
  elite: 'Anderthalbfache Gesundheit, 1 Impuls pro Runde und eine zusätzliche Signatur. Zählt wie zwei Gegner.',
  boss: 'Zweieinhalbfache Gesundheit, 2 Impulse, 1 Wendepunkt und zwei zusätzliche Signaturen. Zählt wie vier Gegner.',
};

const TAG_HINTS: Record<string, string> = {
  core: 'Schlagwort der Core-Grundfiguren. Es verändert keinen Wurf.',
  bedrohung: 'Markiert eine kämpferische Bedrohung. Die Stärke steht in Stufe, Kampfrolle und Profil.',
};

function tagHint(tag: string): string {
  return TAG_HINTS[tag] ?? 'Freies Schlagwort. Es verändert keine Würfe, solange keine Regel es ausdrücklich auswertet.';
}

function StatRow({
  label,
  value,
  recommended,
  overridden,
  hint,
}: {
  label: string;
  value: string | number;
  recommended?: string | number;
  overridden?: boolean;
  hint: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-border/60 py-1.5 last:border-0">
      <dt className="text-xs text-muted-foreground sm:text-sm">
        <HintText label={label} hint={hint} />
        {overridden ? (
          <span className="ml-1 text-[10px] font-medium uppercase tracking-wide text-amber-600">
            Override
          </span>
        ) : null}
      </dt>
      <dd className="text-right font-mono text-sm tabular-nums">
        <span>{value}</span>
        {overridden && recommended !== undefined ? (
          <span className="ml-2 text-xs text-muted-foreground">(empf. {recommended})</span>
        ) : null}
      </dd>
    </div>
  );
}

export function NpcCreatureStatblockPanel({
  definition,
  compactHeader = false,
  className,
}: NpcCreatureStatblockPanelProps) {
  const derived = deriveNpcCreaturePower(definition);
  const effective = resolveNpcCreatureEffectiveStats(definition);
  const { recommended } = effective;
  const combatLine = formatNpcCombatMetaLine(
    definition.combatProfile,
    definition.combatRole,
  );
  const isCompact = definition.sheetMode === 'compact';

  return (
    <div
      className={className}
      data-npc-statblock-panel
      aria-label={`Statblock ${definition.name}`}
    >
      {!compactHeader ? (
        <div className="mb-3 space-y-1">
          <h3 className="text-lg font-semibold leading-tight">{definition.name}</h3>
          <p className="text-sm text-muted-foreground">
            <HintText label={NPC_CREATURE_KIND_LABELS[definition.kind]} hint={KIND_HINTS[definition.kind]} />
            {' · '}
            <HintText
              label={NPC_CREATURE_CATEGORY_LABELS[definition.category]}
              hint={CATEGORY_HINTS[definition.category] ?? 'Kategorie der Figur.'}
            />
            {' · '}
            <HintText
              label={formatNpcLevelMachtgradLine(definition.level, derived.machtgradLabel)}
              hint={`Stufe ${definition.level} legt die Grundwerte fest. Machtgrad ${derived.machtgradLabel} bündelt die Stufe: Gering 1–4, Mittel 5–8, Hoch 9–12, Extrem 13–16, Legendär 17–20.`}
            />
          </p>
        </div>
      ) : null}

      <div className="mb-3 flex flex-wrap gap-2" aria-label="Kennzeichen">
        <Badge variant="outline">
          <HintText
            label={NPC_CREATURE_SHEET_MODE_LABELS[definition.sheetMode]}
            hint={SHEET_HINTS[definition.sheetMode] ?? 'Darstellungsform des Bogens.'}
          />
        </Badge>
        <Badge variant="secondary">
          <HintText
            label={combatLine}
            hint={`${ROLE_HINTS[definition.combatRole] ?? ''} ${PROFILE_HINTS[definition.combatProfile] ?? ''}`.trim()}
          />
        </Badge>
        <Badge variant="outline">
          <HintText
            label={LIBRARY_NPC_SOURCE_LABELS[librarySourceOf(definition)]}
            hint={SOURCE_HINTS[librarySourceOf(definition)] ?? 'Herkunft der Figur in der Bibliothek.'}
          />
        </Badge>
      </div>

      {definition.description.trim() ? (
        <p className="mb-4 text-sm text-muted-foreground">{definition.description}</p>
      ) : null}

      {isCompact ? (
        <div className="space-y-5">
          <section aria-labelledby="npc-statblock-core">
            <h4
              id="npc-statblock-core"
              className="mb-2 text-sm font-semibold text-foreground"
            >
              Kernwerte
            </h4>
            <dl className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
              <StatRow
                label="Gesundheit"
                hint={STAT_HINTS.Gesundheit}
                value={effective.health}
                recommended={recommended.health}
                overridden={effective.healthOverridden}
              />
              <StatRow
                label="Verteidigung"
                hint={STAT_HINTS.Verteidigung}
                value={effective.defense}
                recommended={recommended.defense}
                overridden={effective.defenseOverridden}
              />
              <StatRow
                label="Bewegung"
                hint={STAT_HINTS.Bewegung}
                value={`${effective.movementMeters} m`}
                recommended={`${recommended.movementMeters} m`}
                overridden={effective.movementOverridden}
              />
              <StatRow label="Primärangriff" hint={STAT_HINTS.Primärangriff} value={`+${recommended.primaryModifier}`} />
              <StatRow label="Primärschaden" hint={STAT_HINTS.Primärschaden} value={recommended.primaryDamage.label} />
              <StatRow label="Primärskill" hint={STAT_HINTS.Primärskill} value={`Rang ${recommended.primarySkillRank}`} />
            </dl>
          </section>

          <section aria-labelledby="npc-statblock-resist">
            <h4
              id="npc-statblock-resist"
              className="mb-2 text-sm font-semibold text-foreground"
            >
              Widerstände
            </h4>
            <dl className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
              <StatRow
                label="Körper"
                hint={STAT_HINTS.Körper}
                value={effective.resistanceHigh}
                recommended={recommended.resistances.high}
                overridden={effective.resistancesOverridden}
              />
              <StatRow
                label="Reflex"
                hint={STAT_HINTS.Reflex}
                value={effective.resistanceNormal}
                recommended={recommended.resistances.normal}
                overridden={effective.resistancesOverridden}
              />
              <StatRow
                label="Geist"
                hint={STAT_HINTS.Geist}
                value={effective.resistanceLow}
                recommended={recommended.resistances.low}
                overridden={effective.resistancesOverridden}
              />
            </dl>
          </section>

          <section aria-labelledby="npc-statblock-attrs">
            <h4
              id="npc-statblock-attrs"
              className="mb-2 text-sm font-semibold text-foreground"
            >
              Attribute
            </h4>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
              {NPC_ATTRIBUTE_SHORT_LABELS.map((label, index) => (
                <StatRow
                  key={label}
                  label={label}
                  hint={ATTRIBUTE_HINTS[index] ?? 'Attributbonus auf passende Würfe.'}
                  value={effective.attributes[index] ?? 0}
                  recommended={recommended.attributeDefaults[index] ?? 0}
                  overridden={effective.attributesOverridden}
                />
              ))}
            </dl>
          </section>

          {(recommended.impulsesAllowed
            || recommended.wendepunktPerCombat > 0
            || recommended.signatureAbilityBudget > 0) && (
            <section aria-labelledby="npc-statblock-role">
              <h4
                id="npc-statblock-role"
                className="mb-2 text-sm font-semibold text-foreground"
              >
                Kampfrolle
              </h4>
              <dl className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                {recommended.impulsesAllowed ? (
                  <StatRow label="Impulse / Runde" hint={STAT_HINTS['Impulse / Runde']} value={recommended.impulsesPerRound} />
                ) : null}
                {recommended.wendepunktPerCombat > 0 ? (
                  <StatRow label="Wendepunkt" hint={STAT_HINTS.Wendepunkt} value={recommended.wendepunktPerCombat} />
                ) : null}
                <StatRow
                  label="Signatur-Budget"
                  hint={STAT_HINTS['Signatur-Budget']}
                  value={recommended.signatureAbilityBudget}
                />
              </dl>
            </section>
          )}

          {definition.combatDetails?.attacks?.trim() ? (
            <section aria-labelledby="npc-statblock-attacks">
              <h4
                id="npc-statblock-attacks"
                className="mb-2 text-sm font-semibold text-foreground"
              >
                <HintText
                  label="Angriffe / Aktionen"
                  hint="Was die Figur in ihrem Zug als Hauptangriff oder Aktion tun kann."
                />
              </h4>
              <p className="whitespace-pre-wrap text-sm">{definition.combatDetails.attacks}</p>
            </section>
          ) : null}

          {definition.combatDetails?.reactions?.trim() ? (
            <section aria-labelledby="npc-statblock-reactions">
              <h4
                id="npc-statblock-reactions"
                className="mb-2 text-sm font-semibold text-foreground"
              >
                <HintText
                  label="Reaktionen"
                  hint="Antworten außerhalb des eigenen Zugs, zum Beispiel auf einen Angriff in Reichweite."
                />
              </h4>
              <p className="whitespace-pre-wrap text-sm">{definition.combatDetails.reactions}</p>
            </section>
          ) : null}

          {definition.combatDetails?.signatures?.trim() ? (
            <section aria-labelledby="npc-statblock-signatures">
              <h4
                id="npc-statblock-signatures"
                className="mb-2 text-sm font-semibold text-foreground"
              >
                <HintText
                  label="Signaturfähigkeiten"
                  hint="Besondere Fähigkeiten dieser Figur. Die Anzahl richtet sich nach Machtgrad und Kampfrolle."
                />
              </h4>
              <p className="whitespace-pre-wrap text-sm">{definition.combatDetails.signatures}</p>
            </section>
          ) : null}

          {definition.combatDetails?.impulseOptions?.trim() ? (
            <section aria-labelledby="npc-statblock-impulses">
              <h4
                id="npc-statblock-impulses"
                className="mb-2 text-sm font-semibold text-foreground"
              >
                <HintText
                  label="Impulse"
                  hint="Kleine Zusatzaktionen. Elite einmal, Boss zweimal pro Runde. Schwächer als der Hauptangriff."
                />
              </h4>
              <p className="whitespace-pre-wrap text-sm">
                {definition.combatDetails.impulseOptions}
              </p>
            </section>
          ) : null}

          {definition.combatDetails?.wendepunkt?.trim() ? (
            <section aria-labelledby="npc-statblock-wendepunkt">
              <h4
                id="npc-statblock-wendepunkt"
                className="mb-2 text-sm font-semibold text-foreground"
              >
                <HintText
                  label="Wendepunkt"
                  hint="Einmal pro Kampf, typisch für Bosse. Ändert die Lage und ersetzt nicht den normalen Angriff."
                />
              </h4>
              <p className="whitespace-pre-wrap text-sm">{definition.combatDetails.wendepunkt}</p>
            </section>
          ) : null}

          {(definition.combatDetails?.resistancesNotes?.trim()
            || definition.combatDetails?.weaknessesNotes?.trim()
            || definition.combatDetails?.immunitiesNotes?.trim()) ? (
            <section aria-labelledby="npc-statblock-tags-notes">
              <h4
                id="npc-statblock-tags-notes"
                className="mb-2 text-sm font-semibold text-foreground"
              >
                <HintText
                  label="Resistenzen / Schwächen / Immunitäten"
                  hint="Gelten nur für benannte Schadensarten wie Kinetisch, Thermisch oder Mental. Resistenz mindert, Schwäche verstärkt, Immunität verhindert diesen Schaden."
                />
              </h4>
              {definition.combatDetails.resistancesNotes?.trim() ? (
                <p className="whitespace-pre-wrap text-sm">
                  <span className="text-muted-foreground">Resistenzen: </span>
                  {definition.combatDetails.resistancesNotes}
                </p>
              ) : null}
              {definition.combatDetails.weaknessesNotes?.trim() ? (
                <p className="whitespace-pre-wrap text-sm">
                  <span className="text-muted-foreground">Schwächen: </span>
                  {definition.combatDetails.weaknessesNotes}
                </p>
              ) : null}
              {definition.combatDetails.immunitiesNotes?.trim() ? (
                <p className="whitespace-pre-wrap text-sm">
                  <span className="text-muted-foreground">Immunitäten: </span>
                  {definition.combatDetails.immunitiesNotes}
                </p>
              ) : null}
            </section>
          ) : null}
        </div>
      ) : (
        <p className="rounded-lg border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
          Diese Figur nutzt den Charakterbogen. Der kompakte Statblock ist für die
          Statblock-Darstellung vorgesehen.
        </p>
      )}

      {definition.tags.length > 0 ? (
        <div className="mt-4 flex flex-wrap gap-1.5" aria-label="Tags">
          {definition.tags.map((tag) => (
            <Badge key={tag} variant="outline" className="text-xs">
              <HintText label={tag} hint={tagHint(tag)} />
            </Badge>
          ))}
        </div>
      ) : null}
    </div>
  );
}
