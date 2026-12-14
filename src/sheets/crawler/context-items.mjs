/**
 * The slot-limit readout: `slotUse` with, for each slot over its limit, the tooltip text naming what fills it.
 * @param {Iterable<object>} items the actor's items
 * @returns {Record<string, { count: number, limit: number, over: boolean, names: string[], tip: string }>}
 */
function slotUseView(items) {
  const use = slotUse(Array.from(items ?? []));
  const i18n = globalThis.game?.i18n;
  for (const entry of Object.values(use)) {
    const data = { count: entry.count, limit: entry.limit, names: entry.names.join(', ') };
    entry.tip = entry.over ? (i18n?.format?.('COG.SlotLimit.OverTip', data) ?? '') : '';
  }
  return use;
}

/**
 * Sorts the actor's embedded items into the lists every crawler-sheet tab reads,
 * and decorates them with display-only fields (summaries, tier colours, attack rows).
 */
import { isWeaponGear } from '../../documents/actor.mjs';
import { COG_ACHIEVEMENT_TIERS } from '../../data/rules/achievement-tiers.mjs';
import { prepareAttackDisplay } from './attack-display.mjs';
import { classifyBuff } from '../../utils/effects/buff-classify.mjs';
import { isBuffSuppressed } from '../../utils/effects/dispel.mjs';
import { canSwitchDebuff } from '../../documents/actor/debuff-switch.mjs';
import { canEscapeDebuff, escapeLabelOf, escapeTooltipOf } from '../../documents/actor/debuff-escape.mjs';
import { SPONSOR_LIMIT } from '../../data/rules/sponsor-rules.mjs';
import { itemDisplayName } from '../../utils/tag/display-name.mjs';
import { raceInForce } from '../../utils/character/overlay-state.mjs';
import { afflictionView } from './context-transformation.mjs';
import { lightGateBadge } from '../item/context-debuff.mjs';
import { isRuleBreak } from '../../utils/rule-break.mjs';
import { debuffView } from '../../utils/effects/debuff-mask.mjs';
import { maskRowView } from './debuff-mask-controls.mjs';
import { activationView } from './activation-view.mjs';
import { catalogEntries } from '../../content/catalog-lookup.mjs';
import { isActivatableGear } from '../../utils/ui/hotlist.mjs';
import { itemViewer } from '../../documents/actor/item-viewer.mjs';
import { describeItem, summaryText, summaryTooltip, emptyLine, linesInGroups } from '../../utils/item-describer/index.mjs';
import { htmlSnippet } from '../../utils/ui/html-snippet.mjs';
import { sourceBadge } from '../../utils/content-source.mjs';
import { decorateOfflineGear, offlineReadouts } from './gear-offline-display.mjs';
import { isRaceOrClass } from '../../utils/document-types.mjs';
import { isAccessorySlot, GEAR_SLOTS } from '../../utils/gear/gear-slots.mjs';
import { slotUse } from '../../utils/gear/equip-rules.mjs';
import { isPlainGear, itemCategoryLabel, PLAIN_GEAR_CATEGORY } from '../../utils/gear/item-category.mjs';
import { langText } from '../../utils/lang-text.mjs';

const GEAR_TEXT = langText({
  'COG.PlainGear.ReadyTip': 'Ready: in hand or on the Hotlist (click to put it away)',
  'COG.PlainGear.CarriedTip': 'Carried in the inventory (click to ready it; in a fight that is a Retrieve action)',
  'COG.PlainGear.EquippedTip': 'Equipped to {slot} (click to unequip)',
  'COG.PlainGear.UnequippedTip': 'Unequipped (click to equip to {slot})'
});

/**
 * The inventory row's slot badge and equip tooltip (13.2): plain Gear reads Gear and Ready / Carried; worn gear names its slot.
 * @param {object} item a gear item (decorated in place)
 */
function decorateGearSlot(item) {
  const equipped = Boolean(item.system?.equipped);
  if (isPlainGear(item)) {
    item.slotBadge = itemCategoryLabel(PLAIN_GEAR_CATEGORY).toUpperCase();
    item.equipTip = GEAR_TEXT(equipped ? 'COG.PlainGear.ReadyTip' : 'COG.PlainGear.CarriedTip');
    return;
  }
  const slot = String(item.system?.slot ?? '').toUpperCase();
  item.slotBadge = slot;
  item.equipTip = GEAR_TEXT(equipped ? 'COG.PlainGear.EquippedTip' : 'COG.PlainGear.UnequippedTip', { slot });
}

/** Sort by the manual `sort` key, then by name. */
export const sortItems = (a, b) => (a.sort || 0) - (b.sort || 0) || a.name.localeCompare(b.name);

const FALLBACK_TIER = {
  color: '#e74c3c',
  icon: 'fa-solid fa-trophy',
  bgColor: 'rgba(231, 76, 60, 0.15)'
};

/**
 * Categorise embedded items into `context` lists.
 * Sets: attacks, stowedAttacks, skills, spells, gear, races, classes, deities, sponsors,
 * loot, buffs, debuffs, achievements, equippedBySlot.
 * @param {object} context
 * @param {Actor} actor
 */
