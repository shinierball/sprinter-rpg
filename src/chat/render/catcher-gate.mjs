/**
 * Render-time work: what a Catcher offer and the ally's "Take the hit" button
 * look like at the declaration's current gate. The card is baked at roll time and never changes; the click re-reads the
 * standing and decides (`routeCatch`), so a stale render costs nothing worse than a confirm. Text goes in through
 * `textContent` and `data-tooltip-text` only.
 */
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { cardCombatIdOf } from '../../utils/combat/card-flags.mjs';
import { mobAttackText, findDeclarationTarget } from '../../utils/combat/declared-attacks.mjs';
import { catchGate, CATCH_GATE } from '../../utils/combat/catcher.mjs';
import { combatOfDeclaration } from '../../documents/combat-declarations.mjs';

const allyOf = (btn) => ({ uuid: btn.dataset?.defenderUuid || null, actorId: btn.dataset?.defenderId || null, tokenId: btn.dataset?.defenderTokenId || null });

/** The catcher's own name, for the label ("{catcher}: Catcher" is baked; the actor is looked up, else the text before the colon). */
function catcherName(btn, label) {
  const actor = resolveActorByUuid(btn.dataset?.actorUuid);
  return actor?.name ?? String(label?.textContent ?? '').split(': ')[0];
}

function gateOffer(btn, gate) {
  if (gate === CATCH_GATE.OPEN) return;
  const label = btn.querySelector?.('.cog-interrupt-offer-label');
  if (!label) return;
  const name = catcherName(btn, label);
  btn.dataset.catchGate = gate;
  if (gate === CATCH_GATE.EARLY) {
    label.textContent = mobAttackText('COG.MobAttack.CatchNowButton', { name });
    btn.setAttribute('data-tooltip-text', mobAttackText('COG.MobAttack.CatchEarlyHint', { ally: btn.dataset.targetName || '' }));
  } else if (gate === CATCH_GATE.EVADED) {
    label.textContent = mobAttackText('COG.MobAttack.CatchAnywayButton', { name });
  } else {
    label.textContent = `${label.textContent} ${mobAttackText('COG.MobAttack.CatchClosed')}`;
    btn.disabled = true;
  }
}

function gateTakeHit(btn, declaration) {
  const ally = allyOf(btn);
  const gate = catchGate(declaration, ally);
  const tookHit = findDeclarationTarget(declaration, ally)?.tookHit === true;
  const hide = () => { if (btn.style) btn.style.display = 'none'; btn.dataset.cogHidden = 'true'; };
  if (gate === CATCH_GATE.OPEN && tookHit) {
    // The badge sits outside the offers container, so a client that sees no offer still sees it.
    const container = btn.closest?.('.cog-interrupt-prompts-container');
    const badge = btn.ownerDocument.createElement('div');
    badge.className = 'cog-took-hit-badge cog-text-warning';
    badge.textContent = mobAttackText('COG.MobAttack.TookHitBadge', { name: btn.dataset.targetName || '' });
    const at = container ?? btn;
    at.parentNode?.insertBefore(badge, at.nextSibling);
    hide();
    return;
  }
  if (gate !== CATCH_GATE.EARLY) { hide(); return; }
  if (!game.user?.isGM && !resolveActorByUuid(ally.uuid)?.isOwner) hide();
}

/**
 * @param {HTMLElement} root the rendered message element
 * @param {ChatMessage} message
 */
export function renderCatcherGate(root, message) {
  const declaration = combatOfDeclaration(message?.id, cardCombatIdOf(message))?.getDeclaredAttack?.(message?.id) ?? null;
  // A card with no declaration cannot hold "Take the hit" (nothing records it), so the button is dead there.
  if (!declaration) {
    for (const btn of Array.from(root.querySelectorAll('.cog-take-hit-btn'))) { if (btn.style) btn.style.display = 'none'; btn.dataset.cogHidden = 'true'; }
    return;
  }
  for (const btn of Array.from(root.querySelectorAll('.cog-trigger-interrupt-btn[data-intercept-mode="intercept"]'))) {
    gateOffer(btn, catchGate(declaration, allyOf(btn)));
  }
  for (const btn of Array.from(root.querySelectorAll('.cog-take-hit-btn'))) gateTakeHit(btn, declaration);
}
