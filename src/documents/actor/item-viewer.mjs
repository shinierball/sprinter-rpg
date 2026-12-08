/**
 * Who is looking at an item, and with which crawler: the one viewer every surface that describes an item builds (the item
 * sheet, the Workbench, the Advanced builder, crawler rows, the item manager), so they answer the same way (Directive 5).
 *
 * `reader` and `readers` are the user's assigned character, the same on every surface (the recipe book's list reads them).
 * `crawler` is the character whose Skills are read for traps: the surface's actor when the user owns it (a GM owns every actor),
 * else the user's character, else none (Questions 4651 (a), 4823 (a)). `trapReader` is a GM or a crawler with any trap Skill
 * (4821 (b)); `trapMaker` is the crawler's best trap-making Skill (4650 (b)); `drafting` is true only from the two draft windows
 * and is what a loot box's prize lines read (4822 (a)).
 */
import { requirementSubject } from '../../utils/character/requirements.mjs';
import { readsTraps, trapMakingSkillOf } from './trap-skills.mjs';

/**
 * @param {{ actor?: object|null, drafting?: boolean }} [options] `actor` is the surface's own actor
 * @returns {Readonly<{ isGM: boolean, user: object|null, character: object|null, reader: object|null, readers: object|undefined,
 *   crawler: object|null, trapReader: boolean, trapMaker: { name: string, identifier: string, rank: number }|null, drafting: boolean }>}
 */
export function itemViewer({ actor = null, drafting = false } = {}) {
  const user = globalThis.game?.user ?? null;
  const isGM = Boolean(user?.isGM);
  const character = user?.character ?? null;
  const crawler = (actor?.isOwner ? actor : null) ?? character;
  return Object.freeze({
    isGM,
    user,
    character,
    reader: character,
    readers: character ? requirementSubject(character) : undefined,
    crawler,
    trapReader: isGM || readsTraps(crawler),
    trapMaker: trapMakingSkillOf(crawler),
    drafting: drafting === true
  });
}
