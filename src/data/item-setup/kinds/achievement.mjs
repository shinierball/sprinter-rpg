/**
 * src/data/item-setup/kinds/achievement.mjs
 * The achievement's entry in the item setup picker. The Workbench asks its questions (`src/data/workbench/kinds/achievement.mjs`);
 * the window hands the choice to it, so the kind keeps no page of its own.
 */
import { registerSetupKind } from '../registry.mjs';

registerSetupKind({ id: 'achievement', icon: 'fa-trophy', group: 'rewards', order: 10, createType: 'achievement', library: 'achievements' });
