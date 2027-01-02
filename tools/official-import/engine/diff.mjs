/**
 * tools/official-import/engine/diff.mjs
 * PLAN 17.8 (design D10, D12 part 1): the cross-check of our canon mechanics against the module's structured
 * fields. Pure: it takes our compiled canon document, the official document and the recipe entry that pairs them, and returns
 * one check per field: `{ field, ours, theirs, status }`, status `agree`, `differ` or `blank` (their field is empty where ours
 * has a value: reported, never counted against the budget). A report only; nothing here changes a document, and a person reads each
 * reported line against the rulebook page.
 *
 * A `field` is a dotted path of words, ours (`stat`, `modifiers.str`, `tier.rank5.damageDie`, `items.<our item _id>.die`), so
 * a record of reviewed fields needs only ids and field names. The values themselves appear only in the returned checks.
 */
import { proseText } from '#system/src/utils/first-scalar.mjs';
import { STAT_KEYS } from '#system/src/utils/ui/field-options.mjs';
import { getCOGStatModifier } from '#system/src/documents/actor/actor-constants.mjs';
import { bossTierFromTags, defaultEvadeBase, defaultSurpriseBase, hbSlots, mobTotalDr } from '#system/src/data/mob-creation-rules.mjs';
import { COG_DAMAGE_TYPES } from '#system/src/data/damage-types.mjs';
import { normaliseName } from './match.mjs';

/** The document kinds D10 compares (a recipe entry of another kind is counted, not compared). */
export const DIFF_KINDS = Object.freeze(['skill', 'spell', 'race', 'class', 'mob', 'table']);
/** The check statuses. */
export const DIFF_STATUS = Object.freeze({ agree: 'agree', differ: 'differ', blank: 'blank' });
/** Rank breaks both sides carry. */
const RANKS = Object.freeze([5, 10, 15, 20]);

/** The official stat words to ours. */
export const STAT_OF_LONG = Object.freeze({ strength: 'str', dexterity: 'dex', constitution: 'con', intelligence: 'int', charisma: 'cha' });
const LONG_OF_STAT = Object.freeze(Object.fromEntries(Object.entries(STAT_OF_LONG).map(([long, short]) => [short, long])));
/** The official modifier targets that are not a stat word, to our word for the same thing. */
const TARGET_OF = Object.freeze({ damage_resistance: 'dr' });
/** Our check type word to the official one (the official system names the roll, ours names the card). */
const CHECK_OF = Object.freeze({ skill: 'unopposed', attack: 'evade', none: 'passive' });
/** Short unit words, so "5 minutes" and "5 min" are one reading. Longer words first. */
const UNIT_WORDS = Object.freeze([['minutes', 'min'], ['minute', 'min'], ['seconds', 'sec'], ['second', 'sec'], ['rounds', 'rd'], ['round', 'rd'], ['hours', 'hr'], ['hour', 'hr'], ['feet', 'ft'], ['foot', 'ft'], [' per ', '/']]);

/** Articles the official text adds and ours leaves out ("until the end of combat"); dropped from both sides before a wording is compared. */
const ARTICLE_WORDS = Object.freeze([' the ', ' an ', ' a ']);
const DAMAGE_TYPE_WORDS = new Set(COG_DAMAGE_TYPES.map((t) => t.toLowerCase()));

const isBlank = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length);
const num = (v) => { const n = typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? Number(v) : NaN; return Number.isFinite(n) ? n : null; };
const word = (v) => proseText(v).toLowerCase();
const statWord = (v) => { const w = word(v); return STAT_OF_LONG[w] ?? TARGET_OF[w] ?? w; };
/** A die as written: no spaces, no leading `+` (the official tiers write "+1d8"). */
const dice = (v) => { const d = word(v).replaceAll(' ', ''); return d.startsWith('+') ? d.slice(1) : d; };
const withoutArticles = (text) => ARTICLE_WORDS.reduce((s, a) => s.replaceAll(a, ' '), text);
const loose = (v) => normaliseName(UNIT_WORDS.reduce((s, [a, b]) => s.replaceAll(a, b), withoutArticles(` ${word(v)} `)));
const unplural = (v) => (v.endsWith('s') ? v.slice(0, -1) : v);
const hasDuplicate = (list) => new Set(list).size !== list.length;
/** The same members whatever order they are stored in; with `unique`, a member listed twice on either side is not the same set. */
function sameSet(a, b, unique = false) {
  if (a.length !== b.length || (unique && (hasDuplicate(a) || hasDuplicate(b)))) return false;
  const sorted = [...b].sort();
  return [...a].sort().every((x, i) => x === sorted[i]);
}

