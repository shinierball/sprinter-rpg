/**
 * src/content/specs/examples/items/stage-fright.mjs
 * Unreleased set "Stage Fright": debuffs that stop the Step and debuffs the bearer can get out of. `exampleId('sf', 'i', 1..8)`.
 *   1 Spotlight Freeze     `rule.no-step` (the free Step is gone) and ends when one hit costs a Health Bar slot (`endsOnSlotsLost`)
 *   2 Taped to the Mark   an escape check: Strength or Dexterity, or Escape Artist, against the holder's Dexterity (Unopposed when nobody holds)
 *   3 Cable Snarl         an escape check against a set Difficulty with no foe (Intelligence, Unopposed)
 *   4 Hostile Handshake   an escape check: Constitution against the holder's Constitution
 *   5 Charm Offensive     an escape check: Charisma against the holder's Intelligence
 *   6 Mid-Sentence        an escape check: Charisma against the holder's Charisma
 *   7 Cue Card Stupor     an escape check: Intelligence against the Stat Difficulty (the default formula)
 *   8 Pinned to the Mark  an escape that is the Step itself, and that takes the Step away while it lasts
 * Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

const id = (n) => exampleId('sf', 'i', n);
const COMBAT = Object.freeze({ type: 'combat', value: 0 });
const q = (all = [], any = [], none = []) => ({ all, any, none });

const debuff = (n, name, img, identifier, description, extra) => ({
  type: 'debuff',
  _id: id(n),
  name,
  img,
  system: { identifier, severity: 'Minor', description: `<p>${description}</p>`, durationConfig: COMBAT, ...extra }
});

export const SPECS = Object.freeze([
  debuff(1, 'Spotlight Freeze', 'icons/svg/terror.svg', 'spotlight-freeze',
    'The light finds you and your feet vote against it. You cannot take the free Step that comes with an Action. It passes the moment one hit costs you a Health Bar slot, which the producers call a cure.',
    { tags: ['rule.no-step'], durationConfig: { type: 'combat', value: 0, endsOnSlotsLost: 1 } }),
  debuff(2, 'Taped to the Mark', 'icons/svg/net.svg', 'taped-to-the-mark',
    'Someone has gaffer-taped you to the floor. Spend an Action on the Escape button: roll Strength, Dexterity or Escape Artist against the holder\'s Dexterity, or against a plain Difficulty when nobody is holding on. A Success ends it.',
    { escape: { mode: 'check', stats: ['str', 'dex'], skill: q(['id.skill.escape-artist']), difficulty: 'opposed', opposedStat: 'dex', unopposedWhenFree: true } }),
  debuff(3, 'Cable Snarl', 'icons/svg/net.svg', 'cable-snarl',
    'Forty feet of extension cord have taken an interest in your ankles. Roll Intelligence against the Unopposed Difficulty to work out which end is which. A Success ends it.',
    { escape: { mode: 'check', stats: ['int'], difficulty: 'unopposed' } }),
  debuff(4, 'Hostile Handshake', 'icons/svg/combat.svg', 'hostile-handshake',
    'The host will not let go of your hand and the camera is rolling. Roll Constitution against the host\'s Constitution to keep your smile and your hand. A Success ends it.',
    { escape: { mode: 'check', stats: ['con'], difficulty: 'opposed', opposedStat: 'con' } }),
  debuff(5, 'Charm Offensive', 'icons/svg/aura.svg', 'charm-offensive',
    'A talk-show guest has decided you are friends. Roll Charisma against their Intelligence to make an exit sound like a favour. A Success ends it.',
    { escape: { mode: 'check', stats: ['cha'], difficulty: 'opposed', opposedStat: 'int' } }),
  debuff(6, 'Mid-Sentence', 'icons/svg/sound.svg', 'mid-sentence',
    'The scene starts with you mid-sentence and no memory of the sentence. Roll Charisma against the director\'s Charisma to claim you meant to do that. A Success ends it.',
    { escape: { mode: 'check', stats: ['cha'], difficulty: 'opposed', opposedStat: 'cha' } }),
  debuff(7, 'Cue Card Stupor', 'icons/svg/daze.svg', 'cue-card-stupor',
    'The cue cards are in a language you almost speak. Roll Intelligence against the Stat Difficulty to find your place. A Success ends it.',
    { escape: { mode: 'check', stats: ['int'], difficulty: 'stat' } }),
  debuff(8, 'Pinned to the Mark', 'icons/svg/anchor.svg', 'pinned-to-the-mark',
    'A stagehand has stepped on your cape. You cannot take the free Step with an Action. Taking the Step is how you leave the cape behind, and it ends this.',
    { tags: ['rule.no-step'], escape: { mode: 'step' } })
]);
