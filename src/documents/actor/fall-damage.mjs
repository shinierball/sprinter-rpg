/**
 * A fall (core p. 76): the GM's Harsh Conditions dialog posts one ordinary damage card per faller, 1d6 Bludgeoning per 10 feet
 * (at most 20d6) with the prone state riding on its Apply, and a "Land prone only" button for a fall too short to hurt.
 * Each card is bound to its faller (`data-bound-target-uuid`), so its buttons never land on anyone else. Nothing is applied
 * until the GM presses a button; a faller with `perk.no_fall_damage` gets a note and the GM decides (Directive 2). A faller with a
 * `safeFall` row that covers the fall also gets a Safe Fall button for the player's choice.
 *
 * Imports no sheet and not `actor.mjs`.
 */
import { firstScalar } from '../../utils/first-scalar.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { buildRollContext } from '../../utils/roll/roll-context.mjs';
import { plainDamageCardHtml } from '../../utils/damage/plain-damage-card.mjs';
import { FALL_DAMAGE_TYPE, FALL_LANDING_CONDITION, fallFormula } from '../../data/rules/falling.mjs';
import { collectActorTags } from '../active-tags.mjs';
import { activationClosed } from '../../utils/effects/activation-window.mjs';
import { isBuffSuppressed } from '../../utils/effects/dispel.mjs';
import { collectSafeFalls } from '../../utils/roll/damage-modifiers.mjs';
import { NO_FALL_DAMAGE_TAG } from '../../utils/tag/tag-mechanics.mjs';
import { speakerOf } from './vehicle-drive-common.mjs';

/** English fallbacks of the `COG.HarshConditions.*` keys used here (the headless test world has no i18n). */
const fallText = langText({
  'COG.HarshConditions.FallTitle': '{name} falls {feet} ft',
  'COG.HarshConditions.FallItem': 'Falling',
  'COG.HarshConditions.LandProne': 'Land prone only',
  'COG.HarshConditions.NoFallDamage': '{name} takes no damage from falling. The GM decides.',
  'COG.HarshConditions.SafeFallNote': 'Safe Fall ({label}) covers this fall.',
  'COG.HarshConditions.SafeFall': 'Safe Fall'
});

/** The action name of the Safe Fall button (the chat action `src/chat/actions/safe-fall.mjs` handles it). */
export const SAFE_FALL_ACTION = 'crawlerSafeFall';

/**
 * The faller's `safeFall` row that covers a fall of `feet`: of the rows whose least distance the fall reaches, the one that
 * asks the least. Null when none. A buff that is activated but not Used yet counts: pressing Safe Fall Uses it.
 * @param {Actor} actor the faller
 * @param {number} feet
 * @returns {{ label: string, minFeet: number, sourceId: string }|null}
 */
export function safeFallFor(actor, feet) {
  // An activated buff whose window is closed does not apply, but its Safe Fall is the offer that Uses it: judge it too
  const unused = Array.from(actor.items ?? []).filter((i) => i.type === 'buff' && activationClosed(i) && !isBuffSuppressed(actor, i, { ignoreWindow: true }));
  const rows = collectSafeFalls(actor, buildRollContext({ actor, phase: 'defense', tags: [], other: null }), { extraSources: unused });
  return rows.filter((r) => r.minFeet <= feet).sort((a, b) => a.minFeet - b.minFeet)[0] ?? null;
}

/**
 * Post the fall card of one faller. GM only.
 * @param {Actor} actor the faller
 * @param {number|string} feet how far; a whole number of feet, never below 0
 * @returns {Promise<ChatMessage|null>} null when the user is not the GM
 */
export async function postFallDamage(actor, feet) {
  if (!globalThis.game?.user?.isGM || !actor) return null;
  const fallen = Math.max(0, Math.trunc(Number(firstScalar(feet, 0))) || 0);
  const { formula } = fallFormula(fallen);
  const roll = formula ? await new Roll(formula).evaluate() : null;
  const total = Math.max(0, Number(roll?.total) || 0);
  const name = actor.name ?? '';
  const notes = collectActorTags(actor).has(NO_FALL_DAMAGE_TAG) ? [fallText('COG.HarshConditions.NoFallDamage', { name })] : [];
  const safe = safeFallFor(actor, fallen);
  if (safe) notes.push(fallText('COG.HarshConditions.SafeFallNote', { label: safe.label }));
  const content = plainDamageCardHtml({
    attackerUuid: '',
    attackType: 'fall',
    itemName: fallText('COG.HarshConditions.FallItem'),
    title: fallText('COG.HarshConditions.FallTitle', { name, feet: fallen }),
    parts: [{ type: FALL_DAMAGE_TYPE, finalDamage: total, baseTotal: total, formula }],
    rollContext: buildRollContext({ actor: null, phase: 'damage', other: actor }),
    debuffs: [FALL_LANDING_CONDITION],
    boundTargetUuid: actor.uuid,
    notes,
    extraButtons: [{
      label: fallText('COG.HarshConditions.LandProne'),
      action: 'crawlerApplyCondition',
      data: { 'condition-tag': FALL_LANDING_CONDITION }
    }, ...(safe ? [{
      label: fallText('COG.HarshConditions.SafeFall'),
      action: SAFE_FALL_ACTION,
      data: { 'fall-feet': fallen, 'item-id': safe.sourceId, 'row-label': safe.label }
    }] : [])]
  });
  return globalThis.ChatMessage.create({ speaker: speakerOf(actor), content, rolls: roll ? [roll] : [] });
}
