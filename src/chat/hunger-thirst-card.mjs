/**
 * The GM's hunger and thirst card (core p. 76; Survival p. 28): one row per crawler with Check, Hungry and Thirsty buttons.
 * The state lives on the message under `flags.sprinter-rpg.hungerThirst` and the HTML is rebuilt from it on every write, so
 * the card can always be re-rendered. Only this file reads or writes that flag. The handlers are in `actions/hunger-thirst.mjs`.
 */
import { flagPath, readFlag, withFlags } from '../utils/flags.mjs';
import { firstScalar } from '../utils/first-scalar.mjs';
import { escapeAttr } from '../utils/escape-attr.mjs';
import { langText } from '../utils/lang-text.mjs';
import { COG_ROLL_OUTCOMES, COG_OUTCOME_CONFIG } from '../documents/session/roll-outcomes.mjs';
import { getDamageApplications } from './damage-applications.mjs';
import { privationsCarried } from '../documents/actor/hunger-thirst.mjs';
import { resolveActorByUuid } from '../utils/actor-uuid.mjs';
import { gmWhisper } from '../utils/owner-recipients.mjs';

const HUNGER_THIRST_FLAG = 'hungerThirst';
const MAX_ROWS = 40;
const MAX_ENTRIES = 40;
const OUTCOME_IDS = Object.freeze(Object.values(COG_ROLL_OUTCOMES));
const ACTIONS = Object.freeze({
  check: 'crawlerHungerCheck', hungry: 'crawlerHungerApply', thirsty: 'crawlerThirstApply', ate: 'crawlerAte', drank: 'crawlerDrank'
});

/** English fallbacks of the `COG.HungerThirst.*` keys in lang/en.json (the headless test world has no i18n). */
const text = langText({
  'COG.HungerThirst.Alias': 'Hunger and thirst',
  'COG.HungerThirst.Title': 'Hunger and thirst',
  'COG.HungerThirst.SweepTip': 'When each 30-hour day ends, a crawler who has not eaten makes a check and, on a fail, loses 3 Health Bar slots and gains a Fatigued that lasts until they eat. A crawler who has not drunk loses 3 slots and gains a Fatigued that lasts until they drink, with no check.',
  'COG.HungerThirst.DialogTip': 'These buttons apply the effects directly, as after a failed Survival check on a hard trek. Check rolls the hunger check if you want one.',
  'COG.HungerThirst.DayEnded': 'Day {day} ended.',
  'COG.HungerThirst.DaysEnded': 'Days {from}-{to} ended.',
  'COG.HungerThirst.Check': 'Check',
  'COG.HungerThirst.Hungry': 'Hungry',
  'COG.HungerThirst.Thirsty': 'Thirsty',
  'COG.HungerThirst.CheckTip': 'Survival Skill Check, Unopposed (10 + 2 x Floor)',
  'COG.HungerThirst.HungryTip': 'Lose 3 Health Bar slots and gain one Fatigued until the crawler eats',
  'COG.HungerThirst.ThirstyTip': 'Lose 3 Health Bar slots and gain one Fatigued until the crawler drinks',
  'COG.HungerThirst.Ate': 'Ate',
  'COG.HungerThirst.Drank': 'Drank',
  'COG.HungerThirst.AteTip': 'End this crawler\'s Fatigued that lasts until they eat',
  'COG.HungerThirst.DrankTip': 'End this crawler\'s Fatigued that lasts until they drink',
  'COG.HungerThirst.Total': 'Total {total}'
});

const plain = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const str = (v) => { const s = firstScalar(v, ''); return typeof s === 'string' ? s.trim() : ''; };
const whole = (v, min) => Math.max(min, Math.trunc(Number(firstScalar(v, min))) || min);
const outcomeId = (v) => (OUTCOME_IDS.includes(str(v)) ? str(v) : COG_ROLL_OUTCOMES.PENDING);
const list = (raw) => (Array.isArray(raw) ? raw.filter(plain).slice(0, MAX_ENTRIES) : []);

function sanitizeRow(raw) {
  if (!plain(raw) || !str(raw.actorUuid)) return null;
  return {
    actorUuid: str(raw.actorUuid),
    name: str(raw.name),
    checks: list(raw.checks).filter((c) => str(c.messageId)).map((c) => ({
      messageId: str(c.messageId), outcome: outcomeId(c.outcome), total: Number.isFinite(Number(c.total)) && c.total !== null ? Number(c.total) : null
    })),
    hungry: list(raw.hungry).map((h) => ({ checkMessageId: str(h.checkMessageId), applicationId: str(h.applicationId), ruleBreak: h.ruleBreak === true })),
    thirsty: list(raw.thirsty).map((h) => ({ applicationId: str(h.applicationId), ruleBreak: h.ruleBreak === true }))
  };
}

function sanitize(raw) {
  if (!plain(raw)) return null;
  const rows = (Array.isArray(raw.rows) ? raw.rows : []).slice(0, MAX_ROWS).map(sanitizeRow).filter(Boolean);
  const endedDay = raw.endedDay === null || raw.endedDay === undefined ? null : Math.max(0, Math.trunc(Number(raw.endedDay)) || 0);
  return { days: whole(raw.days, 1), endedDay, rows };
}

/** The sanitised state on a chat message, or null when it is not a hunger and thirst card. */
export function readHungerThirst(message) {
  return sanitize(readFlag(message, HUNGER_THIRST_FLAG));
}

