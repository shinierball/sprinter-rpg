/**
 * src/data/workbench/kinds/attack.mjs
 * The attack's kind (10.59 sections 4.3, 5, 9, 10): its bin order, the fist it is drawn as when no registered drawing is picked, what
 * the draft says that changes the drawing (the weapon's own: an attack stores hands, tags and Base Damage as a weapon does), its name,
 * and what "Start from one like it" accepts. An attack is made only on an actor, so a crawler or mob sheet's "Add Attack" opens it.
 * The window's side (the Skill, Hands and Type controls) is `src/apps/workbench/kinds/attack.mjs`.
 */
import { localiseKey as t } from '../../../utils/lang-text.mjs';
import { registerWorkbenchKind } from '../kinds.mjs';
import { ATTACK_SHAPE_NAME_WORDS } from '../bin.mjs';
import { FIST_SHAPE } from '../shapes/fist.mjs';
import { weaponDrawOptions, weaponLines } from '../weapon-draw.mjs';

/** The no-hands class an attack with no weapon type is named for, and the word each gives. */
const CLASS_NOUNS = Object.freeze({
  'weaponClass.natural': 'COG.Workbench.Attack.Noun.Natural',
  'weaponClass.unarmed': 'COG.Workbench.Attack.Noun.Unarmed'
});

registerWorkbenchKind({
  createType: 'attack',
  groups: ['elements', 'shape', 'sockets', 'onHit', 'ranks', 'conditions', 'fields'],
  /** An attack no registered drawing is picked for is the fist. */
  fallbackShape: FIST_SHAPE,
  drawOptions: weaponDrawOptions,
  conditionArrays: ['damageModifiers'],
  /** The word the shared attack shapes give an attack's suggested name (the weapon bench keeps its own). */
  nameWords: ATTACK_SHAPE_NAME_WORDS,
  /** The weapon type's name ("Axe"), else the no-hands class's word ("Claws", "Fists"), else "Attack". */
  nameNoun(system, tagLabel) {
    const tags = Array.isArray(system?.tags) ? system.tags : [];
    const type = tags.find((tag) => typeof tag === 'string' && tag.startsWith('weapon.'));
    if (type) return tagLabel(type);
    const own = Object.keys(CLASS_NOUNS).find((tag) => tags.includes(tag));
    return t(own ? CLASS_NOUNS[own] : 'COG.Workbench.Attack.Noun.Default');
  },
  lines: weaponLines,
  words: {
    title: 'COG.Workbench.Attack.Title',
    stageHint: 'COG.Workbench.Attack.StageHint',
    startHint: 'COG.Workbench.Attack.StartHint',
    startStarted: 'COG.Workbench.Attack.StartStarted',
    startNotItem: 'COG.Workbench.Attack.StartNotItem',
    noTarget: 'COG.Workbench.Attack.NoTarget',
    drawing: 'COG.Workbench.Attack.Drawing',
    nameFallback: 'COG.Workbench.Attack.NameFallback'
  },
  /** The attacks of the catalog's mobs, the Rehearsal Room's first; an attack dragged from an actor sheet also starts a draft. */
  startFrom: {
    library: 'mobAttacks',
    options: { listFirstSet: 'rehearsal-room' },
    accepts: (data) => data?.type === 'attack'
  }
});
