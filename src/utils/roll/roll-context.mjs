import { getOfferedSituations, buildActionTags } from './damage-modifiers.mjs';
import { settleFloorUses } from '../floor/floor-row-usage.mjs';
import { CHECK_TAGS } from '../tag/tag-mechanics.mjs';
import { camerasOffered, armedCamera, resolveCameraChoice, cameraAudienceList, cameraText, SPONSORS_CHOICE } from './cameras.mjs';
import { confirmCameraPlay } from '../../documents/actor/sponsor-limits.mjs';
import { sponsorPlayBreaks, sponsorText } from '../../data/rules/sponsor-rules.mjs';
import { effectiveFloor } from '../character/race-class-floor.mjs';
import { actorSizeNumber } from '../../data/sizes.mjs';
import { vehicleRollTags, headOnOfferFor } from '../vehicle/vehicle-combat.mjs';
import { travelRollTags } from '../exploring/travel-roll-tags.mjs';
import { ridingRollTags } from '../pet/pet-riding.mjs';
import { isWeaponGear } from '../gear/wield-mode.mjs';
import { workingGear } from '../effects/gear-suppression.mjs';
import { specialtyOf } from '../skill/skill-specialty.mjs';
import { partitionTicks } from './ticked-subject.mjs';
import { getTagDefinition } from '../../data/tag-definitions.mjs';
import { USE_TAG_PREFIX, splitRoleTag, ROLE_TAG_PREFIXES, ENGINE_SITUATIONS, EVADE_DEGREE_SITUATIONS, SAME_SIZE_SITUATION, LARGER_FOE_SITUATION, SMALLER_FOE_SITUATION, SIZE_SITUATIONS, FOE_HALF_LEVEL_SITUATION, FOE_HIGHER_LEVEL_SITUATION, healthFractionTags, MARK_PREFIX, selfTag, wieldingTag } from '../../data/tag-vocabulary.mjs';
import { isUniversalTagSource } from '../tag/tag-behaviour.mjs';
import { stockSituationsOpenWindow } from '../attack/stock-situations.mjs';
import { detectSituations } from '../attack/situation-detectors.mjs';
import { DETECTED } from '../../data/rules/attack-situation-rules.mjs';
import { collectActorTags, getItemAllTags } from '../../documents/active-tags.mjs';
import { activeCombatFor } from '../../documents/combat/combatants.mjs';
import { escapeAttr, jsonAttr } from '../escape-attr.mjs';
import { helpPromptOn } from './help-dice.mjs';
import { langText } from '../lang-text.mjs';

const reactionText = langText({
  'COG.Reactions.Title': 'Reactions',
  'COG.Reactions.Check.LineAdvantage': '{label} (Advantage)',
  'COG.Reactions.Check.LineDisadvantage': '{label} (Disadvantage)'
});

/**
 * The one roll context. `buildRollContext` is the only producer of
 * the tag set a row's `condition` is matched against, for every engine moment (a phase). Unprefixed tags describe
 * the action; `self.*` the row owner; `subject.*` / `attacker.*` the other party. Every collector receives the
 * context and never builds its own.
 */

/** The engine moments a context can be built for (spec 2.2). */
export const ROLL_PHASES = Object.freeze(['check', 'toHit', 'damage', 'defense', 'advancement', 'manaCost', 'recovery', 'popularity', 'vehicle', 'reaction', 'derived']);

/** Phases whose other party defaults to the first targeted token. */
const TARGETED_PHASES = new Set(['check', 'toHit', 'damage']);

const MAX_CONTEXT_TAGS = 512;


/** The actor's own `condition.*` tags (an applied Debuff such as Fatigued), from the actor's cached tag set. */
export function actorConditionTags(actor) {
  if (!actor) return [];
  const all = actor.system?.tagSet instanceof Set ? actor.system.tagSet : collectActorTags(actor);
  return [...all].filter(t => typeof t === 'string' && t.startsWith('condition.'));
}

/** The actor's own `mark.*` tags, from its cached tag set (derived marks, and a worn item's `mark.extinction.<group>`). */
function markTags(actor) {
  const all = actor.system?.tagSet instanceof Set ? actor.system.tagSet : collectActorTags(actor);
  return [...all].filter(t => typeof t === 'string' && t.startsWith(MARK_PREFIX));
}

/**
 * What an actor IS, unprefixed: its identity tags plus its `condition.*` tags. Gear, skills and buffs describe what
 * it uses, not what it is, so they never appear. The tag set a scalar's `where` is matched against (E3, N14).
 * @param {object|null} actor
 * @returns {Set<string>}
 */
export function identityTags(actor) {
  const out = new Set();
  if (!actor) return out;
  for (const t of collectActorTags(actor, { identityOnly: true })) out.add(t);
  for (const t of actorConditionTags(actor)) out.add(t);
  for (const t of healthFractionTags(actor)) out.add(t);
  for (const t of markTags(actor)) out.add(t);
  return out;
}

/**
 * What an actor IS, written under one role prefix: `identityTags`, each as `<role>.<tag>`.
 * @param {object|null} actor
 * @param {'self'|'subject'|'attacker'|'victim'} role
 * @returns {Set<string>}
 */
export function roleTags(actor, role) {
  const out = new Set();
  if (!actor || !ROLE_TAG_PREFIXES.includes(role)) return out;
  for (const t of identityTags(actor)) out.add(`${role}.${t}`);
  return out;
}

/** The `weapon.<type>` tags among an item's tags. */
const weaponTypesOf = (item) => [...getItemAllTags(item)].filter((t) => t.startsWith('weapon.'));

