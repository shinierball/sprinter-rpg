/**
 * The obstacle reference a check card carries on its record: which kind of obstacle check it is (a search, an avoid, a pick,
 * a bash, a disarm) and what it was rolled about. A leaf (it imports only the sanitiser) because the check record, itself an
 * import cycle member, reads it. It names at most one obstacle the roller already sees (`targetUuid`) and never a target
 * list or a Difficulty: the player's client knows nothing hidden, so the GM's client works out every result from the
 * documents. The outcome is never stored: `effectiveCheck` derives it from the card.
 */
import { firstScalar } from '../first-scalar.mjs';

/** A kind or check id's shape; whether the kind is registered is checked where the card is settled (this leaf imports no rules). */
const ID = /^[a-z][a-z0-9_.-]*$/;

/** What a search covers: the spot the token stands at, or the whole area. */
const SCOPES = Object.freeze(['spot', 'area']);

const text = (raw) => String(firstScalar(raw, '') ?? '').trim();

/**
 * Sanitise an obstacle check reference.
 * @param {*} raw
 * @returns {{ kind: string, checkId: string, scope: ''|'spot'|'area', tokenUuid: string, targetUuid: string, victimUuid: string, alter: boolean, ruleBreak: boolean }|null} null when the kind is missing or malformed
 */
export function sanitizeObstacleCheckRef(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const kind = text(raw.kind);
  if (!ID.test(kind)) return null;
  const checkId = text(raw.checkId);
  const scope = text(raw.scope);
  return {
    kind,
    checkId: ID.test(checkId) ? checkId : '',
    scope: SCOPES.includes(scope) ? scope : '',
    tokenUuid: text(raw.tokenUuid),
    targetUuid: text(raw.targetUuid),
    victimUuid: text(raw.victimUuid),
    alter: raw.alter === true,
    ruleBreak: raw.ruleBreak === true
  };
}
