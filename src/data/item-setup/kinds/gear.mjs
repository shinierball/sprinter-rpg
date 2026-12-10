/**
 * src/data/item-setup/kinds/gear.mjs
 * The gear kind's picker tile. Gear has no questions of its own: its Workbench is its page. The type picker's tile names it,
 * and `workbenchTypeFor` in the setup window routes the tile to the gear Workbench (`src/data/workbench/kinds/gear.mjs`).
 */
import { registerSetupKind } from '../registry.mjs';

registerSetupKind({ id: 'gear', icon: 'fa-shield-halved', order: 20, createType: 'gear' });