/**
 * What the actor has in hand: the weapon types of its equipped weapons (gear that still works in a zero zone, and attack
 * items not switched off, the set `getSynthesizedAttacks` lists), as `wielding.<weapon tag>`.
 */
function equippedWielding(items, actor) {
  const gear = workingGear(actor, items, 'tags').filter((i) => isWeaponGear(i));
  const attacks = items.filter((i) => i.type === 'attack' && i.system?.equipped !== false);
  return [...gear, ...attacks].flatMap(weaponTypesOf).map(wieldingTag);
}

/** A `situation.*` (never an engine one), `subject.<tag>` or `use.<row key>` (once per floor, 3.12c) id: what a roll's ticked toggles may carry. */
function isTickedToggle(t) {
  if (typeof t !== 'string') return false;
  if (t.startsWith('subject.')) return t.length > 'subject.'.length;
  if (t.startsWith(USE_TAG_PREFIX)) return t.length > USE_TAG_PREFIX.length;
  return t.startsWith('situation.') && getTagDefinition(t)?.engine !== true;
}

/**
 * Who a use is aimed at (10.99m, Question 6331 a): `options.targets` when the caller gave a list (a Contingency's triggered use
 * always does, an empty list included), else the running user's targets (`game.user.targets`). The one reading of it.
 * @param {{ targets?: Array<object> }} [options]
 * @returns {Array<object>} tokens or actors
 */
export function userTargets(options) {
  if (Array.isArray(options?.targets)) return options.targets;
  const targets = globalThis.game?.user?.targets;
  return targets && typeof targets[Symbol.iterator] === 'function' ? [...targets] : [];
}

/** The first targeted token's actor (`game.user.targets`), or null. */
export function firstTargetActor() {
  const targets = globalThis.game?.user?.targets;
  if (!targets || typeof targets[Symbol.iterator] !== 'function') return null;
  for (const token of targets) return token?.actor ?? token?.document?.actor ?? null;
  return null;
}

/**
 * @typedef {object} RollContext
 * @property {string} phase one of ROLL_PHASES
 * @property {Set<string>} tags action, self.* and other-party tags
 * @property {string} key deterministic fingerprint of phase and tags
 * @property {object|null} actor row owner (live document)
 * @property {object|null} item action item (live)
 * @property {object|null} skill matching weapon skill (live)
 * @property {object|null} other other party actor (live)
 * @property {string|null} actorUuid uuid of the row owner (survives a serialized card)
 * @property {string|null} otherUuid uuid of the other party; null when no actor stood behind the subject tags (they were ticked)
 * @property {'subject'|'attacker'|null} otherRole
 * @property {boolean} isCrit
 * @property {string[]} appliedRowKeys row keys whose effect is already in the card's numbers
 */

function assemble(fields, tags) {
  return { ...fields, tags, key: `${fields.phase}|${[...tags].sort().join(',')}` };
}

/**
 * The size situation two actors are in: `situation.same_size` for equal sizes, else
 * `situation.larger_foe` (the other is larger) or `situation.smaller_foe` (smaller). Null when either actor is missing.
 * @param {object|null} actor the roller
 * @param {object|null} other the other party
 * @returns {string|null}
 */
function sizeSituation(actor, other) {
  if (!actor || !other) return null;
  const mine = actorSizeNumber(actor);
  const theirs = actorSizeNumber(other);
  if (mine === theirs) return SAME_SIZE_SITUATION;
  return theirs > mine ? LARGER_FOE_SITUATION : SMALLER_FOE_SITUATION;
}

/**
 * Build the tag set rows are matched against for one engine moment.
 *
 * @param {object} params
 * @param {object|null} [params.actor] the row owner; null for an ownerless tick (no `self.*`)
 * @param {string} params.phase one of ROLL_PHASES
 * @param {object|null} [params.item] action item (adds its tags)
 * @param {object|null} [params.skill] matching weapon skill (adds its tags)
 * @param {string|string[]} [params.check] key(s) of CHECK_TAGS
 * @param {string} [params.stat] governing stat key; adds `stat.<stat>`
 * @param {Iterable<string>} [params.tags] extra action tags (a hazard, an incoming attack, FLOOR_END_TAG)
 * @param {Iterable<string>} [params.situations] ticked `situation.*` / `subject.*` toggles (engine ones dropped)
 * @param {object|null} [params.other] the other party; undefined = phase default (spec 2.2), null = none
 * @param {'subject'|'attacker'} [params.otherRole] undefined = phase default
 * @param {Iterable<string>} [params.otherTags] inner tags of an other party that is no longer a live actor (the card's recorded tags); written under the other role
 * @param {object|null} [params.inherit] a parsed card context: its `situation.*` and `subject.*` tags and `isCrit`
 * @param {boolean} [params.isCrit]
 * @param {boolean} [params.disadvantaged]
 * @param {boolean} [params.inCombat] defaults to a started combat
 * @param {boolean} [params.wieldedOneHanded] forwarded to buildActionTags
 * @param {string[]} [params.appliedRowKeys]
 * @returns {RollContext}
 */
