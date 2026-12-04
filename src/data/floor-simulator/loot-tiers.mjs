/**
 * Floor Simulator loot tiers (Question J (a)).
 * `LOOT_TIERS[slot][tier]` holds the book's tier numbers (bonuses, DR, quantities, Ranks) with original item names.
 * The system ships these as rules; a homebrew or content module replaces them with `CONFIG.COG.lootTiers`
 * (read through `getLootTiers()`), so nothing here is a closed enum.
 *
 * Shape: `LOOT_TIERS[slot][tier] = { label, spellsAllowed, bonuses?, options: [Option], spells? }`.
 *  - `bonuses` (weapons and armor): `{ skill, damage, stat, scroll, aiFavorRatings, dr, tags, resistance, con, grantSkillChoices, grantSkill }`.
 *  - `options`: what the player can take instead of Spells. `{ id, label, kind, ... }` with kind one of
 *    `weaponUpgrade | weaponNew | armor | item | bracelet | accessory | skillPotion | consumable | scrollSpell`.
 *  - `spells` (weapon, armor, item tiers): `{ variants: [{ id, picks: ['1d4', ...], potions }] }`; each pick is a Rank die.
 *
 * `compileLootPick(slot, tier, choice, state, ctx)` turns one chosen option into payloads and updates through
 * `buildPayload`. It is pure: it reads the working state and writes nothing; the step applies the result.
 */
import { findCatalogEntry } from '../../content/catalog-lookup.mjs';
import { damageTypesOfRarity } from '../../utils/damage/damage-types.mjs';
import { getStarterWeaponDefinition, starterPotionPayload, weaponTagsForSkill } from '../../content/creation-loadouts.mjs';
import { buildPayload } from '../builders/item-payload.mjs';
import { skillPotionPayload } from '../skill-potion-payload.mjs';
import { POTION_LOOT_TYPE, subjectTag, identityTag } from '../tag-vocabulary.mjs';
import { COGRaceClassApplier } from '../race-class-applier.mjs';
import { cleanText } from './state.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { stableId } from '../../utils/stable-id.mjs';
import { prefillAiFavorRating } from '../../utils/character/ai-favor.mjs';
import { HAZARD_BREAKS_ON, HAZARD_ENCHANTMENTS, breakItemUpdate, buildEnchantmentWrite, enchantmentCount } from '../../utils/crafting/crafting-engine.mjs';