/** One check. `ours` and `theirs` are the normalised readings, the ones compared and reported. */
function check(field, ours, theirs, { blankOk = false, unique = false } = {}) {
  const array = Array.isArray(ours) || Array.isArray(theirs);
  if (isBlank(ours) && isBlank(theirs)) return { field, ours, theirs, status: DIFF_STATUS.agree };
  if (blankOk && isBlank(theirs)) return { field, ours, theirs, status: DIFF_STATUS.blank };
  const same = array ? sameSet(ours ?? [], theirs ?? [], unique) : ours === theirs;
  return { field, ours, theirs, status: same ? DIFF_STATUS.agree : DIFF_STATUS.differ };
}

/** A cooldown as `<n> <unit>` ("5 min", "1 rd"), from ours (`{ value, unit }`) or theirs (text: "5 minutes", "Once per round."). */
function cooldownOurs(cd) {
  const n = num(cd?.value);
  return n ? `${n} ${loose(unplural(String(cd?.unit ?? '')))}` : '';
}
function cooldownTheirs(raw) {
  const trimmed = word(raw);
  const text = (trimmed.endsWith('.') ? trimmed.slice(0, -1) : trimmed).trim();
  if (!text) return '';
  if (text.startsWith('once per ')) return `1 ${loose(text.slice('once per '.length))}`;
  const [first, ...rest] = text.split(' ');
  return num(first) ? `${num(first)} ${loose(unplural(rest.join(' ')))}` : loose(text);
}

/** A reading of a mob attack's range: the first whole number of feet in the official text ("30ft Cone, +5ft Splash" is 30), null for none. */
export function feetOf(text) {
  const t = word(text);
  const isDigit = (ch) => ch >= '0' && ch <= '9';
  let at = 0;
  while (at < t.length && !isDigit(t[at])) at++;
  if (at === t.length) return null;
  let end = at;
  while (end < t.length && isDigit(t[end])) end++;
  return Number(t.slice(at, end));
}

/** Our `system.grants` read for the comparison: fixed stat values, fixed skill and spell ranks, the rows that offer a choice. */
function ourGrants(system) {
  const stats = {};
  const named = [];
  const choices = [];
  for (const g of system?.grants ?? []) {
    if (g.kind === 'stat' && !g.mode) stats[g.stat] = (stats[g.stat] ?? 0) + (num(g.value) ?? 0);
    else if (g.kind === 'stat') choices.push(`allocation:${num(g.value) ?? ''}`);
    else if ((g.kind === 'skill' || g.kind === 'spell') && g.mode === 'fixed') named.push(`${normaliseName(g.label)}:${num(g.rank)}`);
    else if (g.kind === 'skill' || g.kind === 'spell') choices.push(`${g.kind}:${num(g.count) ?? ''}:${num(g.rank)}`);
  }
  if (num(system?.drBonus)) stats.dr = num(system.drBonus);
  return { stats, named: named.sort(), choices: choices.sort() };
}

/**
 * One of their `choices`: a stat allocation says so (`kind: 'allocation'`); a row with no kind and a list of `options` is a pick
 * from named skills, each option granting its skill at a bonus (our `choice` grant of `category: 'options'`); the rest name a
 * type and a bonus.
 */
function theirChoice(c) {
  const count = num(c.count) ?? '';
  if (c.kind === 'allocation') return `allocation:${count}`;
  if (!c.kind && Array.isArray(c.options)) return `skill:${count}:${num(c.options[0]?.skillGrants?.[0]?.bonus)}`;
  return `${word(c.type)}:${count}:${num(c.bonus)}`;
}

/** Their `modifiers`, `skillGrants` and `choices`, read the same way. */
function theirGrants(system) {
  const stats = {};
  for (const m of system?.modifiers ?? []) {
    const key = statWord(m.target);
    // A modifier of Move, a Skill group or another target has no stat or Damage Resistance counterpart in our grants: not compared.
    if (STAT_KEYS.includes(key) || key === 'dr') stats[key] = (stats[key] ?? 0) + (num(m.value) ?? 0);
  }
  const named = (system?.skillGrants ?? []).map((g) => `${normaliseName(g.name)}:${num(g.bonus)}`).sort();
  const choices = (system?.choices ?? []).map(theirChoice).sort();
  return { stats, named, choices };
}

