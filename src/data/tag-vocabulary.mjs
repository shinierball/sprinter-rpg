import { COG_ROLL_OUTCOMES, NATURAL_ONE, NATURAL_TWENTY } from '../documents/session/roll-outcomes.mjs';
import { firstScalar } from '../utils/first-scalar.mjs';

/**
 * Tag vocabulary: namespaces, engine situation and outcome ids, the role-prefix helpers (`self.`, `attacker.`,
 * `subject.`) and the fixed slug-to-tag maps (stat, archetype, element, weapon group). A leaf module: it reads no
 * document and no registry, so the tag catalog, the schema models and build scripts can import it in any order.
 * Definition lookups (`getTagDefinition`, custom tags) live in `tag-definitions.mjs`; the tags a live document
 * carries come from `documents/active-tags.mjs`.
 */

/** An item's Critical Fail / Critical Hit range tags: `natural.fail.<n>` (faces 1..n fail), `natural.hit.<n>` (faces n..20 hit). */
export const NATURAL_TAG_PREFIX = 'natural.';
export const NATURAL_SIDES = Object.freeze({ fail: 'fail', hit: 'hit' });
/** The first and last face a `natural.<side>.<n>` tag may name (a Natural 20 always hits, a Natural 1 always fails). */
export const NATURAL_FAIL_FACES = Object.freeze({ min: NATURAL_ONE, max: NATURAL_TWENTY - 1 });
export const NATURAL_HIT_FACES = Object.freeze({ min: NATURAL_ONE + 1, max: NATURAL_TWENTY });
/** The id of the range tag for a side and face. */
export function naturalTag(side, face) {
  return `${NATURAL_TAG_PREFIX}${side}.${face}`;
}

/** The descriptive tag of an item that flies within a limit: a Move row that flies adds nothing to what the tag is worth. */
export const FLIGHT_LIMITED_TAG = 'perk.flight_limited';

/** The prefix of a container tag: a gear or loot item carrying any tag that starts with it holds other items (12.36). */
export const CONTAINER_TAG_PREFIX = 'container.';

