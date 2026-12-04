/**
 * src/content/specs/examples/items/trophy-case.mjs
 * Unreleased set "Trophy Case": seven house achievements and a box kind that the first achievements pay in. The seven
 * are the ones that shipped with the bundled achievements pack before the book's own three took its place; each keeps
 * the `_id` it had there (`dccach0000000004` to `10`), so a world copy still points at the same document, and takes a new
 * identifier (migration `achievement-examples-source`). They pay boxes only, no AI Favor and no XP, as the book's
 * achievements do. Three original box kinds (`lootbox.swag`, `lootbox.catering`, `lootbox.wardrobe`, registered by the
 * examples' tags) name the generic box a reward row pays ("Silver Swag Box"); one row waits for the GM to fill its box.
 * `exampleId('tc', 'i', 1)`: the Swag Box template, a loot box that carries a kind. Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

/** A reward row: the generic box of `tier`, of `kind` (a `lootbox.*` tag id, or none). */
const row = (tier, kind = '', whenEmpty = '') => ({ tier, kind, quantity: 1, uuid: '', identifier: '', name: '', whenEmpty });

/** An achievement that pays boxes only. */
const achievement = (id, img, name, identifier, tier, category, quote, description, reward, rewardContents, rewardBoxes) => ({
  type: 'achievement',
  _id: id,
  name,
  img,
  system: { identifier, tier, category, quote, description: `<p>${description}</p>`, reward, rewardContents, rewardBoxes }
});

export const SPECS = Object.freeze([
  achievement('dccach0000000004', 'icons/svg/sound.svg', 'Loudest in the Room', 'loudest-in-the-room', 'gold', 'Spectacle',
    'The crowd chose a favorite. The crowd was asked afterwards to confirm. It confirmed, louder.',
    'Be the contestant the studio audience cheers loudest for in a scene, as the GM judges it.',
    'Gold Swag Box', 'Whatever the swag table holds at Gold.', [row('gold', 'lootbox.swag')]),
  achievement('dccach0000000005', 'icons/svg/regen.svg', 'Walked It Off', 'walked-it-off', 'bronze', 'Endurance',
    'You were told that was a lot of damage. You said you had not noticed. A snack is on its way.',
    'Take a hit that empties a Health Bar slot and finish the scene on your feet.',
    'Bronze Catering Box', 'Whatever catering sends up at Bronze.', [row('bronze', 'lootbox.catering')]),
  achievement('dccach0000000006', 'icons/svg/wing.svg', 'Stuck the Landing', 'stuck-the-landing', 'silver', 'Stunts',
    'Ten feet, fifty feet, a trampoline: the judges do not care and neither does the floor. Hold the pose.',
    'Fall or be thrown a full story or more and land with no damage taken.',
    'Silver Wardrobe Box', 'Whatever wardrobe has left on the rack at Silver. It waits for the GM to fill it.', [row('silver', 'lootbox.wardrobe', 'keep')]),
  achievement('dccach0000000007', 'icons/svg/book.svg', 'Read the Fine Print', 'read-fine-print', 'bronze', 'Paperwork',
    'Nobody has ever read the whole thing. You read the whole thing. Legal would like a word, and a box.',
    'Find a clause in a contract before you sign it, and say so out loud.',
    'Bronze Box', 'The ordinary prizes of a Bronze box.', [row('bronze')]),
  achievement('dccach0000000008', 'icons/svg/heal.svg', 'Caught on the Kiss Cam', 'caught-on-the-kiss-cam', 'silver', 'Spectacle',
    'The camera found you. You waved. The camera found somebody else. You waved at that one too.',
    'Be the contestant the show\'s camera finds during a crowd interlude, once per Floor.',
    'Silver Swag Box', 'Whatever the swag table holds at Silver.', [row('silver', 'lootbox.swag')]),
  achievement('dccach0000000009', 'icons/svg/upgrade.svg', 'Understudy Steps Up', 'understudy-steps-up', 'gold', 'Teamwork',
    'The lead is unavailable and nobody knows why. The part is yours. Please do not ask about the lead.',
    'Finish a Floor objective that another contestant started and could not carry through.',
    'Gold Catering Box', 'Whatever catering sends up at Gold.', [row('gold', 'lootbox.catering')]),
  achievement('dccach0000000010', 'icons/svg/lightning.svg', 'Not Our Malfunction', 'not-our-malfunction', 'platinum', 'Spectacle',
    'A trap went off the wrong way. It was not in the script and it was not your fault. The sponsors are delighted.',
    'Be in the room when a trap or hazard goes off against the creatures that set it.',
    'Platinum Wardrobe Box', 'Whatever wardrobe has at Platinum.', [row('platinum', 'lootbox.wardrobe')]),
  {
    type: 'loot',
    _id: exampleId('tc', 'i', 1),
    name: 'Studio Swag Box',
    img: 'icons/containers/chest/chest-reinforced-steel-red.webp',
    system: {
      identifier: 'studio-swag-box',
      description: '<p>A box of the swag kind: whatever the studio had too much of. It holds a handful of coins and nothing the studio could not spare.</p>',
      lootType: 'box',
      quantity: 1,
      box: { tier: 'silver', kind: 'lootbox.swag', contents: [{ kind: 'gold', formula: '2d6*10' }], whenEmpty: '' }
    }
  }
]);
