/**
 * aiberto-shortcut-actions — pure builders creating live interactive Roll-Calculator and
 * Build-Check chat messages directly from the open CharacterEditor hero (Issue #1566 Slice 3).
 * Location: src/app/ai-assistant/aiberto-shortcut-actions.ts
 */
import {
  DEFAULT_NOVICE_EXAMPLE_CHARACTER,
  buildCharacterBuildCheckBlock,
  buildInteractiveSkillOptions,
  buildStandardDcProbabilities,
  type NoviceCharacterContext,
} from '../../domains/ai-providers/aiberto-tiers';
import { newId, type ChatMessage } from './aiberto-chat-helpers';

export function buildInteractiveRollCalcMessage(
  liveCharacter: NoviceCharacterContext | null,
  locale: 'de' | 'en',
): ChatMessage {
  const isExample = !liveCharacter || liveCharacter.isExample === true;
  const hero = liveCharacter ?? DEFAULT_NOVICE_EXAMPLE_CHARACTER;
  const skills = buildInteractiveSkillOptions(hero, locale);
  const defaultSkill =
    [...skills].sort((a, b) => b.totalBonus - a.totalBonus)[0] ?? skills[0]!;
  const heroName = isExample && !liveCharacter
    ? locale === 'en' ? 'Sample Hero (Lv. 3)' : 'Beispiel-Held (St. 3)'
    : hero.name;

  return {
    id: newId(),
    role: 'assistant',
    text:
      locale === 'en'
        ? `Interactive **Check Calculator** bound to **${heroName}** (Lv. ${hero.level}). Choose any skill, target value, and Normal/Advantage/Disadvantage below.`
        : `Interaktiver **Proben-Rechner** für **${heroName}** (St. ${hero.level}). Wähle unten Fertigkeit, Zielwert und Normal/Vorteil/Nachteil.`,
    modeBadge: { kind: 'novice' },
    blocks: [
      {
        type: 'roll-calculator',
        title: locale === 'en' ? 'Interactive Check Calculator' : 'Interaktiver Proben-Rechner',
        skillName: defaultSkill.label,
        formula: `${locale === 'en' ? 'd20' : 'W20'} ${defaultSkill.totalBonus >= 0 ? '+' : ''}${defaultSkill.totalBonus}`,
        totalBonus: defaultSkill.totalBonus,
        modifiers: [
          { label: defaultSkill.attributeKey, value: defaultSkill.attributeValue },
          { label: locale === 'en' ? 'Rank' : 'Rang', value: defaultSkill.rank },
          { label: 'EB', value: defaultSkill.appliedEb },
        ],
        dcProbabilities: buildStandardDcProbabilities(defaultSkill.totalBonus, locale),
        quickRoll: { die: 20, bonus: defaultSkill.totalBonus },
        interactive: {
          skillKey: defaultSkill.key,
          targetDc: 15,
          mode: 'normal',
          characterName: heroName,
          isExample,
          skills,
        },
      },
    ],
    citations: [{ sectionId: 'stc-2-1', title: '2.1 Basischeck', number: '2.1' }],
  };
}

export function buildLiveBuildCheckMessage(
  liveCharacter: NoviceCharacterContext | null,
  locale: 'de' | 'en',
): ChatMessage {
  const isExample = !liveCharacter || liveCharacter.isExample === true;
  const hero = liveCharacter ?? DEFAULT_NOVICE_EXAMPLE_CHARACTER;
  const heroName = isExample && !liveCharacter
    ? locale === 'en' ? 'Sample Hero (Lv. 3)' : 'Beispiel-Held (St. 3)'
    : hero.name;
  const block = buildCharacterBuildCheckBlock({ ...hero, name: heroName, isExample }, locale);

  return {
    id: newId(),
    role: 'assistant',
    text:
      locale === 'en'
        ? `Live **Build Check** for **${heroName}** (Lv. ${hero.level}): Protection **${block.armorSummary.highestProtection}**${block.armorSummary.shieldBonus ? ' (+1 Defense shield)' : ''}, Load **${block.loadSummary.totalLoad}/${block.loadSummary.carryCapacity}**.`
        : `Live-**Build-Check** für **${heroName}** (St. ${hero.level}): Schutz **${block.armorSummary.highestProtection}**${block.armorSummary.shieldBonus ? ' (+1 Vert. Schild)' : ''}, Last **${block.loadSummary.totalLoad}/${block.loadSummary.carryCapacity}**.`,
    modeBadge: { kind: 'novice' },
    blocks: [block],
    citations: [
      { sectionId: 'stc-8-3', title: '8.3 Schutz und Rüstung', number: '8.3' },
      { sectionId: 'stc-10-2', title: '10.2 Lastpunkte', number: '10.2' },
    ],
  };
}
