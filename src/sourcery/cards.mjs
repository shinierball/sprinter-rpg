/**
 * src/sourcery/cards.mjs
 * Tilted cards: text a book sets turned by a few degrees as a whole (a pop-up card printed askew). Pure. (17.14, design D9.3)
 *
 * `runs.mjs` skips every rotated item, so a page's runs never hold a card. A card is read here instead, as its own layer: the
 * content-order sequence of rotated items that share one small angle, turned back by that angle and grouped by the same
 * `buildRuns` as the page. The indexer keeps the cards beside the page's runs (`rec.cards`), never inside them, so nothing a
 * page's runs feed (styles, vocabulary, blocks) sees a card.
 */
import { buildRuns } from './runs.mjs';

/** The largest angle (degrees, either way) a card is set at. Text turned further (a side tab at 90°) is not a card. */
const MAX_CARD_TILT_DEG = 20;
/** Two items whose angles differ by more than this (degrees) belong to different cards. */
const CARD_ANGLE_SLACK_DEG = 0.5;

const RAD = Math.PI / 180;

const tiltOf = it => (it.rotated && typeof it.tilt === 'number' && Number.isFinite(it.tilt) ? it.tilt : null);
const isCardTilt = t => t !== null && t !== 0 && Math.abs(t) <= MAX_CARD_TILT_DEG * RAD;

/**
 * An item turned back by its card's angle about the page origin, so the card's lines lie level. The adapter reads a rotated
 * item's size as the matrix's vertical scale (size times the cosine), so the size is divided by the cosine again.
 */
function level(it, tilt) {
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  return {
    ...it,
    x: it.x * cos + it.y * sin,
    y: -it.x * sin + it.y * cos,
    size: Math.round((it.size / cos) * 100) / 100,
    rotated: false
  };
}

/**
 * The cards of a page's items, in content order: `[{ tilt, runs }]`, `tilt` in radians, `runs` from `buildRuns` over the card's
 * items turned level. An unrotated item or an item at another angle ends a card; blank items do not.
 */
export function buildCards(textItems) {
  const groups = [];
  let cur = null;
  for (const it of Array.isArray(textItems) ? textItems : []) {
    const tilt = tiltOf(it);
    if (!isCardTilt(tilt)) {
      if (String(it?.str ?? '').trim()) cur = null;
      continue;
    }
    if (!cur || Math.abs(cur.tilt - tilt) > CARD_ANGLE_SLACK_DEG * RAD) {
      cur = { tilt, items: [] };
      groups.push(cur);
    }
    cur.items.push(it);
  }
  return groups.map(g => ({ tilt: g.tilt, runs: buildRuns(g.items.map(it => level(it, g.tilt))) })).filter(c => c.runs.length);
}
