/**
 * Step kind `startingLoot` (Questions C, D, J, P).
 * The Table 25 row gives four slot cards (weapon, armor, item, consumable), each a tier. A slot is taken as its loot or,
 * for weapon, armor and item, as Spells instead (the Consumable never: `spellsAllowed: false`). Arrival[3] rolls or
 * chooses the row (`tiers: null`, all four slots); arrival[4] and arrival[5] reuse arrival[3]'s row from `floorHistory`
 * (`reuseRowFrom: 3`) and keep only the slots whose tier is in `tiers`.
 *
 * Spec (`stepSpec`): `{ row?, slots: { weapon|armor|item|consumable: { take: 'loot'|'spells', option?, choice?, spells? } } }`.
 *  - loot: `option` is the tier option id; `choice` carries its parameters (see `compileLootPick`: `weaponId`, `skill`, `stat`,
 *    `name`, `weapon`, `slot`, `resistance`, `race`, `spell`).
 *  - spells: `{ variant?: 'a'|'b', picks: [{ row?, identifier?, rankValue?, dupValue?, substitute?, keepOverflow? }] }`.
 * Dice per spell pick: the Table 27 row die (unless `row`/`identifier` is given), then the Rank die, or, for a spell the
 * crawler already knows, the 1d2+1 bonus (clamped; a Rank ceiling such as Heal's 1 adds nothing, D10).
 * Tome or learned (Question C (a)) is settled in a finalizer after every step, so it sees the Stat step's Int.
 *
 * Friendship Bracelet (3.25e): a Silver Item pick with no `choice.race` takes its race from `slotSpec.raceRow` on the table
 * `floor.loot.braceletRace` (1d10, same value forms as `upgrade.row`; absent = rolled here). With no such table the race
 * select is the only way. The pick's history record carries `race: { identifier, name, tableKey, row, rolled, chosen }`.
 *
 * Scroll of Upgrade (S7b, e6.9 section 7): a Gold or Platinum weapon pick carries `slotSpec.upgrade = { row?, name?, optionIndex? }`
 * (`row` is a number, or `{ value, rolled: true, dice }` from the app; absent = rolled here on `step.upgradeTable`, default
 * `floor.loot.upgrade`; `name` is the player-edited weapon name, default "<nameAddition> <weapon name>"; `optionIndex` picks among
 * several options of the row, default the first `asTrigger`). The weapon gets `system.asTriggers` + the new `name` (+ the row's
 * `extraTags` in `system.tags`). A second trigger on a weapon (snapshot `hasAsTrigger`, an earlier upgrade this run or in
 * `floorHistory`) is the Rule Break `asTrigger:<weaponId>`; unconfirmed, nothing is written and the log says so.
 *
 * Rule Break keys: `loot:overPicks:<step>`, `loot:offOption:<step>`, `loot:spellsNotAllowed:<step>`, `loot:substitute:<step>`,
 * `loot:offTable:<step>`, `asTrigger:<weaponId>`, plus the shared `range:<step>` and `cap:<itemId>`.
 * History entry: `{ floor, kind: 'loot', step, tableKey, row, rolled, chosen, reused?, tiers, narrative, picks: [...] }`.
 */
import { findCatalogEntry } from '../../../content/catalog-lookup.mjs';
import { tomePayload } from '../../tome-payload.mjs';
import { COGRaceClassApplier } from '../../race-class-applier.mjs';
import { addRank, cleanInt, cleanText, readSpecValue, rollOrTyped } from '../state.mjs';
import { LOOT_BRACELET_RACE_TABLE, LOOT_SPELL_TABLE, LOOT_UPGRADE_TABLE, rowForTotal } from '../tables.mjs';
import { LOOT_SLOTS, compileLootPick, manaPotionPayload, slotsForTiers, spellVariantsFor } from '../loot-tiers.mjs';
import { upgradeChoices, upgradeTemplate, upgradedName } from '../../../utils/crafting/upgrade-table.mjs';
import { HAZARD_BREAKS_ON, breakItemUpdate, buildEnchantmentWrite } from '../../../utils/crafting/crafting-engine.mjs';
import { stableId } from '../../../utils/stable-id.mjs';
import { rollFormula } from '../../../utils/rng.mjs';
import { createWorkingItem, ownedByIdentifier, unnamedFromBooks } from './experiences.mjs';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const loaded = (ctx, key) => Boolean(key && isObj(ctx?.tables?.[key]));

