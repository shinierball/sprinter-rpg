/**
 * src/data/item-setup/essentials.mjs
 * The item setup modal's questions, one registered kind each (`kinds/`): what to ask (`fields`, plain data the window
 * renders) and how the answers become a spec (`toSpec(answers, resolver)`). Pure: no Foundry globals, no DOM; the window
 * (`COGItemSetupApp`) holds the answers, the kinds hold the rules. The spec goes to `createFromSpec`, which builds it, checks
 * it and asks "Create anyway?" when something is broken. Importing this module loads every kind.
 *
 * A kind nobody registered (a module's own item type) asks the name and a description (13.4b); Foundry drops `system.description` when that type's schema has no such field.
 */
import './kinds/index.mjs';
import { registeredSetupKinds, setupKindDef } from './registry.mjs';
import { NAME_FIELD, DESCRIPTION_FIELD, nameSpec, descriptionSpec } from './answers.mjs';

/**
 * The questions for a kind: its `createType` (what `createFromSpec` builds), `fields`, `start()` for the first answers
 * and `toSpec(answers, resolver)`. A kind with a studio returns its def (`{ studio }`, no fields); an unregistered kind asks the name and a description.
 * @param {string} kind
 * @returns {{ studio: string }|{ createType: string, fields: ReadonlyArray<object>, start: Function, toSpec: Function }}
 */
export function essentialsFor(kind) {
  const def = setupKindDef(kind);
  if (def) return def;
  return { createType: kind, fields: [NAME_FIELD, DESCRIPTION_FIELD], start: () => ({ name: '', description: '' }), toSpec: (answers) => ({ ...nameSpec(answers), ...(descriptionSpec(answers).description ? { system: descriptionSpec(answers) } : {}) }) };
}

/**
 * The kinds the type picker offers, in order: `[{ id, icon }]` (a kind with `picker: false` is opened only by a link, or
 * listed when `include` names it); their words are `COG.ItemSetup.Kind.<id>.Label` and `.Hint`.
 * @param {{ include?: string[] }} [options] `include`: ids of `picker: false` kinds to list too
 */
export function setupKinds({ include = [] } = {}) {
  return registeredSetupKinds().filter((kind) => kind.picker !== false || include.includes(kind.id)).map(({ id, icon }) => ({ id, icon }));
}

/**
 * The seed a kind's Workbench starts from: the kind's own `seed` with the caller's laid over it (the caller's keys win).
 * @param {string} kind
 * @param {object} [seed] the caller's seed (a folder, starting values)
 * @returns {object}
 */
export function kindSeed(kind, seed = {}) {
  const own = setupKindDef(kind)?.seed;
  if (!own) return seed;
  return { ...own, ...seed, system: { ...(own.system ?? {}), ...(seed.system ?? {}) } };
}

/** Whether one `when` condition `{ field, in }` holds for `answers`, given the ids already shown. */
const conditionHolds = (condition, answers, shown) => shown.has(condition?.field) && (condition.in ?? []).includes(answers?.[condition.field]);

/**
 * The fields to show for the current answers. A field with no `when` always shows; `when` is one condition
 * `{ field, in: [...] }` or an array of them that must all hold. A condition on a field that is itself hidden fails.
 * @param {{ fields?: ReadonlyArray<object> }} essentials
 * @param {object} answers
 * @returns {object[]}
 */
export function visibleFields(essentials, answers) {
  const shown = new Set();
  const out = [];
  for (const field of essentials?.fields ?? []) {
    const when = field.when ? [].concat(field.when) : [];
    if (when.every((condition) => conditionHolds(condition, answers, shown))) {
      shown.add(field.id);
      out.push(field);
    }
  }
  return out;
}
