/**
 * The "Area placed" chat card: posted after a player or GM places an item's area, with a Dismiss Zone
 * button (action delegate `crawlerDismissArea`, no `name` attribute) that ends the placed group.
 */
import { areaFlagsOf } from '../utils/area/region-shapes.mjs';
import { combatText } from '../utils/combat/combat-round-text.mjs';
import { areaLasts } from '../utils/area/area-lasts.mjs';
import { escapeAttr } from '../utils/escape-attr.mjs';


/**
 * @param {{ name: string, flags: object }[]} regions the created regions (core first)
 * @param {{ item?: Item, scene?: Scene, lengthRoll?: { formula: string, feet: number }|null }} p `lengthRoll` is a rolled line length, told on the card
 * @returns {string|null} the card HTML, or null when no placed group is among the regions
 */
export function buildAreaPlacedCard(regions, { item, scene, lengthRoll = null } = {}) {
  const core = regions.find(r => areaFlagsOf(r)?.role === 'core') ?? regions[0];
  const area = areaFlagsOf(core);
  if (!area?.groupId) return null;
  let line;
  // 12.44 (Question 4930 a): a lasting area words its end from its `lasts`, not "the end of the round"
  const lasting = area.kind !== 'zone' ? areaLasts(item, item?.parent).text : '';
  if (lasting) line = combatText('COG.ZonePulse.PlacedClearsIn', { time: lasting });
  else if (area.kind !== 'zone') line = combatText('COG.ZonePulse.PlacedMarker');
  else if (area.remainingRounds > 0) line = combatText('COG.ZonePulse.PlacedRounds', { rounds: area.remainingRounds });
  else line = combatText('COG.ZonePulse.PlacedUntilDismissed');
  return `<div class="cog-chat-card cog-area-placed-card">
    <header class="cog-card-header"><h3><i class="fa-solid fa-bullseye"></i> ${escapeAttr(combatText('COG.ZonePulse.Placed', { name: core.name }))}</h3></header>
    <div class="cog-card-body">
      <div class="cog-text-muted">${escapeAttr(line)}</div>
      ${lengthRoll ? `<div class="cog-text-muted cog-area-length-roll">${escapeAttr(combatText('COG.ZonePulse.LineLengthRolled', { formula: lengthRoll.formula, feet: lengthRoll.feet }))}</div>` : ''}
      <button type="button" class="cog-btn cog-dismiss-aura-btn" data-action="crawlerDismissArea" data-group-id="${escapeAttr(area.groupId)}" data-scene-uuid="${escapeAttr(scene?.uuid ?? core.parent?.uuid ?? '')}" data-actor-uuid="${escapeAttr(item?.parent?.uuid ?? area.casterUuid ?? '')}">${escapeAttr(combatText('COG.ZonePulse.Dismiss'))}</button>
    </div>
  </div>`;
}

/** Post the card for freshly created regions. @returns {Promise<ChatMessage|null>} */
export async function postAreaPlacedCard(regions, { item, scene, lengthRoll = null } = {}) {
  const content = buildAreaPlacedCard(regions, { item, scene, lengthRoll });
  if (!content || typeof globalThis.ChatMessage?.create !== 'function') return null;
  const speaker = globalThis.ChatMessage.getSpeaker?.({ actor: item?.parent }) ?? { alias: item?.parent?.name ?? '' };
  return globalThis.ChatMessage.create({ content, speaker });
}
