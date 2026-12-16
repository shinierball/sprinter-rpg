/**
 * src/documents/hub/grind-link.mjs
 * Where the grind meets the hubs (10.78d, 6.8): the table the current neighborhood names for the party's grind.
 */
import { getCurrentNeighborhoodKey } from '../../utils/hub/current-neighborhood.mjs';
import { hubTag } from '../../utils/hub/key.mjs';
import { findHub } from './find.mjs';

/**
 * The neighborhood the party is in, with the table it names ('' for none). Null when none is current or it is gone.
 * @returns {{ key: string, name: string, ref: string }|null}
 */
export function currentNeighborhood() {
  const key = getCurrentNeighborhoodKey();
  const found = key ? findHub('neighborhood', key) : null;
  if (!found) return null;
  return { key, name: String(found.journal?.name ?? '') || key, ref: String(found.page?.system?.grind?.table ?? '').trim() };
}

/**
 * The current neighborhood's grinding table. Null when no neighborhood is current, it is gone, or it names no table.
 * Whether the ref still resolves to a table is the grind's concern (a missing table grinds as if none was named).
 * @returns {{ key: string, name: string, ref: string }|null}
 */
export function currentNeighborhoodGrindRef() {
  const here = currentNeighborhood();
  return here?.ref ? here : null;
}

/**
 * The "Start the fight" buttons a rolled grind row earns (10.78f): each `scenario` effect that names a scenario the current
 * neighborhood holds. No current neighborhood, or an id it does not hold, gives no button.
 * @param {Array<{ id: string }>} offers a rolled row's `scenarioOffers`
 * @returns {Array<{ hub: string, scenarioId: string, label: string }>} `hub` is the neighborhood's tag; `label` is the scenario's name (the effect's own label is only the table result's name)
 */
export function grindScenarioOffers(offers) {
  const here = currentNeighborhood();
  const found = here ? findHub('neighborhood', here.key) : null;
  const rows = Array.isArray(found?.page?.system?.scenarios) ? found.page.system.scenarios : [];
  return (Array.isArray(offers) ? offers : []).flatMap((offer) => {
    const row = rows.find((r) => r?.id === offer?.id);
    return row ? [{ hub: hubTag('neighborhood', here.key), scenarioId: row.id, label: String(row.name ?? '') }] : [];
  });
}
