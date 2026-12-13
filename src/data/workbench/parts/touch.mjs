/**
 * src/data/workbench/parts/touch.mjs
 * Touch: a spell or Skill delivered by touch reaches an adjacent creature (core p. 202). Writes the field the
 * sheet's Delivery select holds. Touch wins over a range (Question 5200 a), so the part clears `rangeFeet`; the Range part
 * switches the delivery back to `target`.
 */
import { TOUCH_DELIVERY } from '../../tag-vocabulary.mjs';
import { registerWorkbenchPart } from '../registry.mjs';

registerWorkbenchPart({
  id: 'touch',
  group: 'shape',
  createTypes: ['spell', 'skill'],
  labelKey: 'COG.Workbench.Ability.Part.Touch.Label',
  hintKey: 'COG.Workbench.Ability.Part.Touch.Hint',
  slot: 'tip',
  mark: { kind: 'sparkle', colour: 'neutral' },
  add: () => ({ 'system.delivery': TOUCH_DELIVERY, 'system.rangeFeet': 0 }),
  find: (system) => (system?.delivery === TOUCH_DELIVERY ? [{ path: 'system.delivery' }] : []),
  remove: () => ({ 'system.delivery': 'target' })
});
