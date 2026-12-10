/**
 * src/data/workbench/parts/accuracy-gem.mjs
 * The accuracy gem: a to-hit bonus, an `attackModifiers` row of kind `bonus`. A bonus row written by hand is drawn as a gem too.
 */
import { rollsAttack } from '../../../utils/skill/skill-role.mjs';
import { registerWorkbenchPart } from '../registry.mjs';

/** The bonus a new gem gives; the part's blank edits it. */
const GEM_START_BONUS = 1;

/** The create types whose drafts may roll no attack at all (a weapon always does). */
const NO_ATTACK_ROLL_TYPES = ['spell', 'skill'];

registerWorkbenchPart({
  id: 'accuracy-gem',
  group: 'sockets',
  createTypes: ['weapon', 'spell', 'skill'],
  labelKey: 'COG.Workbench.Part.Gem.Label',
  hintKey: 'COG.Workbench.Part.Gem.Hint',
  slot: 'socket',
  mark: { kind: 'gem', colour: 'gold' },
  nameWordKey: 'COG.Workbench.NameWord.Gem',
  blanks: ['value'],
  // Dropped on a zone that takes an attack bonus (the aura), it gives this much.
  offers: { attackBonus: GEM_START_BONUS },
  takesConditions: true,
  // A spell or Skill that rolls no attack has no to-hit roll for the gem to add to; the row is written anyway.
  addNote: (system, ctx) => (NO_ATTACK_ROLL_TYPES.includes(ctx?.createType) && !rollsAttack(system) ? 'COG.Workbench.Ability.Note.GemNoAttack' : ''),
  add: (system) => ({ 'system.attackModifiers': [...(system?.attackModifiers ?? []), { kind: 'bonus', value: GEM_START_BONUS }] }),
  find: (system) => (Array.isArray(system?.attackModifiers) ? system.attackModifiers : [])
    .flatMap((row, index) => (row?.kind === 'bonus' ? [{ path: `system.attackModifiers.${index}` }] : []))
});
