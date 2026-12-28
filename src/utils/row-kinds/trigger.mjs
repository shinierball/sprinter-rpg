/**
 * Core kinds of `eventTriggers` (an effect that fires at a moment such as a kill), registered at import. Like `reflect`, a
 * kind is pure: its one stage, `fire(acc, row, ctx)`, pushes a plain description of the effect and writes nothing;
 * `fireEventTriggers` (documents/actor/event-triggers.mjs) judges the limit and applies what was pushed. A row's scaled
 * `value` arrives already worked out by `scaleBy`. `ctx.key` is the row key, `ctx.label` its label (or its carrier's name).
 */
import { registerCoreKind, appraisal, pricedAs } from './registry.mjs';
import { tierLevel } from '../../data/rules/value-rules.mjs';
import { SELF_TARGET_TAG } from '../../data/tag-vocabulary.mjs';
import { getTagDefinition } from '../../data/tag-definitions.mjs';
import { debuffWorth, buffParts } from '../value/condition-worth.mjs';
import { parseDiceSum, averageDiceSum } from '../rng.mjs';

/** A crawler's Health is this many Health Bar slots (`hp.max` is ten bars of `hpPerBar`). */
const HEALTH_SLOTS = 10;

/** The scopes a row's `limit` counts in, as the row summary says them. */
const ONCE_PER_TEXT = Object.freeze({ combat: 'a combat', floor: 'a floor', day: 'a day' });

/** The row's scope as stored (`''` for none or anything unknown). */
const oncePerOf = (row) => (Object.hasOwn(ONCE_PER_TEXT, row?.oncePer) ? row.oncePer : '');

/** How many times the row may fire in its scope before a Rule Break: the stored whole `limit`, at least 1. */
const limitOf = (row) => Math.max(1, Math.floor(Number(row?.limit) || 1));

/** What every effect of a row carries: which row it came from and how often it may fire. */
function effectBase(row, ctx) {
  return { key: ctx.key, label: ctx.label, oncePer: oncePerOf(row), limit: limitOf(row) };
}

/** The whole number of a row's `value`, 0 when it is not a number or below 0. */
const wholeValue = (row) => Math.max(0, Math.floor(Number(row?.value) || 0));

/** The debuff identifier a `debuff` row names, trimmed; '' when it names none. */
const debuffRef = (row) => (typeof row?.debuff === 'string' ? row.debuff.trim() : '');

/** The buff identifier a `buff` row names, trimmed; '' when it names none. */
const buffRef = (row) => (typeof row?.identifier === 'string' ? row.identifier.trim() : '');

/** The `target.*` tag a `buff` row reaches; Self Only when it names none. */
const buffTarget = (row) => (typeof row?.target === 'string' && row.target.trim() ? row.target.trim() : SELF_TARGET_TAG);
/** The skill identifier a `check` row names, trimmed; '' when it names none. */
const skillRef = (row) => (typeof row?.skill === 'string' ? row.skill.trim() : '');

/** The dice formula a `heal` row names, trimmed, when it reads as numbers and dice only; '' when it names none or cannot be rolled. */
function healDiceOf(row) {
  const text = typeof row?.dice === 'string' ? row.dice.trim() : '';
  return text && parseDiceSum(text) ? text : '';
}

/** The limit as the row summary says it: "up to 5 a combat", "once a floor", or ''. */
function limitText(row) {
  const scope = ONCE_PER_TEXT[oncePerOf(row)];
  if (!scope) return '';
  const limit = limitOf(row);
  return limit === 1 ? `once ${scope}` : `up to ${limit} ${scope}`;
}