export const TAG_NAMESPACES = {
  kind:         { label: 'Kind', description: 'Core item or document classification' },
  action:       { label: 'Action Type', description: 'Action classification for skills and spells' },
  element:      { label: 'Damage / Element', description: 'Damage and energy types' },
  shape:        { label: 'Area / Delivery', description: 'Targeting shape or delivery mode' },
  delivery:     { label: 'Delivery Mode', description: 'Targeting and delivery mechanism (placed, aura, self, target)' },
  duration:     { label: 'Duration Type', description: 'Duration type (instant, rounds, minutes, hours, combat, permanent)' },
  target:       { label: 'Target Filter', description: 'Target filtering (allies, enemies, all, self)' },
  stat:         { label: 'Governing Stat', description: 'Core crawler attribute' },
  archetype:    { label: 'Class Archetype', description: 'Base class archetype from rulebook' },
  favored:      { label: 'Favored Archetype', description: 'Favored class archetype for spells', references: 'archetype' },
  weapon:       { label: 'Weapon Type', description: 'Specific weapon family' },
  weaponClass:  { label: 'Weapon Category', description: 'Melee, ranged, natural, unarmed' },
  weaponGroup:  { label: 'Weapon Group', description: 'Weapon group category (power, edge, bashing, reach, ranged, hand to hand, utility, exotic)' },
  weaponProp:   { label: 'Weapon Property', description: 'Weapon handling properties (two-handed, reach, etc.)' },
  wield:        { label: 'Wielding', description: 'Weapon wielding mode (one_handed, two_handed)' },
  wielding:     { label: 'Wielded Weapon', description: 'A weapon of this type is equipped (wielding.<weapon tag>); derived from the actor\'s equipped weapons, read as self.wielding.<weapon tag>' },
  ammo:         { label: 'Ammunition', description: 'Ammunition kinds a weapon spends from an owned stack (arrow, bolt, bullet, shell)' },
  skillGroup:   { label: 'Skill Discipline', description: 'Discipline grouping for skills' },
  technique:    { label: 'Combat Technique Target', description: 'Skill targeted by combat techniques' },
  contest:      { label: 'Contest / Opposed Check', description: 'Contested check against target stat or skill' },
  rule:         { label: 'Special Rule Flag', description: 'Engine mechanics and overrides: every tag here carries flags or rows, or a named engine rule reads it' },
  perk:         { label: 'Perk', description: 'A race, class or benefit perk the engine cannot run: a label with its text, no rows or flags; the GM adjudicates it' },
  resource:     { label: 'Resource Type', description: 'Character resource pools (mana, health bars, temporary bars)' },
  natural:      { label: 'Natural Range', description: 'Critical Fail and Critical Hit ranges of an item\'s own rolls (natural.fail.<n>, natural.hit.<n>)' },
  interrupt:    { label: 'Interrupt Effect', description: 'What an interrupt does to the attack that triggered it' },
  trigger:      { label: 'Condition Trigger', description: 'Triggers on critical hit, fumble, or combat condition' },
  condition:    { label: 'Status Condition / Debuff', description: 'Condition and status effect classification' },
  injury:       { label: 'Injury Severity', description: 'Marks a debuff as an injury and its severity (minor, major, long_term); what Mend Injury removes' },
  heritage:     { label: 'Race Heritage', description: 'Where a race comes from (earth, alien, pet); derived from the race, never stored on an item' },
  race:         { label: 'Race Marker', description: 'Marks a race item (race.form: a transformation form, not a race a crawler chooses) or a Skill only a race grants (race.perk)' },
  companion:    { label: 'Companion Type', description: 'Companion and asset classification (pet, vehicle, mount)' },
  species:      { label: 'Species (Origin)', description: 'A crawler\'s origin at induction (human, animal); not a race', partyTag: true },
  mob:          { label: 'Mob & Boss Classification', description: 'Mob encounter flags and boss hierarchy', partyTag: true },
  role:         { label: 'Crew / Handler Role', description: 'Crew stations and handler roles (pilot, rider, passenger, gunner, handler)' },
  space:        { label: 'Space Classification', description: 'Personal space, safe room, bunker, and apartment types' },
  scene:        { label: 'Scene Marker', description: 'Marks a scene (Scene Config), never an item: scene.safe_room is where crawlers open loot boxes without a Rule Break' },
  upgrade:      { label: 'Space Upgrade Module', description: 'Personal space amenities, modules, and facilities' },
  id:           { label: 'Identity Tag', description: 'Stable unique item identity: id.<type>.<slug>' },
  school:       { label: 'Spell School', description: 'A spell\'s school or theme (illusion, healing, mind control); descriptive, the engine never reads it' },
  access:       { label: 'Access', description: 'Access to a club, guild or facility' },
  worship:      { label: 'Worship', description: 'Worship state and worship gifts (derived from a deity bond, or carried by boons and smites)' },
  worships:     { label: 'Worships', description: 'Worships the deity with this identifier (derived from a bond, or authored on a mob or NPC)' },
  blessed:      { label: 'Blessed By', description: 'Gear blessed by the deity with this identifier' },
  outcome:      { label: 'Roll Outcome', description: 'The degree of a d20 check against its Difficulty (near_miss, failure, success...); card condition tags only, never carried by items' },
  check:        { label: 'Check Type', description: 'What kind of roll is being made (skill, stat, evade, advancement, resist)' },
  situation:    { label: 'Situation', description: 'Circumstance the engine cannot observe; offered as a roll-dialog toggle when a row on the actor references it' },
  creature:     { label: 'Creature Type', description: 'Creature kind of a crawler or mob (dog, beast, elf), matched against attackers and targets', partyTag: true, identity: true },
  self:         { label: 'Self Tag', description: 'A tag on the row owner itself: self.<any registered tag> (self.condition.fatigued)' },
  attacker:     { label: 'Attacker Tag', description: 'A tag on the attacker in a damage or defense condition: attacker.<any registered tag> (attacker.creature.dog)' },
  subject:      { label: 'Other Party Tag', description: 'A tag on the party the owner acts on (target of a check, attack or damage, or the creature a kill trigger killed): subject.<any registered tag> (subject.creature.elf), filled from the targeted token or a roll-dialog toggle' },
  set:          { label: 'Gear Set', description: 'The gear set a piece belongs to, and (derived) how many pieces a wearer has on' },
  mark:         { label: 'Mark', description: 'A mark on a crawler\'s record: skull, boss star, Top Ten place (derived)' },
  faction:      { label: 'Faction', description: 'A group that is not a Race, on a Mob or NPC (descriptive)' },
  neighborhood: { label: 'Neighborhood', description: 'Where a Mob, an NPC or a Scene belongs.' },
  quest:        { label: 'Quest', description: 'A Quest a Mob, an NPC or a Scene takes part in.' },
  sense:        { label: 'Sense', description: 'Senses such as darkvision or water breathing (descriptive or derived)' },
  use:          { label: 'Row Use', description: 'A per-roll toggle that spends a limited roll row (use.<row key>, once per floor); set by the roll dialog, never carried by items' },
  usage:        { label: 'Item Usage', description: 'How an item is used up: reusable, rechargeable or consumable (read by the use gate)' },
  material:     { label: 'Crafting Material', description: 'Crafting reagents on loot (material.crafting, material.misc_junk); what a used-up consumable leaves behind carries them' },
  crafting:     { label: 'Crafting', description: 'Crafting tables and what a craft is doing: crafting.table.<type> on a table, crafting.attachment.<id> on an attachment, crafting.mode.* in a check\'s context, crafting.coupon.table on a table coupon' },
  vehicle:      { label: 'Vehicle', description: 'Vehicle rules: vehicle.skill.driving / vehicle.skill.chopper on the skills that drive, vehicle.kind.<id> derived on a vehicle, vehicle.upgrade.<id> on gear installed on one, vehicle.check.<id> and vehicle.explosion in a roll\'s context' },
  pet:          { label: 'Pet', description: 'Pet and mount rules: pet.skill.riding on the skill that rides, pet.skill.handling on the skill that tames, rule.extra-pet on a benefit that allows one more pet, pet.check.<kind> in the context of a pet check, pet.attitude.<id> and pet.origin.<id> derived on a pet, pet.role.<id> and pet.ability.<id> on the buffs that give a pet its role and special abilities' },
  trap:         { label: 'Trap', description: 'Traps and hidden things on the map: trap.kind.<id> (what sort of trap), trap.concealment.<id> (how well it is hidden: also used by hidden doors and caches), trap.magical (Detect Trap needs Rank 5 to find it)' },
  lock:         { label: 'Lock', description: 'Locks on doors and caches: lock.tier.<id> (how hard to pick) and lock.state.<id> (locked, picked, broken)' },
  lootbox:      { label: 'Loot Box Kind', description: 'What a loot box is beside its tier; stored on reward rows and boxes, never carried as an item tag' },
  container:    { label: 'Container', description: 'What an item that holds other items is; any tag in it makes a gear or loot item a container' },
  item:         { label: 'Item State', description: 'The state of an item: item.broken (repairable) or item.destroyed (permanent)' },
  custom:       { label: 'Custom User Tag', description: 'User-created tags' }
};

