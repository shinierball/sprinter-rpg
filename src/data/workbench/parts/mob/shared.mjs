/**
 * src/data/workbench/parts/mob/shared.mjs
 * What the mob bench's parts share (10.62 section 6): the start values a part writes, the numbers the rules derive when the spec
 * stores none (so a part adds one to what the sheet shows), and the `amount` blank of a part whose place is the number itself
 * (`system.dr`, `system.abilities.str`). A part never changes the spec it is given: it returns an update, and `MobSpecHost` applies
 * each path through the `MobDraft` setter that owns it.
 */
import { getPath } from '../../../../utils/set-path.mjs';
import { getCOGStatModifier } from '../../../../documents/actor/actor-constants.mjs';
import { defaultEvadeBase, defaultSurpriseBase, hbSlots, statBudget } from '../../../mob-creation-rules.mjs';

/** What a part starts a value at, beyond what it adds to the value it finds (Directive 5: named, defined once). */
export const MOB_PART_START = Object.freeze({
  /** Feet a speed part adds to Move and to Step. */
  move: 10,
  step: 5,
  /** Feet of range an attack's range part gives it. */
  rangeFeet: 10,
  /** Feet of radius or line length an attack's area part gives it. */
  areaFeet: 10,
  /** Mana a mana part adds. */
  mana: 10
});

/** Whether the spec names a boss tier. */
export const isBossSpec = (system) => Boolean(system?.bossTier && system.bossTier !== 'none');

/** The stat every stat is budgeted from: 1 for a mob, 5 for a boss (Table 50). */
export const statBaseOf = (system) => statBudget({ level: system?.level, bossTier: isBossSpec(system) ? system.bossTier : null }).base;

/** The Health Bars the rules give this spec (Table 51's Level rule, or a boss's tier base plus the Floor). */
export const derivedBars = (system) => hbSlots({ level: system?.level, bossTier: isBossSpec(system) ? system.bossTier : null, floor: system?.designFloor });

/** The Evade and Surprise bases the rules give this spec: 10 plus the Dexterity or Intelligence modifier. */
export const derivedEvade = (system) => defaultEvadeBase(getCOGStatModifier(Number(system?.abilities?.dex) || 1));
export const derivedSurprise = (system) => defaultSurpriseBase(getCOGStatModifier(Number(system?.abilities?.int) || 1));

/** A number the spec stores at a `system.` path, as a whole number (a missing or typed-text value reads as 0). */
export const wholeAt = (system, path) => Math.trunc(Number(getPath({ system }, path))) || 0;

/**
 * The `amount` blank of a part whose found place is the number: it shows the number and writes the place (`MobSpecHost` coerces it
 * through the creator's own setter).
 */
export const amountAtPlace = {
  blankValue: (system, place, key) => (key === 'amount' ? (getPath({ system }, place) ?? '') : undefined),
  setBlank: (system, place, key, value) => (key === 'amount' ? { [place]: value } : undefined)
};
