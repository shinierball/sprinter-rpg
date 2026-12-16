/**
 * src/documents/hub/quest-log.mjs
 * A hub quest in the crawlers' quest logs (10.78g, Question 5442 a): "Add to quest logs" gives each chosen crawler's personal
 * space one entry whose `id` is the hub's tag; "Complete" ticks exactly those entries. Both go through the personal space's own
 * `addQuest` and `toggleQuestComplete` (no direct write to `system.quests`). A neighborhood has no quest log: both do nothing. GM only.
 */
import { hubKind } from '../../data/hub/kinds.mjs';
import { hubTag } from '../../utils/hub/key.mjs';
import { localiseKey } from '../../utils/lang-text.mjs';
import { hasPlayerOwner } from '../../utils/owner-recipients.mjs';
import { htmlSnippet } from '../../utils/ui/html-snippet.mjs';
import { spaceLinksCrawler, worldSpaces } from '../actor/personal-space-links.mjs';

const isGM = () => globalThis.game?.user?.isGM === true;
const isQuest = (page) => hubKind(page?.system?.kind).id === 'quest';
const questsOf = (space) => (Array.isArray(space?.system?.quests) ? space.system.quests : []);
const tagOf = (page) => hubTag(String(page.system.kind ?? ''), String(page.system.key ?? ''));
const spaceOf = (crawler) => worldSpaces().find((space) => spaceLinksCrawler(space, crawler)) ?? null;

/** The crawlers a player owns that have a personal space, each with it. @returns {Array<{ crawler: Actor, space: Actor }>} */
export function questLogCandidates() {
  return Array.from(globalThis.game?.actors ?? [])
    .filter((actor) => actor.type === 'crawler' && hasPlayerOwner(actor))
    .map((crawler) => ({ crawler, space: spaceOf(crawler) }))
    .filter((entry) => entry.space);
}

/**
 * One entry per crawler: id the hub's tag, the hub's name as title, the pitch as description and the reward line.
 * @param {object} page the quest hub page
 * @param {Actor[]} crawlers
 * @returns {Promise<{ added: Actor[], noSpace: Actor[], already: Actor[] }>} who got an entry, who has no personal space, who had one
 */
export async function addToQuestLogs(page, crawlers) {
  const result = { added: [], noSpace: [], already: [] };
  if (!isGM() || !page || !isQuest(page)) return result;
  const id = tagOf(page);
  const entry = {
    id,
    title: String(page.parent?.name ?? page.name ?? ''),
    source: localiseKey('COG.Hub.QuestLog.Source'),
    reward: String(page.system.quest?.reward ?? '').trim() || localiseKey('COG.Hub.QuestLog.NoReward'),
    description: htmlSnippet(page.system.pitch)
  };
  for (const crawler of crawlers ?? []) {
    const space = spaceOf(crawler);
    if (!space) result.noSpace.push(crawler);
    else if (questsOf(space).some((q) => q?.id === id)) result.already.push(crawler);
    else {
      await space.system.addQuest(entry);
      result.added.push(crawler);
    }
  }
  return result;
}

/**
 * Tick the hub's entries in every personal space (and only those: a patron's quest has another id). An entry already ticked is left.
 * @returns {Promise<number>} how many entries were ticked
 */
export async function completeInQuestLogs(page) {
  if (!isGM() || !page || !isQuest(page)) return 0;
  const id = tagOf(page);
  let ticked = 0;
  for (const space of worldSpaces()) {
    if (!questsOf(space).some((q) => q?.id === id && !q.completed)) continue;
    await space.system.toggleQuestComplete(id);
    ticked += 1;
  }
  return ticked;
}