// Heals Health Bar slots when the event happens (a kill): the holder's by default, or the people the row's `target` and `range`
// reach as a `buff` row's do (a chosen party member). The slots are the row's `value`, or its `dice` rolled when set (`value` is
// then ignored). The effect is applied through `applyHealingBars`, so a crawler who cannot be healed is asked first (the holder);
// the others are skipped and named.
registerCoreKind('eventTriggers', {
  id: 'heal',
  label: 'COG.Rows.Kind.Trigger.heal.Label',
  hint: 'COG.Rows.Kind.Trigger.heal.Hint',
  fields: ['value', 'dice', 'target', 'range', 'oncePer', 'limit'],
  // Healing slots on a kill is a moderate benefit a slot (core p. 159); dice are priced at their average.
  appraise(row, ctx) {
    const dice = healDiceOf(row);
    return pricedAs(Math.round(dice ? averageDiceSum(parseDiceSum(dice)) : wholeValue(row)) * tierLevel('moderate', ctx.prices), 'other');
  },
  scaled: { value: 'whole' },
  apply: {
    // acc: Array<{ type: 'heal', slots, dice?, target?, range?, sourceUuid?, key, label, oncePer, limit }>
    fire(acc, row, ctx) {
      const dice = healDiceOf(row);
      const slots = wholeValue(row);
      if (!dice && slots <= 0) return false;
      // a row that names a target other than Self Only reaches those people; one that does not heals the holder as it always did
      const reach = buffTarget(row) === SELF_TARGET_TAG ? {} : { target: buffTarget(row), range: Math.max(0, Number(row?.range) || 0), sourceUuid: ctx.source?.uuid ?? '' };
      acc.push({ type: 'heal', slots: dice ? 0 : slots, ...(dice ? { dice } : {}), ...reach, ...effectBase(row, ctx) });
    }
  },
  summarize(row) {
    const dice = healDiceOf(row);
    const slots = wholeValue(row);
    const amount = dice ? `${dice} slots` : `${slots} slot${slots === 1 ? '' : 's'}`;
    // 12.43m (Question 4981 a): the reach reads as the Reaches select's label ("One Creature"), not the tag id
    const reachName = (tag) => getTagDefinition(tag)?.label || tag;
    const who = buffTarget(row) === SELF_TARGET_TAG ? '' : ` for ${reachName(buffTarget(row))}`;
    return [`Heal ${amount}${who} on ${row.event || 'kill'}`, limitText(row)].filter(Boolean).join(', ');
  }
});

// Pays the holder gold when the event happens (a kill), added to `system.currency.gold`.
registerCoreKind('eventTriggers', {
  id: 'gold',
  label: 'COG.Rows.Kind.Trigger.gold.Label',
  hint: 'COG.Rows.Kind.Trigger.gold.Hint',
  fields: ['value', 'oncePer', 'limit'],
  // Gold on a kill is a moderate benefit (core p. 159: Mobs dropping Floor gold).
  appraise(row, ctx) { return pricedAs(wholeValue(row) > 0 ? tierLevel('moderate', ctx.prices) : 0, 'other'); },
  scaled: { value: 'whole' },
  apply: {
    // acc: Array<{ type: 'gold', amount, key, label, oncePer, limit }>
    fire(acc, row, ctx) {
      const amount = wholeValue(row);
      if (amount <= 0) return false;
      acc.push({ type: 'gold', amount, ...effectBase(row, ctx) });
    }
  },
  summarize(row) {
    return [`Gain ${wholeValue(row)} gold on ${row.event || 'kill'}`, limitText(row)].filter(Boolean).join(', ');
  }
});

// Lands a debuff on the holder when the event happens (a use of the skill). The debuff is named by its identifier in the row's
// `debuff`; a blank one fires nothing. The effect is applied through `applyCondition`, so immunity and the repeat rule hold.
registerCoreKind('eventTriggers', {
  id: 'debuff',
  label: 'COG.Rows.Kind.Trigger.debuff.Label',
  hint: 'COG.Rows.Kind.Trigger.debuff.Hint',
  fields: ['debuff', 'oncePer', 'limit'],
  apply: {
    // acc: Array<{ type: 'debuff', ref, key, label, oncePer, limit }>
    fire(acc, row, ctx) {
      const ref = debuffRef(row);
      if (!ref) return false;
      acc.push({ type: 'debuff', ref, ...effectBase(row, ctx) });
    }
  },
  // A debuff the holder takes is a drawback: it lowers the price by its level (the unresolved reference is unpriced).
  appraise(row, ctx) {
    const worth = debuffWorth(debuffRef(row), ctx);
    return worth ? appraisal(-worth.level, 'other') : null;
  },
  summarize(row) {
    return [`Gain ${debuffRef(row) || 'a debuff'} on ${row.event || 'use'}`, limitText(row)].filter(Boolean).join(', ');
  }
});

