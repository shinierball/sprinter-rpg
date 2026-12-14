/**
 * src/data/item-setup/kinds/space-upgrade.mjs
 * The space upgrade's type-picker tile and its route to the Workbench (10.61 section 11.1). The window asks no questions for it:
 * `open` sends the kind to the Workbench for `createType`, which draws the bonuses, the training room, the crafting table and the studio.
 */
import { registerSetupKind } from '../registry.mjs';

registerSetupKind({ id: 'space_upgrade', icon: 'fa-house-chimney', group: 'rewards', order: 20, createType: 'space_upgrade' });
