/**
 * The value facets of a weapon's body and of tags: what a gear item's own damage dice, stat and type, grip, Critical Hit
 * multiplier and Armor-Piercing add to its worth (`weapon`), and what the tags it carries are worth (`tags`: a tag's `price`
 * block, and the modifier rows its definition carries, priced like the item's own rows).
 *
 * A weapon's dice are priced against the dice of its Skill (its first `associatedSkills` entry the catalog knows, else
 * a d6, the bronze weapon of core p. 116), on the d6 scale of core p. 226. Drawbacks are negative (a grip that needs both
 * hands); the total still stops at 0 (`appraiseItem`). Registered at import, like `core-facets.mjs`.
 */
import { ROW_ARRAYS } from '../row-kinds.mjs';
import { registerValueFacet } from './value-facets.mjs';
import { effect, list, text, isItem, appraiseRow } from './core-facets.mjs';
import { diceBonusLevel, buildPointLevel, ARMOR_PIERCING_LEVEL } from '../../data/rules/value-rules.mjs';
import { COG_BENEFIT_TIERS } from '../../data/rules/point-build-tiers.mjs';
import { tagPrice } from '../../data/rules/tag-price.mjs';
import { rowShare } from './condition-worth.mjs';
import { DEFAULT_CRIT_MULTIPLIER } from '../../documents/actor/actor-constants.mjs';

const GRIP_LEVEL_KEY = Object.freeze({ two_handed: 'twoHanded', two_handed_disadv_1h: 'twoHandedOneHand' });

/** The first Skill an item names that the catalog knows, or null. */
function baselineSkill(sys, ctx) {
  for (const ref of list(sys?.associatedSkills)) {
    const skill = ctx.skillOf(text(ref));
    if (skill) return skill;
  }
  return null;
}

/** The dice level of the Skill's Base Damage, else the proposed baseline (a d6). */
function baselineDiceLevel(skill, ctx) {
  const dice = text(skill?.system?.baseDamage?.dice);
  return dice ? diceBonusLevel(dice) : ctx.prices.baselineDiceLevel;
}

const isNoStat = (stat) => !stat || stat === 'none';

/**
 * The dice level of a weapon's own Base Damage, else of its Skill's (else the proposed baseline): what a Critical Hit multiplier
 * and a rank break's dice change multiply.
 * @param {object} sys an item's `system`
 * @param {object} ctx the appraisal context
 * @returns {number}
 */
export function weaponDiceLevel(sys, ctx) {
  const ownDice = text(sys?.baseDamage?.dice);
  return ownDice ? diceBonusLevel(ownDice) : baselineDiceLevel(baselineSkill(sys, ctx), ctx);
}

// --- a weapon's body ----------------------------------------------------------------------------------------------------

registerValueFacet({
  id: 'weapon',
  order: 42,
  appraise(data, ctx) {
    if (data?.type !== 'gear') return null;
    const sys = data.system ?? {};
    const skill = baselineSkill(sys, ctx);
    const baseline = baselineDiceLevel(skill, ctx);
    const own = sys.baseDamage ?? {};
    const ownDice = text(own.dice);
    const out = [];

    if (ownDice) {
      const level = diceBonusLevel(ownDice) - baseline;
      if (level !== 0) out.push(effect('baseDamage.dice', `Own dice ${ownDice}`, level, 'other', { activated: true }));
    }
    const ownStat = text(own.stat);
    if (ownStat && skill) {
      const baseStat = text(skill.system?.baseDamage?.stat);
      if (isNoStat(baseStat) && !isNoStat(ownStat)) out.push(effect('baseDamage.stat', `Damage stat ${ownStat}`, ctx.prices.damageStat, 'other'));
      else if (!isNoStat(baseStat) && isNoStat(ownStat)) out.push(effect('baseDamage.stat', 'No damage stat', -ctx.prices.damageStat, 'other'));
    }
    const ownType = text(own.damageType);
    const baseType = text(skill?.system?.baseDamage?.damageType);
    if (ownType && baseType && ownType.toLowerCase() !== baseType.toLowerCase() && ctx.damageTypeRarity(ownType) === 'uncommon') {
      out.push(effect('baseDamage.damageType', `Damage type ${ownType}`, buildPointLevel(COG_BENEFIT_TIERS.minor.cost, ctx.prices), 'other'));
    }

    const gripKey = GRIP_LEVEL_KEY[text(sys.wieldMode)];
    if (gripKey) out.push(effect('wieldMode', 'Needs both hands', -ctx.prices[gripKey], 'other'));

    const crit = Math.floor(Number(sys.critMultiplier));
    if (crit > DEFAULT_CRIT_MULTIPLIER) {
      out.push(effect('critMultiplier', `Critical Hit x${crit}`, (crit - DEFAULT_CRIT_MULTIPLIER) * weaponDiceLevel(sys, ctx) * ctx.prices.momentCrit, 'other'));
    }
    if (sys.ignoreDR === true) out.push(effect('ignoreDR', 'Armor-Piercing', ARMOR_PIERCING_LEVEL, 'other'));
    return out;
  }
});

// --- tags ---------------------------------------------------------------------------------------------------------------

registerValueFacet({
  id: 'tags',
  order: 52,
  appraise(data, ctx) {
    if (!isItem(data)) return null;
    const sys = data.system ?? {};
    const out = [];
    [...new Set(list(sys.tags).map(text).filter(Boolean))].forEach((tagId, i) => {
      const def = ctx.tagDef(tagId);
      if (!def) return;
      const source = `tags[${i}]`;
      const price = tagPrice(def.price, 'item', ctx.prices);
      if (price && price.level !== 0) {
        const { level, category } = price;
        out.push(effect(source, text(def.label) || tagId, level, category));
      }
      const rows = def.rows && typeof def.rows === 'object' ? def.rows : {};
      for (const [arrayKey, array] of Object.entries(rows)) {
        if (!ROW_ARRAYS[arrayKey] || ROW_ARRAYS[arrayKey].modifierRows === false) continue;
        // A tag's row that applies only under a condition keeps the share of how often it does, as the item's own rows do.
        list(array).forEach((row, j) => {
          const share = row ? rowShare(row, ctx.prices) : 0;
          if (share > 0) out.push(...appraiseRow(arrayKey, row, `${source}.${arrayKey}[${j}]`, ctx, share));
        });
      }
    });
    return out;
  }
});
