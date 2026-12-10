/**
 * Item summary blocks for the two loot types a table must not read freely: a trap's mechanics and a loot box's prizes
 * (10.60b, Questions 3965 (a), 4653, 4821 (b), 4822 (a)). Each applies only to a viewer who may read it: a trap to a GM or a crawler
 * with any trap Skill (`viewer.trapReader`), a box's prizes to a GM or the author drafting it (`viewer.isGM`, `viewer.drafting`).
 * A surface with no viewer (chat cards, the PDF) prints nothing.
 * Strings live under `COG.ItemSummary.TrapBox` in lang/en.json; the defaults below are identical (a test checks it).
 */
import { itemLine, t, conditionName, defineItemSummaryTemplates, str, num, integer, humanizeId } from './shared.mjs';
import { isLootBoxType } from '../../models/items/loot-model.mjs';
import { TRAP_LOOT_TYPE } from '../../data/tag-vocabulary.mjs';
import { lootBoxName } from '../../documents/actor/loot-box-entries.mjs';
import { sanitizeLootBox } from '../../data/loot-box-rows.mjs';
import { cleanTagQuery } from '../tag/tag-query.mjs';
import { getTagDefinition } from '../../data/tag-definitions.mjs';

const K = 'COG.ItemSummary.TrapBox.';

defineItemSummaryTemplates({
  [`${K}TrapFind`]: 'Finding it: Difficulty {dc}',
  [`${K}TrapFindMaker`]: "Finding it: Difficulty worked out from its maker's Int",
  [`${K}TrapAvoidStat`]: 'Avoid it with a {stat} Stat Check{dc}',
  [`${K}TrapAvoidEvade`]: 'Avoid it with an Evade{dc}',
  [`${K}TrapAvoidSkill`]: 'Avoid it with a Skill Check ({tags}){dc}',
  [`${K}TrapAvoidNone`]: 'No check avoids it',
  [`${K}TrapAvoidDc`]: ', Difficulty {dc}',
  [`${K}TrapDisarm`]: 'Disarm it with {checks} successful {checkUnit} ({tags}){dc}',
  [`${K}TrapDisarmAny`]: 'Disarm it with {checks} successful {checkUnit}{dc}',
  [`${K}TrapDisarmDc`]: ', Difficulty {dc}',
  [`${K}TrapCheckOne`]: 'check',
  [`${K}TrapCheckMany`]: 'checks',
  [`${K}TrapDamage`]: 'Deals {dice}',
  [`${K}TrapDamageTyped`]: 'Deals {dice} {type}',
  [`${K}TrapDicePerFloor`]: '{die} per Floor number',
  [`${K}TrapDegreeSuccess`]: 'On a Success: {names}',
  [`${K}TrapDegreeFail`]: 'On a Fail: {names}',
  [`${K}TrapDegreeMajorFail`]: 'On a Major Fail: {names}',
  [`${K}TrapDegreeCriticalFail`]: 'On a Critical Fail: {names}',
  [`${K}TrapCollapse`]: 'Takes {hours} hours off the Time to Floor Collapse',
  [`${K}TrapAlarm`]: 'Raises an alarm',
  [`${K}TrapArea`]: 'Hits everyone in its area',
  [`${K}TrapRearms`]: 'Rearms',
  [`${K}TrapSplash`]: '+{feet} ft Splash: half damage',
  [`${K}TrapTargeted`]: 'Springs only for one creature, picked when it is placed',
  [`${K}BoxGold`]: 'Gold: {formula}',
  [`${K}BoxItem`]: 'Item: {name}',
  [`${K}BoxItemMany`]: 'Item: {name} x{quantity}',
  [`${K}BoxTome`]: 'Tome: {name} at Rank {rank}',
  [`${K}BoxTomeRolled`]: 'Tome: {name}, its Rank rolled as {formula}',
  [`${K}BoxTable`]: 'Roll {table}',
  [`${K}BoxTableTimes`]: 'Roll {table} {times} times',
  [`${K}BoxMagicItem`]: "A magic item of the box's tier",
  [`${K}BoxMagicItemTier`]: 'A magic item of tier {tier}',
  [`${K}BoxChoice`]: "The opener's pick of {tags}",
  [`${K}BoxOther`]: 'Prize: {name}',
  [`${K}BoxParty`]: '{line} (party of {band})',
  [`${K}BoxPartyFrom`]: '{n} or more',
  [`${K}BoxPartyTo`]: 'up to {n}',
  [`${K}BoxPartyBoth`]: '{from} to {to}',
  [`${K}BoxWaits`]: 'Waits for the GM to fill it'
});

