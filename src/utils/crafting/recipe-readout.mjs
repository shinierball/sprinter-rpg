/**
 * What a recipe costs by its own rules, on a floor: the creator's chips and plan lines. Pure: it asks `planCraft` for a plan
 * with no crafter, no table and no materials on hand, and keeps only what the recipe itself decides.
 */
import { planCraft, sizeJunk } from './crafting-engine.mjs';
import { recipeAsBlueprint, recipeDisciplines } from './recipe-book.mjs';

/**
 * @param {object} entry a recipe entry (or a blueprint draft's `toObject()` read as one through `recipeEntryFromBlueprint`)
 * @param {{ floor: number, bookDiscipline?: string }} options
 * @returns {{ base: { junk: number, sizeJunk: number, extraJunk: number, hours: number, dc: number, dcSet: boolean } | null,
 *             steps: Array<{ kind: 'mundane'|'enchant', label: string, dc: number, hours: number }>,
 *             process: string, totalHours: number, disciplines: string[], empty: boolean }}
 */
export function recipeReadout(entry, { floor, bookDiscipline = '' }) {
  const plan = planCraft({ blueprint: recipeAsBlueprint(null, entry), floor, crawler: {}, quantity: 1 });
  const steps = plan.steps.map(({ kind, label, dc, hours }) => ({ kind, label, dc, hours }));
  const baseStep = plan.steps.find((step) => step.kind === 'mundane');
  const blueprint = entry?.blueprint ?? {};
  let base = null;
  if (baseStep) {
    const fromSize = sizeJunk(blueprint.size);
    const dc = blueprint.dc;
    base = {
      junk: baseStep.junkBase,
      sizeJunk: fromSize,
      extraJunk: baseStep.junkBase - fromSize,
      hours: baseStep.hours,
      dc: baseStep.dc,
      dcSet: dc !== null && dc !== undefined && dc !== '' && Number.isFinite(Number(dc))
    };
  }
  return {
    base,
    steps,
    process: plan.process,
    totalHours: plan.totalHours,
    disciplines: recipeDisciplines(entry, bookDiscipline),
    empty: steps.length === 0
  };
}
