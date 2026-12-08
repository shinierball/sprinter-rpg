/**
 * Pet Stow / Release (core book pp. 64, 98, 232): a pet carried in a pet carrier is in its holder's Inventory, so it is on no
 * map and in no combat; Release (a Retrieve) puts one token back beside the holder. The state is `system.details.stow`
 * (`utils/pet/pet-stow-rules.mjs`). Players cannot delete tokens or combatants, so the writes run on the GM client through the
 * relay; the Rule Break questions and the ledger line run on the clicking client first. Nothing blocks (Directive 2): a stow
 * with no carrier asks one Rule Break, and the pet is never harmed by the system.
 */
import { registerRelayAction, requestRelay, isActiveGM, isNoGmReason } from '../../utils/gm-relay.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { confirmRuleBreak, withRuleBreak } from '../../utils/rule-break.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { ruleBreakBadgeHtml } from '../../utils/rule-break-visibility.mjs';
import { COG_ACTION_TYPES } from '../combat/action-ledger.mjs';
import { isCombatantOfActor, combatantOfActor } from '../combat/combatants.mjs';
import { getOwnerActor, recordActorAction } from './actor-companions.mjs';
import { userOwnsActor } from './personal-space-links.mjs';
import { PET_STOW_DEFAULT, isStowed, carriersOf, freeCarrier, stowProblems, releasePoint, stowedPetTokens } from '../../utils/pet/pet-stow-rules.mjs';

const RELAY_ACTION_PET_STOW = 'petStow';
const RELAY_ACTION_PET_RELEASE = 'petRelease';

const listOf = (collection) => Array.from(collection?.values?.() ?? collection ?? []);

/** The actor whose Inventory holds the pet: its bonded owner, else the user's own character. */
function holderOf(pet, user) {
  return getOwnerActor(pet) ?? user?.character ?? null;
}

/** The carrier a stow would use (free of every other stowed pet's claim), the count held, and the Rule Break reasons. */
function stowPlan(pet, user) {
  const holder = holderOf(pet, user);
  const taken = listOf(globalThis.game?.actors)
    .filter((a) => a.type === 'pet' && a.id !== pet.id && isStowed(a))
    .map((a) => a.system.details.stow.carrierUuid);
  const carrier = holder ? freeCarrier(holder.items, taken) : null;
  const carriersHeld = holder ? carriersOf(holder.items).length : 0;
  return { holder, carrier, problems: stowProblems({ petName: pet.name, holder, carrier, carriersHeld }) };
}

/** The relay's own check: a GM, an owner of the pet, or an owner of the crawler that holds it. */
function mayStow(pet, requester) {
  if (!pet || pet.type !== 'pet') return false;
  return userOwnsActor(pet, requester) || userOwnsActor(holderOf(pet, requester), requester);
}

async function say(holder, user, text, ruleBreakReason) {
  const data = {
    speaker: globalThis.ChatMessage?.getSpeaker?.({ actor: holder }) ?? { alias: user?.name },
    content: `<p>${text}${ruleBreakReason === undefined ? '' : ` ${ruleBreakBadgeHtml()}`}</p>`
  };
  await globalThis.ChatMessage?.create?.(ruleBreakReason === undefined ? data : withRuleBreak(data, ruleBreakReason));
}

const isStarted = (combat) => combat.started ?? Number(combat.round) > 0;

registerRelayAction(RELAY_ACTION_PET_STOW, {
  authorize: (payload, requester) => mayStow(resolveActorByUuid(payload?.petUuid), requester),
  apply: async (payload, user) => {
    const pet = resolveActorByUuid(payload?.petUuid);
    if (!pet || pet.type !== 'pet' || isStowed(pet)) return { ok: false };
    // The client only says it confirmed; the reasons are recomputed here from the world.
    const { holder, carrier, problems } = stowPlan(pet, user);
    if (problems.length && payload.ruleBreak !== true) return { ok: false };
    await pet.update({
      'system.details.stow': { stowed: true, carrierUuid: carrier?.uuid ?? '', holderUuid: holder?.uuid ?? '', ruleBreak: problems.length > 0 },
      'system.details.riderId': ''
    });
    let combatants = 0;
    for (const combat of listOf(globalThis.game?.combats)) {
      const ids = listOf(combat.combatants).filter((c) => isCombatantOfActor(c, pet)).map((c) => c.id);
      if (!ids.length) continue;
      await combat.deleteEmbeddedDocuments('Combatant', ids);
      combatants += ids.length;
    }
    let tokens = 0;
    for (const { scene, ids } of stowedPetTokens(globalThis.game?.scenes, pet.id)) {
      await scene.deleteEmbeddedDocuments('Token', ids);
      tokens += ids.length;
    }
    const who = escapeAttr(holder?.name ?? user?.name ?? 'Someone');
    const text = carrier
      ? `${who} stows ${escapeAttr(pet.name)} in ${escapeAttr(carrier.name)}.`
      : `${who} stows ${escapeAttr(pet.name)}.`;
    await say(holder, user, text, problems.length ? problems.join(' ') : undefined);
    return { ok: true, tokens, combatants };
  }
});

/** The holder's token on the scene the user is viewing, else on the active scene (null for neither). */
function holderTokenOn(holder, sceneIds) {
  for (const id of sceneIds) {
    const scene = globalThis.game?.scenes?.get?.(id);
    const token = listOf(scene?.tokens).find((t) => t.actorId === holder.id);
    if (scene && token) return { scene, token };
  }
  return null;
}