// Lands a catalog buff on the people the row reaches when the event happens (a use of the skill, a kill). The buff is named by
// its identifier in the row's `identifier`, who it reaches by `target` and `range` as an applied buff's row does; a blank
// identifier fires nothing. `fireEventTriggers` lands it through `landBuff` on `gatherBuffRecipients`' result, never asking:
// a doubtful recipient is skipped and named on the trigger's card.
registerCoreKind('eventTriggers', {
  id: 'buff',
  label: 'COG.Rows.Kind.Trigger.buff.Label',
  hint: 'COG.Rows.Kind.Trigger.buff.Hint',
  fields: ['identifier', 'target', 'range', 'oncePer', 'limit'],
  apply: {
    // acc: Array<{ type: 'buff', ref, target, range, sourceUuid, key, label, oncePer, limit }>
    fire(acc, row, ctx) {
      const ref = buffRef(row);
      if (!ref) return false;
      acc.push({
        type: 'buff', ref, target: buffTarget(row), range: Math.max(0, Number(row?.range) || 0),
        sourceUuid: ctx.source?.uuid ?? '', ...effectBase(row, ctx)
      });
    }
  },
  // The buff's own parts, scaled by `conditionShare`: it lands only when the event happens.
  appraise(row, ctx) {
    const buff = buffParts(buffRef(row), ctx);
    return buff ? buff.parts.map((part) => ({ ...part, bonusLevel: part.bonusLevel * ctx.prices.conditionShare })).filter((part) => part.bonusLevel !== 0) : null;
  },
  summarize(row) {
    return [`Gain ${buffRef(row) || 'a buff'} on ${row.event || 'use'}`, limitText(row)].filter(Boolean).join(', ');
  }
});

// Offers the holder a roll of the named skill when the event happens (the check after a kill). The effect is a card with one
// button, posted to the holder's owners and the GM; the click rolls the skill (an untrained one at Rank 0, as any skill) against
// the Unopposed Difficulty with `situation.after_kill` ticked. A blank skill fires nothing.
registerCoreKind('eventTriggers', {
  id: 'check',
  label: 'COG.Rows.Kind.Trigger.check.Label',
  hint: 'COG.Rows.Kind.Trigger.check.Hint',
  fields: ['skill', 'oncePer', 'limit'],
  // An offered Skill check after the event is a minor benefit (core p. 159).
  appraise(row, ctx) { return pricedAs(skillRef(row) ? tierLevel('minor', ctx.prices) : 0, 'other'); },
  apply: {
    // acc: Array<{ type: 'check', offer: true, skill, key, label, oncePer, limit }>
    fire(acc, row, ctx) {
      const skill = skillRef(row);
      if (!skill) return false;
      acc.push({ type: 'check', offer: true, skill, ...effectBase(row, ctx) });
    }
  },
  summarize(row) {
    return [`Roll ${skillRef(row) || 'a skill'} on ${row.event || 'kill'}`, limitText(row)].filter(Boolean).join(', ');
  }
});

// Gives the holder AI Favor when the event happens (a Level gained, a kill). The effect is written through `addAiFavor`, so a
// gain while the day's AI Favor bar is up asks a Rule Break. On `levelUp` the row has no limit.
registerCoreKind('eventTriggers', {
  id: 'aiFavor',
  label: 'COG.Rows.Kind.Trigger.aiFavor.Label',
  hint: 'COG.Rows.Kind.Trigger.aiFavor.Hint',
  fields: ['value', 'oncePer', 'limit'],
  // AI Favor is worth the proposed level a point.
  appraise(row, ctx) { return pricedAs(wholeValue(row) * ctx.prices.aiFavorPoint, 'other'); },
  scaled: { value: 'whole' },
  apply: {
    // acc: Array<{ type: 'aiFavor', amount, key, label, oncePer, limit }>
    fire(acc, row, ctx) {
      const amount = wholeValue(row);
      if (amount <= 0) return false;
      acc.push({ type: 'aiFavor', amount, ...effectBase(row, ctx) });
    }
  },
  summarize(row) {
    return [`Gain ${wholeValue(row)} AI Favor on ${row.event || 'kill'}`, limitText(row)].filter(Boolean).join(', ');
  }
});