export function buildRollContext({
  actor = null, phase, item = null, skill = null, check, stat, tags = [], situations = [],
  other, otherRole, otherTags, inherit = null, isCrit = false, disadvantaged = false, inCombat, wieldedOneHanded,
  appliedRowKeys = []
} = {}) {
  if (!ROLL_PHASES.includes(phase)) throw new TypeError(`buildRollContext: unknown phase "${phase}"`);
  const out = new Set();
  const derived = phase === 'derived';
  const inherited = inherit && typeof inherit === 'object' ? inherit : null;
  const inheritedTags = inherited ? [...(inherited.tags ?? [])].filter(t => typeof t === 'string') : [];

  let otherActor = null;
  let role = otherRole ?? (phase === 'defense' ? 'attacker' : 'subject');
  if (!derived) {
    for (const t of buildActionTags(item, skill, { wieldedOneHanded, tags: [...(tags ?? [])] })) out.add(t);
    for (const c of Array.isArray(check) ? check : [check]) if (c && CHECK_TAGS[c]) out.add(CHECK_TAGS[c]);
    const statKey = typeof stat === 'string' ? stat.toLowerCase().trim() : '';
    if (statKey) out.add(`stat.${statKey}`);
    for (const t of situations ?? []) if (isTickedToggle(t)) out.add(t);

    for (const t of inheritedTags) if (t.startsWith('situation.')) out.add(t);
    if (other !== undefined) otherActor = other;
    else if (inherited) {
      // The attack was made against that party in that situation; retargeting must not change the roll.
      for (const t of inheritedTags) if (splitRoleTag(t)?.role === 'subject') out.add(t);
      role = otherRole ?? inherited.otherRole ?? role;
    } else if (TARGETED_PHASES.has(phase)) otherActor = firstTargetActor();

    if (inCombat ?? Boolean(actor && activeCombatFor(actor))) out.add(ENGINE_SITUATIONS.inCombat);
    if (disadvantaged) out.add(ENGINE_SITUATIONS.disadvantaged);
  }

  const crit = !derived && Boolean(isCrit || inherited?.isCrit);
  if (crit) out.add(ENGINE_SITUATIONS.criticalHit);
  for (const t of roleTags(actor, 'self')) out.add(t);
  // Derived rows (a weapon Skill's Evade) judge what the actor has in hand
  if (derived) for (const t of equippedWielding([...(actor?.items ?? [])], actor)) out.add(selfTag(t));
  // 3.44e: the driver of a moving vehicle rolls `situation.driving`; anyone aboard carries `role.<crew role>`.
  if (!derived) for (const t of vehicleRollTags(actor)) out.add(t);
  // A crawler riding a pet rolls `situation.riding` (the rider Disadvantage on attacks reads it).
  if (!derived) for (const t of ridingRollTags(actor)) out.add(t);
  // The party's travel pace (core p. 71): Fast or Slow, set from the floor clock HUD.
  if (!derived) for (const t of travelRollTags()) out.add(t);
  if (otherActor) for (const t of roleTags(otherActor, role)) out.add(t);
  // Engine-set: how the two parties' sizes compare (a technique or a perk that needs it). A live actor on each side is required.
  if (!derived) {
    const size = sizeSituation(actor, otherActor);
    if (size) out.add(size);
  }
  if (!derived) for (const t of otherTags ?? []) if (typeof t === 'string' && t) out.add(`${role}.${t}`);
  // Engine-set: the rolling skill's chosen specialty is among the action tags (a craft's output) or the target's (G4a).
  if (!derived) {
    const spec = specialtyOf(skill) || specialtyOf(item);
    if (spec && (out.has(spec) || out.has(`subject.${spec}`))) out.add(ENGINE_SITUATIONS.specialty);
  }

  const hasOther = Boolean(otherActor) || [...(otherTags ?? [])].length > 0 || (other === undefined && inheritedTags.some(t => splitRoleTag(t)?.role === 'subject'));
  const otherUuid = otherActor?.uuid ?? (other === undefined && inherited ? (inherited.otherUuid ?? null) : null);
  return assemble({
    phase, actor: actor ?? null, item: item ?? null, skill: skill ?? null,
    other: otherActor ?? null, otherRole: hasOther ? role : null,
    actorUuid: actor?.uuid ?? null, otherUuid,
    isCrit: crit, appliedRowKeys: [...(appliedRowKeys ?? [])]
  }, out);
}

/**
 * A new context with more on it (the original is untouched): ticked toggles, extra action tags, and the two engine
 * situations that are only known after the d20 mode or the roll resolved.
 * @param {RollContext} context
 * @param {object} [add]
 * @param {Iterable<string>} [add.situations]
 * @param {Iterable<string>} [add.tags]
 * @param {boolean} [add.disadvantaged]
 * @param {boolean} [add.isCrit]
 * @param {boolean} [add.isAmazing] the roll's subject was beaten by 10 or more (E6.9); never with a Critical Hit
 * @returns {RollContext}
 */
export function extendContext(context, { situations = [], tags = [], disadvantaged, isCrit, isAmazing = false } = {}) {
  const out = new Set(context.tags);
  for (const t of tags ?? []) if (t) out.add(t);
  for (const t of situations ?? []) if (isTickedToggle(t)) out.add(t);
  if (disadvantaged) out.add(ENGINE_SITUATIONS.disadvantaged);
  const crit = Boolean(context.isCrit || isCrit);
  if (crit) out.add(ENGINE_SITUATIONS.criticalHit);
  // A Natural 20 is a Critical Hit, which supersedes an Amazing Success (E6.9): a crit context never carries the tag.
  if (crit) out.delete(ENGINE_SITUATIONS.amazingSuccess);
  else if (isAmazing) out.add(ENGINE_SITUATIONS.amazingSuccess);
  const { tags: _tags, key: _key, ...fields } = context;
  return assemble({ ...fields, isCrit: crit, appliedRowKeys: [...(context.appliedRowKeys ?? [])] }, out);
}