/** The row an earlier arrival rolled or chose, from the actor's own `floorHistory`. */
function reusedRow(step, state) {
  const floor = cleanInt(step.reuseRowFrom);
  if (floor === null) return null;
  const history = Array.isArray(state.snapshot?.floorHistory) ? state.snapshot.floorHistory : [];
  const entry = [...history].reverse().find(h => h?.kind === 'loot' && cleanInt(h.floor) === floor);
  return entry ? { floor, row: cleanInt(entry.row) } : null;
}

const tierSpecOf = (ctx, slot, tier) => ctx?.lootTiers?.[slot]?.[tier] ?? null;

/** UI view of one slot card: its tier's options and Spells-instead variants. */
function slotView(card, ctx) {
  const tierSpec = tierSpecOf(ctx, card.slot, card.tier);
  return {
    ...card,
    options: (tierSpec?.options ?? []).map(o => ({ id: o.id, label: o.label ?? o.name ?? o.id, kind: o.kind })),
    bonuses: tierSpec?.bonuses ?? null,
    spellVariants: card.spellsAllowed ? spellVariantsFor(tierSpec, card.tier) : []
  };
}

/** Roll a Table 27 row for a spell pick, or take the chosen row; returns the spell identifier or ''. */
function spellFromTable(step, state, ctx, rng, pickSpec, tableKey) {
  const table = ctx?.tables?.[tableKey];
  if (!isObj(table)) { state.warn(step.id, `Spell table ${tableKey} is not available; the spell pick was skipped.`); return null; }
  const given = readSpecValue(pickSpec.row);
  const chosen = given?.value ?? null;
  let rowNumber = chosen;
  if (chosen === null) {
    const roll = rollOrTyped(state, step.id, table.formula, null, rng);
    if (!roll) return null;
    rowNumber = roll.total;
  }
  const row = rowForTotal(table, rowNumber);
  const option = row?.options?.find(o => (o.kind === 'spell' || o.kind === 'named') && cleanText(o.identifier));
  if (!option) { state.warn(step.id, `${table.name || tableKey} row ${rowNumber} names no spell; the spell pick was skipped.`); return null; }
  return { identifier: cleanText(option.identifier), name: cleanText(option.name), stubOk: !cleanText(option.uuid), row: rowNumber, rolled: chosen === null || given.rolled };
}

/**
 * The race of a Friendship Bracelet the player did not choose: the row of the bracelet race table, rolled here or taken
 * from the app's rolled die (`slotSpec.raceRow`, a number or `{ value, rolled: true, dice }`). Null with no table (the
 * race select is then the only way) or when the row names no race. A race that is not installed is a warning and no tag.
 */
function braceletRace(step, state, ctx, rng, slotSpec, label) {
  const table = ctx?.tables?.[LOOT_BRACELET_RACE_TABLE];
  if (!isObj(table)) return null;
  const roll = rollOrTyped(state, step.id, table.formula, slotSpec.raceRow, rng);
  if (!roll) return null;
  const row = rowForTotal(table, roll.total);
  const option = row?.options?.find(o => cleanText(o.identifier));
  const identifier = cleanText(option?.identifier).toLowerCase();
  if (!identifier) { state.warn(step.id, `${table.name || LOOT_BRACELET_RACE_TABLE} row ${roll.total} names no race; the bracelet was created without a race tag.`); return null; }
  const installed = Boolean(COGRaceClassApplier.findRace(identifier));
  const name = cleanText(option.name) || identifier;
  state.log({
    step: step.id, kind: 'loot', label: `${label}: race ${name}`, table: LOOT_BRACELET_RACE_TABLE, tableName: table.name || undefined, row: roll.total,
    rolled: roll.rolled, manual: roll.manual || undefined, formula: table.formula, total: roll.total, dice: roll.dice ?? undefined,
    breakKey: roll.breakKey ?? undefined, narrative: row.narrative || undefined
  });
  if (!installed) state.warn(step.id, `${name} (${identifier}) is not installed here; unless the book names it, the bracelet gets no reaction for it.`);
  return { identifier, name, row: roll.total, rolled: roll.rolled, installed };
}

