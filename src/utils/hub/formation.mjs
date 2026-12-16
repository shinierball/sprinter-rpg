/**
 * src/utils/hub/formation.mjs
 * Where a fight's tokens stand when the GM clicks one point (10.78e, D9): the footprints are laid on snapped grid cells,
 * spiralling out from the anchor's cell, in the order given, no two overlapping. Pure; knows only cells and pixels.
 */

/** The cells of the square ring at `radius` around (0, 0), clockwise from the top-left corner. */
function ringOffsets(radius) {
  if (radius === 0) return [{ dx: 0, dy: 0 }];
  const out = [];
  for (let dx = -radius; dx < radius; dx += 1) out.push({ dx, dy: -radius });
  for (let dy = -radius; dy < radius; dy += 1) out.push({ dx: radius, dy });
  for (let dx = radius; dx > -radius; dx -= 1) out.push({ dx, dy: radius });
  for (let dy = radius; dy > -radius; dy -= 1) out.push({ dx: -radius, dy });
  return out;
}

/**
 * @param {{ x: number, y: number }} anchor a point on the scene, in pixels
 * @param {number[]} sizes each token's width in grid squares (a footprint is a square of that many cells)
 * @param {number} gridSize the scene's grid size in pixels (`canvas.grid.size`)
 * @param {Array<{ x: number, y: number, size: number }>} [blocked] footprints already standing there (top-left pixel, width in squares) that the new ones must not overlap
 * @returns {Array<{ x: number, y: number }>} the top-left pixel of each token, a multiple of the grid size, in the order of `sizes`
 */
export function formationPoints(anchor, sizes, gridSize, blocked = []) {
  const grid = Number(gridSize);
  if (!(grid > 0)) return [];
  const home = { col: Math.floor((Number(anchor?.x) || 0) / grid), row: Math.floor((Number(anchor?.y) || 0) / grid) };
  const widths = (Array.isArray(sizes) ? sizes : []).map((s) => Math.max(1, Math.ceil(Number(s) || 1)));
  const taken = new Set();
  for (const b of Array.isArray(blocked) ? blocked : []) {
    const n = Math.max(1, Math.ceil(Number(b?.size) || 1));
    for (let c = 0; c < n; c += 1) for (let r = 0; r < n; r += 1) taken.add(`${Math.floor(Number(b.x) / grid) + c},${Math.floor(Number(b.y) / grid) + r}`);
  }
  const free = (col, row, n) => {
    for (let c = 0; c < n; c += 1) for (let r = 0; r < n; r += 1) if (taken.has(`${col + c},${row + r}`)) return false;
    return true;
  };
  const reach = widths.reduce((sum, n) => sum + n * n, 0) + taken.size + Math.max(0, ...widths) + 1;
  return widths.map((n) => {
    for (let radius = 0; radius <= reach * 2; radius += 1) {
      for (const { dx, dy } of ringOffsets(radius)) {
        const col = home.col + dx;
        const row = home.row + dy;
        if (!free(col, row, n)) continue;
        for (let c = 0; c < n; c += 1) for (let r = 0; r < n; r += 1) taken.add(`${col + c},${row + r}`);
        return { x: col * grid, y: row * grid };
      }
    }
    return { x: home.col * grid, y: home.row * grid };
  });
}