/**
 * A parsed card context (`parseRollContext`) with its Critical Hit set to `isCrit`: `isCrit` and the engine's
 * `situation.critical_hit` tag follow it. A crit never carries Amazing Success (E6.9), so setting one drops that tag;
 * clearing one leaves it off (a damage roll judges it per target). The original is untouched; null stays null.
 * @param {object|null} parsed
 * @param {boolean} isCrit
 */
export function setContextCrit(parsed, isCrit) {
  if (!parsed) return null;
  const tags = (parsed.tags ?? []).filter(t => t !== ENGINE_SITUATIONS.criticalHit && !(isCrit && t === ENGINE_SITUATIONS.amazingSuccess));
  if (isCrit) tags.push(ENGINE_SITUATIONS.criticalHit);
  return { ...parsed, tags, isCrit: Boolean(isCrit) };
}

function tagsOf(contextOrTags) {
  const plain = contextOrTags instanceof Set || Array.isArray(contextOrTags);
  const raw = contextOrTags && typeof contextOrTags === 'object' && !plain ? contextOrTags.tags : contextOrTags;
  return [...(raw ?? [])].filter(t => typeof t === 'string' && t);
}

/** The unprefixed tags of a context (or a tag list): the action and its circumstances. */
export function actionTagsOf(contextOrTags) {
  return new Set(tagsOf(contextOrTags).filter(t => splitRoleTag(t) === null));
}

/**
 * The kill-Popularity context of one lethal application (3.56o): the killer as `self`, the victim as `subject`, the attack's
 * own action tags. The one builder for the owner path and for the GM that pays a non-owner's request. A live victim gives
 * its tags now; `subjectTags` (inner tags, stored on the undo record at damage time) add the tags it had when it died, and
 * stand alone when the victim is gone.
 * @param {object} p
 * @param {Actor} p.attacker
 * @param {Actor|null} [p.victim]
 * @param {Iterable<string>} [p.attackTags]
 * @param {Iterable<string>} [p.subjectTags]
 */
export function buildKillContext({ attacker, victim = null, attackTags = [], subjectTags = [] }) {
  // The level situation is judged here from the two actors, never taken from the tags a record or a request carries
  const base = { actor: attacker, phase: 'popularity', tags: [...(attackTags ?? [])].filter(t => !KILL_LEVEL_SITUATIONS.includes(t)) };
  const context = buildRollContext({ ...base, other: victim ?? null, otherTags: [...(subjectTags ?? [])] });
  const judged = withFoeHalfLevel(context, attacker, victim);
  // Book item gaps (12.43f): a victim above the killer's Level also carries `situation.foe_higher_level`
  return withFoeHigherLevel(judged, attacker, victim);
}

/** An actor's Level, or null when it has none to read (a missing actor, or a Level that is not a number above 0). */
export const levelOf = (actor) => {
  const level = Number(actor?.system?.details?.level);
  return Number.isFinite(level) && level > 0 ? level : null;
};

/**
 * The kill context with `situation.foe_half_level` when the victim's Level times 2 is at least the killer's. A Level either side
 * does not have counts (Directive 2: the GM adjudicates).
 */
function withFoeHalfLevel(context, attacker, victim) {
  const mine = levelOf(attacker);
  const theirs = levelOf(victim);
  if (mine !== null && theirs !== null && theirs * 2 < mine) return context;
  return extendContext(context, { tags: [FOE_HALF_LEVEL_SITUATION] });
}

/** The situations the engine judges from the two Levels of a kill; a record or a request never carries them. */
const KILL_LEVEL_SITUATIONS = Object.freeze([FOE_HALF_LEVEL_SITUATION, FOE_HIGHER_LEVEL_SITUATION]);

/** The kill context with `situation.foe_higher_level` when both Levels are known and the victim's is above the killer's. */
function withFoeHigherLevel(context, attacker, victim) {
  const mine = levelOf(attacker);
  const theirs = levelOf(victim);
  if (mine === null || theirs === null || theirs <= mine) return context;
  return extendContext(context, { tags: [FOE_HIGHER_LEVEL_SITUATION] });
}

/** What an undo record keeps to rebuild the kill context later: the attack's action tags and the victim's inner tags. */
export function killContextRecordOf(context) {
  return { attackTags: [...actionTagsOf(context)].filter(t => !KILL_LEVEL_SITUATIONS.includes(t)).sort(), subjectTags: [...roleTagsOf(context, 'subject')].sort() };
}

/** The inner tags of one role in a context (or a tag list), without the role prefix. */
export function roleTagsOf(contextOrTags, role) {
  const out = new Set();
  for (const t of tagsOf(contextOrTags)) {
    const split = splitRoleTag(t);
    if (split?.role === role) out.add(split.tag);
  }
  return out;
}

/** The card form of a context (spec 5.1): plain JSON, no live documents. */
export function serializeRollContext(context) {
  return {
    v: 1,
    phase: context.phase,
    tags: [...context.tags].sort(),
    actorUuid: context.actor?.uuid ?? context.actorUuid ?? null,
    otherUuid: context.other?.uuid ?? context.otherUuid ?? null,
    otherRole: context.otherRole ?? null,
    isCrit: Boolean(context.isCrit),
    appliedRowKeys: [...(context.appliedRowKeys ?? [])]
  };
}

/**
 * Read a serialized context back (a string from a `data-roll-context` attribute, or an object). Pure; null unless the
 * payload is a version 1 context with a known phase, at most 512 non-empty string tags and string row keys.
 * @returns {{ v: 1, phase: string, tags: string[], actorUuid: string|null, otherUuid: string|null, otherRole: 'subject'|'attacker'|null, isCrit: boolean, appliedRowKeys: string[] }|null}
 */
