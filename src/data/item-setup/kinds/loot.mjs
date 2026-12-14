/**
 * src/data/item-setup/kinds/loot.mjs
 * The loot entry in the item setup picker. The loot Workbench asks its questions and picks the window by the loot type
 * (`src/data/workbench/kinds/loot.mjs`); the window hands the choice to it, so the kind keeps no page of its own.
 */
import { registerSetupKind } from '../registry.mjs';

registerSetupKind({ id: 'loot', icon: 'fa-flask', group: 'loot', order: 10, createType: 'loot', library: 'items' });
