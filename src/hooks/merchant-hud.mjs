/**
 * Token HUD button: Trade. On a crawler's own token it lists the scene's merchants nearest first (one merchant opens at
 * once); on a merchant's own token it gives the GM the merchant's window. Both end in `openMerchant`, so this file never
 * imports the window.
 */
import { langText } from '../utils/lang-text.mjs';
import { escapeAttr } from '../utils/escape-attr.mjs';
import { merchantConfig } from '../data/rules/merchant-rules.mjs';
import { openMerchant } from '../documents/actor/merchant-trade.mjs';
import { feetBetween } from '../documents/actor/light-follow.mjs';
import { addControl, hudRoot } from './token-hud-controls.mjs';

const text = langText({
  'COG.Merchant.Hud.Trade': 'Trade',
  'COG.Merchant.Hud.Distance': '{feet} ft away'
});

const BUTTON_CLASS = 'cog-merchant-trade-open';

/** The tokens on a token's scene, as an array. */
function sceneTokens(doc) {
  const t = doc?.parent?.tokens;
  if (!t) return [];
  return Array.isArray(t) ? t : (Array.isArray(t.contents) ? t.contents : Array.from(t.values?.() ?? []));
}

/** The merchant tokens on the scene, nearest to `doc` first, each with its distance in feet. */
function merchantsNear(doc) {
  return sceneTokens(doc)
    .filter((d) => d !== doc && d.actor?.uuid && merchantConfig(d.actor))
    .map((d) => ({ uuid: d.actor.uuid, name: d.actor.name ?? d.name ?? '', feet: Math.round(feetBetween(doc, d)) }))
    .sort((a, b) => a.feet - b.feet);
}

/** Show or hide the merchant list under the button. */
function toggleList(root, merchants) {
  const existing = root.querySelector('.cog-merchant-hud-list');
  if (existing) { existing.remove(); return; }
  const list = root.ownerDocument.createElement('div');
  list.className = 'cog-merchant-hud-list';
  list.innerHTML = merchants.map((m) => `<button type="button" class="cog-merchant-hud-entry" data-merchant-uuid="${escapeAttr(m.uuid)}" data-tooltip-text="${escapeAttr(text('COG.Merchant.Hud.Distance', { feet: m.feet }))}">${escapeAttr(m.name)}</button>`).join('');
  list.addEventListener('click', async (ev) => {
    const entry = ev.target?.closest?.('[data-merchant-uuid]');
    if (!entry) return;
    ev.preventDefault();
    await openMerchant({ merchantUuid: entry.dataset.merchantUuid });
  });
  (root.querySelector('.col.right') ?? root).appendChild(list);
}

/** `renderTokenHUD(app, html)`: adds the Trade button. Returns the button, or null when nothing was added. */
export function onRenderMerchantHud(hud, html) {
  const root = hudRoot(html);
  const doc = hud?.document ?? hud?.object?.document;
  if (!root?.querySelector || !doc?.actor || root.querySelector(`.${BUTTON_CLASS}`)) return null;
  const add = (onClick) => addControl(root, { cls: BUTTON_CLASS, label: text('COG.Merchant.Hud.Trade'), icon: 'fa-coins', onClick });
  if (merchantConfig(doc.actor)) {
    if (globalThis.game?.user?.isGM !== true) return null;
    return add(() => openMerchant({ merchantUuid: doc.actor.uuid }));
  }
  if (doc.actor.type !== 'crawler' || doc.isOwner !== true) return null;
  const merchants = merchantsNear(doc);
  if (!merchants.length) return null;
  if (merchants.length === 1) return add(() => openMerchant({ merchantUuid: merchants[0].uuid }));
  return add(() => toggleList(root, merchants));
}
