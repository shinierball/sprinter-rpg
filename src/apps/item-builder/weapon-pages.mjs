/**
 * The weapon kind's extra page context for the advanced item builder: the draft's name and picture, the Skill rows with
 * the Base Damage each rolls, the damage and to-hit row blocks the Damage and Extras pages draw, the Rank readout, and
 * the row tables the More page draws. Runs after the item sheet's own context has been prepared over the draft.
 */
import { localiseKey as t } from '../../utils/lang-text.mjs';
import { toStringList } from '../../utils/first-scalar.mjs';
import { skillRows } from '../../data/item-setup/kinds/weapon.mjs';
import { weaponReadoutContext } from '../../sheets/item/context-weapon.mjs';

/** The row arrays the Damage and Extras pages edit; the More page draws every other table. */
const DAMAGE_ARRAY = 'damageModifiers';
const ATTACK_ARRAY = 'attackModifiers';
const SHOWN_ELSEWHERE = new Set([DAMAGE_ARRAY, ATTACK_ARRAY]);

/**
 * @param {object} context the window's context, already holding the sheet's context for the draft
 * @param {object} host the draft host
 * @param {{ find?: Function, list?: Function }} resolver the Skill catalogs
 * @returns {object} the same context
 */
export function weaponPageContext(context, host, resolver) {
  context.draftName = host.name;
  // The name Create uses when none is typed: the suggestion a Workbench handed over, else the type's default ("New Weapon").
  context.draftNamePlaceholder = host.placeholder;
  context.draftImg = host.img || 'icons/svg/sword.svg';

  const blocks = context.rowEditors?.blocks ?? [];
  const addBar = context.rowEditors?.addBar ?? [];
  context.damageBlock = blocks.find((b) => b.arrayKey === DAMAGE_ARRAY) ?? null;
  context.attackBlock = blocks.find((b) => b.arrayKey === ATTACK_ARRAY) ?? null;
  context.attackAdd = addBar.find((b) => b.arrayKey === ATTACK_ARRAY) ?? null;
  context.otherRowBlocks = blocks.filter((b) => !SHOWN_ELSEWHERE.has(b.arrayKey));
  context.otherRowAdds = addBar.filter((b) => !SHOWN_ELSEWHERE.has(b.arrayKey));

  const rows = skillRows(toStringList(host.system.associatedSkills), resolver);
  context.skillRows = rows.map((row) => ({
    ...row, note: !row.inWorld ? `(${t('COG.ItemSetup.Kind.weapon.skills.NotInWorld')})` : (row.baseDamage || `(${t('COG.ItemSetup.Kind.weapon.skills.NoDamage')})`)
  }));
  context.hasMissingSkill = rows.some((row) => !row.inWorld);

  Object.assign(context, weaponReadoutContext(host.system, resolver));
  return context;
}
