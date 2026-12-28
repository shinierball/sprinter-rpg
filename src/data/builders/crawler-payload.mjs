/**
 * src/data/builders/crawler-payload.mjs
 * The crawler's payload compiler: `buildCrawlerPayload(spec)` builds a complete Crawler actor creation
 * payload from a creator spec. Pure, like the other builders: it reads the content registry and the loadout and catalog
 * readers, and needs no Foundry globals at import. The Crawler Creator app (`src/apps/crawler-creator.mjs`) and the
 * examples compile through `buildPayload('crawler', spec)`, which reaches this module's registered delegate.
 */

import { catalogMatch } from '../../content/compiled-catalog.mjs';
import { contentRegistry } from '../../content/registry.mjs';
import {
  STARTER_RANK, STARTER_POTION_COUNT, findLoadout, defaultLoadout, resolveLoadoutId, getStarterWeaponDefinition, weaponTagsForSkill, importedWeaponName,
  starterSpellPayload, starterUnarmedPayloads, starterPotionPayload
} from '../../content/creation-loadouts.mjs';
import { baseDamageDice, normalizeBaseDamage } from '../../utils/damage/base-damage.mjs';
import { starterWeaponSkillFields } from '../../utils/skill/starter-weapon-skill.mjs';
import { findCatalogEntry, catalogEntries } from '../../content/catalog-lookup.mjs';
import { collectGearBonuses, collectBuffBonuses, statBonuses } from '../../models/actors/actor-derivation.mjs';
import { firstScalar } from '../../utils/first-scalar.mjs';
import { SKILL_MAX_RANK } from '../../utils/skill/rank-limits.mjs';
import { getCOGStatModifier } from '../../documents/actor/actor-constants.mjs';
import { DEFAULT_SIZE, sanitizeSizeId } from '../sizes.mjs';
import { parseFloorNumber, floorLabel } from '../../utils/floor/floor-number.mjs';
import { runForStartFloor, startLevelForFloor } from '../floor-arrivals.mjs';
import { coreSkillPayloads } from '../../utils/skill/core-skills.mjs';
import { registerPayloadDelegate, buildPayload } from './item-payload.mjs';
import { compileFloorStart } from '../floor-simulator/pipeline.mjs';
import { contentIds } from '../../utils/stable-id.mjs';
import { topTenPlace } from '../rules/top-ten.mjs';
import { withRuleBreak } from '../../utils/rule-break.mjs';
import { readFlag, withFlags } from '../../utils/flags.mjs';
import { bodySizedPrototype } from '../../documents/actor/token-size.mjs';
import { starterRoleOf, withStarterRole } from '../../utils/character/starter-role.mjs';
import { sanitizeLootBoxEntries } from '../loot-box-rows.mjs';
import { sanitizeStartingGear, STARTER_AMMUNITION_COUNT } from '../rules/crawler-creation-rules.mjs';
import { entryFromRow } from '../../documents/actor/loot-box-entries.mjs';
import { stableId } from '../../utils/stable-id.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { getTagDefinition } from '../tag-definitions.mjs';

/** The tag namespace of ammunition: a weapon loadout whose `ammunition` tag is registered here gets a starter stack named by the tag's label. */
const AMMUNITION_NAMESPACE = 'ammo';

/** The crawler's Hotlist has this many slots (`system.hotlist.slot1..slot10`), and the sheet takes this many external buffs (`buff1..buff3`). */
const HOTLIST_SLOTS = 10;
const EXTERNAL_BUFF_SLOTS = 3;

/** The identifier of the Bronze Weapon Box an unarmed start earns (core p. 109); it never stacks with an ordinary Bronze box. */
const UNARMED_START_BOX_ID = 'unarmed-start-weapon-box';

const unarmedBoxText = langText({
  'COG.CrawlerCreator.UnarmedBox.Name': 'Bronze Weapon Box',
  'COG.CrawlerCreator.UnarmedBox.AwardedBy': 'Unarmed start (core p. 109)'
});

/**
 * The gear stack of ammunition for a starter weapon that takes some (`STARTER_AMMUNITION_COUNT` units tagged with its kind, named by the registered tag's label),
 * or null for a weapon that takes none. A spent unit leaves nothing.
 */
function starterAmmunitionPayload(weapon) {
  const tag = typeof weapon?.ammunition === 'string' ? weapon.ammunition : '';
  const definition = getTagDefinition(tag);
  if (definition?.namespace !== AMMUNITION_NAMESPACE) return null;
  return buildPayload('gear', {
    name: definition.label,
    system: { quantity: STARTER_AMMUNITION_COUNT, equipped: false, isWeapon: false, usedInto: 'none', tags: [tag] }
  }, { warnings: [] });
}

/**
 * The held box an unarmed start earns (core p. 109): Bronze, waiting empty for the GM to put in the weapon the crawler left
 * behind, with a drawback. Its id is stable, so a build repeats the same entry.
 */
