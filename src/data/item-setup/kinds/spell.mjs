/**
 * src/data/item-setup/kinds/spell.mjs
 * The spell's picker tile. Its questions are its Workbench: the essentials page under Question 3902 (a) is retired. The type
 * picker's tile names it, and `workbenchTypeFor` in the setup window routes the tile to the spell Workbench
 * (`src/data/workbench/kinds/spell.mjs`).
 */
import { registerSetupKind } from '../registry.mjs';

registerSetupKind({ id: 'spell', icon: 'fa-wand-magic-sparkles', group: 'abilities', order: 20, createType: 'spell', library: 'spells' });
