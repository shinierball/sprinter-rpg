/**
 * The gold value input of a gear or loot sheet.
 * The GM's input shows only a price set by hand (blank when the worth is worked out), the suggestion as its placeholder, a
 * "Set by hand" or "Automatic" mark, a "Partial" mark when some effects could not be priced, an Auto button to go back to
 * automatic and a breakdown tooltip. A player sees the worth as a number where Determine Value allows it, `???` below that.
 */
import { itemValueBreakdown } from '../../documents/item/item-value.mjs';
import { langText } from '../../utils/lang-text.mjs';

const text = langText({
  'COG.ItemValue.TipAutomatic': 'Automatic: {gold} gold, worked out from what the item does.',
  'COG.ItemValue.TipSet': 'Set by hand: {value} gold. Worked out from the item it would be {gold}.',
  'COG.ItemValue.TipPart': '{label}: {gold}',
  'COG.ItemValue.TipPartNegative': '{label}: -D {d}',
  'COG.ItemValue.TipPartNote': '{label}: {gold} ({note})',
  'COG.ItemValue.TipLasting': 'Lasting effects together (D {d}): {gold}',
  'COG.ItemValue.TipNotPriced': 'Not priced: {list}'
});

/** A gold amount with thousands separators, as the sheet and the Workbench print it. */
const grouped = (n) => Number(n).toLocaleString();

/** D as the tooltip prints it: two decimals at most (the computation keeps every digit). */
const roundD = (d) => Number(d.toFixed(2));

/** Item types whose `system.value` is a gold price. */
const PRICED_TYPES = new Set(['gear', 'loot']);

/**
 * @param {object} context the sheet context (mutated: `itemValue`)
 * @param {Item} item
 */
export function buildValueContext(context, item) {
  context.itemValue = null;
  if (!PRICED_TYPES.has(item.type)) return;
  const breakdown = itemValueBreakdown(item);
  const worth = breakdown.set ? breakdown.setValue : breakdown.gold;
  // A player never sees whether the worth is automatic or what it is made of (it would name effects not yet identified).
  if (!context.isGM) {
    context.itemValue = { shown: worth, shownText: grouped(worth) };
    return;
  }
  const lines = [breakdown.set
    ? text('COG.ItemValue.TipSet', { value: grouped(breakdown.setValue), gold: grouped(breakdown.gold) })
    : text('COG.ItemValue.TipAutomatic', { gold: grouped(breakdown.gold) })];
  for (const part of breakdown.parts) {
    // A part below zero takes gold off the total: its D shows, since the curve of a negative D is 0 gold.
    if (part.bonusLevel < 0) { lines.push(text('COG.ItemValue.TipPartNegative', { label: part.label, d: roundD(Math.abs(part.d)) })); continue; }
    const gold = Math.round(part.gold);
    lines.push(part.note ? text('COG.ItemValue.TipPartNote', { label: part.label, gold: grouped(gold), note: part.note }) : text('COG.ItemValue.TipPart', { label: part.label, gold: grouped(gold) }));
  }
  if (breakdown.lasting.d > 0) lines.push(text('COG.ItemValue.TipLasting', { d: roundD(breakdown.lasting.d), gold: grouped(Math.round(breakdown.lasting.gold)) }));
  const unpriced = breakdown.unpriced.map((u) => u.label || u.source);
  if (unpriced.length) lines.push(text('COG.ItemValue.TipNotPriced', { list: unpriced.join(', ') }));
  context.itemValue = {
    setByHand: breakdown.set,
    // The input: only a price set by hand, blank otherwise, so a save never stores the suggestion as a price.
    typed: breakdown.set ? breakdown.setValue : '',
    placeholder: String(breakdown.gold),
    partial: !breakdown.set && unpriced.length > 0,
    unpriced: unpriced.join(', '),
    tooltip: lines.join(' | '),
    shown: worth,
    shownText: grouped(worth)
  };
}
