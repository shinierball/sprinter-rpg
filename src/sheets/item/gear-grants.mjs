/**
 * Gear skill and spell bonus rows: `system.grants` rows of kind `skill` / `spell` keyed by
 * `system.identifier`. A row's `value` adds to the owned skill or spell; a spell row's `rank` is the rank an unowned
 * spell is granted at. Rows are added by the skill picker or by dropping a skill or spell on the gear sheet, so a
 * row always names its document (the grant validator rejects half-filled rows).
 */
import { identifierOptions, pickedBadge } from '../../utils/ui/identifier-options.mjs';
import { grantDisplayName } from '../../models/actors/actor-derivation.mjs';
import { grantConditionView } from './context-gear-sets.mjs';
import { rowPickView } from './row-pick-editor.mjs';
import { loc } from './row-field-views.mjs';
import { toRowArray, GEAR_BONUS_KINDS, GEAR_GRANT_KINDS, isGearBonusGrant } from '../../models/items/grant-validation.mjs';

// The two rules live with the grant validation (the Workbench's data layer reads them too); the gear sheet's modules import them from here.
export { GEAR_GRANT_KINDS, isGearBonusGrant };

/**
 * The grant rows after adding a skill or spell: an existing row for the same kind and identifier gains `value`
 * (or, with `replaceIndex`, that row is pointed at the new identifier); otherwise a new row is appended.
 * @param {Array|object} stored the item's `system.grants`
 * @param {{kind: 'skill'|'spell', identifier: string, label?: string}} ref
 * @param {{value?: number, replaceIndex?: number|null}} [options]
 * @returns {{rows: object[], row: object|null}} a copy of the rows, and the row added or changed (null when `ref` is invalid)
 */
export function addGearGrant(stored, ref, { value = 1, replaceIndex = null } = {}) {
  const rows = toRowArray(stored).map(r => ({ ...r }));
  const kind = GEAR_BONUS_KINDS.includes(ref?.kind) ? ref.kind : null;
  const identifier = String(ref?.identifier ?? '').trim();
  if (!kind || !identifier) return { rows, row: null };
  const label = String(ref.label ?? '').trim();
  if (Number.isInteger(replaceIndex) && isGearBonusGrant(rows[replaceIndex]) && rows[replaceIndex].kind === kind) {
    Object.assign(rows[replaceIndex], { identifier, label, uuid: '' });
    return { rows, row: rows[replaceIndex] };
  }
  const existing = rows.find(r => isGearBonusGrant(r) && r.kind === kind && r.identifier === identifier);
  if (existing) {
    existing.value = (Number(existing.value) || 0) + (Number(value) || 0);
    return { rows, row: existing };
  }
  const row = kind === 'spell'
    ? { kind, identifier, label, rank: 1, value: 0 }
    : { kind, identifier, label, value: Number(value) || 0 };
  rows.push(row);
  return { rows, row };
}

/**
 * Sheet rows for the gear "Skill & Spell bonuses" table, with their index into `system.grants` and a precomputed
 * identifier select (catalog entries of the row's kind; a non-catalog identifier is kept as its own option).
 * @param {Array|object} grants
 * @param {{skills?: object[], spells?: object[], gearSets?: object|null}} [lists] the entries to offer (default: the registry catalogs);
 *   `gearSets` is `gearSetsView(item)`, which gives each row its `condition` view (Tier and Condition controls)
 * @returns {Array<{idx: number, kind: string, isSpell: boolean, identifier: string, name: string, label: string, value: number, rank: number, enchantment: string, options: Array<{value: string, label: string, selected: boolean}>}>}
 */
export function gearGrantRows(grants, lists = {}) {
  return toRowArray(grants).flatMap((row, idx) => {
    // 12.44 (Question 4920 b): a rank_raise row lists as a Rank floor ("raised to Rank N", "+M at N or above"), never as a bonus
    if (row?.kind === 'rank_raise') return [raiseGrantRow(row, idx, lists)];
    if (!isGearBonusGrant(row)) return [];
    const name = grantDisplayName(row, row.kind);
    const options = identifierOptions((row.kind === 'spell' ? lists.spells : lists.skills) ?? row.kind, row.identifier, { fallbackLabel: name });
    return [{
      idx, kind: row.kind, isSpell: row.kind === 'spell', identifier: row.identifier || '', name, label: typeof row.label === 'string' ? row.label : '',
      value: Number(row.value) || 0, rank: Number(row.rank) || 1,
      // The ledger id of the enchantment that wrote the row (3.15): the table shows an [ENCHANTMENT] badge for it
      enchantment: typeof row.enchantment === 'string' ? row.enchantment : '',
      options,
      sourceBadge: pickedBadge(options),
      condition: grantConditionView(lists.gearSets, row, `system.grants.${idx}`)
    }];
  });
}

/** The table row of a `rank_raise` grant: the Skill it names (or its tag or query, read-only), the floor and the step above it. */
function raiseGrantRow(row, idx, lists) {
  const identifier = typeof row.identifier === 'string' ? row.identifier : '';
  const name = identifier ? grantDisplayName(row, 'skill') : String(row.tag || row.query || '');
  const hasQuery = ['all', 'any', 'none'].some((bucket) => Array.isArray(row.query?.[bucket]) && row.query[bucket].length > 0);
  // A row that names a tag or a query shows it read-only; any other lists the Skills, with a blank for "chosen when received" (12.45)
  const options = identifier || !(row.tag || hasQuery)
    ? identifierOptions(lists.skills ?? 'skill', identifier, { fallbackLabel: name, blankLabel: loc('COG.GearSheet.Grants.ChosenOnReceipt') })
    : [];
  return {
    idx, kind: 'rank_raise', isRaise: true, isSpell: false, identifier, name, label: typeof row.label === 'string' ? row.label : '',
    floor: Number(row.floor) || 0, value: Number(row.value) || 0, rank: 1, giveIfMissing: row.giveIfMissing === true,
    pick: rowPickView('grants', row, idx),
    enchantment: typeof row.enchantment === 'string' ? row.enchantment : '',
    options, sourceBadge: pickedBadge(options),
    condition: grantConditionView(lists.gearSets, row, `system.grants.${idx}`)
  };
}

/**
 * 12.46 (Question 5068 a): the value and rank column headers of the grant table. The table has one header row, so it reads
 * "Rank Floor" / "Step" only when every row is a Rank floor row; a table that mixes kinds names both meanings of the column.
 * @param {Array<{isRaise?: boolean}>} rows `gearGrantRows` output
 * @returns {{valueHeader: string, rankHeader: string, rankHeaderTip: string}} localisation keys
 */
export function gearGrantHeaders(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const raises = list.filter((r) => r?.isRaise).length;
  if (raises > 0 && raises === list.length) {
    return { valueHeader: 'COG.GearSheet.Grants.RaiseFloor', rankHeader: 'COG.GearSheet.Grants.RaiseStep', rankHeaderTip: 'COG.GearSheet.Grants.RaiseStepTip' };
  }
  if (raises > 0) {
    return { valueHeader: 'COG.GearSheet.Grants.RankBonusOrFloor', rankHeader: 'COG.GearSheet.Grants.GrantRankOrStep', rankHeaderTip: 'COG.GearSheet.Grants.GrantRankOrStepTip' };
  }
  return { valueHeader: 'COG.GearSheet.Grants.RankBonus', rankHeader: 'COG.GearSheet.Grants.GrantRank', rankHeaderTip: 'COG.GearSheet.Grants.GrantRankTip' };
}
