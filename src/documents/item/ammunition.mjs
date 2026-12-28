/**
 * Ammunition (core pp. 181-182: each Attack with a Bow, Crossbow, Handgun or Shotgun requires proper ammunition). A weapon
 * (a gear item or a Skill) names the ammunition it takes as a tag query in `system.ammunition`; ammunition is any owned gear
 * or loot stack whose tags match. One Attack spends `perAttack` units (default 1) hit or miss, once the card has posted.
 * With two or more matching stacks the attacker is asked which to spend every time, the stack picked last preselected (kept
 * as the item flag `ammunitionPick` on the weapon, read and written only here). None left asks a Rule Break, never a block.
 */
import { readFlag, writeFlag } from '../../utils/flags.mjs';
import { confirmRuleBreak } from '../../utils/rule-break.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { firstScalar } from '../../utils/first-scalar.mjs';
import { isEmptyQuery, queryParts } from '../../utils/crafting/craft-materials.mjs';
import { matchesTagQuery } from '../../utils/tag/tag-query.mjs';
import { getTagDefinition } from '../../data/tag-definitions.mjs';
import { hasRuleFlag, RULE_FLAGS } from '../../utils/tag/tag-behaviour.mjs';
import { getUsedForm, USED_FORM_NONE } from '../../data/rules/used-forms.mjs';
import { getActiveModifierSources } from '../../utils/roll/damage-modifiers.mjs';
import { getItemAllTags } from '../active-tags.mjs';
import { spendConsumableUnit } from '../actor/used-items.mjs';
import { pickOwnedItem } from './item-pick.mjs';
import { gateHeldUnits } from '../actor/contingency-hold.mjs';

const PICK_FLAG = 'ammunitionPick';
/** The picker option, and the remembered pick, that mean "fire the weapon's own basic ammunition" (never a Foundry id). */
const ENDLESS_BASIC_PICK = 'endless-basic';

const TEXT = Object.freeze({
  'COG.Ammunition.Line': 'Ammunition: {name} ({left} left)',
  'COG.Ammunition.GateTitle': 'No Ammunition',
  'COG.Ammunition.GateMessage': 'No {kind} left for {name} (core pp. 181-182: each Attack requires proper ammunition). Attack anyway as a Rule Break?',
  'COG.Ammunition.PickTitle': 'Ammunition for {name}',
  'COG.Ammunition.PickLabel': 'Ammunition',
  'COG.Ammunition.PickOk': 'Use',
  'COG.Ammunition.PickNote': '({n} left)',
  'COG.Ammunition.Readout': 'Ammo {n}',
  'COG.Ammunition.EndlessLine': 'Ammunition: basic (endless)',
  'COG.Ammunition.EndlessPick': 'Basic (endless)',
  'COG.Ammunition.ReadoutEndless': 'Ammo ∞',
  'COG.Ammunition.ReadoutEndlessSpecial': 'Ammo ∞ (+{n} special)'
});

/** An ammunition string by its `COG.Ammunition.<key>` lang key (English fallback without a catalogue). */
const ammunitionText = langText(TEXT);

const quantityOf = (item) => Math.max(0, Math.floor(Number(item?.system?.quantity) || 0));
const wholeUnits = (value) => Math.max(1, Math.floor(Number(value) || 1));

/**
 * The ammunition a weapon takes: the gear item's own non-empty query wins, else the Skill it is rolled with, else the
 * Skill used alone. Null when none of them names any.
 * @param {object} attackItem the gear weapon, or the Skill when the Attack is made with the Skill alone
 * @param {object|null} hitSkill the Skill the gear weapon is rolled with
 * @returns {{ query: { all: string[], any: string[], none: string[] }, perAttack: number }|null}
 */
function ammunitionNeedOf(attackItem, hitSkill) {
  const sources = [attackItem?.type === 'gear' ? attackItem : null, hitSkill, attackItem?.type === 'skill' ? attackItem : null];
  for (const source of sources) {
    const field = source?.system?.ammunition;
    if (!field || isEmptyQuery(field.query)) continue;
    return { query: queryParts(field.query), perAttack: wholeUnits(field.perAttack) };
  }
  return null;
}

/**
 * The attacker's stacks that count as that ammunition: gear or loot with at least `perAttack` units whose tags match the
 * query, in sheet order.
 * @param {object} actor
 * @param {{ query: object, perAttack: number }} need
 * @returns {object[]}
 */
