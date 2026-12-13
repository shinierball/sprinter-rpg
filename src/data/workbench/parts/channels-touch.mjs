/**
 * src/data/workbench/parts/channels-touch.mjs
 * Channels Touch: the tag `weaponProp.channels_touch`, which carries its wielder's touch Spells and Skills out to the
 * weapon's own reach.
 */
import { WEAPON_PROP_CHANNELS_TOUCH as CHANNELS_TAG } from '../../rules/attack-situation-rules.mjs';
import { registerWorkbenchPart } from '../registry.mjs';

registerWorkbenchPart({
  id: 'channels-touch',
  group: 'shape',
  createTypes: ['weapon', 'attack'],
  labelKey: 'COG.Workbench.Part.ChannelsTouch.Label',
  hintKey: 'COG.Workbench.Part.ChannelsTouch.Hint',
  slot: 'tip',
  nameWordKey: 'COG.Workbench.NameWord.ChannelsTouch',
  add: (system) => {
    const tags = Array.isArray(system?.tags) ? [...system.tags] : [];
    return { 'system.tags': tags.includes(CHANNELS_TAG) ? tags : [...tags, CHANNELS_TAG] };
  },
  find: (system) => (Array.isArray(system?.tags) && system.tags.includes(CHANNELS_TAG) ? [{ path: 'system.tags' }] : []),
  remove: (system) => ({ 'system.tags': (Array.isArray(system?.tags) ? system.tags : []).filter((tag) => tag !== CHANNELS_TAG) })
});