// Restores the holder's Health to full when the event happens (the Use of an activated buff). The effect is applied through
// `applyHealingFull`, so a crawler who cannot be healed is asked first. The activation cooldown is its limit.
registerCoreKind('eventTriggers', {
  id: 'healFull',
  label: 'COG.Rows.Kind.Trigger.healFull.Label',
  hint: 'COG.Rows.Kind.Trigger.healFull.Hint',
  fields: [],
  // A crawler's Health is ten Health Bar slots: priced as the `heal` kind at ten slots, a moderate benefit a slot (core p. 159).
  appraise(row, ctx) { return pricedAs(HEALTH_SLOTS * tierLevel('moderate', ctx.prices), 'other'); },
  apply: {
    // acc: Array<{ type: 'healFull', key, label, oncePer, limit }>
    fire(acc, row, ctx) {
      acc.push({ type: 'healFull', ...effectBase(row, ctx) });
    }
  },
  summarize(row) {
    return `Health to full on ${row.event || 'activate'}`;
  }
});

/** The item identifier a `use` row names, trimmed; '' when it names none. */
const useRef = (row) => (typeof row?.identifier === 'string' ? row.identifier.trim() : '');

// 10.99m (D7.5, Contingency): uses one of the holder's own items, named by its identifier, when the event happens (a hit in combat,
// Health Bars at or below `atBars`). The use runs after the event-trigger queue lets go (`event-triggers.mjs`, deferred effects),
// through `useTriggeredItem`. `holds` rides on the effect for the hold (10.99n) to read; nothing here spends it. Unpriced: the worth is the named item's.
registerCoreKind('eventTriggers', {
  id: 'use',
  label: 'COG.Rows.Kind.Trigger.use.Label',
  hint: 'COG.Rows.Kind.Trigger.use.Hint',
  fields: ['identifier', 'holds', 'oncePer', 'limit'],
  appraise() { return null; },
  apply: {
    // acc: Array<{ type: 'use', ref, event, holds, attackerUuid, sourceId, index, key, label, oncePer, limit }>
    fire(acc, row, ctx) {
      const ref = useRef(row);
      if (!ref) return false;
      const attackerUuid = row.event === 'hit' ? String(ctx.context?.damage?.attackerUuid ?? '') : '';
      acc.push({ type: 'use', ref, event: row.event, holds: Math.max(1, Math.trunc(Number(row.holds)) || 1), attackerUuid, sourceId: ctx.source?.id ?? '', index: Number(ctx.index) || 0, ...effectBase(row, ctx) });
    }
  },
  summarize(row) {
    return [`Use ${useRef(row) || 'an item'} on ${row.event || 'kill'}`, limitText(row)].filter(Boolean).join(', ');
  }
});

// The holder dies when the event happens (Self Destruct's own use). The death runs after the event-trigger queue lets go
// (`event-triggers.mjs`, deferred effects), as a self kill: nobody is credited. Unpriced: the worth is the skill's.
registerCoreKind('eventTriggers', {
  id: 'die',
  label: 'COG.Rows.Kind.Trigger.die.Label',
  hint: 'COG.Rows.Kind.Trigger.die.Hint',
  fields: [],
  appraise() { return null; },
  apply: {
    // acc: Array<{ type: 'die', key, label, oncePer, limit }>
    fire(acc, row, ctx) {
      acc.push({ type: 'die', ...effectBase(row, ctx) });
    }
  },
  summarize(row) {
    return `The user dies on ${row.event || 'kill'}`;
  }
});

// Restores the holder's Mana to its maximum when the event happens (the Use of an activated buff). A holder with no Mana is skipped.
registerCoreKind('eventTriggers', {
  id: 'manaFull',
  label: 'COG.Rows.Kind.Trigger.manaFull.Label',
  hint: 'COG.Rows.Kind.Trigger.manaFull.Hint',
  fields: [],
  // A full Mana pool is a moderate benefit, as a full Health restore is a moderate benefit a slot.
  appraise(row, ctx) { return pricedAs(tierLevel('moderate', ctx.prices), 'other'); },
  apply: {
    // acc: Array<{ type: 'manaFull', key, label, oncePer, limit }>
    fire(acc, row, ctx) {
      acc.push({ type: 'manaFull', ...effectBase(row, ctx) });
    }
  },
  summarize(row) {
    return `Mana to full on ${row.event || 'activate'}`;
  }
});