function ammunitionStacks(actor, need) {
  return [...(actor?.items ?? [])]
    .filter((item) => (item?.type === 'gear' || item?.type === 'loot')
      && quantityOf(item) >= need.perAttack
      && matchesTagQuery(getItemAllTags(item), need.query))
    .sort((a, b) => (Number(a.sort) || 0) - (Number(b.sort) || 0));
}

/** The stack picked last for a weapon (an item id), or null. */
function lastAmmunitionPick(attackItem) {
  const pick = readFlag(attackItem, PICK_FLAG);
  return pick && typeof pick === 'object' && typeof pick.itemId === 'string' && pick.itemId ? pick.itemId : null;
}

/** Remember the stack picked for a weapon. */
function rememberAmmunitionPick(attackItem, stackId) {
  return writeFlag(attackItem, PICK_FLAG, { itemId: String(stackId ?? '') });
}

/** The kind of ammunition a query names, as text ("Arrows"; the tag ids when the catalogue has no label). */
function kindLabel(query) {
  const tags = [...query.all, ...query.any];
  return tags.map((id) => getTagDefinition(id)?.label || id).join(', ');
}

/** Whether a stack's own used form is a registered one other than "none": the unit leaves that form behind. */
function leavesForm(stack) {
  const id = String(firstScalar(stack?.system?.usedInto)).trim().toLowerCase();
  return id !== USED_FORM_NONE && getUsedForm(id) !== null;
}

const plainCopy = (value) => JSON.parse(JSON.stringify(value ?? null));

/**
 * The rows of a stack that join the Attack that spent it: its damage rows, its Attack-only to-hit rows and its on-hit
 * block, as plain copies. Null when the stack carries none (a basic stack).
 * @param {object} stack the spent gear or loot stack
 * @returns {{ name: string, damageModifiers: object[], attackModifiers: object[], onHit: object }|null}
 */
function ammunitionRider(stack) {
  const system = stack?.system ?? {};
  const damageModifiers = Array.isArray(system.damageModifiers) ? plainCopy([...system.damageModifiers]) : [];
  const attackModifiers = Array.isArray(system.attackModifiers) ? plainCopy([...system.attackModifiers]) : [];
  const onHit = plainCopy(system.onHit) ?? {};
  const hasDebuff = (onHit.debuffs?.length ?? 0) > 0;
  if (!damageModifiers.length && !attackModifiers.length && !hasDebuff) return null;
  return { name: String(stack?.name ?? ''), damageModifiers, attackModifiers, onHit };
}

/**
 * The item-like row source a card's `ammunition` flag makes: owner-wide rows (it is not weapon gear), so they match the
 * Attack it was fired in.
 * @param {{ itemId?: string, rider?: object }|null} flag
 * @returns {{ id: string, type: string, name: string, system: object }|null}
 */
export function riderSource(flag) {
  const rider = flag?.rider;
  if (!rider || typeof rider !== 'object') return null;
  return {
    id: String(flag.itemId ?? ''),
    type: 'gear',
    name: String(rider.name ?? ''),
    system: { damageModifiers: rider.damageModifiers ?? [], attackModifiers: rider.attackModifiers ?? [], onHit: rider.onHit ?? {} }
  };
}

/** Whether the actor's own row sources already include this item (worn gear rides every Attack), so a rider would count twice. */
const ridesAlready = (actor, itemId) => Boolean(itemId) && getActiveModifierSources(actor, null, { tagSources: false }).some((source) => source.id === itemId);

/**
 * The rider row source of an attack card: none without a card, a flag, a rider, or when the attacker has
 * that stack equipped (its rows already ride every Attack as worn gear).
 * @param {object|null} message the attack card
 * @param {object} actor the attacker
 * @returns {object|null}
 */
export function ammunitionRiderOf(message, actor) {
  const flag = readFlag(message, 'ammunition');
  const source = riderSource(flag);
  if (!source) return null;
  return ridesAlready(actor, source.id) ? null : source;
}

/** A stack is special when it carries a rider (a row to ride the Attack); one with none is basic. */
const isSpecialAmmunition = (stack) => ammunitionRider(stack) !== null;

/**
 * How a weapon's ammunition is endless, from the rule tags on the weapon and on the Skill it is rolled with (not the
 * attacker's buffs): 'all' (it takes no ammunition), 'basic' (basic ammunition is never spent, special is), or ''.
 * @param {object} attackItem the gear weapon, or the Skill used alone
 * @param {object|null} hitSkill the Skill the gear weapon is rolled with
 * @returns {'' | 'all' | 'basic'}
 */
