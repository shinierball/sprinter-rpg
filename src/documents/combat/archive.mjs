/**
 * Archived combats: the encounter record built when a combat ends (metadata, combatants, round history, metrics)
 * and the `archivedCombats` world setting that keeps them.
 */

import { SYSTEM_ID } from '../../constants.mjs';
import { isMobCombatant, combatantActor } from './combatants.mjs';
import { metricsOf, roundHistoryOf } from './combat-flags.mjs';
import { COG_ACTION_TYPES } from './action-ledger.mjs';
import { carriesNoReward } from '../../utils/imbalance/no-reward.mjs';
import { registerStoredCopy } from '../../utils/migrations/stored-copies.mjs';

/** World setting: the archived combats. */
export const ARCHIVED_COMBATS_SETTING = 'archivedCombats';
// Each archived record keeps copies of the combat's round-history and metrics flags.
registerStoredCopy({ of: 'Combat.base', at: 'setting:archivedCombats' });

/**
 * Snapshot and archive a combat encounter to permanent world storage.
 * Preserves encounter metadata, combatants, round history, and AI metrics.
 * @param {object} combat
 * @returns {Promise<object>} The archived encounter record
 */
export async function archiveCombat(combat) {
  await combat.snapshotRoundActions(combat.round || 1);

  const metrics = metricsOf(combat);
  const roundHistory = roundHistoryOf(combat);
  const scene = combat.scene || (globalThis.game?.scenes?.get ? globalThis.game.scenes.get(combat.sceneId) : null);

  const combatantsData = Array.from(combat.combatants || []).map(c => {
    const actor = combatantActor(c);
    const isMob = isMobCombatant(c);
    const actorMetrics = metrics[c.actorId] || {};

    // Tally action counts across all rounds in roundHistory
    const actionCategories = { damage: 0, tactical: 0, defensive: 0, buff: 0, utility: 0 };
    for (const roundData of Object.values(roundHistory)) {
      const rAct = roundData?.[c.id];
      if (rAct?.slots && Array.isArray(rAct.slots)) {
        for (const s of rAct.slots) {
          if (!s) continue;
          const cat = s.category || COG_ACTION_TYPES[s.type]?.category || (s.isAttack ? 'damage' : 'utility');
          if (actionCategories[cat] !== undefined) {
            actionCategories[cat]++;
          } else {
            actionCategories.utility++;
          }
        }
      }
    }

    return {
      id: c.id,
      name: c.name,
      actorId: c.actorId,
      img: c.img || actor?.img || 'icons/svg/mystery-man.svg',
      type: actor?.type || (isMob ? 'npc' : 'crawler'),
      isMob,
      // Remembered how the mob pays: a stream arrival adds no experience, and a record saved before has no key and pays
      noReward: isMob && carriesNoReward(actor),
      // Remembered so a player's view of the record can drop a combatant that was hidden when it was saved.
      hidden: Boolean(c.hidden),
      isDefeated: Boolean(c.isDefeated),
      level: Number(actor?.system?.details?.level) || 1,
      xpValue: Number(actor?.system?.details?.xpValue) || 0,
      hp: actor?.system?.attributes?.hp?.value ?? null,
      maxHp: actor?.system?.attributes?.hp?.max ?? null,
      actions: combat.getCombatantActions(c),
      damageDealt: actorMetrics.totalDamage || 0,
      damageTaken: actorMetrics.damageTaken || 0,
      actionCategories,
      highestHit: actorMetrics.highestHit || 0,
      kills: actorMetrics.kills || 0
    };
  });

  const archiveRecord = {
    id: combat.id || ('archived-' + Date.now()),
    name: combat.name || (scene ? `${scene.name} Encounter` : 'Dungeon Encounter'),
    timestamp: Date.now(),
    dateString: new Date().toLocaleString(),
    sceneId: combat.sceneId || null,
    sceneName: scene?.name || 'Unknown Scene',
    totalRounds: Math.max(1, combat.round || 1),
    isSurpriseRound: combat.isSurpriseRound,
    combatants: combatantsData,
    roundHistory,
    metrics: {
      ...metrics,
      totalDamageDealt: metrics.totalDamageDealt || 0,
      mvp: metrics.mvp || null,
      awards: metrics.awards || [],
      events: metrics.events || []
    }
  };

  await saveArchivedCombat(archiveRecord);
  return archiveRecord;
}

const ENTRY_ID_KEYS = ['actorId', 'recipientId', 'combatantId', 'id'];
const ENTRY_NAME_KEYS = ['name', 'recipientName', 'actorName'];

/**
 * A record's metrics as a player may see them: the MVP, awards and events that name a hidden combatant, and a hidden
 * combatant's own tally, are dropped. An entry that carries an id is judged by the id, one that carries only a name by the name.
 * @param {object} metrics
 * @param {Array<object>} hidden The combatants the viewer may not see (`id`, `actorId`, `name`)
 * @returns {object}
 */
export function metricsWithoutHidden(metrics, hidden) {
  if (!metrics || !hidden?.length) return metrics;
  const ids = new Set(hidden.flatMap(c => [c.id, c.actorId]).filter(Boolean));
  const names = new Set(hidden.map(c => c.name).filter(Boolean));
  const namesHidden = (entry) => {
    if (!entry || typeof entry !== 'object') return false;
    const idKey = ENTRY_ID_KEYS.find(k => entry[k]);
    if (idKey) return ids.has(entry[idKey]);
    return ENTRY_NAME_KEYS.some(k => names.has(entry[k]));
  };
  const out = {};
  for (const [key, value] of Object.entries(metrics)) {
    if (ids.has(key)) continue;
    out[key] = Array.isArray(value) ? value.filter(e => !namesHidden(e)) : value;
  }
  if (namesHidden(metrics.mvp)) out.mvp = null;
  return out;
}

/**
 * Retrieve all permanently archived combats from world storage.
 * @returns {Array<object>}
 */
export function getArchivedCombats() {
  try {
    return globalThis.game?.settings?.get?.(SYSTEM_ID, ARCHIVED_COMBATS_SETTING) || [];
  } catch {
    return [];
  }
}

/**
 * Save or update an archived combat record in world storage.
 * @param {object} record
 * @returns {Promise<Array<object>>}
 */
export async function saveArchivedCombat(record) {
  if (!globalThis.game?.settings) return [];
  const existing = getArchivedCombats();
  const updated = [record, ...existing.filter(e => e.id !== record.id)];
  if (globalThis.game?.user && globalThis.game.user.isGM === false) return existing;
  await globalThis.game.settings.set(SYSTEM_ID, ARCHIVED_COMBATS_SETTING, updated);
  return updated;
}

/**
 * Delete an archived combat record by ID.
 * @param {string} id
 * @returns {Promise<Array<object>>}
 */
export async function deleteArchivedCombat(id) {
  if (!globalThis.game?.settings) return [];
  const existing = getArchivedCombats();
  const updated = existing.filter(e => e.id !== id);
  if (globalThis.game?.user && globalThis.game.user.isGM === false) return existing;
  await globalThis.game.settings.set(SYSTEM_ID, ARCHIVED_COMBATS_SETTING, updated);
  return updated;
}

/**
 * Clear all archived combats.
 * @returns {Promise<Array<object>>}
 */
export async function clearArchivedCombats() {
  if (!globalThis.game?.settings) return [];
  if (!globalThis.game?.user || globalThis.game.user.isGM !== false) {
    await globalThis.game.settings.set(SYSTEM_ID, ARCHIVED_COMBATS_SETTING, []);
  }
  return [];
}
