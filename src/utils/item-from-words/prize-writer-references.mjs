/**
 * The Prize Writer's reference files and its two live lookups. Every reference file is printed at call time from the
 * same sources `checkDraft` validates against (the DataModels, the row kind registries, the tier registries, the tag
 * catalog), so a module's or a world's tier, row kind or tag namespace is in the skill the moment it registers.
 * Lookups and snapshots return identifiers, names, types and labels only: never a description or other rich text.
 * Pure apart from reading the registries.
 */
import { describeVocabulary } from './vocabulary.mjs';
import { fieldText } from './vocabulary-text.mjs';
import { CATALOG_KINDS, BOX_ROW_REFERENCES, fieldSpec, fieldChoices } from './draft-fields.mjs';
import { REFERENCE_SEARCH_LIMIT } from './anthropic-constants.mjs';
import { listRowKinds } from '../row-kinds.mjs';
import { tagCatalog } from '../tag/tag-list.mjs';
import { itemIdentifier } from '../identifier.mjs';
import { ABILITIES } from '../ui/field-options.mjs';
import { RESTORE_RESOURCES } from '../loot/outcome-defaults.mjs';
import { worldFirstEntries } from './check-references.mjs';
import { lootBoxTierRegistry } from '../../data/loot-box-tiers.mjs';
import { COG_ACHIEVEMENT_TIERS } from '../../data/rules/achievement-tiers.mjs';
import { TAG_NAMESPACES, NATURAL_TAG_PREFIX, WIELDING_TAG_PREFIX } from '../../data/tag-vocabulary.mjs';

/** The catalogs `find_catalog` searches: the kinds a draft names by identifier, and `items` (a box's `item` rows). */
export const FIND_CATALOG_KINDS = Object.freeze([...CATALOG_KINDS, BOX_ROW_REFERENCES.item]);
/** The tag namespace whose ids are a box's kind (`system.box.kind`). */
const BOX_KIND_NAMESPACE = 'lootbox';

/** One line per reference file in `SKILL.md`'s index, in index order. */
const REFERENCE_LINES = Object.freeze({
  'reference/achievement.md': 'achievement fields, the achievement tiers and the reward box rows',
  'reference/loot-box.md': 'loot box fields, the box tiers (what an unfilled box of each tier rolls) and the box kinds',
  'reference/box-rows.md': 'every row kind a box\'s contents may hold, with its fields',
  'reference/loot-prize.md': 'consumable, scroll and wand fields, and the outcome rows that say what using one does',
  'reference/gear.md': 'gear fields and the gear slots',
  'reference/weapon.md': 'weapon fields, wield modes, base damage, on-hit debuffs and the weapon tags',
  'reference/effects.md': 'buff and debuff fields: duration, repeat, healing and damage per round',
  'reference/modifier-rows.md': 'the bonus rows of gear, weapons, buffs and debuffs (damage, defense, attack, check) and the grant rows',
  'reference/conditions.md': 'how a row says "only when", and the tag namespaces a condition may read',
  'reference/stats.md': 'the stats, resources and damage types every other file names'
});

const SHARED_NAMES = Object.freeze({ damage: 'the damage types (reference/stats.md)', stats: 'the stats (reference/stats.md)', slots: 'the gear slots (reference/gear.md)', weaponTags: 'the weapon tags (reference/weapon.md)' });

/** The lists `fieldText` names instead of repeating. */
function sharedLists(vocabulary) {
  return [
    [vocabulary.damageTypes, SHARED_NAMES.damage],
    [vocabulary.stats, SHARED_NAMES.stats],
    [vocabulary.slots.map((s) => s.id), SHARED_NAMES.slots],
    [vocabulary.weaponTags.map((t) => t.id), SHARED_NAMES.weaponTags]
  ];
}

const bullet = (text) => `- ${text}`;
const idLabel = ({ id, label }) => (label && label !== id ? `${id} (${label})` : id);
const section = (heading, lines) => (lines.length ? [`## ${heading}`, '', ...lines, ''] : []);
const page = (title, intro, ...sections) => [`# ${title}`, '', intro, '', ...sections.flat()].join('\n').trimEnd().concat('\n');

