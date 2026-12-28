/**
 * Disarming a mob generator by skill (core book p. 258's trap disarm, reused): a crawler next to a generator token presses Disarm in
 * the Search window and rolls what a trap's disarm rolls (Backfire, an owned skill the row's query names, else an Int Stat Check);
 * each success counts toward the row's `checks`, and the last one turns the generator off (`state.armed` false). The route, the
 * Difficulty, the card and the roll are `trap-disarm.mjs`'s; what is the generator's own is where the count lives (the actor's
 * `system.generator.state`) and what a slip sets off: the Self Destruct skill it carries, through the same `useTriggeredItem` a
 * Contingency uses. `onDisarm: 'remove'` offers the GM a button that deletes the token. The active GM's client settles the card.
 */
import { langText } from '../../utils/lang-text.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { obstaclesNear } from '../../utils/obstacle/obstacles-in-reach.mjs';
import { registerSearchRow } from '../../utils/obstacle/search-rows.mjs';
import { generatorConfigOf, isGeneratorActor } from '../../utils/generator/generator-config.mjs';
import { withObstacleResult } from '../../utils/obstacle/obstacle-result.mjs';
import { gmWhisper } from '../../utils/owner-recipients.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { contingencyItemOf } from '../../utils/contingency/contingency-item.mjs';
import { registerObstacleCheckKind, obstacleDifficultySpec } from '../../data/rules/obstacle-rules.mjs';
import { SEARCH_REACH_FEET } from '../../data/rules/detect-rules.mjs';
import { disarmChecksNeeded } from '../../data/rules/disarm-rules.mjs';
import { GENERATOR_DISARM_KIND, GENERATOR_SKILL_DISARM, SELF_DESTRUCT_IDENTIFIER } from '../../data/rules/generator-rules.mjs';
import { disarmPlanFor, rollDisarmPlan, disarmCardParts, advanceButton, isSuccess, isSlip } from '../obstacle/trap-disarm.mjs';
import { retireButtons } from '../obstacle/trap-spring.mjs';
import { useTriggeredItem } from '../actor/triggered-use.mjs';
import { isDead } from '../actor/dying.mjs';

const text = langText({
  'COG.Generator.Disarm.Slipped': '{name} slipped.',
  'COG.Generator.Disarm.SetOff': 'Set off {name}',
  'COG.Generator.Disarm.SetOffDone': '{name} set off.',
  'COG.Generator.Disarm.Remove': 'Remove {name}',
  'COG.Generator.Disarm.Removed': '{name} removed.'
});

/** The Difficulty a generator disarm uses with no typed `dc`: the trap's Unopposed formula at the current Floor (toolkit p. 15). */
const UNTYPED_SPEC = obstacleDifficultySpec({ dc: null, maker: {} });

/** A button id the obstacle result accepts: lower-case words joined by dashes (`sanitizeObstacleResult` drops any other). */
const SET_OFF = 'set-off';
const REMOVE = 'remove';

/** The row that makes a generator disarmable by skill: the first `skill` row. */
const skillRowOf = (config) => config.disarms.find((row) => row.kind === GENERATOR_SKILL_DISARM) ?? null;

/** A skill row in the shape the trap's disarm rules read (`disarm.query`, `.dc`, `.checks`). */
const trapShapeOf = (row) => ({ disarm: { query: row.query, dc: row.dc, checks: row.checks } });

/** The generator token's actor with its config and skill row, or null when it is not a generator or has no skill row. */
function generatorOf(token) {
  const actor = token?.actor;
  if (!isGeneratorActor(actor)) return null;
  const config = generatorConfigOf(actor.system);
  const row = skillRowOf(config);
  return row ? { actor, config, row } : null;
}

/**
 * Turn a generator on or off by hand, or as a finished disarm does. Armed: the disarm count and the lifetime start again. Disarmed: not armed.
 * @param {object} token the generator's TokenDocument
 * @param {boolean} armed
 */
export function setGeneratorArmed(token, armed) {
  return token.actor.update(armed
    ? { 'system.generator.state.armed': true, 'system.generator.state.disarmed': 0, 'system.generator.state.firstRound': 0 }
    : { 'system.generator.state.armed': false });
}

/** Start the generator over (the Obstacles window's Reset, design D8.2): the disarm count, the spawned total and the lifetime; arming is a separate button. */
export const resetGenerator = (token) => token.actor.update({ 'system.generator.state.disarmed': 0, 'system.generator.state.spawned': 0, 'system.generator.state.firstRound': 0 });

/**
 * The generators on a scene as Obstacles-window entries (the `listObstacles` shape).
 * @param {object} scene
 * @returns {object[]}
 */
export function generatorObstacleEntries(scene) {
  const tokens = Array.isArray(scene?.tokens?.contents) ? scene.tokens.contents : Array.from(scene?.tokens ?? []);
  return tokens.filter((token) => isGeneratorActor(token.actor)).map((token) => {
    const { state } = generatorConfigOf(token.actor.system);
    return {
      kind: 'generator', doc: token, uuid: token.uuid, name: token.name || token.actor.name, hidden: token.hidden === true,
      armed: state.armed, disarmed: state.disarmed, sourceUuid: '', find: null, pick: null
    };
  });
}

/** The GM's "Remove <generator>" button of a disarmed generator whose `onDisarm` is `remove`: pressing it deletes the token. */
const removeButtonOf = (token, name) => ({ kind: GENERATOR_DISARM_KIND, button: REMOVE, label: text('COG.Generator.Disarm.Remove', { name }), data: { tokenUuid: token.uuid } });

