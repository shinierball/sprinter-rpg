/**
 * src/data/builders/item-builder-pages.mjs
 * The advanced item builder's page lists, keyed by payload type (the `createType` of a setup kind: a document type, or
 * the `weapon` pseudo-type `buildPayload` accepts). A page is data, `{ id, icon, parts, labelKey, hintKey }`: `parts` are
 * the window's part ids, all rendered every time with only the active page's shown. Pure: no Foundry, no window.
 *
 * A type with no registered list gets the generic one: Basics (`header`, `tags`), Details (the sheet's body part for
 * the type plus `interrupt` and `light`), Effects (`modifiers`) and Review; a type with no body part has no Details page.
 * The weapon list is registered here from `WEAPON_BUILDER_STEPS`, with the window's part ids added.
 */
import { WEAPON_BUILDER_STEPS, startWeaponDraft } from './weapon-spec.mjs';
import { payloadDocumentType } from './item-payload.mjs';
import { lootTypeOfCreateType } from './loot-create-types.mjs';
import { ITEM_TYPE_PART } from '../item-type-parts.mjs';

export const pageOf = (id, icon, parts, group = 'ItemBuilder.Page') => Object.freeze({
  id,
  icon,
  parts: Object.freeze([...parts]),
  labelKey: `COG.${group}.${id}.Label`,
  hintKey: `COG.${group}.${id}.Hint`
});

/**
 * The generic page list for a type: its body part (or none) fills Details.
 * @param {string|null} bodyPart
 * @returns {object[]}
 */
function genericPages(bodyPart) {
  return [
    pageOf('basics', 'fa-pen', ['header', 'tags']),
    ...(bodyPart ? [pageOf('details', 'fa-list', [bodyPart, 'interrupt', 'light'])] : []),
    pageOf('effects', 'fa-wand-magic-sparkles', ['modifiers']),
    pageOf('review', 'fa-clipboard-check', ['review'])
  ];
}

/** The weapon's pages: the weapon builder's own steps with the window's part ids, and More before Review. */
const WEAPON_PARTS = Object.freeze({
  basics: ['wbBasics', 'tags'],
  skills: ['wbSkills'],
  type: ['wbType'],
  damage: ['wbDamage'],
  extras: ['wbExtras'],
  review: ['review']
});
const WEAPON_PAGES = Object.freeze([
  ...WEAPON_BUILDER_STEPS.filter((step) => step.id !== 'review').map((step) => pageOf(step.id, step.icon, WEAPON_PARTS[step.id], 'WeaponBuilder.Step')),
  pageOf('more', 'fa-ellipsis', ['wbMore']),
  ...WEAPON_BUILDER_STEPS.filter((step) => step.id === 'review').map((step) => pageOf(step.id, step.icon, WEAPON_PARTS[step.id], 'WeaponBuilder.Step'))
]);

/** Registered lists by payload type. */
const registry = new Map([['weapon', WEAPON_PAGES]]);

/**
 * Register the page list for a payload type; a later call for the same type replaces it.
 * @param {string} type
 * @param {Array<{ id: string, icon?: string, parts: string[], labelKey?: string, hintKey?: string }>} pages
 */
export function registerBuilderPages(type, pages) {
  if (typeof type !== 'string' || !type || !Array.isArray(pages) || !pages.length) return;
  registry.set(type, Object.freeze(pages.map((page) => Object.freeze({ ...page, parts: Object.freeze([...(page.parts ?? [])]) }))));
}

/**
 * The pages for a payload type: its registered list, else the generic list filled with the type's body part.
 * @param {string} type document type or `weapon`
 * @returns {object[]} fresh array of page objects
 */
export function builderPagesFor(type) {
  const registered = registry.get(type);
  if (registered) return [...registered];
  return genericPages(ITEM_TYPE_PART[payloadDocumentType(type)] ?? null);
}

/**
 * A new draft spec for a payload type: the weapon's own starting draft, or the seed with its type and a copy of its
 * `system` (a loot create type's own `lootType` filled in when the seed has none).
 * @param {string} type
 * @param {object} [seed]
 * @returns {object}
 */
export function startItemDraft(type, seed = {}) {
  if (type === 'weapon') return startWeaponDraft(seed);
  const system = { ...(seed?.system ?? {}) };
  // A loot create type starts with its own `lootType`, so the strip's type select shows the window's type before anything is typed.
  const pseudoLootType = lootTypeOfCreateType(type);
  if (pseudoLootType !== null && !String(system.lootType ?? '').trim()) system.lootType = pseudoLootType;
  return { ...seed, type: payloadDocumentType(type), system };
}