/** One type's `system` fields as bullets, optionally only those `keep(path)` accepts. */
function fieldLines(vocabulary, keep = () => true) {
  const type = vocabulary.types[0];
  const shared = sharedLists(vocabulary);
  return [
    ...type.fields.filter((f) => keep(f.path)).map((f) => bullet(fieldText(f, shared))),
    ...type.arrays.filter(keep).map((path) => bullet(`${path} (a list of rows; see below)`))
  ];
}

function achievementPage(localize) {
  const vocabulary = describeVocabulary({ localize, type: 'achievement', catalogLimit: 0 });
  const tiers = Object.values(globalThis.CONFIG?.COG?.achievementTiers ?? COG_ACHIEVEMENT_TIERS).map((t) => bullet(idLabel(t)));
  const rewardRows = (vocabulary.rewardBoxes ?? []).map((f) => bullet(fieldText(f, sharedLists(vocabulary))));
  return page('Achievements', 'An achievement is a trophy the show awards; it may pay out loot boxes. Fields go under `system`.',
    section('Fields', fieldLines(vocabulary)),
    section('Tiers (`system.tier`)', tiers),
    section('Reward box rows (`system.rewardBoxes[]`)', [
      ...rewardRows,
      bullet('A row with `identifier` pays that box (a box in this bundle, or one the world holds); a row with only `tier` pays an unfilled box of that tier, which rolls its contents when opened (reference/loot-box.md).')
    ]));
}

/** A tier's magic item numbers in words, or '' when the tier rolls no generated item property. */
function magicItemText(magic) {
  if (!magic || typeof magic !== 'object') return '';
  const parts = [`${Number(magic.rolls) || 0} property rolls`];
  if (Array.isArray(magic.skill)) parts.push(`skill ranks ${magic.skill[0]}-${magic.skill[1]}`);
  if (Array.isArray(magic.stat?.range)) parts.push(`stat +${magic.stat.range[0]}-${magic.stat.range[1]}`);
  else if (Number.isFinite(magic.stat?.percent)) parts.push(`stat +${magic.stat.percent}%`);
  return parts.join(', ');
}

function lootBoxPage(localize) {
  const vocabulary = describeVocabulary({ localize, type: 'loot', catalogLimit: 0 });
  const tiers = Object.values(lootBoxTierRegistry())
    .filter((t) => t && typeof t.id === 'string')
    .sort((a, b) => (Number(a.rank) || 0) - (Number(b.rank) || 0))
    .map((t) => {
      const unfilled = [t.generator ? `a generated item (${t.generator}${magicItemText(t.magicItem) ? `: ${magicItemText(t.magicItem)}` : ''})` : '', t.goldFormula ? `gold ${t.goldFormula}` : ''].filter(Boolean);
      return bullet(`${idLabel(t)}, rank ${t.rank}${unfilled.length ? `; unfilled it gives ${unfilled.join(' and ')}` : ''}`);
    });
  const kinds = tagCatalog().filter((tag) => tag.namespace === BOX_KIND_NAMESPACE).map((tag) => bullet(idLabel(tag)));
  return page('Loot boxes', 'A loot box is a `loot` document with `system.lootType` `box`. Opening it pays out its contents; a box with no contents pays what its tier rolls.',
    section('Fields', [
      ...fieldLines(vocabulary, (path) => path === 'lootType' || path === 'quantity' || path === 'value' || path.startsWith('box.')),
      bullet('box.contents rows are listed in reference/box-rows.md.')
    ]),
    section('Tiers (`system.box.tier`, lowest first)', tiers),
    section('Box kinds (`system.box.kind`, optional)', kinds.length ? kinds : [bullet('none registered in this world; leave it empty')]));
}

