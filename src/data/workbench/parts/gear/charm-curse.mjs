/**
 * src/data/workbench/parts/gear/charm-curse.mjs
 * The gear kind's Charm and Curse (10.58 section 6): a buff or a debuff the item keeps on its wearer while it is equipped
 * (`system.persistentBuffs`, `system.persistentDebuffs`, one identifier per element). One part each, with a pick blank, not a family
 * per buff. A world with none of the kind writes nothing and says so.
 */
import { registerWorkbenchPart } from '../../registry.mjs';
import { stringListPart } from '../string-list.mjs';

const firstBuff = (ctx) => String(ctx?.buffs?.[0]?.value ?? '');
const firstDebuff = (ctx) => String(ctx?.debuffs?.[0]?.value ?? '');

registerWorkbenchPart({
  id: 'charm',
  group: 'fields',
  createTypes: ['gear'],
  labelKey: 'COG.Workbench.Gear.Part.Charm.Label',
  hintKey: 'COG.Workbench.Gear.Part.Charm.Hint',
  slot: 'tip',
  mark: { kind: 'rays', colour: 'gold' },
  ...stringListPart('system.persistentBuffs', 'buff', firstBuff, 'COG.Workbench.Gear.Note.NoBuffInWorld')
});

registerWorkbenchPart({
  id: 'curse',
  group: 'fields',
  createTypes: ['gear'],
  labelKey: 'COG.Workbench.Gear.Part.Curse.Label',
  hintKey: 'COG.Workbench.Gear.Part.Curse.Hint',
  slot: 'tip',
  mark: { kind: 'wisp', colour: 'necrotic' },
  ...stringListPart('system.persistentDebuffs', 'debuff', firstDebuff, 'COG.Workbench.Gear.Note.NoDebuffInWorld')
});