/**
 * A namespace flagged `identity: true` holds tags that say what an actor IS (`creature.*`). The owner of an actor may
 * edit those on its live sheet; every other `system.tags` edit is GM-only. A module sets the flag when it registers
 * its namespace (`contentRegistry.registerTagNamespace(key, { label, description, identity: true })`).
 * @param {string} namespace
 * @returns {boolean}
 */
export function isIdentityNamespace(namespace) {
  return TAG_NAMESPACES[namespace]?.identity === true;
}

/**
 * True when the tag sits in a party namespace (`creature.*`, `mob.*`, `species.*`): it describes a creature, and a roll only
 * ever carries a creature's tags under a role prefix (`subject.`, `attacker.`, `self.`), so a bare one never matches.
 * @param {string} tagId
 * @returns {boolean}
 */
export function isPartyTag(tagId) {
  return TAG_NAMESPACES[String(tagId).split('.')[0]]?.partyTag === true;
}

/**
 * True when the tag sits in an identity namespace (see `isIdentityNamespace`).
 * @param {string} tagId e.g. `creature.female`
 * @returns {boolean}
 */
export function isIdentityTag(tagId) {
  const id = typeof tagId === 'string' ? tagId.trim() : '';
  return id.includes('.') && isIdentityNamespace(id.slice(0, id.indexOf('.')));
}

/** Prefix of the descriptive `school.*` spell tags (3.58 D6b). Only the catalog, the cast-card line and the Spell Manager search read it. */
export const SCHOOL_TAG_PREFIX = 'school.';

/** A ticked `use.<row key>` toggle spends a `usesPer: 'floor'` row for this roll (3.12c). */
export const USE_TAG_PREFIX = 'use.';
export const useTagFor = (rowKey) => `${USE_TAG_PREFIX}${rowKey}`;

/** Skills for getting about (Climbing, Jumping, Running, Swimming ...); the contest tracker's skill picker lists them first. */
export const MOVEMENT_SKILL_TAG = 'skillGroup.movement';

/** Role namespaces that wrap another tag: `attacker.creature.dog` is the attacker's `creature.dog`. */
/** Tags the animal-skill lockout reads; engine code imports these instead of quoting the strings. */
export const ANIMAL_TAGS = Object.freeze({ origin: 'species.animal', creature: 'creature.animal', skill: 'skillGroup.animal' });

export const ROLE_TAG_PREFIXES = Object.freeze(['self', 'attacker', 'subject']);

/**
 * `situation.*` tags the engine sets itself (`buildRollContext`). Rows may test them; a roll dialog never offers
 * them and a ticked toggle for one is dropped.
 */
export const ENGINE_SITUATIONS = Object.freeze({
  inCombat: 'situation.in_combat',
  disadvantaged: 'situation.disadvantaged',
  criticalHit: 'situation.critical_hit',
  amazingSuccess: 'situation.amazing_success',
  damageEffect: 'situation.damage_effect',
  specialty: 'situation.specialty',
  intercepting: 'situation.intercepting',
  singleTarget: 'situation.single_target',
  evadeMajorFail: 'situation.evade_major_fail',
  evadeCriticalFail: 'situation.evade_critical_fail'
});

/**
 * The Evade-degree situations (core p. 80), cumulative: a Critical Fail carries both, a Major Fail the first, a plain Fail
 * neither. The engine sets them for the target whose Evade is being judged; no roll dialog offers them.
 */
export const EVADE_DEGREE_SITUATIONS = Object.freeze([ENGINE_SITUATIONS.evadeMajorFail, ENGINE_SITUATIONS.evadeCriticalFail]);

/**
 * Context tags a roll made inside a racing or chasing contest carries (3.45, `options.contest`). Engine tags: rows may
 * test them (`checkModifiers` "+1 on chase checks"); a roll dialog never offers them.
 */
export const CONTEST_TAGS = Object.freeze({ race: 'contest.race', chase: 'contest.chase', challenge: 'contest.challenge' });

/**
 * Tags the vehicle rules (3.44, `src/data/rules/vehicle-rules.mjs`) read or set. `kindPrefix`, `upgradePrefix` and
 * `checkPrefix` are prefixes: `vehicle.kind.<id>` is derived on a vehicle from its kind, `vehicle.upgrade.<id>` marks
 * gear installed on one, `vehicle.check.<id>` is in the context of a vehicle check of that kind. `skillDriving` and
 * `skillChopper` mark the skills a kind's skill query finds, so no skill is ever found by name.
 */