function boxRowsPage(localize) {
  const shared = sharedLists(describeVocabulary({ localize, type: 'loot', catalogLimit: 0 }));
  const kinds = listRowKinds('boxContents').map((def) => {
    const fields = def.fields.map((name) => fieldText({ name, ...(fieldSpec('loot', `box.contents.${name}`) ?? { type: 'string' }), ...(BOX_ROW_REFERENCES[def.id] && name === 'identifier' ? { ref: BOX_ROW_REFERENCES[def.id] } : {}) }, shared));
    const hint = def.hint ? localize(def.hint) : '';
    return bullet(`${def.id} "${localize(def.label)}": ${fields.join('; ') || 'no fields'}.${hint && hint !== def.hint ? ` ${hint}` : ''}`);
  });
  return page('Box contents rows', 'Each row of `system.box.contents` names its kind in `kind`. An `item` row\'s `identifier` may be a document of this bundle (gear, weapon, loot or another box) or an existing item (find_catalog, kind items); a `spell` row names a spell. Leave out `uuid` and `img`: the game fills them.',
    section('Row kinds', kinds));
}

function lootPrizePage(localize) {
  const vocabulary = describeVocabulary({ localize, type: 'loot', catalogLimit: 0 });
  const shared = sharedLists(vocabulary);
  const outcomes = vocabulary.outcomes.map((o) => bullet(`${o.type} "${o.label}": ${o.fields.map((f) => fieldText(f, shared)).join('; ')}.`));
  return page('Consumables, scrolls and wands', 'A `loot` document whose `system.lootType` is consumable, scroll or wand. Using it runs its outcome rows.',
    section('Fields', fieldLines(vocabulary, (path) => !path.startsWith('box.'))),
    section('Outcome rows (`system.outcomes[]`, each names its kind in `type`)', [...outcomes, bullet('Every outcome sets `targetType`; something the user takes themselves is `self`.')]));
}

function gearPage(localize) {
  const vocabulary = describeVocabulary({ localize, type: 'gear', catalogLimit: 0 });
  return page('Gear', 'Armour, worn gear and carried gear: a `gear` document. Its bonus rows are in reference/modifier-rows.md.',
    section('Fields', fieldLines(vocabulary)),
    section('Gear slots', vocabulary.slots.map((s) => bullet(idLabel(s)))));
}

function weaponPage(localize) {
  const vocabulary = describeVocabulary({ localize, type: 'weapon', catalogLimit: 0 });
  return page('Weapons', 'A weapon is a `weapon` document: gear wielded in the hands. It deals its Skill\'s Base Damage; set `baseDamage` only to change that, and add extra damage as a damageModifiers row (reference/modifier-rows.md). Its `tags` say what kind of weapon it is (the weapon tags below).',
    section('Fields', fieldLines(vocabulary)),
    section('Weapon tags (`system.tags`)', vocabulary.weaponTags.map((t) => bullet(idLabel(t)))));
}

function effectsPage(localize) {
  const buff = describeVocabulary({ localize, type: 'buff', catalogLimit: 0 });
  const debuff = describeVocabulary({ localize, type: 'debuff', catalogLimit: 0 });
  return page('Buffs and debuffs', 'A `buff` helps whoever carries it; a `debuff` hinders. Their bonus and penalty rows are in reference/modifier-rows.md.',
    section('Buff fields', fieldLines(buff)),
    section('Debuff fields', fieldLines(debuff)));
}

function modifierRowsPage(localize) {
  const vocabulary = describeVocabulary({ localize, type: 'gear', catalogLimit: 0 });
  const shared = sharedLists(vocabulary);
  const arrays = Object.entries(vocabulary.rows).flatMap(([array, kinds]) => section(`${array} (kind field "${kinds[0]?.kindField ?? 'kind'}")`,
    kinds.map((kind) => {
      const hint = kind.hint && kind.hint !== kind.label ? ` ${kind.hint}` : '';
      return bullet(`${kind.kind} "${kind.label}": ${kind.fields.length ? kind.fields.map((f) => fieldText(f, shared)).join('; ') : 'no fields'}.${hint}`);
    })));
  const grants = vocabulary.grants.map((g) => bullet(`${g.kind}: ${g.fields.map((f) => fieldText(f, shared)).join('; ')}.`));
  return page('Bonus rows and grants', 'Gear, weapons, buffs and debuffs carry rows in these four lists. Every row may also carry `label` and `condition` (reference/conditions.md). "+N to a skill" is a skill grant; "+N to hit" an attackModifiers bonus row; "+N to <skill> checks" a checkModifiers bonus row.',
    ...arrays,
    section('Grants (`system.grants[]`, each names its kind in `kind`)', grants));
}

