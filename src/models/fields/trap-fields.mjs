/**
 * The trap fields (core book pp. 258, 268-269), shared by a trap loot item (`system.trap`) and the placed trap behaviour
 * (`trap`): the Difficulty to find it, how to avoid it, how to disarm it, what it does and when it springs. A trap's kind,
 * concealment and magic are tags in `system.tags`, not fields here (Principle 1). Whole-number fields default to 0 or null;
 * the choices below are engine modes, not content categories.
 */
import { tagQueryField } from './tag-fields.mjs';
import { DEFAULT_DISARM_CHECKS } from '../../data/rules/obstacle-rules.mjs';
import { TRAP_DEFAULT_DIE_FACES } from '../../data/rules/trap-rules.mjs';
import { SKILL_ROLE_TAGS } from '../../utils/tag/tag-mechanics.mjs';
import { TRAP_TAGS } from '../../data/tag-vocabulary.mjs';

/** How a victim avoids a trap: a Stat Check, an Evade, a Skill Check, or not at all (a teleport trap acts by itself). */
const AVOID_MODES = Object.freeze(['stat', 'evade', 'skill', 'none']);
/** What springs a trap: a token entering its Region, or only the door or cache that names it. */
const TRAP_TRIGGERS = Object.freeze(['enter', 'linked']);
/** Who a sprung trap hits: the token that sprang it, or every token in its Region (collateral damage, p. 269). */
const TRAP_AREAS = Object.freeze(['trigger', 'region']);
/** Whether a sprung trap stays armed. */
const TRAP_REARMS = Object.freeze(['once', 'rearms']);

/** The skills that disarm a trap unless the author says otherwise: the trap skill group, and never a Passive (p. 258). */
/**
 * The select choices of an engine-mode field, as `{ id: localised words }`. A function, so the words are read when the Region
 * config draws the select (after `i18n` is ready), not when the schema is built.
 * @param {readonly string[]} ids the stored values
 * @param {(id: string) => string} keyOf the lang key of an id
 * @returns {() => Record<string, string>}
 */
const localisedChoices = (ids, keyOf) => () => Object.fromEntries(ids.map((id) => [id, globalThis.game?.i18n?.localize?.(keyOf(id)) ?? keyOf(id)]));
const capital = (word) => word[0].toUpperCase() + word.slice(1);

/** The skills that disarm a trap by default: the trap skill group, no Passives. A generator's skill disarm starts the same way. */
export const DEFAULT_DISARM_QUERY = Object.freeze({ all: [], any: [TRAP_TAGS.disarmSkillGroup], none: [SKILL_ROLE_TAGS.passive] });

/** The fields a Major Fail and a Critical Fail land on a new trap: the Injury debuffs (p. 96; the p. 80 Evade grading). */
const DEFAULT_MAJOR_FAIL_DEBUFFS = Object.freeze(['minor-injury']);
const DEFAULT_CRITICAL_FAIL_DEBUFFS = Object.freeze(['major-injury']);

const whole = (fields, options = {}) => new fields.NumberField({ integer: true, initial: 0, ...options });
const debuffIds = (fields, initial = []) => new fields.ArrayField(new fields.StringField(), { initial: () => [...initial] });

/**
 * The schema fields of one trap.
 * @param {object} fields foundry.data.fields
 * @returns {Record<string, object>}
 */
export function trapSchemaFields(fields) {
  return {
    // The Difficulty to find it, typed by the GM (p. 59); null works one out from `maker`, else the Unopposed formula
    dc: new fields.NumberField({ nullable: true, initial: null }),
    maker: new fields.SchemaField({
      name: new fields.StringField({ initial: '' }),
      intMod: new fields.NumberField({ nullable: true, initial: null })
    }),
    // Feet of Splash around the trap's Region: those in it take half damage (pp. 83-84; Trap Engineer Rank 15, p. 201)
    splash: whole(fields, { min: 0 }),
    // Set to spring for one creature, picked when it is placed (Trap Engineer Rank 10, p. 201; Improvised Explosive Device Rank 15, p. 193)
    targeted: new fields.BooleanField({ initial: false }),
    // What the GM gives a check against an obvious trap (p. 269 gives no number)
    obviousBonus: whole(fields),
    // The Perception penalties the GM sets for this spot (p. 196), each a whole number the GM types, normally 0 or below
    notice: new fields.SchemaField({
      light: whole(fields), clutter: whole(fields), window: whole(fields), range: whole(fields)
    }),
    avoid: new fields.SchemaField({
      mode: new fields.StringField({ initial: 'stat', blank: false, choices: localisedChoices(AVOID_MODES, (id) => `COG.TrapSheet.Avoid.${id}`) }),
      stat: new fields.StringField({ initial: 'dex' }),
      query: tagQueryField(fields),
      dc: new fields.NumberField({ nullable: true, initial: null })
    }),
    disarm: new fields.SchemaField({
      query: tagQueryField(fields, { initial: () => ({ all: [...DEFAULT_DISARM_QUERY.all], any: [...DEFAULT_DISARM_QUERY.any], none: [...DEFAULT_DISARM_QUERY.none] }) }),
      // Successful checks it takes (p. 258: one for a simple trap, three or more for a complex one)
      checks: whole(fields, { min: 1, initial: DEFAULT_DISARM_CHECKS }),
      dc: new fields.NumberField({ nullable: true, initial: null })
    }),
    effects: new fields.SchemaField({
      // '' reads as one d6 per Floor number (p. 269); '0' is no damage line
      dice: new fields.StringField({ initial: '' }),
      // The die of that default: a d6 (p. 269), a d10 for Improvised Explosive Device Rank 10 (p. 193)
      dieFaces: new fields.NumberField({ integer: true, min: 2, initial: TRAP_DEFAULT_DIE_FACES }),
      damageType: new fields.StringField({ initial: '' }),
      onSuccess: debuffIds(fields),
      onFail: debuffIds(fields),
      onMajorFail: debuffIds(fields, DEFAULT_MAJOR_FAIL_DEBUFFS),
      onCriticalFail: debuffIds(fields, DEFAULT_CRITICAL_FAIL_DEBUFFS),
      // Hours it drains from the Time to Floor Collapse (p. 269)
      collapseHours: whole(fields, { min: 0 }),
      alarm: new fields.BooleanField({ initial: false })
    }),
    trigger: new fields.StringField({ initial: 'enter', blank: false, choices: localisedChoices(TRAP_TRIGGERS, (id) => `COG.TrapSheet.Trigger${capital(id)}`) }),
    area: new fields.StringField({ initial: 'trigger', blank: false, choices: localisedChoices(TRAP_AREAS, (id) => `COG.TrapSheet.Area${capital(id)}`) }),
    rearm: new fields.StringField({ initial: 'once', blank: false, choices: localisedChoices(TRAP_REARMS, (id) => `COG.TrapSheet.Rearm${capital(id)}`) }),
    // What a crawler who finds it, and what a victim, reads
    foundText: new fields.StringField({ initial: '' }),
    springText: new fields.StringField({ initial: '' })
  };
}
