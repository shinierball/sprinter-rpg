/**
 * src/data/item-setup/kinds/deity.mjs
 * The deity's type-picker tile and its route to the Workbench (10.61 section 11.1). The window asks no questions for it: `open`
 * sends the kind to the Workbench for `createType`, which draws the deity's signature Stat, title, Skills, gifts and offering.
 */
import { registerSetupKind } from '../registry.mjs';

registerSetupKind({ id: 'deity', icon: 'fa-hands-praying', group: 'backers', order: 10, createType: 'deity', library: 'deities' });
