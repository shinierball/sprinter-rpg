/**
 * src/data/workbench/kinds/gear.mjs
 * The gear kind (10.58 sections 1, 4, 8, 9, 10, 11): armour, clothing, shields, trinkets, body art, pet gear and usable gear. Its bin,
 * what the draft says that changes the drawing, its suggested name's last word, a new draft, the redirect of a weapon to the weapon
 * Workbench and what "Start from one like it" accepts. The window's side
 * (the slot control, the lists the parts read) is `src/apps/workbench/kinds/gear.mjs`.
 */
import { localiseKey as t } from '../../../utils/lang-text.mjs';
import { GEAR_SLOTS } from '../../../utils/gear/gear-slots.mjs';
import { itemCategoryOf } from '../../../utils/gear/item-category.mjs';
import { isWeaponGear } from '../../../utils/gear/wield-mode.mjs';
import { hasRuleFlag, RULE_FLAGS } from '../../../utils/tag/tag-behaviour.mjs';
import { registerWorkbenchKind } from '../kinds.mjs';
import { shapeFor } from '../registry.mjs';
import { HANGER_SHAPE } from '../shapes/hanger.mjs';
import { hasLight, slotOf } from '../shapes/gear/props.mjs';

/** The example set whose gear "Start from one like it" lists first (`src/content/specs/examples/sets.mjs`; 10.58h adds it). */
const STARTING_POINT_SET = 'fitting-room';

/** Where a new piece of gear is worn when no answer is given. */
const DEFAULT_GEAR_SLOT = 'torso';

/**
 * The slot's registered label, else the stored slot id ('' for no slot): the hanger's noun and the drawing's `aria-label`.
 * @param {object} system the draft's `system`
 * @returns {string}
 */
function slotLabelOf(system) {
  const slot = slotOf(system);
  return slot ? (GEAR_SLOTS[slot]?.label || slot) : '';
}

/**
 * What the draft says that changes the drawing: `plated` (flat DR or a DR row), `lit` (a light radius), `worn` (`rule.worn`: a mitt,
 * not a shield) and `slotLabel` (the slot's label, for the drawing's `aria-label`).
 */
function gearDrawOptions(system) {
  const tags = Array.isArray(system?.tags) ? system.tags : [];
  const rows = Array.isArray(system?.defenseModifiers) ? system.defenseModifiers : [];
  return {
    plated: Number(system?.drBonus) > 0 || rows.some((row) => row?.kind === 'dr'),
    lit: hasLight(system),
    worn: hasRuleFlag(tags, RULE_FLAGS.worn),
    slotLabel: slotLabelOf(system)
  };
}

registerWorkbenchKind({
  createType: 'gear',
  groups: ['defense', 'shape', 'sockets', 'struck', 'fields', 'uses', 'conditions'],
  /** A new piece of gear is worn on the torso and is not a weapon (a weapon is redirected to its own Workbench). */
  seed: () => ({ isWeapon: false, slot: DEFAULT_GEAR_SLOT }),
  /** A seed that is a weapon (the flag, or a held slot never flagged false) opens the weapon Workbench. */
  redirect: (seed) => (isWeaponGear(seed?.system) ? 'weapon' : null),
  /** Gear's own object on a wire hanger, for a slot no shape draws. */
  fallbackShape: HANGER_SHAPE,
  /** Wards, Retaliation, Reflection and Hard to hit are defense rows, so conditions limit them too. */
  conditionArrays: ['damageModifiers', 'attackModifiers', 'defenseModifiers'],
  drawOptions: gearDrawOptions,
  /**
   * The noun the drawing the draft gets names (a Helmet or a Hat, by plating); the slot's label when that drawing has none (the hanger,
   * a tag-picked chest); "Gear" with no slot.
   */
  nameNoun(system) {
    const shape = shapeFor(system?.tags, { createType: 'gear', system, fallback: HANGER_SHAPE });
    const noun = shape.nounKey ? t(shape.nounKey(gearDrawOptions(system).plated, system)) : '';
    return noun || slotLabelOf(system) || t('COG.Workbench.Gear.NounFallback');
  },
  words: {
    title: 'COG.Workbench.Gear.Title',
    stageHint: 'COG.Workbench.Gear.StageHint',
    startHint: 'COG.Workbench.Gear.StartHint',
    startStarted: 'COG.Workbench.Gear.StartStarted',
    startNotItem: 'COG.Workbench.Gear.StartNotItem',
    noTarget: 'COG.Workbench.Gear.NoTarget',
    drawing: 'COG.Workbench.Gear.Drawing',
    nameFallback: 'COG.Workbench.Gear.NameFallback'
  },
  startFrom: {
    library: 'items',
    // The library opens on the pill the draft would be filed under (plain gear, tattoos, armour...).
    optionsFor: (system) => ({ activeCategory: itemCategoryOf({ type: 'gear', system }), listFirstSet: STARTING_POINT_SET }),
    accepts: (data) => data?.type === 'gear'
  }
});
