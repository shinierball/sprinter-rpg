/**
 * The area facet of item worth: what the spaces an area covers are worth. An item with a damage outcome prices its area inside
 * that outcome, as an explosive (core p. 226); any other gear item with an area prices it as its attack shape, a lasting part
 * scaled by the `lastingAreaShare` price. The level comes from the footprint (`areaFootprint`) through the book's Blast scale
 * (`areaLevel`), so equal footprints cost the same whatever the shape.
 */
import { registerValueFacet } from './value-facets.mjs';
import { resolveAreaGeometry, areaFootprint } from '../area/area-geometry.mjs';
import { areaLevel, splashedAreaLevel } from '../../data/rules/value-rules.mjs';

/** The rank an area is priced at: Rank-break area bonuses are priced with the Rank breaks, not here. */
const PRICED_RANK = 0;

/**
 * Whether an outcome deals damage as the worth reads it: a damage outcome, or a spell outcome that names no spell.
 * @param {object} outcome
 * @returns {boolean}
 */
export function isDamageOutcome(outcome) {
  const type = String(outcome?.type ?? '').trim().toLowerCase();
  return type === 'damage' || (type === 'spell' && !String(outcome?.spellIdentifier ?? '').trim());
}

/**
 * The bonus level of an item's area at Rank 0, with the geometry it came from. A Splash alone (no radius) still counts as an area.
 * @param {object} data plain item data `{ system }`
 * @returns {{ level: number, spaces: number, geometry: object }|null} null when the item has no area
 */
export function areaWorth(data) {
  const area = data?.system?.area;
  if (!area || typeof area !== 'object') return null;
  const sized = area.hasArea ? data : { ...data, system: { ...data.system, area: { ...area, hasArea: Number(area.splash) > 0 } } };
  const geometry = resolveAreaGeometry(sized, { rank: PRICED_RANK });
  if (!geometry) return null;
  const spaces = areaFootprint(geometry);
  const level = geometry.splash > 0 ? splashedAreaLevel(spaces, areaFootprint(geometry, { grow: geometry.splash })) : areaLevel(spaces);
  return { level, spaces, geometry };
}

const feetText = (geometry) => `${geometry.size === 'length' ? geometry.length : geometry.distance} ft`;
const spacesText = (spaces) => `${Math.round(spaces * 10) / 10}`;

registerValueFacet({
  id: 'shape',
  order: 44,
  appraise(data, ctx) {
    if (data?.type !== 'gear' || data.system?.area?.hasArea !== true) return null;
    const outcomes = Array.isArray(data.system.outcomes) ? data.system.outcomes : [];
    if (outcomes.some(isDamageOutcome)) return null;
    const worth = areaWorth(data);
    if (!worth) return null;
    const level = worth.level * ctx.prices.lastingAreaShare;
    if (!(level > 0)) return null;
    const label = `${worth.geometry.shape} ${feetText(worth.geometry)} (${spacesText(worth.spaces)} spaces)`;
    return [{ source: 'area', label, bonusLevel: level, category: 'other', use: 'lasting', uses: 1 }];
  }
});
