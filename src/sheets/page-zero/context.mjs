/**
 * Page 0, the play sheet: the crawler sheet's first tab.
 *
 * `preparePageZero` reads only what `prepareCoreContext`, `prepareCombat` and `prepareHotlist` already put on the
 * context (one attack resolver, one hot bar resolver). Every label and boolean is computed here (Principle 5); the
 * template has no typed field and every control is an existing `data-action`.
 */
import { signed } from '../../utils/row-kinds/summary-text.mjs';
import { SYSTEM_PATH } from '../../constants.mjs';
import { HOTLIST_SLOT_COUNT } from '../crawler/context-slots.mjs';
import { pageZeroBlocks } from './blocks.mjs';
import { vehicleIdentity, vehicleDifficultiesBlock, crewBlock } from './vehicle-blocks.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { pickUpOffered, spentFeetOf } from '../../documents/combat/spent-feet.mjs';
import { combatantOfActor } from '../../documents/combat/combatants.mjs';
import { latestRollFor } from '../../documents/actor/latest-roll.mjs';
import { companionIdentity, roundBlock, mountBlock } from './companion-blocks.mjs';
import { incomingBlock } from './incoming-block.mjs';
import { mobIdentity, mobDifficultiesBlock, declaringAttackRows, spellsBlock, declaredBlock, reactionsBlock } from './gm-blocks.mjs';

export const PAGE_ZERO_PART_ID = 'play';
export const PAGE_ZERO_TAB = Object.freeze({ id: PAGE_ZERO_PART_ID, label: '0: Play', icon: 'fa-solid fa-play', cssClass: PAGE_ZERO_PART_ID });
export const PAGE_ZERO_TEMPLATE = `${SYSTEM_PATH}/templates/actors/parts/page0-play.hbs`;
/** The partials the frame includes for the blocks that have one. */
export const PAGE_ZERO_PARTIALS = Object.freeze([
  `${SYSTEM_PATH}/templates/actors/parts/page0/drive.hbs`,
  `${SYSTEM_PATH}/templates/actors/parts/page0/vehicle-difficulties.hbs`,
  `${SYSTEM_PATH}/templates/actors/parts/page0/crew.hbs`,
  `${SYSTEM_PATH}/templates/actors/parts/page0/mob-difficulties.hbs`,
  `${SYSTEM_PATH}/templates/actors/parts/page0/declared.hbs`,
  `${SYSTEM_PATH}/templates/actors/parts/page0/spells.hbs`,
  `${SYSTEM_PATH}/templates/actors/parts/reactions-readout.hbs`,
  `${SYSTEM_PATH}/templates/actors/vehicle/drive-controls.hbs`
]);

/** Marks a sheet as having shown page 0 (not stored data); the chat hook re-renders only those. */
function pageZeroView(sheet) {
  return (sheet._pageZero ??= {});
}

/**
 * One view per Health bar. Each bar draws its own fill (`fill`, 0-100 of that bar) and its own slice of the meter's colour
 * ramp (`pos`, the background position), so the bars can wrap to two rows on a narrow sheet (live check 2026-11-18).
 * @param {number} count bars
 * @param {number} percent Health as a percent of its maximum
 */
const barViews = (count, percent) => Array.from({ length: count }, (_, i) => ({
  index: i + 1,
  label: `Health bar ${i + 1} of ${count}`,
  fill: Math.round(Math.min(100, Math.max(0, (percent * count) / 100 - i) * 100) * 100) / 100,
  pos: count > 1 ? Math.round((i / (count - 1)) * 10000) / 100 : 0
}));

/** The state of a sheet that has shown page 0, else null (the sheets that never did have none). */
export const peekPageZeroView = (sheet) => sheet?._pageZero ?? null;

/** The order the play sheet lists the stats in, with the label each tile shows. */
const STAT_TILES = [['str', 'STR'], ['int', 'INT'], ['con', 'CON'], ['dex', 'DEX'], ['cha', 'CHA']];

const num = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
const clampPercent = (v) => Math.min(100, Math.max(0, Math.round(num(v))));

