/**
 * src/data/item-setup/essentials.mjs
 * The item setup modal's questions, one registered kind each (`kinds/`): what to ask (`fields`, plain data the window
 * renders) and how the answers become a spec (`toSpec(answers, resolver)`). Pure: no Foundry global, no DOM; the window
 * (`COGItemSetupApp`) holds the answers, the kinds hold the rules. The spec goes to `createFromSpec`, which builds it, checks
 * it and asks "Create anyway?" when something is broken. Importing this module loads every kind.
 *
 * A kind nobody registered (a module's own item type) asks the name and a description (13.4b); Foundry drops `system.description` when that type's schema has no such field.
 */
import './kinds/index.mjs';
import { registeredSetupKinds, setupKindDef, SETUP_KIND_GROUPS } from './registry.mjs';
import { NAME_FIELD, DESCRIPTION_FIELD, nameSpec, descriptionSpec, descriptionAnswer, prose } from './answers.mjs';

/** The group and icon of a kind nobody registered (a module's own Item type). */
const OTHER_GROUP = SETUP_KIND_GROUPS.at(-1);
const OTHER_ICON = 'fa-puzzle-piece';

/**
 * The questions for a kind: its `createType` (what `createFromSpec` builds), `fields`, `start()` for the first answers
 * and `toSpec(answers, resolver)`. A kind with a studio returns its def (`{ studio }`, no fields); an unregistered kind asks the name and a description.
 * @param {string} kind
 * @returns {{ studio: string }|{ createType: string, fields: ReadonlyArray<object>, start: Function, toSpec: Function }}
 */
export function essentialsFor(kind) {
  const def = setupKindDef(kind);
  if (def) return def;
  return { createType: kind, group: OTHER_GROUP, icon: OTHER_ICON, fields: [NAME_FIELD, DESCRIPTION_FIELD], start: (seed) => ({ name: prose(seed?.name), description: descriptionAnswer(seed?.system?.description) }), toSpec: (answers) => ({ ...nameSpec(answers), ...(descriptionSpec(answers).description ? { system: descriptionSpec(answers) } : {}) }) };
}

/**
 * The grouped picker's list: every group that has a kind to show, in order, each with its kinds in order.
 * @param {{ actor?: object|null, types?: string[], only?: string[]|null }} [context] `actor`: the actor the item will be made on (a kind's
 *   `listed` reads it); `types`: the world's Item document types, so one no registered kind covers is listed under `other`;
 *   `only`: kind ids: the groups hold just those kinds (a library's New on a filter of several) and `types` is not read
 * @returns {Array<{ id: string, kinds: Array<{ id: string, icon: string }> }>}
 */
export function setupKindGroups({ actor = null, types = [], only = null } = {}) {
  const kinds = registeredSetupKinds();
  if (only) return groupKinds(kinds.filter((kind) => only.includes(kind.id)));
  const covered = new Set(kinds.flatMap((kind) => [kind.id, kind.createType, kind.studio].filter(Boolean)));
  const listed = kinds.filter((kind) => !kind.listed || kind.listed({ actor }));
  const extra = types.filter((type) => !covered.has(type)).map((type) => ({ id: type, icon: OTHER_ICON, group: OTHER_GROUP }));
  return groupKinds([...listed, ...extra]);
}

/** The kinds sorted into their groups, in group order; a group with no kind is left out. */
function groupKinds(kinds) {
  return SETUP_KIND_GROUPS
    .map((id) => ({ id, kinds: kinds.filter((kind) => kind.group === id).map(({ id: kindId, icon }) => ({ id: kindId, icon })) }))
    .filter((group) => group.kinds.length);
}

/**
 * The ids of the registered kinds that name `library` (the window that lists what they make), in picker order.
 * @param {string} library `items`, `spells`, `skills`, `buffs`, `achievements`, `deities` or `patrons`
 * @returns {string[]}
 */
export function setupKindsOfLibrary(library) {
  return registeredSetupKinds().filter((kind) => kind.library === library).map((kind) => kind.id);
}

/**
 * What of a seed made for one kind another kind may keep: the folder. A name, icon or `system` made for gear is gear's, so a
 * weapon picked after Back starts from the weapon kind's own seed.
 * @param {object} [seed]
 * @returns {object}
 */
export function neutralSeed(seed) {
  return seed?.folder === undefined ? {} : { folder: seed.folder };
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
