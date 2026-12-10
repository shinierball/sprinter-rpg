/**
 * src/data/workbench/parts/use-gear.mjs
 * What the use parts and `charges` share about gear (10.57 section 6.11: one set of parts for the usable loot types and gear): the
 * create types they list, and the switch of gear's activated ability, without which gear does nothing when used. Registers no part.
 */
import { USABLE_LOOT_CREATE_TYPES } from '../../builders/loot-create-types.mjs';
import { payloadDocumentType } from '../../builders/item-payload.mjs';

/** The create types of every use part and of `charges`: the usable loot types, and gear (10.58g gives gear its card). */
export const USE_CREATE_TYPES = Object.freeze([...USABLE_LOOT_CREATE_TYPES, 'gear']);

/** The document type of gear: its use parts also switch the activated ability on, and its weights are left alone. */
const GEAR_DOCUMENT = 'gear';

const NOTE_ACTIVATED = 'COG.Workbench.Uses.Note.Activated';

/**
 * Whether the draft's create type builds gear (the other create types of these parts build loot).
 * @param {{ createType?: string }} ctx
 * @returns {boolean}
 */
export const isGearDraft = (ctx) => payloadDocumentType(ctx?.createType) === GEAR_DOCUMENT;

/** The update that switches gear's activated ability on, when the draft is gear and it is off. */
export const activateGear = (system, ctx) => (isGearDraft(ctx) && system?.hasActivatedAbility !== true ? { 'system.hasActivatedAbility': true } : {});

/** The note a use part's add carries on gear whose ability was off: the part switched it on. */
export const activatedNote = (system, ctx) => (isGearDraft(ctx) && system?.hasActivatedAbility !== true ? NOTE_ACTIVATED : '');
