/**
 * src/data/item-setup/kinds/attack.mjs
 * The attack's registration: no picker tile (`picker: false`) and no page. An attack is made only on an actor, and a crawler or
 * mob sheet's "Add Attack" opens its Workbench (`workbenchTypeFor` in the setup window routes the kind there). The essentials
 * page is retired under Question 3902 (a).
 */
import { registerSetupKind } from '../registry.mjs';

registerSetupKind({ id: 'attack', icon: 'fa-hand-fist', order: 15, picker: false, createType: 'attack' });