/** One spell of a Spells-instead card. Returns the history record of the pick, or null when nothing came of it. */
function takeSpell(step, state, ctx, rng, pickSpec, rankFormula, spellTable) {
  let identifier = cleanText(pickSpec.identifier);
  let tableRow = null;
  let listedName;
  let stubOk;
  if (identifier) {
    const table = ctx?.tables?.[spellTable];
    const listed = isObj(table) ? table.rows.some(r => r.options?.some(o => cleanText(o.identifier) === identifier)) : true;
    if (!listed) state.breakKey(`loot:offTable:${step.id}`, step.id, `${identifier} is not on the loot spell table`);
    const option = isObj(table) ? table.rows.flatMap(r => r.options ?? []).find(o => cleanText(o.identifier) === identifier) : null;
    listedName = cleanText(option?.name);
    stubOk = Boolean(option) && !cleanText(option.uuid);
  } else {
    const found = spellFromTable(step, state, ctx, rng, pickSpec, spellTable);
    if (!found) return null;
    identifier = found.identifier;
    listedName = found.name;
    stubOk = found.stubOk;
    tableRow = found;
  }
  let owned = ownedByIdentifier(state, 'spell', identifier);
  let substituted = null;
  const substitute = cleanText(pickSpec.substitute);
  if (owned && substitute) {
    if (!ctx?.run?.spellDuplicateSubstitute) state.breakKey(`loot:substitute:${step.id}`, step.id, 'A duplicate spell may only be swapped out when building a crawler who starts on Floor 4 or 5');
    substituted = identifier;
    identifier = substitute;
    owned = ownedByIdentifier(state, 'spell', identifier);
  }
  const base = { identifier, ...(tableRow ? { tableRow: tableRow.row } : {}), ...(substituted ? { substitutedFor: substituted } : {}) };
  if (owned) {
    const roll = rollOrTyped(state, step.id, '1d2+1', pickSpec.dupValue, rng);
    if (!roll) return null;
    const rank = addRank(state, owned, roll.total, { stepId: step.id, keepOverflow: Boolean(pickSpec.keepOverflow) });
    const ceilingBound = rank.capped && owned.rankCeiling !== null && rank.after === owned.rankCeiling;
    state.log({
      step: step.id, kind: 'loot', itemId: owned.id, label: `${owned.name} (already known)`, formula: '1d2+1', dice: roll.dice ?? undefined, total: roll.total,
      rolled: roll.rolled, manual: roll.manual || undefined, before: rank.before, after: rank.after, capped: rank.capped || undefined,
      overflow: rank.overflow || undefined, breakKey: rank.breakKey ?? roll.breakKey ?? undefined,
      note: ceilingBound ? `${owned.name} cannot rise above Rank ${owned.rankCeiling}` : (substituted ? 'substituted duplicate' : undefined)
    });
    return { ...base, name: owned.name, duplicate: true, before: rank.before, after: rank.after, total: roll.total };
  }
  const entry = findCatalogEntry('spells', identifier);
  // A table option with no uuid names a book spell: when no catalog holds it, a stub keeps the pick (directive 2).
  const stub = !entry && stubOk;
  if (!entry && !stub) { state.warn(step.id, `${identifier} is not in the spell catalog; the spell pick was skipped.`); return null; }
  const roll = rollOrTyped(state, step.id, rankFormula, pickSpec.rankValue, rng);
  if (!roll) return null;
  if (stub) state.warn(step.id, `${listedName || unnamedFromBooks('spell')} needs an import; a stub was added.`);
  const item = createWorkingItem(step, state, stub
    ? { docKind: 'spell', identifier, name: listedName || unnamedFromBooks('spell'), stub: true }
    : { docKind: 'spell', identifier, name: entry.name });
  const rank = addRank(state, item, roll.total, { stepId: step.id, keepOverflow: Boolean(pickSpec.keepOverflow) });
  state.log({
    step: step.id, kind: 'loot', itemId: item.id, label: item.name, formula: rankFormula, dice: roll.dice ?? undefined, total: roll.total,
    rolled: roll.rolled, manual: roll.manual || undefined, before: rank.before, after: rank.after, capped: rank.capped || undefined,
    overflow: rank.overflow || undefined, breakKey: rank.breakKey ?? roll.breakKey ?? undefined, note: stub ? 'needs an import' : 'new spell'
  });
  const record = { ...base, name: item.name, rank: rank.after, total: roll.total, isNew: true };
  // Tome or learned (C (a)) is settled after the Stat step, when the working max Mana is known.
  state.finalizers.push(() => {
    const cost = cleanInt(item.payload?.system?.manaCost) ?? 0;
    const manaMax = state.abilities.int.value;
    if (cost <= manaMax) {
      state.log({ step: step.id, kind: 'loot', itemId: item.id, label: `${item.name}: learned`, rolled: false, note: `${cost} Mana within ${manaMax}` });
      return;
    }
    const at = state.itemCreates.indexOf(item.payload);
    if (at >= 0) state.itemCreates.splice(at, 1);
    state.items.delete(item.id);
    const warnings = [];
    const tome = tomePayload(item, item.rank, { warnings });
    for (const w of warnings) state.warn(step.id, `Tome of ${item.name}: ${w.message}`);
    state.itemCreates.push(tome);
    record.tome = true;
    state.log({ step: step.id, kind: 'loot', label: `${item.name}: tome`, rolled: false, note: `${cost} Mana is above ${manaMax}; received as a tome` });
  });
  return record;
}