function endlessModeOf(attackItem, hitSkill) {
  const tags = new Set([...getItemAllTags(attackItem), ...getItemAllTags(hitSkill)]);
  if (hasRuleFlag(tags, RULE_FLAGS.endlessAmmunition)) return 'all';
  return hasRuleFlag(tags, RULE_FLAGS.endlessBasicAmmunition) ? 'basic' : '';
}

/** The Attack card's ammunition line for the stack an Attack spent from (`spent` is the gate's `spent`), or for basic ammunition. */
export function ammunitionLineHtml({ name, left, endless = false }) {
  const text = endless ? ammunitionText('COG.Ammunition.EndlessLine') : ammunitionText('COG.Ammunition.Line', { name, left });
  return `<div class="cog-ammunition-line" style="margin-top: 6px; font-size: 11px;"><i class="fa-solid fa-arrow-up-long"></i> ${escapeAttr(text)}</div>`;
}

/** The gate result of an Attack that takes no ammunition: nothing asked, spent or printed. */
const noAmmunition = () => ({ proceed: true, flags: {}, spent: null, rider: null, commit: async () => {} });

/** The gate result of a shot that spends `units` of `stack` (spent by `commit`, after the card has posted). */
function spendFrom(actor, stack, units) {
  const left = quantityOf(stack) - units;
  const rider = ammunitionRider(stack);
  return {
    proceed: true,
    flags: { ammunition: { itemId: stack.id, units, ...(rider ? { rider } : {}) } },
    spent: { name: stack.name, left },
    // A stack whose rows already ride the Attack as worn gear is not read twice by the to-hit.
    rider: ridesAlready(actor, stack.id) ? null : rider,
    commit: () => spendConsumableUnit(stack, actor, { quantity: quantityOf(stack), units, leaveForm: leavesForm(stack) })
  };
}

/** A shot from `stack` after the Contingency hold: units it holds back ask a Rule Break first (declined: nothing is shot). */
async function heldShot(actor, stack, units, options) {
  const held = await gateHeldUnits(actor, stack, { spend: { spends: 'quantity', have: quantityOf(stack) }, units, options });
  if (!held.proceed) return { ...noAmmunition(), proceed: false };
  const shot = spendFrom(actor, stack, units);
  return held.ruleBreak ? { ...shot, flags: { ...shot.flags, ...held.flags } } : shot;
}

/** The gate result of a shot of basic ammunition from an endless-basic weapon: nothing spent, the card says so. */
const basicShot = () => ({ ...noAmmunition(), flags: { ammunition: { itemId: '', units: 0, endless: true } }, spent: { name: '', left: 0, endless: true } });

/**
 * The gate of a weapon whose basic ammunition never runs out (core p. 635): basic stacks are never offered or spent. With
 * no special stack the shot is basic; with one or more the attacker is asked every time, "Basic (endless)" first.
 */
async function gateEndlessBasic(actor, attackItem, specials, need, options) {
  if (!specials.length) return basicShot();
  const remembered = lastAmmunitionPick(attackItem);
  const basic = { id: ENDLESS_BASIC_PICK, name: ammunitionText('COG.Ammunition.EndlessPick') };
  const choice = await pickOwnedItem(actor, {
    candidates: [{ item: basic, note: '' }, ...specials.map((item) => ({ item, note: ammunitionText('COG.Ammunition.PickNote', { n: quantityOf(item) }) }))],
    title: ammunitionText('COG.Ammunition.PickTitle', { name: attackItem.name }),
    label: ammunitionText('COG.Ammunition.PickLabel'),
    okLabel: ammunitionText('COG.Ammunition.PickOk'),
    selectedId: remembered === ENDLESS_BASIC_PICK || specials.some((item) => item.id === remembered) ? remembered : null
  });
  if (!choice) return { ...noAmmunition(), proceed: false };
  let shot = basicShot();
  if (choice.id !== ENDLESS_BASIC_PICK) shot = await heldShot(actor, choice, need.perAttack, options);
  if (!shot.proceed) return shot;
  const commit = shot.commit;
  return { ...shot, commit: async () => { await commit(); if (choice.id !== remembered) await rememberAmmunitionPick(attackItem, choice.id); } };
}

