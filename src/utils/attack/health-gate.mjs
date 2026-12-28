/**
 * The Health gate of an attack: an attack marked usable only at or below a share of its bearer's Health Bar. Used above
 * that share it asks a Rule Break and never blocks (Directive 2). The share is a whole percent of the bar, compared as
 * `hp.value / hp.max <= percent / 100` (the test the `resource.health_N` tags use).
 */
import { confirmRuleBreak } from '../rule-break.mjs';
import { langText } from '../lang-text.mjs';

/** The percent scale of a Health gate (a whole percent of the Health Bar). */
export const HEALTH_GATE_SCALE = 100;

const TEXT = Object.freeze({
  'COG.HealthGate.Title': 'Too Healthy For This Attack',
  'COG.HealthGate.Message': '{name} is at {current}% of its Health Bar; {attack} is usable at {percent}% or less. Use it anyway as a Rule Break?',
  'COG.HealthGate.Badge': 'Above {n}%'
});

/** The words of the gate, from `lang/en.json` (this table is the fallback for a run with no catalogue). */
export const healthGateText = langText(TEXT);

/** The cleared gate (no gate, or the gate holds). */
const HEALTH_GATE_CLEAR = Object.freeze({ proceed: true, ruleBreak: false, flags: Object.freeze({}) });

/**
 * The attack's gate, a whole percent 1-100, or null when it has none (any other stored value reads as none).
 * @param {object|null} item an attack item (its `system` is read)
 * @returns {number|null}
 */
export function healthGateOf(item) {
  const raw = item?.system?.usableAtHealthPercent;
  if (typeof raw !== 'number' && typeof raw !== 'string') return null;
  if (typeof raw === 'string' && raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= HEALTH_GATE_SCALE ? n : null;
}

/**
 * Whether a bearer with this Health may use an attack gated at `percent`: no gate, or no Health to measure, always may.
 * @param {{ value?: number, max?: number }|null|undefined} hp
 * @param {number|null} percent
 * @returns {boolean}
 */
export function healthGateHolds(hp, percent) {
  if (percent === null || percent === undefined) return true;
  const max = Number(hp?.max);
  if (!(max > 0)) return true;
  return Number(hp?.value) / max <= percent / HEALTH_GATE_SCALE;
}

/**
 * The Rule Break gate of a Health-gated attack used early (never a block).
 * @param {Actor} actor the attacker
 * @param {object} item the attack item
 * @param {{ options?: object }} [params] the attack's options (`ruleBreak`, `interactive`)
 * @returns {Promise<{ proceed: boolean, ruleBreak: boolean, flags: object }>}
 */
export async function gateAttackHealth(actor, item, { options = {} } = {}) {
  const percent = healthGateOf(item);
  const hp = actor?.system?.attributes?.hp;
  if (percent === null || healthGateHolds(hp, percent)) return HEALTH_GATE_CLEAR;
  const current = Math.floor((HEALTH_GATE_SCALE * Number(hp.value)) / Number(hp.max));
  const message = healthGateText('COG.HealthGate.Message', {
    name: actor.name || 'The attacker', current, attack: item.name || 'the attack', percent
  });
  const verdict = await confirmRuleBreak({ title: healthGateText('COG.HealthGate.Title'), message, reason: message, options });
  if (!verdict.confirmed) return { proceed: false, ruleBreak: false, flags: {} };
  return { proceed: true, ruleBreak: true, flags: { ruleBreak: true } };
}
