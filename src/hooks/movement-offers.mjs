/**
 * Movement offers: when a foe's token moves in combat, the active GM offers the interrupts it triggers.
 * A foe leaving a holder's reach offers `trigger.on_foe_leave_reach` (Attack of Opportunity); a foe entering it offers
 * `trigger.on_foe_enter_reach` (Zone of Control). One whispered card per mover per move; the buttons are the same
 * "Trigger Interrupt" buttons as the attack cards, so accepting spends the holder's Action (or asks for a Rule Break).
 * Offers only, never blocks (CONTRIBUTING rule 2). The book's exceptions (the foe used its Step; once per round) are text
 * on the card, because movement data cannot tell a Step from a Move: the GM adjudicates.
 */
import { withFlags } from '../utils/flags.mjs';
import { isMigrationWrite } from '../documents/migrations/world-migration.mjs';
import { isActiveGM } from '../utils/gm-relay.mjs';
import { positionAfterMovement } from '../utils/combat/movement-position.mjs';
import { isMarkerActor } from '../utils/area/marker.mjs';
import { collectMoveInterruptOffers, interruptEffectsText, interruptOffersHtml } from '../utils/combat/interrupts.mjs';
import { ownerAndGmIds } from '../utils/owner-recipients.mjs';
import { MOVE_EVENTS } from '../utils/tag/tag-mechanics.mjs';
import { createSceneQueue } from '../utils/scene-queue.mjs';

/** Moves for one scene inside this window share one evaluation (a drag fires many). */
const MOVEMENT_OFFERS_DELAY_MS = 75;

const EVENT_TEXT = Object.freeze({
  [MOVE_EVENTS.leave]: { title: 'moved out of reach', note: 'Not offered if the foe used its Step.' },
  [MOVE_EVENTS.enter]: { title: 'moved into reach', note: 'Once per round.' }
});

/** The card for one mover's offers. */
function movementOfferHtml(offers) {
  const mover = offers[0];
  const lines = [...new Set(offers.map(o => o.event))].map(e => `${EVENT_TEXT[e].title} (${EVENT_TEXT[e].note})`).join('; ');
  const buttons = offers.map(o => {
    const int = o.interrupt;
    const effects = interruptEffectsText(int);
    const detail = [int.costDesc ? `(${int.costDesc})` : '', effects ? `(${effects})` : ''].filter(Boolean).join(' ');
    const unusable = int.canUse === false;
    return {
      label: `${o.actorName}: ${int.name}`,
      detail,
      icon: int.icon,
      attrs: {
        actorUuid: o.actorUuid,
        combatantId: o.combatantId,
        interruptId: int.id,
        targetName: o.moverName,
        canUse: unusable ? 'false' : 'true',
        reason: int.reasonCannotUse || '',
        role: 'foe'
      }
    };
  });
  return interruptOffersHtml({
    offers: buttons,
    lead: mover.moverName,
    note: lines
  });
}

/** Post the card for one moved token (nothing when it earned no offers). */
async function offerForMover({ tokenDoc, origin, destination }) {
  const combat = globalThis.game?.combat ?? null;
  if (!combat || (combat.scene?.id && tokenDoc.parent?.id && combat.scene.id !== tokenDoc.parent.id)) return null;
  const offers = collectMoveInterruptOffers({ moverToken: tokenDoc, origin, destination, combat });
  if (!offers.length || !globalThis.ChatMessage?.create) return null;
  return globalThis.ChatMessage.create(withFlags({
    speaker: { alias: tokenDoc.actor?.name ?? 'Movement' },
    whisper: ownerAndGmIds(offers.map(o => o.actor)),
    content: movementOfferHtml(offers)
  }, { movementOffer: { moverUuid: tokenDoc.uuid ?? '', events: [...new Set(offers.map(o => o.event))] } }));
}

/** An entry holds `movers`: Map(tokenId -> { tokenDoc, origin, destination }). The first origin of a window is kept. */
const queue = createSceneQueue({
  delayMs: MOVEMENT_OFFERS_DELAY_MS,
  start: () => ({ movers: new Map() }),
  run: async (_scene, entry) => {
    if (isActiveGM()) for (const mover of entry.movers.values()) await offerForMover(mover);
  }
});

/**
 * Queue a movement evaluation for the token's scene; moves inside the window coalesce (one offer per mover, measured
 * from where it first stood to where it ended). The returned promise settles when the evaluation is done.
 * @param {TokenDocument} tokenDoc
 * @param {{ origin?: {x:number,y:number} }|null} movement
 * @returns {Promise<void>}
 */
function queueMovementOffers(tokenDoc, movement) {
  const actor = tokenDoc?.actor;
  const origin = movement?.origin;
  if (!isActiveGM() || !actor || isMarkerActor(actor) || !globalThis.game?.combat || !origin) return Promise.resolve();
  const scene = tokenDoc.parent ?? globalThis.canvas?.scene;
  const destination = positionAfterMovement(tokenDoc, movement);
  return queue(scene, (entry) => {
    const mover = entry.movers.get(tokenDoc.id);
    if (mover) mover.destination = destination;
    else entry.movers.set(tokenDoc.id, { tokenDoc, origin: { x: origin.x, y: origin.y }, destination });
  });
}

function onMovementOffersTokenMove(tokenDoc, movement) { return queueMovementOffers(tokenDoc, movement); }

export function registerMovementOffersHooks() {
  // A migration write that moves a token offers no interrupts
  Hooks.on('moveToken', (tokenDoc, movement, operation) => (isMigrationWrite(operation) ? undefined : onMovementOffersTokenMove(tokenDoc, movement)));
}
