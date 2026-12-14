/**
 * src/data/hub/states.mjs
 * Id lists for the hub's plain-string fields (10.78 6.2). The fields keep any id (no `choices`); these are what the
 * builder warns against and what a later sheet offers.
 */

/** Which side a fight scenario or one of its groups stands on; mapped to token dispositions when placed. */
export const SCENARIO_SIDES = Object.freeze(['hostile', 'neutral', 'friendly']);
/** Where an `items[]` row is listed. */
export const HUB_ITEM_ROLES = Object.freeze(['found', 'key', 'reward']);
/** A quest's scope (core pp. 20-21). */
export const QUEST_SCOPES = Object.freeze(['individual', 'group']);
