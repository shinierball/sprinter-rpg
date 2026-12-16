/**
 * src/utils/hub/scenario-plan.mjs
 * What a fight scenario would put on the scene (10.78e, D9): per group, the actors and how many of each. A pinned group names
 * one actor and a count (a number or dice); a roster group draws from the hub's mob roster by Table 49 band for the party's
 * size. Reads neither `quarter` nor `stage`: where tokens land is the scene, the anchor and the zones. Pure but for the rng.
 */
import { fillChallenge } from '../../documents/combat/sim/mob-pool.mjs';
import { parseDiceSum, rollDiceSum, foundryRng } from '../rng.mjs';

/** Rule: the whole number a count text stands for (`3`, `1d4+1`), at least 1; a blank or unreadable text is 1. */
function countOf(text, rng) {
  const parsed = parseDiceSum(text);
  if (!parsed) return 1;
  return Math.max(1, Math.floor(rollDiceSum(rng, parsed)));
}

/**
 * @param {object} scenario a hub `scenarios[]` row
 * @param {{ partySize: number, roster?: Array<{ uuid: string, missing?: boolean }>, rng?: { die: Function }, rollCount?: (formula: string) => number }} context
 *   `roster` is the hub's mob pool (`hubMobs`); `rollCount` replaces the dice for a pinned count
 * @returns {{ groups: Array<{ id: string, side: string, zone: string, members: Array<{ uuid: string, count: number }> }>, warnings: string[] }}
 *   a group's `side` is its own, else the scenario's, else `hostile`
 */
export function planScenario(scenario, { partySize, roster = [], rng = foundryRng(), rollCount } = {}) {
  const roll = typeof rollCount === 'function' ? (text) => Math.max(1, Math.floor(Number(rollCount(text))) || 1) : (text) => countOf(text, rng);
  const pool = roster.filter((entry) => entry?.uuid && !entry.missing);
  const groups = [];
  const warnings = [];
  const groupRows = Array.isArray(scenario?.groups) ? scenario.groups : [];
  groupRows.forEach((row, index) => {
    const id = String(row?.id ?? `g${index + 1}`);
    const side = String(row?.side || scenario?.side || 'hostile');
    const zone = String(row?.zone ?? '').trim();
    const uuid = String(row?.uuid ?? '').trim();
    if (!row?.roster && !uuid) { warnings.push(`group ${id}: no actor and no roster draw; skipped`); return; }
    if (!row?.roster) { groups.push({ id, side, zone, members: [{ uuid, count: roll(String(row.count ?? '')) }] }); return; }
    const { counts } = fillChallenge({ partySize, band: String(row.band ?? ''), pool, rng });
    const members = Object.entries(counts).map(([mob, count]) => ({ uuid: mob, count }));
    if (!members.length) warnings.push(`group ${id}: the roster draw found no mobs (band "${row.band ?? ''}", party of ${partySize}, ${pool.length} in the roster)`);
    groups.push({ id, side, zone, members });
  });
  return { groups, warnings };
}
