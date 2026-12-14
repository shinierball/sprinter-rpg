/**
 * src/data/item-setup/kinds/patron.mjs
 * The patron's type-picker tile and its route to the Workbench (10.61 section 11.1). The window asks no questions for it: `open`
 * sends the kind to the Workbench for `createType`, which draws the patron's performance and mentored Skills, advice and access.
 */
import { registerSetupKind } from '../registry.mjs';

registerSetupKind({ id: 'patron', icon: 'fa-handshake', group: 'backers', order: 20, createType: 'patron', library: 'patrons' });
