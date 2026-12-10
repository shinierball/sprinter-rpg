/**
 * The mob describer (10.62 D5, section 3): a `MobDraft` read as describer-shaped lines, one per section of its spec, each
 * with the path of the spec key it states (`system.level`, `system.attacks.0`), so a Workbench part joins the sentence of
 * the key it writes. The numbers are `draft.readouts()`'s, so a sentence and the creator's stat block are one calculation;
 * a row of attacks, traits or held items reads through the item describer, as the creator's `abilitySummaries` does.
 * Plain data and functions (no window), below the layering line.
 */
import { describeItem, summaryText } from '../../utils/item-describer/index.mjs';
import { itemLine, conditionName } from '../../utils/item-describer/shared.mjs';
import { findCatalogEntry } from '../../content/catalog-lookup.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { debuffIdentifier } from '../../utils/identifier.mjs';
import { buildTraitItem, UNNAMED_LOOT } from '../builders/mob-payload.mjs';
import { sizeName, sanitizeSizeId } from '../sizes.mjs';
import { MOB_STATS } from './draft.mjs';

/** The rulebook table a boss's Health Bars come from (Table 50) and a regular mob's (Table 51's Level rule). */
const BOSS_TABLE = 50;
const MOB_TABLE = 51;

/** The badge of a nature line whose debuff the catalog does not know. */
const UNKNOWN_BADGE = 'UNKNOWN';

/**
 * The words of each line, by lang key, for a `text` function that has no entry (headless tests, a catalogue not yet loaded).
 * `COG.MobDescribe.*`; the window's lang file carries the same strings when the bench ships.
 */
const TEMPLATES = Object.freeze({
  'COG.MobDescribe.Identity': 'Level {level} {size} {type}, made for Floor {floor}',
  'COG.MobDescribe.IdentityNoType': 'Level {level} {size}, made for Floor {floor}',
  'COG.MobDescribe.Boss': 'Boss: {tier} ({points} stat points per Level)',
  'COG.MobDescribe.Unique': 'Unique',
  'COG.MobDescribe.Minion': 'Minion',
  'COG.MobDescribe.Summoned': 'Summoned',
  'COG.MobDescribe.Stat.str': 'Strength',
  'COG.MobDescribe.Stat.dex': 'Dexterity',
  'COG.MobDescribe.Stat.con': 'Constitution',
  'COG.MobDescribe.Stat.int': 'Intelligence',
  'COG.MobDescribe.Stat.cha': 'Charisma',
  'COG.MobDescribe.StatLine': '{stat} {value} ({mod})',
  'COG.MobDescribe.HealthOne': '1 Health Bar of {hp} HP ({max} HP)',
  'COG.MobDescribe.HealthMany': '{bars} Health Bars of {hp} HP ({max} HP)',
  'COG.MobDescribe.HealthSet': '{health} (set; Table {table} gives {derived})',
  'COG.MobDescribe.Evade': 'Evade {base}, plus the Floor ({dc} on Floor {floor})',
  'COG.MobDescribe.Surprise': 'Surprise {base}, plus the Floor ({dc} on Floor {floor})',
  'COG.MobDescribe.DR': 'DR {base}, plus the Floor ({total} on Floor {floor})',
  'COG.MobDescribe.Set': '{line} (set; the rules give {derived})',
  'COG.MobDescribe.Move': 'Move {n} ft',
  'COG.MobDescribe.Step': 'Step {n} ft',
  'COG.MobDescribe.Mana': '{n} Mana',
  'COG.MobDescribe.ManaShort': '{line} (short of Mana: a held spell costs {cost})',
  'COG.MobDescribe.Nature': 'Made with: {name}',
  'COG.MobDescribe.Held': '{name}: {text}',
  'COG.MobDescribe.Loot': 'Drops {quantity} {name}',
  'COG.MobDescribe.LootValue': '{line} (worth {value})'
});

/** The default words: the lang catalogue when it has the key, else `TEMPLATES` (the one lookup, `langText`). */
const fallbackText = langText(TEMPLATES);

/** The words for a key: the caller's `text` when it knows the key, else the default template filled with `data`. */
function say(text, key, data = {}) {
  const out = typeof text === 'function' ? text(key, data) : undefined;
  if (typeof out === 'string' && out && out !== key) return out;
  return fallbackText(key, data);
}

/** A line with the row's own name beside it (a card row shows the name as its title). */
const rowLine = (kind, text, rowPath, name = '') => ({ ...itemLine(kind, text, rowPath), name });

/** The lines of a list of rows, each `{ index, ... }` kept at its stored index (a row the describer skips leaves its index unused). */
async function rowLines(rows, make) {
  const lines = [];
  for (const [index, row] of rows.entries()) {
    const line = await make(row, index);
    if (line) lines.push(line);
  }
  return lines;
}

/**
 * A describer's lines of an item's creation data as one text; never rejects (a row that will not describe reads as empty).
 * @param {object|null} item
 */
async function itemText(item) {
  if (!item) return '';
  try {
    return summaryText(await describeItem(item));
  } catch (err) {
    console.warn('Sprinter RPG | The mob describer could not describe an item:', err);
    return '';
  }
}