/** The Spells-instead card: the variant's spells plus its Mana Potions. */
function takeSpells(step, state, ctx, rng, card, slotSpec) {
  const tierSpec = tierSpecOf(ctx, card.slot, card.tier);
  const variants = spellVariantsFor(tierSpec, card.tier);
  const spellSpec = isObj(slotSpec.spells) ? slotSpec.spells : {};
  const variant = variants.find(v => v.id === cleanText(spellSpec.variant)) ?? variants[0];
  if (!variant) { state.warn(step.id, `${card.tier} ${card.slot} has no Spells defined; nothing was taken.`); return { take: 'spells', spells: [] }; }
  const picks = (Array.isArray(spellSpec.picks) ? spellSpec.picks : []).map(p => (isObj(p) ? p : {}));
  if (picks.length > variant.picks.length) state.breakKey(`loot:overPicks:${step.id}`, step.id, `${picks.length} Spells given for ${card.tier} ${card.slot} but it gives ${variant.picks.length}`);
  const spellTable = cleanText(step.spellTable) || LOOT_SPELL_TABLE;
  const spells = [];
  // A confirmed over-pick is applied, not dropped (Directive 2): a pick past the variant's count takes the variant's last die.
  const count = Math.max(picks.length, variant.picks.length);
  for (let i = 0; i < count; i++) {
    const record = takeSpell(step, state, ctx, rng, picks[i] ?? {}, variant.picks[i] ?? variant.picks[variant.picks.length - 1], spellTable);
    if (record) spells.push(record);
  }
  let potions = 0;
  if (variant.potions > 0) {
    const warnings = [];
    state.itemCreates.push(manaPotionPayload(variant.potions, warnings));
    for (const w of warnings) state.warn(step.id, w);
    potions = variant.potions;
    state.log({ step: step.id, kind: 'loot', label: `${card.slot}: Mana Potions x${potions}`, rolled: false });
  }
  return { take: 'spells', variant: variant.id, spells, potions };
}

