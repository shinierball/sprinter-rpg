/**
 * Display helpers for attack rows on the crawler sheet.
 * Re-exported from `src/sheets/crawler-sheet.mjs`.
 */
import { resolveAttackToHit } from '../../utils/attack/to-hit-display.mjs';
import { cooldownBadge } from '../../utils/time/cooldown-badge.mjs';
import { currentTimeContext } from '../../documents/actor/dungeon-time.mjs';
import { attackEffectsText } from '../../utils/attack/attack-mechanics.mjs';
import { conditionLabel } from '../../documents/actor/condition-data.mjs';
import { attackDamageDisplay } from '../../utils/damage/damage-parts.mjs';
import { reloadText, magazineReadout, showsReloadBadge } from '../../documents/item/weapon-reload.mjs';
import { ammunitionReadout } from '../../documents/item/ammunition.mjs';
import { resolveWeaponSkills } from '../../documents/actor/weapon-skills.mjs';
import { healthGateOf, healthGateHolds, healthGateText } from '../../utils/attack/health-gate.mjs';

/**
 * Prepares consistent display properties for attack table rows
 * (supporting both native attack items and equipped weapon gear).
 * @param {object} item 
 * @param {object} actor 
 * @returns {object}
 */
export function prepareAttackDisplay(item, actor) {
  const sys = item.system || {};
  const isGear = item.type === 'gear';
  // To-Hit: the roll's stat and everything the roll would add with no toggle ticked (3.10), shared with the attack profiles
  const { toHitRank, toHitStat, hit } = resolveAttackToHit(item, actor);

  // Gear weapons get their badge from the inventory context; an attack item gets it here.
  if (item.type === 'attack' && actor) item.cooldownBadge = cooldownBadge(actor, item, currentTimeContext(actor));
  item.toHitStat = toHitStat;
  item.statMod = hit.statMod;
  item.toHitRank = toHitRank;
  item.toHitMod = hit.total;
  item.toHitDiceParts = hit.diceParts;
  item.displayToHitStat = toHitStat.toUpperCase();
  item.displayToHitRank = toHitRank;
  item.displayToHit = `${item.displayToHitStat} (${toHitRank})`;
  item.toHitFormula = hit.formula;
  item.displayToHitFormula = hit.formula;

  // Damage formula display
  item.displayDamage = attackDamageDisplay(item, actor);

  item.displayEffects = attackEffectsText(item, { labelOf: conditionLabel });
  item.isWeaponGear = isGear;
  item.isAttackEquipped = sys.equipped !== false;
  // Only a weapon or an attack item can be stowed; a Skill's own attack is always ready and has nothing to toggle
  item.canStow = isGear || item.type === 'attack';
  // A weapon marked as needing its reload shows the badge (derived readout of the item flag)
  item.reloadBadge = showsReloadBadge(item) ? reloadText('COG.Reload.Badge') : '';
  // An attack gated at a share of the Health Bar shows a badge while its owner has more Health than that (derived readout)
  const gate = actor ? healthGateOf(item) : null;
  item.healthGateBadge = gate !== null && !healthGateHolds(actor.system?.attributes?.hp, gate) ? healthGateText('COG.HealthGate.Badge', { n: gate }) : '';

  // What the weapon's matching ammunition stacks add up to (derived readout)
  const hitSkill = isGear && actor ? resolveWeaponSkills(actor, item).matchingSkill : null;
  item.magazineReadout = magazineReadout(item, hitSkill);
  item.ammunitionReadout = actor ? ammunitionReadout(actor, item, hitSkill) : '';

  const favor = typeof actor?.getAiFavorRating === 'function' ? actor.getAiFavorRating(item) : null;
  item.favorConditional = favor?.conditional ?? [];

  return item;
}