registerRelayAction(RELAY_ACTION_PET_RELEASE, {
  authorize: (payload, requester) => mayStow(resolveActorByUuid(payload?.petUuid), requester),
  apply: async (payload, user) => {
    const pet = resolveActorByUuid(payload?.petUuid);
    if (!pet || pet.type !== 'pet' || !isStowed(pet)) return { ok: false };
    const holder = resolveActorByUuid(pet.system.details.stow.holderUuid) ?? holderOf(pet, user);
    // The state is written first, so the token's own `createToken` hook finds a released pet and does nothing.
    await pet.update({ 'system.details.stow': { ...PET_STOW_DEFAULT } });
    const spot = holder ? holderTokenOn(holder, [payload.sceneId, globalThis.game?.scenes?.active?.id]) : null;
    let tokenId = '';
    if (spot) {
      const { scene, token } = spot;
      const point = releasePoint(token, Number(scene.grid?.size) || 100);
      const data = (await pet.getTokenDocument(point)).toObject();
      const [made] = await scene.createEmbeddedDocuments('Token', [{ ...data, ...point }]);
      tokenId = made?.id ?? '';
      for (const combat of listOf(globalThis.game?.combats)) {
        const sceneId = combat.scene?.id ?? combat.sceneId;
        if (sceneId !== scene.id || !isStarted(combat) || !combatantOfActor(combat, holder)) continue;
        await combat.createEmbeddedDocuments('Combatant', [{ tokenId, sceneId, actorId: pet.id }]);
      }
    } else {
      globalThis.ui?.notifications?.info?.(`${pet.name} is out of the carrier. Drag it from the Actors directory onto a scene.`);
    }
    await say(holder, user, `${escapeAttr(holder?.name ?? user?.name ?? 'Someone')} releases ${escapeAttr(pet.name)}.`);
    return { ok: true, tokenId };
  }
});

/**
 * Record the Action on the holder's combatant, remembering which slot it took so a refused relay can give it back.
 * @returns {Promise<{ ok: boolean, refund: () => Promise<unknown> }>} `ok` false when the ledger's Rule Break was declined
 */
async function spendAction(holder, action) {
  const combat = globalThis.game?.combat;
  const combatant = combat && isStarted(combat) && holder ? combatantOfActor(combat, holder) : null;
  const slot = combatant ? combat.getCombatantActions(combatant).slots.length : -1;
  const ok = await recordActorAction(holder, action);
  return { ok, refund: async () => { if (ok && combatant) await combat.clearCombatantAction(combatant, slot); } };
}

/** Warn once for a refusal that is not a missing GM (that has its own notice). */
function warnRefused(reply, pet, verb) {
  if (reply.ok && reply.result?.ok !== false) return;
  if (!isNoGmReason(reply.reason)) globalThis.ui?.notifications?.warn?.(`Sprinter RPG | The GM did not allow ${verb} ${pet.name}.`);
}

/**
 * Stow a pet in its holder's pet carrier. Asks the Rule Break (no carrier), records the Action (4470), then asks the GM
 * client to take the pet off every map and out of every combat.
 * @param {COGActor} pet
 * @param {{ user?: object }} [options]
 * @returns {Promise<boolean>} false when declined, refused or no GM was reachable (nothing changed)
 */
export async function stowPet(pet, { user = globalThis.game?.user } = {}) {
  if (pet?.type !== 'pet' || isStowed(pet)) return false;
  const { holder, problems } = stowPlan(pet, user);
  let ruleBreak = false;
  if (problems.length) {
    const message = `${problems.join(' ')} Stow ${pet.name} anyway as a Rule Break?`;
    const verdict = await confirmRuleBreak({ title: 'Stow pet?', message, reason: message });
    if (!verdict.confirmed) return false;
    ruleBreak = true;
  }
  const spent = await spendAction(holder, { type: COG_ACTION_TYPES.other.id, label: `Stow ${pet.name}` });
  if (!spent.ok) return false;
  const reply = await requestRelay(RELAY_ACTION_PET_STOW, { petUuid: pet.uuid, ruleBreak });
  warnRefused(reply, pet, 'stowing');
  const done = reply.ok && reply.result?.ok !== false;
  if (!done) await spent.refund();
  return done;
}

/**
 * Release a stowed pet beside its holder on the viewed scene (a Retrieve, p. 64: one Action in a running combat).
 * @param {COGActor} pet
 * @param {{ user?: object, scene?: object|null }} [options] `scene` defaults to the scene being viewed
 * @returns {Promise<boolean>}
 */
export async function releasePet(pet, { user = globalThis.game?.user, scene = globalThis.canvas?.scene } = {}) {
  if (pet?.type !== 'pet' || !isStowed(pet)) return false;
  const holder = resolveActorByUuid(pet.system.details.stow.holderUuid) ?? holderOf(pet, user);
  const spent = await spendAction(holder, { type: COG_ACTION_TYPES.retrieve.id, label: `Release ${pet.name}` });
  if (!spent.ok) return false;
  const reply = await requestRelay(RELAY_ACTION_PET_RELEASE, { petUuid: pet.uuid, sceneId: scene?.id ?? '' });
  warnRefused(reply, pet, 'releasing');
  const done = reply.ok && reply.result?.ok !== false;
  if (!done) await spent.refund();
  return done;
}

/**
 * `createToken` (active GM): a stowed pet's token placed by hand is a release, so the state clears. No Action is recorded;
 * the GM adjudicates the cost. Never returns `false` (that would cancel the operation).
 * @param {TokenDocument} tokenDoc
 */
export async function onCreateTokenClearStow(tokenDoc) {
  if (!isActiveGM()) return;
  const actor = tokenDoc?.actor ?? globalThis.game?.actors?.get?.(tokenDoc?.actorId);
  if (actor?.type !== 'pet' || !isStowed(actor)) return;
  await actor.update({ 'system.details.stow': { ...PET_STOW_DEFAULT } });
}
