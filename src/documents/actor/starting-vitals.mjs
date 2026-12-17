/**
 * Full Health and Mana for a new actor. The schema's own starting numbers (40 Health, 10 Mana) fit one set of Stats only,
 * so a creation that names no value gets its maximum: 10 x Con Mod Health, Intelligence Mana. Pure.
 */
import { getCOGStatModifier } from './actor-constants.mjs';

/** Health Bars of a character. */
const CHARACTER_HEALTH_BARS = 10;

/** A Stat's score from the creation data, else from the document's own (the schema's start). */
const scoreOf = (key, data, system) => data?.abilities?.[key]?.unenhanced ?? data?.abilities?.[key]?.value
  ?? system?.abilities?.[key]?.unenhanced ?? system?.abilities?.[key]?.value;

/**
 * @param {object} [data] the creation data's `system`: a value it names is kept
 * @param {object} [system] the new document's `system`, for Stats the data does not name
 * @returns {{ hp?: {value: number, max: number, pct: number}, mana?: {value: number, max: number, pct: number} }} only what must be filled
 */
export function startingVitals(data, system) {
  const full = (max) => ({ value: max, max, pct: 100 });
  const con = scoreOf('con', data, system);
  const int = scoreOf('int', data, system);
  return {
    ...(con !== undefined && data?.attributes?.hp?.value === undefined ? { hp: full(CHARACTER_HEALTH_BARS * getCOGStatModifier(con)) } : {}),
    ...(int !== undefined && data?.attributes?.mana?.value === undefined ? { mana: full(Number(int) || 0) } : {})
  };
}
