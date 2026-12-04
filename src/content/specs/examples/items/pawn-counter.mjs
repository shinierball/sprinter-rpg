/**
 * src/content/specs/examples/items/pawn-counter.mjs
 * Unreleased set "Pawn Counter": the studio's lost-and-found, thirty-eight things contestants left behind. They are the
 * house items that shipped in the bundled items pack before the books' own gear took its place: seven weapons and shields,
 * five pieces of armor, four accessories, twelve potions, scrolls, wands, a torch bundle and a scratch ticket, five saddles
 * and five sets of pet tooth caps. Each keeps the `_id` it had there (`dccwpn`, `dccamr`, `dccacc`, `dccitm`, `dccsad`,
 * `dcctth`), so a world copy still points at the same document (migration `items-examples-source`); the names and text are
 * new. Their numbers follow the rules: no armor takes Evade away, the bow reaches 100 ft, the Armor-Piercing caps ignore all
 * Damage Resistance, the two medic-tent tonics heal 5 and 7 Health Bar slots (the 7 mends one Minor Injury), and no gear
 * grants more than +2 to a Stat at these prices. Original text, written for this system.
 */
export const SPECS = Object.freeze([
  {
    _id: 'dccwpn0000000001',
    name: 'Nailed Lectern Leg',
    type: 'gear',
    img: 'icons/svg/sword.svg',
    system: {
      slot: 'hands',
      quantity: 1,
      value: 15,
      equipped: false,
      isWeapon: true,
      cooldown: { value: 0, unit: '' },
      tags: ['kind.gear', 'kind.weapon', 'weaponClass.melee', 'weapon.club'],
      associatedSkills: ['club'],
      grants: [],
      notes: 'Heavy wooden club with nails through the business end. +1 to Club checks.',
      description: '<p>The leg of a lectern, which was told to keep the audience in line. It does so with nails.</p>'
    }
  },
  {
    _id: 'dccwpn0000000002',
    name: 'Archery Segment Bow',
    type: 'gear',
    img: 'icons/weapons/bows/shortbow-recurve-leather.webp',
    system: {
      slot: 'hands',
      quantity: 1,
      value: 25,
      equipped: false,
      isWeapon: true,
      wieldMode: 'two_handed',
      cooldown: { value: 0, unit: '' },
      tags: ['kind.gear', 'kind.weapon', 'weaponClass.ranged', 'weapon.bow'],
      associatedSkills: ['bow'],
      grants: [],
      notes: 'Two-handed bow. Range: 100 ft.',
      description: '<p>The bow from the archery segment, handed over with the apron. It is quiet, it is accurate, and it carries a hundred feet.</p>'
    }
  },
  {
    _id: 'dccwpn0000000003',
    name: 'Tactical Letter Opener',
    type: 'gear',
    img: 'icons/svg/sword.svg',
    system: {
      slot: 'hands',
      quantity: 1,
      value: 12,
      equipped: false,
      isWeapon: true,
      wieldMode: 'one_handed',
      cooldown: { value: 0, unit: '' },
      tags: ['kind.gear', 'kind.weapon', 'weaponClass.melee', 'weapon.dagger'],
      associatedSkills: ['dagger'],
      notes: 'Serrated blade, non-slip grip.',
      description: '<p>It was an envelope tool on Monday. By Wednesday it had a grip tape and a mission statement.</p>'
    }
  },
  {
    _id: 'dccwpn0000000004',
    name: 'Mic Boom Lance',
    type: 'gear',
    img: 'icons/svg/thrust.svg',
    system: {
      slot: 'hands',
      quantity: 1,
      value: 20,
      equipped: false,
      isWeapon: true,
      wieldMode: 'two_handed',
      cooldown: { value: 0, unit: '' },
      tags: ['kind.gear', 'kind.weapon', 'weaponClass.melee', 'weapon.polearm'],
      associatedSkills: ['polearm'],
      notes: 'Two-handed polearm. Reaches enemies 10 ft away.',
      description: '<p>A microphone boom with the microphone removed and a point added. It reaches 10 ft, and nobody is audible, but everybody keeps their distance.</p>'
    }
  },
  {
    _id: 'dccwpn0000000005',
    name: 'Winch Crossbow',
    type: 'gear',
    img: 'icons/svg/target.svg',
    system: {
      slot: 'hands',
      quantity: 1,
      value: 35,
      equipped: false,
      isWeapon: true,
      wieldMode: 'two_handed',
      cooldown: { value: 0, unit: '' },
      tags: ['kind.gear', 'kind.weapon', 'weaponClass.ranged', 'weapon.crossbow'],
      associatedSkills: ['crossbow'],
      notes: 'Two-handed crossbow. Cranked, not drawn.',
      description: '<p>Rigged from a set winch. Loading it takes both hands and a certain amount of swearing, and the bolt goes where it is told.</p>'
    }
  },
  {
    _id: 'dccwpn0000000006',
    name: 'Trophy Shop Knuckles',
    type: 'gear',
    img: 'icons/svg/combat.svg',
    system: {
      slot: 'hands',
      quantity: 1,
      value: 8,
      equipped: false,
      isWeapon: true,
      cooldown: { value: 0, unit: '' },
      grants: [{ kind: 'skill', identifier: 'unarmed-combat', label: 'Unarmed Combat', value: 1 }],
      notes: 'Brass grips. Grants +1 to Unarmed Combat checks.',
      description: '<p>Cast from a run of discontinued participation trophies. The inscription on the inside says "Everyone Wins", which is true only of the wearer.</p>',
      tags: ['kind.gear', 'kind.weapon', 'weaponClass.unarmed'],
      associatedSkills: ['pugilism', 'unarmed-combat']
    }
  },
  {
    _id: 'dccwpn0000000007',
    name: 'Clear Podium Shield',
    type: 'gear',
    img: 'icons/svg/shield.svg',
    system: {
      slot: 'hands',
      isWeapon: false,
      quantity: 1,
      value: 30,
      equipped: false,
      drBonus: 1,
      defenseModifiers: [{ kind: 'evade', value: 1 }],
      grants: [],
      notes: 'Held shield: +1 Damage Resistance and +1 Evade.',
      description: '<p>A lectern, turned sideways and clear. Held, it gives +1 Damage Resistance and +1 Evade. The producers say it is for hosts. The hosts say that is not what happened.</p>',
      tags: ['kind.gear', 'kind.armor']
    }
  },
  {
    _id: 'dccamr0000000001',
    name: 'Welcome Basket Briefs',
    type: 'gear',
    img: 'icons/svg/leg.svg',
    system: {
      slot: 'legs',
      quantity: 1,
      value: 5,
      equipped: true,
      drBonus: 0,
      notes: 'Standard-issue underwear. One size, many opinions.',
      description: '<p>Included in every welcome basket, between the lanyard and the waiver. Laundering is the contestant\'s concern.</p>'
    }
  },
  {
    _id: 'dccamr0000000002',
    name: 'Greenroom Leather Vest',
    type: 'gear',
    img: 'icons/svg/shield.svg',
    system: {
      slot: 'torso',
      quantity: 1,
      value: 25,
      equipped: false,
      drBonus: 1,
      notes: '+1 Damage Resistance.',
      description: '<p>A leather vest from the greenroom coat rack, thick enough to turn a bite for +1 Damage Resistance and loose enough to dance in.</p>'
    }
  },
  {
    _id: 'dccamr0000000003',
    name: 'Stunt Double Plating',
    type: 'gear',
    img: 'icons/svg/shield.svg',
    system: {
      slot: 'torso',
      quantity: 1,
      value: 65,
      equipped: false,
      drBonus: 2,
      notes: '+2 Damage Resistance.',
      description: '<p>Hard plates sewn over a padded jacket, the kind worn by the person who takes the fall so the star does not have to. It gives +2 Damage Resistance, and it looks heavy and it is, but it is not slow.</p>'
    }
  },
  {
    _id: 'dccamr0000000004',
    name: 'Camera Operator Hard Hat',
    type: 'gear',
    img: 'icons/svg/shield.svg',
    system: {
      slot: 'head',
      quantity: 1,
      value: 30,
      equipped: false,
      drBonus: 1,
      notes: '+1 Damage Resistance. Protects against concussions.',
      description: '<p>A hard hat with a strap, a lamp bracket and a sticker that says the wearer is not responsible for the shot. It gives +1 Damage Resistance.</p>'
    }
  },
  {
    _id: 'dccamr0000000005',
    name: 'Rigger Safety Boots',
    type: 'gear',
    img: 'icons/svg/walk.svg',
    system: {
      slot: 'feet',
      quantity: 1,
      value: 25,
      equipped: false,
      drBonus: 0,
      notes: 'Reinforced soles. Stomp damage bonus against grounded foes.',
      description: '<p>Steel toe caps, a grippy sole and no further questions. Made to stand on a scaffold, and to stand on whatever is already lying on it.</p>'
    }
  },
  {
    _id: 'dccacc0000000001',
    name: 'Pageant Tiara, Lightly Used',
    type: 'gear',
    img: 'icons/commodities/treasure/crown-blue-gold.webp',
    system: {
      slot: 'head',
      quantity: 1,
      value: 120,
      equipped: false,
      grants: [{ kind: 'stat', stat: 'int', value: 1 }, { kind: 'stat', stat: 'cha', value: 1 }],
      notes: '+1 INT and +1 CHA while worn.',
      description: '<p>A tiara from a pageant that ended badly and loudly. It sits right on the head, and people in the room tend to straighten up when you do.</p>',
      tags: ['kind.gear', 'stat.int', 'stat.cha']
    }
  },
  {
    _id: 'dccacc0000000002',
    name: 'Pyro Tech Signet',
    type: 'gear',
    img: 'icons/equipment/finger/ring-cabochon-gold-red.webp',
    system: {
      slot: 'accessory',
      quantity: 1,
      value: 75,
      equipped: false,
      hasActivatedAbility: true,
      cooldown: { value: 1, unit: 'scene' },
      charges: { value: 1, max: 1 },
      outcomes: [
        {
          name: 'Pyrotechnic Cue',
          type: 'spell',
          spellIdentifier: 'pyrotechnic-cue',
          spellName: 'Pyrotechnic Cue',
          damage: '1d6',
          damageType: 'Fire',
          targetType: 'closest_mob',
          description: 'Fires the stage pyrotechnics at the closest mob. Costs 0 mana.'
        }
      ],
      grants: [{ kind: 'spell', identifier: 'pyrotechnic-cue', label: 'Pyrotechnic Cue', rank: 1 }],
      notes: 'Activated Ability: casts Pyrotechnic Cue (0 Mana) once per scene.',
      description: '<p>A signet ring from the pyro tech\'s own hand. Turn it, and the lighting rig fires a gout of flame at the closest mob, once a scene, at no cost in Mana.</p>',
      tags: ['kind.gear', 'element.fire']
    }
  },
  {
    _id: 'dccacc0000000003',
    name: 'Terrapin Signet',
    type: 'gear',
    img: 'icons/equipment/finger/ring-cabochon-bronze-green.webp',
    system: {
      slot: 'accessory',
      quantity: 1,
      value: 50,
      equipped: false,
      drBonus: 1,
      grants: [],
      notes: '+1 Damage Resistance.',
      description: '<p>A signet ring made of one terrapin shell and one patient jeweler. It makes the wearer a little harder to hurt and a little slower to hurry.</p>',
      tags: ['kind.gear']
    }
  },
  {
    _id: 'dccacc0000000004',
    name: 'Sponsored Pet Collar',
    type: 'gear',
    img: 'icons/equipment/neck/choker-round-copper.webp',
    system: {
      slot: 'accessory',
      quantity: 1,
      value: 90,
      equipped: false,
      grants: [{ kind: 'stat', stat: 'cha', value: 1 }],
      notes: '+1 Charisma. Suitable for any companion.',
      description: '<p>A velvet collar with a sponsor\'s name stitched on the tag. The audience cannot resist a well-dressed companion, and the sponsor knows it.</p>',
      tags: ['kind.gear', 'stat.cha']
    }
  },
  {
    _id: 'dccitm0000000001',
    name: 'House Blue Mixer',
    type: 'loot',
    img: 'icons/svg/pill.svg',
    system: {
      quantity: 1,
      value: 10,
      cooldown: { value: 0, unit: '' },
      lootType: 'potion',
      usedInto: 'empty-bottle',
      executionMode: 'all',
      notes: 'Refills Mana completely.',
      description: '<p>The blue drink the studio pours for guests before the show. It restores your Mana in full, and the tray it came on restores nothing.</p>',
      outcomes: [
        {
          name: 'Full Pour',
          type: 'restore_resource',
          resource: 'mana',
          mode: 'full',
          targetType: 'self',
          description: 'Fills your Mana to its maximum.'
        }
      ],
      tags: ['kind.loot', 'action.restore', 'resource.mana']
    }
  },
  {
    _id: 'dccitm0000000003',
    name: 'Medic Tent Tonic',
    type: 'loot',
    img: 'icons/consumables/potions/potion-tube-corked-red.webp',
    system: {
      quantity: 1,
      value: 15,
      cooldown: { value: 0, unit: '' },
      lootType: 'potion',
      usedInto: 'empty-bottle',
      executionMode: 'all',
      notes: 'Heals 5 Health Bar slots.',
      description: '<p>A red tonic from the medic tent, in a vial with a handwritten label. It closes cuts and knits the odd rib, and it heals five Health Bar slots.</p>',
      outcomes: [
        {
          name: 'Medic Tent Dose',
          type: 'heal',
          healBars: 5,
          targetType: 'self',
          description: 'Heals the user for 5 Health Bar slots.'
        }
      ],
      tags: ['kind.loot', 'action.heal', 'resource.hp_bars']
    }
  },
  {
    _id: 'dccitm0000000004',
    name: 'Medic Tent Tonic, Extra Strength',
    type: 'loot',
    img: 'icons/svg/heal.svg',
    system: {
      quantity: 1,
      value: 45,
      cooldown: { value: 0, unit: '' },
      lootType: 'potion',
      usedInto: 'empty-bottle',
      executionMode: 'all',
      notes: 'Mends one Minor Injury and heals 7 Health Bar slots.',
      description: '<p>The same tent, a different shelf. Seven slots of healing, and one Minor Injury gone from the user\'s chart.</p>',
      outcomes: [
        {
          name: 'Extra Strength Dose',
          type: 'heal',
          healBars: 7,
          targetType: 'self',
          description: 'Heals the user for 7 Health Bar slots.'
        },
        {
          name: 'Mend',
          type: 'mend_injury',
          injurySeverity: 'minor',
          targetType: 'self',
          description: 'One Minor Injury is mended.'
        }
      ],
      tags: ['kind.loot', 'action.heal', 'resource.hp_bars']
    }
  },
  {
    _id: 'dccitm0000000005',
    name: 'Craft Services Slow Shake',
    type: 'loot',
    img: 'icons/svg/blood.svg',
    system: {
      quantity: 1,
      value: 40,
      cooldown: { value: 0, unit: '' },
      lootType: 'potion',
      usedInto: 'empty-bottle',
      executionMode: 'all',
      notes: 'Heals 2 Health Bar slots at each Clean Up for 3 rounds.',
      description: '<p>A green shake from the craft services table. It does not heal all at once; it heals on a schedule, like everything else on set.</p>',
      outcomes: [
        {
          name: 'Slow Release',
          type: 'heal_over_time',
          healBars: 2,
          rounds: 3,
          targetType: 'self',
          description: 'Heals 2 Health Bar slots each round for 3 rounds.'
        }
      ]
    }
  },
  {
    _id: 'dccitm0000000006',
    name: 'Detox Station Flask',
    type: 'loot',
    img: 'icons/consumables/potions/potion-flask-corked-yellow.webp',
    system: {
      quantity: 1,
      value: 12,
      cooldown: { value: 0, unit: '' },
      lootType: 'potion',
      usedInto: 'empty-bottle',
      executionMode: 'all',
      notes: 'Cures the Poisoned Debuff.',
      description: '<p>A yellow flask from the detox station, with a mop next to it. It ends the Poisoned Debuff on whoever drinks it.</p>',
      outcomes: [
        {
          name: 'Flush',
          type: 'cure_debuff',
          debuffTarget: 'poisoned',
          targetType: 'self',
          description: 'Removes the Poisoned Debuff from the drinker.'
        }
      ]
    }
  },
  {
    _id: 'dccitm0000000007',
    name: 'Lighting Cue Sheet',
    type: 'loot',
    img: 'icons/sundries/scrolls/scroll-bound-red.webp',
    system: {
      quantity: 1,
      value: 30,
      cooldown: { value: 0, unit: '' },
      lootType: 'scroll',
      spellIdentifier: 'pyrotechnic-cue',
      spellName: 'Pyrotechnic Cue',
      notes: 'Single-use spell scroll. Casts Pyrotechnic Cue at 0 Mana.',
      description: '<p>A cue sheet with a lighting plot on it. Read it aloud and the rig fires Pyrotechnic Cue without costing you any Mana, and the sheet burns with the rest.</p>'
    }
  },
  {
    _id: 'dccitm0000000008',
    name: 'Doctor\'s Note',
    type: 'loot',
    img: 'icons/svg/book.svg',
    system: {
      quantity: 1,
      value: 20,
      cooldown: { value: 0, unit: '' },
      lootType: 'scroll',
      spellIdentifier: 'house-call',
      spellName: 'House Call',
      notes: 'Single-use spell scroll. Casts House Call at 0 Mana.',
      description: '<p>A note signed by a doctor, in a hand nobody can read. Say it aloud and it casts House Call at no Mana cost: whoever you touch regains a Health Bar.</p>'
    }
  },
  {
    _id: 'dccitm0000000009',
    name: 'Sound Check Printout',
    type: 'loot',
    img: 'icons/svg/book.svg',
    system: {
      quantity: 1,
      value: 35,
      cooldown: { value: 0, unit: '' },
      lootType: 'scroll',
      spellIdentifier: 'mic-feedback',
      spellName: 'Mic Feedback',
      notes: 'Single-use spell scroll. Casts Mic Feedback (Sonic damage) at 0 Mana.',
      description: '<p>A printout of a sound check, one line long. Say it aloud and Mic Feedback goes off at no Mana cost, and everyone in the cone regrets the front row.</p>'
    }
  },
  {
    _id: 'dccitm0000000010',
    name: 'Spark Plug Wand',
    type: 'loot',
    img: 'icons/svg/aura.svg',
    system: {
      quantity: 1,
      value: 50,
      cooldown: { value: 0, unit: '' },
      lootType: 'wand',
      charges: { value: 5, max: 5 },
      executionMode: 'all',
      notes: 'Wand with 5 charges. Fires a spark (1d6 + Int Force damage) at 0 Mana.',
      description: '<p>A wooden wand with a spark plug on the end. Each charge fires a crackling bolt of 1d6 + Int Force damage at the closest enemy and asks nothing of your Mana.</p>',
      outcomes: [
        {
          name: 'Spark',
          type: 'spell',
          damage: '1d6',
          damageStat: 'int',
          damageType: 'Force',
          targetType: 'closest_mob',
          description: 'Fires a bolt of Force at the closest enemy.'
        }
      ]
    }
  },
  {
    _id: 'dccitm0000000013',
    name: 'Gaffer\'s Torch Bundle',
    type: 'loot',
    img: 'icons/sundries/lights/torch-brown-lit.webp',
    system: {
      quantity: 10,
      value: 1,
      cooldown: { value: 0, unit: '' },
      lootType: 'consumable',
      tags: ['kind.loot', 'rule.emits-light'],
      light: {
        bright: 20,
        dim: 40,
        color: '#ff9900',
        animation: 'torch',
        mode: 'carried',
        duration: { type: 'hours', value: 1 }
      },
      notes: 'Each Use lights one torch. It burns for about an hour, or until you put it out from the token controls.',
      description: '<p>Ten torches, wrapped in gaffer tape by someone who ran out of other things to wrap. Each throws a bright light for 20 ft and a dim one for 20 ft more, and lasts about an hour.</p>'
    }
  },
  {
    _id: 'dccitm0000000011',
    name: 'Escort Wand',
    type: 'loot',
    img: 'icons/weapons/wands/wand-gem-blue.webp',
    system: {
      quantity: 1,
      value: 95,
      cooldown: { value: 0, unit: '' },
      lootType: 'wand',
      charges: { value: 3, max: 3 },
      spellIdentifier: 'bouncers-shove',
      spellName: 'Bouncer\'s Shove',
      notes: 'Wand with 3 charges. Casts Bouncer\'s Shove at 0 Mana.',
      description: '<p>A black wand with a small earpiece. Each charge casts Bouncer\'s Shove at no Mana cost and sees one target off the premises.</p>'
    }
  },
  {
    _id: 'dccitm0000000002',
    name: 'Fire-or-Pudding Scratcher',
    type: 'loot',
    img: 'icons/svg/card-hand.svg',
    system: {
      quantity: 6,
      value: 5,
      cooldown: { value: 1, unit: 'scene' },
      lootType: 'scratch_ticket',
      notes: 'Scratch to win: even odds of a Rank 5 Fireball or 5 Health Bar slots of pudding, at the closest mob. One use per scene.',
      description: '<p>The studio\'s own scratch ticket. It hits the closest enemy with one of two prizes, a Rank 5 Fireball (2d12 Fire damage) or 5 Health Bar slots of pudding, and the odds are even. The legal department calls that fair.</p>',
      outcomes: [
        {
          name: 'Fireball Prize',
          weight: 50,
          type: 'spell',
          damage: '2d12',
          damageStat: 'int',
          damageType: 'Fire',
          targetType: 'closest_mob',
          description: 'A slow ball of fire drifts at the closest mob. Attack made with Disadvantage. 10ft blast radius. Targets losing 1+ Health Bar gain the Flambe debuff.'
        },
        {
          name: 'Pudding Prize',
          weight: 50,
          type: 'heal',
          healBars: 5,
          targetType: 'closest_mob',
          description: 'A warm portion of pudding lands on the closest mob and heals 5 full Health Bar slots. Ratings improve.'
        }
      ]
    }
  },
  {
    _id: 'dccsad0000000001',
    name: 'Armored Carousel Saddle',
    type: 'gear',
    img: 'icons/svg/item-bag.svg',
    system: {
      slot: 'saddle',
      quantity: 1,
      value: 120,
      equipped: false,
      drBonus: 2,
      grants: [{ kind: 'stat', stat: 'str', value: 2 }, { kind: 'stat', stat: 'con', value: 2 }],
      notes: '+2 STR, +2 CON and +2 DR for the mount. A rigid harness keeps the rider seated through ordinary blows.',
      description: '<p>A saddle from a carousel that was too heavy for the carousel. Plates over leather, for +2 Damage Resistance, and a harness that holds a rider on through anything short of an apology.</p>',
      tags: ['kind.gear', 'companion.mount', 'companion.pet', 'rule.mount', 'role.rider']
    }
  },
  {
    _id: 'dccsad0000000002',
    name: 'Mosh Pit Saddle',
    type: 'gear',
    img: 'icons/svg/item-bag.svg',
    system: {
      slot: 'saddle',
      quantity: 1,
      value: 95,
      equipped: false,
      drBonus: 1,
      grants: [{ kind: 'stat', stat: 'str', value: 2 }],
      notes: '+2 STR and +1 DR for the mount. Steel spikes deal 1d4 Piercing damage to a creature that grapples or boards the mount.',
      description: '<p>A saddle built for a crowd that does not take no. It gives the mount +1 Damage Resistance. The spikes stay out of the way of the rider and in the way of everyone else.</p>',
      tags: ['kind.gear', 'companion.mount', 'companion.pet', 'rule.mount']
    }
  },
  {
    _id: 'dccsad0000000003',
    name: 'Tracksuit-Light Saddle',
    type: 'gear',
    img: 'icons/svg/item-bag.svg',
    system: {
      slot: 'saddle',
      quantity: 1,
      value: 85,
      equipped: false,
      defenseModifiers: [{ kind: 'evade', value: 2 }],
      grants: [{ kind: 'stat', stat: 'dex', value: 2 }],
      notes: '+2 DEX and +2 Evade for the mount. Land Move +10 ft.',
      description: '<p>Spun from the lightest fabric the wardrobe department could find. Three ounces of saddle, +2 Evade, and a mount that suddenly has somewhere to be.</p>',
      tags: ['kind.gear', 'companion.mount', 'companion.pet', 'rule.mount']
    }
  },
  {
    _id: 'dccsad0000000004',
    name: 'Catering Truck Pack Saddle',
    type: 'gear',
    img: 'icons/svg/item-bag.svg',
    system: {
      slot: 'saddle',
      quantity: 1,
      value: 70,
      equipped: false,
      drBonus: 1,
      grants: [{ kind: 'stat', stat: 'con', value: 2 }],
      notes: '+2 CON and +1 DR for the mount. Carrying capacity +200 lbs, and 10 stowed items.',
      description: '<p>Panniers from a catering truck, strapped to a frame. It gives the mount +1 Damage Resistance. Every tray, every cooler, every dented urn goes on the mount instead of on you.</p>',
      tags: ['kind.gear', 'companion.mount', 'companion.pet', 'rule.mount']
    }
  },
  {
    _id: 'dccsad0000000005',
    name: 'Pyrotechnic Pageant Saddle',
    type: 'gear',
    img: 'icons/svg/item-bag.svg',
    system: {
      identifier: 'dccsad0000000005',
      slot: 'saddle',
      quantity: 1,
      value: 160,
      equipped: false,
      drBonus: 2,
      defenseModifiers: [{ kind: 'evade', value: 1 }],
      grants: [{ kind: 'stat', stat: 'int', value: 2 }, { kind: 'stat', stat: 'dex', value: 2 }],
      notes: '+2 INT, +2 DEX and +2 DR. Fire resistance for the rider, and +10 ft Fly speed to aerial mounts.',
      description: '<p>A gold saddle with enough runes on it for three shows. It gives +2 Damage Resistance and +1 Evade. The rider and the mount both stay cool through the flames, and the audience assumes it was planned.</p>',
      tags: ['kind.gear', 'companion.mount', 'companion.pet', 'rule.mount', 'role.rider']
    }
  },
  {
    _id: 'dcctth0000000001',
    name: 'Jeweler\'s Chomp Caps',
    type: 'gear',
    img: 'icons/svg/coins.svg',
    system: {
      slot: 'head',
      quantity: 1,
      value: 110,
      equipped: false,
      damageModifiers: [
        {
          mode: 'add',
          label: 'Tooth Cap damage',
          dice: '1d6',
          damageType: 'Piercing',
          condition: { all: ['weaponClass.natural'] }
        }
      ],
      ignoreDR: true,
      grants: [{ kind: 'stat', stat: 'str', value: 2 }],
      notes: '+2 STR. +1d6 Piercing damage on bites and other natural attacks. Armor-Piercing: the bite ignores all of the target\'s Damage Resistance.',
      description: '<p>Dental caps from a jeweler who was told they would never be used on a person. Bites add 1d6 Piercing damage and cut through armor as if it were not there.</p>',
      tags: ['kind.gear', 'companion.pet', 'action.armor_piercing', 'element.piercing', 'weaponClass.natural']
    }
  },
  {
    _id: 'dcctth0000000002',
    name: 'Hardware Store Chomp Caps',
    type: 'gear',
    img: 'icons/svg/mystery-man.svg',
    system: {
      slot: 'head',
      quantity: 1,
      value: 85,
      equipped: false,
      damageModifiers: [
        {
          mode: 'add',
          label: 'Tooth Cap damage',
          dice: '1d4',
          damageType: 'Bludgeoning',
          condition: { all: ['weaponClass.natural'] }
        }
      ],
      grants: [{ kind: 'stat', stat: 'con', value: 2 }, { kind: 'stat', stat: 'str', value: 1 }],
      notes: '+2 CON, +1 STR. +1d4 Bludgeoning damage on natural attacks.',
      description: '<p>Steel sleeves cut from a length of pipe. They make the jaw heavier and the bite more of a hammer, and they add 1d4 Bludgeoning damage to a bite. They work best when you do not let go.</p>',
      tags: ['kind.gear', 'companion.pet', 'element.bludgeoning', 'weaponClass.natural']
    }
  },
  {
    _id: 'dcctth0000000003',
    name: 'Spark Gap Caps',
    type: 'gear',
    img: 'icons/svg/coins.svg',
    system: {
      slot: 'head',
      quantity: 1,
      value: 125,
      equipped: false,
      damageModifiers: [
        {
          mode: 'add',
          label: 'Tooth Cap damage',
          dice: '1d6',
          damageType: 'Electric',
          condition: { all: ['weaponClass.natural'] }
        }
      ],
      grants: [{ kind: 'stat', stat: 'dex', value: 2 }],
      notes: '+2 DEX. +1d6 Electric damage on bites and other natural attacks. A Critical Hit stuns a minor mob for 1 round.',
      description: '<p>Gold crowns wired to a tiny battery. Every bite adds 1d6 Electric damage and crackles. The battery is not charged on set, and the crackle is not a special effect.</p>',
      tags: ['kind.gear', 'companion.pet', 'element.electric', 'weaponClass.natural']
    }
  },
  {
    _id: 'dcctth0000000004',
    name: 'Blood Drive Fang Caps',
    type: 'gear',
    img: 'icons/svg/coins.svg',
    system: {
      slot: 'head',
      quantity: 1,
      value: 150,
      equipped: false,
      onHit: { lifesteal: { minSlotsLost: 1, heal: 1 } },
      grants: [{ kind: 'stat', stat: 'str', value: 2 }, { kind: 'stat', stat: 'cha', value: 2 }],
      notes: '+2 STR, +2 CHA. Life Leech: heals the pet 1 Health Bar slot each time a natural bite takes at least 1 Health Bar slot from a living target (the bite and the living target are for the GM to judge).',
      description: '<p>Dark red caps from a blood drive nobody remembers organizing. What they take from the enemy, they hand to the pet.</p>',
      tags: ['kind.gear', 'companion.pet', 'weaponClass.natural']
    }
  },
  {
    _id: 'dcctth0000000005',
    name: 'Venom Tank Caps',
    type: 'gear',
    img: 'icons/svg/coins.svg',
    system: {
      slot: 'head',
      quantity: 1,
      value: 95,
      equipped: false,
      damageModifiers: [
        {
          mode: 'add',
          label: 'Tooth Cap damage',
          dice: '1d4',
          damageType: 'Poison',
          condition: { all: ['weaponClass.natural'] }
        }
      ],
      grants: [{ kind: 'stat', stat: 'dex', value: 2 }],
      notes: '+2 DEX. +1d4 Poison damage on natural attacks, and a hit inflicts the Poisoned Debuff.',
      description: '<p>Hollow green caps with a tank behind each one, topped off by the studio\'s pest control. A bite adds 1d4 Poison damage and leaves the target Poisoned, and the pest control is not available for comment.</p>',
      tags: ['kind.gear', 'companion.pet', 'element.poison', 'weaponClass.natural']
    }
  }
]);
