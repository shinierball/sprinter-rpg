/**
 * The debuff sheet's "Suppresses" editors: one tag query for the buffs it switches off and one for the skills (a smite,
 * core rulebook pp. 312-314). The queries are 1-to-1 schema fields edited through the shared tag-query editor.
 */
import { pausedByLight } from '../../utils/effects/light-gate-state.mjs';
import { buildQueryView } from './context-query.mjs';
import { pickOptions } from '../../utils/ui/field-options.mjs';
import { DEBUFF_SEVERITIES, DEBUFF_REPEAT_MODES, DEBUFF_ESCAPE_MODES, DEBUFF_ESCAPE_DIFFICULTIES } from '../../models/items/debuff-model.mjs';
import { localiseKey } from '../../utils/lang-text.mjs';
import { LIGHT_GATES } from '../../utils/attack/situation-marks.mjs';
import { buildPickList, identifierEntries } from './context-pick-list.mjs';
import { STAT_KEYS } from '../../models/actors/actor-derivation.mjs';

const BUCKETS = Object.freeze(['all', 'any', 'none']);

/**
 * @param {object} context the render context
 * @param {object} item the debuff item
 */
export function buildDebuffSuppressesContext(context, item) {
  const suppresses = item.system?.suppresses ?? {};
  context.suppressBuffsQuery = buildQueryView(suppresses.buffs, 'system.suppresses.buffs', BUCKETS);
  context.suppressSkillsQuery = buildQueryView(suppresses.skills, 'system.suppresses.skills', BUCKETS);
}

/**
 * The debuff sheet's "Cured by" tag query editor.
 * @param {object} context the render context
 * @param {object} item the debuff item
 */
export function buildDebuffCuredByContext(context, item) {
  context.curedByQuery = buildQueryView(item.system?.curedBy, 'system.curedBy', BUCKETS);
}

/**
 * The debuff sheet's Severity select: every {@link DEBUFF_SEVERITIES} entry, the stored one selected.
 * @param {object} context the render context
 * @param {object} item the debuff item
 */
export function buildDebuffSeverityContext(context, item) {
  context.severityOptions = pickOptions(DEBUFF_SEVERITIES, item.system?.severity);
}

/** The name of the light a gated debuff needs, or '' with no known gate. */
function lightGateNeed(item) {
  const gate = item.system?.lightGate;
  if (!gate || !Object.hasOwn(LIGHT_GATES, gate)) return '';
  return localiseKey(`COG.Debuff.LightGate.Needs.${gate}`);
}

/**
 * The debuff sheet's "Only while in" select (a light gate): Anywhere and each gate, the stored one selected.
 * @param {object} context the render context
 * @param {object} item the debuff item
 */
export function buildDebuffLightGateContext(context, item) {
  context.lightGateOptions = pickOptions(
    [{ id: '', label: localiseKey('COG.Debuff.LightGate.Anywhere') }, ...Object.keys(LIGHT_GATES).map((id) => ({ id, label: localiseKey(`COG.Debuff.LightGate.Needs.${id}`) }))],
    item.system?.lightGate ?? ''
  );
  // The note beside the Paused box when the light is what paused it
  const need = lightGateNeed(item);
  context.lightPausedNote = need && pausedByLight(item) ? localiseKey('COG.Debuff.LightGate.PausedBy', { need }) : null;
}

/**
 * The small badge on a conditions row for a debuff that deals its round damage only in some light: the gate's name for the
 * badge, the detail for its tooltip. Null with no gate.
 * @param {object} item the debuff
 * @returns {{ label: string, tip: string, pausedTip: string|null }|null} `pausedTip` is the light reason for the Paused badge, when the light paused it
 */
export function lightGateBadge(item) {
  const need = lightGateNeed(item);
  if (!need) return null;
  return {
    label: localiseKey('COG.Debuff.LightGate.Badge', { need }),
    tip: localiseKey('COG.Debuff.LightGate.BadgeTooltip', { need }),
    pausedTip: pausedByLight(item) ? localiseKey('COG.Debuff.LightGate.PausedBy', { need }) : null
  };
}

/** The label of each repeat mode in the select. */
const REPEAT_LABELS = Object.freeze({ refresh: 'Refresh', stack: 'Stack', promote: 'Promote' });

/**
 * The debuff sheet's "When applied again" select and the chip picker of debuffs that land with it.
 * @param {object} context the render context (`availableDebuffs` is set)
 * @param {object} item the debuff item
 */
export function buildDebuffRepeatContext(context, item) {
  const mode = item.system?.repeat?.mode;
  context.repeatModeOptions = pickOptions(DEBUFF_REPEAT_MODES.map((id) => ({ id, label: REPEAT_LABELS[id] })), mode);
  context.alsoAppliesPicker = buildPickList({
    label: 'Also lands',
    icon: 'fa-link',
    emptyText: 'None. These debuffs land together with this one.',
    choose: '+ Add debuff...',
    placeholder: 'Or an identifier...',
    lists: [{ list: 'alsoApplies', badge: 'DEBUFF', stored: item.system?.alsoApplies, entries: identifierEntries(context.availableDebuffs), customLabel: 'Debuff' }]
  });
}

/** The labels of the escape select's options. */
const ESCAPE_MODE_LABELS = Object.freeze({ '': 'No escape button', check: 'A check ends it', step: 'The Step ends it' });
const ESCAPE_DIFFICULTY_LABELS = Object.freeze({ stat: 'Stat Check (10 + Floor)', unopposed: 'Unopposed (10 + 2 × Floor)', opposed: 'Opposed (10 + the foe\'s Stat Mod + Floor)' });
const STAT_LABELS = Object.freeze({ str: 'Str', int: 'Int', con: 'Con', dex: 'Dex', cha: 'Cha' });

/**
 * The debuff sheet's "Escape" block (12.10b): the mode, the Stat Checks and Skill it offers, the Difficulty and the foe's
 * Stat, and the "Unopposed when nobody holds" switch. Every control is a 1-to-1 schema input except the Stat chips.
 * @param {object} context the render context
 * @param {object} item the debuff item
 */
export function buildDebuffEscapeContext(context, item) {
  const escape = item.system?.escape ?? {};
  const statEntries = STAT_KEYS.map((value) => ({ value, label: STAT_LABELS[value] }));
  context.escapeModeOptions = pickOptions(DEBUFF_ESCAPE_MODES.map((id) => ({ id, label: ESCAPE_MODE_LABELS[id] })), escape.mode ?? '');
  context.escapeDifficultyOptions = pickOptions(DEBUFF_ESCAPE_DIFFICULTIES.map((id) => ({ id, label: ESCAPE_DIFFICULTY_LABELS[id] })), escape.difficulty);
  context.escapeOpposedStatOptions = pickOptions(STAT_KEYS.map((id) => ({ id, label: STAT_LABELS[id] })), escape.opposedStat);
  context.escapeIsCheck = escape.mode === 'check';
  context.escapeStatsPicker = buildPickList({
    label: 'Stat Checks offered',
    icon: 'fa-dice-d20',
    emptyText: 'None.',
    choose: '+ Add Stat...',
    lists: [{ list: 'escapeStats', badge: 'STAT', stored: escape.stats, entries: statEntries }]
  });
  context.escapeSkillQuery = buildQueryView(escape.skill, 'system.escape.skill', BUCKETS);
}
