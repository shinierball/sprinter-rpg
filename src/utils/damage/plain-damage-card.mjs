/**
 * src/utils/damage/plain-damage-card.mjs
 * The plain damage card: an ordinary damage card that a vehicle ram or explosion, a pet's Thrown and a fall post. The
 * attack type is the caller's word (`data-attack-type`), so a fall or a Thrown is recorded as itself, never as vehicle damage.
 *
 * The card carries the same `data-*` attributes the weapon cards carry (`data-typed-damage`, `data-damage-parts`,
 * `data-roll-context`) and the same `crawlerApplyDamage` buttons, so the shared apply handler reads it and the target's
 * defenses run as for any hit. Pure: strings in, strings out.
 */
import { damageCardDataAttrs } from './damage-parts.mjs';
import { rollContextDataAttr } from '../roll/roll-context.mjs';
import { escapeAttr, jsonAttr } from '../escape-attr.mjs';
import { chatButtonDataHtml } from '../card/chat-button-data.mjs';

/**
 * The HTML of a plain damage card.
 * @param {object} p
 * @param {string} p.attackerUuid the actor the damage comes from ('' when none, a fall)
 * @param {string} p.attackType the attack type the card records (required): 'vehicle' for a ram or an explosion, 'thrown', 'fall'
 * @param {string} p.itemName the name the apply and the undo record show ("Ram", "Explosion", "Thrown", "Falling")
 * @param {string} p.title the card header
 * @param {Array<{ type: string, finalDamage: number, baseTotal?: number, formula?: string, source?: string }>} p.parts no parts is a card of debuffs only: the damage total is left out
 * @param {object} p.rollContext the damage roll's RollContext (its tags decide which defenses apply)
 * @param {string[]} [p.notes] extra lines under the total (the occupants an explosion targets, for example)
 * @param {{ label: string, action: string, data?: object, className?: string }[]} [p.extraButtons] more buttons (the ram's "Apply collision"), built by `damageCardButtonHtml`
 * @param {string[]} [p.debuffs] condition tags the Apply inflicts with the damage (`data-debuffs`; a fall's prone)
 * @param {string} [p.boundTargetUuid] the one actor every button of this card applies to (`data-bound-target-uuid`), read before any target
 * @returns {string}
 */
export function plainDamageCardHtml({ attackerUuid, attackType, itemName, title, parts, rollContext, notes = [], extraButtons = [], debuffs = [], boundTargetUuid = '' }) {
  const list = Array.isArray(parts) ? parts : [];
  const typed = {};
  for (const p of list) typed[p.type] = (typed[p.type] || 0) + (Number(p.finalDamage) || 0);
  const total = Object.values(typed).reduce((a, b) => a + b, 0);
  // `damageCardDataAttrs` turns each evaluated part into its card form itself (`cardPartOf`); a part passed in card form
  // would lose its amount there (it reads `finalDamage`).
  const evaluatedParts = list.map((p) => ({ ...p, multiplier: 1 }));
  const rows = list.map((p) => `<div class="cog-damage-part-row"><strong class="cog-text-accent">${escapeAttr(p.finalDamage)}</strong>`
    + ` <span class="cog-damage-type">${escapeAttr(p.type)}</span>${p.formula ? ` <span class="cog-text-muted">(${escapeAttr(p.formula)})</span>` : ''}</div>`).join('');
  const noteHtml = notes.map((n) => `<div class="cog-damage-effects"><em>${escapeAttr(n)}</em></div>`).join('');
  return `
    <div class="cog-chat-card cog-damage-card"
      data-attacker-uuid="${escapeAttr(attackerUuid)}"
      data-item-name="${escapeAttr(itemName)}"
      data-damage-value="${escapeAttr(total)}"
      data-typed-damage='${escapeAttr(JSON.stringify(typed))}'${damageCardDataAttrs(evaluatedParts, rollContextDataAttr(rollContext))}
      data-attack-type="${escapeAttr(attackType)}"${debuffs.length ? ` data-debuffs='${jsonAttr(debuffs)}'` : ''}${boundTargetUuid ? ` data-bound-target-uuid="${escapeAttr(boundTargetUuid)}"` : ''}
      data-is-armor-piercing="false">
      <div class="cog-damage-card-header"><strong>${escapeAttr(title)}</strong></div>
      ${list.length ? `<div class="cog-damage-card-result"><span class="cog-damage-value cog-text-accent">${escapeAttr(total)}</span> <span class="cog-damage-formula">Total Damage</span></div>
      <div class="cog-typed-breakdown">${rows}</div>` : ''}
      ${noteHtml}
      <div class="cog-damage-actions">
        <button type="button" class="cog-apply-damage-btn" data-action="crawlerApplyDamage" data-multiplier="1"><i class="fa-solid fa-crosshairs"></i> Apply to Target(s)</button>
        <div class="cog-damage-sub-actions">
          <button type="button" class="cog-apply-damage-btn" data-action="crawlerApplyDamage" data-multiplier="0.5" title="Apply half damage">Half</button>
          <button type="button" class="cog-apply-damage-btn" data-action="crawlerApplyDamage" data-multiplier="1" data-ignore-dr="true" title="Apply ignoring DR">Ignore DR</button>
          ${extraButtons.map(({ label, action, data, className }) => damageCardButtonHtml(label, action, data, { className })).join('')}
        </div>
      </div>
    </div>`;
}

/** A button that runs a chat action, with its data attributes. Values are escaped. */
export function damageCardButtonHtml(label, action, data = {}, { className = 'cog-apply-damage-btn' } = {}) {
  return `<button type="button" class="${escapeAttr(className)}" data-action="${escapeAttr(action)}"${chatButtonDataHtml(data)}>${escapeAttr(label)}</button>`;
}
