/**
 * src/data/workbench/kinds/skill.mjs
 * The Skill's kind (10.59 sections 4.2, 5, 9, 10): its bin order, the manual it is drawn on when neither registered drawing is picked, its
 * name by role, and what "Start from one like it" accepts. The window's side (the strip's role, Stat and Type controls, the catalogs)
 * is `src/apps/workbench/kinds/skill.mjs`.
 */
import { localiseKey as t } from '../../../utils/lang-text.mjs';
import { skillRoleOf } from '../../../utils/skill/skill-role.mjs';
import { weaponTypeTags } from '../../../utils/item-check/weapon-type.mjs';
import { registerWorkbenchKind } from '../kinds.mjs';
import { ABILITY_NAME_WORDS } from '../bin.mjs';
import { SKILL_MANUAL } from '../shapes/skill-manual.mjs';

/** The example set whose Skills "Start from one like it" lists first (`src/content/specs/examples/sets.mjs`). */
const STARTING_POINT_SET = 'rehearsal-room';

/** The lang key of the suggested name's last word, by role (a weapon or attack Skill is named for its type when it has one). */
const NOUN_BY_ROLE = Object.freeze({
  weapon: 'COG.Workbench.Skill.Noun.Strike',
  attack: 'COG.Workbench.Skill.Noun.Strike',
  check: 'COG.Workbench.Skill.Noun.Check',
  passive: 'COG.Workbench.Skill.Noun.Passive',
  technique: 'COG.Workbench.Skill.Noun.Technique'
});

registerWorkbenchKind({
  createType: 'skill',
  groups: ['elements', 'sockets', 'shape', 'onHit', 'support', 'ranks', 'conditions', 'fields'],
  /** A Skill no registered drawing is picked for (a check or a passive Skill) is the manual. */
  fallbackShape: SKILL_MANUAL,
  /** Nothing in the draft changes the drawing: each Rank break's star is its own mark at the socket. */
  drawOptions: () => ({}),
  conditionArrays: ['damageModifiers', 'attackModifiers'],
  /** The word the shared attack shapes give a Skill's suggested name (the weapon bench keeps its own). */
  nameWords: ABILITY_NAME_WORDS,
  /** The weapon type's name for a weapon or attack Skill ("Longsword"), else the role's word ("Strike", "Know-How", "Knack", "Move"). */
  nameNoun(system, tagLabel) {
    const role = skillRoleOf(system);
    const type = role === 'weapon' || role === 'attack' ? weaponTypeTags(system?.tags)[0] : '';
    return (type && tagLabel(type)) || t(NOUN_BY_ROLE[role]);
  },
  words: {
    title: 'COG.Workbench.Skill.Title',
    stageHint: 'COG.Workbench.Skill.StageHint',
    startHint: 'COG.Workbench.Skill.StartHint',
    startStarted: 'COG.Workbench.Skill.StartStarted',
    startNotItem: 'COG.Workbench.Skill.StartNotItem',
    noTarget: 'COG.Workbench.Skill.NoTarget',
    drawing: 'COG.Workbench.Skill.Drawing',
    nameFallback: 'COG.Workbench.Skill.NameFallback'
  },
  startFrom: {
    library: 'skills',
    options: { listFirstSet: STARTING_POINT_SET },
    accepts: (data) => data?.type === 'skill'
  }
});