function unarmedStartBox(crawlerName) {
  return {
    ...entryFromRow({ tier: 'bronze', quantity: 1, whenEmpty: 'keep' }, null, {
      id: stableId(`${crawlerName}|${UNARMED_START_BOX_ID}`),
      sourceName: unarmedBoxText('COG.CrawlerCreator.UnarmedBox.AwardedBy')
    }),
    name: unarmedBoxText('COG.CrawlerCreator.UnarmedBox.Name'),
    identifier: UNARMED_START_BOX_ID
  };
}

/** The flag on a background skill whose catalog entry was missing: the reference it asked for. */
const MISSING_CATALOG_REF = 'missingCatalogRef';

/** The catalog reference a background skill asked for and did not find (empty when it was found). */
export const missingCatalogRefOf = (item) => readFlag(item, MISSING_CATALOG_REF);

/**
 * The starter hotlist for a crawler's items, read from their `starterRole` flags only. A starter spell
 * means spell, heal, mana potion; a starter attack means heal, attack; otherwise heal. Shared by `createCrawler` (the
 * created ids) and the pack shaper (the embedded ids), so the two cannot differ.
 * @param {Array<object>} items Item documents or payloads (`id` or `_id`, `flags`)
 * @returns {Object<string, string>} `{ slot1, slot2, ... }` item ids; empty when nothing matches
 */
export function starterHotlist(items) {
  const list = Array.from(items ?? []);
  const byRole = (starterRole) => list.find((i) => starterRoleOf(i) === starterRole);
  const idOf = (item) => item?.id ?? item?._id;
  const heal = idOf(byRole('heal'));
  const spell = idOf(byRole('starterSpell'));
  const attack = idOf(byRole('starterAttack'));
  const potion = idOf(byRole('manaPotion'));
  const order = spell ? [spell, heal, potion] : attack ? [heal, attack] : [heal];
  const out = {};
  order.forEach((id, i) => { if (id) out[`slot${i + 1}`] = id; });
  return out;
}

/**
 * The hotlist slots a crawler starts with: its own, when the payload or document already holds a filled slot (a spec's authored `hotlist`),
 * else the starter hotlist read from the items' roles. Shared by the creator's two writers and the pack shaper, so none overwrites an authored hotlist.
 * @param {object} [current] a `system.hotlist` object
 * @param {Array<object>} items Item documents or payloads
 * @returns {Object<string, string>}
 */
export function hotlistOrStarter(current, items) {
  return Object.values(current ?? {}).some(Boolean) ? { ...current } : { ...current, ...starterHotlist(items) };
}

/**
 * Resolve a species id against the registry. An unknown or empty id falls back to the first
 * registered species (the baseline generic crawler when nothing is registered).
 * @param {string} [id]
 * @returns {object} Species definition
 */
export function resolveCreatorSpecies(id) {
  return (id ? contentRegistry.getSpecies(id) : null) || contentRegistry.getSpeciesList()[0];
}

/** The catalog a build reads when `options.catalog` is not given: the registry's (`{ find, list }`, the shape `compiledCatalogResolver` returns). */
const REGISTRY_CATALOG = Object.freeze({ find: findCatalogEntry, list: catalogEntries });

const cloneDoc = (value) => (globalThis.foundry?.utils?.deepClone ? globalThis.foundry.utils.deepClone(value) : structuredClone(value));

/** A copy of a catalog document with its ids stripped (the copy gets its own `_id`). */
function catalogCopy(canonical) {
  const copy = cloneDoc(canonical);
  delete copy._id;
  delete copy.id;
  return copy;
}

/**
 * A copy of the catalog skill with this identifier, ids stripped; null when the catalog lacks it (or no identifier).
 * @param {string} [identifier]
 * @param {{ find: Function }} [catalog]
 * @returns {object|null}
 */
function starterSkillCopy(identifier, catalog = REGISTRY_CATALOG) {
  const canonical = catalog.find('skills', identifier);
  return canonical ? catalogCopy(canonical) : null;
}

/**
 * The Health Bar HP and the Mana a crawler starts with, from the stats **as enhanced by the payload's own worn gear and
 * active buffs** (the sheet's Stat Budget: enhanced Con gives the HP, enhanced Int the Mana). It uses the model's own pure
 * helpers (`collectGearBonuses`, `collectBuffBonuses`, `statBonuses`), so the numbers the sheet derives on first prepare
 * are the ones stored. With no equipped gear and no active buff it is `10 x` the Con modifier and the Int score, as before.
 * Not handled: Health Bar slot rows and stat substitutions (rare; the model still derives the true maximum on prepare).
 * @param {{ con?: number, int?: number }} stats the unenhanced stats
 * @param {object[]} payloadItems the payload's items (gear with `system.equipped`, buffs with `system.active`)
 * @returns {{ hp: number, mana: number }}
 */