export function prepareItemLists(context, actor) {
  Object.assign(context, {
    attacks: [],
    stowedAttacks: [],
    skills: [],
    spells: [],
    gear: [],
    races: [],
    classes: [],
    deities: [],
    sponsors: [],
    sponsorLimit: SPONSOR_LIMIT,
    loot: [],
    buffs: [],
    debuffs: [],
    achievements: [],
    equippedBySlot: {
      head: null, neck: null, torso: null, back: null, arms: null, hands: null, legs: null, feet: null,
      collar: null, barding: null, saddle: null, pack: null,
      accessory: [], tattoo: [], patch: []
    }
  });

  for (const item of actor.items) {
    switch (item.type) {
      case 'attack': {
        prepareAttackDisplay(item, actor);
        (item.system?.equipped !== false ? context.attacks : context.stowedAttacks).push(item);
        break;
      }
      case 'gear': {
        item.canActivate = isActivatableGear(item);
        context.gear.push(item);
        if (isWeaponGear(item)) {
          prepareAttackDisplay(item, actor);
          (item.system?.equipped ? context.attacks : context.stowedAttacks).push(item);
        }
        decorateGearSlot(item);
        // Plain Gear (13.2) has no slot: carried, never worn, so it is in no worn list.
        if (item.system?.equipped && !isPlainGear(item)) {
          const slot = (item.system.slot || 'torso').toLowerCase();
          if (Array.isArray(context.equippedBySlot[slot])) context.equippedBySlot[slot].push(item);
          else if (!(slot in context.equippedBySlot) && isAccessorySlot(slot)) {
            item.slotLabel = slot === 'accessory' ? '' : GEAR_SLOTS[slot]?.label ?? '';
            context.equippedBySlot.accessory.push(item);
          }
          else context.equippedBySlot[slot] = item;
        }
        break;
      }
      case 'skill': context.skills.push(item); break;
      case 'spell': item.sourceBadge = sourceBadge(item); context.spells.push(item); break;
      case 'race': {
        // The race an overlay has set aside is listed but marked (7.1: the form race is the one in force)
        item.notInForce = !raceInForce(actor.items, item);
        item.notInForceLabel = item.notInForce ? globalThis.game?.i18n?.localize?.('COG.Transform.NotInForceBadge') : '';
        item.notInForceTooltip = item.notInForce ? globalThis.game?.i18n?.localize?.('COG.Transform.NotInForceTooltip') : '';
        context.races.push(item);
        break;
      }
      case 'class': context.classes.push(item); break;
      case 'deity': context.deities.push(item); break;
      case 'sponsor': context.sponsors.push(item); break;
      case 'loot': {
        // The input is plain text: the notes, else the rich-text description read as text (never its `<p>` markup).
        item.lootNotes = item.system?.notes || htmlSnippet(item.system?.description);
        context.loot.push(item);
        break;
      }
      case 'buff': {
        item.kindLabel = classifyBuff(item.system || {}).join(' / ');
        // A dispel in force suspends the Buff: the tab keeps the row but marks it [SUSPENDED] (3.40 j)
        // A closed activation window is not a dispel: the row shows [READY] or [COOLDOWN n] for it instead
        item.isSuspended = isBuffSuppressed(actor, item, { ignoreWindow: true });
        item.activation = activationView(actor, item);
        item.sourceBadge = sourceBadge(item);
        context.buffs.push(item);
        break;
      }
      case 'debuff': {
        const sev = (item.system?.severity || 'Minor').toLowerCase();
        item.severityClass = sev === 'major' ? 'is-major' : 'is-minor';
        item.displayName = itemDisplayName(item);
        item.canSwitch = canSwitchDebuff(actor.items?.get(item.id) ?? item);
        // The escape button (12.10b): "Put out" / "Escape" / "Stand" when the debuff names how it ends
        item.escape = canEscapeDebuff(actor.items?.get(item.id) ?? item) ? { label: escapeLabelOf(item), tooltip: escapeTooltipOf(item) } : null;
        // An affliction's stage and controls (7.1g); null for an ordinary debuff
        item.transform = afflictionView(actor, item);
        item.sourceBadge = sourceBadge(item);
        item.lightGateBadge = lightGateBadge(item);
        // A debuff that landed as a Rule Break shows the sheet's [RULE BREAK] badge (a stored mark: the stamp is known, not its author)
        item.ruleBreakMark = isRuleBreak(item);
        // A debuff the GM hid shows a non-GM viewer only a stand-in: no severity, summary, duration, light or stage
        const user = globalThis.game?.user;
        item.mask = maskRowView(item, user);
        item.rowImg = item.img;
        if (item.mask.masked) {
          const view = debuffView(item, user);
          Object.assign(item, { displayName: view.name, rowImg: view.img, transform: null, sourceBadge: null, lightGateBadge: null, ruleBreakMark: false, severityClass: '', summaryTip: undefined, summaryLines: undefined, summary: undefined });
        }
        context.debuffs.push(item);
        break;
      }
      case 'achievement': {
        const tier = (item.system?.tier || 'bronze').toLowerCase();
        const tierConfig = COG_ACHIEVEMENT_TIERS?.[tier] || { ...FALLBACK_TIER, label: tier.toUpperCase() };
        item.tierLabel = tierConfig.label || tier.toUpperCase();
        item.tierColor = tierConfig.color || FALLBACK_TIER.color;
        item.tierIcon = tierConfig.icon || FALLBACK_TIER.icon;
        item.tierBgColor = tierConfig.bgColor || FALLBACK_TIER.bgColor;
        context.achievements.push(item);
        break;
      }
      default: break;
    }
  }

  context.slotUse = slotUseView(actor.items);
  decorateOfflineGear(actor, context.gear);
  context.offlineReadouts = offlineReadouts(actor.system);

  context.buffs.sort(sortItems);
  context.debuffs.sort(sortItems);
  // The banner lists the afflictions that have changed their victim
  context.transformations = context.debuffs.filter((d) => !d.mask?.masked && d.transform?.isChanged).map((d) => d.transform);
}