export const VEHICLE_TAGS = Object.freeze({
  skillDriving: 'vehicle.skill.driving',
  skillChopper: 'vehicle.skill.chopper',
  kindPrefix: 'vehicle.kind.',
  upgradePrefix: 'vehicle.upgrade.',
  checkPrefix: 'vehicle.check.',
  explosion: 'vehicle.explosion',
  check: 'check.vehicle',
  driving: 'situation.driving',
  riding: 'situation.riding',
  headOn: 'situation.head_on',
  mountedOnly: 'rule.mounted-only',
  rolePrefix: 'role.',
  rolePilot: 'role.pilot'
});

/** Pet and mount tags. `skillRiding` marks the skill that rides and `skillHandling` the skill that tames and guides; `extraPet` (rule flag `extra-pet`) lets its bearer keep one more pet; `checkRide` is in the context of a riding check; `pet.attitude.<id>` and `pet.origin.<id>` are derived on a pet; `pet.role.<id>` and `pet.ability.<id>` are authored on the buffs that give a pet its role and special abilities. */
export const PET_TAGS = Object.freeze({
  skillRiding: 'pet.skill.riding',
  skillHandling: 'pet.skill.handling',
  extraPet: 'rule.extra-pet',
  checkPrefix: 'pet.check.',
  checkRide: 'pet.check.ride',
  mount: 'companion.mount',
  attitudePrefix: 'pet.attitude.',
  originPrefix: 'pet.origin.',
  rolePrefix: 'pet.role.',
  abilityPrefix: 'pet.ability.',
  carrier: 'pet.carrier'
});

/** Card outcome condition tags, one per `COG_ROLL_OUTCOMES` id (pending excluded): `outcome.<id>`. */
export const OUTCOME_TAGS = Object.freeze(Object.fromEntries(
  Object.values(COG_ROLL_OUTCOMES).filter((id) => id !== COG_ROLL_OUTCOMES.PENDING).map((id) => [id, `outcome.${id}`])));

/** The Attack Options line of an Advantage the attacker is owed from an earlier Evade; it carries no row, the roll counts the owed Evade itself. */
export const EVADE_ADVANTAGE_SITUATION = 'situation.evade_advantage';

/** The `situation.*` `buildRollContext` adds when the roll's actor and its other party are the same size (a roll may also tick it by hand). */
export const SAME_SIZE_SITUATION = 'situation.same_size';

/**
 * The two siblings of `situation.same_size`: the other party is ANY size larger or smaller than the roller (a perk that reads
 * "against a larger foe"). They are not the stock attack reasons `situation.target_larger` / `target_smaller`, which a roll window
 * ticks only for a gap of `SIZE_GAP_FOR_ADVANTAGE` sizes or more and which carry an Advantage row.
 */
export const LARGER_FOE_SITUATION = 'situation.larger_foe';
export const SMALLER_FOE_SITUATION = 'situation.smaller_foe';

/** The situations the engine judges from the two parties' sizes (never offered as a toggle against a target). */
export const SIZE_SITUATIONS = Object.freeze([SAME_SIZE_SITUATION, LARGER_FOE_SITUATION, SMALLER_FOE_SITUATION]);

/**
 * The situation a kill context carries when the victim's Level times 2 is at least the killer's Level (a foe of at least half
 * the killer's Level). Set by `buildKillContext`; a roll dialog never offers it.
 */
export const FOE_HALF_LEVEL_SITUATION = 'situation.foe_half_level';

/**
 * The situation a kill context carries when the victim's Level is above the killer's (both known). Set by `buildKillContext`,
 * judged afresh from the two actors and never taken from a record or a request; a roll dialog never offers it.
 */
export const FOE_HIGHER_LEVEL_SITUATION = 'situation.foe_higher_level';

/**
 * The situation a `defense` context carries when the attacker is a crawler outside the target's party (the target's party is
 * empty, or the attacker's is another). Set by the engine where the target's defense context is built; never offered as a toggle.
 */
export const ATTACKER_OUTSIDE_PARTY_SITUATION = 'situation.attacker_outside_party';

/**
 * The situation a creature's Move context carries while fewer than `COLLAPSE_NEAR_HOURS` clock hours remain before the floor
 * collapses. Set by the engine in `creatureMoveOf`; never offered as a toggle.
 */
export const COLLAPSE_NEAR_SITUATION = 'situation.collapse_within_30h';

/** The situation an attack's follow-up check carries (`situation.after_kill`): set only by the button that offers the check. */
export const AFTER_KILL_SITUATION = 'situation.after_kill';

/** The situation a hunger or thirst check carries (`situation.hunger_thirst`): set only by the day card's Check button. */
export const HUNGER_THIRST_SITUATION = 'situation.hunger_thirst';

/**
 * Health fraction steps (percent). An actor at or below N% of its Hit Points carries `resource.health_<N>`, for every N
 * in the table that it is at or below (cumulative). Rows read it as `subject.resource.health_20` ("the target is at
 * or under a fifth of its Health"): the click batch captures it per target at apply, like every other `subject.*` tag.
 */
export const HEALTH_FRACTION_STEPS = Object.freeze([10, 20, 30, 40, 80]);

/** The tag for "at or below `percent`% Health". */
export function healthFractionTag(percent) {
  return `resource.health_${percent}`;
}

/**
 * The health fraction tags an actor carries now (derived `attributes.hp`; none when it has no Hit Points).
 * @param {object|null} actor
 * @returns {string[]}
 */