export function parseRollContext(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try { data = JSON.parse(raw); } catch { return null; }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.v !== 1) return null;
  if (!ROLL_PHASES.includes(data.phase)) return null;
  const { tags, appliedRowKeys = [] } = data;
  if (!Array.isArray(tags) || tags.length > MAX_CONTEXT_TAGS || !tags.every(t => typeof t === 'string' && t)) return null;
  if (!Array.isArray(appliedRowKeys) || !appliedRowKeys.every(k => typeof k === 'string')) return null;
  const str = (v) => (typeof v === 'string' && v ? v : null);
  return {
    v: 1,
    phase: data.phase,
    tags: [...tags],
    actorUuid: str(data.actorUuid),
    otherUuid: str(data.otherUuid),
    otherRole: data.otherRole === 'subject' || data.otherRole === 'attacker' ? data.otherRole : null,
    isCrit: Boolean(data.isCrit),
    appliedRowKeys: [...appliedRowKeys]
  };
}

/**
 * A damage card's context as it applies to one target. Keeps the card's action, situation.* and
 * self.* tags; replaces its subject.* tags with roleTags(other, 'subject'), unless the card's subject was asserted
 * (card.otherUuid === null: ticked by hand, no actor behind it), in which case a ticked tag is kept only when the target
 * has no tag in its namespace (E8.14; `partitionTicks`), the target's tags are added, and each tick the target
 * contradicts is listed in the result's `droppedTicks` for the caller to warn about; drops the roll's situation.critical_hit and adds it when `isCrit`, and likewise drops
 * situation.amazing_success and adds it when `isAmazing && !isCrit` (E6.9, judged per target). No live attacker is read.
 * @param {object|null} card a parsed card context (parseRollContext)
 * @param {{ other?: object|null, isCrit?: boolean, isAmazing?: boolean, attacker?: object|null }} [opts]
 * @returns {RollContext|null} null when card is null
 */
export function retargetContext(card, { other = null, isCrit = false, isAmazing = false, attacker = null, evadeDegree = null } = {}) {
  if (!card) return null;
  const asserted = card.otherUuid === null || card.otherUuid === undefined;
  const out = new Set();
  const askedTicks = [];
  for (const t of card.tags ?? []) {
    if (typeof t !== 'string' || !t) continue;
    if (t === ENGINE_SITUATIONS.criticalHit || t === ENGINE_SITUATIONS.amazingSuccess || EVADE_DEGREE_SITUATIONS.includes(t)) continue;
    if (splitRoleTag(t)?.role === 'subject') {
      if (!asserted) continue;
      if (other) { askedTicks.push(t); continue; }
    }
    // The size situations were judged against the roll's first target; a hand-ticked one (no target at the roll) stays.
    if (SIZE_SITUATIONS.includes(t) && !asserted) continue;
    out.add(t);
  }
  let droppedTicks = [];
  if (other) {
    const targetTags = roleTags(other, 'subject');
    const { kept, dropped } = partitionTicks(askedTicks, targetTags);
    for (const t of kept) out.add(t);
    for (const t of targetTags) out.add(t);
    droppedTicks = dropped;
  }
  const size = other && attacker ? sizeSituation(attacker, other) : null;
  if (size) out.add(size);
  if (isCrit) out.add(ENGINE_SITUATIONS.criticalHit);
  else if (isAmazing) out.add(ENGINE_SITUATIONS.amazingSuccess);
  for (const t of evadeDegreeTags(evadeDegree)) out.add(t);
  return assemble({
    phase: card.phase, actor: null, item: null, skill: null,
    other: other ?? null, otherRole: 'subject',
    actorUuid: card.actorUuid ?? null, otherUuid: other?.uuid ?? null,
    isCrit: Boolean(isCrit), appliedRowKeys: [...(card.appliedRowKeys ?? [])], droppedTicks
  }, out);
}

/** The Evade-degree situations a degree carries: cumulative, so a Critical Fail is also a Major Fail; any other degree carries none. */
function evadeDegreeTags(degree) {
  if (degree === 'major_fail') return [ENGINE_SITUATIONS.evadeMajorFail];
  if (degree === 'critical_fail') return [...EVADE_DEGREE_SITUATIONS];
  return [];
}

/**
 * The one `damage` context of a damage roll. A caller that already built it hands it down as `options.rollContext`
 * (a live context: `tags` is a Set) and it is returned as is. Otherwise one is built: from the attack card's parsed
 * context when `options.rollContext` is that (the damage roll inherits its `situation.*`, `subject.*` and `isCrit`),
 * else from the live targets. `options.isCrit === true` marks the roll as a crit for headless callers.
 * @param {object} actor the row owner (the attacker)
 * @param {object} [options] roll options
 * @param {object} [params] `{ item, skill, tags }` for `buildRollContext`
 * @returns {RollContext}
 */
export function resolveDamageContext(actor, options = {}, params = {}) {
  const given = options?.rollContext;
  if (given?.tags instanceof Set) return given;
  return buildRollContext({
    ...params, actor, phase: 'damage', inherit: given && typeof given === 'object' ? given : null,
    isCrit: options?.isCrit === true, wieldedOneHanded: options?.wieldedOneHanded
  });
}

/** ` data-roll-context='…'` for a chat card button, escaped for a single-quoted HTML attribute. */
export function rollContextDataAttr(context) {
  return ` data-roll-context='${jsonAttr(serializeRollContext(context))}'`;
}

