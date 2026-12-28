/**
 * src/utils/hub/scenario-scale.mjs
 * What a fight scenario would put on the scene at a chosen Table 49 difficulty (10.95 D3). The scenario's own band is the
 * reference; the chosen band moves every band group the same number of rows (clamped at Weak and Overwhelming) and scales a pinned
 * count by chosen percent over reference percent, rounded up, after any dice are rolled. A group is "as written" when it is marked
 * `fixed`, is an entry (a People, Boss, Items or Traps row), or its actor is a boss, a mob generator or a crawler (read from structured data:
 * `actorKinds`, never a name). Pure but for the rng.
 */
import { fillChallenge } from '../../documents/combat/sim/mob-pool.mjs';
import { ADVERSARY_BAND_IDS, DEFAULT_ADVERSARY_BAND, bandPercent, shiftBand } from '../../data/rules/adversary-power.mjs';
import { localiseKey } from '../lang-text.mjs';
import { foundryRng } from '../rng.mjs';
import { countOf } from './scenario-plan.mjs';
import { entryRowOf, parseScenarioEntry } from './scenario-entry.mjs';
import { hubTrapKey } from './trap-key.mjs';

/** The side a People row's token takes when neither the group nor the dialog says (D5.1 a): a bystander. */
const NPC_ENTRY_SIDE = 'neutral';
const DEFAULT_SIDE = 'hostile';
const FIGHT_PLAN = 'COG.Hub.Fight.Plan';
/** `actorKinds` values that never scale. */
const AS_WRITTEN_KINDS = Object.freeze(['boss', 'generator', 'character']);

/** A plan warning's `kind`: the group is left out ('skipped'), is placed but held at a band's edge ('held'), or is placed and carries a note ('note'). */
export const WARN_SKIPPED = 'skipped';
const WARN_HELD = 'held';
export const WARN_NOTE = 'note';

const isBand = (id) => ADVERSARY_BAND_IDS.includes(id);

/**
 * @param {object|null} scenario a hub `scenarios[]` row
 * @returns {string} the scenario's band when it is one of Table 49's, else the default
 */
export function referenceBandOf(scenario) {
  return isBand(scenario?.band) ? scenario.band : DEFAULT_ADVERSARY_BAND;
}

/**
 * @param {object} scenario a hub `scenarios[]` row
 * @param {{
 *   system: object, hub: string, partySize: number, band?: string,
 *   roster?: Array<{ uuid: string, missing?: boolean }>,
 *   actorKinds?: Map<string, 'mob'|'boss'|'generator'|'character'>,
 *   rng?: object, rollCount?: (formula: string) => number
 * }} context `system` is the hub page's `system`; `hub` the hub's tag; `band` the chosen band (unknown or missing = the scenario's own);
 *   `actorKinds` by uuid, a uuid not in it is a mob; `rollCount` replaces the dice for a pinned count
 * @returns {{ band: string, referenceBand: string, groups: object[], warnings: Array<{ kind: 'skipped'|'held'|'note', group: number, text: string }> }}
 *   a group is `{ id, side, zone, kind: 'actors'|'trap'|'item', members: [{ uuid, count }], scale: { mode: 'band'|'count'|'asWritten', from?, to?, clamped? }, entry: { list, id }|null, label, trapKey? }`
 */
