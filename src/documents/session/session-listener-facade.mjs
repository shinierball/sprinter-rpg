/**
 * Pure engine facade for `game.cog` Session Listener namespaces (`session`, `combat`,
 * `awardAchievement`, `builder`, `actors`), keeping all mechanics below the Rail 1 `src/hooks/` line.
 */
import { COGSessionEngine } from './session-engine.mjs';
import { COGCombatMetrics } from '../combat-metrics.mjs';
import { awardAchievement } from '../actor/achievement-award.mjs';
import { getCurrentFloor } from '../actor/actor-environment.mjs';
import { addPopularity } from '../actor/actor-popularity.mjs';
import { setItemEquipped } from '../item/enchantments.mjs';
import { addAiFavor } from '../../chat/actions/ai-favor-tally.mjs';
import { applyDamage } from '../actor/actor-health.mjs';
import { applyHealingBars } from '../actor/actor-conditions.mjs';
import { confirmHealing } from '../actor/healing.mjs';
import { isDead, isDyingDebuff } from '../actor/dying.mjs';
import { snapshotHpPools } from '../../utils/damage/damage-undo.mjs';
import { buildPayload } from '../../data/builders/item-payload.mjs';
import { describeVocabulary } from '../../utils/item-from-words/vocabulary.mjs';
import { checkDraft } from '../../utils/item-from-words/check-draft.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { readSourceStamp, setSourceStamp, carrySourceStamp, landItems } from '../../utils/content-source.mjs';
import { confirmRuleBreak } from '../../utils/rule-break.mjs';
import { catalogEntries } from '../../content/catalog-lookup.mjs';
import { itemIdentifier } from '../../utils/identifier.mjs';

const DEFAULT_AI_SOURCE = Object.freeze({ theme: 'homebrew', set: 'session-listener' });
const SYSTEM_PREFIX = 'system.';
const ALLOWED_ITEM_UPDATE_KEYS = Object.freeze(['rank', 'quantity', 'notes']);

function ensureGM() {
  if (globalThis.game?.user && !globalThis.game.user.isGM) {
    globalThis.ui?.notifications?.warn?.('Sprinter RPG | Only the GM can perform this action.');
    return false;
  }
  return true;
}

function resolveActor(ref) {
  if (!ref) return null;
  if (typeof ref === 'object' && (ref.id || ref.uuid || typeof ref.createEmbeddedDocuments === 'function')) return ref;
  if (typeof ref !== 'string') return null;
  return globalThis.game?.actors?.get?.(ref) ?? resolveActorByUuid(ref) ?? null;
}

function summarizeSession(session) {
  if (!session) return null;
  return {
    id: session.id,
    number: Number(session.number) || 1,
    title: session.title || '',
    status: session.status || 'active',
    party: session.party ?? null,
    createdAt: session.createdAt ?? null,
    endedAt: session.endedAt ?? null,
    trackedCrawlerIds: Array.isArray(session.trackedCrawlerIds) ? [...session.trackedCrawlerIds] : null,
    ledgerCount: Array.isArray(session.ledger) ? session.ledger.length : 0
  };
}

function summarizeActor(actor) {
  const hp = actor.system?.attributes?.hp || {};
  const mana = actor.system?.attributes?.mana || {};
  return {
    id: actor.id ?? null,
    uuid: actor.uuid ?? null,
    name: actor.name || '',
    type: actor.type || 'crawler',
    party: actor.system?.details?.party || '',
    level: Number(actor.system?.details?.level) || 1,
    hp: { value: Number(hp.value) || 0, max: Number(hp.max) || 0 },
    mana: { value: Number(mana.value) || 0, max: Number(mana.max) || 0 },
    gold: Number(actor.system?.currency?.gold) || 0,
    xp: Number(actor.system?.details?.xp?.value) || 0,
    aiFavor: Number(actor.system?.attributes?.aiFavor) || 0,
    popularity: Number(actor.system?.details?.popularity) || 0
  };
}

