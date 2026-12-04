/**
 * src/content/specs/examples/items/aftershock.mjs
 * Unreleased set "Aftershock": one house spell, the Earthquake, written for this system. A placed 20-foot Blast that
 * trips everyone caught in it (the Take Down Debuff on a hit), leaves difficult terrain behind, staggers at Rank 10 and
 * pierces armor and widens at Rank 15. It keeps the `_id` it had when it shipped with the bundled spells
 * (`dccspl0000000055`), so a world that already holds a copy still points at the same document.
 * Original text, written for this system.
 */
export const SPECS = Object.freeze([
  {
    type: 'spell',
    _id: 'dccspl0000000055',
    name: 'Earthquake',
    img: 'icons/magic/earth/strike-fist-stone-gray.webp',
    system: {
      identifier: 'earthquake',
      rank: 1,
      stat: 'str',
      manaCost: 15,
      range: '30 feet',
      checkType: 'attack',
      baseDamage: { dice: '2d10', stat: 'none', damageType: 'Bludgeoning' },
      aiFavor: 1,
      limitations: 'Must be cast while standing on solid floor.',
      quote: 'The set was never load-bearing. Nobody told the set.',
      description: '<p>Attack, Bludgeoning, Strength. You stamp once and the floor files a complaint. Make one Spell Attack against every creature in a 20ft Blast radius; each one it hits takes 2d10 Bludgeoning damage and gains the Take Down Debuff. Ranks 5, 10 and 15 each add 1d10 base damage.</p>',
      upgrades: {
        rank5: '+1d10 base damage. The Blast is left as difficult terrain.',
        rank10: '+1d10 base damage, and everyone hit also gains the Staggered Debuff.',
        rank15: '+1d10 base damage, +10ft Blast radius, and the blast turns Armor-Piercing (DR does not apply).'
      },
      tags: ['delivery.placed'],
      delivery: 'placed',
      area: { hasArea: true, shape: 'blast', radius: 20, targetFilter: 'enemies' },
      onHit: { debuffs: ['condition.take_down'] },
      rankBreaks: {
        rank5: { rank: 5, damageDice: '1d10', notes: '+1d10 base damage. The Blast is left as difficult terrain.' },
        rank10: { rank: 10, damageDice: '1d10', debuff: 'staggered', notes: '+1d10 base damage, and everyone hit also gains the Staggered Debuff.' },
        rank15: { rank: 15, damageDice: '1d10', area: { radiusBonus: 10 }, isArmorPiercing: true, notes: '+1d10 base damage, +10ft Blast radius, and the blast turns Armor-Piercing (DR does not apply).' }
      }
    }
  }
]);
