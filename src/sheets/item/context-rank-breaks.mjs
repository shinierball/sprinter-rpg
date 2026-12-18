/** The rank-break cards the skill and spell sheets share: one entry per milestone, every option precomputed. */
import { RANK_BREAK_THRESHOLDS } from '../../data/tag-vocabulary.mjs';
import { pickOptions, RANK_DICE_SOURCES } from '../../utils/ui/field-options.mjs';
import { formatRankBreak, rankBreakHasEffect } from '../../utils/skill/rank-breaks.mjs';
import { SKILL_MAX_RANK, SKILL_SOFT_CAP } from '../../utils/skill/rank-limits.mjs';
import { buildRankBreakTagText, buildRankBreakViews, statSizeView } from './context-common.mjs';
import { conditionRefName } from '../../utils/item-describer/shared.mjs';

/** Words that differ between the two sheets (examples in placeholders, lang keys for the rest). */
const KIND_WORDS = Object.freeze({
  skill: {
    damageDicePlaceholder: '2d4',
    buffsPlaceholder: 'e.g. Fire Resistance, +2 STR',
    damageTypeBlankKey: 'COG.AbilitySheet.RankBreaks.SkillDamageType',
    notesPlaceholderKey: 'COG.AbilitySheet.RankBreaks.SkillNotesPlaceholder',
    checkBonusKey: 'COG.AbilitySheet.RankBreaks.SkillCheckBonus'
  },
  spell: {
    damageDicePlaceholder: '1d6',
    buffsPlaceholder: 'e.g. Fire Resistance, +2 INT',
    damageTypeBlankKey: 'COG.AbilitySheet.RankBreaks.SpellDamageType',
    notesPlaceholderKey: 'COG.AbilitySheet.RankBreaks.SpellNotesPlaceholder',
    checkBonusKey: 'COG.AbilitySheet.RankBreaks.SpellCheckBonus'
  },
  weapon: {
    damageDicePlaceholder: '1d6',
    buffsPlaceholder: 'e.g. Fire Resistance, +2 STR',
    damageTypeBlankKey: 'COG.AbilitySheet.RankBreaks.WeaponDamageType',
    notesPlaceholderKey: 'COG.AbilitySheet.RankBreaks.WeaponNotesPlaceholder',
    checkBonusKey: 'COG.AbilitySheet.RankBreaks.WeaponCheckBonus'
  }
});

const loc = (key, data) => {
  const i18n = globalThis.game?.i18n;
  return (data ? i18n?.format?.(key, data) : i18n?.localize?.(key)) ?? key;
};
const BREAK_LANG = 'COG.AbilitySheet.RankBreaks';

/** A break's Rank as a whole number of 1 or more, or null when it has none (it is never reached). */
const wholeRank = (tier) => {
  const n = Math.trunc(Number(tier?.rank));
  return Number.isFinite(n) && n >= 1 ? n : null;
};

/** The card's colour token by Rank band: up to 5, up to 10, up to 15, beyond (and a break with no Rank). */
function toneOf(rank) {
  if (rank === null || rank > SKILL_SOFT_CAP) return 'warning';
  if (rank <= 5) return 'success';
  return rank <= 10 ? 'info' : 'magic';
}

/** The badges a break carries; each one shows and explains, none blocks (Directive 2). */
function badgesOf(rank, rankCounts) {
  const badges = [];
  const add = (id, word, icon) => badges.push({ id, icon, label: loc(`${BREAK_LANG}.${word}`), tooltip: loc(`${BREAK_LANG}.${word}Hint`) });
  if (rank === null) add('noRank', 'NoRank', 'fa-circle-question');
  else {
    if (rank > SKILL_SOFT_CAP) add('sixthFloor', 'SixthFloor', 'fa-stairs');
    if (rank > SKILL_MAX_RANK) add('aboveTwenty', 'AboveTwenty', 'fa-arrow-up');
    if (rankCounts.get(rank) > 1) add('sharedRank', 'SharedRank', 'fa-clone');
  }
  return badges;
}

/** The Rank damage timing choices of a spell's break (`hit` = with the hit, `roundEnd` = at the end of the round). */
const RANK_DAMAGE_TIMINGS = Object.freeze([
  { id: 'hit', label: `${BREAK_LANG}.TimingHit` },
  { id: 'roundEnd', label: `${BREAK_LANG}.TimingRoundEnd` }
]);

/**
 * A spell break's cast-option rows and Rank damage timing select, precomputed (Principle 5): one entry per stored option
 * with its index, number inputs as text ('' = Mana unchanged) and debuff pills, plus the debuff picker's options.
 */
