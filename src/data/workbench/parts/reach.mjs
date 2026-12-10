/**
 * src/data/workbench/parts/reach.mjs
 * Reach: the descriptive tag `weaponProp.reach` that the attack-situation rules read. Never `weaponGroup.reach`, which makes
 * the weapon match the Skills of the Reach group.
 */
import { WEAPON_PROP_REACH as REACH_TAG } from '../../rules/attack-situation-rules.mjs';
import { registerWorkbenchPart } from '../registry.mjs';

registerWorkbenchPart({
  id: 'reach',
  group: 'shape',
  createTypes: ['weapon', 'attack'],
  labelKey: 'COG.Workbench.Part.Reach.Label',
  hintKey: 'COG.Workbench.Part.Reach.Hint',
  slot: 'grip',
  nameWordKey: 'COG.Workbench.NameWord.Reach',
  add: (system) => {
    const tags = Array.isArray(system?.tags) ? [...system.tags] : [];
    return { 'system.tags': tags.includes(REACH_TAG) ? tags : [...tags, REACH_TAG] };
  },
  find: (system) => (Array.isArray(system?.tags) && system.tags.includes(REACH_TAG) ? [{ path: 'system.tags' }] : []),
  remove: (system) => ({ 'system.tags': (Array.isArray(system?.tags) ? system.tags : []).filter((tag) => tag !== REACH_TAG) })
});