function snapshotCrawler(actor) {
  return {
    ...summarizeActor(actor),
    items: Array.from(actor.items ?? []).map((item) => ({
      id: item.id ?? null,
      name: item.name || '',
      type: item.type || '',
      identifier: itemIdentifier(item) || '',
      rank: item.system?.rank ?? null,
      quantity: item.system?.quantity ?? null,
      equipped: Boolean(item.system?.equipped)
    }))
  };
}

function stampAiSpec(spec, authorship = 'ai') {
  const copy = structuredClone(spec || {});
  if (!authorship || readSourceStamp(copy)) return copy;
  return setSourceStamp(copy, { ...DEFAULT_AI_SOURCE, authorship });
}

function activeCombatSummary() {
  const c = COGCombatMetrics.getCombat();
  if (!c) return null;
  return {
    id: c.id ?? null,
    name: c.name || c.scene?.name || 'Combat',
    round: Number(c.round) || 0,
    started: Boolean(c.started ?? Number(c.round) >= 1),
    combatants: Array.from(c.combatants ?? []).map((cb) => ({
      id: cb.id ?? null,
      actorId: cb.actorId ?? cb.actor?.id ?? null,
      actorUuid: cb.actorUuid ?? cb.actor?.uuid ?? null,
      name: cb.name || cb.actor?.name || '',
      isDefeated: Boolean(cb.isDefeated)
    }))
  };
}

function findSessionById(sessionId) {
  const sessions = COGSessionEngine.getAllSessions();
  const targetId = sessionId || COGSessionEngine.getActiveSessionId();
  return sessions.find((s) => s.id === targetId) ?? null;
}

function findCatalogByRefOrName(kind, identifier, name) {
  const pools = [
    ...(globalThis.game?.items ? Array.from(globalThis.game.items) : []),
    ...(kind ? catalogEntries(kind) : []),
    ...catalogEntries('items'),
    ...catalogEntries('skills'),
    ...catalogEntries('spells'),
    ...catalogEntries('buffs'),
    ...catalogEntries('debuffs'),
    ...catalogEntries('achievements')
  ];
  if (identifier) {
    const byId = pools.find((entry) => itemIdentifier(entry) === identifier || entry.id === identifier || entry._id === identifier);
    if (byId) return byId;
  }
  const needle = String(name || '').trim().toLowerCase();
  if (!needle) return null;
  return pools.find((entry) => String(entry?.name || '').trim().toLowerCase() === needle) ?? null;
}

/** The name the damage engine records a spoken HP loss under. */
const HP_LOSS_ATTACK_NAME = 'Session Listener';

/**
 * Evaluate raw sheet resource deltas (`hp`, `mana`, `gold`, `xp`) without silent clamping (Directive 2).
 * When a change would cross `0..max` or drop below `0`, returns `reasons` so the caller confirms a Rule Break.
 * Mana, gold and XP that would go below 0 are stored as 0 on that Rule Break (`stored` names those paths). Health is not in
 * `patch`: `hp` is the plan for the damage and healing engines (a loss is never a Rule Break; a heal past Max Health is).
 */
