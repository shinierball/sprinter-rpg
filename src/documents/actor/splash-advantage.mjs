/**
 * The Advantage a token in an area's Splash has on its Evade (core p. 84 Splash; the p. 636 shield gives everyone caught in
 * the Splash Advantage on their Evade). The placed Region of the splash carries the labels of the attacker's rows that
 * grant it (`area.splashAdvantage`, stamped at placement); an Evade finds its Regions through the attack card it answers
 * (the card whose Place Area made them, or the cast card a spell's hit card names).
 */
import { langText } from '../../utils/lang-text.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { registerRelayAction, requestRelay, isNoGmReason } from '../../utils/gm-relay.mjs';
import { messageById } from '../../utils/card/recent-cards.mjs';
import { collectAreaBonus } from '../../utils/area/area-bonus.mjs';
import { areaFlagsOf, areaRegionsForMessages, findAreaRegions, splashStanding } from '../../utils/area/region-shapes.mjs';
import { areaNeighbourRow } from '../../utils/area/area-targeting.mjs';
import { attackCardOf, attackerUuidOf, attackerIdOf, castMessageIdOf, targetResultsOf, TARGET_RESULTS_PATH } from '../../utils/combat/card-flags.mjs';
import { readCheckRecord, effectiveCheck, checkRecordPath } from '../../utils/roll/check-assists.mjs';
import { rejudgedCalledPlays } from '../../utils/roll/check-offers.mjs';
import { classifyAttackOutcome } from '../../utils/combat/interrupts.mjs';
import { canModifyMessage, damageCardAnswers } from '../../chat/damage-applications.mjs';
import { findHolderToken } from './area-relay.mjs';
import { ownsAuraSource } from './aura-relay.mjs';
import { mobDifficultyShift, MOB_QUALITIES } from './attack-targets.mjs';

const KEY = 'COG.SplashAdvantage';

/** What reaches a target standing in an area's Splash ring (core p. 83: half the damage, before its own Evade halves it again). */
export const SPLASH_DAMAGE_FACTOR = 0.5;

/** Localised text of the Splash Advantage (the Evade reason and the unmeasured note), English when no catalogue is loaded. */
export const splashText = langText({
  [`${KEY}.Reason`]: 'In the Splash ({label})',
  [`${KEY}.NotMeasured`]: 'Splash not measured: no area placed for this attack'
});

/** The attacker an attack card names (by uuid, else by actor id). */
function attackerOf(card) {
  const uuid = attackerUuidOf(card);
  return (uuid ? resolveActorByUuid(uuid) : null) ?? globalThis.game?.actors?.get?.(attackerIdOf(card)) ?? null;
}

/**
 * What the Splash gives an evader of an area attack card.
 * @param {{ attackCard: object|null, evader: object }} p
 * @returns {{ standing: 'core'|'splash'|null, labels: string[], unmeasured: boolean }} `labels` are the granting rows' names
 *   (only when the evader stands in the splash); `unmeasured` is true when no area was placed for the card though the
 *   attacker's gear would grant the Advantage
 */
export function splashAdvantageFor({ attackCard, evader } = {}) {
  const none = { standing: null, labels: [], unmeasured: false };
  if (!attackCard) return none;
  const messageIds = [attackCard.id, castMessageIdOf(attackCard)];
  const found = sceneOfPlacedArea(messageIds, evader);
  const scene = found?.scene ?? globalThis.canvas?.scene;
  if (!scene) return none;
  const regions = found?.regions ?? areaRegionsForMessages(scene, messageIds);
  if (!regions.length) {
    const item = attackCardOf(attackCard)?.attackItemUuid ? globalThis.fromUuidSync?.(attackCardOf(attackCard).attackItemUuid) : null;
    const attacker = attackerOf(attackCard);
    const owed = attacker && item ? collectAreaBonus(attacker, item).evadeAdvantage.length > 0 : false;
    return { ...none, unmeasured: owed };
  }
  const token = findHolderToken(scene, evader);
  if (!token) return none;
  const { standing, region } = splashStanding(token, regions);
  const labels = standing === 'splash' ? (areaFlagsOf(region)?.splashAdvantage ?? []).filter((l) => typeof l === 'string' && l) : [];
  return { standing, labels, unmeasured: false };
}

