/**
 * src/data/workbench/kinds/weapon.mjs
 * The weapon's kind: the particulars the Workbench window had inline while weapons were its only type.
 */
import { weaponDrawOptions, weaponLines } from '../weapon-draw.mjs';
import { registerWorkbenchKind } from '../kinds.mjs';
import { PLAIN_SHAPE } from '../shapes/plain.mjs';

/** The example set whose weapons "Start from one like it" lists first (`src/content/specs/examples/sets.mjs`). */
const STARTING_POINT_SET = 'weapon-bench';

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
  drawOptions: weaponDrawOptions,
  /** The weapon type's name ("Axe"): the label of the first `weapon.*` tag. */
  nameNoun(system, tagLabel) {
    const typeTag = (Array.isArray(system?.tags) ? system.tags : []).find((tag) => typeof tag === 'string' && tag.startsWith('weapon.'));
    return typeTag ? tagLabel(typeTag) : '';
  },
  lines: weaponLines,
  startFrom: {
    library: 'items',
    options: { activeCategory: 'weapons', listFirstSet: STARTING_POINT_SET },
    accepts: (data) => data?.type === 'gear' && data.system?.isWeapon === true
  }
});
