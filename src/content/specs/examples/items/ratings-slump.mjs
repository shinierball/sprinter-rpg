/**
 * src/content/specs/examples/items/ratings-slump.mjs
 * Unreleased set "Ratings Slump", items: one loot box, `exampleId('rs', 'i', 1)`, a Gold box whose one row is a magic item with no
 * tier of its own. Such a row follows the box's tier, so when the AI Imbalance dial lifts the tier the item it generates is
 * rolled at the higher one (a row with a tier of its own is left as written). The description carries the macro that adds a
 * stage to the dial: a stage is registered by a module or macro, never stored. Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

export const SPECS = Object.freeze([
  {
    type: 'loot',
    _id: exampleId('rs', 'i', 1),
    name: 'Sweeps Week Mystery Box',
    img: 'icons/containers/chest/chest-reinforced-steel-red.webp',
    system: {
      identifier: 'sweeps-week-mystery-box',
      description: '<p>Packed in a hurry when the numbers fell. The label says GOLD. The prize inside is whatever the System AI decided the audience wanted that week, and the AI is not telling.</p>'
        + '<p>To give the AI a stage of its own, run this once as a macro or from a module:</p>'
        + '<pre>game.cog.content.registerImbalanceStage({\n  id: \'sweeps-week\', label: \'Sweeps Week\', rank: 45,\n  lootTierSteps: 1, mobFloorBonus: 2, stream: { band: \'strong\' }\n});</pre>',
      lootType: 'box',
      quantity: 1,
      box: {
        tier: 'gold',
        contents: [{ kind: 'magicItem' }],
        whenEmpty: ''
      }
    }
  }
]);