/**
 * The scene a card's placed area lives on, found from the data and not from the viewer (a player's Apply is written by the
 * GM's client, which may view another scene): the scene the evader's token stands on when it holds Regions for the card,
 * else a scene that holds them and the evader's token, else any scene that holds them.
 * @returns {{ scene: object, regions: object[] }|null} null when no scene holds Regions for the card
 */
function sceneOfPlacedArea(messageIds, evader) {
  const own = evader?.token?.parent ?? null;
  const known = new Set([own, globalThis.canvas?.scene, ...Array.from(globalThis.game?.scenes ?? [])].filter(Boolean));
  const holding = [...known].map((scene) => ({ scene, regions: areaRegionsForMessages(scene, messageIds) })).filter((c) => c.regions.length);
  return holding.find((c) => c.scene === own) ?? holding.find((c) => findHolderToken(c.scene, evader)) ?? holding[0] ?? null;
}

// -- Mob victims (10.21d3) -------------------------------------------------------------------------------------

/** Relay action: the GM re-judges the attack card for a splash a player placed. */
const SPLASH_REJUDGE_RELAY = 'splashRejudge';

/** The splash Region of a placed group that grants the Advantage, or null. */
function grantingSplashOf(regions) {
  return (regions ?? []).find((r) => {
    const flags = areaFlagsOf(r);
    return flags?.role === 'splash' && Array.isArray(flags.splashAdvantage) && flags.splashAdvantage.some((l) => typeof l === 'string' && l);
  }) ?? null;
}

/** How much one more Advantage reason raises a mob's Evade Difficulty: 5 only when its net Advantage is not already positive (book p. 60). */
function splashShiftOf(mob, attacker) {
  const before = mobDifficultyShift(mob, MOB_QUALITIES.evade, { attacker }).shift;
  const after = mobDifficultyShift(mob, MOB_QUALITIES.evade, { attacker, options: { advantage: true } }).shift;
  return after - before;
}

/**
 * What placing an area from an attack card changes on that card, as an update for `message.update`, or null when nothing.
 * A mob never rolls Evade: its Difficulty is on the card, so each mob row whose token stands in the splash gets one more
 * Advantage reason (Difficulty +5 unless it already has Advantage on its Evade), kept as `dc` on the record target with the
 * Difficulty it was rolled at (`dcRolled`) and `splash: true`; a row already marked is left alone, so a second placement never
 * shifts it twice. Under the book's one-foe rule (core p. 83) only the chosen foe's row is judged and its neighbours take its
 * verdict (`areaNeighbourRow`): their record rows carry the foe's Difficulty and bonus so `effectiveCheck` agrees.
 * @param {object} message the attack card
 * @param {object[]} regions the placed group's Regions
 * @returns {{ update: object, rows: number[] }|null} `rows`: the record target indexes whose Difficulty moved or was marked
 */
function splashRejudgePlan(message, regions) {
  const record = readCheckRecord(message);
  if (!record || record.kind !== 'attack' || !record.targets.length) return null;
  const attacker = resolveActorByUuid(record.rollerUuid);
  const splash = grantingSplashOf(regions);
  if (!attacker || attacker.type === 'mob' || !splash) return null;
  const scene = splash.parent;
  const flagged = targetResultsOf(message);
  const cardRows = Array.isArray(flagged) && flagged.length === record.targets.length ? flagged : null;
  const foeIndex = cardRows ? cardRows.findIndex((r) => r?.areaFoe === true) : -1;
  const targets = record.targets.map((t) => ({ ...t }));
  const judged = [];
  for (const i of foeIndex >= 0 ? [foeIndex] : targets.keys()) {
    const target = targets[i];
    if (target.splash === true || target.dc === null) continue;
    const mob = resolveActorByUuid(target.actorUuid);
    const token = mob?.type === 'mob' ? findHolderToken(scene, mob) : null;
    if (!token || splashStanding(token, regions).standing !== 'splash') continue;
    target.dcRolled = target.dc;
    target.dc += splashShiftOf(mob, attacker);
    target.splash = true;
    judged.push(i);
  }
  if (!judged.length) return null;
  if (foeIndex >= 0) {
    for (const [i, t] of targets.entries()) if (i !== foeIndex) { t.dc = targets[foeIndex].dc; t.bonus = targets[foeIndex].bonus; }
  }
  const next = { ...record, targets };
  const eff = effectiveCheck(next);
  const verdict = (i) => classifyAttackOutcome(eff.targets[i].total, targets[i].dc, record.d20, record.naturals);
  const update = { [checkRecordPath('targets')]: targets };
  if (cardRows) {
    const foeRow = foeIndex >= 0 ? { ...cardRows[foeIndex], targetDC: targets[foeIndex].dc, ...verdict(foeIndex) } : null;
    update[TARGET_RESULTS_PATH] = cardRows.map((row, i) => {
      if (foeRow) {
        if (i === foeIndex) return { ...row, targetDC: foeRow.targetDC, isHit: foeRow.isHit, diff: foeRow.diff, outcome: foeRow.outcome };
        const { isHit, diff, outcome } = areaNeighbourRow({ ...row }, foeRow);
        return { ...row, isHit, diff, outcome };
      }
      if (!judged.includes(i)) return row;
      const { isHit, diff, outcome } = verdict(i);
      return { ...row, targetDC: targets[i].dc, isHit, diff, outcome };
    });
  }
  // Called Plays are re-judged on the unassisted roll against the first target until a damage card answers the check, as a Difficulty set by the GM does.
  if (!damageCardAnswers(message)) {
    for (const [id, destination] of Object.entries(rejudgedCalledPlays(next))) {
      if (record.assists.find((a) => a.id === id)?.appliedTo !== destination) update[checkRecordPath(`assists.${id}.appliedTo`)] = destination;
    }
  }
  return { update, rows: judged };
}