function conditionsPage(localize) {
  const vocabulary = describeVocabulary({ localize, type: 'gear', catalogLimit: 0 });
  const roles = Object.entries(vocabulary.roles).map(([array, list]) => bullet(`${array}: ${list.join(', ')}`));
  const counts = new Map();
  for (const tag of tagCatalog()) {
    if (tag.id.startsWith(NATURAL_TAG_PREFIX) || tag.id.startsWith(WIELDING_TAG_PREFIX)) continue;
    counts.set(tag.namespace, (counts.get(tag.namespace) ?? 0) + 1);
  }
  const namespaces = [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([ns, n]) => bullet(`${ns}${TAG_NAMESPACES[ns]?.label ? ` (${TAG_NAMESPACES[ns].label})` : ''}: ${n} tags`));
  return page('Conditions', 'A row that applies only sometimes carries `"condition": {"all": [...], "any": [...], "none": [...]}`: every `all` tag must hold, at least one `any` tag, and no `none` tag. Leave out a condition for a row that always applies.',
    section('Whose tag', [
      bullet('A tag about the wearer or owner is written `self.<tag>` ("while fatigued" is the fatigued condition tag with `self.` in front).'),
      bullet('A tag about the creature being attacked is `subject.<tag>`; about the creature attacking the wearer, `attacker.<tag>`.'),
      bullet('A tag in the `situation` or `check` namespace takes no prefix. Use only the prefixes each list allows:'),
      ...roles.map((line) => `  ${line}`),
      bullet('If no tag means what the request says, leave the row out and say so in `unexpressed`; never pick a near miss.')
    ]),
    section('Tag namespaces (look up ids with find_tags, or in tags/<namespace>.tsv)', namespaces));
}

function statsPage(localize) {
  const gear = describeVocabulary({ localize, type: 'gear', catalogLimit: 0 });
  const stats = (fieldChoices('gear', 'grants.stat') ?? []).map((id) => bullet(ABILITIES[id] ? `${id} (${ABILITIES[id]})` : id));
  return page('Stats, resources and damage types', 'The short ids other reference files name.',
    section('Stats', stats),
    section('Resources an outcome may restore', RESTORE_RESOURCES.map((r) => bullet(idLabel({ id: r.value, label: r.label })))),
    section('Damage types', (gear.damageTypes.length ? gear.damageTypes : fieldChoices('weapon', 'baseDamage.damageType') ?? []).map(bullet)));
}

const PAGES = Object.freeze({
  'reference/achievement.md': achievementPage,
  'reference/loot-box.md': lootBoxPage,
  'reference/box-rows.md': boxRowsPage,
  'reference/loot-prize.md': lootPrizePage,
  'reference/gear.md': gearPage,
  'reference/weapon.md': weaponPage,
  'reference/effects.md': effectsPage,
  'reference/modifier-rows.md': modifierRowsPage,
  'reference/conditions.md': conditionsPage,
  'reference/stats.md': statsPage
});

/**
 * Every reference file of the skill, printed now from the registries.
 * @param {{ localize?: (key: string) => string }} [options] turns row kind labels and hints (i18n keys) into words
 * @returns {Record<string, { file: string, line: string, text: string }>} keyed by path, in index order
 */
export function prizeWriterReferences({ localize = (key) => key } = {}) {
  return Object.fromEntries(Object.entries(PAGES).map(([file, print]) => [file, { file, line: REFERENCE_LINES[file], text: print(localize) }]));
}

