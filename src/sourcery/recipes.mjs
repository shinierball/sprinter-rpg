/**
 * src/sourcery/recipes.mjs
 * Load the committed recipes (`src/content/sourcery/<book>.anchors.json`, `<book>.tables.json`) through their defensive
 * readers. The fetch function is injected: the app passes a Foundry-route fetch, tests read the files.
 */
import { SYSTEM_PATH } from '../constants.mjs';
import { readAnchorsFile } from './anchors.mjs';
import { readTablesFile } from './table-recipes.mjs';
import { readHubsFile } from './hub-recipes.mjs';
import { readMapsFile } from './maps/recipe.mjs';
import { readSheetsFile } from './sheet-cells.mjs';
import { BOOKS } from './canon.mjs';

/** The recipe folder as Foundry serves it. */
export const RECIPE_DIR = `${SYSTEM_PATH}/src/content/sourcery`;

/**
 * @param {(path: string) => Promise<object|null>} fetchJson resolves a system-relative path to parsed JSON, or null when missing
 * @param {{ characters?: boolean }} [options] `characters: true` loads only the books marked `characters` in `BOOKS` (10.96l: an anchors
 *   file for the canon characters only, no tables file); the default loads every other book
 * @returns {Promise<{ recipes: Record<string, { entries: object[], tables: object|null }>, problems: string[] }>}
 *   a book without a readable anchors file is absent from `recipes`; a missing tables file is `tables: null`
 */
export async function loadRecipes(fetchJson, { characters = false } = {}) {
  const recipes = {};
  const problems = [];
  for (const { id } of BOOKS.filter((book) => book.anchors !== false && !!book.characters === characters)) {
    const safe = async (file) => {
      try { return await fetchJson(`${RECIPE_DIR}/${file}`); } catch (err) { problems.push(`${file}: ${err?.message ?? err}`); return null; }
    };
    const anchors = await safe(`${id}.anchors.json`);
    if (!anchors) continue;
    const read = readAnchorsFile(anchors);
    problems.push(...read.problems.map(p => `${id}: ${p}`));
    const tablesRaw = characters ? null : await safe(`${id}.tables.json`);
    const tables = tablesRaw ? readTablesFile(tablesRaw) : null;
    if (tables) problems.push(...tables.problems.map(p => `${id}: ${p}`));
    recipes[id] = { entries: read.entries, tables };
  }
  return { recipes, problems };
}

/**
 * The books' hub recipes (`<book>.hubs.json`), fetched only for a book marked `hubs: true` in `BOOKS`, so an import asks the
 * server for no file that does not ship.
 * @param {(path: string) => Promise<object|null>} fetchJson as for `loadRecipes`
 * @returns {Promise<{ hubs: Record<string, { book: string, hubs: object[], problems: string[] }>, problems: string[] }>}
 */
export async function loadHubRecipes(fetchJson) {
  const hubs = {};
  const problems = [];
  for (const { id } of BOOKS.filter((book) => book.hubs)) {
    let raw = null;
    try { raw = await fetchJson(`${RECIPE_DIR}/${id}.hubs.json`); } catch (err) { problems.push(`${id}.hubs.json: ${err?.message ?? err}`); }
    if (!raw) continue;
    const read = readHubsFile(raw);
    problems.push(...read.problems.map(p => `${id}: ${p}`));
    hubs[id] = read;
  }
  return { hubs, problems };
}

/**
 * The books' map recipes (`<book>.maps.json`, 10.94), fetched only for a book marked `maps: true` in `BOOKS`. A file the
 * server does not have (`fetchJson` resolves null) is skipped without a problem, as a missing hubs file is.
 * @param {(path: string) => Promise<object|null>} fetchJson as for `loadRecipes`
 * @returns {Promise<{ maps: Record<string, { book: string, maps: object[], problems: string[] }>, problems: string[] }>}
 */
export async function loadMapRecipes(fetchJson) {
  const maps = {};
  const problems = [];
  for (const { id } of BOOKS.filter((book) => book.maps)) {
    let raw = null;
    try { raw = await fetchJson(`${RECIPE_DIR}/${id}.maps.json`); } catch (err) { problems.push(`${id}.maps.json: ${err?.message ?? err}`); }
    if (!raw) continue;
    const read = readMapsFile(raw);
    problems.push(...read.problems.map(p => `${id}: ${p}`));
    maps[id] = read;
  }
  return { maps, problems };
}

/**
 * The books' sheet recipes (`<book>.sheets.json`, 10.96), fetched only for a book marked `sheets: true` in `BOOKS`. A file the
 * server does not have (`fetchJson` resolves null) is skipped without a problem.
 * @param {(path: string) => Promise<object|null>} fetchJson as for `loadRecipes`
 * @returns {Promise<{ sheets: Record<string, { book: string, templates: object, sheets: object[], problems: string[] }>, problems: string[] }>}
 */
export async function loadSheetRecipes(fetchJson) {
  const sheets = {};
  const problems = [];
  for (const { id } of BOOKS.filter((book) => book.sheets)) {
    let raw = null;
    try { raw = await fetchJson(`${RECIPE_DIR}/${id}.sheets.json`); } catch (err) { problems.push(`${id}.sheets.json: ${err?.message ?? err}`); }
    if (!raw) continue;
    const read = readSheetsFile(raw);
    problems.push(...read.problems.map(p => `${id}: ${p}`));
    sheets[id] = read;
  }
  return { sheets, problems };
}