/**
 * Net Advantage and Disadvantage reasons (book p. 60): more Advantage gives 2d20kh, more Disadvantage 2d20kl, equal
 * (including none) 1d20. Never a third die. Non-string and empty entries are dropped.
 * @param {{ advantages?: Array<string>, disadvantages?: Array<string> }} found
 * @returns {{ mode: 'advantage'|'disadvantage'|'cancelled'|'normal', formula: '2d20kh'|'2d20kl'|'1d20',
 *   label: string|null, reasons: Array<string>, advantages: Array<string>, disadvantages: Array<string>, net: number }}
 */
export function resolveRowAdvantage(found = {}) {
  const clean = (list) => (Array.isArray(list) ? list : []).filter(r => typeof r === 'string' && r.trim());
  const advantages = clean(found?.advantages);
  const disadvantages = clean(found?.disadvantages);
  const net = advantages.length - disadvantages.length;
  const reasons = [...advantages, ...disadvantages];
  let mode = 'normal';
  let formula = '1d20';
  let label = null;
  if (net > 0) {
    mode = 'advantage';
    formula = '2d20kh';
    label = `Advantage (${advantages.join(', ')}${disadvantages.length ? `; outweighs ${disadvantages.join(', ')}` : ''})`;
  } else if (net < 0) {
    mode = 'disadvantage';
    formula = '2d20kl';
    label = `Disadvantage (${disadvantages.join(', ')}${advantages.length ? `; outweighs ${advantages.join(', ')}` : ''})`;
  } else if (reasons.length) {
    mode = 'cancelled';
    label = `Cancelled (Advantage: ${advantages.join(', ')} vs Disadvantage: ${disadvantages.join(', ')})`;
  }
  return { mode, formula, label, reasons, advantages, disadvantages, net };
}


/**
 * The ticked toggles in a roll's options (anything else is dropped); null when absent. `options.situations` holds
 * `situation.*` ids; `options.subjects` holds `subject.*` ids (the other party's tags, for headless callers).
 */
export function readSituationOptions(options = {}) {
  const sit = options?.situations;
  const subj = options?.subjects;
  if (!Array.isArray(sit) && !Array.isArray(subj)) return null;
  return [...(Array.isArray(sit) ? sit : []), ...(Array.isArray(subj) ? subj : [])]
    .filter(isTickedToggle);
}

// The `checked` property is the user's choice; the static attribute (the pre-ticked Called Play line) stays after an
// untick in a real DOM, so it only counts when the DOM exposes no property.
export const isChecked = (el) => (typeof el?.checked === 'boolean' ? el.checked : Boolean(el?.hasAttribute?.('checked')));

/** One Called Play line of the roll dialog: the caller's name and the number rolled. */
export function calledPlayLabel(entry) {
  const amount = Number(entry?.amount) || 0;
  return `Use ${entry?.fromName || 'an ally'}'s Called Play (${amount >= 0 ? `+${amount}` : amount})`;
}

/**
 * The pre-roll dialog's answers (E7.9 D6.3): the ticked situations and the Called Plays this roll uses.
 *
 * Situations: `options.situations` (an array) answers outright, which is how headless callers and tests tick toggles.
 * Otherwise, when a row on the actor references a situation that the roll's other tags already match, the dialog
 * offers it; only ticked situations apply. Called Plays: `opts.calledPlays` are the entries pending for this roll
 * (`pendingCalledPlaysFor`); `options.calledPlays` (an array of entry ids, `[]` = none) answers outright. Otherwise
 * each entry is a pre-ticked checkbox (D13 a). No UI, `interactive: false` or a closed dialog tick no situation and
 * use every pending Called Play: it never blocks the roll (CONTRIBUTING rule 2).
 *
 * @param {object} actor
 * @param {RollContext} context the roll's context before situations; callers then `extendContext(context, { situations })`
 * @param {object} [options] roll options (`situations`, `calledPlays`, `interactive`)
 * Help: `opts.helpers` are the helper lines (`pendingHelpersFor`), unticked except a `preTicked` (pledged) one;
 * `options.helpers` (line keys or helper uuids, `[]` = none) answers outright; no UI, `interactive: false` or a closed
 * dialog use the pre-ticked line only. The dialog opens for helpers alone when the client setting `helpPrompt` is on or a
 * line is pre-ticked; `opts.helpHint` is printed under the lines when there is more than one.
 * Detection: `opts.facts` (an attack Skill's `readAttackFacts`) pre-ticks the lines it detects or the GM set.
 * @param {object} [opts] `{ isAttack, keys, exclusive, subjects, calledPlays, helpers, helpTitle, helpHint, facts }`; all but `calledPlays`, `helpers`, `helpTitle`, `helpHint`, `facts` and `reactions` go to getOfferedSituations
 * Reactions (10.28e): `opts.reactions` are `reactionCheckLines`, each a pre-ticked line; `options.reactions` (line keys, `[]` = none) answers outright;
 * no UI, `interactive: false` or a closed dialog keep every line. The result's `reactionKeys` are the ticked keys of the lines passed.
 * @returns {Promise<{ situations: string[], calledPlayIds: string[], helperKeys: string[], reactionKeys: string[] }>}
 */