/** Lower-case words of a query; an entry matches when every word is in its haystack. */
const words = (query) => String(query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
const matches = (haystack, needles) => needles.every((w) => haystack.includes(w));
/** A value for one TSV cell or answer line: no tab, no line break. */
const cell = (value) => String(value ?? '').split('\t').join(' ').split('\r').join(' ').split('\n').join(' ').trim();
const limitOf = (limit) => Math.max(0, Math.min(Number.isInteger(limit) ? limit : REFERENCE_SEARCH_LIMIT, REFERENCE_SEARCH_LIMIT));

/** Every entry of a catalog kind as `{ identifier, name, type }`, first of each identifier kept. */
function catalogList(kind, list) {
  const seen = new Set();
  const out = [];
  for (const def of list(kind) ?? []) {
    const identifier = itemIdentifier(def);
    if (!identifier || seen.has(identifier)) continue;
    seen.add(identifier);
    out.push({ identifier: cell(identifier), name: cell(def?.name ?? identifier), type: cell(def?.type) });
  }
  return out;
}

/**
 * Existing documents of one catalog kind whose identifier or name holds every word of the query.
 * @param {{ kind: string, query?: string, limit?: number }} input
 * @param {{ list?: (kind: string) => object[] }} [context] the catalog reader (default: the world's own Items of the kind, then the content registry's views)
 * @returns {Array<{ identifier: string, name: string, type: string }>} at most `REFERENCE_SEARCH_LIMIT`; never a description
 */
function findCatalog({ kind, query, limit } = {}, { list = worldFirstEntries } = {}) {
  if (!FIND_CATALOG_KINDS.includes(kind)) return [];
  const needles = words(query);
  return catalogList(kind, list).filter((e) => matches(`${e.identifier} ${e.name}`.toLowerCase(), needles)).slice(0, limitOf(limit));
}

/**
 * Tags of one namespace whose id or label holds every word of the query.
 * @param {{ namespace: string, query?: string, limit?: number }} input
 * @returns {Array<{ id: string, label: string }>} at most `REFERENCE_SEARCH_LIMIT`
 */
function findTags({ namespace, query, limit } = {}) {
  const needles = words(query);
  return tagCatalog().filter((t) => t.namespace === namespace)
    .map((t) => ({ id: cell(t.id), label: cell(t.label) }))
    .filter((t) => matches(`${t.id} ${t.label}`.toLowerCase(), needles)).slice(0, limitOf(limit));
}

/** For the Claude Code form: every catalog kind's entries, identifiers, names and types only. */
export function catalogSnapshot({ list = worldFirstEntries } = {}) {
  return Object.fromEntries(FIND_CATALOG_KINDS.map((kind) => [kind, catalogList(kind, list)]));
}

/** For the Claude Code form: every tag namespace's ids and labels. */
export function tagSnapshot() {
  const out = {};
  for (const tag of tagCatalog()) (out[tag.namespace] ??= []).push({ id: cell(tag.id), label: cell(tag.label) });
  return out;
}

/**
 * The answer to one client tool call of the model, as plain text for the `tool_result` the loop sends back.
 * @param {{ name: string, input?: object }} call a `tool_use` block
 * @param {{ list?: Function }} [context] the catalog reader `findCatalog` takes
 * @returns {{ text: string, isError: boolean }}
 */
export function answerToolCall(call, context = {}) {
  const input = call?.input && typeof call.input === 'object' ? call.input : {};
  if (call?.name === 'find_catalog') {
    if (!FIND_CATALOG_KINDS.includes(input.kind)) return { text: `Unknown kind "${cell(input.kind)}"; use one of ${FIND_CATALOG_KINDS.join(', ')}.`, isError: true };
    const hits = findCatalog({ kind: input.kind, query: input.query }, context);
    return { text: hits.length ? hits.map((e) => `${e.identifier} - ${e.name}${e.type ? ` (${e.type})` : ''}`).join('\n') : 'No match. Write the plain name; the GM will pick the match.', isError: false };
  }
  if (call?.name === 'find_tags') {
    const hits = findTags({ namespace: input.namespace, query: input.query });
    return { text: hits.length ? hits.map((t) => `${t.id} - ${t.label}`).join('\n') : 'No match in that namespace. reference/conditions.md lists the namespaces.', isError: false };
  }
  return { text: `Unknown tool "${cell(call?.name)}".`, isError: true };
}
