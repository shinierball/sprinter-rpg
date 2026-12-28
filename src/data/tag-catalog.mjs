import { COG_OUTCOME_CONFIG } from '../documents/session/roll-outcomes.mjs';
import {
  AIMING_CONDITION, CONTEST_TAGS, ENGINE_SITUATIONS, HEALTH_FRACTION_STEPS, healthFractionTag, NATURAL_SIDES, NATURAL_FAIL_FACES, NATURAL_HIT_FACES, naturalTag, OUTCOME_TAGS, PET_TAGS, RANGED_ANY, SAME_SIZE_SITUATION, LARGER_FOE_SITUATION, SMALLER_FOE_SITUATION, AFTER_KILL_SITUATION, FOE_HALF_LEVEL_SITUATION, FOE_HIGHER_LEVEL_SITUATION, ATTACKER_OUTSIDE_PARTY_SITUATION, COLLAPSE_NEAR_SITUATION, STOCK_SITUATIONS, TOUCH_DELIVERY_TAG, TRAVEL_SITUATIONS, VEHICLE_TAGS,
  LOCK_TAGS, MARK_TAGS, TRADE_UPGRADE_TAG, PATRON_ACCESS_TAGS, PATRON_TAGS, TRAP_TAGS, CONTAINER_TAG_PREFIX, WORSHIP_TAGS, WORSHIP_TIER_TAG_PREFIX, selfTag, wieldingTag
} from './tag-vocabulary.mjs';
import { MELEE_ATTACK_ANY } from './rules/melee-attack.mjs';
import { CREATURE_REACH_TAG, REACH_INCREMENT_FEET, REACH_WEAPON_FEET, WEAPON_PROP_CHANNELS_TOUCH, WINGED_REACH_FEET } from './rules/attack-situation-rules.mjs';
import { itemPrice, debuffPrice } from './rules/tag-price.mjs';
import { PROPOSED_PRICE_DEFAULTS, ANTI_PIERCING_LEVEL } from './rules/value-rules.mjs';
import './migrate-drop-kind-upgrade.mjs';
import './migrate-tag-ids.mjs';

/** Label and text of each access a would-be patron may hold, by tag id (`PATRON_ACCESS_TAGS`, core rulebook p. 315). */
const PATRON_ACCESS_DEFINITIONS = Object.freeze({
  'access.club.champions': { label: 'Access: Champions\' Club', description: 'Access to the champions\' club.' },
  'access.club.outlaws': { label: 'Access: Outlaws\' Club', description: 'Access to the outlaws\' club.' },
  'access.club.all_memberships': { label: 'Access: All Membership Clubs', description: 'Gets into every club that sells memberships, whether or not you hold one.' },
  'access.guild.outreach': { label: 'Access: Guild Outreach Centre', description: 'Belongs to, or can use, a guild with outreach centres.' },
  'access.agency.outreach_pr': { label: 'Access: Outreach PR Agent', description: 'Has a crawler outreach PR agent.' }
});

/** The `natural.<side>.<n>` catalog entries: one per usable face, labelled by the range the face makes. */
function naturalRangeEntries(side, faces, label, description) {
  const out = [];
  for (let n = faces.min; n <= faces.max; n++) {
    const range = side === NATURAL_SIDES.fail ? (n === 1 ? '1 only' : `1-${n}`) : (n === 20 ? '20 only' : `${n}-20`);
    out.push({ id: naturalTag(side, n), label: `${label} on ${range}`, namespace: 'natural', description: description(n) });
  }
  return out;
}

/**
 * One stock attack reason's `attackModifiers` row (`advantage` is the d20 mode it gives): a plain row conditioned on the
 * reason's own tag, plus the kind of attack it is for.
 */
function stockRows(tag, advantage, { any = [], none = [] } = {}) {
  return { attackModifiers: [{ kind: 'advantage', advantage, condition: { all: [tag], any: [...any], none: [...none] } }] };
}

/** The new stock attack reasons of the rulebook's pp. 83-85 (`situation.higher_ground` predates them and is listed in place). */
const STOCK_SITUATION_ENTRIES = [
  { id: STOCK_SITUATIONS.inMeleeReach, label: 'Enemy Within Melee Reach of You', rows: stockRows(STOCK_SITUATIONS.inMeleeReach, 'disadvantage', { any: [...RANGED_ANY, 'check.spell'], none: [TOUCH_DELIVERY_TAG] }) },
  { id: STOCK_SITUATIONS.cover, label: 'Target Behind Cover', rows: stockRows(STOCK_SITUATIONS.cover, 'disadvantage', { none: [...MELEE_ATTACK_ANY, TOUCH_DELIVERY_TAG] }) },
  { id: STOCK_SITUATIONS.darkness, label: 'Target in Darkness', rows: stockRows(STOCK_SITUATIONS.darkness, 'disadvantage') },
  { id: STOCK_SITUATIONS.dimLight, label: 'Target in Dim Light', rows: stockRows(STOCK_SITUATIONS.dimLight, 'disadvantage') },
  { id: STOCK_SITUATIONS.severeWeather, label: 'Severe Weather', rows: stockRows(STOCK_SITUATIONS.severeWeather, 'disadvantage') },
  { id: STOCK_SITUATIONS.shiftingGround, label: 'Shifting Ground', rows: stockRows(STOCK_SITUATIONS.shiftingGround, 'disadvantage') },
  { id: STOCK_SITUATIONS.targetLarger, label: 'Target 4+ Sizes Larger', rows: stockRows(STOCK_SITUATIONS.targetLarger, 'advantage') },
  {
    id: STOCK_SITUATIONS.targetSmaller, label: 'Target 4+ Sizes Smaller',
    rows: {
      ...stockRows(STOCK_SITUATIONS.targetSmaller, 'disadvantage'),
      // A melee attack Disadvantaged by this adds the attacker's size value to its damage (p. 85)
      damageModifiers: [{
        mode: 'add', value: 1, scaleBy: { source: 'size' },
        condition: { all: [STOCK_SITUATIONS.targetSmaller, ENGINE_SITUATIONS.disadvantaged], any: [...MELEE_ATTACK_ANY], none: [] }
      }]
    }
  },
  { id: STOCK_SITUATIONS.unseenAttacker, label: 'Target Cannot See You', rows: stockRows(STOCK_SITUATIONS.unseenAttacker, 'advantage') },
  { id: STOCK_SITUATIONS.unseenTarget, label: 'You Cannot See the Target', rows: stockRows(STOCK_SITUATIONS.unseenTarget, 'disadvantage') },
  { id: STOCK_SITUATIONS.throughSmoke, label: 'Attacking Through Smoke', rows: stockRows(STOCK_SITUATIONS.throughSmoke, 'disadvantage') }
].map((entry) => ({ namespace: 'situation', flags: ['universal'], ...entry }));

/** The Perception and Survival checks the travel pace changes (core p. 71): noticing danger and finding the way. */
const TRAVEL_WATCH_SKILLS = Object.freeze(['id.skill.perception', 'id.skill.survival']);

/** One pace's `checkModifiers` row on the universal reason: the pace tag, the reason ticked, and one of the two skills. */
function travelWatchRow(paceTag, advantage) {
  return { kind: 'advantage', advantage, condition: { all: [TRAVEL_SITUATIONS.watch, paceTag], any: [...TRAVEL_WATCH_SKILLS], none: [] } };
}

/** Spell schools (3.58 D6b), id suffix and label. Descriptive: the GM adjudicates, no mechanic reads them. */
const SPELL_SCHOOLS = Object.freeze([
  ['healing', 'Healing'], ['mind_control', 'Mind Control'], ['buff', 'Buff'], ['debuff', 'Debuff'], ['entangle', 'Entangle'],
  ['illusion', 'Illusion'], ['shield', 'Shield'], ['detection', 'Detection'], ['protection', 'Protection'], ['teleportation', 'Teleportation'],
  ['reanimation', 'Reanimation'], ['force_field', 'Force Field'], ['illumination', 'Illumination'], ['detonation', 'Detonation'],
  ['utility', 'Utility'], ['defense', 'Defense']
]);

/** One school tag, labelled "School: <name>" (Question 1307 b); the description's "a"/"an" follows the first letter of the name. */
function schoolTag([suffix, name]) {
  const lower = name.toLowerCase();
  const article = 'aeiou'.includes(lower[0]) ? 'An' : 'A';
  return { id: `school.${suffix}`, label: `School: ${name}`, namespace: 'school', description: `${article} ${lower} spell. A label for the table; the system does not apply it.`, descriptive: true };
}

/** The area shapes of a Spell: the Ice Aiming perk is for a Spell with one target, so any of them switches it off. */
const AREA_SHAPE_TAGS = Object.freeze(['shape.aoe', 'shape.burst', 'shape.blast', 'shape.cone', 'shape.line', 'shape.rect', 'shape.splash']);

/**
 * Aiming's rows for an Ice Spell: Aiming ticked, a Spell with one target, and the caster has the perk tag. A Spell that
 * is already ranged gets Aiming from `rule.aiming-offset` (`AIMING_CONDITION`), so it is left out here: the two sets of
 * rows never both apply to one Spell.
 */
const AIMING_ICE_CONDITION = Object.freeze({
  all: ['situation.aiming', 'kind.spell', 'element.ice', selfTag('perk.cog.aiming_for_ice_spells')],
  none: [...AREA_SHAPE_TAGS, ...AIMING_CONDITION.any]
});

/**
 * The built-in tag definitions. Data only; lookups and registration live in `tag-definitions.mjs`.
 */