/** Race and class: stat modifiers (with damage resistance), named skill and spell grants with ranks, choice rows, race size. */
function diffGrants(kind, ours, theirs) {
  const o = ourGrants(ours);
  const t = theirGrants(theirs);
  const out = [];
  for (const stat of [...STAT_KEYS, 'dr', ...[...Object.keys(o.stats), ...Object.keys(t.stats)].filter((k) => ![...STAT_KEYS, 'dr'].includes(k))]) {
    if (out.some((c) => c.field === `modifiers.${stat}`)) continue;
    if (o.stats[stat] === undefined && t.stats[stat] === undefined) continue;
    out.push(check(`modifiers.${stat}`, o.stats[stat] ?? 0, t.stats[stat] ?? 0));
  }
  out.push(check('skillGrants', o.named, t.named));
  out.push(check('choices', o.choices, t.choices));
  if (kind === 'race') out.push(check('size', word(ours?.size).slice(0, 1), word(theirs?.size).slice(0, 1)));
  return out;
}

/** The dice of each rank break: ours `rankBreaks.rankN`, theirs `upgradeTiers[rank]`. */
function diffTiers(ours, theirs) {
  const out = [];
  for (const rank of RANKS) {
    const o = ours?.rankBreaks?.[`rank${rank}`] ?? {};
    const t = (theirs?.upgradeTiers ?? []).find((x) => num(x.rank) === rank) ?? {};
    out.push(check(`tier.rank${rank}.damageDie`, dice(o.damageDice), dice(t.damageDie)));
    out.push(check(`tier.rank${rank}.rankDamageDice`, num(o.rankDamageDice) ?? 0, num(t.rankDamageDice) ?? 0));
  }
  return out;
}

function diffSkill(ours, theirs) {
  return [
    check('stat', statWord(ours?.stat), statWord(theirs?.stat)),
    check('checkType', CHECK_OF[word(ours?.checkType)] ?? word(ours?.checkType), word(theirs?.checkType)),
    check('isAttack', Boolean(ours?.isAttack), Boolean(theirs?.isAttack)),
    ...diffTiers(ours, theirs)
  ];
}

/** A spell's check word: its opposed contest (`system.contest`, where our opposed checks live) reads as `opposed`, else its card word. */
function spellCheckOf(system) {
  if (system?.contest?.hasContest && word(system.contest.contestType) === 'opposed') return 'opposed';
  return CHECK_OF[word(system?.checkType)] ?? word(system?.checkType);
}

function diffSpell(ours, theirs) {
  return [
    check('stat', statWord(ours?.stat), statWord(theirs?.stat)),
    check('checkType', spellCheckOf(ours), word(theirs?.checkType)),
    check('manaCost', num(ours?.manaCost), num(theirs?.manaCost), { blankOk: true }),
    check('cooldown', cooldownOurs(ours?.cooldown), cooldownTheirs(theirs?.cooldown), { blankOk: true }),
    check('range', loose(ours?.range), loose(theirs?.range), { blankOk: true }),
    check('duration', loose(ours?.duration), loose(theirs?.duration), { blankOk: true }),
    ...diffTiers(ours, theirs)
  ];
}

/** Our attack's range in feet: `rangeFeet`, else the size of its area (a line's length, any other shape's radius). */
function ourRangeFeet(system) {
  const feet = num(system?.rangeFeet);
  if (feet > 0) return feet;
  const area = system?.area;
  if (area?.hasArea) {
    const size = num(word(area.shape) === 'line' ? area.lineLength : area.radius);
    if (size > 0) return size;
  }
  return feet;
}

/** Our attack's damage bonus: the damage stat's modifier plus its flat `add` rows of `damageModifiers` (a disabled row adds nothing). */
function ourDamageBonus(system, abilities) {
  const stat = word(system?.baseDamage?.stat);
  const modifier = STAT_KEYS.includes(stat) ? getCOGStatModifier(abilities?.[stat]?.value) : 0;
  const rows = Array.isArray(system?.damageModifiers) ? system.damageModifiers : [];
  return modifier + rows.reduce((sum, r) => (r?.mode === 'add' && r.disabled !== true ? sum + (num(r.value) ?? 0) : sum), 0);
}

/**
 * The damage type pair. An attack of ours that lists a printed choice (`baseDamage.damageTypes`, two or more) agrees with a
 * printed type in the list, with the list written out ("acid/fire"), and with a phrase naming no damage type ("her choice",
 * "random"); a type outside the list still differs.
 */