export async function resolveRollToggles(actor, context, options = {}, opts = {}) {
  const res = await askRollToggles(actor, context, options, opts);
  if (!res.situations.some(t => typeof t === 'string' && t.startsWith(USE_TAG_PREFIX))) return res;
  // A ticked `use.<row key>` spends a once-per-floor row: a repeat on the same floor asks for a Rule Break, the use is recorded (3.12c)
  const labels = new Map();
  const { calledPlays: _calledPlays, helpers: _helpers, helpTitle: _helpTitle, helpHint: _helpHint, facts: _facts, reactions: _reactions, ...offerOpts } = opts ?? {};
  for (const o of getOfferedSituations(actor, context, offerOpts)) if (o.rowLabel) labels.set(o.tag.slice(USE_TAG_PREFIX.length), o.rowLabel);
  const settled = await settleFloorUses(actor, res.situations, { labels, options });
  return { ...res, situations: settled.situations, ...(settled.ruleBreak ? { floorRuleBreak: true } : {}) };
}

async function askRollToggles(actor, context, options, opts) {
  const { calledPlays: pending, helpers: helperLines, helpTitle: _helpTitle, helpHint: _helpHint, facts: _facts, reactions: reactionLines, ...offerOpts } = opts ?? {};
  const entries = Array.isArray(pending) ? pending.filter((e) => e && typeof e.id === 'string') : [];
  const answered = Array.isArray(options?.calledPlays) ? new Set(options.calledPlays.filter((id) => typeof id === 'string')) : null;
  const defaultIds = entries.filter((e) => !answered || answered.has(e.id)).map((e) => e.id);
  const given = readSituationOptions(options);
  // Help (core p. 64): one line per helper, unticked unless pledged. `options.helpers` (line keys or helper uuids) answers
  // outright; no UI uses the pledged line only.
  const helpers = Array.isArray(helperLines) ? helperLines.filter((h) => h && typeof h.key === 'string') : [];
  const helpAnswer = Array.isArray(options?.helpers) ? new Set(options.helpers.filter((k) => typeof k === 'string')) : null;
  const helpDefault = helpAnswer
    ? helpers.filter((h) => helpAnswer.has(h.key) || helpAnswer.has(h.helperUuid)).map((h) => h.key)
    : helpers.filter((h) => h.preTicked === true).map((h) => h.key);
  // A social check's reactions (10.28e): one pre-ticked line each; `options.reactions` (line keys, `[]` = none) answers outright,
  // and no UI uses every line.
  const reactions = Array.isArray(reactionLines) ? reactionLines.filter((l) => l && typeof l.key === 'string') : [];
  const reactionAnswer = Array.isArray(options?.reactions) ? new Set(options.reactions.filter((k) => typeof k === 'string')) : null;
  const reactionDefault = reactions.filter((l) => !reactionAnswer || reactionAnswer.has(l.key)).map((l) => l.key);
  const askReactions = !reactionAnswer && reactions.length > 0;
  const askHelpers = !helpAnswer && helpers.length > 0;
  const helpOpens = askHelpers && (helpPromptOn() || helpDefault.length > 0);

  // A targeted token answers `subject.*` itself; only an untargeted roll offers the toggle.
  const offered = given ? [] : getOfferedSituations(actor, context, { ...offerOpts, subjects: context.other ? false : offerOpts.subjects, withRows: true });
  // 3.44e: an Evade aboard a moving vehicle, or an attack on a vehicle or its occupant, may be head-on (the vehicle's speed does not count).
  if (!given) offered.push(...headOnOfferFor(actor, context, options));
  const askCalledPlays = !answered && entries.length > 0;
  // Playing to the Cameras (E6.10): a string `options.cameras` answers outright; an armed choice opens the dialog
  // pre-selected; the selector also shows whenever the dialog opens for another reason.
  const cameraRoll = opts?.cameras === true && camerasOffered(actor);
  const askCameras = cameraRoll && typeof options?.cameras !== 'string';
  const armed = cameraRoll ? armedCamera(actor) : '';
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  // With the stock-reasons setting off, an attack Skill's stock lines alone do not open the dialog (nothing detects them here)
  // An attack Skill's facts detect (or the GM set) some lines; a detected line pre-ticks, and opens the dialog even with the setting off
  const detected = opts?.facts && !given ? detectSituations(offered.map((o) => o.tag), opts.facts, { actor, context }) : new Map();
  const isYes = (tag) => detected.get(tag)?.state === DETECTED.yes;
  const yesTags = offered.filter((o) => isYes(o.tag)).map((o) => o.tag);
  const opening = stockSituationsOpenWindow() ? offered : offered.filter((o) => !isUniversalTagSource(o.sourceRef) || isYes(o.tag));
  if ((opening.length === 0 && !askCalledPlays && !(askCameras && armed) && !helpOpens && !askReactions) || options?.interactive === false || typeof DialogV2?.prompt !== 'function') {
    return { situations: given ?? yesTags, calledPlayIds: defaultIds, helperKeys: helpDefault, reactionKeys: reactionDefault, ...(cameraRoll ? { cameras: resolveCameraChoice(actor, options, null) } : {}) };
  }

  const situationRows = offered.map(({ tag, label, source, used }) => {
    const text = label || getTagDefinition(tag)?.label || tag;
    const from = source && source !== text ? ` <small class="cog-situation-source">from ${escapeAttr(source)}</small>` : '';
    const spent = used ? ' <small class="cog-situation-source">(already used this floor: Rule Break)</small>' : '';
    const found = detected.get(tag);
    const note = isYes(tag) && found.note ? ` <small class="cog-situation-source">${escapeAttr(found.note)}</small>` : '';
    return `<label class="cog-situation-toggle"><input type="checkbox" name="situation" value="${escapeAttr(tag)}"${isYes(tag) ? ' checked' : ''}> ${escapeAttr(text)}${from}${note}${spent}</label>`;
  }).join('');
  const calledRows = askCalledPlays
    ? `<fieldset class="cog-called-play-toggles"><legend>Called Play</legend>${entries.map((e) => `<label class="cog-situation-toggle cog-called-play-toggle"><input type="checkbox" name="calledPlay" value="${escapeAttr(e.id)}" checked> ${escapeAttr(calledPlayLabel(e))}</label>`).join('')}</fieldset>`
    : '';
  const helpHint = helpers.length > 1 && opts?.helpHint ? `<small class="cog-situation-source">${escapeAttr(opts.helpHint)}</small>` : '';
  const helpRows = askHelpers
    ? `<fieldset class="cog-help-toggles"><legend>${escapeAttr(opts?.helpTitle ?? 'Help')}</legend>${helpers.map((h) => `<label class="cog-situation-toggle cog-help-toggle"><input type="checkbox" name="helper" value="${escapeAttr(h.key)}"${h.preTicked === true ? ' checked' : ''}> ${escapeAttr(h.label ?? h.helperName)}</label>`).join('')}${helpHint}</fieldset>`
    : '';
  const reactionRows = askReactions
    ? `<fieldset class="cog-reaction-toggles"><legend>${escapeAttr(reactionText('COG.Reactions.Title'))}</legend>${reactions.map((l) => `<label class="cog-situation-toggle cog-reaction-toggle"><input type="checkbox" name="reaction" value="${escapeAttr(l.key)}" checked> ${escapeAttr(reactionText(l.mode === 'advantage' ? 'COG.Reactions.Check.LineAdvantage' : 'COG.Reactions.Check.LineDisadvantage', { label: l.label }))}</label>`).join('')}</fieldset>`
    : '';
  const cameraRows = askCameras ? cameraFieldsetHtml(armed, sponsorPlayBreaks(effectiveFloor(actor)).length > 0) : '';
  const ticked = (button, name) => [...(button?.form?.querySelectorAll?.(`input[name="${name}"]`) ?? [])].filter(isChecked).map((el) => el.getAttribute('value'));
  const title = offered.length ? 'Roll Situations' : (askCalledPlays ? 'Called Play' : (askHelpers ? (opts?.helpTitle ?? 'Help') : (askReactions ? reactionText('COG.Reactions.Title') : cameraText('COG.Cameras.Title'))));
  try {
    const result = await DialogV2.prompt({
      window: { title },
      content: `${offered.length ? `<p>Which of these apply to this roll?</p>${situationRows}` : ''}${calledRows}${helpRows}${reactionRows}${cameraRows}`,
      ok: {
        label: 'Roll',
        callback: (_event, button) => ({
          situations: offered.length ? ticked(button, 'situation') : [],
          calledPlayIds: askCalledPlays ? ticked(button, 'calledPlay') : defaultIds,
          helperKeys: askHelpers ? ticked(button, 'helper') : helpDefault,
          reactionKeys: askReactions ? ticked(button, 'reaction') : reactionDefault,
          ...(askCameras ? { cameras: ticked(button, 'cameras')[0] ?? '' } : {})
        })
      },
      rejectClose: false,
      modal: true
    });
    if (result && typeof result === 'object' && Array.isArray(result.situations)) {
      // A choice made here that breaks a limit is a Rule Break (an armed one was confirmed when it was armed)
      if (askCameras && result.cameras && result.cameras !== armed && !(await confirmCameraPlay(actor, result.cameras, { options }))) result.cameras = '';
      return {
        situations: given ?? result.situations,
        calledPlayIds: result.calledPlayIds.filter((id) => defaultIds.includes(id)),
        helperKeys: (result.helperKeys ?? []).filter((k) => helpers.some((h) => h.key === k)),
        reactionKeys: (result.reactionKeys ?? []).filter((k) => reactions.some((l) => l.key === k)),
        ...(cameraRoll ? { cameras: resolveCameraChoice(actor, options, askCameras ? (result.cameras ?? '') : null) } : {})
      };
    }
  } catch {
    // fall through to the defaults
  }
  return { situations: given ?? yesTags, calledPlayIds: defaultIds, helperKeys: helpDefault, reactionKeys: reactionDefault, ...(cameraRoll ? { cameras: resolveCameraChoice(actor, options, null) } : {}) };
}

