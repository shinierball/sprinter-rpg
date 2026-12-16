/**
 * src/utils/item-check/rules/blueprint.mjs
 * What a blueprint, or each recipe of a recipe book, would trip over when someone tries to craft it (10.79): nothing to
 * craft, a step naming no Skill, two steps adding the same property (core p. 223), two Amazing Success triggers (p. 224).
 * The rule asks `planCraft` for a plan with no crafter and reads it; it works nothing out a second time.
 */
import { registerItemRule, finding } from '../registry.mjs';
import { planCraft } from '../../crafting/crafting-engine.mjs';
import { isEmptyQuery } from '../../crafting/craft-materials.mjs';
import { recipeAsBlueprint, recipeKeyOf } from '../../crafting/recipe-book.mjs';

const text = (v) => (typeof v === 'string' ? v.trim() : '');

/** A blueprint finding for one fault; a fault about several steps reads its plural string (`<code>-many`). */
function faultFinding(group, f, path, extra = {}) {
  const found = finding(`${group}.${f.what}`, f.severity, path, { ...f.data, ...extra });
  return f.many ? { ...found, messageKey: `${found.messageKey}-many` } : found;
}

/**
 * @param {object} view an item-shaped blueprint (an item's data, or `recipeAsBlueprint(null, entry)`)
 * @returns {Array<{ what: string, severity: 'broken'|'warning', data: object, many?: boolean }>}
 */
function craftFaults(view) {
  const plan = planCraft({ blueprint: view, crawler: {}, quantity: 1 });
  if (!plan.steps.length) return [{ what: 'nothing-to-craft', severity: 'broken', data: {} }];
  const faults = [];
  const bare = plan.steps.map((s, i) => (isEmptyQuery(s.skillQuery) ? i + 1 : 0)).filter(Boolean);
  if (bare.length) {
    // An item-mode blueprint that names its output may get its Skills from a vehicle upgrade kind, which only the output shows.
    const bp = view?.system?.blueprint ?? {};
    const unsure = bp.mode === 'item' && Boolean(text(bp.output?.uuid) || text(bp.output?.identifier));
    faults.push({ what: unsure ? 'no-skill-unless-upgrade' : 'no-skill', severity: unsure ? 'warning' : 'broken', data: { steps: bare.join(', ') }, many: bare.length > 1 });
  }
  const same = plan.warnings.find((w) => w.code === 'sameProperty');
  if (same) faults.push({ what: 'same-property', severity: 'warning', data: { list: (same.clashes ?? []).join(', ') } });
  if (plan.warnings.some((w) => w.code === 'secondAsTrigger')) faults.push({ what: 'second-as-trigger', severity: 'warning', data: {} });
  return faults;
}

registerItemRule('blueprint', (item) => craftFaults(item).map((f) => faultFinding('blueprintItem', f, 'system.blueprint')));

registerItemRule('recipeBook', (item) => {
  const recipes = Array.isArray(item.system?.book?.recipes) ? item.system.book.recipes : [];
  return recipes.flatMap((entry, i) => craftFaults(recipeAsBlueprint(null, entry)).map((f) => (
    faultFinding('recipeBookItem', f, `system.book.recipes[${i}].blueprint`, { recipe: text(entry?.name) || recipeKeyOf(entry, i) })
  )));
});