/** The hot bar slot's one action, from what the page 1 hot bar shows for the same slot. */
function slotView(slot) {
  const kind = slot.isSpell ? 'spell' : slot.isGear ? 'gear' : slot.isAttack ? 'attack' : slot.type === 'skill' ? 'skill' : 'item';
  const action = { spell: 'hotlistCastSpell', gear: 'hotlistToggleEquip', attack: 'hotlistAttack', skill: 'hotlistUse', item: 'hotlistUse' }[kind];
  const isOn = kind === 'gear' && slot.isEquipped;
  return {
    key: slot.key,
    name: slot.name,
    detail: slot.detail,
    state: slot.state ?? null,
    kind,
    itemId: slot.itemId,
    // A custom value that resolves to no item has nothing to fire.
    action: slot.itemId ? action : '',
    cssClass: `is-${kind}${isOn ? ' is-on' : ''}`
  };
}

/** Damage Resistance: a read-only tile (it has no roll), its parts as page 1 lists them (7.102). */
function damageResistanceView(attrs) {
  const dr = attrs.dr ?? {};
  const parts = `Armor ${num(dr.armor)} + Items ${num(dr.items)} + Buffs ${num(dr.buffs)}`;
  // A `drScale` row multiplies the sum: the tooltip names the factor and what gives it
  const scale = num(dr.scale);
  const sources = Array.isArray(dr.scaleSources) ? dr.scaleSources.filter(Boolean) : [];
  return { total: num(dr.total), label: scale > 1 ? `(${parts}) \u00d7 ${scale}${sources.length ? ` (${sources.join(', ')})` : ''}` : parts };
}

const pickUpText = langText({ 'COG.Movement.PickUp.Label': 'Pick Up (10 ft)' });

/** The name, portrait, race and class line, and Move readout. */
function identityBlock(context, actor) {
  const system = context.system ?? actor.system ?? {};
  const attrs = system.attributes ?? {};
  const level = num(system.details?.level, 1);
  const companion = companionIdentity(actor, context) ?? mobIdentity(actor, context);
  return {
    identity: {
      name: actor.name,
      img: actor.img,
      race: context.currentRaceLabel || '',
      class: context.currentClassLabel || '',
      level,
      sub: companion?.sub ?? [context.currentRaceLabel, context.currentClassLabel, `Level ${level}`].filter(Boolean).join(' · '),
      ...(companion ? { link: companion.link } : {})
    },
    move: {
      value: num(context.storedMove ?? attrs.speed?.move),
      now: context.moveNow ? num(context.moveNow.rated) : null,
      nowTitle: context.moveNow?.title ?? '',
      step: num(attrs.speed?.step),
      // Pick Up (core p. 69: 10 ft of Move) and the feet standing and picking up have spent this turn
      pickUp: pickUpOffered(actor),
      pickUpLabel: pickUpText('COG.Movement.PickUp.Label'),
      spent: pickUpOffered(actor) ? spentFeetOf(combatantOfActor(globalThis.game?.combat, actor)).feet : 0
    }
  };
}

/** The Health bars, and the temporary Health bars the crawler's sheet already prepared (a tap spends them first). */
function healthBlock(context, actor) {
  const attrs = (context.system ?? actor.system ?? {}).attributes ?? {};
  const hpPct = clampPercent(attrs.hp?.pct);
  const health = {
    value: num(attrs.hp?.value),
    max: num(attrs.hp?.max),
    percent: hpPct,
    bars: barViews(context.healthSegments?.length ?? 0, hpPct)
  };
  // A narrow sheet shows the bars in two rows: the first row holds half of them, rounded up
  health.cols = Math.ceil(health.bars.length / 2);
  const temp = context.hasTempBars
    ? { has: true, source: context.tempBarsSource, slots: context.tempBarSlots, label: `Temporary shield: ${context.tempBarsSource}` }
    : { has: false, source: '', slots: [], label: '' };
  return { health, temp };
}

/** Mana is drawn only for a crawler that owns a spell (`mana.show`). */
function manaBlock(context, actor) {
  const attrs = (context.system ?? actor.system ?? {}).attributes ?? {};
  return {
    mana: {
      show: (context.spells ?? []).length > 0 || (context.hotlistSlots ?? []).some((s) => s.isSpell),
      value: num(attrs.mana?.value),
      max: num(attrs.mana?.max),
      percent: clampPercent(attrs.mana?.pct)
    }
  };
}

const statsBlock = (context, actor) => ({
  stats: STAT_TILES.map(([key, label]) => ({
    key,
    label,
    mod: signed(num((context.system ?? actor.system ?? {}).abilities?.[key]?.mod)),
    cssKey: `is-${key}`
  }))
});