export function healthFractionTags(actor) {
  const hp = actor?.system?.attributes?.hp;
  const max = Number(hp?.max);
  const value = Number(hp?.value);
  if (!(max > 0) || !Number.isFinite(value)) return [];
  const fraction = value / max;
  return HEALTH_FRACTION_STEPS.filter(n => fraction <= n / 100).map(healthFractionTag);
}

/** The prefix of a wielding tag (`wielding.<weapon tag>`, e.g. `wielding.weapon.longsword`): the actor has a weapon of that type equipped. */
export const WIELDING_TAG_PREFIX = 'wielding.';

/** The wielding tag of one weapon type tag (`weapon.longsword` gives `wielding.weapon.longsword`). */
export const wieldingTag = (weaponTag) => `${WIELDING_TAG_PREFIX}${weaponTag}`;

/** The marks a crawler or NPC earns, as derived tags (core pp. 18, 87, 282). Every one is read from stored fields, never typed. */
export const MARK_TAGS = Object.freeze({
  playerKiller: 'mark.player_killer',
  championKiller: 'mark.champion_killer',
  bossSlayer: 'mark.boss_slayer',
  topTen: 'mark.top_ten'
});

/** The namespace of mark tags; `identityTags` takes every tag of it from the cached tag set (a worn sigil's `mark.extinction.<group>` too). */
export const MARK_PREFIX = 'mark.';

/** A mark that names a group (`mark.extinction.<group>`): its suffix is a `creature.*` suffix. */
export const MARK_EXTINCTION_PREFIX = `${MARK_PREFIX}extinction.`;

/** The prefix of a faction tag (`faction.<id>`): a group that is not a Race, stored on a Mob or NPC. */
export const FACTION_TAG_PREFIX = 'faction.';

/** The prefix of a neighborhood's membership tag (`neighborhood.<key>`): where a Mob, an NPC or a Scene belongs (10.78). */
export const NEIGHBORHOOD_TAG_PREFIX = 'neighborhood.';
/** The prefix of a quest's membership tag (`quest.<key>`): a Quest a Mob, an NPC or a Scene takes part in (10.78). */
export const QUEST_TAG_PREFIX = 'quest.';

/** The longest hub key (a slug of `[a-z0-9-]`; 10.78 D3). */
export const HUB_KEY_MAX = 32;
const HUB_KEY_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Read a hub's membership tag back: the prefix decides the kind. A bare prefix, another family or a key that is not a
 * slug is `null`. Lives here, a leaf, because `getTagDefinition` reads it (tests/structural/tag-vocabulary-leaf).
 * @param {*} tag
 * @returns {{ kind: 'neighborhood'|'quest', key: string }|null}
 */
export function parseHubTag(tag) {
  if (typeof tag !== 'string') return null;
  for (const [kind, prefix] of [['neighborhood', NEIGHBORHOOD_TAG_PREFIX], ['quest', QUEST_TAG_PREFIX]]) {
    if (!tag.startsWith(prefix)) continue;
    const key = tag.slice(prefix.length);
    return key.length <= HUB_KEY_MAX && HUB_KEY_PATTERN.test(key) ? { kind, key } : null;
  }
  return null;
}

/** A gear piece names its set with `set.<id>`; the engine derives `set.<id>.pieces_<n>` on the wearer (cumulative: "n or more"). */
const GEAR_SET_TAG_PREFIX = 'set.';
const GEAR_SET_TIER_PREFIX = 'pieces_';
/** A set id has no dot, so a tier tag splits cleanly into the id and the tier. */
export const GEAR_SET_ID_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;

/** `set.<id>` */
export function gearSetTag(id) { return `${GEAR_SET_TAG_PREFIX}${id}`; }
/** `set.<id>.pieces_<n>` */
export function gearSetTierTag(id, n) { return `${gearSetTag(id)}.${GEAR_SET_TIER_PREFIX}${n}`; }

/**
 * Read a set tag: `{ id, pieces }`, `pieces` null for the bare `set.<id>` tag. A role prefix (`self.`, `subject.`) is
 * stripped first. Null for any other tag or a malformed set id or tier.
 * @param {string} tagId
 * @returns {{ id: string, pieces: number|null }|null}
 */
export function parseGearSetTag(tagId) {
  if (typeof tagId !== 'string') return null;
  let tag = tagId.trim();
  const role = splitRoleTag(tag);
  if (role) tag = role.tag;
  if (!tag.startsWith(GEAR_SET_TAG_PREFIX)) return null;
  const [id, tier, ...rest] = tag.slice(GEAR_SET_TAG_PREFIX.length).split('.');
  if (rest.length || !GEAR_SET_ID_PATTERN.test(id ?? '')) return null;
  if (tier === undefined) return { id, pieces: null };
  const m = new RegExp(`^${GEAR_SET_TIER_PREFIX}([1-9][0-9]*)$`).exec(tier);
  return m ? { id, pieces: Number(m[1]) } : null;
}

/** The context tags of a ranged weapon attack (ranged gear derives `weaponGroup.ranged`); use as `condition.any`, spread, never share the array. */
export const RANGED_ANY = Object.freeze(['weaponClass.ranged', 'weaponGroup.ranged']);

/** The Skills core p. 65 names for a social check, by identifier (the derived `id.skill.<id>` tag is built from each). */
const SOCIAL_SKILL_IDS = Object.freeze(['deception', 'detect-lies', 'intimidate', 'negotiation', 'persuasion']);

