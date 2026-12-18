/**
 * src/data/workbench/parts/stat-radius.mjs
 * A Stat added to a radius ("15 + Int"): the holder's Mod or score in it, written to `radiusPlus` of the draft's area, or of its
 * aura when the aura is on and the area is not. It is listed under the sentence that says the size. A line has no radius, so
 * there the part says it changes nothing (nothing is refused).
 */
import { isAuraSwitchedOn } from '../../../utils/area/aura-config.mjs';
import { offersAreaTemplate, isAreaTagSet } from '../../../utils/tag/tag-mechanics.mjs';
import { hasStatSize, STAT_SIZE_FORMS } from '../../../utils/skill/stat-size.mjs';
import { STAT_KEYS } from '../../../utils/ui/field-options.mjs';
import { resolveAreaShape } from '../../tag-definitions.mjs';
import { registerWorkbenchPart } from '../registry.mjs';
import { clearStatSize } from '../stat-radius-fields.mjs';

/** The Stat a new part adds when the draft names none of its own: most printed sizes add Int. */
const START_STAT = 'int';

/** Where the part is found: a place under the sentence of the block's size (the area's line, the aura's radius line). */
const PLACES = Object.freeze({ area: 'system.area.radiusPlus', aura: 'system.aura.radius' });

const hasAreaOn = (system) => system?.area?.hasArea === true || offersAreaTemplate(system, system?.tags) || isAreaTagSet(system?.tags);
const hasAuraOn = (system) => isAuraSwitchedOn({ system });
const blockAt = (place) => (String(place).startsWith('system.aura.') ? 'aura' : 'area');

/** The block a new Stat goes on: the area when it is on and adds none yet, else the aura when that is on, else the area. */
function blockFor(system) {
  if (hasAuraOn(system) && (!hasAreaOn(system) || hasStatSize(system?.area?.radiusPlus))) return 'aura';
  return 'area';
}

registerWorkbenchPart({
  id: 'stat-radius',
  group: 'shape',
  createTypes: ['weapon', 'gear', 'spell', 'skill', 'attack'],
  labelKey: 'COG.Workbench.Part.StatRadius.Label',
  hintKey: 'COG.Workbench.Part.StatRadius.Hint',
  slot: 'ring',
  blanks: ['stat', 'statForm'],
  // Both blanks are fields of `radiusPlus`, which the aura's place is not a prefix of.
  blankValue: (system, place, key) => {
    const plus = system?.[blockAt(place)]?.radiusPlus;
    if (key === 'stat') return plus?.stat ?? '';
    if (key === 'statForm') return plus?.form ?? STAT_SIZE_FORMS.MOD;
    return undefined;
  },
  setBlank: (system, place, key, to) => {
    const at = `system.${blockAt(place)}.radiusPlus`;
    if (key === 'stat') return { [`${at}.stat`]: to };
    if (key === 'statForm') return { [`${at}.form`]: to };
    return undefined;
  },
  add: (system) => {
    const at = `system.${blockFor(system)}.radiusPlus`;
    const own = String(system?.stat ?? '');
    return { [`${at}.stat`]: STAT_KEYS.includes(own) ? own : START_STAT, [`${at}.form`]: STAT_SIZE_FORMS.MOD };
  },
  addNote: (system) => {
    if (blockFor(system) === 'aura') return '';
    if (!hasAreaOn(system)) return 'COG.Workbench.Part.StatRadius.NoArea';
    return resolveAreaShape(system?.area?.shape).def.size === 'length' ? 'COG.Workbench.Part.StatRadius.NoRadius' : '';
  },
  find: (system) => Object.keys(PLACES).filter((block) => hasStatSize(system?.[block]?.radiusPlus)).map((block) => ({ path: PLACES[block] })),
  remove: (system, place) => clearStatSize(blockAt(place))
});
