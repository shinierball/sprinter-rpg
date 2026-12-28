/**
 * The system flags of mob generators (10.99, D2.3), read and written only here (rail 12).
 *   `generatorSpawn` on a spawned token: { generator: <generator token uuid>, key: <generator key>, round: <combat round or 0>, ruleBreak: <bool> }
 *   `generatorCard` on a summary chat card: the card's model, so a button can draw the card again after it is pressed
 */
import { flagPath, readFlag, withFlags } from '../flags.mjs';
import { firstScalar } from '../first-scalar.mjs';

const GENERATOR_SPAWN_FLAG = 'generatorSpawn';
const GENERATOR_CARD_FLAG = 'generatorCard';

const text = (value) => String(firstScalar(value, '') ?? '').trim();

/**
 * The spawn mark of a token (or of its creation data), read defensively; null when it is not a spawn (it names neither a generator nor a key).
 * @param {object} tokenDoc a TokenDocument or token data with `flags`
 * @returns {{ generator: string, key: string, round: number, ruleBreak: boolean }|null}
 */
export function spawnFlagOf(tokenDoc) {
  const raw = readFlag(tokenDoc, GENERATOR_SPAWN_FLAG);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const generator = text(raw.generator);
  const key = text(raw.key);
  // A token-less source (an inline spawn) names no generator; its key is then what finds the token again
  if (!generator && !key) return null;
  return { generator, key, round: Math.max(0, Math.trunc(Number(raw.round)) || 0), ruleBreak: raw.ruleBreak === true };
}

/**
 * The flag fields of a spawn mark, for token creation data (`createActorTokens`' `flagsOf`): `{ generatorSpawn: value }` with the
 * value read defensively.
 * @param {{ generator: string, key?: string, round?: number, ruleBreak?: boolean }} value
 * @returns {Record<string, { generator: string, key: string, round: number, ruleBreak: boolean }>}
 */
export function spawnFlagFields(value) {
  return {
    [GENERATOR_SPAWN_FLAG]: {
      generator: text(value?.generator), key: text(value?.key), round: Math.max(0, Math.trunc(Number(value?.round)) || 0), ruleBreak: value?.ruleBreak === true
    }
  };
}

/** The model a generator's summary card was drawn from, or null for any other message. @param {object} message a ChatMessage */
export function cardModelOf(message) {
  const raw = readFlag(message, GENERATOR_CARD_FLAG);
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
}

/** Chat message data carrying a summary card's model. A copy. @param {object} data message data @param {object} model */
export function withCardModel(data, model) {
  return withFlags(data, { [GENERATOR_CARD_FLAG]: model });
}

/** The message update that stores a redrawn summary card's model. @param {object} model */
export function cardModelUpdate(model) {
  return { [flagPath(GENERATOR_CARD_FLAG)]: model };
}
