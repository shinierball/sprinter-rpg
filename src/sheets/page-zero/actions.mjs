/**
 * Page 0 (the play sheet) actions that no other tab has: the Health bars, the AI Favor reroll, and a companion's Guide and
 * Command.
 * Every handler runs with `this` bound to the sheet; each is thin, the rules live in `documents/actor/`.
 */
import { tapHealthBar, healthAfterTap } from '../../documents/actor/health-bar-tap.mjs';
import { latestAiFavorReroll } from '../../documents/actor/latest-roll.mjs';
import { useCheckOffer } from '../../documents/actor/check-after-roll.mjs';
import { AI_FAVOR_OFFER_KEY, AI_FAVOR_REROLL_COST } from '../../utils/roll/check-offers.mjs';
import { checkOfferText } from '../../utils/roll/check-offer-text.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { ZERO_HEALTH, zeroHealthOutcome } from '../../documents/actor/dying.mjs';
import { roundStanding } from '../../documents/combat/combatant-standing.mjs';
import { pickUp, pickUpOffered } from '../../documents/combat/spent-feet.mjs';
import { guidePet } from '../../documents/actor/pet-checks.mjs';
import { commandMinion } from '../../documents/actor/minion-command.mjs';
import { incomingAttacksView } from '../../documents/combat/incoming-attacks.mjs';
import { evadeDeclared, evadeIncoming } from '../../chat/actions/evade-incoming.mjs';

/** What a tap to 0 Health does, in the question's words: by what the actor's type does at 0% (core p. 73 for a vehicle). */
function zeroHealthQuestion(actor) {
  const name = actor.name;
  if (actor.type === 'mount_vehicle') return `${name} is at 0%: the GM is asked whether it explodes. Continue?`;
  const outcome = zeroHealthOutcome(actor);
  if (outcome === ZERO_HEALTH.DYING) return `This takes ${name} to 0 Health, and they start Dying. Continue?`;
  if (outcome === ZERO_HEALTH.DEAD) return `This takes ${name} to 0 Health, and they die. Continue?`;
  return `This takes ${name} to 0 Health. Continue?`;
}

export const pageZeroActions = {
  /** Tap a Health bar (`data-bar`, 1 = the first): a bar holding Health empties with every bar above it, an empty bar fills up to it. */
  async pageZeroHpBar(event, target) {
    if (!this.isEditable) return;
    const bar = target.dataset.bar;
    // A tap that would leave 0 Health (after temp bars have taken their share) is asked about once; No changes nothing.
    if ((Number(this.actor.system?.attributes?.hp?.value) || 0) > 0 && healthAfterTap(this.actor, bar) <= 0) {
      const text = zeroHealthQuestion(this.actor);
      const proceed = await foundry.applications.api.DialogV2.confirm({
        window: { title: 'Take Health to 0?' },
        content: `<p>${escapeAttr(text)}</p>`,
        rejectClose: false,
        modal: true
      });
      if (!proceed) return;
    }
    return tapHealthBar(this.actor, bar);
  },

  /** Guide the pet: its owner's Action, then the guiding check. Only where the standing offers it to this user. */
  async pageZeroGuide() {
    const standing = roundStanding(this.actor);
    if (!standing?.guidance?.canGuide) return;
    await guidePet(standing.combat, standing.combatant, { round: standing.round });
    this.render({ parts: ['page0'] });
  },

  /** Pick an item up: 10 ft of this turn's Move (core p. 69), where page 0 offers it. */
  async pageZeroPickUp() {
    if (!this.isEditable || !pickUpOffered(this.actor)) return;
    await pickUp(this.actor);
    this.render({ parts: ['page0'] });
  },

  /** Command the minion: its controller's Action. Only where the standing offers it to this user. */
  async pageZeroCommand() {
    const standing = roundStanding(this.actor);
    if (!standing?.minion?.canCommand) return;
    await commandMinion(standing.combat, standing.combatant, { round: standing.round });
    this.render({ parts: ['page0'] });
  },

  /** One Evade Check against the declared attack on the clicked row, where the view still offers it to this user. */
  async pageZeroEvade(event, target) {
    const id = target.closest('[data-declaration-id]')?.dataset.declarationId;
    const view = incomingAttacksView(this.actor, { tokenId: this.token?.id ?? null });
    if (!id || !view?.rows.some((row) => row.declarationId === id && row.canEvade)) return;
    await evadeDeclared(this.actor, id);
    this.render({ parts: ['page0'] });
  },

  /** Evade all: one Check per attack the view lists as rollable. A second click while it runs is ignored. */
  async pageZeroEvadeAll() {
    if (this._pageZeroEvading) return;
    const tokenId = this.token?.id ?? null;
    if (!incomingAttacksView(this.actor, { tokenId })?.evadeAll.offered) return;
    this._pageZeroEvading = true;
    try {
      await evadeIncoming(this.actor, { tokenId });
    } finally {
      this._pageZeroEvading = false;
    }
    this.render({ parts: ['page0'] });
  },

  /** Confirm, then reroll the user's latest roll with AI Favor through the chat card's own path (`useCheckOffer`). */
  async pageZeroFavorReroll() {
    if (!this.isEditable) return;
    const latest = latestAiFavorReroll(this.actor, globalThis.game?.user);
    if (!latest) return ui.notifications?.info?.(checkOfferText('NothingToReroll'));
    const text = checkOfferText('SpendPrompt', { cost: AI_FAVOR_REROLL_COST, check: latest.name });
    const proceed = await foundry.applications.api.DialogV2.confirm({
      window: { title: checkOfferText('SpendTitle') },
      content: `<p>${escapeAttr(text)}</p>`,
      modal: true
    });
    if (!proceed) return;
    await useCheckOffer(latest.message, AI_FAVOR_OFFER_KEY);
  }
};
