/**
 * The AI Imbalance window's context (pure): the stage options in rank order with `selected` and each stage's one-line
 * effect, every label built here (Principle 5). Nothing here is escaped; the template escapes it.
 */
import { IMBALANCE_DRIFT, currentImbalance } from './imbalance-setting.mjs';
import { imbalanceEffectLine, imbalanceStageLabel } from './stage-text.mjs';
import { imbalanceStagesInOrder } from './stages.mjs';
import { langText } from '../lang-text.mjs';

const windowText = langText({
  'COG.Imbalance.Window.Title': 'AI Imbalance',
  'COG.Imbalance.Window.StageLabel': 'Stage',
  'COG.Imbalance.Window.Current': 'Now: {effect}',
  'COG.Imbalance.Window.DriftLabel': 'Drift',
  'COG.Imbalance.Window.DriftHint': 'Per floor: the dial moves one stage up each time the party goes down a floor.',
  'COG.Imbalance.Drift.off': 'Off',
  'COG.Imbalance.Drift.per-floor': 'Per floor',
  'COG.Imbalance.Window.StreamHead': 'Mob Stream',
  'COG.Imbalance.Window.StreamRunning': 'A Mob Stream is running: {name}, {alive} on the field.',
  'COG.Imbalance.Window.StreamNone': 'No Mob Stream is running.',
  'COG.Imbalance.Window.StreamStop': 'Stop',
  'COG.Imbalance.Window.StreamStart': 'Start Mob Stream'
});

/** The stream block: a line for each running stream with its Stop, and the Start button. */
function streamBlock(streams) {
  return {
    head: windowText('COG.Imbalance.Window.StreamHead'),
    rows: streams.map((s) => ({ id: s.id, line: windowText('COG.Imbalance.Window.StreamRunning', { name: s.name, alive: s.alive }) })),
    none: streams.length ? '' : windowText('COG.Imbalance.Window.StreamNone'),
    stopLabel: windowText('COG.Imbalance.Window.StreamStop'),
    startLabel: windowText('COG.Imbalance.Window.StreamStart')
  };
}

/**
 * What the window draws.
 * @param {{ stage: { id: string }, drift?: string }} [imbalance] the dial (default the current one)
 * @param {{ streams?: Array<{ id: string, name: string, alive: number }> }} [running] the Mob Streams running on the scene
 * @returns {{ title: string, stageLabel: string, stages: { id: string, label: string, effect: string, selected: boolean }[], effect: string, current: string, driftLabel: string, driftHint: string, drifts: { id: string, label: string, selected: boolean }[],
 *   stream: { head: string, rows: { id: string, line: string }[], none: string, stopLabel: string, startLabel: string } }}
 */
export function imbalanceWindowContext(imbalance = currentImbalance(), { streams = [] } = {}) {
  const stages = imbalanceStagesInOrder().map((s) => ({
    id: s.id,
    label: imbalanceStageLabel(s),
    effect: imbalanceEffectLine(s),
    selected: s.id === imbalance.stage.id
  }));
  const effect = stages.find((s) => s.selected)?.effect ?? '';
  return {
    title: windowText('COG.Imbalance.Window.Title'),
    stageLabel: windowText('COG.Imbalance.Window.StageLabel'),
    stages,
    effect,
    current: windowText('COG.Imbalance.Window.Current', { effect }),
    driftLabel: windowText('COG.Imbalance.Window.DriftLabel'),
    driftHint: windowText('COG.Imbalance.Window.DriftHint'),
    drifts: Object.values(IMBALANCE_DRIFT).map((id) => ({
      id,
      label: windowText(`COG.Imbalance.Drift.${id}`),
      selected: id === (imbalance.drift ?? IMBALANCE_DRIFT.off)
    })),
    stream: streamBlock(streams)
  };
}