function planDirectResourcePatch(actor, deltas = {}) {
  const patch = {};
  const stored = {};
  const reasons = [];
  let hp = null;

  const delta = Number(deltas.hp) || 0; // a missing, zero or non-numeric change is no HP op: no engine call
  if (delta !== 0) {
    const cur = Number(actor.system?.attributes?.hp?.value) || 0;
    const max = Number(actor.system?.attributes?.hp?.max) || 0;
    const next = cur + delta;
    if (delta > 0 && max > 0 && next > max) reasons.push(`HP would become ${next} (max ${max}).`);
    hp = { delta, cur, max, next };
  }

  if (deltas.mana !== undefined && Number(deltas.mana) !== 0) {
    const cur = Number(actor.system?.attributes?.mana?.value) || 0;
    const max = Number(actor.system?.attributes?.mana?.max) || 0;
    const next = cur + (Number(deltas.mana) || 0);
    if (next < 0) reasons.push(`Mana would become ${next} (< 0); 0 is stored.`);
    else if (max > 0 && next > max) reasons.push(`Mana would become ${next} (max ${max}).`);
    patch['system.attributes.mana.value'] = Math.max(0, next);
    if (next < 0) stored['system.attributes.mana.value'] = 0;
  }

  if (deltas.gold !== undefined && Number(deltas.gold) !== 0) {
    const cur = Number(actor.system?.currency?.gold) || 0;
    const next = cur + (Number(deltas.gold) || 0);
    if (next < 0) reasons.push(`Gold would become ${next} (< 0); 0 is stored.`);
    patch['system.currency.gold'] = Math.max(0, next);
    if (next < 0) stored['system.currency.gold'] = 0;
  }

  let positiveXp = 0;
  if (deltas.xp !== undefined && Number(deltas.xp) !== 0) {
    const xpDelta = Number(deltas.xp) || 0;
    if (xpDelta > 0) {
      positiveXp = xpDelta;
    } else {
      const cur = Number(actor.system?.details?.xp?.value) || 0;
      const next = cur + xpDelta;
      if (next < 0) reasons.push(`XP would become ${next} (< 0); 0 is stored.`);
      patch['system.details.xp.value'] = Math.max(0, next);
      if (next < 0) stored['system.details.xp.value'] = 0;
    }
  }

  return { patch, stored, positiveXp, reasons, hp };
}

/**
 * Why the actor's schema cannot store a value (the field's own `integer`, `min`, `max`), or '' when it can. A value it cannot
 * store makes `actor.update` throw, so the op reports an error before its first write; a Rule Break that can never be applied
 * is never offered. `path` has no `system.` prefix.
 */
function unstorableReason(actor, path, value) {
  const field = actor.system?.constructor?.schema?.getField?.(path);
  if (!field) return '';
  if (!Number.isFinite(value)) return `${path} would become ${value}, which is not a number.`;
  if (field.integer && !Number.isInteger(value)) return `${path} would become ${value}, which is not a whole number.`;
  if (field.min != null && value < field.min) return `${path} would become ${value}; the sheet cannot store less than ${field.min}.`;
  if (field.max != null && value > field.max) return `${path} would become ${value}; the sheet cannot store more than ${field.max}.`;
  return '';
}

/** Every value an `adjustResources` op is about to write that the schema cannot store. */
function unstorableReasons(actor, patch, positiveXp, favorDelta, hp = null) {
  const writes = Object.entries(patch).map(([key, value]) => [key.startsWith(SYSTEM_PREFIX) ? key.slice(SYSTEM_PREFIX.length) : key, value]);
  if (positiveXp > 0) writes.push(['details.xp.value', (Number(actor.system?.details?.xp?.value) || 0) + positiveXp]);
  if (favorDelta) writes.push(['attributes.aiFavor', (Number(actor.system?.attributes?.aiFavor) || 0) + favorDelta]);
  const reasons = writes.map(([path, value]) => unstorableReason(actor, path, value)).filter(Boolean);
  // A loss reaches 0 through the damage engine whatever its size; only a fraction cannot be said. A heal's result is stored as is.
  if (hp?.delta < 0 && !Number.isInteger(hp.delta)) reasons.push(`attributes.hp.value would change by ${hp.delta}, which is not a whole number.`);
  if (hp?.delta > 0) {
    const reason = unstorableReason(actor, 'attributes.hp.value', hp.next);
    if (reason) reasons.push(reason);
  }
  return reasons;
}

/**
 * Everything one HP hit can write besides `hp.value`: the pools (`hp.temp`, `tempBars.*`) and the Dying countdown or death
 * (`tickDying`). A difference between two of these means the hit landed.
 */
function hpWriteSnapshot(actor) {
  const dying = Array.from(actor.items ?? []).filter(isDyingDebuff).map((i) => Number(i.system?.durationConfig?.remainingRounds) || 0);
  return { pools: snapshotHpPools(actor), dying, dead: isDead(actor) };
}