/** The summary groups the inventory's gear badge text reads (stats, skills and spells, defenses). */
const GEAR_BONUS_GROUPS = ['stat', 'skill', 'defense'];

/** The summary groups a debuff chip shows inline (the full summary is its tooltip). */
const DEBUFF_CHIP_GROUPS = ['effect', 'stat'];

/** Item types whose rows get the summary as a hover tooltip on the name. */
const TOOLTIP_TYPES = new Set(['spell', 'skill', 'gear', 'attack', 'loot', 'buff', 'debuff']);

/**
 * Describe the actor's items once (`describeItem`, owner = the actor) and attach the results:
 * `featureLines` on races and classes, `summaryTip` (tooltip text, lines joined by newlines) and `summaryLines` (the lines, for a sheet's definition row) on every spell, skill, gear, attack, loot, buff and
 * debuff row, and `summary` (the " • " line; a debuff's is its effect and stat groups) on buffs and debuffs. Nothing is stored on a document and nothing is
 * cached; the lines are rebuilt on every render. Also sets `context.summaryEmptyText`, the muted line for an item
 * with no structured effects.
 * @param {object} context Context filled by {@link prepareItemLists}
 * @param {Actor} actor
 */
export async function prepareItemSummaries(context, actor) {
  context.summaryEmptyText = emptyLine().text;
  const rows = [...context.races, ...context.classes, ...context.spells, ...context.skills, ...context.gear, ...context.loot,
    ...context.attacks, ...context.stowedAttacks, ...context.buffs, ...context.debuffs];
  const seen = new Set();
  // One viewer per render: who may read a trap's lines and which recipes a book counts (10.60 section 5.1)
  const viewer = itemViewer({ actor });
  await Promise.all(rows.filter(item => !seen.has(item) && seen.add(item)).map(async (item) => {
    // What a hidden debuff does is not shown to the players it is hidden from
    if (item.mask?.masked) return;
    const lines = await describeItem(item, { actor, viewer });
    if (isRaceOrClass(item)) item.featureLines = lines;
    if (!TOOLTIP_TYPES.has(item.type)) return;
    item.summaryTip = summaryTooltip(lines);
    item.summaryLines = lines;
    // The short gear badge text (equipped-slot tooltips, inventory row): what the item changes on its owner
    if (item.type === 'gear') item.bonusesSummary = summaryText(linesInGroups(lines, GEAR_BONUS_GROUPS));
    if (item.type === 'buff') item.summary = summaryText(lines);
    // The debuff chip shows what the debuff does (its effect and stat lines); duration, limbs and the rest stay in the tooltip
    if (item.type === 'debuff') item.summary = summaryText(linesInGroups(lines, DEBUFF_CHIP_GROUPS));
  }));
}

/**
 * Tooltips for the gear-granted skill and spell rows (built by `prepareSkillsAndSpells`, so `prepareItemSummaries` never
 * sees them). Each row is described from its catalog document at the granted Rank, not from the partial stand-in
 * `system`; a granted identifier with no catalog entry describes the stand-in itself.
 * @param {Iterable<object>} rows the granted rows (`type` is "skill" or "spell")
 * @param {Actor} actor
 */
export async function prepareGrantedSummaries(rows, actor) {
  const viewer = itemViewer({ actor });
  await Promise.all([...rows].map(async (row) => {
    const kind = row.type === 'spell' ? 'spells' : 'skills';
    const identifier = row.system?.identifier;
    const official = identifier ? catalogEntries(kind).find((entry) => entry.system?.identifier === identifier) : null;
    const rank = Number(row.system?.modifiedRank ?? row.system?.rank ?? row.rank) || undefined;
    const lines = await describeItem(official ?? row, { actor, rank, viewer });
    row.summaryTip = summaryTooltip(lines);
    row.summaryLines = lines;
    row.definitionSource = official ?? row;
  }));
}