function typePair(system, printed) {
  const ours = word(system?.baseDamage?.damageType);
  const theirs = word(printed);
  const listed = (Array.isArray(system?.baseDamage?.damageTypes) ? system.baseDamage.damageTypes : []).map(word);
  if (listed.length < 2 || !theirs) return [ours, theirs];
  const parts = theirs.split('/').map((p) => p.trim());
  const choicePhrase = !parts.some((p) => DAMAGE_TYPE_WORDS.has(p));
  return choicePhrase || parts.every((p) => listed.includes(p)) ? [theirs, theirs] : [ours, theirs];
}

/** One paired attack: to-hit difficulty, die, damage bonus, type, range in feet. */
function diffAttack(ourItem, theirItem, abilities) {
  const id = `items.${ourItem._id}`;
  const o = ourItem.system ?? {};
  const t = theirItem.system ?? {};
  const range = feetOf(t.range);
  const feet = ourRangeFeet(o);
  return [
    // Their "no to-hit" is a statement, not an empty field: our 0 or no value agrees, a number of ours differs.
    t.mobToHitNone ? check(`${id}.toHit`, num(o.hitDifficulty) || null, null) : check(`${id}.toHit`, num(o.hitDifficulty), num(t.mobToHitBase), { blankOk: true }),
    check(`${id}.die`, dice(o.baseDamage?.dice), dice(t.die)),
    check(`${id}.bonus`, ourDamageBonus(o, abilities), num(t.damageBonus) ?? 0),
    check(`${id}.type`, ...typePair(o, t.damageType), { blankOk: true }),
    // An unset range of ours is the printed 0ft.
    check(`${id}.range`, range === 0 && isBlank(feet) ? 0 : feet, range, { blankOk: true })
  ];
}

/**
 * A mob. Bars: the count the game prepares (`mob-model.mjs`): the stored bars, else the one derived from the level or boss tier
 * and the Floor (`hbSlots`), here on the design Floor the page is printed for; a stored `max` is never read by the game, so it is
 * not read here either (17.19: four Toolkit bosses' `max` matched the page while the sheet showed the derived count). Damage Resistance: the armour plus the Floor
 * (`mobTotalDr`). Evade and Surprise: the stored base, else ten plus the Dexterity or Intelligence modifier.
 * @param {object} ours our compiled mob document
 * @param {object} theirs the official actor
 * @param {object} entry the recipe entry (its `items` pairs our attack `_id` with theirs)
 */
function diffMob(ours, theirs, entry) {
  const s = ours.system ?? {};
  const t = theirs.system ?? {};
  const hp = s.attributes?.hp ?? {};
  const ab = s.abilities ?? {};
  const floor = num(s.details?.designFloor) ?? 0;
  const bars = num(hp.bars) > 0 ? num(hp.bars) : hbSlots({ level: num(s.details?.level) || 1, bossTier: bossTierFromTags(s.tags ?? []), floor });
  const evade = num(s.attributes?.evadeBase) ?? defaultEvadeBase(getCOGStatModifier(ab.dex?.value));
  const surprise = num(s.attributes?.surpriseBase) ?? defaultSurpriseBase(getCOGStatModifier(ab.int?.value));
  const out = [
    check('level', num(s.details?.level), num(t.level)),
    check('floor', floor, num(t.floor), { blankOk: true }),
    ...STAT_KEYS.map((k) => check(k, num(ab[k]?.value), num(t.stats?.[LONG_OF_STAT[k]]?.base))),
    check('bars', bars, num(t.healthBar), { blankOk: true }),
    check('dr', mobTotalDr(num(s.attributes?.dr?.armor) ?? 0, floor), num(t.armor), { blankOk: true }),
    check('move', num(s.attributes?.speed?.move), num(t.moveBase)),
    check('step', num(s.attributes?.speed?.step), num(t.stepBase)),
    check('evade', evade, num(t.mobEvadeBase), { blankOk: true }),
    check('surprise', surprise, num(t.surprise)),
    check('mana', num(s.attributes?.mana?.max) ?? 0, num(t.mana?.max) ?? 0)
  ];
  const ourAttacks = (ours.items ?? []).filter((i) => i.type === 'attack');
  const theirAttacks = (theirs.items ?? []).filter((i) => i.type === 'attack');
  out.push(check('attacks', ourAttacks.length, theirAttacks.length));
  for (const item of ourAttacks) {
    const pair = theirAttacks.find((x) => x._id === entry?.items?.[item._id]);
    if (pair) out.push(...diffAttack(item, pair, ab));
  }
  return out;
}

/** The ranges of a table's rows, `lo-hi`, ours positional when the recipe holds none (a table with no roll column rolls 1..n). */
const ourRanges = (rows) => (rows ?? []).map((r, i) => (Array.isArray(r.range) ? `${r.range[0]}-${r.range[1]}` : `${i + 1}-${i + 1}`));