/**
 * Apply a spoken HP change through the engines: a loss through `applyDamage`, a heal through `applyHealingBars` with `flatHp`
 * (the `no-healing` gate was asked before the first write). A heal past Max Health, once its Rule Break is settled, is
 * stored as said after the engine has healed to the maximum.
 *
 * What a spoken loss is, exactly: the figure is final (`final: true`, Question 5175 d). No DR of any kind (Anti-Piercing gear
 * included), no "+N damage taken" row, no Health Bar factor and no resistance, immunity or vulnerability changes it. Temp HP and
 * Temp HP and general temporary bars absorb first (an element-limited or `passTag` pool takes typed damage only, so a spoken loss, which is
 * Physical, passes it by), and only whole Health Bars are removed, with the top slot a `topSlotAdd` row enlarges still counted (rounded down:
 * 6 said at 4 HP a bar costs 4). Side effects of
 * the engine: chat cards (Health cues, Dying and death), the target's hit windows, the Dying countdown, the undo record, combat
 * metrics or a `damage_taken` ledger entry (Question 5176); a mob at 0 dies with no kill credit unless an attacker is passed.
 * @param {Actor} actor
 * @param {{ delta: number, max?: number, next?: number }} hp the spoken change (negative loses HP)
 * @param {{ attackerActor?: Actor|null, combat?: Combat|null, attackName?: string, attackType?: string, applicationId?: string|null }} [hit]
 *   who dealt a loss and where it is logged (`combat.recordDamage`); the engine then writes the metrics once, the attacker's damage dealt too
 * @returns {Promise<{ receipt: object, engine: object|null }>} `receipt` is what the sheet now says (`before`, `after`, `requested`,
 *   `lost`, `tempLost`, `healed`); `engine` is the damage engine's result for a loss (null for a heal)
 */
async function applyHpChange(actor, hp, hit = {}) {
  const before = hpWriteSnapshot(actor);
  let engine = null;
  try {
    if (hp.delta < 0) {
      engine = await applyDamage(actor, -hp.delta, {
        final: true,
        interactive: false, // the kill side (Popularity, event triggers) opens no Rule Break dialog inside a bridge call
        attackName: HP_LOSS_ATTACK_NAME,
        ...Object.fromEntries(Object.entries(hit).filter(([, value]) => value !== undefined && value !== null))
      });
    } else {
      await applyHealingBars(actor, 0, { flatHp: hp.delta, healingChecked: true });
      if (hp.max > 0 && hp.next > hp.max) await actor.update({ 'system.attributes.hp.value': hp.next });
    }
  } catch (err) {
    // the engine can write and then throw in a later stage: anything it changed (Health, temp bars, the Dying countdown) has landed
    const landedState = hpWriteSnapshot(actor);
    err.hpLanded = JSON.stringify(landedState) !== JSON.stringify(before);
    err.hpReceipt = hpReceiptOf(before, landedState, hp.delta);
    throw err;
  }
  return { receipt: hpReceiptOf(before, hpWriteSnapshot(actor), hp.delta), engine };
}

/** What the sheet says between two `hpWriteSnapshot`s of one spoken change. */
function hpReceiptOf(before, after, requested) {
  return {
    before: before.pools.hp,
    after: after.pools.hp,
    requested,
    lost: Math.max(0, before.pools.hp - after.pools.hp),
    tempLost: Math.max(0, before.pools.temp - after.pools.temp),
    healed: Math.max(0, after.pools.hp - before.pools.hp)
  };
}

/**
 * Create the Session Listener API facade (`session`, `combat`, `awardAchievement`, `builder`, `actors`).
 * @param {{ createFromSpec?: Function }} [deps]
 */