/** Apply a compiled loot option to the working state. */
function applyLoot(step, state, card, compiled) {
  for (const payload of compiled.creates) state.itemCreates.push(payload);
  const merge = (id, changes) => state.itemUpdates.set(id, { ...(state.itemUpdates.get(id) ?? { _id: id }), ...changes });
  for (const { _id, ...changes } of compiled.updates) merge(_id, changes);
  for (const id of compiled.unequip) merge(id, { 'system.equipped': false });
  const weapons = state.weapons;
  for (const id of compiled.unequip) { const w = weapons.find(x => x.id === id); if (w) w.equipped = false; }
  if (compiled.newWeapon) weapons.push({ id: `new:weapon:${state.itemCreates.length}`, equipped: true, attackId: null, hasAsTrigger: false, asTriggers: [], ...compiled.newWeapon });
  if (compiled.upgrade) {
    const w = weapons.find(x => x.id === compiled.upgrade.weaponId);
    if (w) {
      w.grants = [...(w.grants ?? []), ...compiled.upgrade.grants];
      w.damageModifiers = [...(w.damageModifiers ?? []), ...compiled.upgrade.damageModifiers];
      w.enchantments = [...(w.enchantments ?? []), ...(compiled.upgrade.enchantments ?? [])];
      if (compiled.upgrade.destroyed) {
        w.tags = breakItemUpdate(w, { destroyed: true })['system.tags'] ?? w.tags;
        w.equipped = false;
      }
    }
  }
  if (compiled.hazard) {
    const h = compiled.hazard;
    state.log({
      step: step.id, kind: 'loot', label: `Over-enchant roll: ${h.name}`, rolled: true, formula: '1d10', total: h.total, dice: h.dice ?? undefined,
      note: h.destroyed
        ? `${h.name} already had ${h.count} enchantments; ${h.total} is ${HAZARD_BREAKS_ON} or less, so it is destroyed and the upgrade is lost`
        : `${h.name} already had ${h.count} enchantments; ${h.total} is over ${HAZARD_BREAKS_ON}, so it survives the upgrade`
    });
  }
  let breakKey;
  for (const b of compiled.breaks) {
    breakKey = `loot:${b.key}:${step.id}`;
    state.breakKey(breakKey, step.id, b.reason);
  }
  for (const message of compiled.warnings) state.warn(step.id, message);
  state.log({
    step: step.id, kind: 'loot', label: `${card.slot}: ${compiled.summary || 'nothing'}`, slot: card.slot, tier: card.tier, rolled: false,
    breakKey, note: compiled.notes.join('; ') || undefined
  });
}

/** Weapon ids an earlier loot entry in this crawler's history upgraded with a Scroll. */
function historyUpgradedIds(state) {
  const history = Array.isArray(state.snapshot?.floorHistory) ? state.snapshot.floorHistory : [];
  const ids = new Set();
  for (const entry of history) {
    if (entry?.kind !== 'loot' || !Array.isArray(entry.picks)) continue;
    for (const pick of entry.picks) if (pick?.upgrade?.weaponId && pick.upgrade.written !== false) ids.add(String(pick.upgrade.weaponId));
  }
  return ids;
}

/**
 * Resolve the Scroll of Upgrade of a Gold/Platinum weapon pick (S7b). Returns the history record `{ tableKey, row, rolled, chosen,
 * option, name, weaponId, written }`, or null when nothing could be resolved (a warning says why and the pick stays pending).
 */
