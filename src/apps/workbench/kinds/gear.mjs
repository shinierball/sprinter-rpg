/**
 * src/apps/workbench/kinds/gear.mjs
 * The gear's side of its Workbench kind: the slot select (the sheet's own input over the draft, which picks the drawing, the noun and
 * the slot limit), the lists its parts read, and the damage type list without the weapon's "Skill's own" choice.
 */
import { SYSTEM_PATH } from '../../../constants.mjs';
import { gearSetTag } from '../../../data/tag-vocabulary.mjs';
import { gearSetsInOrder } from '../../../data/rules/gear-sets.mjs';
import { localiseKey as t } from '../../../utils/lang-text.mjs';
import { setIdsOfItem } from '../../../utils/gear/gear-sets.mjs';
import { configuredDamageTypes } from '../../../utils/ui/field-options.mjs';
import { registerWorkbenchControls } from '../kinds.mjs';
import { buffs, skills, deities } from '../catalogs.mjs';
import { outcomeCards } from './outcome-cards.mjs';

registerWorkbenchControls('gear', {
  partials: [
    `${SYSTEM_PATH}/templates/items/parts/gear/slot-select.hbs`,
    `${SYSTEM_PATH}/templates/items/parts/workbench-gear-set-control.hbs`
  ],
  /**
   * The sheet's context already holds `gearSlotOptions` (`buildGearContext`, run by `prepareItemContext`); this adds the Set blank:
   * a select over every set (registered and the world's), on the draft's own set.
   */
  context(context, host) {
    const current = setIdsOfItem(host)[0] ?? '';
    const sets = gearSetsInOrder();
    // A draft whose set has no definition keeps its tag choosable, as the sheet's pills do.
    const options = [{ value: '', label: t('COG.GearSets.Workbench.NoSet'), selected: !current }];
    if (current && !sets.some((def) => def.id === current)) options.push({ value: gearSetTag(current), label: current, selected: true });
    for (const def of sets) options.push({ value: gearSetTag(def.id), label: def.label, selected: def.id === current });
    context.gearSetControl = { label: t('COG.GearSets.Workbench.Set'), hint: t('COG.GearSets.Workbench.SetHint'), options };
  },
  /**
   * The lists gear's parts read from `ctx`: the buffs, Skills and deities a charm, a gem or a use names (the debuffs and damage types are in every window's base),
   * and the draft's sets that have a definition, for the "With n pieces" chips.
   */
  catalogs: (context) => ({
    buffs: buffs(context),
    skills: skills(context),
    deities: deities(),
    gearSets: (context.gearSets?.sets ?? []).filter((set) => set.size).map(({ id, label, size }) => ({ id, label, size }))
  }),
  actions: {
    /** The Set select changed: the draft belongs to that set alone ('' for none); its other tags stay. */
    async setGearSet(app, event, target) {
      const own = new Set(setIdsOfItem(app.host).map(gearSetTag));
      const tags = (app.host.toObject().system?.tags ?? []).filter((tag) => !own.has(tag));
      const picked = String(target.value ?? '');
      await app.host.update({ 'system.tags': picked ? [...tags, picked] : tags });
    }
  },
  /** The card under a heal, a buff and every other outcome row (10.60d1b's card; gear's weights are left alone). */
  cards: outcomeCards({ rebalance: false }),
  /** Gear has no Skill whose damage a blank could fall back on: a damage type is always one of the world's. */
  blankOptions: { damageTypes: () => configuredDamageTypes().map((type) => ({ value: type, label: type })) }
});