export function createSessionListenerFacade({ createFromSpec } = {}) {
  const session = {
    list() {
      return COGSessionEngine.getAllSessions().map(summarizeSession);
    },
    async getActive({ createIfMissing = false } = {}) {
      if (createIfMissing) {
        if (!ensureGM()) return null;
        return summarizeSession(await COGSessionEngine.getActiveSession());
      }
      const sessions = COGSessionEngine.getAllSessions();
      const activeId = COGSessionEngine.getActiveSessionId();
      const found = sessions.find((s) => s.id === activeId && s.status === 'active')
        || sessions.find((s) => s.status === 'active')
        || null;
      return summarizeSession(found);
    },
    async create(opts = {}) {
      if (!ensureGM()) return null;
      return summarizeSession(await COGSessionEngine.createSession(opts));
    },
    getRoster(sessionId = null) {
      return COGSessionEngine.getPartyCrawlers({ sessionId, trackedOnly: true }).map(summarizeActor);
    },
    async recordEvents(events = [], sessionId = null) {
      if (!ensureGM()) return [];
      const created = await COGSessionEngine.batchCreateEvents(events, sessionId);
      return structuredClone(created ?? []);
    },
    getSummary(sessionId = null) {
      const found = findSessionById(sessionId);
      if (!found) return null;
      return {
        session: summarizeSession(found),
        crawlers: structuredClone(found.crawlers || {}),
        summary: structuredClone(found.summary || {}),
        recentLedger: structuredClone((found.ledger || []).slice(-50))
      };
    }
  };

  const combat = {
    getActiveSummary: activeCombatSummary,
    getMetrics(combatId = null) {
      const c = COGCombatMetrics.getCombat(combatId);
      return c ? structuredClone(COGCombatMetrics.getMetrics(c)) : {};
    },
    /**
     * One spoken hit that has a target: the damage engine takes the figure as final (Question 5175 d) from the attacker, loses the HP and
     * writes the metrics once (the attacker's damage dealt, the target's damage taken, kills; out of combat the session ledger).
     * `applyHp: false` (default true) only logs the hit, the old behaviour, for a hit whose HP is already on the sheet. A hit with no
     * resolvable target has no HP to lose and is logged for the attacker as before (in combat only: out of combat it returns `logged: false`).
     * `lethal` is honoured on that log-only path; when HP is applied the engine decides the kill and `lethalSaid` / `killed` tell the caller.
     * @returns {Promise<object>} the metrics result (`logged`, `combatId`, `totalDamage`, ...), plus `hp` (the `adjustResources` receipt)
     *   when HP was applied. A write that landed and then threw returns `partial: true` and `error`, so a retry does not lose the HP twice.
     */
    async recordDamage(params = {}) {
      if (!ensureGM()) return { logged: false, reason: 'not-gm' };
      const attackerActor = params.attackerActor ?? resolveActor(params.attackerUuid || params.attackerId);
      const targetActor = params.targetActor ?? resolveActor(params.targetUuid || params.targetId);
      const targetCombat = params.combat ?? (params.combatId ? COGCombatMetrics.getCombat(params.combatId) : null);
      const amount = Math.max(0, Math.floor(Number(params.actualDamage) || 0));
      if (!targetActor || params.applyHp === false || amount === 0) {
        return COGCombatMetrics.recordActualDamage({ ...params, combat: targetCombat, attackerActor, targetActor });
      }
      const hit = { attackerActor, combat: targetCombat, attackName: params.attackName, attackType: params.attackType, applicationId: params.applicationId };
      let landed;
      try {
        landed = await applyHpChange(targetActor, { delta: -amount }, hit);
      } catch (err) {
        if (!err?.hpLanded) throw err;
        const { hpReceipt } = err;
        return { logged: true, partial: true, error: err?.message || String(err), actualDamage: hpReceipt.lost + hpReceipt.tempLost, hp: hpReceipt };
      }
      // `logged` is true when the hit landed: out of combat the engine wrote the ledger entry, not the Combat flag (`reason` then says why)
      return {
        ...landed.engine?.loggedMetrics, logged: true, actualDamage: landed.engine?.actualDamage ?? 0, hp: landed.receipt,
        // Question 5181: a spoken kill does not raise the figure; the engine decides, and the result says so
        lethalSaid: params.lethal === true, killed: Boolean(landed.engine?.isLethal)
      };
    }
  };

  const awardAchievementEntry = async (actorRef, data, opts = {}) => {
    if (!ensureGM()) return null;
    const actor = resolveActor(actorRef);
    if (!actor) return null;
    const res = await awardAchievement(actor, data, { interactive: false, ...opts });
    if (!res) return null;
    return {
      itemId: res.item?.id ?? null,
      uuid: res.item?.uuid ?? null,
      name: res.item?.name ?? data?.name ?? '',
      boxes: structuredClone(res.boxes ?? []),
      declined: Boolean(res.declined)
    };
  };

  const builder = {
    describeVocabulary(opts = {}) {
      return describeVocabulary({ includeExtended: true, ...opts });
    },
    validateDraft(draftOrType, maybeDraftOrOpts, maybeOpts) {
      if (typeof draftOrType === 'string') {
        const opts = maybeOpts && typeof maybeOpts === 'object' ? maybeOpts : {};
        return checkDraft(maybeDraftOrOpts, { allowExtended: true, expectedType: draftOrType, ...opts });
      }
      const opts = maybeDraftOrOpts && typeof maybeDraftOrOpts === 'object' ? maybeDraftOrOpts : {};
      return checkDraft(draftOrType, { allowExtended: true, ...opts });
    },
    buildPayload(type, spec = {}, opts = {}) {
      return buildPayload(type, spec, opts);
    },
    async createItem(type, spec = {}, { actor = null, actorId = null, actorUuid = null, openSheet = false, interactive = false, authorship = 'ai', options = {} } = {}) {
      if (!ensureGM() || typeof createFromSpec !== 'function') return null;
      const targetActor = resolveActor(actor ?? actorUuid ?? actorId);
      const stampedSpec = stampAiSpec(spec, authorship);
      const created = await createFromSpec(type, stampedSpec, { actor: targetActor, openSheet, interactive, options });
      if (!created) return null;
      return {
        id: created.id ?? null,
        uuid: created.uuid ?? null,
        name: created.name || '',
        type: created.type || type,
        actorId: targetActor?.id ?? null
      };
    }
  };

  const actors = {
    snapshotRoster({ sessionId = null, trackedOnly = false, includeCatalog = true } = {}) {
      const targetSessionId = sessionId || COGSessionEngine.getActiveSessionId();
      const crawlers = COGSessionEngine.getPartyCrawlers({ sessionId: targetSessionId, trackedOnly }).map(snapshotCrawler);
      const catalogIndex = {};
      if (includeCatalog) {
        for (const kind of ['skills', 'spells', 'items', 'buffs', 'debuffs', 'achievements']) {
          catalogIndex[kind] = catalogEntries(kind).map((entry) => ({
            identifier: itemIdentifier(entry) || '',
            name: entry?.name || '',
            type: entry?.type || ''
          }));
        }
      }
      return {
        floor: getCurrentFloor(),
        activeSessionId: targetSessionId ?? null,
        crawlers,
        activeCombat: activeCombatSummary(),
        catalogIndex
      };
    },
    async applyUpdates(actorRef, ops = [], { ruleBreak = false, interactive = false } = {}) {
      if (!ensureGM()) return { ok: false, needsRuleBreak: false, ruleBreakReasons: [], actorId: null, applied: [], errors: ['GM permission required'] };
      const actor = resolveActor(actorRef);
      if (!actor) return { ok: false, needsRuleBreak: false, ruleBreakReasons: [], actorId: null, applied: [], errors: ['Actor not found'] };
      const applied = [];
      const errors = [];
      const ruleBreakReasons = [];
      let needsRuleBreak = false;

      const opList = Array.isArray(ops) ? ops : [];
      for (const [index, op] of opList.entries()) {
        if (!op || typeof op !== 'object') continue;
        // `index` is the op's place in the list the caller sent, so a caller can resend only the ops that were not applied
        const markApplied = (entry) => applied.push({ ...entry, index });
        // the fields an op has already written, so a throw after a first write still tells the caller not to resend the op
        let landed = null;
        try {
          if (op.op === 'embedCatalogItem') {
            const def = findCatalogByRefOrName(op.kind, op.identifier, op.name);
            if (!def) {
              errors.push(`Catalog entry not found: ${op.identifier || op.name || 'unknown'}`);
              continue;
            }
            const rawSystem = typeof def.toObject === 'function' ? def.toObject().system : structuredClone(def.system || {});
            const spec = {
              name: def.name,
              img: def.img,
              system: {
                ...rawSystem,
                ...(op.quantity !== undefined ? { quantity: op.quantity } : {}),
                ...(op.rank !== undefined ? { rank: op.rank } : {}),
                ...(op.equipped !== undefined ? { equipped: Boolean(op.equipped) } : {})
              }
            };
            const payload = carrySourceStamp(
              buildPayload(def.type || op.type || 'gear', spec, { delegate: false }),
              def
            );
            const [landed] = landItems([payload]);
            const created = (await actor.createEmbeddedDocuments('Item', [landed]))?.[0];
            markApplied({ op: op.op, itemId: created?.id ?? null, name: created?.name ?? def.name });
          } else if (op.op === 'createEmbeddedItem') {
            if (typeof createFromSpec !== 'function') {
              errors.push('Item creator unavailable');
              continue;
            }
            const stampedSpec = stampAiSpec(op.spec || {}, op.authorship ?? 'ai');
            const created = await createFromSpec(op.type || 'gear', stampedSpec, { actor, openSheet: false, interactive });
            if (!created) {
              errors.push(`Could not create embedded ${op.type || 'item'}`);
              continue;
            }
            markApplied({ op: op.op, itemId: created.id ?? null, name: created.name || '' });
          } else if (op.op === 'updateItem') {
            const items = Array.from(actor.items ?? []);
            const item = items.find((i) => (op.itemId && i.id === op.itemId) || (op.identifier && itemIdentifier(i) === op.identifier));
            if (!item) {
              errors.push(`Embedded item not found: ${op.itemId || op.identifier || 'unknown'}`);
              continue;
            }
            const opRuleBreak = Boolean(ruleBreak || op.ruleBreak);
            const fields = [];
            landed = fields;
            if (op.changes?.equipped !== undefined) {
              const equippedOk = await setItemEquipped(item, Boolean(op.changes.equipped), {
                interactive,
                ruleBreak: opRuleBreak
              });
              if (!equippedOk) {
                needsRuleBreak = true;
                ruleBreakReasons.push(`Equipping "${item.name}" failed gear fit, slot, or requirement rules.`);
                continue;
              }
              fields.push('system.equipped');
            }
            const patch = {};
            for (const key of ALLOWED_ITEM_UPDATE_KEYS) {
              if (op.changes?.[key] !== undefined) patch[`system.${key}`] = op.changes[key];
            }
            if (op.changes?.charges?.value !== undefined) patch['system.charges.value'] = op.changes.charges.value;
            if (Object.keys(patch).length) {
              await item.update(patch);
              fields.push(...Object.keys(patch));
            }
            markApplied({ op: op.op, itemId: item.id ?? null, fields, ruleBreak: opRuleBreak });
          } else if (op.op === 'adjustResources') {
            const deltas = op.deltas || {};
            const opRuleBreak = Boolean(ruleBreak || op.ruleBreak);
            const { patch, stored, positiveXp, reasons, hp } = planDirectResourcePatch(actor, deltas);
            let brokeRule = opRuleBreak && reasons.length > 0;
            const favorDelta = Number(deltas.favor) || 0;

            // Checks that no Rule Break can lift come first and write nothing: XP only for a crawler, and every value must be
            // one the actor's schema can store (otherwise a write would throw midway, after earlier writes had landed).
            if (positiveXp > 0 && actor.type !== 'crawler') {
              errors.push(`XP can only be awarded to a crawler; ${actor.name} is a ${actor.type}.`);
              continue;
            }
            const unstorable = unstorableReasons(actor, patch, positiveXp, favorDelta, hp);
            if (unstorable.length) {
              errors.push(`adjustResources: ${unstorable.join(' ')}`);
              continue;
            }

            if (reasons.length > 0 && !opRuleBreak) {
              const confirmRes = await confirmRuleBreak({
                title: 'Rule Break: Resource Limit',
                message: `${actor.name}: ${reasons.join(' ')} Apply anyway as a Rule Break?`,
                options: { interactive, ruleBreak: false }
              });
              if (!confirmRes.confirmed) {
                needsRuleBreak = true;
                ruleBreakReasons.push(...reasons);
                continue;
              }
              brokeRule = true;
            }
            // A bearer of no-healing is asked before any write too (a heal is refused or confirmed here, never half done)
            if (hp?.delta > 0) {
              const gate = await confirmHealing(actor, { interactive, ruleBreak: opRuleBreak });
              if (!gate.proceed) {
                needsRuleBreak = true;
                ruleBreakReasons.push(`${actor.name} cannot be healed; confirm Rule Break to heal.`);
                continue;
              }
              if (gate.ruleBreak) brokeRule = true;
            }

            // The one refusable write (a favor gain barred for the day asks first) goes first; after it the writes can only throw
            // on a fault the checks above cannot see, and then the catch below reports what landed so a retry skips this op.
            const appliedFields = [];
            landed = appliedFields;
            if (favorDelta !== 0) {
              const favorOk = await addAiFavor(
                actor,
                favorDelta,
                op.reason || 'Session Listener update',
                { interactive, ruleBreak: opRuleBreak, onRuleBreak: () => { brokeRule = true; } }
              );
              if (!favorOk) {
                needsRuleBreak = true;
                ruleBreakReasons.push(`AI Favor for ${actor.name} is barred for today; confirm Rule Break to award.`);
                continue;
              }
              appliedFields.push('system.attributes.aiFavor');
            }
            // Health next, before the patch writes: the engine call is the likeliest to fail, and a failure after favor landed
            // reports favor (and any Health that moved) as landed, so a resend skips them
            let hpReceipt = null;
            if (hp) {
              try {
                ({ receipt: hpReceipt } = await applyHpChange(actor, hp));
              } catch (err) {
                if (err.hpLanded) appliedFields.push('system.attributes.hp.value');
                throw err;
              }
              appliedFields.push('system.attributes.hp.value');
            }
            if (Object.keys(patch).length) {
              await actor.update(patch);
              appliedFields.push(...Object.keys(patch));
            }
            if (positiveXp > 0) {
              // the one XP award path: Levels and the Stat points they bank
              await actor.awardExperience(positiveXp, { notify: false });
              appliedFields.push('system.details.xp.value');
            }
            if (deltas.popularity !== undefined && Number(deltas.popularity) !== 0) {
              await addPopularity(actor, Number(deltas.popularity), op.reason || 'Session Listener update');
              appliedFields.push('system.details.popularity');
            }
            markApplied({
              op: op.op,
              fields: appliedFields,
              ruleBreak: brokeRule,
              ...(hpReceipt ? { hp: hpReceipt } : {}),
              ...(brokeRule && Object.keys(stored).length ? { stored } : {})
            });
          } else if (op.op === 'awardAchievement') {
            const opRuleBreak = Boolean(ruleBreak || op.ruleBreak);
            const res = await awardAchievement(actor, op.data, {
              repeatable: op.repeatable ?? false,
              ruleBreak: opRuleBreak,
              interactive
            });
            if (!res) {
              errors.push(`Achievement award failed: ${op.data?.name || 'Achievement'}`);
              continue;
            }
            if (res.declined) {
              needsRuleBreak = true;
              ruleBreakReasons.push(`Achievement "${op.data?.name || 'Achievement'}" was already awarded; confirm Rule Break to award again.`);
              continue;
            }
            markApplied({ op: op.op, itemId: res.item?.id ?? null, boxes: (res.boxes ?? []).length });
          } else {
            errors.push(`Unknown actor update op: ${String(op.op)}`);
          }
        } catch (err) {
          errors.push(`${String(op.op)}: ${err?.message || err}${landed?.length ? ` (already applied: ${landed.join(', ')})` : ''}`);
          // a partly written op counts as applied: resending it would write those fields twice
          if (landed?.length) markApplied({ op: op.op, fields: [...landed], partial: true });
        }
      }

      return {
        ok: errors.length === 0 && !needsRuleBreak,
        needsRuleBreak,
        ruleBreakReasons,
        actorId: actor.id ?? null,
        applied,
        errors
      };
    }
  };

  return { session, combat, awardAchievement: awardAchievementEntry, builder, actors };
}
