/**
 * src/data/item-setup/kinds/debuff.mjs
 * The debuff's entry in the item setup picker. The Workbench asks its questions (`src/data/workbench/kinds/debuff.mjs`); the
 * window hands the choice to it, so the kind keeps no page of its own.
 */
import { registerSetupKind } from '../registry.mjs';

registerSetupKind({ id: 'debuff', icon: 'fa-angles-down', group: 'effects', order: 20, createType: 'debuff', library: 'buffs' });
