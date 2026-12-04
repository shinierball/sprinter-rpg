/**
 * A debuff the GM has hidden by hand. The debuff stays on the actor and keeps working; only what a player is shown
 * changes. The mark is one flag on the debuff, `debuffMask`, read only through `maskOf`. A surface drawn for one
 * viewer asks `debuffView`. Pure: the document writes are the callers'.
 */
import { clearFlag, flagPath, readFlag, withFlags } from '../flags.mjs';
import { langText } from '../lang-text.mjs';
import { identityTag } from '../../data/tag-vocabulary.mjs';

const KEY = 'debuffMask';

/** The Skill that works out a hidden debuff unless the GM picks another: First Aid's identity tag. */
export const DIAGNOSE_SKILL_TAG = identityTag('skill', 'first-aid');

/** The picture a hidden debuff shows players (a Foundry core icon). */
const MASKED_DEBUFF_IMG = 'icons/svg/mystery-man.svg';

const text = langText({
  'COG.Debuff.Masked.Name': 'Unknown debuff',
  'COG.Debuff.Masked.Description': "An effect you cannot identify is on you."
});

const nonNegative = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/**
 * Sanitise a raw mask into `{ by, at, dc, skill, tries }`. A bad field falls back to its default (no author, time 0,
 * the book's default Difficulty, First Aid, no tries); a value that is not an object is no mask.
 * @param {unknown} raw
 * @returns {{ by: string, at: number, dc: number|null, skill: string, tries: object[] }|null}
 */
function cleanMask(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const skill = typeof raw.skill === 'string' && raw.skill.trim() ? raw.skill.trim() : DIAGNOSE_SKILL_TAG;
  return {
    by: typeof raw.by === 'string' ? raw.by : '',
    at: nonNegative(raw.at) ?? 0,
    dc: raw.dc === null || raw.dc === undefined || raw.dc === '' ? null : nonNegative(raw.dc),
    skill,
    tries: Array.isArray(raw.tries) ? raw.tries.filter((t) => t && typeof t === 'object' && !Array.isArray(t)) : []
  };
}

/**
 * The debuff's mask, or null when it is not hidden.
 * @param {object} item a debuff, or its data
 */
export function maskOf(item) {
  return cleanMask(readFlag(item, KEY));
}

/** Whether the debuff is hidden from players. */
export const isMaskedDebuff = (item) => maskOf(item) !== null;

/**
 * What one viewer is shown of a debuff. A GM, and anyone looking at an unhidden debuff, gets the item's own name,
 * picture and description with `masked: false`; everyone else gets the stand-in.
 * @param {object} item
 * @param {{ isGM?: boolean }|null|undefined} user
 * @returns {{ masked: boolean, name: string, img: string, description: string }}
 */
export function debuffView(item, user) {
  if (user?.isGM || !isMaskedDebuff(item)) {
    return { masked: false, name: String(item?.name ?? ''), img: item?.img ?? '', description: item?.system?.description ?? '' };
  }
  return { masked: true, name: text('COG.Debuff.Masked.Name'), img: MASKED_DEBUFF_IMG, description: text('COG.Debuff.Masked.Description') };
}

/**
 * The name shared output shows for a debuff (a chat card, a stored record): the stand-in while the debuff is hidden, the
 * item's own name otherwise. It has no viewer, so a GM's client posts the stand-in too.
 * @param {object|null|undefined} item
 * @returns {string}
 */
export function publicDebuffName(item) {
  return isMaskedDebuff(item) ? text('COG.Debuff.Masked.Name') : String(item?.name ?? '');
}

/**
 * Creation data for a debuff that lands hidden, carrying `mask`; the data unchanged when there is no mask.
 * @param {object} data the debuff's item data
 * @param {object|null|undefined} mask a mask (`maskOf` of the debuff it follows)
 */
export function maskedCreationData(data, mask) {
  const clean = cleanMask(mask);
  return clean ? withFlags(data, { [KEY]: clean }) : data;
}

/**
 * The item update that hides a debuff: the mask, with no tries yet (a mask given tries keeps them).
 * @param {{ by?: string, at?: number, dc?: number|string|null, skill?: string, tries?: object[] }} [mask]
 * @returns {object} an update keyed by flag path
 */
export function maskUpdate(mask = {}) {
  return { [flagPath(KEY)]: cleanMask(mask) };
}

/** Show the debuff to everyone again: unset the mask flag. Resolves to what `unsetFlag` resolves to. */
export const unmaskDebuff = (item) => clearFlag(item, KEY);

/**
 * Whether a healer has already tried to work out this hidden debuff since the bearer last rested (Question 2620 (c)).
 * @param {{ tries: object[] }|null} mask a mask from `maskOf`
 * @param {string} actorUuid the healer
 */
export const hasTriedDiagnosis = (mask, actorUuid) => Boolean(actorUuid) && (mask?.tries ?? []).some((t) => t.actorUuid === actorUuid);

/**
 * The mask update that records one healer's try (kept with the mask until the bearer's next Short or Long Rest).
 * @param {{ by: string, at: number, dc: number|null, skill: string, tries: object[] }} mask a mask from `maskOf`
 * @param {{ actorUuid: string, outcome: string, at: number }} attempt
 */
export const withDiagnosisTry = (mask, attempt) => maskUpdate({ ...mask, tries: [...mask.tries, attempt] });

/**
 * The item updates a Short or Long Rest makes: every hidden debuff that has tries forgets them, so each healer may try again.
 * @param {object[]} debuffs the bearer's debuff items
 * @returns {object[]} updates for `updateEmbeddedDocuments('Item', …)`
 */
export function clearedTriesUpdates(debuffs) {
  const updates = [];
  for (const item of debuffs ?? []) {
    const mask = maskOf(item);
    if (mask?.tries.length) updates.push({ _id: item.id ?? item._id, ...maskUpdate({ ...mask, tries: [] }) });
  }
  return updates;
}
