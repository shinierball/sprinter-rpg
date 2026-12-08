/**
 * src/data/workbench/kinds/weapon.mjs
 * The weapon's kind: the particulars the Workbench window had inline while weapons were its only type.
 */
import { REACH_TAGS } from '../../rules/attack-situation-rules.mjs';
import { ONE_HANDED } from '../../../utils/gear/wield-mode.mjs';
import { registerWorkbenchKind } from '../kinds.mjs';
import { PLAIN_SHAPE } from '../shapes/plain.mjs';

/** The example set whose weapons "Start from one like it" lists first (`src/content/specs/examples/sets.mjs`). */
const STARTING_POINT_SET = 'weapon-bench';

/** The path the describer writes the weapon's damage line at: a weapon with none of its own is given the Skill's damage line here. */
const DAMAGE_PATH = 'system.baseDamage';

registerWorkbenchKind({
  createType: 'weapon',
  /** The weapon's name in another window's redirect line (a weapon is a gear item, so no Item type names it). */
  typeLabel: 'COG.Workbench.TypeLabelWeapon',
  /** The setup and builder kind the mode switch hands the draft to. */
  setupKind: 'weapon',
  /** The weapon Workbench is always offered; a per-type row returns its own live flag here while it is tested. */
  available: () => true,
  groups: ['elements', 'shape', 'sockets', 'onHit', 'conditions', 'fields'],
  /** A weapon no shape draws is the plain staff. */
  fallbackShape: PLAIN_SHAPE,
  /** What the draft says that changes the drawing: a longer grip, a longer reach, a heavier head. */
  drawOptions(system) {
    const tags = Array.isArray(system?.tags) ? system.tags : [];
    const wield = typeof system?.wieldMode === 'string' && system.wieldMode ? system.wieldMode : ONE_HANDED;
    return {
      twoHanded: wield !== ONE_HANDED,
      reach: REACH_TAGS.some((tag) => tags.includes(tag)),
      // Any dice override, however it was set, draws the heavier head.
      heavy: Boolean(String(system?.baseDamage?.dice ?? '').trim())
    };
  },
  /** The weapon type's name ("Axe"): the label of the first `weapon.*` tag. */
  nameNoun(system, tagLabel) {
    const typeTag = (Array.isArray(system?.tags) ? system.tags : []).find((tag) => typeof tag === 'string' && tag.startsWith('weapon.'));
    return typeTag ? tagLabel(typeTag) : '';
  },
  /** What the weapon's Skill rolls, shown as the damage line when the weapon has none of its own. */
  lines(context, text) {
    const skillDamage = (context.readout ?? []).find((line) => line.text)?.text ?? '';
    if (!skillDamage) return [];
    return [{ text: text('COG.Workbench.Sentences.SkillDamage', { text: skillDamage }), badge: 'DAMAGE', kind: 'damage', rowPath: DAMAGE_PATH }];
  },
  startFrom: {
    library: 'items',
    options: { activeCategory: 'weapons', listFirstSet: STARTING_POINT_SET },
    accepts: (data) => data?.type === 'gear' && data.system?.isWeapon === true
  }
});