/**
 * The gate of an Attack with a weapon that takes ammunition. Picks the stack (asking when several match, the last pick
 * preselected), or asks a Rule Break when none is left. Nothing is spent here: `commit` spends the units and writes the
 * pick, and the caller runs it after the card has posted, so a roll that never posts spends nothing.
 * @param {object} actor the attacker
 * @param {object} attackItem the gear weapon, or the Skill used alone
 * @param {object|null} hitSkill the Skill the gear weapon is rolled with
 * @param {{ options?: object }} [params] the attack's options (`ruleBreak`, `interactive`)
 * @returns {Promise<{ proceed: boolean, flags: object, spent: { name: string, left: number }|null, rider: object|null, commit: () => Promise<void> }>}
 */
export async function gateAmmunition(actor, attackItem, hitSkill, { options = {} } = {}) {
  const endless = endlessModeOf(attackItem, hitSkill);
  if (endless === 'all') return noAmmunition();
  const need = ammunitionNeedOf(attackItem, hitSkill);
  if (!need) return noAmmunition();
  const stacks = ammunitionStacks(actor, need);
  if (endless === 'basic') return gateEndlessBasic(actor, attackItem, stacks.filter(isSpecialAmmunition), need, options);
  if (!stacks.length) {
    const verdict = await confirmRuleBreak({
      title: ammunitionText('COG.Ammunition.GateTitle'),
      message: ammunitionText('COG.Ammunition.GateMessage', { kind: kindLabel(need.query), name: attackItem.name || actor?.name || '' }),
      options
    });
    return verdict.confirmed ? { ...noAmmunition(), flags: { ruleBreak: true } } : { ...noAmmunition(), proceed: false };
  }
  let stack = stacks[0];
  const remembered = lastAmmunitionPick(attackItem);
  let asked = false;
  if (stacks.length > 1) {
    stack = await pickOwnedItem(actor, {
      candidates: stacks.map((item) => ({ item, note: ammunitionText('COG.Ammunition.PickNote', { n: quantityOf(item) }) })),
      title: ammunitionText('COG.Ammunition.PickTitle', { name: attackItem.name }),
      label: ammunitionText('COG.Ammunition.PickLabel'),
      okLabel: ammunitionText('COG.Ammunition.PickOk'),
      selectedId: stacks.some((item) => item.id === remembered) ? remembered : null
    });
    if (!stack) return { ...noAmmunition(), proceed: false };
    asked = true;
  }
  const shot = await heldShot(actor, stack, need.perAttack, options);
  if (!shot.proceed) return shot;
  const commit = shot.commit;
  return { ...shot, commit: async () => { await commit(); if (asked && stack.id !== remembered) await rememberAmmunitionPick(attackItem, stack.id); } };
}

/**
 * What the crawler sheet shows beside a weapon that takes ammunition: the sum of its matching stacks. Empty for a weapon
 * that takes none.
 * @param {object} actor
 * @param {object} item the weapon row (gear or Skill)
 * @param {object|null} [hitSkill] the Skill a gear weapon is rolled with
 * @returns {string}
 */
export function ammunitionReadout(actor, item, hitSkill = null) {
  const mode = endlessModeOf(item, hitSkill);
  if (mode === 'all') return '';
  const need = ammunitionNeedOf(item, hitSkill);
  if (!need) return '';
  const stacks = ammunitionStacks(actor, { ...need, perAttack: 1 });
  if (mode === 'basic') {
    const special = stacks.filter(isSpecialAmmunition).reduce((sum, stack) => sum + quantityOf(stack), 0);
    return ammunitionText(special ? 'COG.Ammunition.ReadoutEndlessSpecial' : 'COG.Ammunition.ReadoutEndless', { n: special });
  }
  return ammunitionText('COG.Ammunition.Readout', { n: stacks.reduce((sum, stack) => sum + quantityOf(stack), 0) });
}

/** Whether a weapon (a gear item, a Skill, or both) names ammunition of its own to spend. */
export function takesAmmunition(attackItem, hitSkill = null) {
  return ammunitionNeedOf(attackItem, hitSkill) !== null;
}

/** The units one Attack with this weapon fires: its ammunition need's `perAttack`, else 1 (a weapon that takes none). */
export function ammunitionUnitsOf(attackItem, hitSkill = null) {
  return ammunitionNeedOf(attackItem, hitSkill)?.perAttack ?? 1;
}
