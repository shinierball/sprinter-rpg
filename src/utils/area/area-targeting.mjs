/**
 * How an Area Attack's one roll is judged. The book (core p. 83): one Attack roll against a foe the attacker chooses; on a hit
 * every creature in the area takes the damage. The house rule (design 3.47): the one roll is compared with each creature's own
 * Evade. A world setting chooses; an item tagged `rule.area-each` is always judged against each creature (Web).
 * Registered in `settings/register-settings.mjs`; read by `resolveAttackTargets` and the attack callers.
 */
import { SYSTEM_ID } from '../../constants.mjs';
import { getItemAllTags } from '../../documents/active-tags.mjs';
import { hasRuleFlag, RULE_FLAGS } from '../tag/tag-behaviour.mjs';
import { langText } from '../lang-text.mjs';
import { isMobSide } from '../combat/combat-sides.mjs';

/** World setting key: how an Area Attack's one roll is judged (core p. 83 or design 3.47). */
export const AREA_TARGETING_SETTING = 'areaAttackTargeting';
export const AREA_TARGETING_MODES = Object.freeze({ BOOK: 'book', EACH: 'each' });

export const areaText = langText({
  'COG.AreaTargeting.RowLine': "Area Attack: judged on {foe}'s roll",
  'COG.AreaTargeting.FoeLine': 'Target of the Area Attack',
  'COG.AreaTargeting.FoeSelect.Label': 'Target of the Attack',
  'COG.AreaTargeting.FoeSelect.Hint': 'Area Attack: the roll is made against this target; on a hit everyone in the area takes the damage (core p. 83).'
});

/** The world's mode; anything but 'each' (unregistered, stray value) reads as 'book'. */
function areaTargetingMode() {
  let raw;
  try { raw = globalThis.game?.settings?.get?.(SYSTEM_ID, AREA_TARGETING_SETTING); } catch { raw = undefined; }
  return raw === AREA_TARGETING_MODES.EACH ? AREA_TARGETING_MODES.EACH : AREA_TARGETING_MODES.BOOK;
}

/**
 * Whether this attack takes the book's one-foe judgement: an area attack, the world on 'book', and the item without
 * `rule.area-each`. Single-target attacks and 'each' worlds return false (the per-target path).
 * @param {object|null} item the attack, skill or spell
 * @param {{ isArea: boolean }} p
 * @returns {boolean}
 */
export function judgesAreaByFoe(item, { isArea }) {
  if (isArea !== true || areaTargetingMode() !== AREA_TARGETING_MODES.BOOK) return false;
  const tags = item?.allTags || (typeof item?.getTags === 'function' ? item.getTags() : getItemAllTags(item));
  return !hasRuleFlag(tags, RULE_FLAGS.areaEach);
}

/** The reference the window and `options.areaFoe` give an entry: its token id, else its actor's uuid. */
const refsOf = (entry) => [entry?.token?.id ?? entry?.token?.document?.id ?? null, entry?.actor?.uuid ?? null].filter(Boolean);

/** The first entry on the other side from the attacker (`isMobSide`), else the first; -1 when empty. */
function defaultAreaFoeIndex(attacker, entries) {
  if (!entries.length) return -1;
  const mine = isMobSide({ actor: attacker, token: attacker?.token ?? null });
  const other = entries.findIndex(e => isMobSide({ actor: e.actor, token: e.token }) !== mine);
  return other >= 0 ? other : 0;
}

/**
 * The entry index `ref` names (a token id, else an actor uuid, as the window and `options.areaFoe` give it), else the default.
 * @param {object} attacker
 * @param {Array<{ actor: object, token: object|null }>} entries
 * @param {string|null|undefined} ref
 * @returns {number} -1 when there are no entries
 */
export function areaFoeIndex(attacker, entries, ref) {
  const wanted = typeof ref === 'string' ? ref.trim() : '';
  if (wanted) {
    const found = entries.findIndex(e => refsOf(e).includes(wanted));
    if (found >= 0) return found;
  }
  return defaultAreaFoeIndex(attacker, entries);
}

/**
 * The window's list: every target as a candidate for the foe, with the one preselected. Empty unless the attack is judged by the
 * foe and has two or more targets.
 * @param {object} attacker
 * @param {object|null} item
 * @param {Array<{ actor: object, token: object|null }>} entries
 * @param {{ isArea: boolean, ref?: string|null }} p `ref`: the foe a caller named (`options.areaFoe`)
 * @returns {{ foes: Array<{ ref: string, name: string, img: string }>, selected: string }}
 */
export function areaFoeChoices(attacker, item, entries, { isArea, ref = null }) {
  if (!judgesAreaByFoe(item, { isArea }) || entries.length < 2) return { foes: [], selected: '' };
  const foes = entries.map(e => ({
    ref: refsOf(e)[0] ?? '',
    name: String(e.token?.name ?? e.actor?.name ?? ''),
    img: String(e.actor?.img ?? '')
  }));
  return { foes, selected: foes[areaFoeIndex(attacker, entries, ref)]?.ref ?? '' };
}

const identityOf = (row) => ({ actor: row.actor, actorId: row.actorId, actorName: row.actorName, tokenId: row.tokenId });

/**
 * One row of an area judged by the foe: the neighbour's own row, rewritten from the foe's verdict.
 * A miss on the foe misses everyone; a hit lands on everyone, except that an Auto-Hit whose Evade is rolled later (a mob's attack on a
 * crawler, a vehicle's driver) keeps its own row.
 * `recordDC` and `recordBonus` are what the check record keeps for it: the foe's, so an assist, a reroll and the Amazing
 * Success at the apply judge it as the foe is judged.
 * @param {object} own the neighbour's row as the resolver built it
 * @param {object} foe the chosen foe's row
 * @returns {object}
 */
export function areaNeighbourRow(own, foe) {
  if (foe.isHit === true && own.outcome === 'Auto-Hit') return { ...own, areaJudged: true };
  return {
    ...identityOf(own),
    targetDC: own.targetDC,
    isHit: foe.isHit === true,
    diff: foe.diff,
    outcome: foe.outcome,
    outcomeId: foe.outcomeId,
    areaJudged: true,
    recordDC: foe.targetDC,
    recordBonus: foe.toHitBonus ?? 0
  };
}

/**
 * The targets the range gate measures. Under the book rule only the chosen foe is "within range as usual"; the others are wherever
 * the area reaches. Every target otherwise.
 * @param {object} attacker
 * @param {object|null} item
 * @param {Array<{ actor: object, token: object|null }>} entries
 * @param {{ isArea: boolean, ref?: string|null }} p
 * @returns {Array<{ actor: object, token: object|null }>}
 */
export function areaRangeTargets(attacker, item, entries, { isArea, ref = null }) {
  if (entries.length < 2 || !judgesAreaByFoe(item, { isArea })) return entries;
  return [entries[areaFoeIndex(attacker, entries, ref)]];
}
