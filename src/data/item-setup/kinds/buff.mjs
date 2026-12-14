/**
 * src/data/item-setup/kinds/buff.mjs
 * The buff's entry in the item setup picker. The Workbench asks its questions (`src/data/workbench/kinds/buff.mjs`); the
 * window hands the choice to it, so the kind keeps no page of its own.
 */
import { registerSetupKind } from '../registry.mjs';

registerSetupKind({ id: 'buff', icon: 'fa-angles-up', group: 'effects', order: 10, createType: 'buff', library: 'buffs' });