export function planScaledScenario(scenario, { system, hub = '', partySize, band, roster = [], actorKinds = new Map(), rng = foundryRng(), rollCount } = {}) {
  const roll = typeof rollCount === 'function' ? (text) => Math.max(1, Math.floor(Number(rollCount(text))) || 1) : (text) => countOf(text, rng);
  const pool = roster.filter((entry) => entry?.uuid && !entry.missing);
  const reference = referenceBandOf(scenario);
  const chosen = isBand(band) ? band : reference;
  const steps = ADVERSARY_BAND_IDS.indexOf(chosen) - ADVERSARY_BAND_IDS.indexOf(reference);
  const groups = [];
  const warnings = [];
  // A warning names its group by place ("Group 3"), the number the GM counts in the dialog; `kind` says whether the group was left out
  const warn = (kind, key, position, data = {}) => warnings.push({
    kind, group: position, text: localiseKey(`${FIGHT_PLAN}.${key}`, { ...data, group: localiseKey('COG.Hub.Fight.Group', { n: position }) })
  });
  const groupRows = Array.isArray(scenario?.groups) ? scenario.groups : [];

  groupRows.forEach((row, index) => {
    const position = index + 1;
    const id = String(row?.id ?? `g${index + 1}`);
    const zone = String(row?.zone ?? '').trim();
    const uuid = String(row?.uuid ?? '').trim();
    const ownSide = String(row?.side ?? '');
    const scenarioSide = String(scenario?.side || DEFAULT_SIDE);
    const asWritten = { mode: 'asWritten' };

    const entryText = String(row?.entry ?? '').trim();
    if (entryText) {
      const parsed = parseScenarioEntry(entryText);
      const entryRow = parsed ? entryRowOf(system, entryText) : null;
      if (!entryRow) { warn(WARN_SKIPPED, 'UnknownEntry', position, { entry: entryText }); return; }
      const rowUuid = String(entryRow.uuid ?? '').trim();
      const name = String(entryRow.name ?? '');
      if (!rowUuid) { warn(WARN_SKIPPED, 'ListedOnly', position, { name }); return; }
      const kind = parsed.list === 'traps' ? 'trap' : parsed.list === 'items' ? 'item' : 'actors';
      const side = ownSide || (parsed.list === 'npcs' ? NPC_ENTRY_SIDE : scenarioSide);
      const out = { id, side, zone, kind, members: [{ uuid: rowUuid, count: 1 }], scale: asWritten, entry: parsed, label: name };
      if (kind === 'trap') out.trapKey = hubTrapKey(hub, parsed.id);
      groups.push(out);
      return;
    }

    if (!row?.roster && !uuid) { warn(WARN_SKIPPED, 'NoActor', position); return; }
    const side = ownSide || scenarioSide;
    const exempt = row.fixed === true || AS_WRITTEN_KINDS.includes(actorKinds.get(uuid));
    const ownBand = String(row.band ?? '').trim();

    // A pinned group with a count and no roster is a count group: its band is ignored, as in the old planner
    const countText = String(row.count ?? '').trim();
    if (!row.roster && !(countText === '' && ownBand)) {
      const n = roll(String(row.count ?? ''));
      if (exempt) { groups.push({ id, side, zone, kind: 'actors', members: [{ uuid, count: n }], scale: asWritten, entry: null, label: '' }); return; }
      const scaled = Math.max(1, Math.ceil((n * bandPercent(chosen)) / bandPercent(reference)));
      groups.push({ id, side, zone, kind: 'actors', members: [{ uuid, count: scaled }], scale: { mode: 'count', from: reference, to: chosen }, entry: null, label: '' });
      return;
    }

    // A band group: the roster draw, or a pinned kind with a band and no count
    if (ownBand && !isBand(ownBand)) { warn(WARN_SKIPPED, 'UnknownBand', position, { band: ownBand }); return; }
    const from = ownBand || reference;
    let to = exempt ? from : chosen;
    let clamped = false;
    if (!exempt && ownBand) {
      const shifted = shiftBand(ownBand, steps);
      to = shifted.id;
      clamped = shifted.clamped;
      if (clamped) warn(WARN_HELD, 'Clamped', position, { to });
    }
    const draw = row.roster ? { pool } : { kinds: [uuid], pool: [] };
    const { counts } = fillChallenge({ partySize, band: to, rng, ...draw });
    const members = Object.entries(counts).map(([mob, count]) => ({ uuid: mob, count }));
    if (!members.length) warn(WARN_SKIPPED, 'NoRoster', position, { band: to, size: partySize, pool: pool.length });
    groups.push({ id, side, zone, kind: 'actors', members, scale: { mode: 'band', from, to, clamped }, entry: null, label: '' });
  });
  return { band: chosen, referenceBand: reference, groups, warnings };
}
