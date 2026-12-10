/**
 * src/data/workbench/kinds/spell.mjs
 * The spell's kind (10.59 sections 4.1, 5, 9, 10): its bin order, the scroll it is drawn on when no registered drawing is picked, its
 * name, and what "Start from one like it" accepts. The window's side (the strip's Check, Stat and Mana controls, the catalogs) is
 * `src/apps/workbench/kinds/spell.mjs`.
 */
import { localiseKey as t } from '../../../utils/lang-text.mjs';
import { isAuraSwitchedOn } from '../../../utils/area/aura-config.mjs';
import { registerWorkbenchKind } from '../kinds.mjs';
import { ABILITY_NAME_WORDS } from '../bin.mjs';
import { SPELL_SCROLL } from '../shapes/spell-scroll.mjs';

/** The example set whose spells "Start from one like it" lists first (`src/content/specs/examples/sets.mjs`). */
const STARTING_POINT_SET = 'rehearsal-room';

/** The spell's noun by what it does, in the drawing's own order of picking: an aura, then an attack, then a heal. */
function spellNoun(system) {
  if (isAuraSwitchedOn({ type: 'spell', system })) return t('COG.Workbench.Spell.Noun.Aura');
  if (system?.checkType === 'attack') return t('COG.Workbench.Spell.Noun.Attack');
  if (system?.healing?.hasHealing === true) return t('COG.Workbench.Spell.Noun.Heal');
  return '';
}

registerWorkbenchKind({
  createType: 'spell',
  groups: ['elements', 'sockets', 'shape', 'onHit', 'support', 'ranks', 'conditions', 'fields'],
  /** A spell no registered drawing is picked for is the unrolled scroll. */
  fallbackShape: SPELL_SCROLL,
  /** What the draft says that changes the drawing: a longer range, a damage roll, a Mana cost. */
  drawOptions(system) {
    return {
      far: Number(system?.rangeFeet) > 0,
      heavy: Boolean(String(system?.baseDamage?.dice ?? '').trim()),
      charged: Number(system?.manaCost) > 0
    };
  },
  conditionArrays: ['damageModifiers', 'attackModifiers'],
  /** The word the shared attack shapes give a spell's suggested name (the weapon bench keeps its own). */
  nameWords: ABILITY_NAME_WORDS,
  /** "Field" for an aura, "Bolt" for an attack, "Patch" for a heal; any other spell is a "Spell". */
  nameNoun: (system) => spellNoun(system) || t('COG.Workbench.Spell.Noun.Default'),
  words: {
    title: 'COG.Workbench.Spell.Title',
    stageHint: 'COG.Workbench.Spell.StageHint',
    startHint: 'COG.Workbench.Spell.StartHint',
    startStarted: 'COG.Workbench.Spell.StartStarted',
    startNotItem: 'COG.Workbench.Spell.StartNotItem',
    noTarget: 'COG.Workbench.Spell.NoTarget',
    drawing: 'COG.Workbench.Spell.Drawing',
    nameFallback: 'COG.Workbench.Spell.NameFallback'
  },
  startFrom: {
    library: 'spells',
    options: { listFirstSet: STARTING_POINT_SET },
    accepts: (data) => data?.type === 'spell'
  }
});
