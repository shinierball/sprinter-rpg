/**
 * Page 0's blocks for pets and mercenaries: the identity sub line with its owner or employer link, the round strip
 * (Actions this round, a pet's guidance, a minion's state) and a mount's rider. Each builder returns the `pageZero` keys
 * its block fills, or null when it has nothing to draw.
 */
import { roundStanding } from '../../documents/combat/combatant-standing.mjs';
import { isDedicatedMount } from '../../utils/pet/pet-lookup.mjs';
import { petRoleView } from '../../documents/actor/pet-roles.mjs';
import { MOUNT_ACTIONS_PER_ROUND } from '../../data/rules/pet-rules.mjs';
import { bossBudgetHint } from './gm-blocks.mjs';
import { isStowed } from '../../utils/pet/pet-stow-rules.mjs';

/** What each guidance state lets a pet do, in one line (core p. 232). */
const GUIDANCE_RULE = Object.freeze({
  none: 'Stays out of the fight until it is guided',
  limited: 'Evade, Move or Attack; one Attack a round',
  free: 'Two Actions of any kind',
  hiding: 'Hiding until it is found after the fight'
});

const levelOf = (actor) => Number(actor?.system?.details?.level) || 1;

/**
 * The identity sub line and the link to the bonded crawler, for a pet or a mercenary; null for any other type.
 * @returns {{ sub: string, link: { label: string, action: string, employerId: string }|null }|null}
 */
export function companionIdentity(actor, context) {
  const owner = actor.getOwnerActor?.() ?? null;
  const level = `Level ${levelOf(actor)}`;
  if (actor.type === 'pet') {
    const kind = isDedicatedMount(actor) ? 'Mount' : petRoleView(actor).roleLabel;
    return {
      sub: [actor.system?.details?.creatureType, kind, level, isStowed(actor) ? 'Stowed' : ''].filter(Boolean).join(' · '),
      link: owner ? { label: `Owner: ${owner.name}`, action: 'petOpenOwner', employerId: '' } : null
    };
  }
  if (actor.type === 'mercenary') {
    return {
      sub: [context.currentRaceLabel, context.currentClassLabel, actor.system?.details?.role, level].filter(Boolean).join(' · '),
      link: owner ? { label: `Employer: ${owner.name}`, action: 'mercOpenEmployer', employerId: owner.id } : null
    };
  }
  return null;
}

/** Actions this round, with a pet's guidance and a minion's state; drawn only in a started combat the actor is part of. */
export function roundBlock(context, actor) {
  const standing = roundStanding(actor);
  if (!standing) return null;
  const { guidance, minion } = standing;
  return {
    round: {
      label: `Round ${standing.round} · Actions ${standing.spent} of ${standing.max}`,
      attacked: standing.hasAttacked,
      budget: bossBudgetHint(actor, context),
      guidance: guidance ? { ...guidance, rule: GUIDANCE_RULE[guidance.state] ?? '' } : null,
      minion
    }
  };
}

/** A mount's rider and its Riding check; drawn for a dedicated mount and for any pet that has a rider. */
export function mountBlock(context, actor) {
  const dedicated = isDedicatedMount(actor);
  const rider = actor.getRiderActor?.() ?? null;
  if (!dedicated && !rider) return null;
  return {
    mount: {
      hasRider: Boolean(rider),
      rider: rider?.name ?? '',
      perRound: dedicated ? MOUNT_ACTIONS_PER_ROUND : 0
    }
  };
}
