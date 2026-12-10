/**
 * src/data/workbench/parts/gear/shape.mjs
 * The gear kind's `shape` group (10.58 section 6): the parts that change what a piece of gear is. Plating is the flat DR
 * (`system.drBonus`), Padding a `tempHp` defense row, "Counts as armour" the tag `kind.armor` and Worn the `rule.worn` rule flag
 * (the tag that takes no hand in a held slot). Gear's other defense parts are the shared wards and signed rows. Each tag part
 * is found at its own index in `system.tags`, which is where the describer's `gear-tags` line sits.
 */
import { getPath } from '../../../../utils/set-path.mjs';
import { isHeldSlot } from '../../../../utils/gear/wield-mode.mjs';
import { RULE_FLAGS, tagsWithFlag } from '../../../../utils/tag/tag-behaviour.mjs';
import { ARMOR_KIND_TAG } from '../../../tag-vocabulary.mjs';
import { registerWorkbenchPart } from '../../registry.mjs';
import { amountIn, appendRow, removeRowAt, rowsWhere } from '../stat-rows.mjs';

/** The flat DR a new Plating starts with; the blank edits it. */
const PLATING_START_DR = 1;

/** The Temp HP a new Padding starts with; the blank edits it. */
const PADDING_START_HP = 1;

/** The tag that makes gear take no hand in a held slot (the id the catalog gives the `worn` rule flag). */
const WORN_RULE_TAG = 'rule.worn';

const ONE_FIELD = 'COG.Workbench.Note.OneField';
const WORN_NOT_HELD_SLOT = 'COG.Workbench.Gear.Note.WornNotHeld';

const tagsOf = (system) => (Array.isArray(system?.tags) ? system.tags : []);

/** The places of every stored tag that `matches`, each at its own index. */
const tagPlaces = (system, matches) => tagsOf(system).flatMap((tag, index) => (matches(tag) ? [{ path: `system.tags.${index}` }] : []));

/** The update that adds `tag` to the stored tags. */
const addTag = (system, tag) => ({ 'system.tags': [...tagsOf(system), tag] });

/** Every part of this file is gear's. */
const gearPart = (def) => registerWorkbenchPart({ group: 'shape', createTypes: ['gear'], ...def });

const drBonus = (system) => Number(system?.drBonus) || 0;

gearPart({
  id: 'plating',
  labelKey: 'COG.Workbench.Gear.Part.Plating.Label',
  hintKey: 'COG.Workbench.Gear.Part.Plating.Hint',
  slot: 'strike',
  mark: { kind: 'rivets', colour: 'neutral' },
  nameWordKey: 'COG.Workbench.Gear.NameWord.Plating',
  blanks: ['amount'],
  // The place is the field itself (`system.drBonus`): the blank edits it, and never lets it reach 0 (the x takes the part off).
  blankValue: (system, place, key) => (key === 'amount' ? getPath({ system }, place) : undefined),
  setBlank: (system, place, key, value) => (key === 'amount' ? { [place]: Math.max(1, Math.trunc(Number(value) || 0)) } : undefined),
  add: (system) => (drBonus(system) > 0 ? {} : { 'system.drBonus': PLATING_START_DR }),
  addNote: (system) => (drBonus(system) > 0 ? ONE_FIELD : ''),
  find: (system) => (drBonus(system) > 0 ? [{ path: 'system.drBonus' }] : []),
  remove: () => ({ 'system.drBonus': 0 })
});

gearPart({
  id: 'padding',
  labelKey: 'COG.Workbench.Gear.Part.Padding.Label',
  hintKey: 'COG.Workbench.Gear.Part.Padding.Hint',
  slot: 'strike',
  mark: { kind: 'stitch', colour: 'neutral', along: 'drip' },
  nameWordKey: 'COG.Workbench.Gear.NameWord.Padding',
  blanks: ['amount'],
  // The place is the row: its number is `value`.
  ...amountIn('value'),
  add: (system) => appendRow(system, 'defenseModifiers', { kind: 'tempHp', value: PADDING_START_HP }),
  find: (system) => rowsWhere(system, 'defenseModifiers', (row) => row?.kind === 'tempHp'),
  remove: removeRowAt
});

gearPart({
  id: 'armour-tag',
  labelKey: 'COG.Workbench.Gear.Part.ArmourTag.Label',
  hintKey: 'COG.Workbench.Gear.Part.ArmourTag.Hint',
  slot: 'grip',
  nameWordKey: 'COG.Workbench.Gear.NameWord.ArmourTag',
  add: (system) => (tagsOf(system).includes(ARMOR_KIND_TAG) ? {} : addTag(system, ARMOR_KIND_TAG)),
  addNote: (system) => (tagsOf(system).includes(ARMOR_KIND_TAG) ? ONE_FIELD : ''),
  find: (system) => tagPlaces(system, (tag) => tag === ARMOR_KIND_TAG),
  remove: removeRowAt
});

/** Whether a stored tag carries the `worn` rule flag (the catalog's `rule.worn`, or a tag a module gave the flag). */
const isWornTag = (tag) => tagsWithFlag(RULE_FLAGS.worn).has(tag);

gearPart({
  id: 'worn',
  labelKey: 'COG.Workbench.Gear.Part.Worn.Label',
  hintKey: 'COG.Workbench.Gear.Part.Worn.Hint',
  slot: 'grip',
  add: (system) => (tagsOf(system).some(isWornTag) ? {} : addTag(system, WORN_RULE_TAG)),
  // Worn only changes a held slot (gloves): anywhere else it is stored and does nothing, so the note says so.
  addNote: (system) => (tagsOf(system).some(isWornTag) ? ONE_FIELD : isHeldSlot(system?.slot) ? '' : WORN_NOT_HELD_SLOT),
  find: (system) => tagPlaces(system, isWornTag),
  remove: removeRowAt
});
