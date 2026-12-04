/**
 * Weapon poison, the document half (core p. 227): which of a holder's weapons a poison can coat, the one Rule Break
 * prompt for a coat outside the book, the write that coats, and the card line. A coat is a ledger entry with a timed
 * `expiresAt` and one stamped Amazing Success row; the dungeon-clock sweep (`registerEnchantmentExpiry`) takes both off
 * a day later. The pure half is `utils/gear/weapon-coat.mjs`. This file never imports `use-item.mjs`: the Use flow
 * imports it.
 */
import { COAT_METHOD, buildEnchantmentWrite } from '../../utils/crafting/crafting-engine.mjs';
import { COAT_PROBLEMS, coatExpiresAt, coatProblems, coatTemplate } from '../../utils/gear/weapon-coat.mjs';
import { isWeaponGear } from '../../utils/gear/wield-mode.mjs';
import { isEquipped } from '../../utils/gear/body-fit.mjs';
import { confirmRuleBreak } from '../../utils/rule-break.mjs';
import { hasAsTrigger, amazingNames } from '../../utils/roll/amazing-success.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { formatDayClock } from '../../utils/time/timing.mjs';
import { say } from '../actor/vehicle-drive-common.mjs';
import { buildWeaponAttackProfile } from '../actor/combat-attack-profiles.mjs';

const TEXT = Object.freeze({
  title: ['COG.WeaponCoat.Title', 'Coat a Weapon'],
  [COAT_PROBLEMS.noPotion]: ['COG.WeaponCoat.NoPotion', 'No poison is being used up for this coat.'],
  [COAT_PROBLEMS.notEdged]: ['COG.WeaponCoat.NotEdged', '{name} does not deal Piercing or Slashing damage, which a poison coat needs.'],
  [COAT_PROBLEMS.secondAs]: ['COG.WeaponCoat.SecondAs', '{name} already has an Amazing Success trigger, and a weapon gets one.'],
  [COAT_PROBLEMS.partDose]: ['COG.WeaponCoat.PartDose', 'A coat takes the whole potion, and {potion} is only partly full.'],
  question: ['COG.WeaponCoat.Question', 'Coat {name} anyway as a Rule Break?'],
  line: ['COG.WeaponCoat.CardLine', '{weapon} is coated: AS {debuff} +{bonus} until {until}']
});

const words = (id, data) => say(TEXT[id][0], TEXT[id][1], data);

/**
 * The weapons an actor can coat: its gear that is a weapon, the equipped ones first.
 * @param {Actor|null} actor
 * @returns {Item[]}
 */
export function coatTargetsOf(actor) {
  const weapons = [...(actor?.items ?? [])].filter((item) => item?.type === 'gear' && isWeaponGear(item));
  return [...weapons.filter(isEquipped), ...weapons.filter((w) => !isEquipped(w))];
}

/** The one line a reason adds to the prompt. */
function reasonLine(reason, { weapon, potion }) {
  switch (reason) {
    case COAT_PROBLEMS.secondAs:
    case COAT_PROBLEMS.notEdged: return words(reason, { name: weapon.name });
    case COAT_PROBLEMS.partDose: return words(reason, { potion: potion?.name ?? '' });
    default: return words(reason);
  }
}

/**
 * Ask whether to coat `weapon`: one Rule Break prompt listing every reason the coat is outside the book (Directive 2:
 * nothing blocks, a decline spends nothing). No reason, no prompt.
 * @param {Item} weapon
 * @param {{ actor?: Actor|null, potion?: Item|null, partDose?: boolean, options?: object }} [params] `potion` is the poison
 *   used up (null: none is, `noPotion`); `options` are the caller's Rule Break options
 * @returns {Promise<{ proceed: boolean, ruleBreak: boolean, reasons: string[] }>}
 */
export async function confirmCoat(weapon, { actor = weapon?.actor ?? null, potion = null, partDose = false, options = {} } = {}) {
  const reasons = coatProblems({
    hasPotion: Boolean(potion),
    damageType: actor && weapon ? buildWeaponAttackProfile(actor, weapon).damageType : '',
    hasAs: hasAsTrigger(weapon),
    partDose
  });
  if (!reasons.length) return { proceed: true, ruleBreak: false, reasons };
  const lines = reasons.map((reason) => reasonLine(reason, { weapon, potion }));
  const verdict = await confirmRuleBreak({
    title: words('title'),
    message: words('question', { name: weapon.name }),
    reason: lines.join(' '),
    detailLines: lines,
    options
  });
  return { proceed: verdict.confirmed === true, ruleBreak: verdict.confirmed === true, reasons };
}

/**
 * Coat a weapon: one update that writes the timed ledger entry and its Amazing Success row (the entry and the row carry
 * `ruleBreak: true` when the coat was a Rule Break).
 * @param {Item} weapon
 * @param {{ bonusLevel?: number, identifier?: string, label?: string, ruleBreak?: boolean, now?: number }} [params]
 * @returns {Promise<{ ledgerId: string, expiresAt: number }>}
 */
export async function coatWeapon(weapon, { bonusLevel = 1, identifier = '', label = '', ruleBreak = false, now = globalThis.game?.time?.worldTime ?? 0 } = {}) {
  const expiresAt = coatExpiresAt(now);
  const { id: ledgerId, update } = buildEnchantmentWrite(weapon.system, coatTemplate({ label, bonusLevel, identifier }), {
    method: COAT_METHOD, ruleBreak, asBreak: ruleBreak, expiresAt
  });
  await weapon.update(update);
  return { ledgerId, expiresAt };
}

/**
 * The card line of a coat: "<weapon> is coated: AS <debuff> +<n> until <day and time>". Escaped.
 * @param {Item} weapon
 * @param {{ identifier: string, bonusLevel: number, expiresAt: number }} coat
 * @returns {string}
 */
export function coatCardLine(weapon, { identifier, bonusLevel, expiresAt }) {
  const debuff = amazingNames([{ type: 'debuff', identifier }]).get(identifier) || identifier;
  return escapeAttr(words('line', { weapon: weapon.name, debuff, bonus: bonusLevel, until: formatDayClock(expiresAt) }));
}
