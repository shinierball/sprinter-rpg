/**
 * The inventory's tab strip and History tab (Determine Value): one tab per category the crawler holds, All first, and
 * History for a viewer who may see it. Pure view building; the sheet instance keeps the chosen tab.
 */
import { itemHistoryOf } from '../../utils/item-history/item-history.mjs';
import { formatDayClock } from '../../utils/time/timing.mjs';

export const ALL_TAB = 'all';
export const HISTORY_TAB = 'history';

/**
 * @param {Array<{id: string, label: string, icon: string, items: Array<object>}>} groups `groupItemsByCategory` result
 * @param {{ active?: string, history: boolean, labels: { all: string, history: string } }} opts
 * @returns {{ tabs: Array<object>, active: string, groups: Array<object> }} `groups` is the active category's group, or all of them
 */
export function inventoryTabsView(groups, { active, history, labels }) {
  const total = groups.reduce((sum, g) => sum + g.items.length, 0);
  const tabs = [
    { id: ALL_TAB, label: labels.all, icon: 'fa-solid fa-boxes-stacked', count: total },
    ...groups.map((g) => ({ id: g.id, label: g.label, icon: g.icon, count: g.items.length }))
  ];
  if (history) tabs.push({ id: HISTORY_TAB, label: labels.history, icon: 'fa-solid fa-clock-rotate-left', count: null });
  const chosen = tabs.some((t) => t.id === active) ? active : ALL_TAB;
  return {
    tabs: tabs.map((t) => ({ ...t, active: t.id === chosen })),
    active: chosen,
    groups: chosen === ALL_TAB || chosen === HISTORY_TAB ? groups : groups.filter((g) => g.id === chosen)
  };
}

/**
 * One row per item that has former owners or uses on record, newest-owner first. Items with no record are left out.
 * @param {Array<object>} items held gear and loot
 * @returns {Array<object>}
 */
export function historyRowsOf(items) {
  const rows = [];
  for (const item of items) {
    const record = itemHistoryOf(item);
    if (!record.owners.length && !record.uses.count) continue;
    const last = record.uses.last.at(-1) ?? null;
    const owners = [...record.owners].reverse().map((o) => ({ name: o.name, left: formatDayClock(o.until) }));
    const lastLabel = last ? `${formatDayClock(last.at)}${last.by ? ` (${last.by})` : ''}` : '';
    rows.push({
      id: item.id,
      name: item.name,
      img: item.img,
      uses: record.uses.count,
      lastUse: lastLabel,
      owners,
      ownersLabel: owners.map((o) => o.name).join(', '),
      tooltip: owners.map((o) => `${o.name} (until ${o.left})`).join('; ')
    });
  }
  return rows;
}
