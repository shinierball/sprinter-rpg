/**
 * src/chat/generator-card.mjs
 * The GM-only summary a mob generator posts when it spawns (10.99 D4.4): what appeared, why, what a cap refused and the two
 * buttons ("Remove these" and, over a cap, "Spawn the other N anyway"). Pure: the model in, HTML out. Every value goes through
 * `escapeAttr` (rail 14); the card is whispered to the GMs by its poster, never shown to a player.
 */
import { escapeAttr } from '../utils/escape-attr.mjs';
import { localiseKey } from '../utils/lang-text.mjs';
import { ruleBreakBadgeHtml } from '../utils/rule-break-visibility.mjs';
import { damageCardButtonHtml } from '../utils/damage/plain-damage-card.mjs';

/** The chat actions of the card's two buttons (handlers in chat/actions/generator-spawn.mjs, table in chat/actions/index.mjs). */
const GENERATOR_REMOVE_ACTION = 'crawlerGeneratorRemoveSpawn';
const GENERATOR_SPAWN_OVER_ACTION = 'crawlerGeneratorSpawnOver';
/** The chat actions of an `ask` card's two buttons. */
const GENERATOR_SPAWN_ASK_ACTION = 'crawlerGeneratorSpawnAsk';
const GENERATOR_SKIP_ASK_ACTION = 'crawlerGeneratorSkipAsk';

/**
 * @typedef {object} GeneratorCardModel
 * @property {string} generator the generator token's uuid ('' for a token-less source)
 * @property {string} name the generator's name, or the spawned mob's for a token-less source
 * @property {string} scene scene id
 * @property {string[]} names what appeared (an actor name per token)
 * @property {string[]} tokenIds the created token ids
 * @property {string} reason a machine id (`round:4`, `death`, `manual`) or free text from a caller
 * @property {number} over what the caps refused
 * @property {string[]} capReasons `maxAlive` and/or `budget`
 * @property {boolean} ruleBreak the spawn went past a cap as a Rule Break
 * @property {string} arrival the step label when the spawn joined a running combat, else ''
 * @property {number} [missing] how many could not be made because the source mob (or a table result) is gone or is not an Actor; a card stored without it reads as 0
 * @property {boolean} [removed] "Remove these" was pressed
 * @property {boolean} [topped] "Spawn the other N" was pressed
 * @property {'pending'|'skipped'} [ask] an `ask` card nothing has spawned from yet: `pending` shows Spawn / Skip, `skipped` shows neither
 * @property {number} [want] on an `ask` card, how many the generator's rows asked for
 * @property {number} [allowed] on an `ask` card, how many its caps allow now
 */

/** The line a trigger's machine reason reads as; an id this card does not know is shown as typed. */
function reasonText(reason) {
  const text = String(reason ?? '').trim();
  if (!text) return '';
  const [kind, value = ''] = text.split(':');
  if (kind === 'round') return localiseKey('COG.MobGenerator.Reason.round', { round: value });
  if (kind === 'death' || kind === 'manual' || kind === 'enter') return localiseKey(`COG.MobGenerator.Reason.${kind}`);
  return text;
}

/**
 * The card of a generator in `ask` mode: what it would spawn and why, the caps, and Spawn / Skip (and, over a cap, Spawn all as a Rule Break).
 * @param {GeneratorCardModel} model
 * @returns {string} chat HTML
 */