/**
 * A disarmed generator that is set to be removed (`onDisarm: 'remove'`) by some route that has no disarm card (a thrown switch):
 * whisper the GMs the same Remove button the skill route's card carries. Nothing is deleted until the GM presses it.
 * @param {object} token the generator's TokenDocument
 * @returns {Promise<object|null>} the posted message, or null when the generator is not set to be removed
 */
export async function offerGeneratorRemove(token) {
  if (!isGeneratorActor(token?.actor) || generatorConfigOf(token.actor.system).onDisarm !== REMOVE) return null;
  const name = token.name || token.actor.name;
  const result = { kind: GENERATOR_DISARM_KIND, notes: [], buttons: [removeButtonOf(token, name)] };
  return globalThis.ChatMessage.create(withObstacleResult({ content: `<p>${escapeAttr(name)}</p>`, whisper: gmWhisper(), speaker: { alias: name } }, result));
}

/** Count a disarm card once, as a trap's is: a success the card had not reached before adds one; the last one disarms. */
async function settleGeneratorDisarm(message, { record, ref, prior, outcome }) {
  const token = ref.targetUuid ? await globalThis.fromUuid?.(ref.targetUuid) : null;
  const roller = resolveActorByUuid(record.rollerUuid);
  const found = generatorOf(token);
  if (!found || !roller) return null;
  const { actor, config, row } = found;
  const name = token.name || actor.name;
  const shape = trapShapeOf(row);
  const needed = disarmChecksNeeded(shape);
  let done = config.state.disarmed;
  let armed = config.state.armed;
  if (armed && isSuccess(outcome) && !isSuccess(prior)) {
    done += 1;
    await actor.update({ 'system.generator.state.disarmed': done });
    if (done >= needed) {
      await setGeneratorArmed(token, false);
      armed = false;
    }
  }
  const plan = disarmPlanFor(roller, shape, UNTYPED_SPEC);
  const { lines, notes, buttons } = disarmCardParts({ plan, roller, outcome, done, needed, cleared: !armed, name, kind: GENERATOR_DISARM_KIND });
  if (!armed && isSuccess(outcome) && config.onDisarm === REMOVE) {
    buttons.push(removeButtonOf(token, name));
  }
  if (isSlip(outcome)) {
    notes.push(text('COG.Generator.Disarm.Slipped', { name: roller.name }));
    const selfDestruct = contingencyItemOf(actor, SELF_DESTRUCT_IDENTIFIER);
    if (selfDestruct) buttons.push({ kind: GENERATOR_DISARM_KIND, button: SET_OFF, label: text('COG.Generator.Disarm.SetOff', { name: selfDestruct.name }), data: { tokenUuid: token.uuid } });
  }
  return { result: { lines }, gmCopy: { lines: [], notes, buttons } };
}

const buttons = {
  /** Set off the generator's Self Destruct (a slip, p. 328): used as a Contingency uses it, with nobody asked. */
  async [SET_OFF](message, data) {
    const token = data.tokenUuid ? await globalThis.fromUuid?.(data.tokenUuid) : null;
    const item = token?.actor ? contingencyItemOf(token.actor, SELF_DESTRUCT_IDENTIFIER) : null;
    if (!item) return null;
    const result = await useTriggeredItem(token.actor, item, { trigger: { event: 'disarm', label: item.name }, run: { interactive: true } });
    await retireButtons(message, (b) => b.button !== SET_OFF, text('COG.Generator.Disarm.SetOffDone', { name: item.name }));
    return result;
  },

  /** Delete the disarmed generator's token (`onDisarm: 'remove'`); the GM's press is the confirmation. */
  async [REMOVE](message, data) {
    const token = data.tokenUuid ? await globalThis.fromUuid?.(data.tokenUuid) : null;
    if (!token) return null;
    const name = token.name || token.actor?.name || '';
    await token.delete();
    await retireButtons(message, (b) => b.button !== REMOVE, text('COG.Generator.Disarm.Removed', { name }));
    return name;
  },

  advance: advanceButton
};

/** Whether a generator token is within the Search window's reach of the searching token. */
const inReach = (searcher, uuid) => obstaclesNear(searcher, { feet: SEARCH_REACH_FEET }).generators.some((token) => token.uuid === uuid);

/** Register the `generatorDisarm` check kind and the Search window's Disarm row for generators. Called from `init`. */
export function registerGeneratorDisarm() {
  registerObstacleCheckKind({ id: GENERATOR_DISARM_KIND, settle: settleGeneratorDisarm, queueKey: (ref) => `generator:${ref.targetUuid}`, buttons });
  return registerSearchRow({
    id: 'disarm-generator',
    label: 'COG.Obstacle.Disarm.Row',
    appliesTo: (target, ctx) => target.kind === 'generator' && !target.hidden && Boolean(generatorOf(target.doc))
      && generatorConfigOf(target.doc.actor.system).state.armed && !isDead(target.doc.actor) && inReach(ctx.token, target.uuid),
    run: (actor, target, ctx) => {
      const found = generatorOf(target.doc);
      if (!found) return null;
      const plan = disarmPlanFor(actor, trapShapeOf(found.row), UNTYPED_SPEC);
      return rollDisarmPlan(actor, plan, { kind: GENERATOR_DISARM_KIND, targetUuid: target.uuid, tokenUuid: ctx.token?.uuid ?? '', ruleBreak: false });
    }
  });
}
