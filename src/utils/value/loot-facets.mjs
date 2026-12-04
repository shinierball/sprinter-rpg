/**
 * The value facets of what only loot carries: a trap item's effects, priced as an explosive's are (its dice in d6, the
 * debuffs its degrees land, core p. 269), and the god a scroll of prayer adds (a minor benefit, core pp. 159 and 163).
 * A trap is used up when it springs unless it rearms. Registered at import.
 */
import { registerValueFacet } from './value-facets.mjs';
import { effect, list, text } from './core-facets.mjs';
import { debuffWorth } from './condition-worth.mjs';
import { diceBonusLevel, areaLevel, tierLevel } from '../../data/rules/value-rules.mjs';
import { areaFootprint, FEET_PER_SPACE } from '../area/area-geometry.mjs';

/** The loot type id of a trap item (`LOOT_TYPE_CHOICES`, as core-facets spells the others); `rearms` is the `trap.rearm` choice that keeps it armed. */
const TRAP_LOOT_TYPE = 'trap';
const REARMS = 'rearms';
const REGION_AREA = 'region';
/** A trap that hits everyone in its Region is priced as a 5 ft Blast radius: the placed Region's size is not on the item. */
const REGION_BLAST_FEET = FEET_PER_SPACE;
/** How a trap's debuff lists share the worth of a debuff: each worse degree of failure is rarer (core p. 80). */
const DEGREE_SHARES = Object.freeze([['onFail', 1], ['onMajorFail', 0.5], ['onCriticalFail', 0.25]]);

registerValueFacet({
  id: 'trap',
  order: 56,
  appraise(data, ctx) {
    if (data?.type !== 'loot' || text(data.system?.lootType) !== TRAP_LOOT_TYPE) return null;
    const effects = data.system?.trap?.effects ?? {};
    const mode = text(data.system?.trap?.rearm) === REARMS ? { use: 'lasting', uses: 1 } : { use: 'single', uses: 1 };
    const out = [];
    // A blank line is one d6 a Floor, read at the proposed Floor; '0' is no damage line.
    const dice = text(effects.dice);
    const formula = dice === '' ? `${ctx.prices.trapFloorDice}d6` : dice;
    // The dice and the area are one effect, as an explosive's are (core p. 226): their levels add.
    const everyone = text(data.system?.trap?.area) === REGION_AREA;
    const damage = diceBonusLevel(formula) + (everyone ? areaLevel(areaFootprint({ size: 'radius', regionKind: 'burst', distance: REGION_BLAST_FEET })) : 0);
    if (damage > 0) out.push(effect('trapDice', `Trap damage ${formula}${everyone ? ' to everyone in its Region' : ''}`, damage, 'other', mode));
    for (const [key, share] of [...DEGREE_SHARES, ['onSuccess', ctx.prices.conditionShare]]) {
      list(effects[key]).map(text).filter(Boolean).forEach((ref, i) => {
        const source = `trap.effects.${key}[${i}]`;
        const worth = debuffWorth(ref, ctx);
        out.push(worth ? effect(source, `${worth.label} (${key})`, worth.level * share, 'other', mode) : { source, label: ref, unpriced: true });
      });
    }
    return out;
  }
});

registerValueFacet({
  id: 'deity',
  order: 57,
  appraise(data, ctx) {
    if (data?.type !== 'loot' || !text(data.system?.deity)) return null;
    // It adds a god for good: a lasting minor benefit, whatever the god.
    return [effect('deity', `Adds a god: ${text(data.system.deity)}`, tierLevel('minor', ctx.prices), 'other', { use: 'lasting', uses: 1 })];
  }
});
