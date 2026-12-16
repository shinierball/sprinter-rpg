/**
 * src/documents/hub/quest.mjs
 * A quest's three announcements (10.78 6.7): announce, complete, fail. Each posts one public card, then sets the quest's
 * status. GM only; a neighborhood and a non-GM post and write nothing. No actor is changed (no Level, no item): the book
 * leaves a quest's reward to the GM.
 */
import { hubKind } from '../../data/hub/kinds.mjs';
import { questCardHtml } from '../../chat/hub-card.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { localiseKey } from '../../utils/lang-text.mjs';
import { htmlSnippet } from '../../utils/ui/html-snippet.mjs';
import { setQuestStatus } from './hub-state.mjs';
import { appendToHandout } from './handout.mjs';
import { completeInQuestLogs } from './quest-log.mjs';

const EVENT_STATUS = Object.freeze({ announce: 'active', complete: 'completed', fail: 'failed' });

/** Ask whether to post an event again (the quest is already in that state); false when cancelled or there is no dialog. */
async function confirmAgain(event, name) {
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.confirm !== 'function') return false;
  const yes = await DialogV2.confirm({
    window: { title: localiseKey(`COG.Hub.Card.Again.${event}.Title`) },
    content: `<p>${escapeAttr(localiseKey(`COG.Hub.Card.Again.${event}.Body`, { name }))}</p>`,
    rejectClose: false
  });
  return yes === true;
}

async function postCard(page, event) {
  if (!globalThis.game?.user?.isGM || !page || hubKind(page.system?.kind).id !== 'quest') return null;
  const name = String(page.parent?.name ?? page.name ?? '');
  // A second press of the same button asks first (never blocks, Directive 2)
  if (page.system.quest?.status === EVENT_STATUS[event] && !(await confirmAgain(event, name))) return null;
  const message = await globalThis.ChatMessage.create({
    content: questCardHtml({ event, name, pitch: htmlSnippet(page.system.pitch), reward: String(page.system.quest?.reward ?? '') })
  });
  await setQuestStatus(page, EVENT_STATUS[event]);
  return message ?? null;
}

/** What each event writes to the handout: the announcement the name, pitch and reward; the end of the quest one line. */
function handoutEntry(page, event) {
  const name = String(page.parent?.name ?? page.name ?? '');
  if (event !== 'announce') return { text: localiseKey(`COG.Hub.Handout.${event === 'complete' ? 'Completed' : 'Failed'}`, { name }) };
  const reward = String(page.system.quest?.reward ?? '').trim();
  return { heading: name, text: [htmlSnippet(page.system.pitch), reward ? `${localiseKey('COG.Hub.View.Reward')}: ${reward}` : ''] };
}

/** The card and status, then the handout line and (on completion) the quest-log entries (10.78g). */
async function post(page, event) {
  const message = await postCard(page, event);
  if (!message) return null;
  await appendToHandout(page, handoutEntry(page, event));
  if (event === 'complete') await completeInQuestLogs(page);
  return message;
}

/** @returns {Promise<object|null>} the message; null when nothing was posted */
export const announceQuest = (page) => post(page, 'announce');
export const completeQuest = (page) => post(page, 'complete');
export const failQuest = (page) => post(page, 'fail');
