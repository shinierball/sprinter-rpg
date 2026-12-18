/**
 * src/data/workbench/parts/attack-shape.mjs
 * The attack shape: burst, cone or line. The weapon's own attack covers an area (`area.hasArea`, `area.shape` and its size), a
 * flamethrower's cone. It is the attack's shape only: a persistent aura around the wielder is the separate `system.aura`
 * (the aura part), which this part never writes. Drawn past the tip.
 */
import { isAreaTagSet, offersAreaTemplate } from '../../../utils/tag/tag-mechanics.mjs';
import { clearStatSize } from '../stat-radius-fields.mjs';
import { registerWorkbenchPart } from '../registry.mjs';

/** The size a new shape starts with, in feet; the part's blank edits it. */
const START_RADIUS_FEET = 15;
const START_LINE_LENGTH_FEET = 30;

/** The shapes: the `shape.<id>` the area reads, the size field it is measured by, its start, and the mark that draws it. */
const SHAPES = Object.freeze([
  { id: 'burst', sizeKey: 'radius', start: START_RADIUS_FEET, mark: 'blast' },
  { id: 'cone', sizeKey: 'radius', start: START_RADIUS_FEET, mark: 'fan' },
  { id: 'line', sizeKey: 'lineLength', start: START_LINE_LENGTH_FEET, mark: 'bar' }
]);

/** The tag an area shape carries (`shape.cone`): it makes a weapon an area attack with no flag and no size. */
const shapeTag = (id) => `shape.${id}`;

/** The area-flagged tags a draft carries (the game reads these to call an attack an area attack). */
const areaTagsOf = (system) => (Array.isArray(system?.tags) ? system.tags : []).filter((tag) => isAreaTagSet([tag]));

/** Whether the game calls the draft an area attack: the same two tests `isAreaAttack` makes (the flag or a sized area, or an area tag). */
const isAreaDraft = (system) => offersAreaTemplate(system, system?.tags) || isAreaTagSet(system?.tags);

/** The shape a draft's area has: the shape tag it carries, else the one its area block names. */
function shapeOf(system) {
  const tags = Array.isArray(system?.tags) ? system.tags : [];
  return SHAPES.find((shape) => tags.includes(shapeTag(shape.id)))?.id ?? system?.area?.shape;
}

const Label = (id) => id[0].toUpperCase() + id.slice(1);

for (const shape of SHAPES) {
  registerWorkbenchPart({
    id: `attack-shape.${shape.id}`,
    group: 'shape',
    createTypes: ['weapon', 'spell', 'skill', 'attack'],
    labelKey: `COG.Workbench.Part.AttackShape.${Label(shape.id)}.Label`,
    hintKey: `COG.Workbench.Part.AttackShape.${Label(shape.id)}.Hint`,
    slot: 'tip',
    mark: { kind: shape.mark, colour: 'neutral' },
    blanks: [shape.sizeKey],
    // A weapon's area attack hits whoever stands in it, so the filter starts at enemies (the schema's default is allies).
    add: () => ({
      'system.area.hasArea': true,
      'system.area.shape': shape.id,
      [`system.area.${shape.sizeKey}`]: shape.start,
      'system.area.targetFilter': 'enemies'
    }),
    // An area attack however it arrived (the flag, a sized area with an area tag, or an area tag alone), under its shape.
    find: (system) => (isAreaDraft(system) && shapeOf(system) === shape.id ? [{ path: 'system.area' }] : []),
    // The flag and the sizes go, and so do the draft's own area tags: any of them alone keeps the weapon an area attack.
    remove: (system) => ({
      'system.area.hasArea': false,
      'system.area.radius': 0,
      'system.area.lineLength': 0,
      ...clearStatSize('area'),
      ...(areaTagsOf(system).length ? { 'system.tags': (system.tags ?? []).filter((tag) => !areaTagsOf(system).includes(tag)) } : {})
    })
  });
}
