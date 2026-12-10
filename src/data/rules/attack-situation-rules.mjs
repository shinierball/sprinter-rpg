/**
 * Numbers and words of the stock attack reasons (core rulebook pp. 83-85). Pure data: the detectors read them.
 */
import { STOCK_SITUATIONS } from '../tag-vocabulary.mjs';

/** A target this many sizes larger gives Advantage, this many smaller gives Disadvantage (p. 85). */
export const SIZE_GAP_FOR_ADVANTAGE = 4;

/** What a detector says about one reason: ticked, left unticked on purpose, or unable to tell. */
export const DETECTED = Object.freeze({ yes: 'yes', no: 'no', unknown: 'unknown' });

/** Melee range is 5 ft, and 10 ft with a Reach weapon (p. 82). */
export const MELEE_REACH_FEET = 5;
export const REACH_WEAPON_FEET = 10;

/** A creature's default Move and Step in feet (Table 3, p. 64): one Move Action covers 20 ft, a Step 10 ft. */
export const DEFAULT_MOVE_FEET = 20;
export const DEFAULT_STEP_FEET = 10;

/** The descriptive tag a weapon carries when it has Reach (the other, `weaponGroup.reach`, makes it match the Skills of the Reach group). */
export const WEAPON_PROP_REACH = 'weaponProp.reach';
export const WEAPON_GROUP_REACH = 'weaponGroup.reach';

/** Tags that make a weapon or attack a Reach one. */
export const REACH_TAGS = Object.freeze([WEAPON_PROP_REACH, WEAPON_GROUP_REACH]);

/** What the Reach property adds to the reach a weapon already has: one 5 ft increment (Question 3023 d). */
export const REACH_INCREMENT_FEET = 5;

/** Which side of an attack reads a token's mark of this tag (p. 85: the environment is on the target, high ground on the attacker). Unlisted: 'target'. */
export const SITUATION_SIDES = Object.freeze({ [STOCK_SITUATIONS.higherGround]: 'attacker' });

/** Tags read from sizes and positions only; the GM cannot set them. */
export const DETECTED_ONLY = Object.freeze([STOCK_SITUATIONS.targetLarger, STOCK_SITUATIONS.targetSmaller, STOCK_SITUATIONS.inMeleeReach, STOCK_SITUATIONS.throughSmoke]);

/** How long a GM-set mark lasts: until the token moves, the round ends, the combat ends, or the GM clears it. */
export const MARK_LIFETIMES = Object.freeze({ moved: 'moved', round: 'round', combat: 'combat', cleared: 'cleared' });

/** Mark kinds: a situation tag, the Unseen state, a light band override. */
export const MARK_KINDS = Object.freeze({ tag: 'tag', unseen: 'unseen', light: 'light' });