function startingPools(stats, payloadItems) {
  const list = Array.from(payloadItems ?? []);
  const gear = collectGearBonuses(list.filter((item) => item?.type === 'gear' && item.system?.equipped === true));
  const buffs = collectBuffBonuses(list.filter((item) => item?.type === 'buff' && item.system?.active === true));
  const enhanced = (key) => {
    const base = Number(stats?.[key]) || 0;
    const { gearBonus, buffBonus } = statBonuses(base, gear.stats[key], buffs.stats[key], buffs.pct[key], buffs.early[key], buffs.late[key]);
    return base + gearBonus + buffBonus;
  };
  return { hp: 10 * getCOGStatModifier(enhanced('con')), mana: enhanced('int') };
}

/** A finite integer from a spec value, else null. */
const integerOrNull = (raw) => (raw === undefined || raw === null || raw === '' || !Number.isFinite(Number(raw)) ? null : Math.trunc(Number(raw)));

/** The catalog kind a `gear` row of a Race or Class (10.96k, a block crawler) resolves its `ref` in; any other row is an item. */
const GEAR_ROW_CATALOG_KIND = Object.freeze({ race: 'races', class: 'classes' });

/** The trimmed ref a spec row names (read through `firstScalar`, Principle 4); '' when none. */
const refOf = (raw) => String(firstScalar(raw, '') ?? '').trim();

/** The embedded `_id` a spec row asks for, or ''. */
const rowIdOf = (row) => (typeof row?._id === 'string' ? row._id.trim() : '');

/**
 * Pure compiler function that builds a complete Crawler Actor document payload
 * from a specification object.
 *
 * A spec with `floorStart` (D7) and a start floor of 3 to 5 compiles the whole run: the Floor 1 crawler is built first,
 * then every arrival and Race and Class are folded in (`compileFloorStart`), and the payload carries no `floorRun` flag.
 * Every item then has an `_id`. A Floor 3+ `spec.floor` without `floorStart` compiles the same run with every answer open
 * (the lowest legal values and a warning each, or the dice `options.rng` rolls).
 *
 * Optional spec keys a canon character needs (10.96c; a spec without them compiles as before): `level` (wins over the floor's start level; ignored by a
 * floor run), `gender`, `aiFavor` (wins over the species'), `popularity`, `externalBuffs` (up to 3 buff refs: an embedded buff's `_id` or a catalog buff),
 * `starterMode: 'none'` (no starter skill, weapon, spell, potions or box), `skills` (`[{ ref, rank, stat?, name?, _id? }]`, replaces every tier and inherent skill; a Rank
 * above `SKILL_MAX_RANK` is written and warned), `spells` (same shape; a Heal in it replaces the builder's own), `gear` (`[{ _id?, ref?, type?, name?, slot?, equipped?,
 * quantity?, system? }]`, embedded gear, loot or buffs, never through `spec.items`), `hotlist` (up to 10 embedded `_id`s), `keptIds` (`[{ type, identifier, _id }]`).
 * Item ids: `options.ids`, else `contentIds(name)` for a floor run, else `contentIds(spec._id)` for a spec that authors `skills`, `spells` or `gear` (and `contentIds(name)`
 * for one with only `keptIds`); a `keptIds` row wins over all of them.
 *
 * @param {object} spec
 * @param {object} [options]
 * @param {(item?: object) => string} [options.ids] item id source, called with the item it names; when given, every item without an `_id` gets one (the creator passes
 *   `contentIds`, so a draft keeps its ids across edits). A floor start without one uses deterministic ids seeded by the crawler's name.
 * @param {{die: (sides: number) => number}} [options.rng] rolls the dice a floor start leaves open (default: lowest face)
 * @param {Function} [options.snapshot] snapshot source for the floor start (default `snapshotFromPayload`)
 * @param {Function} [options.lookup] sync grant document lookup for Race and Class
 * @param {object} [options.tables] floor table snapshots by key
 * @param {{ race?: Function, class?: Function }} [options.definitions] finds a Race or Class definition by reference before the catalog and world items are asked (a build with no registry, such as build:packs)
 * @param {{ find: (kind: string, ref: string) => object|null, list: (kind: string) => object[] }} [options.catalog] the catalog the refs (tier skills, `skills`, `spells`,
 *   `gear`, Heal, the starter skill, the core skills) resolve against (default: the content registry's). A build with no registry (`build:packs`, the import) passes one.
 * @param {(id?: string) => object|null} [options.species] finds a species definition (default `resolveCreatorSpecies`)
 * @param {'plain'|'drop'} [options.missingRef] a `skills`/`spells`/`gear` ref the catalog lacks: `'plain'` (default) builds a plain item with a warning; `'drop'` does not build
 *   it, pushes `{ ref, _id }` to `options.out.leftOffRefs` and clears its `_id` from `hotlist` and `externalBuffs`, with no warning
 * @param {Array} [options.warnings] receives the loadout warnings (a pack build collects them and fails on any); without it they are printed
 * @param {object} [options.out] receives `{ results, raceClass, raceClassBase, ruleBreaks, choicesNeeded, warnings }` of a floor start
 * @returns {object} Actor creation payload for a Crawler
 */
