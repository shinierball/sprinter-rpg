/**
 * What a generator's trigger rows give for one event (10.99 D3.2). Pure: the engine turns a game moment into a plain event
 * and asks each armed generator here; nothing is written. The kinds (`round`, `kill`, `manual`, ...) live in
 * `row-kinds/generator-trigger.mjs`.
 */
import { applyRowKind, getRowKind, kindOf, warnRowKindOnce } from '../row-kinds.mjs';

/**
 * @typedef {object} GeneratorEvent
 * @property {string} kind `round`, `death`, `manual`, ...
 * @property {string} scene scene id
 * @property {number} [round]
 * @property {string} [combatId]
 * @property {{ uuid: string, tags: string[], spawnOf?: string, at?: { x: number, y: number } }} [victim]
 * @property {string} [regionKey]
 * @property {number} [worldTime]
 * @property {string} [by] user id
 */

/**
 * The spawns each trigger row asks for on `event`, and their sum. A row of an unregistered kind and a kind
 * without a `generatorFire` handler give nothing.
 * @param {object[]} rows `system.generator.triggers`
 * @param {GeneratorEvent} event
 * @param {{ generatorUuid: string, key?: string, scene: string, at: { x: number, y: number }, pixelsPerFoot: number, round?: number, firstRound?: number }} ctx
 * @returns {{ fires: { rowId: string, count: number, reason: string }[], total: number }}
 */
export function generatorFireCounts(rows, event, ctx) {
  const acc = { fires: [] };
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || typeof row !== 'object') continue;
    const id = kindOf('generatorTriggers', row);
    const def = getRowKind('generatorTriggers', id);
    if (!def) {
      warnRowKindOnce('generatorTriggers', id, 'unknown');
      continue;
    }
    applyRowKind('generatorTriggers', def, 'generatorFire', acc, row, { ...ctx, event });
  }
  return { fires: acc.fires, total: acc.fires.reduce((sum, fire) => sum + fire.count, 0) };
}