const sysOf = (item) => (item?.system && typeof item.system === 'object' ? item.system : {});
const isLoot = (item) => item?.type === 'loot';
const tagLabel = (id) => getTagDefinition(id)?.label || humanizeId(id);
const tagList = (raw) => {
  const q = cleanTagQuery(raw);
  return [...q.all, ...q.any].map(tagLabel).join(', ');
};
const whole = (v) => Math.max(0, Math.trunc(num(v)) || 0);

/** The trap's debuff degrees, in the order a victim meets them, with the line each reads as. */
const TRAP_DEGREES = Object.freeze([
  ['onSuccess', 'TrapDegreeSuccess'],
  ['onFail', 'TrapDegreeFail'],
  ['onMajorFail', 'TrapDegreeMajorFail'],
  ['onCriticalFail', 'TrapDegreeCriticalFail']
]);

/** The die a blank trap damage line rolls per Floor number: a d6, or the d10 `effects.dieFaces` asks for (p. 193, p. 269). */
const trapDie = (fx) => (integer(fx?.dieFaces) === 10 ? 'd10' : 'd6');

function trapAvoidLine(avoid) {
  const dc = Number.isFinite(Number(avoid?.dc)) && avoid.dc !== null ? t(`${K}TrapAvoidDc`, { dc: Math.trunc(Number(avoid.dc)) }) : '';
  switch (avoid?.mode) {
    case 'none': return t(`${K}TrapAvoidNone`);
    case 'evade': return t(`${K}TrapAvoidEvade`, { dc });
    case 'skill': return t(`${K}TrapAvoidSkill`, { tags: tagList(avoid.query) || '?', dc });
    default: return t(`${K}TrapAvoidStat`, { stat: str(avoid?.stat).toUpperCase() || 'DEX', dc });
  }
}

const lootTrap = {
  id: 'loot-trap',
  group: 'effect',
  applies: (item, ctx) => isLoot(item) && str(sysOf(item).lootType) === TRAP_LOOT_TYPE && ctx?.viewer?.trapReader === true,
  describe(item, ctx) {
    const trap = sysOf(item).trap && typeof sysOf(item).trap === 'object' ? sysOf(item).trap : {};
    const fx = trap.effects && typeof trap.effects === 'object' ? trap.effects : {};
    const lines = [];
    const dc = trap.dc === null || trap.dc === undefined || trap.dc === '' ? null : Number(trap.dc);
    lines.push(itemLine('mod', dc !== null && Number.isFinite(dc) ? t(`${K}TrapFind`, { dc: Math.trunc(dc) }) : t(`${K}TrapFindMaker`), 'system.trap.dc'));
    lines.push(itemLine('save', trapAvoidLine(trap.avoid), 'system.trap.avoid'));
    const disarm = trap.disarm && typeof trap.disarm === 'object' ? trap.disarm : {};
    const checks = Math.max(1, whole(disarm.checks));
    const disarmDc = disarm.dc === null || disarm.dc === undefined || disarm.dc === '' || !Number.isFinite(Number(disarm.dc)) ? '' : t(`${K}TrapDisarmDc`, { dc: Math.trunc(Number(disarm.dc)) });
    const tags = tagList(disarm.query);
    lines.push(itemLine('mod', t(`${K}${tags ? 'TrapDisarm' : 'TrapDisarmAny'}`, {
      checks, checkUnit: t(`${K}${checks === 1 ? 'TrapCheckOne' : 'TrapCheckMany'}`), tags, dc: disarmDc
    }), 'system.trap.disarm'));
    // '0' is no damage line; blank is one die per Floor number (p. 269)
    const typed = str(fx.dice);
    if (typed !== '0') {
      const dice = typed || t(`${K}TrapDicePerFloor`, { die: `1${trapDie(fx)}` });
      const type = str(fx.damageType);
      lines.push(itemLine('damage', type ? t(`${K}TrapDamageTyped`, { dice, type }) : t(`${K}TrapDamage`, { dice }), 'system.trap.effects.dice'));
    }
    for (const [key, textKey] of TRAP_DEGREES) {
      const ids = (Array.isArray(fx[key]) ? fx[key] : []).filter((id) => typeof id === 'string' && id.trim());
      if (ids.length) lines.push(itemLine('debuff', t(`${K}${textKey}`, { names: ids.map((id) => conditionName('debuffs', id, ctx)).join(', ') }), `system.trap.effects.${key}`));
    }
    const hours = whole(fx.collapseHours);
    if (hours > 0) lines.push(itemLine('timing', t(`${K}TrapCollapse`, { hours }), 'system.trap.effects.collapseHours'));
    if (fx.alarm === true) lines.push(itemLine('mod', t(`${K}TrapAlarm`), 'system.trap.effects.alarm'));
    if (trap.area === 'region') lines.push(itemLine('area', t(`${K}TrapArea`), 'system.trap.area'));
    if (trap.rearm === 'rearms') lines.push(itemLine('timing', t(`${K}TrapRearms`), 'system.trap.rearm'));
    const splash = whole(trap.splash);
    if (splash > 0) lines.push(itemLine('area', t(`${K}TrapSplash`, { feet: splash }), 'system.trap.splash'));
    if (trap.targeted === true) lines.push(itemLine('mod', t(`${K}TrapTargeted`), 'system.trap.targeted'));
    return lines;
  }
};