export const COG_TAGS = [
  // --- Kinds ---
  { id: 'kind.spell', label: 'Spell', namespace: 'kind', description: 'Derived on every spell item from its type, so a tag query can name spells.' },
  { id: 'kind.skill', label: 'Skill', namespace: 'kind', description: 'Derived on every Skill item from its type, so a tag query can name Skills.' },
  { id: 'kind.attack', label: 'Attack', namespace: 'kind', description: 'Derived on every attack item from its type. An attack item is a strike with its own damage, kept apart from Skills and gear.' },
  { id: 'kind.weapon', label: 'Weapon', namespace: 'kind', description: 'Derived on gear that is a weapon: its isWeapon flag is set, or its gear category is weapon.' },
  { id: 'kind.armor', label: 'Armor', namespace: 'kind', description: 'Armour gear. Nothing derives it: it is stored on the armour, and a crafting blueprint can name it as a target.' },
  { id: 'kind.gear', label: 'Gear', namespace: 'kind', description: 'Derived on every gear item from its type, so a tag query can name gear.' },
  { id: 'kind.loot', label: 'Loot', namespace: 'kind', description: 'Derived on every loot item from its type. Its usage tags (usage.*) say whether it is used up.' },
  { id: 'kind.class', label: 'Class', namespace: 'kind', description: 'Derived on every class item from its type, so a tag query can name a class.' },
  { id: 'kind.race', label: 'Race', namespace: 'kind', description: 'Derived on every race item from its type, so a tag query can name a race.' },
  { id: 'kind.deity', label: 'Deity', namespace: 'kind', description: 'Derived on every deity item from its type, so a tag query can name a deity.' },
  { id: 'kind.buff', label: 'Buff', namespace: 'kind', description: 'Derived on every buff item from its type, so a tag query can name buffs.' },
  { id: 'kind.debuff', label: 'Debuff', namespace: 'kind', description: 'Derived on every debuff item from its type, so a tag query can name debuffs.' },
  { id: 'kind.achievement', label: 'Achievement', namespace: 'kind', description: 'Derived on every achievement item from its type, so a tag query can name achievements.' },
  { id: 'kind.pet', label: 'Pet Companion', namespace: 'kind', description: 'Derived on every pet actor from its type, so a tag query can name Pet Companions.' },
  { id: 'kind.vehicle', label: 'Vehicle', namespace: 'kind', description: 'Names a vehicle. Nothing derives it and no reader uses it yet: a vehicle is the mount or vehicle actor (kind.mount_vehicle).' },
  { id: 'kind.mount', label: 'Mount', namespace: 'kind', description: 'Names a mount. Nothing derives it from a type: it is stored by hand on a companion that is a mount.' },
  { id: 'kind.personal_space', label: 'Personal Space', namespace: 'kind', description: 'Derived on every Personal Space actor from its type. Its space type tag is derived with it.' },
  { id: 'kind.patron', label: 'Patron', namespace: 'kind', description: 'Derived on every patron item from its type, so a tag query can name patrons. A patron never adds tags or rows to the crawler that holds it.' },
  { id: 'kind.sponsor', label: 'Sponsor', namespace: 'kind', description: 'Derived on every sponsor item from its type, so a tag query can name sponsors. A sponsor held by a crawler is an identity carrier: it adds this tag and no bonuses.' },
  { id: 'kind.space_upgrade', label: 'Space Upgrade (item type)', namespace: 'kind', description: 'Derived on every Personal Space upgrade item from its type.' },
  { id: 'kind.technique', label: 'Combat Technique', namespace: 'kind', description: 'Derived on a Skill that is a Combat Technique (it modifies attacks). A technique is never the Skill an attack is matched to.' },
  { id: 'kind.core', label: 'Core Action', namespace: 'kind', description: 'A core action that every crawler has (Intervene, Call a Play). It has no Ranks and is stored on the Skill, not derived.', flags: ['no-ranks'] },
  // Derived from the actor type (`collectActorTags`, documents/active-tags.mjs); registered so tag pickers can offer them.
  { id: 'kind.crawler', label: 'Crawler', namespace: 'kind', description: 'Derived on every crawler actor from its type, so a tag query can name crawlers.' },
  { id: 'kind.mob', label: 'Mob', namespace: 'kind', description: 'Derived on every mob actor from its type, so a tag query can name mobs.' },
  { id: 'kind.npc', label: 'NPC / Creature', namespace: 'kind', description: 'Derived on every NPC or creature actor from its type, so a tag query can name NPCs.' },
  { id: 'kind.mercenary', label: 'Mercenary', namespace: 'kind', description: 'Derived on every mercenary actor from its type, so a tag query can name mercenaries.' },
  { id: 'kind.mount_vehicle', label: 'Mount / Vehicle', namespace: 'kind', description: 'Derived on every mount or vehicle actor from its type.' },
  { id: 'kind.marker', label: 'Light Marker', namespace: 'kind', description: 'Derived on every light marker actor from its type.' },

  // --- Spaces & Safe Rooms ---
  { id: 'space.single_room', label: 'Single-Room Safe Room', namespace: 'space' },
  { id: 'space.apartment', label: '1-Bedroom Apartment', namespace: 'space' },
  { id: 'space.bunker', label: 'Reinforced Bunker', namespace: 'space' },
  { id: 'space.suite', label: 'Penthouse Sponsor Suite', namespace: 'space' },
  { id: 'space.guild_hall', label: 'Guild Safe House', namespace: 'space' },
  { id: 'space.safe_room', label: 'Certified Safe Room', namespace: 'space' },
  { id: 'space.coupon.rank', label: 'Personal Space Coupon', namespace: 'space', description: 'Loot spent for one Rank Up of a personal space.' },
  { id: 'scene.safe_room', label: 'Safe Room Scene', namespace: 'scene', description: 'A scene where crawlers open loot boxes without a Rule Break. Set by the Safe Room checkbox in Scene Config.' },

  // --- Space Upgrades ---
  { id: 'upgrade.rest', label: 'Rest & Recovery Upgrade', namespace: 'upgrade' },
  { id: 'upgrade.training', label: 'Skill & Spell Training Upgrade', namespace: 'upgrade' },
  { id: 'upgrade.quest_board', label: 'Job & Quest Terminal', namespace: 'upgrade' },
  { id: 'upgrade.comms', label: 'Outside World Broadcast & Comms', namespace: 'upgrade' },
  { id: 'upgrade.defense', label: 'Security & Blast Doors', namespace: 'upgrade' },
  { id: 'upgrade.stash_expansion', label: 'Stash & Vault Storage Expansion', namespace: 'upgrade' },
  { id: 'upgrade.barracks', label: 'Mercenary Barracks Upgrade', namespace: 'upgrade', description: 'The type tag of the barracks upgrades: they house mercenaries and NPCs between floors.' },
  { id: 'upgrade.crafting_table', label: 'Crafting Table', namespace: 'upgrade' },
  { id: TRADE_UPGRADE_TAG, label: 'Trade Upgrade', namespace: 'upgrade', description: 'The type tag of the trading upgrades (a house rule): the storefront block (system.storefront) lets the space\'s owner sell stash items to other crawlers.' },
  { id: 'upgrade.studio', label: 'Studio', namespace: 'upgrade', description: 'An upgrade bought for one table type (system.studio.tableTypeTag): its crafting rows apply to a craft that uses a table of that type. It takes no table space and wants a space of rank 2 or more.' },

  // --- Companions & Assets ---
  // Derived from a race's heritage (D8, never stored); descriptive: a class may require one, nothing else reads it.
  { id: 'heritage.earth', label: 'Earth Heritage', namespace: 'heritage', description: 'The race comes from Earth.', descriptive: true },
  { id: 'heritage.alien', label: 'Alien Heritage', namespace: 'heritage', description: 'The race comes from another world.', descriptive: true },
  { id: 'heritage.pet', label: 'Pet Heritage', namespace: 'heritage', description: 'The race is a pet or companion race (the engine reads companion.pet for that).', descriptive: true },
  { id: 'race.form', label: 'Transformation Form', namespace: 'race', description: 'The race is only a form an affliction changes a victim into. Race pickers leave it out; applying it by hand still works.' },
  { id: 'race.perk', label: 'Race Perk Skill', namespace: 'race', description: 'A Skill only a race grants (Tongue Lashing, say). A class choice pool for "a Weapon Skill of your choice" leaves it out with a `none` entry.', descriptive: true },
  { id: 'companion.pet', label: 'Companion Type: Pet', namespace: 'companion' },
  { id: 'companion.vehicle', label: 'Companion Type: Vehicle', namespace: 'companion' },
  { id: 'companion.mount', label: 'Mount / Beast of Burden', namespace: 'companion', flags: ['mount'] },

  // --- Species (a crawler's origin at induction, written by the crawler creator; not a race) ---
  { id: 'species.human', label: 'Human Crawler', namespace: 'species' },
  { id: 'species.animal', label: 'Animal Crawler', namespace: 'species' },
  { id: 'species.crawler', label: 'Generic Crawler', namespace: 'species' },

  // --- Crew & Handler Roles ---
  { id: 'role.pilot', label: 'Pilot / Driver', namespace: 'role' },
  { id: 'role.rider', label: 'Rider / Mounted', namespace: 'role', flags: ['mount'] },
  { id: 'role.passenger', label: 'Passenger', namespace: 'role' },
  { id: 'role.gunner', label: 'Gunner / Operator', namespace: 'role' },
  { id: 'role.handler', label: 'Pet Handler', namespace: 'role' },
  // Mercenary combat roles (descriptive: the bundled mercenaries label their gear and skills with them).
  { id: 'role.tank', label: 'Tank', namespace: 'role', description: 'A mercenary who holds the front line and draws attacks.', descriptive: true },
  { id: 'role.healer', label: 'Healer', namespace: 'role', description: 'A mercenary who heals and supports allies.', descriptive: true },
  { id: 'role.scout', label: 'Scout', namespace: 'role', description: 'A mercenary who scouts ahead and strikes from range or stealth.', descriptive: true },
  { id: 'role.dps', label: 'Damage Dealer', namespace: 'role', description: 'A mercenary whose job is dealing damage.', descriptive: true },

  // Spell schools (3.58 D6b): the labels spells carried in `damageType` and the old spell type. Descriptive: the GM adjudicates, no mechanic reads them.
  ...SPELL_SCHOOLS.map(schoolTag),

  // Descriptive point-build tags (3.6a R2): the core benefits and detriments carry them; no engine reader. The bundled provider restyles them.
  // --- Worship (derived from a deity bond; carried by boons and smites) ---
  { id: WORSHIP_TAGS.active, label: 'Worshipping', namespace: 'worship', description: 'Derived on an actor that worships a deity.' },
  { id: `${WORSHIP_TIER_TAG_PREFIX}1`, label: 'Worship Tier: Acolyte', namespace: 'worship', description: 'Derived on an actor that worships at the Acolyte tier.' },
  { id: `${WORSHIP_TIER_TAG_PREFIX}2`, label: 'Worship Tier: Devotee', namespace: 'worship', description: 'Derived on an actor that worships at the Devotee tier.' },
  { id: `${WORSHIP_TIER_TAG_PREFIX}3`, label: 'Worship Tier: Zealot', namespace: 'worship', description: 'Derived on an actor that worships at the Zealot tier.' },
  { id: WORSHIP_TAGS.boon, label: 'Divine Boon', namespace: 'worship', description: 'Marks a buff as a boon from a deity.' },
  { id: WORSHIP_TAGS.smite, label: 'Divine Smite', namespace: 'worship', description: 'Marks a debuff as a smite from a deity.' },
  { id: WORSHIP_TAGS.benefit, label: 'Worship Benefit', namespace: 'worship', description: 'Marks a buff as a benefit of worship (a tier gift or the signature gift); a deity\'s debuff can suppress it.' },
  { id: WORSHIP_TAGS.divine, label: 'Divine Debuff', namespace: 'worship', qualifiesName: true, description: 'Marks a debuff a deity lays on a worshipper who missed offerings.' },
  { id: WORSHIP_TAGS.fallen, label: 'Fallen Worshipper', namespace: 'worship', description: 'Marks a debuff laid on a worshipper who missed too many offerings.' },
  { id: 'access.saferoom.free_room', label: 'Free Safe Room Lodging', namespace: 'access', description: 'Gets a private room in any safe room without paying for it.', descriptive: true },
  { id: 'access.guild.weapon_training', label: 'Guild Access: Weapon Training', namespace: 'access', description: 'May use any guild that teaches weapon skills, on every floor.', descriptive: true },
  { id: 'perk.store_discount', label: 'Trade Perk', namespace: 'perk', description: 'Pays less at shops, earns more when selling, or collects extra bank interest (the item description says which, and how much).', descriptive: true },
  { id: 'perk.kill_bounty', label: 'Kill Bounty', namespace: 'perk', description: 'A mob slain in the way the item names drops bonus gold equal to the Floor Number (the item description names the way).', descriptive: true, price: itemPrice({ tier: 'moderate' }) },
  { id: 'perk.flight_limited', label: 'Limited Flight', namespace: 'perk', description: 'Flies only within a limit per scene, such as time, distance or gliding (the item description says which). The Fly speed is a structured value; the GM enforces the limit.', descriptive: true, price: itemPrice({ tier: 'major' }) },
  { id: CREATURE_REACH_TAG, label: 'Reach (10 ft)', namespace: 'perk', reachFeet: REACH_WEAPON_FEET, description: 'The creature itself reaches 10 ft: its natural attacks, its touch Spells and Skills, its touch interrupts and the space it threatens. A weapon it holds reaches 5 ft farther than in a smaller creature\'s hands.' },
  { id: 'perk.cog.reach_15', label: 'Reach (15 ft)', namespace: 'perk', reachFeet: REACH_WEAPON_FEET + REACH_INCREMENT_FEET, description: 'The creature itself reaches 15 ft: its natural attacks, its touch Spells and Skills, its touch interrupts and the space it threatens. A weapon it holds reaches 10 ft farther than in a smaller creature\'s hands.' },
  { id: 'perk.cog.reach_20', label: 'Reach (20 ft)', namespace: 'perk', reachFeet: REACH_WEAPON_FEET + 2 * REACH_INCREMENT_FEET, description: 'The creature itself reaches 20 ft: its natural attacks, its touch Spells and Skills, its touch interrupts and the space it threatens. A weapon it holds reaches 15 ft farther than in a smaller creature\'s hands.' },
  { id: 'perk.cog.winged_reach', label: 'Winged Reach', namespace: 'perk', description: '', touchSpellReachFeet: WINGED_REACH_FEET },
  { id: 'perk.no_breath', label: 'Does Not Breathe', namespace: 'perk', description: 'Has no need for air at all.', descriptive: true, price: itemPrice({ tier: 'major' }) },
  { id: 'perk.no_drowning_starving', label: 'No Drowning, No Starving', namespace: 'perk', descriptive: true, description: 'Descriptive: water over its head and an empty stomach never harm it. The GM adjudicates; the engine skips no check.' },
  { id: 'perk.fresh_poison_extra', label: 'Fresh Poison Bites Harder', namespace: 'perk', descriptive: true, description: 'Descriptive: the first round a Poison effect resolves against it, it takes extra damage equal to the Floor Number. The GM adds it.' },
  { id: 'perk.limb_regeneration', label: 'Limb Regrowth', namespace: 'perk', description: 'One missing limb grows back completely over a span of 12 days, shortened by a number of days equal to the Con Mod.', descriptive: true, price: itemPrice({ tier: 'epic' }) },
  { id: 'perk.immunity_disease', label: 'Immune to Disease', namespace: 'perk', description: 'Cannot catch or suffer from any disease.', descriptive: true, price: itemPrice({ tier: 'extreme' }) },
  { id: 'sense.water_breathing', label: 'Water Breathing', namespace: 'sense', description: 'Breathes water as easily as air.', descriptive: true },

  // --- Actions ---
  { id: 'action.attack', label: 'Action Type: Attack', namespace: 'action' },
  { id: 'action.heal', label: 'Heal', namespace: 'action' },
  { id: 'action.restore', label: 'Restore / Refill', namespace: 'action' },
  { id: 'action.passive', label: 'Passive', namespace: 'action' },
  { id: 'action.interrupt', label: 'Interrupt', namespace: 'action' },
  { id: 'action.free_interrupt', label: 'Free Interrupt (0 Actions)', namespace: 'action' },
  { id: 'action.hot', label: 'Heal Over Time (HoT)', namespace: 'action' },
  { id: 'action.cleanse', label: 'Cleanse Debuff', namespace: 'action' },
  { id: 'action.armor_piercing', label: 'Armor Piercing', namespace: 'action', flags: ['ignores-dr'] },
  { id: 'action.contested', label: 'Contested Check', namespace: 'action' },
  { id: 'action.inflict_debuff', label: 'Inflict Debuff / Condition', namespace: 'action' },
  { id: 'action.summon', label: 'Summon Minion / Companion', namespace: 'action', description: 'Descriptive: the GM rules on the summoned creature; the system does not create it.', descriptive: true },
  { id: 'action.displacement', label: 'Forced Movement / Knockback', namespace: 'action', description: 'Descriptive: the GM moves the target; the system applies no forced movement.', descriptive: true },
  { id: 'action.teleport', label: 'Teleportation', namespace: 'action', description: 'Descriptive: the GM moves the creature; the system does not teleport tokens.', descriptive: true },
  { id: 'action.drain', label: 'Life Drain / Siphon', namespace: 'action', description: 'Descriptive: the GM rules on the drain; use a Life Drain heal on the hit for the structured version.', descriptive: true },
  { id: 'action.dispel', label: 'Dispel / Purge Buffs', namespace: 'action' },

  // --- Item usage (3.76): how an item is used up. Read by itemUsage() in tag-mechanics.mjs. ---
  { id: 'usage.reusable', label: 'Reusable', namespace: 'usage', description: 'Using it changes nothing: no quantity, no charges. Gear is reusable unless it has charges.' },
  { id: 'usage.rechargeable', label: 'Rechargeable', namespace: 'usage', description: 'Each use spends a charge. At 0 charges it still works as a Rule Break, and something can recharge it. Anything with a maximum charge count is rechargeable unless tagged otherwise.' },
  { id: 'usage.consumable', label: 'Consumable', namespace: 'usage', description: 'Each use spends one unit (or one charge). Loot is consumable unless it has charges.' },

  { id: 'usage.restorable', label: 'Restorable', namespace: 'usage', description: 'The junk it leaves when used up remembers what it was, shows it, and stacks only with junk of the same origin. Only such junk can be restored by a recharge.' },
  // --- Crafting materials (3.76 B2; the crafting rules, row 3.15, read them): what a used-up consumable leaves behind. ---
  { id: 'material.crafting', label: 'Crafting Material', namespace: 'material', description: 'Loot that crafting can use as a reagent.' },
  { id: 'material.misc_junk', label: 'Misc. Junk', namespace: 'material', description: 'The baseline crafting reagent: broken, empty or burnt leftovers.' },

  // --- Crafting (3.15): tables, coupons, the step being rolled, material and item state. ---
  { id: 'crafting.table.alchemist', label: 'Alchemy Table', namespace: 'crafting', description: 'A crafting table for potions and reagents.' },
  { id: 'crafting.table.arcanist', label: 'Arcanist Table', namespace: 'crafting', description: 'A crafting table for scrolls and magical work.' },
  { id: 'crafting.table.blacksmith', label: 'Smithing Table', namespace: 'crafting', description: 'A crafting table for weapons and armor.' },
  { id: 'crafting.table.tattoo', label: 'Tattoo Table', namespace: 'crafting', description: 'A crafting table for tattoos.' },
  { id: 'crafting.table.makeup', label: 'Makeup Table', namespace: 'crafting', description: 'A crafting table for makeup and cosmetics.' },
  { id: 'crafting.table.tinkerer', label: 'Workbench', namespace: 'crafting', description: 'A crafting table for gadgets and mechanisms.' },
  { id: 'crafting.table.props', label: 'Prop Shop Table', namespace: 'crafting', description: 'A crafting table for props and costumes.' },
  { id: 'crafting.process.concoction', label: 'Concoction', namespace: 'crafting', description: 'A blueprint that mixes potions into one: timed in minutes, nothing salvaged, and the result follows Table 48.' },
  { id: 'crafting.process.infusion', label: 'Infusion', namespace: 'crafting', description: 'A blueprint that dunks a potion onto a consumable: timed in minutes, with Advantage, nothing salvaged, and the result follows Table 48.' },
  { id: 'crafting.moving_parts', label: 'Moving Parts', namespace: 'crafting', description: 'An item with moving parts, fluids or chemicals: its plain craft step rolls Engineering, not Fabricate, when the blueprint names no Skill.' },
  { id: 'crafting.coupon.table', label: 'Table Upgrade Coupon', namespace: 'crafting', description: 'Loot that adds one tier to a crafting table when applied.' },
  { id: 'crafting.mode.mundane', label: 'Crafting a Plain Item', namespace: 'crafting', engine: true, description: 'Set by the engine on the check that builds the base item.' },
  { id: 'crafting.mode.enchant', label: 'Crafting an Enchantment', namespace: 'crafting', engine: true, description: 'Set by the engine on a check that applies an enchantment to an item.' },
  { id: 'crafting.mode.item', label: 'Crafting an Item', namespace: 'crafting', engine: true, description: 'Set by the engine on a check made for a blueprint that makes a new item.' },
  { id: 'material.unsalvageable', label: 'Unsalvageable Material', namespace: 'material', description: 'A crafting material that is never given back when a craft fails.' },
  { id: 'item.broken', label: 'Broken', namespace: 'item', description: 'The item is broken. It can be repaired.' },
  { id: 'item.destroyed', label: 'Destroyed', namespace: 'item', description: 'The item is destroyed and cannot be repaired.' },
  { id: 'item.potion', label: 'Potion', namespace: 'item', description: 'Derived on loot whose type is Potion. Taking one is limited to one every other round in combat (Potion Sickness), and Stat and Skill potions to two each in a crawler\'s life.' },
  { id: 'item.trap', label: 'Trap', namespace: 'item', description: 'A trap. Derived on loot whose type is Trap; a crafted trap carries it by hand. Crafting rows may test it on the item being made, and dropping such an item on the map places it.' },
  { id: 'item.lockpicks', label: 'Lockpicks', namespace: 'item', description: 'Proper tools for picking a lock. Without them Lockpicking rolls at Disadvantage unless the lock is crude.' },
  { id: 'item.key', label: 'Key', namespace: 'item', description: 'A key. It opens the lock whose key id equals this item\'s identifier.' },

  // --- Containers (12.36): an item carrying any of these holds other items of the same actor ---
  { id: `${CONTAINER_TAG_PREFIX}chest`, label: 'Chest', namespace: 'container', description: 'A chest. It holds other items in an inventory.' },
  { id: `${CONTAINER_TAG_PREFIX}backpack`, label: 'Backpack', namespace: 'container', description: 'A backpack. It holds other items in an inventory.' },
  { id: `${CONTAINER_TAG_PREFIX}sack`, label: 'Sack', namespace: 'container', description: 'A sack. It holds other items in an inventory.' },
  { id: `${CONTAINER_TAG_PREFIX}box`, label: 'Box', namespace: 'container', description: 'A box. It holds other items in an inventory.' },

  // --- Traps, locks and hidden things on the map (pp. 189-196, 268-269) ---
  { id: `${TRAP_TAGS.kindPrefix}dungeon`, label: 'Trap Kind: Dungeon', namespace: 'trap', description: 'A trap the dungeon built. Typically deals a number of d6s equal to the Floor number.' },
  { id: `${TRAP_TAGS.kindPrefix}crafted`, label: 'Trap Kind: Crafted', namespace: 'trap', description: 'A trap a crawler built. Explosives deal Xd6, X the Floor number, and may hit other party members.' },
  { id: `${TRAP_TAGS.kindPrefix}psychological`, label: 'Trap Kind: Psychological', namespace: 'trap', description: 'A trap with no mechanics: the GM narrates it.' },
  { id: `${TRAP_TAGS.kindPrefix}teleport`, label: 'Trap Kind: Teleport', namespace: 'trap', description: 'A trigger and an anchor placed by the same user. Stepping on the trigger teleports the victim to the anchor.' },
  { id: `${TRAP_TAGS.kindPrefix}snare`, label: 'Trap Kind: Snare', namespace: 'trap', description: 'An immobilizing trap that gives a Debuff.' },
  { id: `${TRAP_TAGS.kindPrefix}alarm`, label: 'Trap Kind: Alarm', namespace: 'trap', description: 'A trap that alerts nearby Mobs.' },
  { id: `${TRAP_TAGS.kindPrefix}spawn`, label: 'Trap Kind: Spawn', namespace: 'trap', description: 'A trap that spawns Mobs.' },
  { id: `${TRAP_TAGS.concealmentPrefix}obvious`, label: 'Concealment: Obvious', namespace: 'trap', description: 'In plain sight. Any listed check finds it with a Standard Success; the GM may grant a bonus or let wary crawlers notice it automatically.' },
  { id: `${TRAP_TAGS.concealmentPrefix}off`, label: 'Concealment: Off', namespace: 'trap', description: 'Hidden, but not well. A Standard Success finds it.' },
  { id: `${TRAP_TAGS.concealmentPrefix}hidden`, label: 'Concealment: Hidden', namespace: 'trap', description: 'Built to be missed. It takes an Amazing Success or better to find it.' },
  { id: TRAP_TAGS.magical, label: 'Trap: Magical', namespace: 'trap', description: 'Detect Trap finds a magical trap only from Rank 5.' },
  { id: `${LOCK_TAGS.tierPrefix}crude`, label: 'Lock Tier: Crude', namespace: 'lock', description: 'A lock that needs no proper tools to pick.' },
  { id: `${LOCK_TAGS.tierPrefix}standard`, label: 'Lock Tier: Standard', namespace: 'lock', description: 'An ordinary lock: Unopposed, or a Difficulty the GM sets for a more complex one. Picking it without tools is at Disadvantage.' },
  { id: `${LOCK_TAGS.tierPrefix}named`, label: 'Lock Tier: Named', namespace: 'lock', description: 'A lock made by a named antagonist: an Int-Opposed Check against the maker.' },
  { id: `${LOCK_TAGS.statePrefix}locked`, label: 'Lock State: Locked', namespace: 'lock', description: 'The lock is locked.' },
  { id: `${LOCK_TAGS.statePrefix}picked`, label: 'Lock State: Picked', namespace: 'lock', description: 'The lock was picked open.' },
  { id: `${LOCK_TAGS.statePrefix}broken`, label: 'Lock State: Broken', namespace: 'lock', description: 'The lock was bashed apart. The system does not lock it again.' },
  { id: 'item.explosive', label: 'Explosive', namespace: 'item', description: 'An explosive device. Crafting rows may test it on the item being made.' },

  // --- Vehicles (3.44; the vehicle rules read them: src/data/rules/vehicle-rules.mjs) ---
  { id: VEHICLE_TAGS.skillDriving, label: 'Drives Wheeled Vehicles', namespace: 'vehicle', description: 'A skill that drives vehicles with three or more wheels or tracks. A vehicle kind finds its driving skill by this tag.' },
  { id: VEHICLE_TAGS.skillChopper, label: 'Drives Two-Wheeled Vehicles', namespace: 'vehicle', description: 'A skill that drives motorcycles and the like. A vehicle kind finds its driving skill by this tag.' },
  { id: `${VEHICLE_TAGS.kindPrefix}wheeled`, label: 'Wheeled Vehicle', namespace: 'vehicle', engine: true, description: 'Derived on a vehicle of this kind.' },
  { id: `${VEHICLE_TAGS.kindPrefix}two_wheeled`, label: 'Two-Wheeled Vehicle', namespace: 'vehicle', engine: true, description: 'Derived on a vehicle of this kind.' },
  { id: `${VEHICLE_TAGS.kindPrefix}other`, label: 'Other Vehicle', namespace: 'vehicle', engine: true, description: 'Derived on a vehicle of this kind.' },
  { id: `${VEHICLE_TAGS.upgradePrefix}armor`, label: 'Vehicle Armor', namespace: 'vehicle', description: 'Gear installed on a vehicle as armor.' },
  { id: `${VEHICLE_TAGS.upgradePrefix}mounted_weapon`, label: 'Vehicle Mounted Weapon', namespace: 'vehicle', description: 'Gear installed on a vehicle as a mounted weapon.' },
  { id: `${VEHICLE_TAGS.upgradePrefix}speed`, label: 'Vehicle Speed Upgrade', namespace: 'vehicle', description: 'Gear installed on a vehicle to make it faster.' },
  { id: `${VEHICLE_TAGS.upgradePrefix}magic`, label: 'Vehicle Magic Upgrade', namespace: 'vehicle', description: 'Gear installed on a vehicle that works magic on its driving.' },
  { id: `${VEHICLE_TAGS.upgradePrefix}style`, label: 'Vehicle Style Upgrade', namespace: 'vehicle', description: 'Gear installed on a vehicle for show.' },
  { id: `${VEHICLE_TAGS.checkPrefix}performance`, label: 'Vehicle Performance Check', namespace: 'vehicle', engine: true, description: 'Set by the engine on a driving check that decides how the vehicle performs this round.' },
  { id: `${VEHICLE_TAGS.checkPrefix}decelerate`, label: 'Vehicle Deceleration Check', namespace: 'vehicle', engine: true, description: 'Set by the engine on a check to stop the vehicle where the driver wants.' },
  { id: `${VEHICLE_TAGS.checkPrefix}ram`, label: 'Vehicle Ram', namespace: 'vehicle', engine: true, description: 'Set by the engine on a ram, its damage and the Evade against it.' },
  { id: `${VEHICLE_TAGS.checkPrefix}board`, label: 'Vehicle Boarding Check', namespace: 'vehicle', engine: true, description: 'Set by the engine on the Dex check to board a moving vehicle.' },
  { id: `${VEHICLE_TAGS.checkPrefix}contest`, label: 'Vehicle Contest Leg', namespace: 'vehicle', engine: true, description: 'Set by the engine on a race or chase leg driven in a vehicle.' },
  { id: `${VEHICLE_TAGS.checkPrefix}weapon`, label: 'Vehicle Weapon Shot', namespace: 'vehicle', engine: true, description: 'Set by the engine on an attack with a vehicle-mounted weapon.' },
  { id: `${VEHICLE_TAGS.checkPrefix}evade`, label: 'Vehicle Evade', namespace: 'vehicle', engine: true, description: 'Set by the engine on a driver\'s check to dodge an attack on the vehicle.' },
  { id: VEHICLE_TAGS.explosion, label: 'Vehicle Explosion', namespace: 'vehicle', engine: true, description: 'Set by the engine on the damage of an exploding vehicle; the vehicle\'s DR does not protect against it.' },
  { id: VEHICLE_TAGS.driving, label: 'Driving a Moving Vehicle', namespace: 'situation', engine: true, description: 'Set by the engine on the rolls of a vehicle\'s driver while it moves.' },
  { id: VEHICLE_TAGS.riding, label: 'Riding a Mount', namespace: 'situation', engine: true, description: 'Set by the engine on the rolls of a crawler who is riding a pet or mount.' },
  { id: PET_TAGS.skillRiding, label: 'Rides Mounts', namespace: 'pet', description: 'A skill that rides living mounts. The rider rules find it by this tag.' },
  { id: PET_TAGS.checkRide, label: 'Riding Check', namespace: 'pet', engine: true, description: 'Set by the engine on an Unopposed check made to stay on a mount.' },
  { id: PET_TAGS.carrier, label: 'Pet Carrier', namespace: 'pet', description: 'Gear that holds one pet in its holder\'s Inventory (a magic carrier); the pet sheet\'s Stow looks for it.' },
  { id: PET_TAGS.skillHandling, label: 'Handles Animals', namespace: 'pet', description: 'A skill that tames and guides animals. The taming rules and the pet limit find it by this tag.' },
  { id: `${PET_TAGS.checkPrefix}tame`, label: 'Taming Check', namespace: 'pet', engine: true, description: 'Set by the engine on an Int-Opposed check made to change a pet\'s attitude.' },
  { id: `${PET_TAGS.checkPrefix}guide`, label: 'Guiding Check', namespace: 'pet', engine: true, description: 'Set by the engine on an Int-Opposed check made to guide a pet in combat.' },
  { id: `${PET_TAGS.checkPrefix}command`, label: 'Command Check', namespace: 'pet', engine: true, description: 'Set by the engine on an Unopposed check made to command a pet or a minion.' },
  { id: 'rule.self-directed', label: 'Acts Without Commands', namespace: 'rule', flags: ['self-directed'], description: 'A minion carrying this fights for its controller without being commanded.' },
  { id: 'rule.command-check', label: 'Commanded With a Check', namespace: 'rule', flags: ['command-check'], description: 'Each new command for this minion costs its controller an Action and an Unopposed handling check; one command reaches only it.' },
  { id: 'rule.command-together', label: 'Copies Follow Together', namespace: 'rule', flags: ['command-together'], description: 'A Success commanding one creature holding this commands all that hold a copy from the same cast.' },
  { id: PET_TAGS.extraPet, label: 'Keeps One More Pet', namespace: 'rule', flags: ['extra-pet'], description: 'A class, gear or buff carrying this lets its bearer keep one more pet than the limit.' },
  { id: `${PET_TAGS.attitudePrefix}hostile`, label: 'Hostile Pet', namespace: 'pet', engine: true, description: 'Derived on a pet whose attitude is Hostile.' },
  { id: `${PET_TAGS.attitudePrefix}calm`, label: 'Calm Pet', namespace: 'pet', engine: true, description: 'Derived on a pet whose attitude is Calm.' },
  { id: `${PET_TAGS.attitudePrefix}friendly`, label: 'Friendly Pet', namespace: 'pet', engine: true, description: 'Derived on a pet whose attitude is Friendly.' },
  { id: `${PET_TAGS.attitudePrefix}bonded`, label: 'Bonded Pet', namespace: 'pet', engine: true, description: 'Derived on a pet whose attitude is Bonded.' },
  { id: `${PET_TAGS.originPrefix}dungeon`, label: 'Dungeon-Born Pet', namespace: 'pet', engine: true, description: 'Derived on a pet born in the dungeon.' },
  { id: `${PET_TAGS.originPrefix}earth`, label: 'Earth-Born Pet', namespace: 'pet', engine: true, description: 'Derived on a pet born on Earth.' },
  { id: `${PET_TAGS.rolePrefix}tank`, label: 'Tank Role', namespace: 'pet', description: 'A buff that makes a pet a Tank: DR equal to the Floor, and one special ability.' },
  { id: `${PET_TAGS.rolePrefix}aggressive`, label: 'Aggressive Role', namespace: 'pet', description: 'A buff that makes a pet Aggressive: two attacks and bonus damage equal to the Floor.' },
  { id: `${PET_TAGS.rolePrefix}utility`, label: 'Utility Role', namespace: 'pet', description: 'A buff that makes a pet a Utility pet: two special abilities.' },
  { id: `${PET_TAGS.abilityPrefix}fast`, label: 'Fast Ability', namespace: 'pet', description: 'A pet special ability buff that gives a Move of 60 ft.' },
  { id: `${PET_TAGS.abilityPrefix}flight`, label: 'Flight Ability', namespace: 'pet', description: 'A pet special ability buff that gives a flying Move.' },
  { id: `${PET_TAGS.abilityPrefix}heightened_senses`, label: 'Heightened Senses Ability', namespace: 'pet', description: 'A pet special ability buff the GM reads: the pet makes a Stat Check in place of a Skill Check to notice things.' },
  { id: `${PET_TAGS.abilityPrefix}resistance`, label: 'Resistance Ability', namespace: 'pet', description: 'A pet special ability buff that gives resistance to a damage type.' },
  { id: VEHICLE_TAGS.headOn, label: 'Head-On or From Behind', namespace: 'situation', description: 'The attack or Evade is straight ahead of or behind a vehicle, so its speed does not count.' },
  { id: VEHICLE_TAGS.mountedOnly, label: 'Mounted Use Only', namespace: 'rule', flags: ['mounted-only'], description: 'A weapon made for use while mounted or driving; a driver uses it without Disadvantage, and using it unmounted asks a Rule Break.' },

  // --- Contests ---
  { id: CONTEST_TAGS.race, label: 'Race Check', namespace: 'contest', engine: true, description: 'Set by the engine on a check made for a leg of a race.' },
  { id: CONTEST_TAGS.chase, label: 'Chase Check', namespace: 'contest', engine: true, description: 'Set by the engine on a check made for a leg of a chase.' },
  { id: CONTEST_TAGS.challenge, label: 'Skill Challenge Check', namespace: 'contest', engine: true, description: 'Set by the engine on a check made for a stage of a skill challenge.' },
  { id: 'contest.dc', label: 'DC Challenge', namespace: 'contest' },
  { id: 'contest.opposed', label: 'Opposed Roll', namespace: 'contest' },
  { id: 'contest.str', label: 'vs Strength', namespace: 'contest' },
  { id: 'contest.dex', label: 'vs Dexterity', namespace: 'contest' },
  { id: 'contest.con', label: 'vs Constitution', namespace: 'contest' },
  { id: 'contest.int', label: 'vs Intelligence', namespace: 'contest' },
  { id: 'contest.cha', label: 'vs Charisma', namespace: 'contest' },

  // --- Resources ---
  { id: 'resource.mana', label: 'Mana Points', namespace: 'resource' },
  { id: 'resource.hp_bars', label: 'Health Bars', namespace: 'resource' },
  { id: 'resource.temp_bars', label: 'Temporary Health Bars', namespace: 'resource' },
  // Derived per actor from its Hit Points (healthFractionTags); read as subject.resource.health_N for a target
  ...HEALTH_FRACTION_STEPS.map(n => ({ id: healthFractionTag(n), label: `At ${n}% Health Bar or Less`, namespace: 'resource' })),

  // --- Critical Fail / Critical Hit range (read from the item's own rolls) ---
  ...naturalRangeEntries(NATURAL_SIDES.fail, NATURAL_FAIL_FACES, 'Critical Fail', (n) => `Rolls of the item that carries it are Critical Fails on a natural 1 to ${n}.`),
  ...naturalRangeEntries(NATURAL_SIDES.hit, NATURAL_HIT_FACES, 'Critical Hit', (n) => `Rolls of the item that carries it are Critical Hits on a natural ${n} to 20.`),

  // --- Damage / Elements ---
  { id: 'element.fire', label: 'Fire', namespace: 'element' },
  { id: 'element.ice', label: 'Ice', namespace: 'element' },
  { id: 'element.electric', label: 'Electric', namespace: 'element' },
  { id: 'element.acid', label: 'Acid', namespace: 'element' },
  { id: 'element.poison', label: 'Poison', namespace: 'element' },
  { id: 'element.force', label: 'Force', namespace: 'element' },
  { id: 'element.sonic', label: 'Sonic', namespace: 'element' },
  { id: 'element.holy', label: 'Holy', namespace: 'element' },
  { id: 'element.necrotic', label: 'Necrotic', namespace: 'element' },
  { id: 'element.psychic', label: 'Psychic', namespace: 'element' },
  { id: 'element.bludgeoning', label: 'Bludgeoning', namespace: 'element' },
  { id: 'element.piercing', label: 'Piercing', namespace: 'element' },
  { id: 'element.slashing', label: 'Slashing', namespace: 'element' },
  { id: 'element.brimstone', label: 'Brimstone', namespace: 'element' },

  // --- Area / Shapes ---
  { id: 'shape.aoe', label: 'Area of Effect', namespace: 'shape', flags: ['area'] },
  // The `area` block is the shape's geometry: `anchor` caster|point, `size` radius|length (which item fields size
  // it), `region` the Foundry Region shape builder key, `defaults` the fixed numbers (cone angle, line width). The
  // `area` flag is separate: it marks an attack-area (Evade, templates); `shape.wall` has geometry but not the flag.
  { id: 'shape.burst', label: 'Burst', namespace: 'shape', flags: ['area'], area: { anchor: 'caster', size: 'radius', region: 'burst', defaults: {} } },
  { id: 'shape.blast', label: 'Blast', namespace: 'shape', flags: ['area'], area: { anchor: 'point', size: 'radius', region: 'circle', defaults: {} } },
  { id: 'shape.cone', label: 'Cone', namespace: 'shape', flags: ['area'], area: { anchor: 'caster', size: 'radius', region: 'cone', defaults: { angle: 60 } } },
  { id: 'shape.line', label: 'Line', namespace: 'shape', flags: ['area'], area: { anchor: 'caster', size: 'length', region: 'line', defaults: { width: 5 } } },
  { id: 'shape.wall', label: 'Wall / Linear Barrier', namespace: 'shape', area: { anchor: 'point', size: 'length', region: 'line', defaults: { width: 5 } } },
  { id: 'shape.rect', label: 'Rectangle', namespace: 'shape', flags: ['area'], area: { anchor: 'point', size: 'length', region: 'rectangle', defaults: { width: 5 } } },
  { id: 'shape.scene', label: 'Whole Scene', namespace: 'shape', flags: ['area'], area: { anchor: 'caster', size: 'radius', region: 'scene', defaults: {} } },
  { id: 'shape.splash', label: 'Splash', namespace: 'shape', flags: ['area'] },
  { id: 'shape.single', label: 'Single Target', namespace: 'shape' },

  // --- Delivery Modes ---
  { id: 'delivery.placed', label: 'Placed Area', namespace: 'delivery' },
  { id: 'delivery.aura', label: 'Aura (Token Follower)', namespace: 'delivery' },
  { id: 'delivery.self', label: 'Self', namespace: 'delivery' },
  { id: 'delivery.target', label: 'Target Creature', namespace: 'delivery' },
  { id: 'delivery.touch', label: 'Touch (Melee Range)', namespace: 'delivery', description: 'Reaches an adjacent creature: melee range, 5 ft' },
  { id: 'delivery.burst', label: 'Delivery Mode: Burst', namespace: 'delivery' },

  // --- Duration Types ---
  { id: 'duration.instant', label: 'Instantaneous', namespace: 'duration' },
  { id: 'duration.rounds', label: 'Combat Rounds', namespace: 'duration' },
  { id: 'duration.minutes', label: 'Minutes', namespace: 'duration' },
  { id: 'duration.hours', label: 'Hours', namespace: 'duration' },
  { id: 'duration.next_check', label: 'Until the next Check', namespace: 'duration' },
  { id: 'duration.next_action', label: 'Until the next Action', namespace: 'duration' },
  { id: 'duration.combat', label: 'Until End of Combat', namespace: 'duration' },
  { id: 'duration.until_healed', label: 'Until healed', namespace: 'duration' },
  { id: 'duration.permanent', label: 'Permanent / Sustained', namespace: 'duration' },
  { id: 'duration.short_rest', label: 'Until a short rest', namespace: 'duration' },
  { id: 'duration.long_rest', label: 'Until a long rest', namespace: 'duration' },
  { id: 'duration.full_day_rest', label: "Until a full day's rest", namespace: 'duration' },

  // --- Target Filters ---
  // A `recipients` block says who a buff a Skill or spell applies lands on: `gather` is one of BUFF_GATHERS (how the
  // candidates are found, engine code) and `where` an optional tag query over each candidate actor's tags. A tag
  // without a block is not offered as a buff target.
  { id: 'target.allies', label: 'Allies', namespace: 'target', recipients: { gather: 'allies' } },
  { id: 'target.enemies', label: 'Enemies', namespace: 'target' },
  { id: 'target.all', label: 'All Targets', namespace: 'target', recipients: { gather: 'everyone' } },
  { id: 'target.self', label: 'Self Only', namespace: 'target', recipients: { gather: 'self' } },
  { id: 'target.one', label: 'One Creature', namespace: 'target', recipients: { gather: 'chosen' } },
  { id: 'target.party', label: 'Party', namespace: 'target', recipients: { gather: 'party' } },
  { id: 'target.pet', label: 'Pet or Minion Target', namespace: 'target', recipients: { gather: 'chosen', where: { any: ['kind.pet', 'mob.minion'] } } },
  { id: 'target.mount', label: 'Mount Target', namespace: 'target' },
  { id: 'target.vehicle', label: 'Vehicle Target', namespace: 'target' },

  // --- Governing Stats ---
  { id: 'stat.str', label: 'Strength', namespace: 'stat' },
  { id: 'stat.dex', label: 'Dexterity', namespace: 'stat' },
  { id: 'stat.con', label: 'Constitution', namespace: 'stat' },
  { id: 'stat.int', label: 'Intelligence', namespace: 'stat' },
  { id: 'stat.cha', label: 'Charisma', namespace: 'stat' },

  // --- Class Archetypes ---
  { id: 'archetype.arcanist', label: 'Arcanist', namespace: 'archetype' },
  { id: 'archetype.barbarian', label: 'Barbarian', namespace: 'archetype' },
  { id: 'archetype.bard', label: 'Bard', namespace: 'archetype' },
  { id: 'archetype.cleric', label: 'Cleric', namespace: 'archetype' },
  { id: 'archetype.druid', label: 'Druid', namespace: 'archetype' },
  { id: 'archetype.fighter', label: 'Fighter', namespace: 'archetype' },
  { id: 'archetype.mage', label: 'Mage', namespace: 'archetype' },
  { id: 'archetype.merchant', label: 'Merchant', namespace: 'archetype' },
  { id: 'archetype.monk', label: 'Monk', namespace: 'archetype' },
  { id: 'archetype.necromancer', label: 'Necromancer', namespace: 'archetype' },
  { id: 'archetype.paladin', label: 'Paladin', namespace: 'archetype' },
  { id: 'archetype.rogue', label: 'Rogue', namespace: 'archetype' },

  // --- Favored Archetypes (references archetype.<name>) ---
  { id: 'favored.mage', label: 'Favored: Mage', namespace: 'favored', references: 'archetype.mage' },
  { id: 'favored.bard', label: 'Favored: Bard', namespace: 'favored', references: 'archetype.bard' },
  { id: 'favored.cleric', label: 'Favored: Cleric', namespace: 'favored', references: 'archetype.cleric' },
  { id: 'favored.paladin', label: 'Favored: Paladin', namespace: 'favored', references: 'archetype.paladin' },
  { id: 'favored.druid', label: 'Favored: Druid', namespace: 'favored', references: 'archetype.druid' },
  { id: 'favored.necromancer', label: 'Favored: Necromancer', namespace: 'favored', references: 'archetype.necromancer' },

  // --- Conditions / Debuffs ---
  { id: 'condition.burned', label: 'Burned', namespace: 'condition' },
  { id: 'condition.shocked', label: 'Shocked', namespace: 'condition' },
  { id: 'condition.poisoned', label: 'Poisoned', namespace: 'condition' },
  { id: 'condition.held', label: 'Held', namespace: 'condition' },
  { id: 'condition.stunned', label: 'Stunned', namespace: 'condition' },
  { id: 'condition.woozy', label: 'Woozy', namespace: 'condition' },
  { id: 'condition.queasy', label: 'Queasy', namespace: 'condition' },
  { id: 'condition.stiff_legs', label: 'Stiff Legs', namespace: 'condition' },
  { id: 'condition.sore_as_shit', label: 'Sore as Shit', namespace: 'condition' },
  { id: 'condition.muted', label: 'Muted', namespace: 'condition' },
  { id: 'condition.minor_injury', label: 'Minor Injury', namespace: 'condition' },
  { id: 'condition.major_injury', label: 'Major Injury', namespace: 'condition' },
  { id: 'condition.blinded', label: 'Blinded', namespace: 'condition' },
  { id: 'condition.blood_trail', label: 'Blood Trail', namespace: 'condition' },
  { id: 'condition.drowning', label: 'Drowning', namespace: 'condition' },
  { id: 'condition.dying', label: 'Dying', namespace: 'condition', flags: ['no-actions'] },
  { id: 'condition.dead', label: 'Dead', namespace: 'condition', flags: ['no-actions'] },
  { id: 'condition.enraged', label: 'Enraged', namespace: 'condition' },
  { id: 'condition.fatigued', label: 'Fatigued', namespace: 'condition' },
  { id: 'condition.paralyzed', label: 'Paralyzed', namespace: 'condition', flags: ['no-actions'] },
  { id: 'condition.sepsis', label: 'Sepsis', namespace: 'condition' },
  { id: 'condition.shit_faced', label: 'Shit-Faced', namespace: 'condition' },
  { id: 'condition.staggered', label: 'Staggered', namespace: 'condition' },
  { id: 'condition.take_down', label: 'Take Down', namespace: 'condition' },
  { id: 'condition.terrified', label: 'Terrified', namespace: 'condition' },
  { id: 'condition.charmed', label: 'Charmed', namespace: 'condition' },
  { id: 'condition.asleep', label: 'Asleep', namespace: 'condition' },
  { id: 'condition.fear', label: 'Fear', namespace: 'condition' },
  { id: 'condition.possession', label: 'Possession', namespace: 'condition', description: 'A possession effect (a spirit taking hold of the target); rows test it on the defender\'s check.' },
  { id: 'injury.minor', label: 'Injury Severity: Minor', namespace: 'injury' },
  { id: 'injury.major', label: 'Injury Severity: Major', namespace: 'injury' },
  { id: 'injury.long_term', label: 'Long-Term Injury', namespace: 'injury' },

  // --- Weapon Types ---
  { id: 'weapon.axe', label: 'Axe', namespace: 'weapon', description: 'Axe weapon type. A weapon of this type and the Skill that uses it share the tag, which is how the system finds that Skill for the weapon.' },
  { id: 'weapon.boomerang', label: 'Boomerang', namespace: 'weapon', description: 'Boomerang weapon type. A weapon of this type and the Skill that uses it share the tag, which is how the system finds that Skill for the weapon.' },
  { id: 'weapon.bow', label: 'Bow', namespace: 'weapon', description: 'Bow weapon type. A weapon of this type and the Skill that uses it share the tag, which is how the system finds that Skill for the weapon.' },
  { id: 'weapon.club', label: 'Club', namespace: 'weapon', description: 'Club weapon type. A weapon of this type and the Skill that uses it share the tag, which is how the system finds that Skill for the weapon.' },
  { id: 'weapon.crossbow', label: 'Crossbow', namespace: 'weapon', description: 'Crossbow weapon type. A weapon of this type and the Skill that uses it share the tag, which is how the system finds that Skill for the weapon.' },
  { id: 'weapon.dagger', label: 'Dagger', namespace: 'weapon', description: 'Dagger weapon type. A weapon of this type and the Skill that uses it share the tag, which is how the system finds that Skill for the weapon.' },
  { id: 'weapon.explosive', label: 'Thrown Explosive', namespace: 'weapon', description: 'Explosive weapon type: a thrown charge that hits an area. A weapon of this type and the Skill that uses it share the tag, which is how the system finds that Skill for the weapon.' },
  { id: 'weapon.handgun', label: 'Handgun', namespace: 'weapon', description: 'Handgun weapon type. A weapon of this type and the Skill that uses it share the tag, which is how the system finds that Skill for the weapon.' },
  { id: 'weapon.herding_weapon', label: 'Herding Weapon', namespace: 'weapon', description: 'Herding Weapon type. A weapon of this type and the Skill that uses it share the tag, which is how the system finds that Skill for the weapon.' },
  { id: 'weapon.herding_tools', label: 'Herding Tools', namespace: 'weapon', description: 'Herding Tools type. A weapon of this type and the Skill that uses it share the tag, which is how the system finds that Skill for the weapon.' },
  { id: 'weapon.improvised', label: 'Improvised Weapon', namespace: 'weapon', description: 'Improvised Weapon type: whatever is to hand. A weapon of this type and the Skill that uses it share the tag, which is how the system finds that Skill for the weapon.' },
  { id: 'weapon.javelin', label: 'Javelin', namespace: 'weapon', description: 'Javelin weapon type. A weapon of this type and the Skill that uses it share the tag, which is how the system finds that Skill for the weapon.' },
  { id: 'weapon.lance', label: 'Lance', namespace: 'weapon', description: 'Lance weapon type. A weapon of this type and the Skill that uses it share the tag, which is how the system finds that Skill for the weapon.' },
  { id: 'weapon.longsword', label: 'Longsword', namespace: 'weapon', description: 'Longsword weapon type. A weapon of this type and the Skill that uses it share the tag, which is how the system finds that Skill for the weapon.' },
  { id: 'weapon.polearm', label: 'Polearm', namespace: 'weapon', description: 'Polearm weapon type. A weapon of this type and the Skill that uses it share the tag, which is how the system finds that Skill for the weapon.' },
  { id: 'weapon.quarterstaff', label: 'Quarterstaff', namespace: 'weapon', description: 'Quarterstaff weapon type. A weapon of this type and the Skill that uses it share the tag, which is how the system finds that Skill for the weapon.' },
  { id: 'weapon.rapier', label: 'Rapier', namespace: 'weapon', description: 'Rapier weapon type. A weapon of this type and the Skill that uses it share the tag, which is how the system finds that Skill for the weapon.' },
  { id: 'weapon.shotgun', label: 'Shotgun', namespace: 'weapon', description: 'Shotgun weapon type. A weapon of this type and the Skill that uses it share the tag, which is how the system finds that Skill for the weapon.' },
  { id: 'weapon.shuriken', label: 'Shuriken', namespace: 'weapon', description: 'Shuriken weapon type. A weapon of this type and the Skill that uses it share the tag, which is how the system finds that Skill for the weapon.' },
  { id: 'weapon.slingshot', label: 'Slingshot', namespace: 'weapon', description: 'Slingshot weapon type. A weapon of this type and the Skill that uses it share the tag, which is how the system finds that Skill for the weapon.' },
  { id: 'weapon.warhammer', label: 'Warhammer', namespace: 'weapon', description: 'Warhammer weapon type. A weapon of this type and the Skill that uses it share the tag, which is how the system finds that Skill for the weapon.' },

  // --- Weapon Categories ---
  { id: 'weaponClass.melee', label: 'Melee Weapon', namespace: 'weaponClass', description: 'Melee weapon category: a weapon held and used in close combat. A race or class choice that asks for a melee weapon reads this tag.' },
  { id: 'weaponClass.ranged', label: 'Ranged Weapon', namespace: 'weaponClass', description: 'Ranged weapon category. Aiming reads this tag (with weaponGroup.ranged), so a ranged attack counts for Aiming.' },
  { id: 'weaponClass.natural', label: 'Natural Attack', namespace: 'weaponClass', description: 'Natural attack category: a bite, claw or other body attack. It occupies no hand, so it takes no wield mode (the no-hands flag).', flags: ['no-hands'] },
  { id: 'weaponClass.unarmed', label: 'Unarmed Attack', namespace: 'weaponClass', description: 'Unarmed attack category: a strike with no weapon in hand. It occupies no hand, and a Skill carrying it is listed as an unarmed attack.', flags: ['no-hands'] },

  // --- Weapon Properties ---
  { id: 'weaponProp.reach', label: 'Weapon Property: Reach', namespace: 'weaponProp', description: 'Descriptive: the weapon reaches 5 ft farther than it would (10 ft, or 15 ft for a Reach weapon). Attack situations read it; the GM checks it where a rule asks for a Reach weapon.', descriptive: true, price: itemPrice({ level: PROPOSED_PRICE_DEFAULTS.reach, key: 'reach' }) },
  { id: WEAPON_PROP_CHANNELS_TOUCH, label: 'Weapon Property: Channels Touch', namespace: 'weaponProp', description: 'The wielder\'s touch Spells and Skills reach as far as this weapon does. Attacks with the weapon are unchanged.' },
  { id: 'weaponProp.thrown', label: 'Thrown', namespace: 'weaponProp', description: 'Descriptive: the weapon can be thrown; the GM rules on throwing.', descriptive: true },

  // --- Weapon Groups ---
  { id: 'weaponGroup.power', label: 'Power Weapons', namespace: 'weaponGroup', description: 'Power Weapons group: a weapon and a Skill that share it match each other, and a Skill shows the group as its label.' },
  { id: 'weaponGroup.edge', label: 'Edge', namespace: 'weaponGroup', description: 'Edge group: a weapon and a Skill that share it match each other, and a Skill shows the group as its label. The Edge race and class choices ask for it.' },
  { id: 'weaponGroup.bashing', label: 'Bashing', namespace: 'weaponGroup', description: 'Bashing group: a weapon and a Skill that share it match each other, and a Skill shows the group as its label.' },
  { id: 'weaponGroup.reach', label: 'Reach', namespace: 'weaponGroup', description: 'Reach group: a weapon and a Skill that share it match each other, and a Skill shows the group as its label. The Reach race and class choices ask for it.' },
  { id: 'weaponGroup.ranged', label: 'Ranged', namespace: 'weaponGroup', description: 'Ranged group: a weapon and a Skill that share it match each other, and a Skill shows the group as its label. Aiming also reads it, as it reads weaponClass.ranged.' },
  { id: 'weaponGroup.hand_to_hand', label: 'Hand to Hand', namespace: 'weaponGroup', description: 'Hand to Hand group: a weapon and a Skill that share it match each other, and a Skill shows the group as its label.' },
  { id: 'weaponGroup.utility', label: 'Utility', namespace: 'weaponGroup', description: 'Utility group: a weapon and a Skill that share it match each other, and a Skill shows the group as its label.' },
  { id: 'weaponGroup.exotic', label: 'Exotic', namespace: 'weaponGroup', description: 'Exotic group: a weapon and a Skill that share it match each other, and a Skill shows the group as its label.' },

  // --- Wielding ---
  { id: 'wield.one_handed', label: 'One-Handed', namespace: 'wield' },
  { id: 'wield.two_handed', label: 'Two-Handed', namespace: 'wield' },

  // --- Skill Disciplines ---
  { id: 'skillGroup.animal', label: 'Animal Skill', namespace: 'skillGroup', description: 'An animal crawler or pet skill (Bite, Back Claw, Slice Attack). A crawler with an animal origin and a race that is not an animal cannot use it (Rule Break).' },
  { id: 'skillGroup.combat', label: 'Combat Skill', namespace: 'skillGroup' },
  { id: 'skillGroup.strike', label: 'Strike', namespace: 'skillGroup', description: 'A natural or improvised strike: a bite, claw, kick or slap. Not a weapon skill.', descriptive: true },
  { id: 'skillGroup.defensive', label: 'Defensive Skill', namespace: 'skillGroup', description: 'A skill used to avoid, block or absorb harm.', descriptive: true },
  { id: 'skillGroup.crafting', label: 'Crafting Skill', namespace: 'skillGroup' },
  { id: 'skillGroup.knowledge', label: 'Knowledge Skill', namespace: 'skillGroup' },
  { id: 'skillGroup.social', label: 'Social Skill', namespace: 'skillGroup' },
  { id: 'skillGroup.survival', label: 'Survival Skill', namespace: 'skillGroup' },
  { id: 'skillGroup.utility', label: 'Utility Skill', namespace: 'skillGroup' },
  { id: 'skillGroup.movement', label: 'Movement Skill', namespace: 'skillGroup' },
  { id: 'skillGroup.trap', label: 'Trap Skill', namespace: 'skillGroup' },
  { id: 'skillGroup.explosive', label: 'Explosive Skill', namespace: 'skillGroup' },
  { id: 'skillGroup.weapon', label: 'Weapon Skill', namespace: 'skillGroup', description: 'A skill that attacks with a wielded weapon (Club, Dagger, Bow, ...). Not Hand-to-Hand, Strike or pet skills.' },

  // --- Check types (context tags set by the roll paths) ---
  { id: 'check.skill', label: 'Skill Check', namespace: 'check' },
  { id: 'check.stat', label: 'Stat Check', namespace: 'check' },
  { id: 'check.evade', label: 'Evade Check', namespace: 'check' },
  { id: 'check.advancement', label: 'Skill Advancement Check', namespace: 'check' },
  { id: 'check.resist', label: 'Resistance Check', namespace: 'check' },
  { id: 'check.advancement.floor_end', label: 'End of Floor Advancement Check', namespace: 'check' },
  { id: 'check.attack', label: 'Attack Roll', namespace: 'check' },
  { id: 'check.spell', label: 'Spell Cast Roll', namespace: 'check' },
  { id: 'check.assist', label: 'Assist Roll', namespace: 'check' },
  { id: 'check.surprise', label: 'Surprise Check', namespace: 'check' },
  { id: VEHICLE_TAGS.check, label: 'Vehicle Check', namespace: 'check' },
  { id: 'check.crafting', label: 'Crafting Check', namespace: 'check', description: 'Set by the engine on a check made for a crafting step.' },
  { id: 'check.party', label: 'Party Check', namespace: 'check', description: 'Set by the engine on a check rolled for a party check card.' },

  // --- Roll outcomes (card condition tags; ids are the COG_ROLL_OUTCOMES keys) ---
  ...Object.entries(OUTCOME_TAGS)
    .map(([key, id]) => ({ id, label: COG_OUTCOME_CONFIG[key].label, namespace: 'outcome' })),

  // --- Situations (roll-dialog toggles) ---
  { id: ENGINE_SITUATIONS.intercepting, label: 'Catching a hit', namespace: 'situation', engine: true, description: 'Set on the defence of a hit the actor took for an ally (Catcher).' },
  { id: ENGINE_SITUATIONS.singleTarget, label: 'One creature healed', namespace: 'situation', engine: true, description: 'A heal that goes to one creature.' },
  { id: 'situation.aiming', label: 'Aiming', namespace: 'situation', flags: ['maneuver'] },
  { id: 'situation.double_tap', label: 'Double Tap', namespace: 'situation', flags: ['maneuver'] },
  { id: 'situation.used_tactics', label: 'Used Tactics this combat', namespace: 'situation' },
  // Set by buildRollContext when the roll's actor and its other party are the same size; tickable when no target stands behind the roll (permissive)
  { id: SAME_SIZE_SITUATION, label: 'Same Size as the Target', namespace: 'situation' },
  // The same judgement for any size gap (the stock reasons `target_larger` / `target_smaller` need four sizes)
  { id: LARGER_FOE_SITUATION, label: 'Larger', namespace: 'situation' },
  { id: SMALLER_FOE_SITUATION, label: 'Smaller', namespace: 'situation' },
  { id: FOE_HALF_LEVEL_SITUATION, label: 'Foe Half Level', namespace: 'situation', engine: true, description: 'Set by the engine on a kill context when the victim\'s Level times 2 is at least the killer\'s Level (or either Level is unknown).' },
  { id: FOE_HIGHER_LEVEL_SITUATION, label: 'Foe Higher Level', namespace: 'situation', engine: true, description: 'Set by the engine on a kill context when the victim\'s Level is above the killer\'s Level (both Levels known).' },
  { id: ATTACKER_OUTSIDE_PARTY_SITUATION, label: 'Attacker Outside the Party', namespace: 'situation', engine: true, description: 'Set by the engine on the defense context of a hit from a crawler who is not in the target\'s party.' },
  { id: COLLAPSE_NEAR_SITUATION, label: 'Collapse Within 30 Hours', namespace: 'situation', engine: true, description: 'Set by the engine on a creature\'s Move context while fewer than 30 clock hours remain before the floor collapses.' },
  // Set only by the button of a kill trigger's `check` offer, so a row can tell that check from an ordinary one
  { id: AFTER_KILL_SITUATION, label: 'After Kill', namespace: 'situation' },
  { id: 'situation.night', label: 'At Night', namespace: 'situation' },
  { id: 'situation.day', label: 'In Daylight', namespace: 'situation' },
  { id: 'situation.natural_environment', label: 'In a Natural Environment', namespace: 'situation' },
  { id: 'situation.outdoors', label: 'Outdoors', namespace: 'situation' },
  { id: 'situation.surprise_round', label: 'Surprise Round', namespace: 'situation' },
  { id: 'situation.in_combat', label: 'In Combat', namespace: 'situation', engine: true },
  { id: 'situation.disadvantaged', label: 'Disadvantaged', namespace: 'situation', engine: true },
  { id: 'situation.critical_hit', label: 'Critical Hit', namespace: 'situation', engine: true },
  { id: 'situation.damage_effect', label: 'Damage Effect Used', namespace: 'situation', engine: true },
  {
    id: 'situation.specialty', label: 'Your Specialty', namespace: 'situation', engine: true,
    description: "Set by the engine when the item being made, or the target, carries the rolling skill's chosen specialty."
  },
  {
    id: 'situation.amazing_success', label: 'Amazing Success (this target)', namespace: 'situation', engine: true,
    description: "Set by the engine for a target the attack beat by 10 or more. Not set on a Natural 20; a Critical Hit supersedes it. For 'Amazing Success or better' use any of this and Critical Hit."
  },
  {
    id: 'situation.evade_major_fail', label: 'Evade Major Fail (this target)', namespace: 'situation', engine: true,
    description: 'Set by the engine at apply for a target whose Evade against this attack failed by 10 or more, or was a Natural 1 (core p. 80). For damage and forced-movement rows; a to-hit or check row never sees it.'
  },
  {
    id: 'situation.evade_critical_fail', label: 'Evade Critical Fail (this target)', namespace: 'situation', engine: true,
    description: 'Set by the engine at apply for a target whose Evade against this attack was a Natural 1 (core p. 80). For damage and forced-movement rows; a to-hit or check row never sees it.'
  },
  { id: 'situation.after_full_meal', label: 'After a Full Meal', namespace: 'situation' },
  { id: 'situation.accused_new_way', label: 'Accusation Not Used Before', namespace: 'situation', description: 'Ticked on an Evade roll when the wearer has made an accusation they have not made against an attacker before. The GM judges what is new.' },
  { id: 'situation.fine_detail', label: 'Reading Fine Detail', namespace: 'situation', description: 'Ticked when the check is to read or pick out fine details. The GM judges which checks are.' },
  { id: 'situation.no_talking', label: 'No Talking Needed', namespace: 'situation' },
  { id: 'situation.first_impression', label: 'First Impression in a Settlement', namespace: 'situation', description: 'Ticked on the first Charisma check made after arriving in a settlement for the first time.' },
  { id: 'situation.unwashed_company', label: 'Smelly or Dirty Company', namespace: 'situation', description: 'Ticked when the other party is smelly or dirty. The GM judges who is.' },
  { id: STOCK_SITUATIONS.higherGround, label: 'From Higher Ground', namespace: 'situation', flags: ['universal'], rows: stockRows(STOCK_SITUATIONS.higherGround, 'advantage') },
  ...STOCK_SITUATION_ENTRIES,
  { id: TRAVEL_SITUATIONS.fast, label: 'Travelling at a Fast Pace', namespace: 'situation', engine: true, description: 'Set by the engine on every roll while the party\'s travel pace is Fast.' },
  { id: TRAVEL_SITUATIONS.slow, label: 'Travelling at a Slow Pace', namespace: 'situation', engine: true, description: 'Set by the engine on every roll while the party\'s travel pace is Slow.' },
  {
    id: TRAVEL_SITUATIONS.watch, label: 'Noticing Danger or Navigating on the Move', namespace: 'situation', flags: ['universal'],
    description: 'A Perception or Survival roll to notice danger or find the way while the party travels: Disadvantage at a Fast pace, Advantage at a Slow one. The Game Master judges what the roll is for.',
    rows: { checkModifiers: [travelWatchRow(TRAVEL_SITUATIONS.fast, 'disadvantage'), travelWatchRow(TRAVEL_SITUATIONS.slow, 'advantage')] }
  },
  { id: 'situation.trap_scan', label: 'Trap Scan', namespace: 'situation', description: 'Ticked when Detect Trap scans a whole room or area, or the crawler is moving (p. 189).' },
  { id: 'situation.no_lockpicks', label: 'No Lockpicks', namespace: 'situation', description: 'Ticked when a lock is picked without proper tools (p. 195).' },
  { id: 'situation.hostile', label: 'Hostile Situation', namespace: 'situation' },
  { id: 'situation.earth_involved', label: 'Earth Involved', namespace: 'situation' },
  { id: 'situation.physically_menacing', label: 'Physically Menacing', namespace: 'situation' },
  { id: 'situation.observing_far', label: 'Observing Something Far Away', namespace: 'situation' },
  { id: 'situation.fine_manipulation', label: 'Fine Manipulation or Motor Coordination', namespace: 'situation' },
  { id: 'situation.hunger_thirst', label: 'Resisting Hunger or Thirst', namespace: 'situation' },

  // --- Creature types ---
  { id: 'creature.animal', label: 'Animal', namespace: 'creature', description: 'An animal race, polymorph or buff. Animal crawlers who hold a race without this tag cannot use their animal skills (skillGroup.animal).' },
  { id: 'creature.dog', label: 'Dog', namespace: 'creature' },
  { id: 'creature.beast', label: 'Beast', namespace: 'creature' },
  { id: 'creature.feline', label: 'Feline', namespace: 'creature' },
  { id: 'creature.elf', label: 'Elf', namespace: 'creature' },
  { id: 'creature.fairy', label: 'Fairy', namespace: 'creature' },
  { id: 'creature.dwarf', label: 'Dwarf', namespace: 'creature' },
  { id: 'creature.rat_kin', label: 'Rat-Kin', namespace: 'creature' },
  { id: 'creature.troll', label: 'Troll', namespace: 'creature' },
  { id: 'creature.undead', label: 'Undead', namespace: 'creature' },
  { id: 'creature.elemental', label: 'Elemental', namespace: 'creature' },
  { id: 'creature.humanoid', label: 'Humanoid', namespace: 'creature' },
  { id: 'creature.orc', label: 'Orc', namespace: 'creature' },
  { id: 'creature.avian', label: 'Avian', namespace: 'creature' },
  { id: 'creature.goblin', label: 'Goblin', namespace: 'creature' },
  { id: 'creature.reptile', label: 'Reptile', namespace: 'creature' },
  { id: 'creature.ooze', label: 'Ooze', namespace: 'creature' },
  { id: 'creature.aberration', label: 'Aberration', namespace: 'creature' },
  { id: 'creature.construct', label: 'Construct', namespace: 'creature' },
  { id: 'creature.shapeshifter', label: 'Shapeshifter', namespace: 'creature' },
  { id: 'creature.monstrous', label: 'Monstrous', namespace: 'creature' },
  { id: 'creature.insectoid', label: 'Insectoid', namespace: 'creature' },
  { id: 'creature.mimic', label: 'Mimic', namespace: 'creature' },
  { id: 'creature.swarm', label: 'Swarm', namespace: 'creature' },
  { id: 'creature.male', label: 'Male', namespace: 'creature' },
  { id: 'creature.female', label: 'Female', namespace: 'creature' },
  { id: 'creature.nonbinary', label: 'Non-binary', namespace: 'creature' },
  { id: 'creature.sex_other', label: 'Other', namespace: 'creature' },

  // --- Combat Technique Targets ---
  { id: 'technique.wrestling', label: 'Wrestling Technique', namespace: 'technique', references: 'id.skill.dccskl0000000015' },
  { id: 'technique.pugilism', label: 'Pugilism Technique', namespace: 'technique', references: 'id.skill.pugilism' },
  { id: 'technique.headbutt', label: 'Headbutt Technique', namespace: 'technique', references: 'id.skill.dccskl0000000012' },
  { id: 'technique.foot_soldier', label: 'Foot Soldier Technique', namespace: 'technique', references: 'id.skill.foot-soldier' },

  // --- Engine Rule Overrides ---
  { id: 'rule.no-damage-effects', label: 'Cannot Take Damage Effects', namespace: 'rule', flags: ['no-damage-effects'] },
  { id: 'rule.unseen', label: 'Unseen', namespace: 'rule', flags: ['unseen'], price: debuffPrice(0) },
  { id: 'rule.no-actions', label: 'Cannot Take Actions', namespace: 'rule', flags: ['no-actions'], description: 'The bearer cannot take Actions; an Action asks a Rule Break first.', price: debuffPrice(6) },
  { id: 'rule.forfeit-action', label: 'Forfeits the Next Action', namespace: 'rule', flags: ['forfeits-action'], description: 'The bearer loses the next Action; a slot is recorded and the debuff ends. Acting first asks a Rule Break.', price: debuffPrice(3) },
  { id: 'rule.no-step', label: 'Cannot Take the Step', namespace: 'rule', flags: ['no-step'], description: 'The bearer cannot take the free Step with an Action; the movement ruler shows it and the over-budget warning names the cause.', price: debuffPrice(2) },
  { id: 'rule.no-move', label: 'Cannot Take Move Actions', namespace: 'rule', flags: ['no-move'], description: 'The bearer cannot take Move Actions; a Move asks a Rule Break first.', price: debuffPrice(3) },
  { id: 'rule.dying-move', label: 'Moves While Dying', namespace: 'rule', flags: ['dying-move'], description: 'While its bearer is Dying, a Move Action asks no Rule Break (every other Action still does).' },
  { id: 'rule.no-magic-base', label: 'Never a Magic Item Base', namespace: 'rule', flags: ['no-magic-base'], description: 'The magic item generator never starts from this item. For an item that is already special in words alone, with no bonus row to show it.' },
  { id: 'rule.no-cast', label: 'Cannot Cast Spells', namespace: 'rule', flags: ['no-cast'], description: 'The bearer cannot cast Spells; a cast asks a Rule Break first.', price: debuffPrice(3) },
  { id: 'rule.no-interrupt', label: 'Cannot Take Interrupt Actions', namespace: 'rule', flags: ['no-interrupt'], description: 'The bearer cannot take Interrupt Actions; an Evade or an interrupt Skill or Spell asks a Rule Break first.', price: debuffPrice(3) },
  { id: 'rule.attack-and-move-only', label: 'Only Attack and Move Actions', namespace: 'rule', flags: ['only-attack-move'], description: 'The bearer may only take Attack and Move Actions; any other Action asks a Rule Break first.', price: debuffPrice(2) },
  { id: 'rule.no-healing', label: 'Cannot Be Healed', namespace: 'rule', flags: ['no-healing'], description: 'The bearer cannot be healed; a heal asks a Rule Break first.', price: debuffPrice(3) },
  { id: 'rule.requires-weapon', label: 'Requires Equipped Weapon', namespace: 'rule', flags: ['requires-weapon'] },
  { id: 'rule.imbalance-proof', label: 'Unaffected by AI Imbalance', namespace: 'rule', flags: ['imbalance-proof'], description: 'House rule: the System AI\'s imbalance dial adds no Floor bonus to this mob; it counts the real Floor.' },
  { id: 'rule.worn', label: 'Worn, Not Held', namespace: 'rule', flags: ['worn'], description: 'Worn on the hands, not held in them: it takes no hand, so a weapon and a shield can be held over it.' },
  { id: 'rule.no-standalone-attack', label: 'No Standalone Attack', namespace: 'rule', flags: ['no-standalone-attack'] },
  { id: 'action.mind_control', label: 'Mind Control', namespace: 'action', description: 'Descriptive: the GM adjudicates control of the target.', descriptive: true },
  { id: 'rule.mind-control-effect', label: 'Mind Control Effect', namespace: 'rule', flags: ['mind-control'], description: 'A spell that takes control of its target. A bearer immune to mind control (a Clear Head buff) is not affected by it; the GM adjudicates the control itself.', price: debuffPrice(6) },
  { id: 'rule.area-each', label: 'Judged Against Each Creature', namespace: 'rule', flags: ['area-each'], description: "An Area Attack whose one roll is compared with every creature's own Evade, whatever the world's Area Attack targeting setting." },
  { id: 'rule.immovable', label: 'Cannot Be Forcibly Moved', namespace: 'rule', flags: ['immovable'], description: 'The bearer cannot be pushed, pulled or slid (core p. 95: Rooted in Place). A forced-movement line on a damage card says so for it, and its Move button asks a Rule Break.', price: itemPrice({ tier: 'moderate' }) },
  { id: 'rule.no-evade-fail-extras', label: 'No Extra Evade-Fail Damage', namespace: 'rule', flags: ['no-evade-fail-extras'], description: 'A Major Fail or a Natural 1 on its Evade adds no Floor bonus and no doubling to the damage it takes.' },
  { id: 'rule.temp-health-bars', label: 'Special Rule Flag: Temporary Health Bars', namespace: 'rule' },
  { id: 'rule.emits-light', label: 'Emits Light', namespace: 'rule', flags: ['emits-light'], price: itemPrice({ tier: 'minor' }) },
  { id: 'perk.causes_darkness', label: 'Causes Darkness', namespace: 'perk', description: 'Descriptive: the GM adjudicates the darkness it causes.', descriptive: true, price: itemPrice({ tier: 'minor' }) },
  { id: 'perk.depletes_on_empty', label: 'Depletes When Empty', namespace: 'perk', description: 'Descriptive: the GM adjudicates what happens when the item runs empty.', descriptive: true },
  { id: 'rule.hazard', label: 'Terrain Hazard', namespace: 'rule', flags: ['zone'] },
  { id: 'action.barrier', label: 'Barrier / Obstacle', namespace: 'action', description: 'Descriptive: the GM adjudicates the barrier or obstacle.', descriptive: true },
  { id: 'action.flight', label: 'Flight / Levitation', namespace: 'action', descriptive: true, description: 'Descriptive: the creature or effect flies or levitates. Movement comes from the Fly speed; the tag is a label for filters.' },
  { id: 'perk.climb', label: 'Climbing / Vertical Surface Movement', namespace: 'perk', descriptive: true, description: 'Descriptive: the creature or effect climbs vertical surfaces. Movement comes from the Climb speed; the tag is a label for filters.', price: itemPrice({ tier: 'major' }) },
  { id: 'rule.lifesteal', label: 'Life Steal (Heals Caster on Damage)', namespace: 'rule', price: itemPrice({ level: 0 }) },
  { id: 'action.latch', label: 'Latch onto Target to Move When Target Moves', namespace: 'action', description: 'Descriptive: the GM adjudicates latching on and moving with the target.', descriptive: true },
  { id: 'action.extra_attack', label: 'Grants Free Extra Attack', namespace: 'action', flags: ['extra-attack'], description: 'On a reached Rank Upgrade of a skill, the attack card offers one free extra Attack with Disadvantage per tier that carries it, costing no Action. On the skill itself it is descriptive.' },
  { id: 'rule.scatter', label: 'Scatters on a Fail', namespace: 'rule', flags: ['scatter'], description: 'A failed Check or Attack with it lands off target: the card gives a 1d8 direction (core p. 200, Figure 3) and the feet the roll missed by as the distance.' },
  { id: 'rule.scatter-aimed', label: 'Chooses the Scatter Direction', namespace: 'rule', flags: ['scatter-aimed'], description: 'On a reached Rank Upgrade of a scattering skill: you choose the direction of a miss instead of rolling the die.' },
  { id: 'rule.reload', label: 'Needs a Reload After a Major Fail', namespace: 'rule', flags: ['reload'], description: 'After a Major Fail or worse with it, the weapon needs one Action to reload; attacking before that asks a Rule Break (core pp. 181-182).' },
  { id: 'rule.endless-ammunition', label: 'Takes No Ammunition', namespace: 'rule', flags: ['endless-ammunition'], description: 'On a weapon or the Skill it is used with: an Attack asks for, spends and prints no ammunition, whatever the Skill takes (Toolkit p. 46: it does not require bullets).', price: itemPrice({ tier: 'minor' }) },
  { id: 'rule.endless-basic-ammunition', label: 'Never Runs Out of Basic Ammunition', namespace: 'rule', flags: ['endless-basic-ammunition'], description: 'On a weapon or the Skill it is used with: an Attack with basic ammunition needs and spends no stack (core p. 635). A stack with rows (special ammunition) can still be picked and is spent; a stack with none is never offered.', price: itemPrice({ tier: 'minor' }) },
  { id: 'ammo.arrow', label: 'Arrows', namespace: 'ammo', description: 'Ammunition for a Bow. A weapon names the ammunition it takes by a tag query; each Attack spends units from an owned stack that matches (core pp. 181-182).' },
  { id: 'ammo.bolt', label: 'Bolts', namespace: 'ammo', description: 'Ammunition for a Crossbow. A weapon names the ammunition it takes by a tag query; each Attack spends units from an owned stack that matches (core pp. 181-182).' },
  { id: 'ammo.bullet', label: 'Bullets', namespace: 'ammo', description: 'Ammunition for a Handgun. A weapon names the ammunition it takes by a tag query; each Attack spends units from an owned stack that matches (core pp. 181-182).' },
  { id: 'ammo.shell', label: 'Shells', namespace: 'ammo', description: 'Ammunition for a Shotgun. A weapon names the ammunition it takes by a tag query; each Attack spends units from an owned stack that matches (core pp. 181-182).' },
  { id: 'action.disadvantage', label: 'Imposes Disadvantage', namespace: 'action', description: 'Descriptive: the GM applies the disadvantage it imposes.', descriptive: true },
  {
    id: 'rule.aiming-offset', label: 'Aiming Offset (ticked Aiming: Disadvantage, adds rank to hit and 1d4 damage per tier)', namespace: 'rule',
    rows: {
      attackModifiers: [
        { kind: 'bonus', label: 'Aiming', value: 1, scaleBy: { source: 'rank' }, condition: AIMING_CONDITION },
        { kind: 'advantage', label: 'Aiming', advantage: 'disadvantage', condition: AIMING_CONDITION }
      ],
      damageModifiers: [
        { mode: 'add', label: 'Aiming', dice: '1d4', minRank: 1, condition: AIMING_CONDITION },
        { mode: 'add', label: 'Aiming (Rank 5)', dice: '1d4', minRank: 5, condition: AIMING_CONDITION },
        { mode: 'add', label: 'Aiming (Rank 10)', dice: '1d4', minRank: 10, condition: AIMING_CONDITION },
        { mode: 'add', label: 'Aiming (Rank 15)', dice: '1d4', minRank: 15, condition: AIMING_CONDITION }
      ]
    }
  },
  {
    id: 'rule.double-tap', label: 'Double Tap (offers the Double Tap maneuver on an Attack; an Amazing Success or better marks the Skill)', namespace: 'rule',
    rows: { attackModifiers: [{ kind: 'declare', label: 'Double Tap', option: 'amazing', condition: { all: ['situation.double_tap'] } }] }
  },
  // Carried by a class; `rule.aiming-offset-ice` reads it, so it is a core tag and not one of the bundled book tags.
  { id: 'perk.cog.aiming_for_ice_spells', label: 'Aiming for Ice Spells', namespace: 'perk', description: '', descriptive: true },
  {
    id: 'rule.aiming-offset-ice', label: 'Aiming Offset for Ice Spells (single-target Ice Spells of a caster who has the perk)', namespace: 'rule',
    rows: {
      attackModifiers: [
        { kind: 'bonus', label: 'Aiming (Ice)', value: 1, scaleBy: { source: 'rank' }, condition: AIMING_ICE_CONDITION },
        { kind: 'advantage', label: 'Aiming (Ice)', advantage: 'disadvantage', condition: AIMING_ICE_CONDITION }
      ],
      damageModifiers: [
        { mode: 'add', label: 'Aiming (Ice)', dice: '1d4', minRank: 1, condition: AIMING_ICE_CONDITION },
        { mode: 'add', label: 'Aiming (Ice, Rank 5)', dice: '1d4', minRank: 5, condition: AIMING_ICE_CONDITION },
        { mode: 'add', label: 'Aiming (Ice, Rank 10)', dice: '1d4', minRank: 10, condition: AIMING_ICE_CONDITION },
        { mode: 'add', label: 'Aiming (Ice, Rank 15)', dice: '1d4', minRank: 15, condition: AIMING_ICE_CONDITION }
      ]
    }
  },
  { id: 'rule.grind-map-neighborhood', label: 'Neighborhood Map (+1 grinding hour)', namespace: 'rule' },
  { id: 'rule.grind-map-borough', label: 'Borough Map (+2 grinding hours)', namespace: 'rule' },
  { id: 'rule.grind-map-city', label: 'City Boss Map (a Silver box per grinding session; homebrew)', namespace: 'rule' },
  { id: 'rule.map-country', label: 'Country Boss Map (homebrew)', namespace: 'rule', description: 'A map of every magical item on the floor, awarded by a Country boss (BOSS_MAPS reads this tag); the GM reads it out.' },
  { id: 'perk.offset_disadvantage', label: 'Offsets Disadvantage on Attacks', namespace: 'perk', description: 'Descriptive: the GM offsets disadvantage on attacks.', descriptive: true, price: itemPrice({ tier: 'moderate' }) },
  { id: 'rule.anti-piercing', label: 'Anti-Piercing Armor', namespace: 'rule', flags: ['anti-piercing'], price: itemPrice({ level: ANTI_PIERCING_LEVEL }) },
  { id: 'rule.works-in-zero-zone', label: 'Works in Zero Zone', namespace: 'rule', flags: ['works-in-zero-zone'], price: itemPrice({ tier: 'minor' }) },
  { id: 'rule.mount',label: 'Mount / Rideable Companion', namespace: 'rule', flags: ['mount'] },
  { id: 'rule.trample', label: 'Trample', namespace: 'rule', flags: ['trample'] },
  { id: 'action.pet_skill', label: 'Pet Signature Skill', namespace: 'action', description: 'Descriptive: marks a pet signature skill; the GM adjudicates it.', descriptive: true },
  { id: 'action.taunt', label: 'Taunt', namespace: 'action', description: 'Draws enemy attacks toward the bearer (the redirect itself is the interrupt row on the skill).', descriptive: true },
  { id: 'rule.no-redirect', label: 'Cannot Be Redirected or Intercepted', namespace: 'rule', flags: ['no-redirect'] },
  { id: 'rule.evade-area-full', label: 'Evade Area Full Damage Avoidance', namespace: 'rule', rows: { defenseModifiers: [{ kind: 'evadeOutcome', option: 'full', label: 'Full area evasion' }] } },

  // --- Mob & Boss Hierarchy ---
  { id: 'mob.boss', label: 'Boss', namespace: 'mob' },
  { id: 'mob.unique', label: 'Unique Boss', namespace: 'mob' },
  { id: 'mob.summoned', label: 'Summoned Mob', namespace: 'mob', flags: ['uncounted-ally'] },
  { id: 'mob.stream', label: 'Mob Stream arrival', namespace: 'mob', flags: ['no-reward'], description: 'House rule: a mob the System AI sent in as a Mob Stream. It gives no experience and drops no loot.' },
  { id: 'mob.generator', label: 'Generator', namespace: 'mob', description: 'A mob that spawns other mobs by its triggers (system.generator): a Ghoul Generator, a nest. Disarmed or destroyed like a trap.' },
  { id: 'mob.minion', label: 'Minion', namespace: 'mob', description: "A minion: under another creature's command. On a buff, the buff's caster is its controller." },
  { id: 'mob.tier.neighborhood', label: 'Neighborhood Boss', namespace: 'mob' },
  { id: 'mob.tier.borough', label: 'Borough Boss', namespace: 'mob' },
  { id: 'mob.tier.city', label: 'City Boss', namespace: 'mob' },
  { id: 'mob.tier.province', label: 'Province Boss', namespace: 'mob' },
  { id: 'mob.tier.country', label: 'Country Boss', namespace: 'mob' },
  { id: 'mob.tier.floor', label: 'Floor Boss', namespace: 'mob' },
  { id: 'mob.tier.dungeon', label: 'Dungeon Boss', namespace: 'mob' },

  // --- Marks (derived from the trophies and the Top Ten place) ---
  { id: MARK_TAGS.playerKiller, label: 'Player Killer', namespace: 'mark', description: 'Derived: the bearer has killed a crawler and carries a skull (core p. 87).' },
  { id: MARK_TAGS.championKiller, label: 'Champion Killer', namespace: 'mark', description: 'Derived: one of the bearer\'s skulls is for a crawler on the Top Ten, drawn gold (core p. 18).' },
  { id: MARK_TAGS.bossSlayer, label: 'Boss Slayer', namespace: 'mark', description: 'Derived: the bearer holds at least one boss star (core p. 18).' },
  { id: MARK_TAGS.topTen, label: 'Top Ten', namespace: 'mark', description: 'Derived: the bearer holds a place on the Top Ten (core p. 282).' },

  // --- Condition Triggers ---
  { id: 'trigger.crit', label: 'Critical Hit Trigger', namespace: 'trigger' },
  { id: 'trigger.fumble', label: 'Fumble Trigger', namespace: 'trigger' },
  { id: 'trigger.on_hit', label: 'On-Hit Debuff Trigger', namespace: 'trigger' },
  { id: 'trigger.on_slot_loss', label: 'On Health Bar Slot Loss Trigger', namespace: 'trigger' },
  { id: 'trigger.on_attack', label: 'When Attacked', namespace: 'trigger' },
  { id: 'trigger.on_damage', label: 'When Hit / Damaged', namespace: 'trigger' },
  { id: 'trigger.on_foe_leave_reach', label: 'When Foe Leaves Reach', namespace: 'trigger' },
  { id: 'trigger.on_foe_enter_reach', label: 'When Foe Enters Reach', namespace: 'trigger' },
  { id: 'trigger.on_ally_hit', label: 'When Ally Hit', namespace: 'trigger' },
  { id: 'trigger.on_ally_attack', label: 'When Ally Targeted', namespace: 'trigger' },
  { id: 'trigger.on_ally_check', label: 'Ally Check', namespace: 'trigger' },
  { id: 'trigger.before_ally_action', label: 'Before Ally Acts', namespace: 'trigger' },
  { id: 'trigger.before_ally_check', label: 'Before Ally Check', namespace: 'trigger', description: 'Offered in an ally\'s pre-roll dialog outside combat (Help).' },

  // --- Bard patronage (core rulebook pp. 145-146, 315) ---
  { id: PATRON_TAGS.eligible, label: 'Patron Eligible', namespace: 'access', engine: true, description: 'May acquire a Bard patron (pp. 145, 315).' },
  { id: PATRON_TAGS.required, label: 'Patron Required', namespace: 'rule', engine: true, description: 'Must have a Bard patron, chosen from the GM\'s offer when the class is taken (pp. 146, 315).' },
  ...PATRON_ACCESS_TAGS.map((id) => ({ id, ...PATRON_ACCESS_DEFINITIONS[id], namespace: 'access', engine: true })),

  // --- Interrupt Effects (what an interrupt does to the attack that triggered it) ---
  { id: 'interrupt.redirect_attack', label: 'Redirect Attack to Self', namespace: 'interrupt' },
  { id: 'interrupt.intercept_hit', label: 'Take Hit for Ally', namespace: 'interrupt' },
  { id: 'interrupt.not_vs_area', label: 'Not Usable vs Area Attacks', namespace: 'interrupt' }
];

// Derived per actor from its equipped weapons (utils/gear/wielding-tags); one per weapon type, read as self.wielding.<weapon tag>
COG_TAGS.push(...COG_TAGS.filter(t => t.namespace === 'weapon').map(t => ({
  id: wieldingTag(t.id), label: `Wielding: ${t.label}`, namespace: 'wielding',
  description: `Derived on an actor with a ${t.label} weapon equipped. A Skill row can name it as self.${wieldingTag(t.id)} to count only while that weapon is in hand.`
})));