function resolveScroll(step, state, ctx, rng, slotSpec, compiled) {
  const upgradeSpec = isObj(slotSpec.upgrade) ? slotSpec.upgrade : {};
  const tableKey = cleanText(step.upgradeTable) || LOOT_UPGRADE_TABLE;
  const table = ctx?.tables?.[tableKey];
  if (!isObj(table)) { state.warn(step.id, `Scroll of Upgrade table ${tableKey} is not available; the Scroll is still pending.`); return null; }
  const weapon = compiled.upgrade ? state.weapons.find(w => w.id === compiled.upgrade.weaponId) : state.weapons[state.weapons.length - 1];
  if (!weapon) { state.warn(step.id, 'There is no weapon for the Scroll of Upgrade.'); return null; }
  const given = readSpecValue(upgradeSpec.row);
  let number = given?.value ?? null;
  let rolled = true;
  let dice = null;
  if (number === null) {
    const roll = rollOrTyped(state, step.id, table.formula, null, rng);
    if (!roll) return null;
    number = roll.total;
    dice = roll.dice ?? null;
  } else if (given.rolled) dice = given.dice ?? null;
  else rolled = false;
  const row = rowForTotal(table, number);
  // Only the row's own Amazing Success trigger options count here; the shared fallbacks (custom text, narrative) are for play.
  const hasTriggerOption = (row?.options ?? []).some(o => o?.kind === 'asTrigger');
  const triggers = hasTriggerOption ? upgradeChoices(row).filter(c => c.kind === 'trigger') : [];
  const index = cleanInt(upgradeSpec.optionIndex);
  const choice = (index !== null ? triggers[index] : null) ?? triggers[0];
  if (!choice) { state.warn(step.id, `${table.name || tableKey} row ${number} has no Amazing Success trigger; the Scroll is still pending.`); return null; }
  const record = { tableKey, row: number, rolled, chosen: !rolled, option: choice.label, weaponId: weapon.id };
  const upgraded = (state.upgradedWeaponIds ??= new Set());
  const again = weapon.hasAsTrigger === true || upgraded.has(weapon.id) || historyUpgradedIds(state).has(weapon.id);
  let breakKey;
  let go = true;
  if (again) {
    breakKey = `asTrigger:${weapon.id}`;
    go = state.breakKey(breakKey, step.id, `${weapon.name} already has an Amazing Success trigger; the book allows one per weapon`);
  }
  // A weapon that already carries this prefix (a second upgrade with the same option) is not prefixed twice.
  const name = cleanText(upgradeSpec.name) || upgradedName(weapon.name, choice.nameAddition || 'Enchanted');
  state.log({
    step: step.id, kind: 'loot', label: `Scroll of Upgrade: ${weapon.name}`, table: tableKey, row: number, rolled, formula: table.formula, total: number, dice: dice ?? undefined,
    breakKey, narrative: row.narrative || undefined,
    note: go ? `${record.option} added; renamed ${name}` : 'Second Amazing Success trigger not confirmed; no trigger was added'
  });
  if (!go) return { ...record, name: weapon.name, written: false };
  // The trigger is its own enchantment: a stamped row plus a ledger entry (a second one on the weapon carries the Rule Break flag).
  const written = buildEnchantmentWrite(
    { asTriggers: weapon.asTriggers, enchantments: weapon.enchantments, tags: weapon.tags },
    upgradeTemplate(choice),
    // The ledger id follows the weapon and the row, so the same answers compile to the same payload.
    { id: stableId(`upgrade:${weapon.id}:${(weapon.enchantments ?? []).length}:${number}`), method: 'floor-simulator', ruleBreak: again, asBreak: again, tags: choice.extraTags, name, previousName: weapon.name }
  );
  const asTriggers = written.update['system.asTriggers'];
  const enchantments = written.update['system.enchantments'];
  const tags = written.update['system.tags'] ?? null;
  const renamed = written.update.name ?? weapon.name;
  const gear = compiled.upgrade ? null : compiled.creates[0];
  if (gear) {
    gear.name = renamed;
    gear.system = { ...(gear.system ?? {}), asTriggers, enchantments, ...(tags ? { tags } : {}) };
  } else {
    state.itemUpdates.set(weapon.id, { ...(state.itemUpdates.get(weapon.id) ?? { _id: weapon.id }), 'system.asTriggers': asTriggers, 'system.enchantments': enchantments, ...(tags ? { 'system.tags': tags } : {}), name: renamed });
  }
  Object.assign(weapon, { asTriggers, enchantments, hasAsTrigger: true, name: renamed, ...(tags ? { tags } : {}) });
  upgraded.add(weapon.id);
  return { ...record, name: renamed, written: true };
}

