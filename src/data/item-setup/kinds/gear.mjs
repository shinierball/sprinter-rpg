/**
 * src/data/item-setup/kinds/gear.mjs
 * The gear kind's picker tile, and the plain Gear tile (13.2). Gear has no questions of its own: its Workbench is its page. The
 * type picker's tile names it, and `workbenchTypeFor` in the setup window routes the tile to the gear Workbench
 * (`src/data/workbench/kinds/gear.mjs`); the plain Gear tile's `seed` starts that Workbench with no slot.
 */
import { registerSetupKind } from '../registry.mjs';

registerSetupKind({ id: 'gear', icon: 'fa-shield-halved', order: 20, createType: 'gear' });

/** The plain Gear kind (13.2, Question 5271): the gear Workbench with no slot and the Weapon box off. */
export const PLAIN_GEAR_KIND = 'plain_gear';

// Off the picker unless the window includes it (the setup window does).
registerSetupKind({ id: PLAIN_GEAR_KIND, icon: 'fa-toolbox', order: 21, createType: 'gear', picker: false, seed: { system: { slot: '', isWeapon: false } } });