/**
 * The context tags of a social Skill Check (core p. 65): a Skill in the social group, or one of the five named Skills by
 * its derived identity tag, which also reaches Skills embedded before the group tag existed. Use as `condition.any`, spread, never share the array.
 */
export const SOCIAL_CHECK_ANY = Object.freeze(['skillGroup.social', ...SOCIAL_SKILL_IDS.map((id) => identityTag('skill', id))]);

/** Aiming's rows fire on a ranged attack whose roll ticked the Aiming toggle (ranged gear derives `weaponGroup.ranged`). */
export const AIMING_CONDITION = Object.freeze({ all: ['situation.aiming'], any: [...RANGED_ANY] });

/**
 * Travel pace tags (core p. 71). `fast` and `slow` are engine situations: `buildRollContext` sets one while the party
 * travels at that pace. `watch` is the one universal reason a Perception or Survival roll offers: noticing danger or
 * navigating on the move.
 */
export const TRAVEL_SITUATIONS = Object.freeze({
  fast: 'situation.travel_fast',
  slow: 'situation.travel_slow',
  watch: 'situation.travel_watch'
});

/**
 * The stock attack reasons of the rulebook (pp. 83-85): `situation.*` tags a roll window offers on every attack, each
 * carrying its own rows and the `universal` flag in the tag catalog. Keys name the reason; values are the tag ids.
 */
export const STOCK_SITUATIONS = Object.freeze({
  inMeleeReach: 'situation.in_melee_reach',
  cover: 'situation.cover',
  darkness: 'situation.darkness',
  dimLight: 'situation.dim_light',
  severeWeather: 'situation.severe_weather',
  shiftingGround: 'situation.shifting_ground',
  higherGround: 'situation.higher_ground',
  targetLarger: 'situation.target_larger',
  targetSmaller: 'situation.target_smaller',
  unseenAttacker: 'situation.unseen_attacker',
  unseenTarget: 'situation.unseen_target',
  throughSmoke: 'situation.through_smoke'
});

/** The one place a tag on the ROW OWNER is spelled for a row's condition: `self.condition.fatigued`. */
export function selfTag(tag) {
  return `self.${tag}`;
}

/**
 * The one place a tag on the ATTACKER is spelled for a condition's context. The defender's own tags stay unprefixed,
 * so `creature.beast` means "I am a beast" and `attacker.creature.beast` means "the one hitting me is".
 * @param {string} tag e.g. `creature.dog`
 */
export function attackerTag(tag) {
  return `attacker.${tag}`;
}

/**
 * A tag whose truth can change between the damage roll and an apply: the other party's tags, the
 * Critical Hit and the size situations (`situation.same_size` and its two siblings: the attacker's size against that target's). A damage row whose condition mentions one is a target row, evaluated per target.
 * @param {string} tag
 * @returns {boolean}
 */
export function isTargetSensitiveTag(tag) {
  if (splitRoleTag(tag)?.role === 'subject') return true;
  const t = typeof tag === 'string' ? tag.trim() : '';
  return t === ENGINE_SITUATIONS.criticalHit || t === ENGINE_SITUATIONS.amazingSuccess || SIZE_SITUATIONS.includes(t);
}

/**
 * A tag a damage row may name to be judged at apply: everything `isTargetSensitiveTag` accepts, plus the two Evade degrees
 * (the target's Evade comes after the damage roll, so only the apply knows it). A to-hit row keeps `isTargetSensitiveTag`:
 * the Evade follows the to-hit roll, so a to-hit row naming an Evade degree never matches.
 * @param {string} tag
 * @returns {boolean}
 */
export function isApplySensitiveTag(tag) {
  const t = typeof tag === 'string' ? tag.trim() : '';
  return isTargetSensitiveTag(tag) || EVADE_DEGREE_SITUATIONS.includes(t);
}

/** The one place a tag on the OTHER PARTY of a check (the targeted creature) is spelled for a row's condition. */
export function subjectTag(tag) {
  return `subject.${tag}`;
}

/**
 * The one place the row editor spells a role-prefixed tag. `role` is 'self', 'subject' or 'attacker'; anything else
 * (the "action" role, unprefixed) returns the tag as is.
 * @param {string} role
 * @param {string} tag
 */
export function roleTag(role, tag) {
  if (role === 'self') return selfTag(tag);
  if (role === 'subject') return subjectTag(tag);
  if (role === 'attacker') return attackerTag(tag);
  return tag;
}


/**
 * Split a role-prefixed tag into its role and the wrapped tag, or null when `tagId` is not role-prefixed.
 * @param {string} tagId
 * @returns {{ role: string, tag: string }|null}
 */
export function splitRoleTag(tagId) {
  if (typeof tagId !== 'string') return null;
  const id = tagId.trim();
  for (const role of ROLE_TAG_PREFIXES) {
    if (id.startsWith(`${role}.`) && id.length > role.length + 1) return { role, tag: id.slice(role.length + 1) };
  }
  return null;
}

/** Mob identity: `mob.boss` is derived on an actor from a registered `mob.tier.<id>` (`collectActorTags`). */
export const MOB_BOSS_TAG = 'mob.boss';

/** A mob that spawns other mobs (10.99): the engine reads `system.generator` only on an actor carrying it. */
export const MOB_GENERATOR_TAG = 'mob.generator';