export function generatorAskHtml(model) {
  const lines = [];
  const names = model.names.join(', ');
  lines.push(`<strong>${escapeAttr(localiseKey('COG.MobGenerator.Ask.Head', { name: model.name, count: model.want, names }))}</strong>`);
  const why = reasonText(model.reason);
  if (why) lines.push(`<div class="cog-generator-reason">${escapeAttr(why)}</div>`);
  if (model.over > 0) {
    const caps = model.capReasons.map((id) => localiseKey(`COG.MobGenerator.Cap.${id}`)).join(', ');
    lines.push(`<div class="cog-generator-over">${escapeAttr(localiseKey('COG.MobGenerator.Ask.Over', { allowed: model.allowed, over: model.over, caps }))}</div>`);
  }
  if (model.ask === 'skipped') {
    lines.push(`<div class="cog-generator-removed">${escapeAttr(localiseKey('COG.MobGenerator.Ask.Skipped'))}</div>`);
  } else {
    const data = { 'generator-uuid': model.generator, count: model.want, reason: model.reason };
    const buttons = [
      damageCardButtonHtml(localiseKey('COG.MobGenerator.Ask.Spawn'), GENERATOR_SPAWN_ASK_ACTION, data),
      damageCardButtonHtml(localiseKey('COG.MobGenerator.Ask.Skip'), GENERATOR_SKIP_ASK_ACTION, {})
    ];
    if (model.over > 0) buttons.push(damageCardButtonHtml(localiseKey('COG.MobGenerator.Ask.SpawnAll', { count: model.want }), GENERATOR_SPAWN_ASK_ACTION, { ...data, 'rule-break': 'true' }));
    lines.push(`<div class="cog-generator-buttons">${buttons.join(' ')}</div>`);
  }
  return `<div class="cog-chat-card cog-generator-card">${lines.join('')}</div>`;
}

/** The line a generator posts when its lifetime ends. @param {{ name: string, rounds: number }} model @returns {string} chat HTML */
export function generatorShutdownHtml({ name, rounds }) {
  return `<div class="cog-chat-card cog-generator-card"><strong>${escapeAttr(localiseKey('COG.MobGenerator.Card.ShutDown', { name, rounds }))}</strong></div>`;
}

/** @param {GeneratorCardModel} model @returns {string} chat HTML */
export function generatorSummaryHtml(model) {
  if (model.ask) return generatorAskHtml(model);
  const lines = [];
  const count = model.tokenIds.length;
  const head = count
    ? localiseKey('COG.MobGenerator.Card.Spawned', { name: model.name, count, names: model.names.join(', ') })
    : localiseKey('COG.MobGenerator.Card.SpawnedNone', { name: model.name });
  const badge = model.ruleBreak ? ` ${ruleBreakBadgeHtml()}` : '';
  lines.push(`<strong>${escapeAttr(head)}</strong>${badge}`);
  const why = reasonText(model.reason);
  if (why) lines.push(`<div class="cog-generator-reason">${escapeAttr(why)}</div>`);
  if (model.over > 0) {
    const caps = model.capReasons.map((id) => localiseKey(`COG.MobGenerator.Cap.${id}`)).join(', ');
    lines.push(`<div class="cog-generator-over">${escapeAttr(localiseKey('COG.MobGenerator.Card.Over', { over: model.over, caps }))}</div>`);
  }
  const missing = Number(model.missing) || 0;
  if (missing > 0) lines.push(`<div class="cog-generator-over">${escapeAttr(localiseKey('COG.MobGenerator.Card.Missing', { missing }))}</div>`);
  if (model.arrival) lines.push(`<div class="cog-generator-arrival">${escapeAttr(localiseKey('COG.MobGenerator.Card.Arrival', { step: model.arrival }))}</div>`);
  if (model.removed) lines.push(`<div class="cog-generator-removed">${escapeAttr(localiseKey('COG.MobGenerator.Card.Removed'))}</div>`);
  const buttons = [];
  if (count && !model.removed) buttons.push(damageCardButtonHtml(localiseKey('COG.MobGenerator.Card.Remove'), GENERATOR_REMOVE_ACTION, { 'scene-id': model.scene, 'token-ids': model.tokenIds.join(',') }));
  if (model.over > 0 && !model.topped && model.generator) {
    buttons.push(damageCardButtonHtml(localiseKey('COG.MobGenerator.Card.SpawnOver', { over: model.over }), GENERATOR_SPAWN_OVER_ACTION, { 'generator-uuid': model.generator, count: model.over, reason: model.reason }));
  }
  if (buttons.length) lines.push(`<div class="cog-generator-buttons">${buttons.join(' ')}</div>`);
  return `<div class="cog-chat-card cog-generator-card">${lines.join('')}</div>`;
}
