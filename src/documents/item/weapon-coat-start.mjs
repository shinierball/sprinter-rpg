/**
 * Weapon poison, starting a coat from the weapon (core p. 227): the weapon sheet's Coat with poison button. With a coat
 * potion held, the holder picks one and its Use runs with this weapon already chosen; with none held the coat is a Rule
 * Break the GM adjudicates: nothing is spent and the holder names the bonus level. This is the only coat file that imports
 * `use-item.mjs` (which imports `weapon-coat.mjs`, so the weapon-side start sits in its own file).
 */
import { COAT_WEAPON_OUTCOME, POISONED_IDENTIFIER } from '../../utils/loot/outcome-defaults.mjs';
import { withFlags } from '../../utils/flags.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { cardMessageOptions } from '../../utils/card/chat-mode.mjs';
import { ruleBreakBadgeHtml } from '../../utils/rule-break-visibility.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { coatWeapon, confirmCoat, coatCardLine } from './weapon-coat.mjs';
import { pickOwnedItem } from './item-pick.mjs';
import { useItem } from './use-item.mjs';

const text = langText(Object.freeze({
  'COG.WeaponCoat.PotionLabel': 'Poison to use',
  'COG.WeaponCoat.PotionOk': 'Use',
  'COG.WeaponCoat.BonusTitle': 'Poison bonus level',
  'COG.WeaponCoat.BonusLabel': 'Bonus level',
  'COG.WeaponCoat.BonusOk': 'Coat',
  'COG.WeaponCoat.CoatLabel': 'Poison coat'
}));

/** The coat outcome rows an item carries. */
const coatRowsOf = (item) => (Array.isArray(item?.system?.outcomes) ? item.system.outcomes : [])
  .filter((out) => String(out?.type || '').toLowerCase().trim() === COAT_WEAPON_OUTCOME);

/** Whether an item still has a dose to give: units in the stack, and charges left when it counts them. */
function hasDoseLeft(item) {
  const sys = item.system ?? {};
  const rawQty = Number(sys.quantity);
  const quantity = sys.quantity === undefined || sys.quantity === null || !Number.isFinite(rawQty) ? 1 : rawQty;
  return quantity > 0 && (!(Number(sys.charges?.max) > 0) || Number(sys.charges?.value) > 0);
}

/** The loot an actor holds that coats a weapon, with a dose left. */
function coatPotionsOf(actor) {
  return [...(actor?.items ?? [])].filter((item) => item?.type === 'loot' && coatRowsOf(item).length && hasDoseLeft(item));
}

/** Ask the bonus level of a coat made with no potion; null when cancelled. A blank or lower answer reads 1. */
async function promptBonusLevel() {
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.prompt !== 'function') return 1;
  const answer = await DialogV2.prompt({
    window: { title: text('COG.WeaponCoat.BonusTitle') },
    content: `<div class="form-group"><label>${escapeAttr(text('COG.WeaponCoat.BonusLabel'))}</label><input type="number" name="bonus" min="1" step="1" value="1" autofocus></div>`,
    ok: { label: text('COG.WeaponCoat.BonusOk'), callback: (event, button) => button.form?.elements?.bonus?.value ?? '' },
    rejectClose: false,
    modal: true
  });
  if (answer === null || answer === undefined) return null;
  return Math.max(1, Math.floor(Number(answer)) || 1);
}

/**
 * Coat `weapon` from its own sheet. Potions held: pick one (skipped when exactly one), then run its Use with the weapon
 * chosen. None held: the no-potion Rule Break prompt (plus any other reason), the bonus level, then a coat that spends
 * nothing and a card line. A cancelled pick or prompt writes nothing.
 * @param {Item} weapon an owned weapon
 * @param {{ options?: object }} [params] the caller's Rule Break options
 * @returns {Promise<object|null>} the Use result of the potion, the coat written, or null when cancelled
 */
export async function startWeaponCoat(weapon, { options = {} } = {}) {
  const actor = weapon?.actor;
  if (!actor) return null;
  const potions = coatPotionsOf(actor);
  if (potions.length) {
    const potion = potions.length === 1 ? potions[0] : await pickOwnedItem(actor, {
      candidates: potions.map((item) => ({ item })),
      title: weapon.name,
      label: text('COG.WeaponCoat.PotionLabel'),
      okLabel: text('COG.WeaponCoat.PotionOk')
    });
    return potion ? useItem(potion, { coatTarget: weapon }) : null;
  }
  const verdict = await confirmCoat(weapon, { actor, potion: null, options });
  if (!verdict.proceed) return null;
  const bonusLevel = await promptBonusLevel();
  if (bonusLevel === null) return null;
  const coat = await coatWeapon(weapon, { bonusLevel, identifier: POISONED_IDENTIFIER, label: text('COG.WeaponCoat.CoatLabel'), ruleBreak: true });
  await ChatMessage.create(withFlags({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<div class="cog-chat-card cog-item-card"><p>${coatCardLine(weapon, { identifier: POISONED_IDENTIFIER, bonusLevel, expiresAt: coat.expiresAt })} ${ruleBreakBadgeHtml()}</p></div>`
  }, { ruleBreak: true, coatRuleBreak: true }), cardMessageOptions(actor));
  return { coated: true, bonusLevel, ...coat };
}