/**
 * The lines of a mob draft, in order: identity, billing, stats, health, Evade, Surprise, DR, speed, Mana, attacks, traits,
 * held items, nature, trophies. Every line carries a `rowPath` (the spec key it states, under `system.`); card rows add `name`.
 * `name`, the free tags, `description`, `aiDescription`, `notes` and `spells` have no line (the spec's exempt keys, see
 * `tests/workbench/mob-describer.test.mjs`).
 * @param {import('./draft.mjs').MobDraft} draft
 * @param {(key: string, data?: object) => string} [text] the words (`game.i18n.format`); a key it lacks reads as the default
 * @returns {Promise<Array<object>>}
 */
export async function describeMobDraft(draft, text) {
  const { spec } = draft;
  const r = draft.readouts();
  const lines = [];
  const add = (kind, string, rowPath) => lines.push(rowLine(kind, string, rowPath));

  const type = String(spec.creatureType ?? '').trim();
  const identity = { level: spec.level, size: sizeName(sanitizeSizeId(spec.size)), floor: spec.designFloor };
  add('tag', say(text, type ? 'COG.MobDescribe.Identity' : 'COG.MobDescribe.IdentityNoType', { ...identity, type }), 'system.level');

  if (r.isBoss) add('tag', say(text, 'COG.MobDescribe.Boss', { tier: r.tier?.label ?? spec.bossTier, points: r.tier?.statsPerLevel ?? '' }), 'system.bossTier');
  if (spec.isUnique) add('tag', say(text, 'COG.MobDescribe.Unique'), 'system.isUnique');
  if (spec.isMinion) add('tag', say(text, 'COG.MobDescribe.Minion'), 'system.isMinion');
  if (spec.isSummoned) add('tag', say(text, 'COG.MobDescribe.Summoned'), 'system.isSummoned');

  for (const key of MOB_STATS) {
    add('stat', say(text, 'COG.MobDescribe.StatLine', { stat: say(text, `COG.MobDescribe.Stat.${key}`), value: spec.abilities[key], mod: r.modLabels[key] }), `system.abilities.${key}`);
  }

  const health = say(text, r.bars.value === 1 ? 'COG.MobDescribe.HealthOne' : 'COG.MobDescribe.HealthMany', { bars: r.bars.value, hp: r.hpPerBar, max: r.maxHp });
  add('stat', r.bars.custom
    ? say(text, 'COG.MobDescribe.HealthSet', { health, table: r.isBoss ? BOSS_TABLE : MOB_TABLE, derived: r.bars.derived })
    : health, 'system.bars');

  for (const [key, rating, path] of [['Evade', r.evade, 'system.evadeBase'], ['Surprise', r.surprise, 'system.surpriseBase']]) {
    const line = say(text, `COG.MobDescribe.${key}`, { base: rating.base, dc: rating.dc, floor: r.floor });
    add('stat', rating.custom ? say(text, 'COG.MobDescribe.Set', { line, derived: rating.derived }) : line, path);
  }
  add('stat', say(text, 'COG.MobDescribe.DR', { base: r.dr.base, total: r.dr.total, floor: r.floor }), 'system.dr');
  add('stat', say(text, 'COG.MobDescribe.Move', { n: r.move }), 'system.move');
  add('stat', say(text, 'COG.MobDescribe.Step', { n: r.step }), 'system.step');

  if (spec.mana > 0) {
    const mana = say(text, 'COG.MobDescribe.Mana', { n: spec.mana });
    const need = draft.spellMana();
    add('cost', need?.short ? say(text, 'COG.MobDescribe.ManaShort', { line: mana, cost: need.cost }) : mana, 'system.mana');
  }

  lines.push(...await rowLines(spec.attacks, async (row, i) => {
    const built = draft.builtAttack(i);
    return built ? rowLine('attack', (await itemText(built)) || row.name || '', `system.attacks.${i}`, row.name) : null;
  }));
  lines.push(...await rowLines(spec.traits, async (row, i) => {
    const built = buildTraitItem(row);
    return built ? rowLine('buff', (await itemText(built)) || built.name, `system.traits.${i}`, built.name) : null;
  }));
  lines.push(...await rowLines(spec.items, async (item, i) => {
    const summary = await itemText(item);
    const line = summary && item.name ? say(text, 'COG.MobDescribe.Held', { name: item.name, text: summary }) : (summary || item.name || '');
    return rowLine('tag', line, `system.items.${i}`, item.name);
  }));
  lines.push(...await rowLines(spec.nature, (ref, i) => {
    const known = Boolean(findCatalogEntry('debuffs', debuffIdentifier(ref)));
    const line = rowLine('debuff', say(text, 'COG.MobDescribe.Nature', { name: conditionName('debuffs', ref) }), `system.nature.${i}`, ref);
    return known ? line : { ...line, badge: UNKNOWN_BADGE };
  }));
  lines.push(...await rowLines(spec.loot, (row, i) => {
    const quantity = Number(row.quantity ?? 1);
    const drops = say(text, 'COG.MobDescribe.Loot', { quantity: Number.isFinite(quantity) ? quantity : 1, name: String(row.name ?? '').trim() || UNNAMED_LOOT });
    const value = Number(row.value) || 0;
    return rowLine('reward', value > 0 ? say(text, 'COG.MobDescribe.LootValue', { line: drops, value }) : drops, `system.loot.${i}`, row.name);
  }));

  return lines.filter((l) => l.text);
}