/** The Playing to the Cameras radio group of the roll dialog: None plus each audience; the armed one is checked. */
function cameraFieldsetHtml(armed, sponsorsEarly = false) {
  const radio = (value, label, checked) => `<label class="cog-situation-toggle cog-camera-toggle"><input type="radio" name="cameras" value="${escapeAttr(value)}"${checked ? ' checked' : ''}> ${escapeAttr(label)}</label>`;
  const labelOf = (a) => (sponsorsEarly && a.id === SPONSORS_CHOICE ? sponsorText('COG.Sponsor.Limits.PlayLabel') : (a.label || a.id));
  const audienceRows = cameraAudienceList().map(a => radio(a.id, labelOf(a), a.id === armed)).join('');
  const rows = `${radio('', cameraText('COG.Cameras.None'), !armed)}${audienceRows}`;
  return `<fieldset class="cog-camera-toggles"><legend>${escapeAttr(cameraText('COG.Cameras.Title'))}</legend>${rows}<small class="cog-situation-source">${escapeAttr(cameraText('COG.Cameras.Hint'))}</small></fieldset>`;
}

/**
 * The situations that apply to this roll (`resolveRollToggles` without the Called Play line); see there.
 * @returns {Promise<Array<string>>} the ticked toggles
 */
export async function resolveSituations(actor, context, options = {}, opts = {}) {
  return (await resolveRollToggles(actor, context, options, opts)).situations;
}
