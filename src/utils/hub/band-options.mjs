/**
 * src/utils/hub/band-options.mjs
 * The four Table 49 bands as select options for a party (10.95 D4a.3), and the band a chat card's run reads off its select
 * (D4a). Shared by the run dialog (`src/apps/hub/fight-dialog.mjs`) and the chat card's render step, so chat reads the labels
 * without importing `apps`.
 */
import { ADVERSARY_BAND_IDS, adversaryPower } from '../../data/rules/adversary-power.mjs';
import { localiseKey } from '../lang-text.mjs';
import { referenceBandOf } from './scenario-scale.mjs';

/**
 * @param {number} partySize
 * @param {string} selected a band id; an unknown id selects none
 * @param {(key: string, data?: object) => string} [t]
 * @returns {Array<{ value: string, label: string, count: number, selected: boolean }>} Table 49 order; label "{band} ({mobs})"
 */
export function bandOptions(partySize, selected, t = localiseKey) {
  const mobs = (count) => t(count === 1 ? 'COG.CombatSim.Result.MobCountOne' : 'COG.CombatSim.Result.MobCount', { count });
  const counts = adversaryPower({ partySize })?.rows ?? [];
  return ADVERSARY_BAND_IDS.map((id) => {
    const count = counts.find((r) => r.id === id)?.count ?? 0;
    return { value: id, label: t('COG.Hub.Fight.BandOption', { band: t(`COG.CombatSim.Band.${id}`), mobs: mobs(count) }), count, selected: id === selected };
  });
}

/**
 * The band a chat card's run uses (Principle 4).
 * @param {unknown} raw the select's value; blank when the card has no select
 * @param {object|null} scenario the hub `scenarios[]` row
 * @returns {{ band: string, known: boolean }} a known id as itself; anything else the reference band, `known` false only when a non-blank value was not a band id
 */
export function cardRunBand(raw, scenario) {
  if (typeof raw === 'string' && ADVERSARY_BAND_IDS.includes(raw)) return { band: raw, known: true };
  const blank = raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '');
  return { band: referenceBandOf(scenario), known: blank };
}