/** A row's party band as words ("3 or more", "up to 4", "2 to 4"), '' with no bound. */
function partyBand(row) {
  const from = whole(row.partyMin);
  const to = whole(row.partyMax);
  if (from && to) return t(`${K}BoxPartyBoth`, { from, to });
  if (from) return t(`${K}BoxPartyFrom`, { n: from });
  if (to) return t(`${K}BoxPartyTo`, { n: to });
  return '';
}

function prizeText(row) {
  const name = row.name || humanizeId(row.identifier) || '';
  switch (row.kind) {
    case 'gold': return t(`${K}BoxGold`, { formula: row.formula });
    case 'item': return row.quantity > 1 ? t(`${K}BoxItemMany`, { name, quantity: row.quantity }) : t(`${K}BoxItem`, { name });
    case 'spell': return row.formula ? t(`${K}BoxTomeRolled`, { name, formula: row.formula }) : t(`${K}BoxTome`, { name, rank: row.rank ?? 1 });
    case 'table': {
      const table = row.name || row.tableKey || '?';
      const times = row.times || '';
      return times && times !== '1' ? t(`${K}BoxTableTimes`, { table, times }) : t(`${K}BoxTable`, { table });
    }
    case 'magicItem': return row.tier ? t(`${K}BoxMagicItemTier`, { tier: row.tier }) : t(`${K}BoxMagicItem`);
    case 'choice': return t(`${K}BoxChoice`, { tags: tagList(row.query) || '?' });
    default: return t(`${K}BoxOther`, { name: row.kind });
  }
}

const lootBoxContents = {
  id: 'loot-box-contents',
  group: 'reward',
  applies: (item, ctx) => isLoot(item) && isLootBoxType(sysOf(item).lootType) && (ctx?.viewer?.isGM === true || ctx?.viewer?.drafting === true),
  describe(item) {
    const box = sanitizeLootBox(sysOf(item).box);
    const lines = [itemLine('reward', lootBoxName(box.tier, box.kind), 'system.box.tier')];
    box.contents.forEach((row, i) => {
      const band = partyBand(row);
      const text = prizeText(row);
      lines.push(itemLine('reward', band ? t(`${K}BoxParty`, { line: text, band }) : text, `system.box.contents.${i}`));
    });
    if (box.whenEmpty === 'keep') lines.push(itemLine('reward', t(`${K}BoxWaits`), 'system.box.whenEmpty'));
    return lines;
  }
};

/** @type {ReadonlyArray<import('./shared.mjs').ItemSummaryBlock>} */
export const BLOCKS = Object.freeze([lootTrap, lootBoxContents]);
