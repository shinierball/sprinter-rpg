/**
 * src/utils/item-check/rules/loot-box.mjs
 * The party bands (`partyMin` / `partyMax`) on a loot box's rows. Rows that stand for the same prize (the same kind and the
 * same item or table) and carry a band are read together: a party size none of them covers, or one two of them both cover, is a
 * warning, and a band whose bounds are the wrong way round counts for no party. Nothing blocks (Directive 2).
 */
import { registerItemRule, finding } from '../registry.mjs';
import { inPartyBand } from '../../../data/loot-box-rows.mjs';

/** The row's band bounds, whole numbers of at least 0 (0 = no bound), as the open engine reads them. */
const bound = (raw) => Math.max(0, Math.trunc(Number(raw)) || 0);

/** What a row stands for: its kind and the item or table it names. */
const prizeKey = (row) => [row.kind, row.tableKey, row.uuid, row.identifier].map((part) => String(part ?? '')).join('|');

registerItemRule('*', (item) => {
  if (item?.type !== 'loot' || String(item.system?.lootType ?? '').toLowerCase().trim() !== 'box') return [];
  const contents = Array.isArray(item.system?.box?.contents) ? item.system.box.contents : [];
  const rows = contents.map((row, index) => ({ ...row, partyMin: bound(row?.partyMin), partyMax: bound(row?.partyMax), index })).filter((row) => row.kind);
  const out = [];
  for (const row of rows) {
    if (row.partyMin && row.partyMax && row.partyMin > row.partyMax) out.push(finding('box.party-band-order', 'warning', `system.box.contents[${row.index}].partyMin`, { from: row.partyMin, to: row.partyMax }));
  }
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(prizeKey(row))) groups.set(prizeKey(row), []);
    groups.get(prizeKey(row)).push(row);
  }
  for (const group of groups.values()) {
    const banded = group.filter((row) => row.partyMin || row.partyMax);
    if (!banded.length) continue;
    // The sizes worth looking at: 1 up to one past the largest bound, where an open-ended row still counts
    const reach = Math.max(...banded.map((row) => Math.max(row.partyMin, row.partyMax))) + 1;
    const gaps = [];
    const overlaps = [];
    for (let size = 1; size <= reach; size += 1) {
      if (!group.some((row) => inPartyBand(row, size))) gaps.push(size);
      if (banded.filter((row) => inPartyBand(row, size)).length > 1) overlaps.push(size);
    }
    const path = `system.box.contents[${banded[0].index}]`;
    if (gaps.length) out.push(finding('box.party-band-gap', 'warning', path, { sizes: gaps.join(', ') }));
    if (overlaps.length) out.push(finding('box.party-band-overlap', 'warning', path, { sizes: overlaps.join(', ') }));
  }
  return out;
});
