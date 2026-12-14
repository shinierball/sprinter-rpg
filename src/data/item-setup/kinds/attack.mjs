/**
 * src/data/item-setup/kinds/attack.mjs
 * The attack's registration: no page. An attack is made only on an actor. The grouped picker lists it under Abilities when the window has an actor (`listed`). A crawler or
 * mob sheet's "New Attack" opens its Workbench (`workbenchTypeFor` in the setup window routes the kind there). The essentials
 * page is retired under Question 3902 (a).
 */
import { registerSetupKind } from '../registry.mjs';

registerSetupKind({ id: 'attack', icon: 'fa-hand-fist', group: 'abilities', order: 30, listed: ({ actor }) => Boolean(actor), createType: 'attack' });
