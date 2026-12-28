/**
 * The Floor a mob counts (house rule): the world Floor plus the AI Imbalance stage's `mobFloorBonus`.
 * Nothing is stored; the number is derived each time the mob prepares. A crawler never takes the bonus.
 */
import { getCurrentFloor } from './current-floor.mjs';
import { currentImbalance } from '../imbalance/imbalance-setting.mjs';
import { RULE_FLAGS, tagsWithFlag } from '../tag/tag-behaviour.mjs';

/**
 * Whether the mob's own tags (its derived tag set, else its stored tags) hold a tag with the `imbalance-proof` rule
 * flag: the GM's override for a story mob or a set-piece boss. Read from the mob itself, not its items or buffs, and
 * safe while the mob is still preparing.
 */
function isImbalanceProof(actor) {
  const system = actor?.system;
  const own = system?.tagSet?.has ? system.tagSet : new Set(Array.isArray(system?.tags) ? system.tags : []);
  for (const tag of tagsWithFlag(RULE_FLAGS.imbalanceProof)) if (own.has(tag)) return true;
  return false;
}

/**
 * The Floor bonus the dial gives this actor: the stage's `mobFloorBonus` for a mob without the proof tag, else 0.
 * @param {object} actor
 * @param {{ mobFloorBonus: number }} [stage] the stage to read (default the dial's current one)
 * @returns {number}
 */
export function mobFloorBonus(actor, stage = currentImbalance().stage) {
  if (actor?.type !== 'mob' || isImbalanceProof(actor)) return 0;
  return Number(stage?.mobFloorBonus) || 0;
}

/**
 * The Floor this mob counts: the world Floor plus its bonus.
 * @param {object} actor
 * @param {number} [worldFloor]
 * @returns {number}
 */
export function mobFloor(actor, worldFloor = getCurrentFloor()) {
  return worldFloor + mobFloorBonus(actor);
}

/**
 * The Floor a roll counts on this actor's behalf: a mob's Floor (the dial's bonus included). A crawler, or any actor that is
 * not a mob, counts the world Floor.
 * @param {object} actor
 * @param {number} [worldFloor]
 * @returns {number}
 */
export function countedFloorOf(actor, worldFloor = getCurrentFloor()) {
  return mobFloor(actor, worldFloor);
}

/**
 * Whether this actor's attack card folds the Floor into its Evade base ("Base 17", never "Base 14 + Floor 3"): a mob, at every
 * stage, so the shape of the line does not give the stage away. A crawler's card never folds.
 * @param {object} actor
 * @returns {boolean}
 */
export function foldsFloorIntoBase(actor) {
  return actor?.type === 'mob';
}

/**
 * The attribute an Evade button carries when its attacker's Floor is folded (so its Major Fail lines name no Floor); '' otherwise.
 * One spelling for the attack card's button and the Taunter's interrupt button.
 * @param {boolean} folds `foldsFloorIntoBase(attacker)`
 * @returns {string}
 */
export function foldFloorAttr(folds) {
  return folds ? ' data-fold-floor="true"' : '';
}
