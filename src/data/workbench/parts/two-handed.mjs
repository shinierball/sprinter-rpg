/**
 * src/data/workbench/parts/two-handed.mjs
 * The two-handed grip: the shortcut for the existing `wieldMode` field (the Hands control beside the Skill has its three
 * values). Any value but one-handed is found and draws the long grip.
 */
import { registerWorkbenchPart } from '../registry.mjs';
import { ONE_HANDED } from '../../../utils/gear/wield-mode.mjs';

registerWorkbenchPart({
  id: 'two-handed',
  group: 'shape',
  createTypes: ['weapon', 'attack'],
  labelKey: 'COG.Workbench.Part.TwoHanded.Label',
  hintKey: 'COG.Workbench.Part.TwoHanded.Hint',
  slot: 'grip',
  nameWordKey: 'COG.Workbench.NameWord.TwoHanded',
  // The hands sentence carries the Hands select (the field is the line's own path).
  lineBlanks: [{ line: 'system.wieldMode', key: 'hands', field: 'system.wieldMode' }],
  add: () => ({ 'system.wieldMode': 'two_handed' }),
  find: (system) => {
    const mode = typeof system?.wieldMode === 'string' ? system.wieldMode : '';
    return mode && mode !== ONE_HANDED ? [{ path: 'system.wieldMode' }] : [];
  },
  remove: () => ({ 'system.wieldMode': ONE_HANDED })
});
