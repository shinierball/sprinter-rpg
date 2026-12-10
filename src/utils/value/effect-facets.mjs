/**
 * The facets of item worth for what a gear item lands on others and carries on its bearer: the debuffs of its On Hit lists
 * (each worth its level times the share of how often its moment happens, core p. 79 and p. 224) and its persistent buffs and
 * debuffs (a persistent debuff is a curse, so it lowers the price). Entries are `{ source, label, bonusLevel, category, use }`
 * as the other facets give them; a debuff or buff that does not resolve is unpriced.
 */
import { registerValueFacet } from './value-facets.mjs';
import { debuffWorth, buffParts, momentShare } from './condition-worth.mjs';

const list = (value) => (Array.isArray(value) ? value : []);
const text = (value) => (typeof value === 'string' ? value.trim() : '');
const LASTING = Object.freeze({ use: 'lasting', uses: 1 });
const PICK_ONE = 'pickOne';

/** The lists of `system.onHit` that land debuffs: where each sits, its moment and how the moment reads in a label. */
const ON_HIT_LISTS = Object.freeze([
  { path: 'debuffs', mode: 'debuffMode', moment: 'hit', words: () => 'on a hit' },
  { path: 'evadeFail', moment: 'evadeFail', words: (block) => `on a failed Evade (${text(block?.degree) || 'major_fail'})` },
  { path: 'slotLoss', moment: 'slotLoss', words: (block) => `on losing ${Math.max(1, Number(block?.minSlotsLost) || 1)} slot(s) or more` },
  { path: 'crit', moment: 'crit', words: () => 'on a Critical Hit', always: true },
  { path: 'lethal', moment: 'lethal', words: () => "on the target's death" }
]);

/** A share as a short multiplier ("2", "0.25"). */
const shareText = (share) => String(Math.round(share * 1000) / 1000);

registerValueFacet({
  id: 'onHit',
  order: 46,
  appraise(data, ctx) {
    if (data?.type !== 'gear') return null;
    const onHit = data.system?.onHit;
    if (!onHit || typeof onHit !== 'object') return null;
    const gated = Number(onHit.debuffMinRank) > 0 ? ctx.prices.rankGatedShare : 1;
    const out = [];
    for (const { path, mode: modeKey, moment, words, always } of ON_HIT_LISTS) {
      const block = path === 'debuffs' ? onHit : onHit[path];
      const refs = list(path === 'debuffs' ? onHit.debuffs : block?.debuffs).map(text).filter(Boolean);
      if (!refs.length) continue;
      const pickOne = !always && (path === 'debuffs' ? onHit[modeKey] : block?.mode) === PICK_ONE;
      const share = momentShare(moment, ctx.prices, { degree: block?.degree, minSlotsLost: block?.minSlotsLost }) * gated;
      const priced = [];
      refs.forEach((ref, i) => {
        const source = `onHit.${path}[${i}]`;
        const worth = debuffWorth(ref, ctx);
        if (!worth) out.push({ source, label: ref, unpriced: true });
        else priced.push({ source, label: `${worth.label} ${words(block)} ×${shareText(share)}`, bonusLevel: worth.level * share, category: 'other', ...LASTING });
      });
      // A list the applier picks one from is worth its dearest entry.
      if (pickOne && priced.length) out.push(priced.reduce((best, entry) => (entry.bonusLevel > best.bonusLevel ? entry : best)));
      else out.push(...priced);
    }
    return out;
  }
});

registerValueFacet({
  id: 'persistent',
  order: 47,
  appraise(data, ctx) {
    // A Skill keeps buffs applied while it is held, as gear does while worn; it has no persistent debuffs.
    if (data?.type !== 'gear' && data?.type !== 'skill') return null;
    const out = [];
    list(data.system?.persistentBuffs).forEach((raw, i) => {
      const source = `persistentBuffs[${i}]`;
      const buff = buffParts(raw, ctx);
      if (!buff) out.push({ source, label: text(raw), unpriced: true });
      else {
        buff.parts.forEach(({ label, bonusLevel, category }) => out.push({ source, label: `${buff.label}: ${label}`, bonusLevel, category, ...LASTING }));
        buff.unpriced.forEach(({ label }) => out.push({ source, label: `${buff.label}: ${label}`, unpriced: true }));
      }
    });
    if (data.type === 'gear') list(data.system?.persistentDebuffs).forEach((raw, i) => {
      const source = `persistentDebuffs[${i}]`;
      const worth = debuffWorth(raw, ctx);
      if (!worth) out.push({ source, label: text(raw), unpriced: true });
      else out.push({ source, label: `${worth.label} carried`, bonusLevel: -worth.level, category: 'other', ...LASTING });
    });
    return out;
  }
});
