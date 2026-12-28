/**
 * The viewer gauge's placement: it rides core's right column, left of the sidebar, and on a narrow window that column
 * runs under the centred hotbar. Pure geometry: how far the gauge must be raised to clear the things it must not cover.
 */

/** CSS px kept between the raised gauge and what it clears. */
const GAUGE_CLEARANCE_PX = 8;

/** A rectangle with real extent; a hidden or unrendered element measures as zero and is nothing to avoid. */
function hasArea(rect) {
  return Boolean(rect) && rect.right > rect.left && rect.bottom > rect.top;
}

/**
 * Pure. The pixels to raise the gauge so none of the avoided rectangles are covered. A rectangle counts when the gauge
 * overlaps it horizontally (with the clearance on the side) and, at the current raise, vertically; the gauge is then
 * lifted until its bottom edge is a clearance above that rectangle's top. A gauge that cannot clear without leaving the
 * top of the viewport stays at the highest raise that keeps it on screen.
 * @param {{ gauge: object, avoid: object[], gap?: number }} input rects are `{ left, top, right, bottom }` at zero raise
 * @returns {number} raise in px, 0 or more
 */
export function gaugeRaise({ gauge, avoid, gap = GAUGE_CLEARANCE_PX }) {
  if (!hasArea(gauge)) return 0;
  const targets = (avoid ?? []).filter(hasArea);
  const ceiling = Math.max(0, gauge.top);
  let raise = 0;
  for (let pass = 0; pass <= targets.length; pass += 1) {
    const before = raise;
    for (const rect of targets) {
      const horizontal = gauge.left < rect.right + gap && gauge.right > rect.left - gap;
      const vertical = gauge.top - raise < rect.bottom && gauge.bottom - raise > rect.top;
      if (horizontal && vertical) raise = Math.max(raise, gauge.bottom - rect.top + gap);
    }
    if (raise === before) break;
  }
  return Math.min(raise, ceiling);
}
