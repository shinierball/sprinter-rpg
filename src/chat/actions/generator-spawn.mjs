/**
 * The two buttons of a mob generator's summary card (10.99 D4.4): "Remove these" deletes the tokens the card lists that are still
 * on the scene; "Spawn the other N anyway" spawns what the caps refused as a Rule Break. An `ask` card's "Spawn" spawns what its
 * generator would (the card then reads as a summary card) and "Skip" marks it skipped; neither works twice. All are the GM's and
 * redraw the card.
 */
import { spawnFromGenerator } from '../../documents/generator/spawn.mjs';
import { cardModelOf, cardModelUpdate } from '../../utils/generator/generator-flags.mjs';
import { generatorSummaryHtml } from '../generator-card.mjs';

/** Store the redrawn card: its content and the model it was drawn from. */
const redraw = (message, model) => message?.update?.({ content: generatorSummaryHtml(model), ...cardModelUpdate(model) });

/** The messages whose spawn press (Spawn, or Spawn the other N anyway) is still running: a second press on one (a double click) does nothing. */
const spawningMessages = new Set();

/** "Remove these": delete the listed tokens that still stand. */
export async function handleGeneratorRemoveSpawn(event, button, message) {
  if (!globalThis.game?.user?.isGM) return;
  const scene = globalThis.game.scenes?.get?.(button.dataset?.sceneId);
  const wanted = String(button.dataset?.tokenIds ?? '').split(',').filter(Boolean);
  const standing = wanted.filter((id) => scene?.tokens?.get?.(id));
  if (standing.length) await scene.deleteEmbeddedDocuments('Token', standing);
  const model = cardModelOf(message);
  if (model) await redraw(message, { ...model, removed: true });
}

/** "Spawn the other N anyway (Rule Break)": what the caps refused, as a Rule Break; the card is redrawn with the new tokens. */
export async function handleGeneratorSpawnOver(event, button, message) {
  if (!globalThis.game?.user?.isGM) return;
  const model = cardModelOf(message);
  if (!model || model.topped || spawningMessages.has(message.id)) return;
  spawningMessages.add(message.id);
  try {
    const token = await globalThis.fromUuid?.(button.dataset?.generatorUuid);
    const made = await spawnFromGenerator(token, { count: Number(button.dataset?.count) || 0, reason: button.dataset?.reason ?? '', ruleBreak: true, quiet: true });
    if (!made) return;
    const scene = token.parent;
    await redraw(message, {
      ...model, topped: true, over: 0, ruleBreak: true, missing: (Number(model.missing) || 0) + made.missing,
      tokenIds: [...model.tokenIds, ...made.tokenIds], names: [...model.names, ...made.tokenIds.map((id) => scene.tokens.get(id)?.name ?? '')]
    });
  } finally {
    spawningMessages.delete(message.id);
  }
}

/** "Spawn" on an `ask` card (or "Spawn all N anyway (Rule Break)"): spawn once, then the card becomes the summary card. */
export async function handleGeneratorSpawnAsk(event, button, message) {
  if (!globalThis.game?.user?.isGM) return;
  const model = cardModelOf(message);
  if (!model || model.ask !== 'pending' || spawningMessages.has(message.id)) return;
  spawningMessages.add(message.id);
  try {
    const token = await globalThis.fromUuid?.(model.generator);
    const made = await spawnFromGenerator(token, { count: model.want, reason: model.reason, ruleBreak: button.dataset?.ruleBreak === 'true', quiet: true });
    if (!made) return;
    const scene = token.parent;
    await redraw(message, {
      ...model, ask: null, over: made.over, ruleBreak: made.ruleBreak, missing: made.missing, tokenIds: made.tokenIds,
      names: made.tokenIds.map((id) => scene.tokens.get(id)?.name ?? '')
    });
  } finally {
    spawningMessages.delete(message.id);
  }
}

/** "Skip" on an `ask` card: nothing spawns and the buttons go. */
export async function handleGeneratorSkipAsk(event, button, message) {
  if (!globalThis.game?.user?.isGM) return;
  const model = cardModelOf(message);
  if (!model || model.ask !== 'pending') return;
  await redraw(message, { ...model, ask: 'skipped' });
}