/** The entries whose damage application `message` does not list as undone: an undone use is given back. */
export function liveEntries(entries, message) {
  const undone = undoneIds(message);
  return (Array.isArray(entries) ? entries : []).filter((e) => !undone.has(e.applicationId));
}

function undoneIds(message) {
  return new Set(getDamageApplications(message).filter((a) => a.undone).map((a) => a.applicationId));
}

const label = (key, used, days) => (days > 1 || used > 0 ? `${text(key)} ${used}/${days}` : text(key));

function rowHtml(row, state, undone, carrying) {
  const live = (entries) => entries.filter((e) => !undone.has(e.applicationId)).length;
  const last = row.checks.at(-1);
  const cfg = last ? COG_OUTCOME_CONFIG[last.outcome] : null;
  const badge = cfg
    ? `<span class="cog-check-degree ${escapeAttr(cfg.class)}"${last.total === null ? '' : ` data-tooltip-text="${escapeAttr(text('COG.HungerThirst.Total', { total: last.total }))}"`}>${escapeAttr(cfg.label)}</span>`
    : '';
  const btn = (action, key, tip, used) => `<button type="button" class="cog-hunger-btn" data-action="${escapeAttr(action)}" data-actor-uuid="${escapeAttr(row.actorUuid)}" data-gm-only="true" data-tooltip-text="${escapeAttr(text(tip))}">${escapeAttr(label(key, used, state.days))}</button>`;
  const plainBtn = (action, key, tip) => `<button type="button" class="cog-hunger-btn" data-action="${escapeAttr(action)}" data-actor-uuid="${escapeAttr(row.actorUuid)}" data-gm-only="true" data-tooltip-text="${escapeAttr(text(tip))}">${escapeAttr(text(key))}</button>`;
  const buttons = [
    btn(ACTIONS.check, 'COG.HungerThirst.Check', 'COG.HungerThirst.CheckTip', row.checks.length),
    btn(ACTIONS.hungry, 'COG.HungerThirst.Hungry', 'COG.HungerThirst.HungryTip', live(row.hungry)),
    btn(ACTIONS.thirsty, 'COG.HungerThirst.Thirsty', 'COG.HungerThirst.ThirstyTip', live(row.thirsty)),
    carrying.get(row.actorUuid)?.hunger ? plainBtn(ACTIONS.ate, 'COG.HungerThirst.Ate', 'COG.HungerThirst.AteTip') : '',
    carrying.get(row.actorUuid)?.thirst ? plainBtn(ACTIONS.drank, 'COG.HungerThirst.Drank', 'COG.HungerThirst.DrankTip') : ''
  ].join('');
  return `<div class="cog-hunger-row" data-actor-uuid="${escapeAttr(row.actorUuid)}"><span class="cog-hunger-name">${escapeAttr(row.name)}</span>${badge}<span class="cog-hunger-buttons">${buttons}</span></div>`;
}

/** Which privation Fatigued each row's crawler carries now, by actor uuid (the Ate and Drank buttons show on it). */
function carryingOf(state) {
  return new Map(state.rows.map((row) => [row.actorUuid, privationsCarried(resolveActorByUuid(row.actorUuid))]));
}

function cardHtml(state, undone = new Set()) {
  const carrying = carryingOf(state);
  const sweep = state.endedDay !== null;
  const tip = text(sweep ? 'COG.HungerThirst.SweepTip' : 'COG.HungerThirst.DialogTip');
  const first = state.endedDay - state.days + 2;
  const lede = !sweep ? ''
    : `<div class="cog-hunger-lede">${escapeAttr(state.days > 1
      ? text('COG.HungerThirst.DaysEnded', { from: first, to: state.endedDay + 1 })
      : text('COG.HungerThirst.DayEnded', { day: state.endedDay + 1 }))}</div>`;
  return `<div class="cog-chat-card cog-hunger-card">
    <div class="cog-hunger-title cog-bg-grad-accent-warning cog-text-on-fill" data-tooltip-text="${escapeAttr(tip)}"><i class="fa-solid fa-utensils"></i> ${escapeAttr(text('COG.HungerThirst.Title'))}</div>
    ${lede}${state.rows.map((row) => rowHtml(row, state, undone, carrying)).join('')}
  </div>`;
}

/** Rewrite the card: the state and the HTML rebuilt from it, together. */
export async function writeHungerThirst(message, rawState) {
  const state = sanitize(rawState);
  if (!state || typeof message?.update !== 'function') return null;
  return message.update({ content: cardHtml(state, undoneIds(message)), [flagPath(HUNGER_THIRST_FLAG)]: state });
}

/**
 * Post the card to the GMs (GM only): one row per actor.
 * @param {Actor[]} actors
 * @param {{ days?: number, endedDay?: number|null }} [options] `endedDay` is the day index of the last ended day; null on a card the GM posted from the dialog
 * @returns {Promise<ChatMessage|null>}
 */
export async function postHungerThirstCard(actors, { days = 1, endedDay = null } = {}) {
  if (!globalThis.game?.user?.isGM) return null;
  const state = sanitize({ days, endedDay, rows: (actors ?? []).map((a) => ({ actorUuid: a.uuid, name: a.name })) });
  if (!state?.rows.length) return null;
  const whisper = gmWhisper();
  return globalThis.ChatMessage.create(withFlags({
    speaker: { alias: text('COG.HungerThirst.Alias') },
    content: cardHtml(state),
    ...(whisper?.length ? { whisper } : {})
  }, { [HUNGER_THIRST_FLAG]: state })) ?? null;
}