export const LOOT_SLOTS = Object.freeze(['weapon', 'armor', 'item', 'consumable']);

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * The books' items the options below point at by `_id` (12.22): a world that imported the book has them in the catalog, and an
 * option builds from that copy (the book's own name and text); a world without them builds the option's own spec, the fallback.
 * Ids by list position: core pp. 183-184 and 216-218 (`17` and `18` the first two explosives, `26`-`38` the loot-list goods
 * and potions, `48` the race bracelet, `55` and `56` the two scratchers). The mana potion comes from the loadout reader.
 */
const BOOK_ITEM = Object.freeze({
  healing: 'dccitm1000000026', bandages: 'dccitm1000000028', rope: 'dccitm1000000029', canoe: 'dccitm1000000030',
  bicycle: 'dccitm1000000031', glider: 'dccitm1000000032', torches: 'dccitm1000000033', antidotes: 'dccitm1000000034',
  goodHealing: 'dccitm1000000036', premiumHealing: 'dccitm1000000038', dynamite: 'dccitm1000000017', goodDynamite: 'dccitm1000000018',
  remedyTicket: 'dccitm1000000055', orbitTicket: 'dccitm1000000056'
});
const ANTIDOTE_REF = BOOK_ITEM.antidotes;
/** The antidote's one row (Table 11, core p. 97): it treats Poisoned only. The fallback below builds it when the catalog does not resolve the id. */
const ANTIDOTE_OUTCOME = { name: 'Detox Cleansing', type: 'cure_debuff', debuffTarget: 'poisoned', targetType: 'self', description: 'Removes the Poisoned debuff from the crawler.' };

/** The torches option takes the book's Torches (`BOOK_ITEM.torches`) by reference like the antidote. */
/** The Torch's light when the catalog does not resolve the id: bright 20 ft, dim out to 40 ft (20 ft beyond the bright), about an hour (core p. 117). */
const TORCH_LIGHT = Object.freeze({ bright: 20, dim: 40, animation: 'torch', mode: 'carried', duration: { type: 'hours', value: 1 } });
const TORCH_TAGS = Object.freeze(['kind.loot', 'rule.emits-light']);
/** The scratchers' cooldown (core p. 218): 30 minutes. */
const SCRATCHER_COOLDOWN = Object.freeze({ value: 30, unit: 'minutes' });

const heal = (name, bars) => ({ name, type: 'heal', healBars: bars, targetType: 'self' });
const consumable = (id, label, name, quantity, outcomes, extra = {}) => ({
  id, label, kind: 'consumable', name, quantity, outcomes, ...(BOOK_ITEM[id] ? { catalog: BOOK_ITEM[id] } : {}), ...extra
});
const mundane = (id, label, name) => ({ id, label, kind: 'item', name, description: `${label}. Narrative only.`, catalog: BOOK_ITEM[id] });

/** Stat and paired Skill of the Gold accessory (the book's five pairs). */
const ACCESSORY_PAIRS = Object.freeze([
  { id: 'str', stat: 'str', skill: 'climbing', label: 'Strength and Climbing' },
  { id: 'dex', stat: 'dex', skill: 'lockpicking', label: 'Dexterity and Lockpicking' },
  { id: 'int', stat: 'int', skill: 'fabricate', label: 'Intelligence and Fabricate' },
  { id: 'con', stat: 'con', skill: 'survival', label: 'Constitution and Survival' },
  { id: 'cha', stat: 'cha', skill: 'streetwise', label: 'Charisma and Streetwise' }
]);

const SPELL_VARIANTS = Object.freeze({
  bronze: [{ id: 'a', picks: ['1d4'], potions: 1 }],
  silver: [{ id: 'a', picks: ['2d4'], potions: 2 }, { id: 'b', picks: ['1d4', '1d4'], potions: 0 }],
  gold: [{ id: 'a', picks: ['1d4', '1d4', '1d4'], potions: 3 }],
  platinum: [{ id: 'a', picks: ['2d4', '2d4'], potions: 4 }, { id: 'b', picks: ['1d4', '1d4', '1d4', '1d4'], potions: 0 }]
});

const slotTier = (tier, label, spellsAllowed, rest) => ({ tier, label, spellsAllowed, ...rest });

function weaponTier(tier, bonuses, withUpgrade) {
  const options = [];
  if (withUpgrade) options.push({ id: 'upgrade', label: 'Upgrade your weapon', kind: 'weaponUpgrade' });
  options.push({ id: 'new', label: 'A new weapon', kind: 'weaponNew', defaultName: tier === 'bronze' ? 'Amusing Weapon' : 'Prize Weapon', damageDice: tier === 'bronze' ? '1d6' : null, ...(tier === 'bronze' ? { forceDice: '1d6' } : {}) });
  return slotTier(tier, `${tier} weapon`, true, { bonuses, options, spells: { variants: SPELL_VARIANTS[tier] } });
}

function armorTier(tier, bonuses) {
  return slotTier(tier, `${tier} armor`, true, {
    bonuses, options: [{ id: 'armor', label: `${tier} armor`, kind: 'armor', defaultName: tier === 'bronze' ? 'Awkward Padding' : 'Prize Armor' }],
    spells: { variants: SPELL_VARIANTS[tier] }
  });
}

/** The book's tier numbers with original item names. Frozen; copy before editing. */
/** The Bronze loot weapon's book rating: "AI Favor: 2 when fighting Bosses" (the target is any registered boss tier). */
const BRONZE_BOSS_RATING = Object.freeze({ label: '', value: 2, condition: { all: ['subject.mob.boss'], any: [], none: [] }, minRank: 0, maxRank: null });

/** A thrown explosive as consumable gear with its area (Question 3020 a): `radius` is the Blast, `splash` the ring beyond it. */
const explosive = (id, label, name, damage, radius, splash) => ({
  id, label, kind: 'consumable', name, quantity: 1, catalog: BOOK_ITEM[id], explosive: { damage, damageType: 'Bludgeoning', radius, splash }
});

const scratcher = (id, label, name, outcomes) => consumable(id, label, name, 1, outcomes, { lootType: 'scratch_ticket', cooldown: { ...SCRATCHER_COOLDOWN } });

export const LOOT_TIERS = Object.freeze({
  weapon: Object.freeze({
    bronze: weaponTier('bronze', { aiFavorRatings: [BRONZE_BOSS_RATING] }, false),
    silver: weaponTier('silver', { skill: 1, damage: 1 }, true),
    gold: weaponTier('gold', { skill: 1, scroll: true }, true),
    platinum: weaponTier('platinum', { skill: 2, stat: 3, statChoices: ['str', 'dex'], scroll: true }, true)
  }),
  armor: Object.freeze({
    bronze: armorTier('bronze', { dr: 1 }),
    silver: armorTier('silver', { dr: 2, tags: ['rule.anti-piercing'] }),
    gold: armorTier('gold', { dr: 3, resistanceRarity: 'uncommon' }),
    platinum: armorTier('platinum', { dr: 4, con: 5, grantSkill: 3, grantSkillChoices: ['catcher', 'taunt'] })
  }),
  item: Object.freeze({
    bronze: slotTier('bronze', 'bronze item', true, {
      options: [
        mundane('rope', '50 feet of rope', 'Coil of Rope (50 ft)'), mundane('bicycle', 'A bicycle', 'Folding Bicycle'),
        mundane('canoe', 'A canoe and paddle', 'Canoe and Paddle'), mundane('glider', 'A hang glider', 'Hang Glider')
      ],
      spells: { variants: SPELL_VARIANTS.bronze }
    }),
    silver: slotTier('silver', 'silver item', true, {
      options: [{ id: 'bracelet', label: 'Friendship Bracelet of a race', kind: 'bracelet', name: 'Friendship Bracelet' }],
      spells: { variants: SPELL_VARIANTS.silver }
    }),
    gold: slotTier('gold', 'gold item', true, {
      bonuses: { stat: 3, skill: 3 },
      options: ACCESSORY_PAIRS.map(p => ({ ...p, kind: 'accessory', name: 'Prize Accessory' })),
      spells: { variants: SPELL_VARIANTS.gold }
    }),
    platinum: slotTier('platinum', 'platinum item', true, {
      bonuses: { skillRank: 3 },
      options: [{ id: 'skillPotion', label: '+3 Skill Potion (permanent)', kind: 'skillPotion', name: 'Potion of Study' }],
      spells: { variants: SPELL_VARIANTS.platinum }
    })
  }),
  consumable: Object.freeze({
    bronze: slotTier('bronze', 'bronze consumable', false, {
      options: [
        consumable('healing', '10 Healing Potions (5 Health Bar slots)', 'Healing Potion', 10, [heal('Healing', 5)], { usedInto: 'empty-bottle', lootType: POTION_LOOT_TYPE }),
        consumable('bandages', '10 Bandages (remove Blood Trail)', 'Bandages', 10, [{ name: 'Bind the wound', type: 'cure_debuff', debuffTarget: 'blood-trail', targetType: 'self' }]),
        consumable('torches', '10 Torches (20 ft bright, 20 ft dim, about an hour)', 'Torch', 10, [], { light: { ...TORCH_LIGHT }, tags: [...TORCH_TAGS], notes: 'Each Use lights one torch. It burns for about an hour, or until you put it out from the token controls.' }),
        explosive('dynamite', '1 stick of basic dynamite', 'Stick of Dynamite', '1d6', 0, 5)
      ]
    }),
    silver: slotTier('silver', 'silver consumable', false, {
      options: [
        { id: 'antidotes', label: 'Two Poison Antidotes', kind: 'consumable', catalog: ANTIDOTE_REF, name: 'Antidote Flask', quantity: 2, outcomes: [ANTIDOTE_OUTCOME], usedInto: 'empty-bottle', lootType: POTION_LOOT_TYPE },
        consumable('goodHealing', 'One Silver Healing Tonic (6 Health Bar slots)', 'Silver Healing Tonic', 1, [heal('Silver healing', 6)], { usedInto: 'empty-bottle', lootType: POTION_LOOT_TYPE }),
        explosive('goodDynamite', 'One stick of fine dynamite', 'Stick of Fine Dynamite', '2d6', 5, 5)
      ]
    }),
    gold: slotTier('gold', 'gold consumable', false, {
      options: [
        { id: 'scroll', label: 'A Spell Scroll of a random spell, cast at Rank 5', kind: 'scrollSpell', rank: 5 },
        consumable('premiumHealing', 'One Premium Healing Draught (7 Health Bar slots, mends one Minor Injury)', 'Premium Healing Draught', 1, [
          heal('Premium healing', 7), { name: 'Mend', type: 'mend_injury', injurySeverity: 'minor', targetType: 'self' }
        ], { usedInto: 'empty-bottle', lootType: POTION_LOOT_TYPE })
      ]
    }),
    platinum: slotTier('platinum', 'platinum consumable', false, {
      options: [
        // 1d2 (p. 218): 1 is the Staggered Debuff, 2 a Rank 15 Heal Other on the target; both within 20 feet.
        scratcher('remedyTicket', 'A Slip or Soothe Scratcher ticket', 'Slip or Soothe Scratcher', [
          { name: 'Slippery floor', weight: 1, type: 'debuff', debuffIdentifier: 'staggered', targetType: 'target', description: 'One target within 20 feet is covered in slippery lube and gains the Staggered Debuff.' },
          { name: 'Soothing tonic', weight: 1, type: 'spell', spellIdentifier: 'heal-others', spellRank: 15, targetType: 'target', description: 'One target within 20 feet is affected by a Rank 15 Heal Other.' }
        ]),
        // 1d6 (p. 218): on a 1 the user takes 2d12+F Electric damage; on a 2 to 6 the target does.
        scratcher('orbitTicket', 'A Static Roulette Scratcher ticket', 'Static Roulette Scratcher', [
          { name: 'Backfire', weight: 1, type: 'damage', damage: '2d12 + @floor', damageType: 'Electric', targetType: 'self', description: 'A loud buzzing noise erupts and the shock finds you: 2d12+F Electric damage to the user.' },
          { name: 'Shock', weight: 5, type: 'damage', damage: '2d12 + @floor', damageType: 'Electric', targetType: 'target', description: 'A loud buzzing noise erupts and the target takes 2d12+F Electric damage.' }
        ])
      ]
    })
  })
});

/** The active tier set: `CONFIG.COG.lootTiers` when a module or world replaced it, else the system's. */
export function getLootTiers() {
  const configured = globalThis.CONFIG?.COG?.lootTiers;
  if (isObj(configured) && Object.keys(configured).length) return configured;
  return LOOT_TIERS;
}

/**
 * The slot cards a Table 25 row offers, optionally filtered to `tiers` (D4a).
 * @param {{ options?: object[] }|null} row a TableSnapshot row
 * @param {string[]|null} tiers null keeps every slot
 * @returns {Array<{ slot: string, tier: string, spellsAllowed: boolean, label: string }>}
 */
export function slotsForTiers(row, tiers = null) {
  const wanted = Array.isArray(tiers) && tiers.length ? new Set(tiers.map(cleanText)) : null;
  return (Array.isArray(row?.options) ? row.options : [])
    .filter(o => o?.kind === 'lootSlot' && o.slot && o.tier && (!wanted || wanted.has(cleanText(o.tier))))
    .map(o => ({ slot: cleanText(o.slot), tier: cleanText(o.tier), spellsAllowed: o.spellsAllowed !== false && cleanText(o.slot) !== 'consumable', label: cleanText(o.label) }));
}

function newPick() {
  return { creates: [], updates: [], unequip: [], newWeapon: null, notes: [], warnings: [], breaks: [], scrollPending: false, summary: '' };
}

const skillName = (ctx, identifier) => ctx?.catalog?.skills?.find(s => s.identifier === identifier)?.name || identifier;

/** buildPayload with its warnings routed to the pick's warning list. */
function build(out, type, spec, label) {
  const warnings = [];
  const payload = buildPayload(type, spec, { warnings });
  for (const w of warnings) out.warnings.push(`${label}: ${w.message}`);
  return payload;
}

const skillGrant = (ctx, identifier, value) => ({ kind: 'skill', identifier, label: skillName(ctx, identifier), value });

function catalogCopy(ref, quantity) {
  const entry = findCatalogEntry('items', ref);
  if (!entry) return null;
  const copy = structuredClone(entry);
  delete copy._id;
  delete copy.id;
  copy.system = { ...(copy.system ?? {}), quantity };
  return copy;
}

function lootSpec(option) {
  return {
    name: option.name,
    system: {
      quantity: option.quantity ?? 1, lootType: option.lootType ?? 'consumable', executionMode: option.lootType === 'scratch_ticket' ? '' : 'all',
      cooldown: option.cooldown ?? { value: 0, unit: '' }, outcomes: structuredClone(option.outcomes ?? []), notes: option.notes ?? '',
      description: option.description ?? option.notes ?? '',
      ...(option.usedInto ? { usedInto: option.usedInto } : {}),
      ...(option.light ? { light: structuredClone(option.light) } : {}),
      ...(option.tags ? { tags: [...option.tags] } : {})
    }
  };
}

/** A thrown explosive: consumable gear that names its area, with one damage row on the closest mob (Question 3020 a). */
function explosiveSpec(option) {
  const { damage, damageType, radius, splash } = option.explosive;
  return {
    name: option.name,
    system: {
      slot: 'accessory', quantity: option.quantity ?? 1, equipped: false, isWeapon: false, hasActivatedAbility: true, executionMode: 'all',
      tags: ['usage.consumable'],
      area: { hasArea: true, shape: 'blast', radius, splash, targetFilter: 'enemies' },
      outcomes: [{ name: 'Blast', type: 'damage', damage, damageType, targetType: 'closest_mob' }],
      description: `<p>Thrown. ${escapeAttr(damage)} ${escapeAttr(damageType)} damage, ${escapeAttr(radius)} ft Blast radius plus ${escapeAttr(splash)} ft Splash.</p>`
    }
  };
}

function weaponBonusRows(ctx, bonuses, skill, stat, out, label) {
  const grants = [];
  const damageModifiers = [];
  if (bonuses.skill) {
    if (skill) grants.push(skillGrant(ctx, skill, bonuses.skill));
    else out.warnings.push(`${label}: no weapon Skill was named, so the +${bonuses.skill} Skill bonus was skipped.`);
  }
  if (bonuses.damage) damageModifiers.push({ label: `+${bonuses.damage} damage`, mode: 'add', value: bonuses.damage });
  // A new weapon carries the stat row itself; an upgrade stamps it as its own ledger entry.
  const statRows = bonuses.stat && stat ? [{ kind: 'stat', stat, value: bonuses.stat }] : [];
  return { grants, damageModifiers, statRows };
}

function pickStat(out, bonuses, choice, label) {
  if (!bonuses.stat) return '';
  const choices = Array.isArray(bonuses.statChoices) ? bonuses.statChoices : [];
  const picked = cleanText(choice.stat).toLowerCase() || choices[0] || '';
  if (choices.length && !choices.includes(picked)) out.breaks.push({ key: 'offOption', reason: `${label}: ${picked || 'that stat'} is not one of ${choices.join(' or ')}` });
  return picked;
}

function compileWeapon(option, tierSpec, choice, state, ctx, out, label, rollHazard) {
  const bonuses = tierSpec.bonuses ?? {};
  const weapons = Array.isArray(state.weapons) ? state.weapons : [];
  const stat = pickStat(out, bonuses, choice, label);
  if (option.kind === 'weaponUpgrade') {
    const weapon = weapons.find(w => w.id === cleanText(choice.weaponId)) ?? weapons.find(w => w.equipped) ?? weapons[0];
    if (!weapon) { out.warnings.push(`${label}: there is no weapon to upgrade.`); return; }
    const skill = cleanText(choice.skill) || cleanText(weapon.skillIdentifier);
    const rows = weaponBonusRows(ctx, bonuses, skill, stat, out, label);
    const update = { _id: weapon.id };
    // The book applies the over-enchanting 1d10 "by any means": a weapon already at the engine's threshold risks breaking.
    const enchantCount = enchantmentCount(weapon);
    if (enchantCount >= HAZARD_ENCHANTMENTS && typeof rollHazard === 'function') {
      const roll = rollHazard();
      if (roll) {
        const destroyed = roll.total <= HAZARD_BREAKS_ON;
        out.hazard = { weaponId: weapon.id, name: weapon.name, count: enchantCount, total: roll.total, dice: roll.dice ?? null, destroyed };
        if (destroyed) {
          Object.assign(update, breakItemUpdate(weapon, { destroyed: true }));
          out.updates.push(update);
          out.upgrade = { weaponId: weapon.id, destroyed: true, grants: [], damageModifiers: [], enchantments: [] };
          out.summary = `${weapon.name} destroyed by the over-enchant roll`;
          return;
        }
      }
    }
    // One ledger entry per bonus (the book: a Skill Rank and a damage bonus are two enchantments): stamped rows plus an entry each.
    // No dialog; the simulator's own Rule Break keys decide.
    const templates = [];
    if (rows.grants.length) templates.push({ label: option.label || 'Weapon upgrade', property: '', category: 'active', bonusLevel: bonuses.skill, rows: { grants: rows.grants } });
    if (rows.damageModifiers.length) templates.push({ label: `+${bonuses.damage} damage`, property: '', category: 'other', bonusLevel: bonuses.damage, rows: { damageModifiers: rows.damageModifiers } });
    if (bonuses.stat && stat) templates.push({ label: `+${bonuses.stat} ${stat.toUpperCase()}`, property: '', category: 'stat', bonusLevel: bonuses.stat, rows: { grants: [{ kind: 'stat', stat, value: bonuses.stat, label: `+${bonuses.stat} ${stat.toUpperCase()}` }] } });
    let working = { grants: weapon.grants, damageModifiers: weapon.damageModifiers, enchantments: weapon.enchantments };
    const stamped = { grants: [], damageModifiers: [] };
    const entries = [];
    for (const template of templates) {
      // The ledger id follows the weapon and the bonus, so the same answers compile to the same payload.
      const written = buildEnchantmentWrite(working, template, { id: stableId(`upgrade:${weapon.id}:${template.label}:${(working.enchantments ?? []).length}`), method: 'floor-simulator' });
      Object.assign(update, written.update);
      working = { ...working, ...Object.fromEntries(Object.entries(written.update).map(([key, value]) => [key.slice('system.'.length), value])) };
      for (const array of Object.keys(stamped)) stamped[array].push(...(written.rows[array] ?? []));
      entries.push(written.entry);
    }
    out.updates.push(update);
    out.upgrade = { weaponId: weapon.id, grants: stamped.grants, damageModifiers: stamped.damageModifiers, enchantments: entries };
    out.summary = `${weapon.name} upgraded`;
  } else {
    const def = getStarterWeaponDefinition(cleanText(choice.weapon) || cleanText(choice.name) || option.defaultName);
    const name = cleanText(choice.name) || def.name;
    // The weapon's Skill supplies its Base Damage. A starter weapon type (it has a Skill) never takes an override; the option's
    // own dice apply only to a weapon that is no starter type (the unnamed default).
    let baseDamage = option.damageDice && !def.skillIdentifier ? { baseDamage: { dice: option.damageDice } } : {};
    // The book's Bronze weapon is d6 (Table 25, p. 116): a type whose own dice are not d6 rolls the d6, after a Rule Break confirm.
    if (option.forceDice) {
      baseDamage = { baseDamage: { dice: option.forceDice } };
      if (def.damageDice && def.damageDice !== option.forceDice) {
        out.breaks.push({ key: 'offOption', reason: `${label}: a ${def.name} does ${def.damageDice}, and the book's Bronze weapon is ${option.forceDice}` });
      }
    }
    const skill = cleanText(choice.skill);
    // The weapon's own Skill is its loadout's; a weapon that is no starter weapon takes the Skill its bonus went to.
    const weaponSkill = cleanText(def.skillIdentifier) || skill;
    const associatedSkills = weaponSkill ? [weaponSkill] : [];
    const tags = weaponTagsForSkill(weaponSkill);
    // The bonus goes to the weapon's own Skill when the player left the select blank.
    const bonusSkill = skill || weaponSkill;
    const rows = weaponBonusRows(ctx, bonuses, bonusSkill, stat, out, label);
    const gear = build(out, 'weapon', {
      name, img: def.img,
      system: {
        slot: 'hands', quantity: 1, equipped: true, isWeapon: true, toHitStat: def.toHitStat, ...baseDamage, associatedSkills, tags,
        ...(def.wieldMode ? { wieldMode: def.wieldMode } : {}),
        aiFavorRatings: structuredClone(bonuses.aiFavorRatings ?? []), grants: [...rows.statRows, ...rows.grants], damageModifiers: rows.damageModifiers,
        notes: def.effects || ''
      }
    }, label);
    // The weapon is the attack (its AI Favor rows are read from it): no separate attack item, which would take the
    // weapon's hands a second time and stay equipped when the weapon is stowed.
    out.creates.push(gear);
    out.unequip = weapons.filter(w => w.equipped).map(w => w.id);
    out.newWeapon = { name, aiFavor: prefillAiFavorRating(bonuses.aiFavorRatings), aiFavorRatings: structuredClone(bonuses.aiFavorRatings ?? []), skillIdentifier: bonusSkill, grants: [...rows.statRows, ...rows.grants], damageModifiers: rows.damageModifiers };
    out.summary = `${name} (new weapon)`;
  }
  if (bonuses.scroll) {
    // The loot step resolves the Scroll of Upgrade on the upgrade table (S7b); the flag asks it to.
    out.scrollPending = true;
  }
}

function compileArmor(option, tierSpec, choice, ctx, out, label) {
  const b = tierSpec.bonuses ?? {};
  const grants = [];
  const system = { slot: cleanText(choice.slot) || 'torso', quantity: 1, equipped: false, drBonus: b.dr ?? 0 };
  if (b.tags) system.tags = [...b.tags];
  if (b.resistanceRarity) {
    const type = cleanText(choice.resistance);
    const offered = damageTypesOfRarity(b.resistanceRarity);
    if (!type) out.warnings.push(`${label}: no ${b.resistanceRarity} damage type was chosen for the Resistance.`);
    else {
      if (offered.length && !offered.some(t => t.toLowerCase() === type.toLowerCase())) out.breaks.push({ key: 'offOption', reason: `${label}: ${type} is not an ${b.resistanceRarity} damage type` });
      system.defenseModifiers = [{ kind: 'resistance', label: `${type} Resistance`, damageType: type }];
    }
  }
  if (b.con) grants.push({ kind: 'stat', stat: 'con', value: b.con });
  if (b.grantSkillChoices) {
    const skill = cleanText(choice.skill).toLowerCase();
    if (!skill) out.warnings.push(`${label}: choose ${b.grantSkillChoices.join(' or ')} for the +${b.grantSkill} Skill bonus.`);
    else {
      if (!b.grantSkillChoices.includes(skill)) out.breaks.push({ key: 'offOption', reason: `${label}: ${skill} is not ${b.grantSkillChoices.join(' or ')}` });
      grants.push(skillGrant(ctx, skill, b.grantSkill));
    }
  }
  if (grants.length) system.grants = grants;
  const name = cleanText(choice.name) || option.defaultName;
  out.creates.push(build(out, 'gear', { name, system }, label));
  out.summary = `${name} (+${b.dr} DR)`;
}

/**
 * The bracelet's race word (the d10 on p. 217; a singular noun too) to the `creature.*` tag Mobs and NPCs carry. The d10's
 * withheld race is not spelled here: once imported it is an installed race, so it falls through to its identity tag.
 */
const BRACELET_RACE_TAGS = Object.freeze({
  dwarven: 'creature.dwarf', dwarf: 'creature.dwarf', elven: 'creature.elf', elf: 'creature.elf',
  fairy: 'creature.fairy', orc: 'creature.orc'
});

/**
 * The tag an NPC or Mob of the bracelet's race carries: the book's word maps to its `creature.*` tag; any other race
 * that is installed is the identity tag its race item gives the actor (`id.race.<identifier>`); else ''.
 */
function braceletRaceTag(race) {
  if (Object.hasOwn(BRACELET_RACE_TAGS, race)) return BRACELET_RACE_TAGS[race];
  const def = COGRaceClassApplier.findRace(race);
  return def ? identityTag('race', def.system?.identifier ?? race) : '';
}

/** The bracelet carrying its reaction (core p. 217): its Race is not automatically hostile to the wearer, for the Floor. */
function compileBraceletReaction(name, choice, out, label) {
  const race = cleanText(choice.race).toLowerCase();
  const tag = race ? braceletRaceTag(race) : '';
  if (!race) out.warnings.push(`${label}: no race was chosen for the bracelet; it was created without a reaction.`);
  else if (!tag) out.warnings.push(`${label}: the bracelet's race "${race}" is neither one the bracelet table names nor an installed race; it was created without a reaction.`);
  out.creates.push(build(out, 'gear', {
    name: race ? `${name} of ${race} kind` : name,
    system: {
      slot: 'accessory', quantity: 1, equipped: false,
      ...(tag ? { reactions: [{ reactor: 'other', kind: 'attitude', option: 'reluctant', lapse: 'hostileFloor', label: 'Not automatically hostile', condition: { all: [subjectTag(tag)], any: [], none: [] } }] } : {})
    }
  }, label));
}

function compileItem(option, tierSpec, choice, ctx, out, label) {
  const name = cleanText(choice.name) || option.name;
  const fromCatalog = option.kind === 'item' && option.catalog ? catalogCopy(option.catalog, 1) : null;
  if (fromCatalog) {
    out.creates.push(build(out, 'loot', fromCatalog, label));
  } else if (option.kind === 'item') {
    out.creates.push(build(out, 'loot', { name, system: { quantity: 1, lootType: 'consumable', notes: option.description, description: option.description } }, label));
  } else if (option.kind === 'bracelet') {
    compileBraceletReaction(name, choice, out, label);
  } else if (option.kind === 'accessory') {
    out.creates.push(build(out, 'gear', {
      name, system: {
        slot: 'accessory', quantity: 1, equipped: false,
        grants: [{ kind: 'stat', stat: option.stat, value: tierSpec.bonuses.stat }, skillGrant(ctx, option.skill, tierSpec.bonuses.skill)]
      }
    }, label));
  } else if (option.kind === 'skillPotion') {
    const skill = cleanText(choice.skill);
    if (!skill) { out.warnings.push(`${label}: choose a Skill for the potion; nothing was created.`); return; }
    const warnings = [];
    out.creates.push(skillPotionPayload({ name: skillName(ctx, skill), identifier: skill }, tierSpec.bonuses.skillRank, { name, warnings }));
    for (const w of warnings) out.warnings.push(`${label}: ${w.message}`);
  }
  out.summary = out.creates.at(-1)?.name ?? '';
}

function compileConsumable(option, state, choice, ctx, out, label) {
  if (option.kind === 'scrollSpell') {
    const identifier = cleanText(choice.spell);
    if (!identifier) { out.warnings.push(`${label}: no spell was rolled or chosen for the scroll; nothing was created.`); return; }
    const spell = findCatalogEntry('spells', identifier);
    const name = spell?.name || identifier;
    out.creates.push(build(out, 'loot', {
      name: `Scroll of ${name}`,
      system: {
        quantity: 1, lootType: 'scroll', executionMode: 'all', spellIdentifier: identifier, spellName: name, spellRank: option.rank,
        outcomes: [{ name: `Cast ${name}`, type: 'spell', spellIdentifier: identifier, spellRank: option.rank, targetType: 'self' }],
        notes: `Casts ${name} at Rank ${option.rank}.`
      }
    }, label));
    out.summary = `Scroll of ${name}`;
    return;
  }
  const quantity = option.quantity ?? 1;
  const fromCatalog = option.catalog ? catalogCopy(option.catalog, quantity) : null;
  if (fromCatalog) out.creates.push(build(out, option.explosive ? 'gear' : 'loot', fromCatalog, label));
  else if (option.explosive) out.creates.push(build(out, 'gear', explosiveSpec(option), label));
  else out.creates.push(build(out, 'loot', lootSpec(option), label));
  out.summary = `${out.creates.at(-1).name} x${quantity}`;
}

/**
 * Compile one chosen (non-spell) loot option.
 * @param {string} slot weapon | armor | item | consumable
 * @param {string} tier bronze | silver | gold | platinum
 * @param {object} choice `{ option, weaponId?, skill?, stat?, name?, weapon?, slot?, resistance?, race?, spell? }`
 * @param {object} state the working state (reads `state.weapons`)
 * @param {object} ctx the FloorSimContext (`ctx.lootTiers`, `ctx.catalog`)
 * @param {{ rollHazard?: () => ({ total: number, dice?: number[] }|null) }} [hooks] `rollHazard` rolls the over-enchanting 1d10 when an upgraded weapon already carries the hazard count; without it nothing is rolled
 * @returns {{ creates: object[], updates: object[], unequip: string[], newWeapon: object|null, upgrade?: object, notes: string[],
 *   warnings: string[], breaks: Array<{key: string, reason: string}>, scrollPending: boolean, summary: string }}
 */
export function compileLootPick(slot, tier, choice, state, ctx, hooks = {}) {
  const out = newPick();
  const tiers = ctx?.lootTiers ?? getLootTiers();
  const tierSpec = tiers?.[slot]?.[tier];
  const label = `${tier} ${slot}`;
  if (!tierSpec) { out.warnings.push(`There is no ${label} loot defined; the pick was skipped.`); return out; }
  const ch = isObj(choice) ? choice : {};
  const options = Array.isArray(tierSpec.options) ? tierSpec.options : [];
  const wanted = cleanText(ch.option);
  const option = wanted ? options.find(o => o.id === wanted) : (options.length === 1 ? options[0] : null);
  if (!option) {
    out.warnings.push(wanted ? `${wanted} is not offered by ${label} loot; the pick was skipped.` : `${label} loot needs an option chosen; the pick was skipped.`);
    return out;
  }
  if (option.kind === 'weaponUpgrade' || option.kind === 'weaponNew') compileWeapon(option, tierSpec, ch, state, ctx, out, label, hooks.rollHazard);
  else if (option.kind === 'armor') compileArmor(option, tierSpec, ch, ctx, out, label);
  else if (slot === 'consumable') compileConsumable(option, state, ch, ctx, out, label);
  else compileItem(option, tierSpec, ch, ctx, out, label);
  return out;
}

/** The Spells-instead variants of a tier (the tier's own, else the standard set for that tier id). */
export function spellVariantsFor(tierSpec, tier) {
  const own = tierSpec?.spells?.variants;
  return Array.isArray(own) && own.length ? own : (SPELL_VARIANTS[tier] ?? []);
}

/**
 * Mana Potions through the starter-potion reader (3.6a D3): the registered potion's catalog copy, else its embedded
 * fallback (the system example when nothing is registered); a plain one only when even that cannot be built.
 * @param {number} quantity
 * @param {string[]} [warnings]
 */
export function manaPotionPayload(quantity, warnings = []) {
  const payload = starterPotionPayload(quantity, warnings);
  if (payload) return payload;
  return buildPayload('loot', {
    name: 'Mana Potion',
    system: { quantity, lootType: POTION_LOOT_TYPE, executionMode: 'all', outcomes: [{ name: 'Refill Mana', type: 'restore_resource', resource: 'mana', mode: 'full', targetType: 'self' }] }
  }, { warnings: [] });
}
