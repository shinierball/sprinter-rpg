/**
 * Tag prices (pure): the optional `price` block of a tag definition says what carrying the tag adds to an item's worth.
 *
 *   price: { level?: number, buildPoints?: number, key?: string, category?: string, on: Array<'item'|'debuff'> }
 *
 * `level` is a bonus level; `buildPoints` is a class-builder tier cost (core pp. 159-160) read at `buildPointLevel` bonus
 * levels a Build Point; `key` names an Item prices key whose number replaces `level` (a GM can change it); `category` is
 * the crafting category (default `other`); `on` says where the tag counts: on an `item`, or on a `debuff` it is part of.
 * The core tags' numbers sit in `tag-catalog.mjs`; a module's tag brings its own through `registerTag`.
 */
import { COG_BENEFIT_TIERS } from './point-build-tiers.mjs';
import { buildPointLevel } from './value-rules.mjs';

/** Where a priced tag counts. */
const TAG_PRICE_TARGETS = Object.freeze(['item', 'debuff']);

const finite = (value) => typeof value === 'number' && Number.isFinite(value);

/**
 * A tag price block in its clean shape, or null when it is not a usable one (no `on` target, or neither a finite `level`
 * nor a finite `buildPoints`).
 * @param {*} raw
 * @returns {{ on: string[], level?: number, buildPoints?: number, key?: string, category?: string }|null}
 */
export function cleanTagPrice(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const on = Array.isArray(raw.on) ? [...new Set(raw.on.filter((target) => TAG_PRICE_TARGETS.includes(target)))] : [];
  if (!on.length || (!finite(raw.level) && !finite(raw.buildPoints))) return null;
  const { category, key } = raw;
  const word = (value) => (typeof value === 'string' ? value.trim() : '');
  return {
    on,
    ...(finite(raw.level) ? { level: raw.level } : {}),
    ...(finite(raw.buildPoints) ? { buildPoints: raw.buildPoints } : {}),
    ...(word(key) ? { key: word(key) } : {}),
    ...(word(category) ? { category: word(category) } : {})
  };
}

/**
 * The price block of a core tag that counts on an item: a bonus level, or a Build Point tier of the class builder's menu.
 * @param {{ level?: number, tier?: keyof typeof COG_BENEFIT_TIERS, key?: string }} spec
 */
export function itemPrice({ level, tier, key } = {}) {
  return {
    on: ['item'],
    ...(tier ? { buildPoints: COG_BENEFIT_TIERS[tier].cost } : { level }),
    ...(key ? { key } : {})
  };
}

/** The price block of a core tag that counts on a debuff it is part of, as a bonus level. */
export function debuffPrice(level) {
  return { on: ['debuff'], level };
}

/**
 * What a price block is worth on a target: its bonus level, crafting category, or null when the block does not count there.
 * @param {object|null|undefined} price a tag definition's `price`
 * @param {'item'|'debuff'} target
 * @param {Record<string, number>} prices the item prices (`proposedPrices`)
 * @returns {{ level: number, category: string }|null}
 */
export function tagPrice(price, target, prices) {
  const block = cleanTagPrice(price);
  if (!block || !block.on.includes(target)) return null;
  const level = block.key && finite(prices?.[block.key]) ? prices[block.key]
    : finite(block.level) ? block.level : buildPointLevel(block.buildPoints, prices);
  const { category } = block;
  return { level, category: category ?? 'other' };
}