function castOptionsView(tier, availableDebuffs) {
  const list = Array.isArray(tier.castOptions) ? tier.castOptions : [];
  const debuffOptions = (Array.isArray(availableDebuffs) ? availableDebuffs : [])
    .map((deb) => ({ value: String(deb?.system?.identifier ?? ''), label: String(deb?.name ?? '') }))
    .filter((o) => o.value);
  return {
    showCastOptions: true,
    rankDamageTimingOptions: pickOptions(RANK_DAMAGE_TIMINGS.map(({ id, label }) => ({ id, label: loc(label) })), tier.rankDamageTiming === 'roundEnd' ? 'roundEnd' : 'hit'),
    castOptionRows: list.map((o, index) => ({
      index,
      id: String(o?.id ?? ''),
      label: String(o?.label ?? ''),
      manaCost: o?.manaCost == null ? '' : o.manaCost,
      damageBonus: Number(o?.damageBonus) || 0,
      rankDamageDice: Number(o?.rankDamageDice) || 0,
      replacesDamage: o?.replacesDamage === true,
      debuffPills: (Array.isArray(o?.debuffs) ? o.debuffs : []).map((ref) => ({ ref, label: conditionRefName(ref) })),
      debuffOptions
    }))
  };
}

/** The Add control: milestone chips for the book Ranks no break uses yet, and the Rank its number input starts at. */
function addControl(ranks) {
  const used = new Set(ranks);
  const milestones = Object.values(RANK_BREAK_THRESHOLDS);
  return {
    chips: milestones.filter((rank) => !used.has(rank)).map((rank) => ({ rank, title: loc(`${BREAK_LANG}.AddChipTitle`, { rank }) })),
    nextRank: Math.max(milestones[0], ...ranks.map((rank) => rank + 1))
  };
}

/**
 * The rank-break cards of a sheet, for every type that stores breaks (spell, skill, gear, attack): one card per stored break, sorted by its own Rank (a break with none last, then by id), each with badges, a
 * one-line text and the shared fields, plus the Add control. Sets `context.rankBreakCards` and `context.rankBreakAdd`.
 * `context.rankBreaksOpen` is the sheet's per-card open state (a Map
 * from id to boolean); a break with nothing set yet starts open, one with effects closed.
 * @param {object} context render context
 * @param {object} item the item that stores `rankBreaks`
 * @returns {Array<object>} the cards
 */
export function buildRankBreakCards(context, item) {
  const stored = context.system.rankBreaks && typeof context.system.rankBreaks === 'object' ? context.system.rankBreaks : {};
  const entries = Object.entries(stored).filter(([, tier]) => tier && typeof tier === 'object')
    .map(([key, tier]) => ({ key, tier, rank: wholeRank(tier) }))
    .sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const keys = Object.fromEntries(entries.map((e) => [e.key, 0]));
  buildRankBreakTagText(context, keys);
  buildRankBreakViews(context, keys);
  const rankCounts = new Map();
  for (const { rank } of entries) if (rank !== null) rankCounts.set(rank, (rankCounts.get(rank) ?? 0) + 1);
  const words = KIND_WORDS[item.type === 'skill' || item.type === 'spell' ? item.type : 'weapon'];
  const open = context.rankBreaksOpen instanceof Map ? context.rankBreaksOpen : new Map();
  context.rankBreakAdd = addControl(entries.map((e) => e.rank).filter((r) => r !== null));
  context.rankBreakCards = entries.map(({ key, tier, rank }) => {
    const hasEffect = rankBreakHasEffect(tier);
    return {
      key,
      rank,
      tone: toneOf(rank),
      icon: rank !== null && rank > SKILL_SOFT_CAP ? 'fa-trophy' : 'fa-medal',
      open: open.has(key) ? open.get(key) === true : !hasEffect,
      hasEffect,
      headerText: formatRankBreak(tier, '') || loc(`${BREAK_LANG}.${hasEffect ? 'EffectsSet' : 'NothingSet'}`),
      badges: badgesOf(rank, rankCounts),
      data: tier,
      // The same object, not a copy: the timing Override views are added to it after the cards are built.
      view: item.type === 'spell' ? Object.assign((context.rankBreakViews[key] ??= {}), castOptionsView(tier, context.availableDebuffs)) : context.rankBreakViews[key],
      tagText: context.rankBreakTagText[key],
      statSize: { radius: statSizeView(tier.area?.radiusPlus, `system.rankBreaks.${key}.area.radiusPlus`), range: statSizeView(tier.rangePlus, `system.rankBreaks.${key}.rangePlus`) },
      diceSourceOptions: pickOptions(RANK_DICE_SOURCES, tier.rankDiceSource || 'attack'),
      ...words
    };
  });
  return context.rankBreakCards;
}