function resolveRow(step, state, ctx, rng, stepSpec, table) {
  const reuse = reusedRow(step, state);
  if (step.reuseRowFrom !== undefined && step.reuseRowFrom !== null && !reuse) {
    state.warn(step.id, `There is no Floor ${step.reuseRowFrom} loot entry in this crawler's history; a loot row was rolled or chosen instead.`);
  }
  if (reuse && reuse.row !== null) {
    const row = rowForTotal(table, reuse.row);
    if (row) return { row, number: reuse.row, rolled: false, reused: reuse.floor };
    state.warn(step.id, `${table.name || step.table} has no row ${reuse.row}; a loot row was rolled or chosen instead.`);
  }
  const given = readSpecValue(stepSpec.row);
  const chosen = given?.value ?? null;
  if (chosen !== null) {
    const row = rowForTotal(table, chosen);
    if (!row) { state.warn(step.id, `${table.name || step.table} has no row ${chosen}; the loot step was skipped.`); return null; }
    // A row the app rolled arrives as `{ value, rolled: true, dice }`.
    if (given.rolled) return { row, number: chosen, rolled: true, roll: { total: chosen, dice: given.dice } };
    return { row, number: chosen, rolled: false };
  }
  const roll = rollOrTyped(state, step.id, table.formula, null, rng);
  if (!roll) return null;
  const row = rowForTotal(table, roll.total);
  if (!row) { state.warn(step.id, `${table.name || step.table} has no row ${roll.total}; the loot step was skipped.`); return null; }
  return { row, number: roll.total, rolled: true, roll };
}

