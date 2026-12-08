/**
 * A placed area that lasts (12.43c): its Regions carry `expiresAt` (world time, stamped by `placedAreaExtras` in
 * `area-relay.mjs`), and this expiry source hands the clock sweep (`registerExpirySource`, `duration-expiry.mjs`) every
 * placed group whose time has come, so the sweep deletes it and lists it on the Dungeon Clock card. One entry per group
 * (core, splash and ring go together). An area with no `expiresAt` stays until someone deletes it.
 */
import { areaFlagsOf, deleteRegions, findAreaRegions } from '../../utils/area/region-shapes.mjs';
import { registerExpirySource } from './duration-expiry.mjs';

/**
 * @param {number} now world time
 * @returns {Array<{ label: string, actorName: string, expire: () => Promise<void> }>} `label` is the area's name and
 *   `actorName` its scene's, so the Dungeon Clock card reads "<scene>: <area> has faded."
 */
function collectEndedAreas(now) {
  const time = Number(now) || 0;
  const groups = new Map();
  for (const region of findAreaRegions(null)) {
    const flags = areaFlagsOf(region);
    if (!Number.isFinite(flags.expiresAt) || flags.expiresAt > time) continue;
    const key = `${region.parent?.id ?? ''}:${flags.groupId}`;
    const group = groups.get(key) ?? { scene: region.parent, regions: [], name: '' };
    group.regions.push(region);
    if (flags.role === 'core' || !group.name) group.name = String(region.name ?? '');
    groups.set(key, group);
  }
  return [...groups.values()].map(({ scene, regions, name }) => ({
    label: name,
    actorName: String(scene?.name ?? ''),
    expire: () => deleteRegions(scene, regions)
  }));
}

let registered = false;
/** Register the 'placed-areas' expiry source. Once, from the ready hook. */
export function registerAreaExpiry() {
  if (registered) return;
  registered = true;
  registerExpirySource('placed-areas', { collect: collectEndedAreas });
}
