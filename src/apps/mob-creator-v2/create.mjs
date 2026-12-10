/**
 * Creating the mob actor from a `MobDraft`: the one create both windows call (the Mob Creator and the mob Workbench).
 */
import { confirmRuleBreak } from '../../utils/rule-break.mjs';
import { natureLookup } from './picks.mjs';
import { landingOptions } from '../../documents/actor/debuff-landing.mjs';
import { getCurrentFloor } from '../../utils/floor/current-floor.mjs';
import { tr } from './words.mjs';

/**
 * Create the unlinked mob actor. A draft that breaks a rule is listed once and made on confirmation, recording the Rule
 * Break (Directive 2); Cancel creates nothing.
 * @param {import('../../data/mob-creator/draft.mjs').MobDraft} draft
 * @param {{ ruleBreak?: boolean, forceRuleBreak?: boolean, interactive?: boolean, onCreated?: (actor: Actor) => void }} [options]
 *   `ruleBreak: true` is the caller's own confirmation; `onCreated` runs once the actor exists and its sheet is open (the window closes itself there)
 * @returns {Promise<Actor|null>}
 */
export async function createMobFromDraft(draft, options = {}) {
  const reasons = draft.ruleBreaks().map((b) => b.reason);
  let ruleBreak = Boolean(options.ruleBreak || options.forceRuleBreak);
  if (reasons.length && !ruleBreak) {
    const reasonText = reasons.join(' ');
    const answer = await confirmRuleBreak({
      title: tr('COG.MobCreator.RuleBreak.Title'),
      message: tr('COG.MobCreator.RuleBreak.Message', { reasons: reasonText }),
      reason: reasonText,
      options
    });
    if (!answer.confirmed) {
      if (answer.refusal !== 'cancelled') globalThis.ui?.notifications?.error?.(reasonText);
      return null;
    }
    ruleBreak = true;
  }

  const warnings = [];
  // A nature's afflictions are embedded already pending, so the create posts no landing card for them.
  const nature = {
    debuffs: await natureLookup(draft.spec.nature),
    landed: { landedAt: Number(globalThis.game?.time?.worldTime) || 0, landedFloor: getCurrentFloor() }
  };
  const payload = draft.compile({ ruleBreak, warnings, ...nature });
  for (const w of warnings) globalThis.ui?.notifications?.warn?.(`${w.path}: ${w.message}`);
  try {
    const actor = await Actor.create(payload, landingOptions({ postCue: false, keepLanding: true }));
    globalThis.ui?.notifications?.info?.(tr('COG.MobCreator.Created', { name: actor.name }));
    actor.sheet?.render?.({ force: true });
    options.onCreated?.(actor);
    return actor;
  } catch (err) {
    console.error('Sprinter RPG | Failed to create mob actor:', err);
    globalThis.ui?.notifications?.error?.(tr('COG.MobCreator.CreateFailed', { message: err.message }));
    throw err;
  }
}