/** A table: formula, number of results, the result ranges. `ours` is our recipe (`formula`, `rows`), `theirs` the official RollTable. */
function diffTable(ours, theirs) {
  const results = theirs.results ?? [];
  return [
    check('formula', dice(ours?.formula), dice(theirs.formula)),
    check('results', ours?.rows?.length ?? 0, results.length),
    check('ranges', ourRanges(ours?.rows), results.map((r) => `${r.range?.[0]}-${r.range?.[1]}`), { unique: true })
  ];
}

/**
 * The checks of one pair.
 * @param {string} kind a recipe kind (`DIFF_KINDS`)
 * @param {object} ours our compiled document (`doc.system`, `doc.items`), or for a table our recipe
 * @param {object} theirs the official document
 * @param {object} [entry] the recipe entry
 * @returns {{ field: string, ours: *, theirs: *, status: string }[]}
 */
export function diffDocument(kind, ours, theirs, entry) {
  switch (kind) {
    case 'skill': return diffSkill(ours.system, theirs.system);
    case 'spell': return diffSpell(ours.system, theirs.system);
    case 'race':
    case 'class': return diffGrants(kind, ours.system, theirs.system);
    case 'mob': return diffMob(ours, theirs, entry);
    case 'table': return diffTable(ours, theirs);
    default: return [];
  }
}

/**
 * Every recipe entry, compared.
 * @param {object[]} entries `documents.match.json` entries
 * @param {{ ours: (entry) => ({ doc: object, name?: string }|null), theirs: (entry) => (object|null) }} lookup
 * @returns {{ compared: { id: string, doc: string, kind: string, ours: string, theirs: string, checks: object[] }[], skipped: Record<string, number>, missing: { id: string, side: string }[] }}
 */
export function diffAll(entries, { ours, theirs }) {
  const compared = [];
  const skipped = {};
  const missing = [];
  for (const entry of entries) {
    if (!DIFF_KINDS.includes(entry.kind)) { skipped[entry.kind] = (skipped[entry.kind] ?? 0) + 1; continue; }
    const o = ours(entry);
    const t = theirs(entry);
    if (!o) { missing.push({ id: entry.id, side: 'ours' }); continue; }
    if (!t) { missing.push({ id: entry.id, side: 'theirs' }); continue; }
    compared.push({ id: entry.id, doc: t._id, kind: entry.kind, ours: o.name ?? '', theirs: proseText(t.name), checks: diffDocument(entry.kind, o.doc, t, entry) });
  }
  return { compared, skipped, missing };
}

/** The disagreements, `{ id, doc, kind, field, ours, theirs }`, sorted by id then field. */
export function findingsOf(compared) {
  return compared.flatMap((d) => d.checks.filter((c) => c.status === DIFF_STATUS.differ).map((c) => ({ id: d.id, doc: d.doc, kind: d.kind, field: c.field, ours: c.ours, theirs: c.theirs })))
    .sort((a, b) => (a.id === b.id ? (a.field < b.field ? -1 : a.field > b.field ? 1 : 0) : (a.id < b.id ? -1 : 1)));
}

/** A field's family: the item `_id` of an attack field is replaced so every mob's `die` counts as one field. */
export const fieldFamily = (field) => (field.startsWith('items.') ? `attack.${field.split('.').at(-1)}` : field);

/**
 * Counts: per kind and per field family `{ documents, agree, differ, blank }`, and for each numeric disagreement the histogram
 * of `ours - theirs` (a constant offset across a kind shows at once).
 */
export function summarise(compared) {
  const byKind = {};
  const byField = {};
  const deltas = {};
  const bump = (bucket, key, status) => { const b = (bucket[key] ??= { documents: 0, agree: 0, differ: 0, blank: 0 }); b[status]++; };
  for (const d of compared) {
    (byKind[d.kind] ??= { documents: 0, agree: 0, differ: 0, blank: 0 }).documents++;
    for (const c of d.checks) {
      bump(byKind, d.kind, c.status);
      const family = `${d.kind}.${fieldFamily(c.field)}`;
      bump(byField, family, c.status);
      if (c.status === DIFF_STATUS.differ && typeof c.ours === 'number' && typeof c.theirs === 'number') {
        const hist = (deltas[family] ??= {});
        const delta = c.ours - c.theirs;
        hist[delta] = (hist[delta] ?? 0) + 1;
      }
    }
  }
  for (const b of Object.values(byField)) b.documents = b.agree + b.differ + b.blank;
  return { byKind, byField, deltas };
}
