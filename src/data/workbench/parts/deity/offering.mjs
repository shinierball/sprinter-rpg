/**
 * src/data/workbench/parts/deity/offering.mjs
 * The deity's offering parts (group `offering`): what the god asks of a worshipper each day. Three ways to say it (words, gold, or
 * nothing), all writing `system.offering`; adding words or gold afterwards writes `required: true` again and nothing is refused.
 */
import { localiseKey as t } from '../../../../utils/lang-text.mjs';
import { registerWorkbenchPart } from '../../registry.mjs';

/** The gold a new gold offering asks for; its blank edits it. */
const OFFERING_START_GOLD = 10;

const REQUIRED = 'system.offering.required';
const TEXT = 'system.offering.text';
const GOLD = 'system.offering.gold';
const asks = (system) => system?.offering?.required !== false;

/** The one stored field a part's blank edits (the place is that field, so no `<place>.<key>` path applies). */
const ownBlank = (key, path, read) => ({
  blankValue: (system, place, name) => (name === key ? read(system) : undefined),
  setBlank: (system, place, name, to) => (name === key ? { [path]: key === 'amount' ? Math.max(0, Math.trunc(Number(to)) || 0) : String(to ?? '') } : undefined)
});

const offeringPart = (def) => registerWorkbenchPart({
  group: 'offering',
  createTypes: ['deity'],
  slot: 'strike',
  labelKey: `COG.Workbench.Deity.Part.${def.label}.Label`,
  hintKey: `COG.Workbench.Deity.Part.${def.label}.Hint`,
  ...def.part
});

offeringPart({
  label: 'OfferingWords',
  part: {
    id: 'offering.words',
    mark: { kind: 'flame', colour: 'fire' },
    blanks: ['words'],
    ...ownBlank('words', TEXT, (system) => system?.offering?.text ?? ''),
    add: () => ({ [REQUIRED]: true, [TEXT]: t('COG.Workbench.Deity.OfferingStart') }),
    find: (system) => (asks(system) && String(system?.offering?.text ?? '').trim() ? [{ path: TEXT }] : []),
    remove: () => ({ [TEXT]: '' })
  }
});

offeringPart({
  label: 'OfferingGold',
  part: {
    id: 'offering.gold',
    mark: { kind: 'coin', colour: 'gold', each: true },
    blanks: ['amount'],
    ...ownBlank('amount', GOLD, (system) => system?.offering?.gold ?? 0),
    add: () => ({ [REQUIRED]: true, [GOLD]: OFFERING_START_GOLD }),
    find: (system) => (asks(system) && Number(system?.offering?.gold) > 0 ? [{ path: GOLD }] : []),
    remove: () => ({ [GOLD]: 0 })
  }
});

// No mark: the `bare` draw option draws the empty plate. A part needs a slot from the list, so it has `strike`.
offeringPart({
  label: 'OfferingNone',
  part: {
    id: 'offering.none',
    add: () => ({ [REQUIRED]: false }),
    find: (system) => (system?.offering?.required === false ? [{ path: REQUIRED }] : []),
    remove: () => ({ [REQUIRED]: true })
  }
});
