/**
 * src/data/workbench/parts/gear/aura-buff.mjs
 * The gear kind's "Aura grants a buff" (10.58 section 6): a buff the aura gives to the allies inside it (`system.aura.grantedBuffs`,
 * one element per buff). It is a part of its own, not a drop on the aura's line, because a drop would need one chip per buff.
 * With no aura on the draft it switches one on; an aura that affects only enemies is widened to both, since an aura buff reaches
 * allies only (the same widening a gem dropped on the aura makes).
 */
import { registerWorkbenchPart } from '../../registry.mjs';
import { AURA_SWITCH_KEY, isAuraSwitchedOn } from '../../../../utils/area/aura-config.mjs';
import { AURA_START_RADIUS_FEET } from '../aura.mjs';
import { stringListPart } from '../string-list.mjs';

const LIST = 'system.aura.grantedBuffs';
const NO_BUFF_NOTE = 'COG.Workbench.Gear.Note.NoBuffInWorld';

const first = (ctx) => String(ctx?.buffs?.[0]?.value ?? '');
const auraOn = (system) => isAuraSwitchedOn({ type: 'gear', system });
const enemiesOnly = (system) => auraOn(system) && system.aura?.targetFilter === 'enemies';

const list = stringListPart(LIST, 'buff', first, NO_BUFF_NOTE);

registerWorkbenchPart({
  id: 'aura-buff',
  group: 'fields',
  createTypes: ['gear'],
  labelKey: 'COG.Workbench.Gear.Part.AuraBuff.Label',
  hintKey: 'COG.Workbench.Gear.Part.AuraBuff.Hint',
  slot: 'ring',
  mark: { kind: 'gift', colour: 'gold' },
  ...list,
  // A world with no buff writes nothing at all, not even the aura switch.
  add: (system, ctx) => {
    if (!first(ctx)) return {};
    const switchOn = auraOn(system) ? {} : { [`system.aura.${AURA_SWITCH_KEY}`]: true, 'system.aura.radius': AURA_START_RADIUS_FEET, 'system.aura.targetFilter': 'allies' };
    return { ...list.add(system, ctx), ...switchOn, ...(enemiesOnly(system) ? { 'system.aura.targetFilter': 'both' } : {}) };
  },
  addNote: (system, ctx) => {
    if (!first(ctx)) return NO_BUFF_NOTE;
    if (!auraOn(system)) return 'COG.Workbench.Gear.Note.AuraSwitchedOn';
    return enemiesOnly(system) ? 'COG.Workbench.Gear.Note.AuraWidened' : '';
  }
});