export const startingLootStep = {
  kind: 'startingLoot',
  plan(step, state, ctx) {
    const key = cleanText(step.table);
    const table = loaded(ctx, key) ? ctx.tables[key] : null;
    if (!table) state.warn(step.id, `Loot table ${key || '(none)'} is not available.`);
    const reuse = reusedRow(step, state);
    const reused = reuse && table ? rowForTotal(table, reuse.row) : null;
    if (step.reuseRowFrom !== undefined && step.reuseRowFrom !== null && !reused) {
      state.warn(step.id, `There is no Floor ${step.reuseRowFrom} loot entry in this crawler's history; a loot row can be rolled or chosen.`);
    }
    const tiers = Array.isArray(step.tiers) ? step.tiers : null;
    return {
      table: key, tableName: table?.name ?? '', formula: table?.formula ?? '', tiers, reuse: reused ? { floor: reuse.floor, row: reuse.row } : null,
      rollable: !reused,
      rows: table ? table.rows.map(r => ({ row: r.range[0], narrative: r.narrative, slots: slotsForTiers(r, tiers).map(c => slotView(c, ctx)) })) : [],
      slots: reused ? slotsForTiers(reused, tiers).map(c => slotView(c, ctx)) : [],
      spellDuplicateSubstitute: Boolean(ctx?.run?.spellDuplicateSubstitute)
    };
  },
  resolve(step, stepSpec, state, ctx, rng) {
    const spec = isObj(stepSpec) ? stepSpec : {};
    const key = cleanText(step.table);
    if (!loaded(ctx, key)) { state.warn(step.id, `Loot table ${key || '(none)'} is not available; the loot step was skipped.`); return; }
    const table = ctx.tables[key];
    const picked = resolveRow(step, state, ctx, rng, spec, table);
    if (!picked) return;
    const { row, number } = picked;
    state.log({
      step: step.id, kind: 'loot', label: table.name || key, table: key, tableName: table.name || undefined, row: number,
      narrative: row.narrative || undefined, rolled: picked.rolled,
      ...(picked.rolled ? { formula: table.formula, dice: picked.roll.dice ?? undefined, total: picked.roll.total } : {}),
      ...(picked.reused ? { note: `row reused from Floor ${picked.reused}` } : {})
    });

    const tiers = Array.isArray(step.tiers) ? step.tiers : null;
    const cards = slotsForTiers(row, tiers);
    const slotSpecs = isObj(spec.slots) ? spec.slots : {};
    for (const given of Object.keys(slotSpecs)) {
      if (!cards.some(c => c.slot === given)) state.warn(step.id, `The ${given} slot is not offered by this arrival; its pick was skipped.`);
    }
    // Work on a copy so the caller's snapshot is never touched; later steps (AI Favor) read the new main weapon.
    state.weapons = state.weapons.map(w => structuredClone(w));
    const picks = [];
    for (const slot of LOOT_SLOTS) {
      const card = cards.find(c => c.slot === slot);
      if (!card) continue;
      const slotSpec = isObj(slotSpecs[slot]) ? slotSpecs[slot] : null;
      if (!slotSpec) { state.warn(step.id, `The ${card.tier} ${slot} loot has nothing picked yet.`); continue; }
      const take = cleanText(slotSpec.take) === 'spells' ? 'spells' : 'loot';
      if (take === 'spells') {
        if (!card.spellsAllowed) state.breakKey(`loot:spellsNotAllowed:${step.id}`, step.id, `${slot} loot cannot be taken as Spells`);
        const record = takeSpells(step, state, ctx, rng, card, slotSpec);
        picks.push({ slot, tier: card.tier, ...record });
      } else {
        const optionId = cleanText(slotSpec.option ?? slotSpec.choice?.option);
        const choice = { ...(isObj(slotSpec.choice) ? slotSpec.choice : {}), option: optionId };
        // A random Table 27 scroll takes its spell from the spell table like any loot spell.
        const option = tierSpecOf(ctx, slot, card.tier)?.options?.find(o => o.id === optionId);
        if (option?.kind === 'scrollSpell' && !cleanText(choice.spell)) {
          const found = spellFromTable(step, state, ctx, rng, { row: slotSpec.spellRow }, cleanText(step.spellTable) || LOOT_SPELL_TABLE);
          if (found) choice.spell = found.identifier;
        }
        let race = null;
        if (option?.kind === 'bracelet' && !cleanText(choice.race)) {
          race = braceletRace(step, state, ctx, rng, slotSpec, `${card.tier} ${slot}`);
          if (race) choice.race = race.identifier;
        }
        const compiled = compileLootPick(slot, card.tier, choice, state, ctx, { rollHazard: () => rollFormula(rng, '1d10'), rollQuantity: (formula) => rollFormula(rng, formula) });
        applyLoot(step, state, card, compiled);
        const upgrade = compiled.scrollPending ? resolveScroll(step, state, ctx, rng, slotSpec, compiled) : null;
        picks.push({
          slot, tier: card.tier, take: 'loot', option: cleanText(slotSpec.option ?? slotSpec.choice?.option) || undefined, summary: compiled.summary,
          ...(race ? { race: { identifier: race.identifier, name: race.name, tableKey: LOOT_BRACELET_RACE_TABLE, row: race.row, rolled: race.rolled, chosen: !race.rolled } } : {}),
          ...(upgrade ? { upgrade } : (compiled.scrollPending ? { scrollPending: true } : {}))
        });
      }
    }
    state.history.push({
      floor: state.arrival?.floor ?? null, kind: 'loot', step: step.id, tableKey: key, row: number, rolled: picked.rolled, chosen: !picked.rolled && !picked.reused,
      ...(picked.reused ? { reused: picked.reused } : {}), tiers, narrative: row.narrative || '', picks
    });
  }
};