/** A mob the System AI sent in as a Mob Stream arrival (house rule): its rule flag `no-reward` keeps it out of the XP pool and the loot card. */
export const MOB_STREAM_TAG = 'mob.stream';

/** A race that is only a form an affliction changes a victim into; race pickers leave it out. */
export const FORM_RACE_TAG = 'race.form';

/** Damage type string to element tag lookup */
const DAMAGE_TYPE_TO_ELEMENT = {
  fire: 'element.fire',
  ice: 'element.ice',
  cold: 'element.ice',
  electric: 'element.electric',
  electricity: 'element.electric',
  lightning: 'element.electric',
  acid: 'element.acid',
  poison: 'element.poison',
  toxic: 'element.poison',
  force: 'element.force',
  sonic: 'element.sonic',
  holy: 'element.holy',
  radiant: 'element.holy',
  necrotic: 'element.necrotic',
  psychic: 'element.psychic',
  bludgeoning: 'element.bludgeoning',
  piercing: 'element.piercing',
  slashing: 'element.slashing',
  brimstone: 'element.brimstone'
};

/** Element tag to canonical display damage type */
const ELEMENT_TO_DAMAGE_TYPE = {
  'element.fire': 'Fire',
  'element.ice': 'Ice',
  'element.electric': 'Electric',
  'element.acid': 'Acid',
  'element.poison': 'Poison',
  'element.force': 'Force',
  'element.sonic': 'Sonic',
  'element.holy': 'Holy',
  'element.necrotic': 'Necrotic',
  'element.psychic': 'Psychic',
  'element.bludgeoning': 'Bludgeoning',
  'element.piercing': 'Piercing',
  'element.slashing': 'Slashing',
  'element.brimstone': 'Brimstone'
};

/** Stat slug to stat tag */
export const STAT_TO_TAG = {
  str: 'stat.str',
  dex: 'stat.dex',
  con: 'stat.con',
  int: 'stat.int',
  cha: 'stat.cha'
};

/** Archetype name to archetype tag */
export const ARCHETYPE_TO_TAG = {
  arcanist: 'archetype.arcanist',
  barbarian: 'archetype.barbarian',
  bard: 'archetype.bard',
  cleric: 'archetype.cleric',
  druid: 'archetype.druid',
  fighter: 'archetype.fighter',
  mage: 'archetype.mage',
  merchant: 'archetype.merchant',
  monk: 'archetype.monk',
  necromancer: 'archetype.necromancer',
  paladin: 'archetype.paladin',
  rogue: 'archetype.rogue'
};

/** Only these archetypes rise above Devotee when worshipping (core rulebook p. 163). */
export const CLERGY_ARCHETYPE_TAGS = Object.freeze([ARCHETYPE_TO_TAG.cleric, ARCHETYPE_TO_TAG.paladin]);

/** Worship tags (core rulebook pp. 163-164, 312-314). The engine derives `active` and the tier tags from a deity bond. */
export const WORSHIP_TAGS = Object.freeze({
  active: 'worship.active', boon: 'worship.boon', smite: 'worship.smite',
  benefit: 'worship.benefit', divine: 'worship.divine', fallen: 'worship.fallen'
});
/** The type tag of the trading upgrades: a storefront upgrade stays one while its Open box is unticked. */
export const TRADE_UPGRADE_TAG = 'upgrade.trade';
export const WORSHIP_TIER_TAG_PREFIX = 'worship.tier.';
export const WORSHIPS_TAG_PREFIX = 'worships.';
export const BLESSED_TAG_PREFIX = 'blessed.';
export const TEMPLE_ACCESS_TAG_PREFIX = 'access.temple.';
/** Access to the Champions' Club (p. 164): a worshipper's standing gift carries it. */
export const CHAMPIONS_CLUB_ACCESS_TAG = 'access.club.champions';
/** Bard patronage (core rulebook pp. 145-146, 315). */
export const PATRON_TAGS = Object.freeze({ eligible: 'access.patron', required: 'rule.patron-required' });
/** The access a would-be patron needs (p. 315): the two clubs the book names (the archive's neutral ids), membership of
 *  every club (which includes both), a guild with outreach centres, and an outreach PR agent. */
export const PATRON_ACCESS_TAGS = Object.freeze([
  CHAMPIONS_CLUB_ACCESS_TAG, 'access.club.outlaws', 'access.club.all_memberships', 'access.guild.outreach', 'access.agency.outreach_pr'
]);
/** Per-god tag families: one tag per deity identifier, registered when a deity exists (`hooks/deity-tags.mjs`). */
export const DEITY_TAG_FAMILIES = Object.freeze([
  { prefix: WORSHIPS_TAG_PREFIX, namespace: 'worships', label: 'Worships' },
  { prefix: BLESSED_TAG_PREFIX, namespace: 'blessed', label: 'Blessed by' },
  { prefix: TEMPLE_ACCESS_TAG_PREFIX, namespace: 'access', label: 'Temple of' }
]);

/**
 * Convert damage type string to element tag.
 * @param {string} damageType
 * @returns {string|null}
 */
export function damageTypeToElement(damageType) {
  if (!damageType || typeof damageType !== 'string') return null;
  const key = damageType.trim().toLowerCase();
  return DAMAGE_TYPE_TO_ELEMENT[key] || null;
}

/**
 * The `element.<type>` tag id a stored element reference names: an element tag id, or (leniently) a damage type
 * name such as "Fire" or "cold". Empty string for blank or unknown values (= any damage).
 * @param {*} raw
 * @returns {string}
 */