const evadeBlock = (context, actor) => ({ evade: { total: signed(num((context.system ?? actor.system ?? {}).attributes?.evade?.total)) } });

const drBlock = (context, actor) => ({ dr: damageResistanceView((context.system ?? actor.system ?? {}).attributes ?? {}) });

const favorBlock = (context, actor) => ({ favor: { count: num((context.system ?? actor.system ?? {}).attributes?.aiFavor) } });

/** The readied attacks, from the attack resolver `prepareCombat` already ran. */
const attacksBlock = (context) => ({
  attacks: (context.attacks ?? [])
    .filter((a) => a.isAttackEquipped !== false)
    .map((a) => ({
      id: a.id,
      name: a.name,
      toHit: a.toHitMod == null ? String(a.displayToHit ?? '') : signed(num(a.toHitMod)),
      damage: String(a.displayDamage ?? '')
    }))
});

const hotbarBlock = (context) => {
  const slots = (context.hotlistSlots ?? []).filter((s) => !s.isEmpty).map(slotView);
  return { hotbar: { slots, filled: slots.length, total: HOTLIST_SLOT_COUNT, label: `${slots.length} of ${HOTLIST_SLOT_COUNT} slots filled` } };
};

/** The user's latest roll for this actor, from the check record on its chat message (Principle 2: never the card's text). */
function lastBlock(context, actor) {
  const latest = latestRollFor(actor, globalThis.game?.user);
  return { last: latest ? { has: true, name: latest.name, total: latest.total } : { has: false, name: '', total: 0 } };
}

/** Each block's builder: returns the `pageZero` keys the block fills. */
const BLOCK_BUILDERS = {
  identity: identityBlock,
  health: healthBlock,
  mana: manaBlock,
  stats: statsBlock,
  evade: evadeBlock,
  dr: drBlock,
  favor: favorBlock,
  round: roundBlock,
  mount: mountBlock,
  incoming: incomingBlock,
  attacks: attacksBlock,
  hotbar: hotbarBlock,
  last: lastBlock
};

/** A mob's and an NPC's own builders: their attack rows know whether they declare, and they have a spell list instead of a hot bar. */
const GM_ACTOR_BUILDERS = {
  mobDifficulties: (context) => mobDifficultiesBlock(context),
  attacks: (context, actor) => declaringAttackRows(actor, attacksBlock(context)),
  spells: (context, actor) => spellsBlock(actor, context),
  declared: (context, actor) => declaredBlock(actor),
  reactions: (context, actor) => reactionsBlock(actor)
};

/** A vehicle's own builders, over the generic ones (its Health and DR read the same fields as any actor's). */
const VEHICLE_BUILDERS = {
  identity: (context, actor) => vehicleIdentity(actor, context),
  drive: (context) => ({ drive: context.drive }),
  vehicleDifficulties: (context) => vehicleDifficultiesBlock(context.drive),
  crew: (context) => crewBlock(context)
};

/**
 * Build `context.pageZero`: `show` (which blocks the actor's type draws), `typeClass` (a class on the frame, empty for
 * the crawler) and the keys each listed block's builder fills. Requires the core, combat and hot bar context.
 * @param {object} context
 * @param {Actor} actor
 * @param {object} [sheet] the sheet instance, which remembers that it has shown page 0
 */
export function preparePageZero(context, actor, sheet = {}) {
  pageZeroView(sheet);
  const blocks = pageZeroBlocks(actor) ?? [];
  const isVehicle = actor.type === 'mount_vehicle';
  const isGmActor = actor.type === 'mob' || actor.type === 'npc';
  const builders = isVehicle ? { ...BLOCK_BUILDERS, ...VEHICLE_BUILDERS } : isGmActor ? { ...BLOCK_BUILDERS, ...GM_ACTOR_BUILDERS } : BLOCK_BUILDERS;
  const typeClass = !blocks.length || actor.type === 'crawler' ? '' : isVehicle ? 'is-vehicle' : `is-${actor.type}`;
  const pageZero = { show: {}, typeClass };
  for (const block of blocks) {
    // A builder with nothing to draw returns null: the block is listed for the type but not shown.
    const built = builders[block](context, actor, sheet);
    pageZero.show[block] = Boolean(built);
    if (built) Object.assign(pageZero, built);
  }
  context.pageZero = pageZero;
}
