/**
 * The Combat Simulator's results as the templates read them (8.10): the band tiles, the rates, the per-combatant table, the
 * "Not simulated" rows and the sample log, all precomputed here (Principle 5). Pure: it takes a `SimReport` and names.
 */
import { langText, localiseKey } from '../../utils/lang-text.mjs';
import { SIM_SIDES } from '../../utils/combat-sim/sim-shape.mjs';

const TEXT = Object.freeze({
  'COG.CombatSim.Window.Rate.win': 'Party wins',
  'COG.CombatSim.Window.Rate.tpk': 'Total party kill',
  'COG.CombatSim.Window.Rate.draw': 'Draw',
  'COG.CombatSim.Window.Rate.dying': 'A crawler Dying',
  'COG.CombatSim.Window.Rate.death': 'Crawler death',
  'COG.CombatSim.Window.Rate.slots': 'Slots lost per crawler',
  'COG.CombatSim.Window.Rate.healing': 'Healing used',
  'COG.CombatSim.Window.Measured': 'Measured',
  'COG.CombatSim.Window.Table49': 'Table 49',
  'COG.CombatSim.Window.Rounds': 'Rounds {median} ({p10} to {p90}; {min} to {max})',
  'COG.CombatSim.Window.RunsLine': '{runs} runs, seed {seed}, {preset}',
  'COG.CombatSim.Window.NoLog': 'No sample fight.',
  'COG.CombatSim.Window.Round': 'Round {round}'
});
const text = langText(TEXT);

const percent = (rate) => `${Math.round((Number(rate) || 0) * 1000) / 10}%`;
const oneDecimal = (n) => String(Math.round((Number(n) || 0) * 10) / 10);
const bandLabel = (band) => localiseKey(band ? `COG.CombatSim.Band.${band}` : 'COG.CombatSim.Result.NoBand');
const mobsLabel = (count) => localiseKey(`COG.CombatSim.Result.${count === 1 ? 'MobCountOne' : 'MobCount'}`, { count });

/**
 * @param {object|null} report a `SimReport` (`runSimulations`)
 * @param {{ actors: Array<{ id: string, name: string, side: string, type: string }>, presetLabel?: string }} context the fight's combatants
 */
export function resultsView(report, { actors = [], presetLabel = '' } = {}) {
  if (!report) return null;
  const names = new Map(actors.map((a) => [a.id, a.name]));
  const p = report.party;
  const crawlerTable = report.table49.crawlers;
  const tile = (key, value, extra = {}) => ({ key, label: text(`COG.CombatSim.Window.Rate.${key}`), value, ...extra });
  const rates = [
    tile('win', percent(p.winRate)), tile('tpk', percent(p.tpkRate), { bad: p.tpkRate > 0 }),
    ...(p.drawRate > 0 ? [tile('draw', percent(p.drawRate))] : []),
    tile('dying', percent(p.anyDyingRate), { bad: p.anyDyingRate > 0 }), tile('death', percent(p.anyDeathRate), { bad: p.anyDeathRate > 0 }),
    tile('slots', oneDecimal(p.meanSlotsLostPerCrawler)), tile('healing', percent(p.healingRate))
  ];
  const combatants = actors.filter((a) => report.perActor[a.id]).map((a) => {
    const s = report.perActor[a.id];
    const mob = a.side === SIM_SIDES.mobs;
    return {
      id: a.id, name: a.name, isMob: mob, dying: mob ? '' : percent(s.dyingRate), death: percent(s.deathRate), slots: oneDecimal(s.meanSlotsLost),
      mana: oneDecimal(s.meanManaSpent), potions: oneDecimal(s.meanPotions), injuries: `${oneDecimal(s.meanInjuries.minor)} / ${oneDecimal(s.meanInjuries.major)}`
    };
  });
  const notSimulated = report.notSimulated.map((n) => ({ entry: n.entry, label: localiseKey(n.label), detail: n.detail, who: n.actorIds.map((id) => names.get(id) ?? id).join(', ') }));
  let round = null;
  const log = (report.sample?.log ?? []).map((e) => {
    const header = e.round !== round ? text('COG.CombatSim.Window.Round', { round: e.round }) : '';
    round = e.round;
    return { header, note: e.note, action: e.action, dice: e.d20 === null ? '' : `d20 ${e.d20}${e.total === null ? '' : ` = ${e.total}`}${e.dc === null ? '' : ` vs ${e.dc}`}` };
  });
  return {
    runsLine: text('COG.CombatSim.Window.RunsLine', { runs: report.runs, seed: report.seed, preset: presetLabel }),
    band: { label: text('COG.CombatSim.Window.Measured'), value: bandLabel(report.measuredBand), id: report.measuredBand ?? 'none', reading: report.reading },
    table49: { label: text('COG.CombatSim.Window.Table49'), value: `${bandLabel(crawlerTable?.band)} (${mobsLabel(crawlerTable?.mobCount ?? 0)})`, id: crawlerTable?.band ?? 'none' },
    rates, combatants,
    rounds: text('COG.CombatSim.Window.Rounds', report.rounds),
    notSimulated, hasNotSimulated: notSimulated.length > 0,
    log, hasLog: log.length > 0
  };
}
