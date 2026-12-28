/**
 * src/content/specs/examples/sets.mjs
 * Example-set metadata. One entry per set, in folder order.
 * - `id`: kebab slug, and the basename of the set's kind files (`mobs/<id>.mjs`, ...).
 * - `symbol`: two or three capitals for the source badge (7.7c), unique within the set list.
 * - `code`: two lowercase letters for `exampleId`, unique; null for the 3.4 sets, whose ids are committed in refs.mjs
 *   and coverage.mjs.
 * - `label`: the folder name without the release.
 * - `release`: null until the coordinator stamps it at the phase checkpoint (a per-phase chore, like the version bump).
 * - `authorship`: the registered authorship id (7.16) every document of the set carries unless the ledger
 *   (`../authorship.mjs`) names it: 'ai' when an agent wrote the set.
 * - `premise`: one line of human text.
 * Order: the coverage set comes first because the matrix set references its buffs and debuffs (the examples-items pack
 * lists referenced documents first, and the flattened pack lists keep their 3.4 order).
 */
export const EXAMPLE_SET_META = Object.freeze([
  Object.freeze({
    id: 'coverage', symbol: 'CV', code: null, label: 'Damage and Stat Coverage', release: '5.1.0',
    authorship: 'ai',
    premise: 'One buff or debuff per damage type and stat, so every modifier path has a worked example.'
  }),
  Object.freeze({
    id: 'matrix', symbol: 'MX', code: null, label: 'Mechanic Matrix', release: '5.1.0',
    authorship: 'ai',
    premise: 'One example per live row of the mechanic matrix.'
  }),
  Object.freeze({
    id: 'attack-profiles', symbol: 'AP', code: 'ap', label: 'Attack Profiles', release: '5.3.0',
    authorship: 'ai',
    premise: 'Three mobs whose attacks show the structured attack fields: hit Difficulty, range, area shapes, cooldown, rider lists and saves.'
  }),
  Object.freeze({
    id: 'racing-and-chasing', symbol: 'RC', code: 'rc', label: 'Racing and Chasing', release: '5.5.0',
    authorship: 'ai',
    premise: 'Sneakers that help only in a chase, a quick and a slow mob for a contest, and a table of obstacles the tracker draws legs from.'
  }),
  Object.freeze({
    id: 'creator-rows', symbol: 'CR', code: 'cr', label: 'Creator Rows', release: '5.8.0',
    authorship: 'ai',
    premise: 'A race and a class that carry what the Race and Class Creators author: the buffs and debuffs they grant, as catalog copies and typed rows.'
  }),
  Object.freeze({
    id: 'plain-labels', symbol: 'PL', code: 'pl', label: 'Plain Labels', release: '5.8.0',
    authorship: 'ai',
    premise: 'A race that leaves size alone and picks a heritage, a class that requires it, spells and skills that use plain labels and tags, a firecracker, and an intern.'
  }),
  Object.freeze({
    id: 'used-up', symbol: 'US', code: 'us', label: 'Used Up', release: '5.8.0',
    authorship: 'ai',
    premise: 'A reusable buzzer, a rechargeable wand and a multi-dose tonic, plus a drink that leaves a bottle, a scroll whose junk remembers it, a bag of the junk itself, and a torch that leaves a Burnt Torch.'
  }),
  Object.freeze({
    id: 'base-skills', symbol: 'BK', code: 'bk', label: 'Base Skills', release: '6.0.0',
    authorship: 'ai',
    premise: 'Every skill the base classes, races and starter weapons use, and one that only proves the system works.'
  }),
  Object.freeze({
    id: 'base-set', symbol: 'BS', code: 'bs', label: 'Base Set', release: '6.0.0',
    authorship: 'ai',
    premise: 'Ten classes, two races, and the spells and debuffs a world starts with before an import.'
  }),
  Object.freeze({
    id: 'crafting', symbol: 'CF', code: 'cf', label: 'Crafting', release: '7.0.0',
    authorship: 'ai',
    premise: 'A workbench that improves every floor, glitter nobody can salvage, two blueprints, a memo that upgrades whatever you are holding, and a toaster that went badly.'
  }),
  Object.freeze({
    id: 'loot-boxes', symbol: 'LB', code: 'lb', label: 'Loot Boxes', release: '7.0.0',
    authorship: 'ai',
    premise: 'Six achievements that each pay out a box, the boxes themselves, the prizes inside, a prize-category chain that turns an unfilled box into a freshly enchanted item, and a sash and a buff whose Stat bonuses are a percent.'
  }),
  Object.freeze({
    id: 'vehicles', symbol: 'VH', code: 'vh', label: 'Vehicles', release: '7.0.0',
    authorship: 'ai',
    premise: 'A prize van with everything bolted on, a motorized podium for one, a skill only valets have, and a blueprint for armor made of sponsor logos.'
  }),
  Object.freeze({
    id: 'floor-starts', symbol: 'FS', code: 'fs', label: 'Floor Starts', release: '7.0.0',
    authorship: 'ai',
    premise: 'Three crawlers that start past the Tutorial Floors, on Floor 3, Floor 4 and Floor 5, with typed answers for every arrival they skipped and a Race and Class for the two later starts.'
  }),
  Object.freeze({
    id: 'offline-mode', symbol: 'OM', code: 'om', label: 'Offline Mode', release: '7.0.0',
    authorship: 'ai',
    premise: 'A wind-up garter that keeps its bonus where powered gear stops responding, and an enchanted anklet that does not.'
  }),
  Object.freeze({
    id: 'contract-clauses', symbol: 'CC', code: 'cc', label: 'Contract Clauses', release: '7.0.0',
    authorship: 'ai',
    premise: 'Studio paperwork that changes you: a mascot clause, an extras contract and a night-shift drink, a lawyer in a can, and a spill of Toxic Sludge that iodine pills fix if you take them before the floor ends.'
  }),
  Object.freeze({
    id: 'fine-print', symbol: 'FP', code: 'fp', label: 'Fine Print', release: '8.0.0',
    authorship: 'ai',
    premise: 'A race and two classes that ask for something first: a Stat score, a Skill Rank, Popularity, a Floor, another Race or Class, an achievement, a tag, and one thing only the GM can judge.'
  }),
  Object.freeze({
    id: 'network-notes', symbol: 'NN', code: 'nn', label: 'Network Notes', release: '8.0.0',
    authorship: 'ai',
    premise: 'A skill that only magic can raise, a skill that advances by use and grinding up to Rank 5 and by training and magic after, and a sealed note that raises the first.'
  }),
  Object.freeze({
    id: 'open-plan', symbol: 'OP', code: 'op', label: 'Open Plan', release: '8.0.0',
    authorship: 'ai',
    premise: 'Two crawlers in one party and their joined spaces, a studio that speeds up and trims a Prop Shop table, one that batches and salvages, a recipe the studio unlocks, a Personal Space Coupon, and a crate with a table inside.'
  }),
  Object.freeze({
    id: 'prime-time-pantheon', symbol: 'PP', code: 'pp', label: 'Prime Time Pantheon', release: '8.0.0',
    authorship: 'ai',
    premise: 'Nine network gods, two feuds, a priest who must pick one, and an usher who keeps score.'
  }),
  Object.freeze({
    id: 'green-room', symbol: 'GR', code: 'gr', label: 'Green Room', release: '8.0.0',
    authorship: 'ai',
    premise: 'Three talent scouts, a god who takes clients, an opening act who needs representation, and a gig that pays in gold and exposure.'
  }),
  Object.freeze({
    id: 'final-credits', symbol: 'FC', code: 'fc', label: 'Final Credits', release: '8.0.0',
    authorship: 'ai',
    premise: 'The debuff a dead actor carries, and nothing else: no Actions, no healing, and only the GM can lift it.'
  }),
  Object.freeze({
    id: 'weapon-workshop', symbol: 'WW', code: 'ww', label: 'Weapon Workshop', release: '8.0.0',
    authorship: 'ai',
    premise: 'Weapons that show what the weapon sheet authors: a broom that lists two Skills in order of preference, a sabre that deals its Skill\'s damage, one that overrides it on purpose and one that adds a bonus of its own.'
  }),
  Object.freeze({
    id: 'technical-difficulties', symbol: 'TD', code: 'td', label: 'Technical Difficulties', release: '8.0.0',
    authorship: 'ai',
    premise: 'Debuffs in the shapes the rules call for: one that stacks, a warning that becomes a final warning, one that brings another with it, a dropped feed that leaves its bearer unable to take Actions, and a supervisor who hands them out.'
  }),
  Object.freeze({
    id: 'animal-segment', symbol: 'AN', code: 'an', label: 'Animal Segment', release: '8.1.0',
    authorship: 'ai',
    premise: 'Pets and a mount built by the book: attitudes, three roles, abilities, a saddle and a weapon that wants one.'
  }),
  Object.freeze({
    id: 'fan-mail', symbol: 'FM', code: 'fm', label: 'Fan Mail', release: '8.1.0',
    authorship: 'ai',
    premise: 'Two achievements whose reward boxes wait for the GM: one Silver box still being voted on, and a pending Bronze box beside a plain one.'
  }),
  Object.freeze({
    id: 'craft-services', symbol: 'CS', code: 'cs', label: 'Craft Services', release: '8.1.0',
    authorship: 'ai',
    premise: 'Skills and spells that hand a buff to the caster, one target, the party, whoever is in reach, or the whole room.'
  }),
  Object.freeze({
    id: 'second-takes', symbol: 'ST', code: 'st', label: 'Second Takes', release: '8.1.0',
    authorship: 'ai',
    premise: 'Two accessories that offer a second chance after a check has rolled: one rerolls the d20 of a Skill check once per floor, one moves a failed Stat check a degree toward Success once per scene.'
  }),
  Object.freeze({
    id: 'boss-maps', symbol: 'BM', code: 'bm', label: 'Boss Maps', release: '8.1.0',
    authorship: 'ai',
    premise: 'Two maps a boss can drop: one that offers its holder a Silver box each time the party grinds, and an atlas of every magical item on the floor.'
  }),
  Object.freeze({
    id: 'bottle-service', symbol: 'BV', code: 'bv', label: 'Bottle Service', release: '8.1.0',
    authorship: 'ai',
    premise: 'Three potions: a healing shot that can be taken as an Interrupt or poured into a friend, and a Stat potion and a Skill potion that each count against a crawler\'s lifetime two.'
  }),
  Object.freeze({
    id: 'prop-department', symbol: 'PD', code: 'pd', label: 'Prop Department', release: '8.1.0',
    authorship: 'ai',
    premise: 'A neighbourhood map and a borough map that lengthen the safe grind, a weapon with its Skill in each of the Power, Exotic and Utility weapon groups, and a troll who collects the toll.'
  }),
  Object.freeze({
    id: 'location-shoot', symbol: 'LS', code: 'ls', label: 'Location Shoot', release: '8.1.0',
    authorship: 'ai',
    premise: 'Gear, buffs and skills that use the stock attack reasons (cover, light, weather, ground, size, reach, sight) and the size scalar in their rows.'
  }),
  Object.freeze({
    id: 'signature-moves', symbol: 'SM', code: 'sm', label: 'Signature Moves', release: '8.1.0',
    authorship: 'ai',
    premise: 'Race and class perks that do something: a buff that opens a short window of reduced damage once a scene, and a race whose first impression and smelly-crowd rows turn on a situation the roll dialog offers.'
  }),
  Object.freeze({
    id: 'side-effects-may-include', symbol: 'SE', code: 'se', label: 'Side Effects May Include', release: '8.1.0',
    authorship: 'ai',
    premise: 'A sponsor\'s supplement, an understudy, a confetti cannon and two segments the network would rather you did not try at home.'
  }),
  Object.freeze({
    id: 'creature-feature', symbol: 'CT', code: 'ct', label: 'Creature Feature', release: '8.1.0',
    authorship: 'ai',
    premise: 'Four mobs made the way the Mob Creator makes them: picked weapons, spells, buffs and Skills with their Ranks, quick Resistance, Immunity and Multiplier rows, Mana, picked loot and typed trophies.'
  }),
  Object.freeze({
    id: 'second-unit', symbol: 'SU', code: 'su', label: 'Second Unit', release: '8.2.0',
    authorship: 'ai',
    premise: 'A flash spell and a stunt Skill whose own Amazing Success effects fire on their attacks: a debuff from Rank 5, a narrated take from Rank 10.'
  }),
  Object.freeze({
    id: 'dress-code', symbol: 'DC', code: 'dc', label: 'Dress Code', release: '8.3.0',
    authorship: 'ai',
    premise: 'Wardrobe has rules: one belt, one item on your back, and the dressing room says so when you try a second.'
  }),
  Object.freeze({
    id: 'wardrobe-department', symbol: 'WD', code: 'wd', label: 'Wardrobe Department', release: '8.3.0',
    authorship: 'ai',
    premise: 'A costume that changes the body: a pantomime horse with its own token and no arms or hands, two fittings that call you back to it, bracers and oven mitts that come off with the limbs, and a call sheet that books you in.'
  }),
  Object.freeze({
    id: 'group-project', symbol: 'GP', code: 'gp', label: 'Group Project', release: '8.3.0',
    authorship: 'ai',
    premise: 'Teamwork, as defined by the network: one skill that helps before an ally rolls, and the matching jackets for doing it all together.'
  }),
  Object.freeze({
    id: 'refill-station', symbol: 'RF', code: 'rf', label: 'Refill Station', release: '8.3.0',
    authorship: 'ai',
    premise: 'A battery that fits everything it should not, correction fluid that brings cue cards back, and a prop department that bills by the charge.'
  }),
  Object.freeze({
    id: 'backlot-grind', symbol: 'BG', code: 'bg', label: 'Backlot Grind', release: '8.3.0',
    authorship: 'ai',
    premise: 'A neighbourhood grinding table whose rows change the credited hours and the time left on the floor, for the grind picker.'
  }),
  Object.freeze({
    id: 'prize-shelf', symbol: 'PS', code: 'ps', label: 'Prize Shelf', release: '8.3.0',
    authorship: 'ai',
    premise: 'A contestant whose winnings are still sealed: a stack of plain boxes, a box made from a sponsor template, and one the audience has not finished voting on.'
  }),
  Object.freeze({
    id: 'stage-hands', symbol: 'SH', code: 'sh', label: 'Stage Hands', release: '8.4.0',
    authorship: 'ai',
    premise: 'The crew moves things: a shove that pushes, pulls and slides what it hits, a sandbag that stays put, a jousting prop that counts how far the pony ran, and an extra who stands wherever he is told.'
  }),
  Object.freeze({
    id: 'scenic-route', symbol: 'SR', code: 'sr', label: 'Scenic Route', release: '8.4.0',
    authorship: 'ai',
    premise: 'A novelty mirror for the long way round: it helps you notice danger or find the way, but only while the party travels at a Fast or a Slow pace.'
  }),
  Object.freeze({
    id: 'terms-apply', symbol: 'TA', code: 'ta', label: 'Terms Apply', release: '8.4.0',
    authorship: 'ai',
    premise: 'Every power has a catch, and the catch is printed where you can read it: a spell and a skill that fill in their Limitations, and a scroll with its Rank written on it.'
  }),
  Object.freeze({
    id: 'carry-on', symbol: 'CO', code: 'co', label: 'Carry-On', release: '8.4.0',
    authorship: 'ai',
    premise: 'A crawler who arrived with exactly what was in her pockets: a renamed weapon and a full Step 10 list.'
  }),
  Object.freeze({
    id: 'happy-hour', symbol: 'HH', code: 'hh', label: 'Happy Hour', release: '8.4.0',
    authorship: 'ai',
    premise: 'The bar crew\'s odds and ends: a cocktail napkin that mixes potions in minutes, a dunk that infuses a consumable, a whetstone that counts your Levels, and a tab box with a book of random Rank.'
  }),
  Object.freeze({
    id: 'advanced-options', symbol: 'AO', code: 'ao', label: 'Advanced Options', release: '8.5.0',
    authorship: 'ai',
    premise: 'Items made in the advanced builder, one per kind it adds pages for, each using more than one page.'
  }),
  Object.freeze({
    id: 'overtime-pay', symbol: 'OT', code: 'ot', label: 'Overtime Pay', release: '8.5.0',
    authorship: 'ai',
    premise: 'Rank breaks at any Rank: a spell, a skill and a weapon with breaks from Rank 16 to 20, two at one Rank, and a total-damage multiplier.'
  }),
  Object.freeze({
    id: 'set-dressing', symbol: 'SD', code: 'sd', label: 'Set Dressing', release: '8.5.0',
    authorship: 'ai',
    premise: 'The props the crew leaves for crawlers to find: four traps, a chest that holds a pair of lockpicks, a key, two skills that roll with Disadvantage while sweeping on the move or picking without tools, and the shoulder that pays for a bashed door.'
  }),
  Object.freeze({
    id: 'snack-break', symbol: 'SB', code: 'sb', label: 'Snack Break', release: '8.5.0',
    authorship: 'ai',
    premise: 'Hunger, on the record: a debuff that only eating ends, and a granola bar that helps you resist it.'
  }),
  Object.freeze({
    id: 'hit-your-mark', symbol: 'HM', code: 'hm', label: 'Hit Your Mark', release: '8.5.0',
    authorship: 'ai',
    premise: 'The floor crew shoves harder when your Evade fails badly, and the contestants who practise standing still shove back: a buffer with Evade-gated pushes, a skill that cuts forced movement, and sneakers that add Ranks to it.'
  }),
  Object.freeze({
    id: 'gift-shop', symbol: 'GS', code: 'gs', label: 'Gift Shop', release: '8.5.0',
    authorship: 'ai',
    premise: 'Two NPC merchants with stock: a studio gift shop at the default rates and a late-night cart that charges double, pays half and does not haggle.'
  }),
  Object.freeze({
    id: 'recipe-binders', symbol: 'RB', code: 'rb', label: 'Recipe Binders', release: '8.5.0',
    authorship: 'ai',
    premise: 'Two binders the craft-services table forgot to lock up: one for props, one for drinks, each with recipes in sheet protectors.'
  }),
  Object.freeze({
    id: 'loyalty-program', symbol: 'LP', code: 'lp', label: 'Loyalty Program', release: '8.5.0',
    authorship: 'ai',
    premise: 'The network\'s stores reward the contestants who keep coming back: a card that takes a percent off what you buy and adds one to what you sell, and a money clip that pays interest at each new floor.'
  }),
  Object.freeze({
    id: 'backstage-pass', symbol: 'BP', code: 'bp', label: 'Backstage Pass', release: '8.5.0',
    authorship: 'ai',
    premise: 'Who gets waved through: a crew lanyard the stage crew respects and trolls resent, a velvet-rope troll that remembers your skulls, and a craft-services cart run by the crew.'
  }),
  Object.freeze({
    id: 'appraisal-segment', symbol: 'AS', code: 'as', label: 'Appraisal Segment', release: '8.5.0',
    authorship: 'ai',
    premise: 'What the studio\'s appraiser says things are worth: a prop ring priced by its effect, a lapel pin priced by its ledger, a mug priced by hand at nothing, a one-use charge and a blueprint for the ring.'
  }),
  Object.freeze({
    id: 'pop-up-shop', symbol: 'PU', code: 'pu', label: 'Pop-Up Shop', release: '8.5.0',
    authorship: 'ai',
    premise: 'A contestant rents the back of their room to the viewing public: a counter that opens on the Sixth Floor, two things for sale, and a bounty hunter who drops by to browse.'
  }),
  Object.freeze({
    id: 'costume-change', symbol: 'CH', code: 'ch', label: 'Costume Change', release: '8.5.0',
    authorship: 'ai',
    premise: 'A rash that only bites in bright light, a curse the Dying Debuff cures, an understudy who changes into a shark at half Health and a whale at a fifth, a parrot that can be made a shark, and a gauntlet whose Critical Hit and kill both hand out the curse.'
  }),
  Object.freeze({
    id: 'hot-set', symbol: 'HS', code: 'hs', label: 'Hot Set', release: '8.5.0',
    authorship: 'ai',
    premise: 'Two weapons whose attacks and auras are separate: a flame cannon that fires a cone and scorches enemies nearby, and a space-heater mace that hits one target and cooks everyone around it.'
  }),
  Object.freeze({
    id: 'weapon-bench', symbol: 'WB', code: 'wb', label: 'Weapon Bench', release: '8.5.0',
    authorship: 'ai',
    premise: 'Ten props from the weapons bench, one for each thing the Workbench can attach: a flamethrower, an element, a gem, two grips, reach, a condition, three on-hit moments and three attack shapes.'
  }),
  Object.freeze({
    id: 'bottomless-refills', symbol: 'BR', code: 'br', label: 'Bottomless Refills', release: '8.5.0',
    authorship: 'ai',
    premise: 'Ammunition that bends the count: bolts whose party poppers ride the shot that fired them, a crossbow that never runs out of plain bolts, and a starter\'s pistol that takes no bullets and still wants reloading after every six shots.'
  }),
  Object.freeze({
    id: 'aftershock', symbol: 'AK', code: 'ak', label: 'Aftershock', release: '8.5.0',
    authorship: 'ai',
    premise: 'One house spell: a stomp that trips everyone in a 20-foot Blast, leaves the floor difficult to cross and gets meaner with Rank.'
  }),
  Object.freeze({
    id: 'crowd-barrier', symbol: 'CB', code: 'cb', label: 'Crowd Barrier', release: '8.5.0',
    authorship: 'ai',
    premise: 'A riot shield with velvet rope that only a contestant with a line attack may carry and that widens that line with a Splash, a conga-line Skill that qualifies, and a spotlight spell that does not.'
  }),
  Object.freeze({
    id: 'heal-dice', symbol: 'HD', code: 'hd', label: 'Heal Dice', release: '8.5.0',
    authorship: 'ai',
    premise: 'Heals that roll: a self pep talk that grows from 1d4 to 2d6 and heals to full, a pep talk break that grants a short rest, a spell that heals by your Rank\'s die, and a bandage Skill that heals more on a better check.'
  }),
  Object.freeze({
    id: 'stage-fright', symbol: 'SF', code: 'sf', label: 'Stage Fright', release: '8.5.0',
    authorship: 'ai',
    premise: 'Debuffs that take the free Step away and end on a lost Health Bar slot, and debuffs the bearer gets out of: six escape checks against every kind of Difficulty and Stat, and one that ends with the Step.'
  }),
  Object.freeze({
    id: 'safety-net', symbol: 'SK', code: 'sk', label: 'Safety Net', release: '8.5.0',
    authorship: 'ai',
    premise: 'A race whose double does the crowd work for you once a day: a Skill it did not teach you, used at the Floor\'s Rank with no Stat Mod.'
  }),
  Object.freeze({
    id: 'second-wind', symbol: 'SW', code: 'sw', label: 'Second Wind', release: '8.5.0',
    authorship: 'ai',
    premise: 'A heal that never ends: a buff that heals every third round, or every round once its Rank reaches Charisma; a Passive Skill that keeps it applied while held; an energy shot that lands it at Rank 10 for one minute; and the buff ends a Minor Injury debuff a couple of minutes after it lands, sooner at a higher Rank.'
  }),
  Object.freeze({
    id: 'encore', symbol: 'EN', code: 'en', label: 'Encore', release: '8.5.0',
    authorship: 'ai',
    premise: 'A maneuver offered two ways: a Passive Skill and a headset each carry a row that puts Double Tap in the Attack Options window, and an Amazing Success with it ticked marks the Skill that offered it.'
  }),
  Object.freeze({
    id: 'front-row', symbol: 'FR', code: 'fr', label: 'Front Row', release: '8.5.0',
    authorship: 'ai',
    premise: 'Two studio specials for the seats nearest the stage: a slime cone the host aims at each contestant in turn, and a confetti mortar that judges the whole row on how well it hits the one it was aimed at.'
  }),
  Object.freeze({
    id: 'lucky-numbers', symbol: 'LN', code: 'ln', label: 'Lucky Numbers', release: '8.5.0',
    authorship: 'ai',
    premise: 'Two items that move the dice: a juggling Skill that Critical Fails on a natural 1 to 5 until Rank 10 narrows it to 1 to 3, and a prize-closet saber that Critical Hits on a natural 18 to 20.'
  }),
  Object.freeze({
    id: 'prop-sword', symbol: 'PW', code: 'pw', label: 'Rubber Swords', release: '8.5.0',
    authorship: 'ai',
    premise: 'A fencing Skill whose Evade Buff counts only while a dagger is equipped, and the rubber dagger the prop department lends you.'
  }),
  Object.freeze({
    id: 'cutting-room', symbol: 'CU', code: 'cu', label: 'Cutting Room Floor', release: '8.5.0',
    authorship: 'ai',
    premise: 'What a failed craft leaves behind: a Skill that strips the set for parts in 45 minutes, keeping half and later all of the lost materials on a Success, and a clapperboard that lets its carrier take a failed craft again with Advantage.'
  }),
  Object.freeze({
    id: 'trophy-case', symbol: 'TC', code: 'tc', label: 'Trophy Case', release: '8.5.0',
    authorship: 'ai',
    premise: 'Seven house achievements that pay boxes and nothing else, and three box kinds (swag, catering, wardrobe) that name the box a reward row pays: a Silver Swag Box never stacks with a Silver Catering Box, one box waits for the GM to fill it, and a Swag Box template carries its kind.'
  }),
  Object.freeze({
    id: 'slow-drip', symbol: 'DP', code: 'dp', label: 'Slow Drip', release: '8.5.0',
    authorship: 'ai',
    premise: 'A sponsor\'s electrolyte drink that tops up Mana a little each round instead of all at once, the studio drip line that keeps running for a minute, and a contestant welcome hamper that shares out its souvenirs by team size.'
  }),
  Object.freeze({
    id: 'sliding-scale', symbol: 'SL', code: 'sl', label: 'Sliding Scale', release: '8.5.0',
    authorship: 'ai',
    premise: 'A studio zap with its ticket prices posted at the door: three seats to cast from at Rank 5, one of them a Freeze Frame that skips the damage, and a Rank die that arrives at the end of the round from Rank 10.'
  }),
  Object.freeze({
    id: 'pawn-counter', symbol: 'PC', code: 'pc', label: 'Pawn Counter', release: '8.5.0',
    authorship: 'ai',
    premise: 'The studio\'s lost-and-found: thirty-eight weapons, armor, accessories, potions, scrolls, wands, saddles and pet tooth caps that contestants left behind, with their numbers brought to the rulebook\'s.'
  }),
  Object.freeze({
    id: 'lost-property', symbol: 'LO', code: 'lo', label: 'Lost Property', release: '8.5.0',
    authorship: 'ai',
    premise: 'A baggage-carousel mob guarding a chest it will not stop polishing, the sack and box inside it, an apothecary cart carrying an alchemy starter chest stocked with five ingredients, and a regulation contestant backpack.'
  }),
  Object.freeze({
    id: 'plus-one', symbol: 'PO', code: 'po', label: 'Plus One', release: '8.6.0',
    authorship: 'ai',
    premise: 'A class whose starting items are a pet and a mount, and the two pet templates they name: a Friendly goose with one natural attack, and a warthog mount with Trample, an authored Move and a worn saddle blanket.'
  }),
  Object.freeze({
    id: 'rest-stop', symbol: 'RZ', code: 'rz', label: 'Rest Stop', release: '8.6.0',
    authorship: 'ai',
    premise: 'The studio\'s contestant lounge, where the perks are real and the fine print is longer: a nap that adds the Floor to every Stat, a lacquer that doubles the Damage Resistance you have, a button that refills Health and Mana on Use, a drip that restores Mana every five minutes by your Charisma Mod, a tape job that gives a Climb Move, and a clause that lets a long fall land on its feet.'
  }),
  Object.freeze({
    id: 'gem-counter', symbol: 'GC', code: 'gc', label: 'Gem Counter', release: '8.6.0',
    authorship: 'ai',
    premise: 'Two weapons set with the Workbench\'s gems: a club with a Strength gem and a guard gem, and a saber with a Skill gem and a ward gem against fire.'
  }),
  Object.freeze({
    id: 'book-gaps', symbol: 'BQ', code: 'bq', label: 'Book Gaps', release: '8.6.0',
    authorship: 'ai',
    premise: 'The row kinds the book items needed: a pair of loafers that lets a Dying contestant keep Moving, a rented fog machine whose cloud sits on the map for two minutes and hides whoever stands in it, goggles that read that cloud for a bonus to hit, and a badge that waits until you say which Skill and which crowd you like.'
  }),
  Object.freeze({
    id: 'prop-bench', symbol: 'PB', code: 'pb', label: 'Prop Bench', release: '8.7.0',
    authorship: 'ai',
    premise: 'Props from the bench beside the weapons: a pep talk you can stack, a rash that only itches in the dark, a bottle of applause, a gift bag, a streamer mine, a glitter bomb with a grudge and two trophies for doing the bare minimum.'
  }),
  Object.freeze({
    id: 'fitting-room', symbol: 'FT', code: 'ft', label: 'Fitting Room', release: '8.7.0',
    authorship: 'ai',
    premise: 'A wardrobe department that hands out what it has: kitchenware armour, a dustbin-lid shield, jewellery with opinions, and two gadgets you can only press so many times.'
  }),
  Object.freeze({
    id: 'ring-side', symbol: 'RG', code: 'rg', label: 'Ring Side', release: '8.7.0',
    authorship: 'ai',
    premise: 'A smoke machine that fires a cone of burning fog and leaves a ring around the caster that makes allies harder to hit, and a crowd-surfing Skill whose aura passes a Health Bar to every ally nearby each round.'
  }),
  Object.freeze({
    id: 'rehearsal-room', symbol: 'RR', code: 'rr', label: 'Rehearsal Room', release: '8.7.0',
    authorship: 'ai',
    premise: 'The understudies\' practice kit: spells and Skills rehearsed on the bench before the live show, and one stand-in with two well-drilled attacks.'
  }),
  Object.freeze({
    id: 'upfronts', symbol: 'UF', code: 'uf', label: 'Upfronts', release: '8.7.0',
    authorship: 'ai',
    premise: 'The network presents next season\'s line-up to its sponsors: a god who is eleven people in a room, a guest host who asks for nothing, an assistant\'s assistant with a fairy, and three upgrades for the space the sponsors are shown round.'
  }),
  Object.freeze({
    id: 'spokesmodel-ensemble', symbol: 'SN', code: 'sp', label: 'Spokesmodel\'s Ensemble', release: '8.7.0',
    authorship: 'ai',
    premise: 'Four pieces of a sponsored wardrobe that get more approachable with company: gloves, a sash, a mouthpiece and a microphone, with a full-set buff that counts the flat bonuses before it adds its percent.'
  }),
  Object.freeze({
    id: 'balance-check', symbol: 'BC', code: 'bc', label: 'Balance Check', release: '8.7.0',
    authorship: 'ai',
    premise: 'A stock party of four crawlers (a club, a dagger, a bow and a spell) and three plain mobs of rising level that the Combat Simulator\'s balance report fights them against, so Table 49\'s bands can be set beside what the dice say.'
  }),
  Object.freeze({
    id: 'hands-on', symbol: 'HO', code: 'ho', label: 'Hands-On', release: '8.9.0',
    authorship: 'ai',
    premise: 'A handshake that shocks, a dab of make-up that heals and a microphone tap that hurts, all delivered by touch: five feet, no cover, no crowding enemy.'
  }),
  Object.freeze({
    id: 'boom-operator', symbol: 'BO', code: 'bo', label: 'Boom Operator', release: '8.9.0',
    authorship: 'ai',
    premise: 'Three mobs whose reach is a tag (ten feet, fifteen feet, and a moth whose wings carry its touch spells fifteen), a touch spell, a pole that carries its wielder\'s touch out to its own length, and a race built with Long Reach.'
  }),
  Object.freeze({
    id: 'stagehands-locker', symbol: 'LK', code: 'lk', label: 'Stagehand\'s Locker', release: '8.9.0',
    authorship: 'ai',
    premise: 'What the crew keeps backstage and never wears: a ten-foot ladder, sixty feet of rigging rope and a roll of gaffer tape, all carried and none worn, and a blueprint for the ladder in case the last one is still in the orchestra pit.'
  }),
  Object.freeze({
    id: 'moving-parts', symbol: 'MP', code: 'mp', label: 'Moving Parts', release: '8.10.0',
    authorship: 'ai',
    premise: 'Two plain items made from Misc. Junk by blueprints that name no Skill: a wind-up spotlight, tagged as having moving parts, that rolls Engineering, and a cardboard crate that rolls Fabricate.'
  }),
  Object.freeze({
    id: 'night-market', symbol: 'NM', code: 'nm', label: 'Night Market', release: '8.10.0',
    authorship: 'ai',
    premise: 'A first-floor neighborhood of four quarters (two kinds of local mob, a boss with three clue notes, a stallkeeper who owes favours, a six-row grinding table) and a third-floor Group Quest set in it, as two journals each holding one neighborhood or quest page.'
  }),
  Object.freeze({
    id: 'casting-call', symbol: 'CL', code: 'cl', label: 'Casting Call', release: '8.11.0',
    authorship: 'ai',
    premise: 'Three mobs between them carrying the six creature tags the Mob Creator\'s type select now offers: a shapeshifter that is also monstrous, a construct that is also a mimic, and an aberration that is also an insectoid.'
  }),
  Object.freeze({
    id: 'sure-thing', symbol: 'AH', code: 'ah', label: 'Sure Thing', release: '8.11.0',
    authorship: 'ai',
    premise: 'A mob with two attacks, one that must be dodged and one that hits automatically, so the card with no Evade can be set beside the card with one.'
  }),
  Object.freeze({
    id: 'scale-model', symbol: 'SZ', code: 'sz', label: 'Scale Model', release: '8.12.0',
    authorship: 'ai',
    premise: 'Sizes that borrow a Stat from whoever holds them: a Burst of ten feet plus the caster\'s Int Mod that widens by the whole score at Rank 10, a small spot whose radius is the Intelligence score, an aura that grows with Charisma, and a rubber-glove attack whose Range gains the Str Mod at Rank 5 and the Str score at Rank 15.'
  }),
  Object.freeze({
    id: 'wild-card', symbol: 'WC', code: 'wc', label: 'Wild Card', release: '8.12.0',
    authorship: 'ai',
    premise: 'A saboteur whose first attack deals acid, electric, fire or ice depending on what he tampered with that morning, so the attacker names the type each time it is rolled; his second attack has one type, to set beside it. Also the fuel he was doused in, a pair of cufflinks no loot box may copy, and the missed cue that leaves a contestant with no Interrupts.'
  }),
  Object.freeze({
    id: 'second-season', symbol: 'SSN', code: 'ss', label: 'Second Season', release: '8.13.0',
    authorship: 'ai',
    premise: 'A crawler on Floor 2 at level 7, written the way a printed sheet is: her level, skills and spells by reference, worn gear with a Stat grant and one with Damage Reduction, an active buff her external slot names, and a hotlist.'
  }),
  Object.freeze({
    id: 'last-call', symbol: 'LC', code: 'lc', label: 'Last Call', release: '8.13.0',
    authorship: 'ai',
    premise: 'A one-bar neighborhood and a Strong fight in it: a roster draw, pinned bar-backs that scale with the difficulty chosen at run time, a boss, a regular, a found wristband and a sticky floor that are placed as written, and one group marked as written.'
  }),
  Object.freeze({
    id: 'ratings-slump', symbol: 'RS', code: 'rs', label: 'Ratings Slump', release: '8.14.0',
    authorship: 'ai',
    premise: 'What the System AI does when the numbers fall: a filler contestant made to arrive in numbers that pays no experience and no loot, a supervisor the AI will not touch (no Floor bonus), and a Gold box whose generated prize is rolled a tier higher while the dial is up.'
  }),
  Object.freeze({
    id: 'warm-up-act', symbol: 'WU', code: 'wu', label: 'Warm-Up Act', release: '8.14.0',
    authorship: 'ai',
    premise: 'A console that makes an audience, one lever that shuts it off, a big red button that makes its user the explosion, and two contract clauses that use an item for you: salts at 2 Health Bars, a spell when the crowd hits you.'
  }),
  Object.freeze({
    id: 'backlot-tour', symbol: 'BT', code: 'bt', label: 'The Backlot Tour', release: '8.14.0',
    authorship: 'ai',
    premise: 'A default example scene: a 64 by 40 square lot of nine stations and a small safe-room Green Room, shipped as one Adventure with a guide to what each station shows.'
  }),
  Object.freeze({
    id: 'waiver-season', symbol: 'WS', code: 'ws', label: 'Waiver Season', release: '8.14.0',
    authorship: 'ai',
    premise: 'A race that signed every waiver the show prints (no extra damage from a failed Evade, no drowning or starving, extra damage from fresh poison) and a swarm of audience members that wandered in without a ticket.'
  }),
  Object.freeze({
    id: 'last-minute', symbol: 'LM', code: 'lm', label: 'Last Minute', release: '8.14.0',
    authorship: 'ai',
    premise: 'A mascot with two attacks, one he always has and one he may use only when he is at half his Health Bar or less, so the gated row can be set beside the plain one.'
  })
]);

/** The folder name for a set: "<release> · <label>", or "Unreleased · <label>" before the stamp. */
export function exampleFolderName(set) {
  return `${set.release ?? 'Unreleased'} · ${set.label}`;
}