export function buildCrawlerPayload(spec = {}, options = {}) {
  const catalog = options.catalog ?? REGISTRY_CATALOG;
  const dropMissing = options.missingRef === 'drop';
  const dropped = new Set();
  const speciesData = options.species?.(spec.species) ?? resolveCreatorSpecies(spec.species);
  const species = speciesData.id;
  const skillRows = Array.isArray(spec.skills) ? spec.skills : null;
  const spellRows = Array.isArray(spec.spells) ? spec.spells : null;
  const gearRows = Array.isArray(spec.gear) ? spec.gear : null;
  const tierSelections = spec.tierSelections || {
    tier1: { background: '', skills: [] },
    tier2: { background: '', skills: [] },
    tier3: { background: '', skills: [] },
    tier4: { background: '', skills: [] }
  };
  // `skills` replaces the whole tier resolution, the species' inherent skill included (a sheet lists the one it prints)
  const resolved = skillRows ? { skills: [] } : contentRegistry.resolveSkillRanks(species, tierSelections);
  const floorNumber = parseFloorNumber(spec.floorStart?.startFloor ?? spec.floor) || 1;
  const hasRun = runForStartFloor(floorNumber).length > 0;
  // A Floor 3+ start builds the Floor 1 crawler first; the run is folded in below
  const floorStart = spec.floorStart && typeof spec.floorStart === 'object' ? spec.floorStart : {};
  const floor = hasRun ? floorLabel(1) : floorLabel(floorNumber);

  const stats = {
    str: spec.stats?.str ?? 5,
    dex: spec.stats?.dex ?? 4,
    con: spec.stats?.con ?? 6,
    int: spec.stats?.int ?? 2,
    cha: spec.stats?.cha ?? 3
  };

  const starterMode = spec.starterMode || 'weapon';
  // Starter choices are loadout ids (the registry reader); an unknown id falls back to the slot's first option.
  const wDef = getStarterWeaponDefinition(resolveLoadoutId('weapon', spec.starterWeapon));
  const spellEntry = findLoadout('spell', spec.starterSpell) ?? defaultLoadout('spell');
  const unarmedEntry = findLoadout('unarmed', spec.starterUnarmed) ?? defaultLoadout('unarmed');
  const loadoutWarnings = [];
  if (skillRows && spec.tierSelections) loadoutWarnings.push('both `skills` and `tierSelections` are given; `skills` is used');

  // `skills`, `spells` and `gear` rows name catalog documents by ref. A row whose ref the catalog lacks is built as a plain item with a warning, or (`missingRef: 'drop'`)
  // left off and reported on `options.out.leftOffRefs`, its `_id` cleared from the hotlist and the external buffs.
  const leftOff = (ref, id) => {
    if (id) dropped.add(id);
    if (options.out && typeof options.out === 'object') (options.out.leftOffRefs ??= []).push({ ref, _id: id });
  };
  const rowRank = (row, label) => {
    const rank = Math.max(0, integerOrNull(row?.rank) ?? 0);
    if (rank > SKILL_MAX_RANK) loadoutWarnings.push(`${label} "${row?.name || row?.ref}" has Rank ${rank}, above the highest Rank (${SKILL_MAX_RANK}); written as given`);
    return rank;
  };
  /** The embedded copy of a `skills` or `spells` row, or null when it is left off. */
  const catalogRowItem = (row, kind, type) => {
    const ref = refOf(row?.ref);
    const rowId = rowIdOf(row);
    const entry = ref ? catalog.find(kind, ref) : null;
    if (ref && !entry && dropMissing) { leftOff(ref, rowId); return null; }
    const rank = rowRank(row, type);
    const name = typeof row?.name === 'string' ? row.name.trim() : '';
    let item;
    if (entry) {
      item = catalogCopy(entry);
      item.system = { ...(item.system ?? {}), rank };
      if (type === 'skill' && row.stat && row.stat !== 'none') item.system.stat = String(row.stat).toLowerCase();
      if (name) item.name = name;
    } else {
      if (ref) loadoutWarnings.push(`${type} "${name || ref}" (${ref}) is not in the ${type} catalog; added as a plain ${type}`);
      item = {
        name: name || ref || (type === 'skill' ? 'New Skill' : 'New Spell'),
        type,
        img: type === 'skill' ? 'icons/svg/book.svg' : 'icons/svg/heal.svg',
        system: type === 'skill'
          ? { rank, stat: String(row?.stat || 'str').toLowerCase(), checkType: 'skill', damageModifiers: [] }
          : { rank, stat: String(row?.stat || 'int').toLowerCase(), checkType: 'none' }
      };
      if (ref) item = withFlags(item, { [MISSING_CATALOG_REF]: ref });
    }
    if (rowId) item._id = rowId;
    return item;
  };

  // Merge skills with starter combat loadout
  const finalSkillsMap = new Map();
  for (const s of resolved.skills) {
    finalSkillsMap.set(s.ref ? `ref:${s.ref}` : s.name.toLowerCase().trim(), { ...s });
  }

  // Each item the hotlist maps is stamped with its starter role, so the slots never look items up by name.
  // Adds the role to the item's own system-scope flags, so the flags a catalog copy carries (its source stamp, 7.7c) stay.
  const withRole = (item, starterRole) => {
    item.flags = withStarterRole(item, starterRole).flags;
  };

  const itemPayloads = [];

  // Build embedded Skill Items
  for (const s of finalSkillsMap.values()) {
    // A skill is a catalog skill only through its `ref` (an id). A row without one, or whose ref the catalog lacks, is
    // built from the row's own name and stat; a ref that misses the catalog is reported (never matched by name).
    const canonical = s.ref ? catalog.find('skills', s.ref) : null;
    const catalogMiss = Boolean(s.ref) && !canonical;
    if (catalogMiss) loadoutWarnings.push(`skill "${s.name}" (${s.ref}) is not in the skill catalog; added as a plain skill`);

    if (canonical) {
      const itemObj = cloneDoc(canonical);
      itemObj.system = itemObj.system || {};
      itemObj.system.rank = s.rank;
      if (s.stat && s.stat !== 'none') {
        itemObj.system.stat = s.stat.toLowerCase();
      }
      // The primary attack skill the Floor Simulator boosts first
      if (s.primary) withRole(itemObj, 'primarySkill');
      delete itemObj._id;
      delete itemObj.id;
      itemPayloads.push(itemObj);
    } else {
      itemPayloads.push({
        name: s.name,
        type: 'skill',
        img: 'icons/svg/book.svg',
        ...(s.primary || catalogMiss ? withFlags(s.primary ? withStarterRole({}, 'primarySkill') : {}, catalogMiss ? { [MISSING_CATALOG_REF]: s.ref } : {}) : {}),
        system: {
          rank: s.rank,
          stat: (s.stat || 'str').toLowerCase(),
          checkType: 'skill',
          damageModifiers: []
        }
      });
    }
  }

  // The sheet's own skills (`skills`), after the tier ones (none when `skills` is given)
  for (const row of skillRows ?? []) {
    const item = catalogRowItem(row, 'skills', 'skill');
    if (item) itemPayloads.push(item);
  }

  // The starter skills (weapon skill, or unarmed skill and Damage Effect) at Rank 3. A skill the background already
  // gave is raised instead of duplicated (same identifier, else same name).
  const starterSkills = [];
  let unarmedBox = false;
  if (starterMode === 'weapon') {
    const copy = starterSkillCopy(wDef.skillIdentifier, catalog);
    // An imported book name replaces the example Skill's name; identifier, tags and rules stay the system's.
    const importedName = importedWeaponName(wDef);
    if (copy && importedName) copy.name = importedName;
    starterSkills.push({
      primary: true,
      payload: copy ?? {
        name: wDef.name,
        type: 'skill',
        img: 'icons/svg/book.svg',
        system: {
          ...(wDef.skillIdentifier ? { identifier: wDef.skillIdentifier } : {}),
          rank: STARTER_RANK,
          stat: (wDef.toHitStat || 'str').toLowerCase(),
          checkType: 'skill',
          notes: `Skill: ${wDef.name}`,
          ...starterWeaponSkillFields(wDef, weaponTagsForSkill(wDef.skillIdentifier)),
          damageModifiers: []
        }
      }
    });
  } else if (starterMode === 'unarmed') {
    unarmedBox = true;
    const pkg = starterUnarmedPayloads(unarmedEntry, loadoutWarnings);
    if (pkg.skill) starterSkills.push({ primary: true, payload: pkg.skill });
    if (pkg.effect) starterSkills.push({ primary: false, payload: pkg.effect });
  }
  for (const { primary, payload } of starterSkills) {
    const identifier = payload.system?.identifier;
    const lowered = String(payload.name ?? '').toLowerCase().trim();
    const existing = itemPayloads.find(p => p.type === 'skill' && ((identifier && p.system?.identifier === identifier) || (lowered && String(p.name ?? '').toLowerCase().trim() === lowered)));
    if (existing) {
      existing.system = { ...(existing.system ?? {}), rank: Math.max(Number(existing.system?.rank) || 0, STARTER_RANK) };
      if (primary) withRole(existing, 'primarySkill');
      continue;
    }
    payload.system = { ...(payload.system ?? {}), rank: STARTER_RANK };
    if (primary) withRole(payload, 'primarySkill');
    itemPayloads.push(payload);
  }

  // The sheet's own spells (`spells`). One that resolves to Heal is the crawler's Heal at the sheet's Rank, so the builder's own is not added.
  // A build that drops what the catalog lacks may leave the sheet's own Heal row off because the Heal document is hidden: the plain Heal that stands in then takes
  // that row's `_id`, so the world's copy of the row replaces it in place instead of sitting beside it.
  let leftOffHealId = '';
  const sheetSpells = (spellRows ?? []).map((row) => {
    const item = catalogRowItem(row, 'spells', 'spell');
    const ref = refOf(row?.ref);
    if (!item && ref && rowIdOf(row) && catalog.omitted?.('spells').some((def) => def.system?.identifier === 'heal' && catalogMatch(def, ref))) leftOffHealId = rowIdOf(row);
    return item;
  }).filter(Boolean);
  const sheetHeal = sheetSpells.find((spell) => spell.system?.identifier === 'heal');
  if (sheetHeal) withRole(sheetHeal, 'heal');
  itemPayloads.push(...sheetSpells);

  // All crawlers start with the Heal spell at Rank 1 (the catalog spell with identifier `heal`)
  const healCanonical = sheetHeal ? null : catalog.find('spells', 'heal');
  if (sheetHeal) {
    // the sheet's Heal stands
  } else if (healCanonical) {
    const healItem = cloneDoc(healCanonical);
    healItem.system = healItem.system || {};
    healItem.system.rank = 1;
    healItem.system.rankCeiling = 1;
    withRole(healItem, 'heal');
    delete healItem._id;
    delete healItem.id;
    itemPayloads.push(healItem);
  } else {
    itemPayloads.push(withStarterRole({
      name: 'Heal',
      type: 'spell',
      img: 'icons/svg/heal.svg',
      system: {
        identifier: 'heal',
        rank: 1,
        rankCeiling: 1,
        stat: 'int',
        manaCost: 2,
        range: 'Self only',
        duration: 'Instantaneous',
        cooldown: { value: 0, unit: '' },
        checkType: 'none',
        baseDamage: { dice: '', stat: 'none', damageType: '' },
        healing: { hasHealing: true, barsFormula: '2' },
        tags: ['school.healing'],
        description: 'Heal 2 Health Bar slots.'
      }
    }, 'heal'));
    if (leftOffHealId) itemPayloads[itemPayloads.length - 1]._id = leftOffHealId;
  }

  // If starterMode === 'weapon': add the weapon to inventory (gear) and equip it. The weapon is the starter attack: no
  // separate attack item, which would take the weapon's hands a second time and stay equipped when the weapon is stowed.
  if (starterMode === 'weapon') {
    const weaponTags = weaponTagsForSkill(wDef.skillIdentifier);
    // Step 10 (core p. 108): a unique weapon is written as its own name with the listed weapon in parentheses
    const weaponName = typeof spec.starterWeaponName === 'string' && spec.starterWeaponName.trim() ? spec.starterWeaponName.trim() : wDef.name;
    // A kit's weapon may roll other base dice than its listed weapon (core p. 115): kept only as a plain NdM, on the weapon item's own override
    const kitBase = normalizeBaseDamage({ dice: spec.starterWeaponBaseDamage });
    const kitBaseDamage = baseDamageDice(kitBase) ? kitBase.dice : '';
    itemPayloads.push(withStarterRole({
      name: weaponName,
      type: 'gear',
      img: wDef.img || 'icons/svg/sword.svg',
      system: {
        slot: 'hands',
        quantity: 1,
        equipped: true,
        isWeapon: true,
        toHitStat: wDef.toHitStat,
        drBonus: 0,
        ...(wDef.skillIdentifier ? { associatedSkills: [wDef.skillIdentifier] } : {}),
        ...(weaponTags.length ? { tags: weaponTags } : {}),
        ...(wDef.wieldMode ? { wieldMode: wDef.wieldMode } : {}),
        ...(kitBaseDamage ? { baseDamage: { dice: kitBaseDamage } } : {}),
        notes: wDef.effects || `Equipped weapon: ${wDef.name}`
      }
    }, 'starterAttack'));
    const ammunition = starterAmmunitionPayload(wDef);
    if (ammunition) itemPayloads.push(ammunition);
  } else if (starterMode === 'spell') {
    const spellItem = starterSpellPayload(spellEntry, loadoutWarnings);
    // A `spells` row of the same identifier is the one copy: its rank wins, and it takes the starter role
    const sheetCopy = spellItem?.system?.identifier ? sheetSpells.find((spell) => spell.system?.identifier === spellItem.system.identifier) : null;
    if (sheetCopy) withRole(sheetCopy, 'starterSpell');
    else if (spellItem) {
      spellItem.system = { ...(spellItem.system ?? {}), rank: STARTER_RANK };
      withRole(spellItem, 'starterSpell');
      itemPayloads.push(spellItem);
    }

    // The potions restore mana by their outcome row (never by name or notes)
    const potion = starterPotionPayload(STARTER_POTION_COUNT, loadoutWarnings);
    if (potion) {
      withRole(potion, 'manaPotion');
      itemPayloads.push(potion);
    }
  }

  // Step 10 (core p. 113): clothes are gear worn on the torso (not equipped here, so the sheet's own slot checks run when
  // they are); an interesting or useful item and weird stuff are plain loot. Stamped, so starting gear is found by flag, never by name.
  for (const { kind, name: gearName, quantity } of sanitizeStartingGear(spec.startingGear)) {
    itemPayloads.push(withStarterRole(kind === 'clothing'
      ? { name: gearName, type: 'gear', system: { slot: 'torso', quantity, equipped: false, isWeapon: false } }
      : { name: gearName, type: 'loot', system: { quantity, lootType: 'consumable' } }, 'startingGear'));
  }

  // The sheet's gear, loot and buffs (`gear`): a copy of a catalog item (`ref`) or one built as given, with the row's slot, equipped state and quantity written over it.
  // Pushed here, never through `spec.items`.
  for (const row of gearRows ?? []) {
    const ref = refOf(row?.ref);
    const rowId = rowIdOf(row);
    const isBuff = row?.type === 'buff';
    const entry = ref ? catalog.find(isBuff ? 'buffs' : GEAR_ROW_CATALOG_KIND[row?.type] ?? 'items', ref) : null;
    if (ref && !entry && dropMissing) { leftOff(ref, rowId); continue; }
    const name = typeof row?.name === 'string' ? row.name.trim() : '';
    let item;
    if (entry) {
      item = catalogCopy(entry);
    } else {
      if (ref) loadoutWarnings.push(`item "${name || ref}" (${ref}) is not in the item catalog; added as given`);
      item = { name: name || ref || 'New Item', type: typeof row?.type === 'string' && row.type ? row.type : 'gear', system: {} };
      if (ref) item = withFlags(item, { [MISSING_CATALOG_REF]: ref });
    }
    if (name) item.name = name;
    item.system = { ...(item.system ?? {}), ...(row?.system && typeof row.system === 'object' ? structuredClone(row.system) : {}) };
    if (typeof row?.slot === 'string') item.system.slot = row.slot;
    if (typeof row?.equipped === 'boolean') item.system.equipped = row.equipped;
    if (row?.quantity !== undefined && integerOrNull(row.quantity) !== null) item.system.quantity = integerOrNull(row.quantity);
    if (rowId) item._id = rowId;
    itemPayloads.push(item);
  }

  // A caller that collects warnings (the pack build, which fails on any) gets them; a world prints them.
  const emit = (message) => {
    if (Array.isArray(options.warnings)) options.warnings.push({ path: 'Crawler creation', message, code: 'spec' });
    else console.warn(`Sprinter RPG | Crawler creation: ${message}`);
  };
  for (const message of loadoutWarnings) emit(message);

  // Append any extra items passed in spec
  if (Array.isArray(spec.items)) {
    itemPayloads.push(...spec.items);
  }

  // Core skills (`kind.core`: Intervene, Call a Play) every crawler has, skipping any already in the payload (E7.9 D9)
  itemPayloads.push(...coreSkillPayloads(itemPayloads, catalog));
  // A build that drops what the catalog lacks also reports the rows it would have added from the documents the catalog hides: the core skills, and Heal when
  // only a plain one stands in. They get the ids a build with those documents gives them (`keptOff` is read after the ids are set, below).
  const keptOff = [];
  if (dropMissing && typeof catalog.omitted === 'function') {
    for (const phantom of coreSkillPayloads(itemPayloads, { list: (kind) => catalog.omitted(kind) })) keptOff.push({ ref: phantom.system?.identifier, item: phantom, absent: true });
    const heal = itemPayloads.find((item) => item.type === 'spell' && item.system?.identifier === 'heal');
    if (heal && !sheetHeal && !healCanonical && !leftOffHealId && catalog.omitted('spells').some((def) => def.system?.identifier === 'heal')) keptOff.push({ ref: 'heal', item: heal, absent: false });
  }

  const pools = startingPools(stats, itemPayloads);
  const maxHp = pools.hp;
  const maxMana = pools.mana;
  const aiFavor = integerOrNull(spec.aiFavor) ?? speciesData.aiFavor;
  const popularity = integerOrNull(spec.popularity);
  const gender = typeof spec.gender === 'string' ? spec.gender.trim() : '';
  const level = integerOrNull(spec.level);

  const ownership = spec.ownership || {
    default: globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.NONE ?? 0,
    ...(globalThis.game?.user?.id ? { [globalThis.game.user.id]: globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3 } : {})
  };

  const isRuleBreak = Boolean(spec.ruleBreak || spec.isRuleBreak);
  const name = (spec.name || '').trim() || 'New Crawler';

  const heldBoxes = [...(Array.isArray(spec.lootBoxes) ? spec.lootBoxes : []), ...(unarmedBox ? [unarmedStartBox(name)] : [])];

  const payload = {
    name,
    type: 'crawler',
    ownership,
    prototypeToken: {
      actorLink: true,
      name,
      ...bodySizedPrototype(sanitizeSizeId(spec.size) || DEFAULT_SIZE)
    },
    system: {
      abilities: {
        str: { value: stats.str, unenhanced: stats.str },
        dex: { value: stats.dex, unenhanced: stats.dex },
        con: { value: stats.con, unenhanced: stats.con },
        int: { value: stats.int, unenhanced: stats.int },
        cha: { value: stats.cha, unenhanced: stats.cha }
      },
      attributes: {
        aiFavor,
        size: sanitizeSizeId(spec.size) || DEFAULT_SIZE,
        hp: {
          value: maxHp,
          max: maxHp,
          temp: 0,
          buffTemp: 0,
          pct: 100
        },
        mana: {
          value: maxMana,
          max: maxMana,
          pct: 100
        }
      },
      // Species is the origin at induction, not a race: Race and Class come from the applier
      tags: Array.isArray(speciesData.tags) ? [...speciesData.tags] : [],
      details: {
        floor,
        level: hasRun ? 1 : level >= 1 ? level : startLevelForFloor(floorNumber),
        crawlerNumber: spec.crawlerNumber || '',
        ...(gender || (typeof spec.gender === 'string' && Object.hasOwn(spec, 'gender')) ? { gender } : {}),
        ...(popularity !== null ? { popularity } : {}),
        // The Top Ten place (core p. 282): one of the ten places, else left unset (not listed)
        ...(topTenPlace(spec.topTen) ? { topTen: topTenPlace(spec.topTen) } : {}),
        // Free prose (commas are text, never a list): the sheet's Notes field
        notes: typeof spec.description === 'string' ? spec.description : '',
        pastTrauma: spec.pastTrauma || '',
        looseEnds: spec.looseEnds || '',
        regrets: spec.regrets || '',
        // The party key joins crawlers into one party (space joins read it); left to the schema default when the spec has none
        ...(typeof spec.party === 'string' && spec.party.trim() ? { party: spec.party.trim() } : {})
      },
      // Unopened boxes the crawler holds (`system.lootBoxes[]`), sanitised; the schema default when the spec has none
      ...(heldBoxes.length ? { lootBoxes: sanitizeLootBoxEntries(heldBoxes) } : {})
    },
    flags: isRuleBreak ? withRuleBreak({ flags: spec.flags }).flags : { ...(spec.flags || {}) },
    items: itemPayloads
  };

  // Item ids: the caller's source, else the floor run's (by name), else (a spec that authors its own skills, spells or gear) by the crawler's `_id`.
  // A `keptIds` row gives the item of that type and identifier the `_id` it names (a build keeps an id a world already imported); with no other source the rest take `contentIds(name)`.
  const keptRows = Array.isArray(spec.keptIds) ? spec.keptIds.filter((row) => row?._id) : [];
  const authored = Boolean(skillRows || spellRows || gearRows);
  const seeded = options.ids ?? (hasRun ? contentIds(name) : authored && spec._id ? contentIds(spec._id) : keptRows.length ? contentIds(name) : null);
  const keptRow = (item) => keptRows.find((row) => row.type === item?.type && row.identifier === String(item?.system?.identifier ?? '').trim());
  const ids = seeded && keptRows.length ? (item) => keptRow(item)?._id ?? seeded(item) : seeded;
  if (ids) for (const item of payload.items) if (!item._id) item._id = ids(item);
  if (ids) for (const { ref, item, absent } of keptOff) leftOff(ref, absent ? ids(item) : item._id);

  // Slots that name an embedded item by `_id`: an id the payload lacks is dropped with a warning (silently when the build itself left that row off)
  const embeddedIds = new Set(payload.items.map((item) => item._id).filter(Boolean));
  if (Array.isArray(spec.hotlist)) {
    const hotlist = {};
    spec.hotlist.slice(0, HOTLIST_SLOTS).forEach((raw, index) => {
      const id = refOf(raw);
      if (!id || dropped.has(id)) return;
      if (embeddedIds.has(id)) hotlist[`slot${index + 1}`] = id;
      else emit(`hotlist slot ${index + 1} names "${id}", which is no embedded item; dropped`);
    });
    if (Object.keys(hotlist).length) payload.system.hotlist = hotlist;
  }
  if (Array.isArray(spec.externalBuffs)) {
    const externalBuffs = {};
    spec.externalBuffs.slice(0, EXTERNAL_BUFF_SLOTS).forEach((raw, index) => {
      const ref = refOf(raw);
      if (!ref || dropped.has(ref)) return;
      if (embeddedIds.has(ref) || catalog.find('buffs', ref)) externalBuffs[`buff${index + 1}`] = ref;
      else emit(`external buff ${index + 1} names "${ref}", which is no embedded buff or catalog buff; dropped`);
    });
    if (Object.keys(externalBuffs).length) payload.system.attributes.externalBuffs = externalBuffs;
  }
  if (!hasRun) return payload;

  const compiled = compileFloorStart(payload, { ...floorStart, startFloor: floorNumber }, {
    ids, rng: options.rng, snapshot: options.snapshot, lookup: options.lookup, tables: options.tables, definitions: options.definitions
  });
  if (options.out && typeof options.out === 'object') {
    Object.assign(options.out, { results: compiled.results, raceClass: compiled.raceClass, raceClassBase: compiled.raceClassBase, ruleBreaks: compiled.ruleBreaks, choicesNeeded: compiled.choicesNeeded, warnings: compiled.warnings });
  }
  return compiled.payload;
}


// The one payload entry point delegates here for type 'crawler'.
registerPayloadDelegate('crawler', buildCrawlerPayload);