/** The GM, an owner of the actor that rolled the attack, or an owner of the item the area was placed from. */
function maySplashRejudge(message, regions, user) {
  if (!user) return false;
  if (user.isGM) return true;
  const roller = resolveActorByUuid(readCheckRecord(message)?.rollerUuid);
  if (roller?.testUserPermission?.(user, 'OWNER')) return true;
  return regions.some((r) => ownsAuraSource(areaFlagsOf(r)?.sourceItemUuid ?? '', user));
}

/** The message and placed group a relay payload names; the Regions must belong to that card. */
function resolveRejudgeRequest(payload) {
  const message = messageById(payload?.messageId);
  const scene = typeof payload?.sceneUuid === 'string' && payload.sceneUuid ? globalThis.fromUuidSync?.(payload.sceneUuid) : null;
  if (!message || scene?.documentName !== 'Scene' || typeof payload?.groupId !== 'string' || !payload.groupId) return null;
  const regions = findAreaRegions(scene, { groupId: payload.groupId }).filter((r) => areaFlagsOf(r)?.messageId === message.id);
  return regions.length ? { message, regions } : null;
}

registerRelayAction(SPLASH_REJUDGE_RELAY, {
  authorize(payload, user) {
    const req = resolveRejudgeRequest(payload);
    return req !== null && maySplashRejudge(req.message, req.regions, user);
  },
  async apply(payload) {
    const req = resolveRejudgeRequest(payload);
    const plan = req ? splashRejudgePlan(req.message, req.regions) : null;
    if (plan) await req.message.update(plan.update);
    return { changed: Boolean(plan) };
  }
});

/**
 * Placing an area from an attack card re-judges the card's mob rows that stand in the splash (see `splashRejudgePlan`). The
 * card's author or the GM writes it; any other user asks the GM through the relay, which plans it again from the card and the
 * placed group (nothing about the verdict comes from the request).
 * @param {object} message the attack card whose Place Area button was pressed
 * @param {object[]} regions the Regions the placement created
 * @returns {Promise<boolean>} true when the card was changed
 */
export async function rejudgeSplashTargets(message, regions) {
  if (!message?.id || !grantingSplashOf(regions)) return false;
  if (canModifyMessage(message)) {
    const plan = splashRejudgePlan(message, regions);
    if (plan) await message.update(plan.update);
    return Boolean(plan);
  }
  const groupId = areaFlagsOf(grantingSplashOf(regions))?.groupId;
  const scene = regions[0]?.parent;
  if (readCheckRecord(message)?.kind !== 'attack' || !groupId || !scene?.uuid) return false;
  const reply = await requestRelay(SPLASH_REJUDGE_RELAY, { messageId: message.id, sceneUuid: scene.uuid, groupId }, { direct: false });
  if (!reply.ok && !isNoGmReason(reply.reason)) globalThis.ui?.notifications?.warn?.('Sprinter RPG | The GM could not update this attack for the Splash.');
  return reply.ok && reply.result?.changed === true;
}
