/**
 * Stored-data migration for mob token sizes: a mob's prototype token and its placed tokens that sit at exactly the squares
 * their size's default calls for (and are bigger than one square) get the token size mark, so they follow a form's size
 * like a token the system sized itself. A token the GM sized by hand, one already marked, a 1 by 1 token (it follows
 * unmarked) and a size the system cannot size (an unknown id falls back to one square) are left alone. Registered at
 * import (`token-size.mjs` imports this file).
 */
import { registerMigration } from '../../utils/migrations/registry.mjs';
import { mobTokenSize, readTokenMark, withTokenMark } from '../../data/sizes.mjs';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** The token with the mark set at `squares`, or the token itself when it is not an unmarked token at exactly that size. */
function markedToken(token, squares) {
  if (!Number.isFinite(squares) || squares <= 1) return token;
  if (readTokenMark(token) !== undefined) return token;
  if (token.width !== squares || token.height !== squares) return token;
  return withTokenMark(token, squares);
}

function markMobPrototype(source, ctx) {
  if (source.type !== 'mob' || ctx.partial || !isRecord(source.prototypeToken)) return source;
  const prototypeToken = markedToken(source.prototypeToken, mobTokenSize(source.system?.attributes?.size));
  return prototypeToken === source.prototypeToken ? source : { ...source, prototypeToken };
}

function markMobToken(source, ctx) {
  if (ctx.baseActor?.type !== 'mob') return source;
  const delta = source.actorLink ? null : ctx.children.ActorDelta?.[0];
  const size = delta?.system?.attributes?.size ?? ctx.baseActor.system?.attributes?.size;
  return markedToken(source, mobTokenSize(size));
}

registerMigration({
  id: 'mob-token-marks',
  release: '8.5.0',
  covers: [],
  documents: { Actor: markMobPrototype, Token: markMobToken },
  settings: {}
});
