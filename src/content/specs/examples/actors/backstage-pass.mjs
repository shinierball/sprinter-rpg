/**
 * src/content/specs/examples/actors/backstage-pass.mjs
 * Unreleased set "Backstage Pass": the Craft Services Cart, `exampleId('bp', 'a', 2)`, an NPC merchant tagged
 * `faction.stage_crew`, the group the Crew Lanyard's rows name. Merchant settings as the Gift Shop's Studio Gift Shop
 * (the default rates). Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

const stat = (value) => ({ value });

export const SPECS = Object.freeze([
  {
    type: 'npc',
    _id: exampleId('bp', 'a', 2),
    name: 'Craft Services Cart',
    img: 'icons/svg/chest.svg',
    system: {
      tags: ['faction.stage_crew'],
      abilities: { str: stat(4), dex: stat(4), con: stat(5), int: stat(5), cha: stat(7) },
      details: { level: 1, notes: 'Run by the crew, for the crew. Anyone else is a guest, and guests pay what the sign says.' },
      merchant: { enabled: true, sellRate: 100, buyRate: 100, acceptsHaggling: true, junkPrice: 2, bulkFrom: 10 }
    },
    items: []
  }
]);