export function normalizeElementTag(raw) {
  let val = firstScalar(raw);
  if (typeof val !== 'string') return '';
  val = val.trim();
  if (!val) return '';
  if (val.startsWith('element.')) return val;
  return damageTypeToElement(val) || '';
}

/**
 * Convert element tag to canonical damage type string.
 * @param {string} elementTag
 * @returns {string|null}
 */
export function elementToDamageType(elementTag) {
  if (!elementTag || typeof elementTag !== 'string') return null;
  return ELEMENT_TO_DAMAGE_TYPE[elementTag.trim()] || null;
}

/** The tag of a skill that attacks with a wielded weapon (every weapon entry is its own skill). */
export const WEAPON_SKILL_TAG = 'skillGroup.weapon';

/** The tag a piece of armour carries (`kind.armor`); nothing derives it, a creator or a spec stores it. */
export const ARMOR_KIND_TAG = 'kind.armor';

/** Default thresholds for the fixed rank-break slots (used when rb.rank is unset) */
export const RANK_BREAK_THRESHOLDS = Object.freeze({ rank5: 5, rank10: 10, rank15: 15, rank20: 20 });

/**
 * The identity tag of an item of `type` with `identifier` (`id.<type>.<identifier>`), as `getItemAllTags` derives it.
 * A reference that already is an identity tag of that type is returned unchanged.
 * @param {string} type item type, e.g. 'skill'
 * @param {string} identifier
 * @returns {string} '' when the identifier is empty
 */
export function identityTag(type, identifier) {
  const id = String(identifier ?? '').trim();
  if (!id) return '';
  const prefix = ['id', type, ''].join('.');
  return id.startsWith(prefix) ? id : `${prefix}${id}`;
}

/** The `target.*` tag a buff an item applies has until the author picks another: the caster alone. */
export const SELF_TARGET_TAG = 'target.self';

/** Derived on an item that inflicts a debuff (an on-hit debuff, a technique's, an area's, an aura's, a contest's). */
export const INFLICT_DEBUFF_TAG = 'action.inflict_debuff';

/** The loot type of a potion (9.8): a potion carries the derived tag `item.potion` and is limited by Potion Sickness and the lifetime Stat and Skill counts. */
export const POTION_LOOT_TYPE = 'potion';

/** On a blueprint's output item: its mundane craft step defaults to Engineering, not Fabricate, when no Skill is named (core p. 222, 10.81). */
export const MOVING_PARTS_TAG = 'crafting.moving_parts';

/** The tag a potion carries, derived from its loot type. */
export const POTION_TAG = 'item.potion';

/** The tag of an aura's delivery: an item with `aura.hasAura` (gear, spell, Skill) derives it; it is never stored on them. */
export const AURA_DELIVERY_TAG = 'delivery.aura';

/** The tag of a touch delivery (core p. 202: Melee means 5 ft, adjacent): a spell or Skill with `system.delivery: 'touch'` derives it; one stored in `system.tags` counts too. */
export const TOUCH_DELIVERY_TAG = 'delivery.touch';
/** The value of `system.delivery` that derives `TOUCH_DELIVERY_TAG` (the tag without its `delivery.` namespace). */
export const TOUCH_DELIVERY = TOUCH_DELIVERY_TAG.slice('delivery.'.length);

/** The loot type of a trap: a trap carries the derived tag `item.trap` and has a `system.trap` block. */
export const TRAP_LOOT_TYPE = 'trap';

/** The tag a trap carries, derived from its loot type (a crafted `gear` trap carries it by hand). */
export const TRAP_TAG = 'item.trap';

/** Trap tags: `trap.kind.<id>` (what sort), `trap.concealment.<id>` (how well hidden) and `trap.magical`. */
export const TRAP_TAGS = Object.freeze({
  kindPrefix: 'trap.kind.',
  concealmentPrefix: 'trap.concealment.',
  magical: 'trap.magical',
  /** The skill group whose skills disarm a trap by default (Passives excluded by the disarm query). */
  disarmSkillGroup: 'skillGroup.trap',
  /** The Skills that make traps: tagged both trap and crafting (Trap Engineer, Improvised Explosive Device; core pp. 193, 201). */
  makerSkillQuery: Object.freeze({ all: Object.freeze(['skillGroup.trap', 'skillGroup.crafting']), any: Object.freeze([]), none: Object.freeze([]) }),
  /** The Skills whose owner reads a trap's lines: every trap Skill, makers and finders (Find Trap, Detect Trap, Backfire). */
  readerSkillQuery: Object.freeze({ all: Object.freeze([]), any: Object.freeze(['skillGroup.trap']), none: Object.freeze([]) })
});

/** Lock tags: `lock.tier.<id>` (how hard to pick) and `lock.state.<id>` (locked, picked, broken). */
export const LOCK_TAGS = Object.freeze({
  tierPrefix: 'lock.tier.',
  statePrefix: 'lock.state.',
  /** An item that is the proper tools for a lock (core book p. 195). */
  lockpicks: 'item.lockpicks',
  /** An item that is a key: it opens the lock whose key id equals the item's identifier. */
  key: 'item.key',
  /** The situation ticked when a lock is picked without proper tools. */
  noLockpicks: 'situation.no_lockpicks'
});
