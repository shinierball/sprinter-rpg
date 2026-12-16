/**
 * src/content/specs/examples/tables/night-market.mjs
 * Unreleased set "Night Market", tables: "Night Market Incidents", `exampleId('nm', 't', 1)`, the six-row grinding table the
 * neighborhood names in `grind.table` (the book gives each neighborhood six of its own). A neighborhood-scope grinding table
 * built through `buildPayload('rolltable', spec)`. Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

export const SPECS = Object.freeze([
  {
    type: 'rolltable',
    _id: exampleId('nm', 't', 1),
    key: 'example.night-market-incidents',
    name: 'Night Market Incidents',
    img: 'icons/svg/d20-grey.svg',
    formula: '1d6',
    grind: { scope: 'neighborhood', floors: [] },
    description: 'What happens in the Night Market while the party grinds. Roll once per grinding session.',
    rows: [
      { roll: 1, name: 'Late Opening', narrative: 'A stall opens an hour late and the crowd drifts toward the party. The party grinds extra hours.', options: [{ kind: 'grindHours', formula: '1' }] },
      { roll: 2, name: 'Licence Inspection', narrative: 'An inspector with a clipboard asks to see everyone\'s licence. The party loses an hour to explaining.', options: [{ kind: 'grindHours', formula: '-1' }] },
      { roll: 3, name: 'Wrong Turn at the Noodle Row', narrative: 'A queue that does not end swallows the party for a while. The GM picks how much floor time goes.', options: [{ kind: 'floorTime', formula: '1', per: 'hours' }, { kind: 'floorTime', formula: '1d2', per: 'hours' }] },
      { roll: 4, name: 'A Quiet Night', narrative: 'The lanterns hum and nobody bothers the party. The hours pass without incident.' },
      { roll: 5, name: 'Lantern Salvage', narrative: 'A string of lanterns comes down in the alley. The party finds a few worth keeping.' },
      { roll: 6, name: 'The Queue Gets Ideas', narrative: 'Someone at the front of the line points at the party and the whole line turns. Another fight is coming, if the GM wants one.', options: [{ kind: 'scenario', id: 's2' }] }
    ]
  }
]);
