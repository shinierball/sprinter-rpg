/**
 * The three actions the shared pick list (`templates/items/parts/pick-list.hbs`) names: an Add select, a custom entry's
 * button and a chip's remove link. A chip carries only its list key (`data-list`), so one handler per action routes by it:
 * the actor's tags on the Identity stage, a rider or form-lock list of the attack card the control sits in on the Attacks stage.
 */
import { ATTACK_RIDER_LISTS, ATTACK_LOCK_LISTS, ATTACK_TYPE_LIST, REACTION_CONDITION_LISTS } from '../../../data/mob-creator/draft.mjs';
import { MOB_CREATOR_V2_FORM } from '../form.mjs';

/** The pick list key of the actor's tags. */
export const TAG_LIST = 'actorTags';

/** The pick list key of the mob's nature (the afflictions it is made with). */
export const NATURE_LIST = 'mobNature';

/** The attack row a pick-list control belongs to, from the card around it. */
const attackIndex = (target) => Number(target?.closest?.(MOB_CREATOR_V2_FORM.rows.attacks.card)?.dataset?.index);

/** The trait row a reaction-condition control belongs to, from the card around it. */
const traitIndex = (target) => Number(target?.closest?.(MOB_CREATOR_V2_FORM.rows.traits.card)?.dataset?.index);

/** Add `value` to the list a control names; returns whether the draft took it. */
function addTo(app, list, value, target) {
  if (list === TAG_LIST) return app.draft.addTag(value);
  if (list === NATURE_LIST) return app.draft.addNature(value);
  if (list === ATTACK_TYPE_LIST) return app.draft.addDamageType(attackIndex(target), value);
  if (Object.hasOwn(ATTACK_RIDER_LISTS, list)) return app.draft.addRider(attackIndex(target), list, value);
  if (Object.hasOwn(ATTACK_LOCK_LISTS, list)) return app.draft.addLockTag(attackIndex(target), list, value);
  if (Object.hasOwn(REACTION_CONDITION_LISTS, list)) return app.draft.addReactionTag(traitIndex(target), list, value);
  return false;
}

export const PICK_LIST_ACTIONS = Object.freeze({
  /** The Add select (a change): the chosen option's `data-list` names the list. */
  async addPick(event, target) {
    const option = target?.selectedOptions?.[0] ?? [...(target?.querySelectorAll?.('option') ?? [])].find((o) => o.selected);
    if (!option?.value || !addTo(this, option.dataset?.list, option.value, target)) return;
    await this.render({ parts: this._parts() });
  },
  /** The custom entry's button, beside its text box. */
  async addCustomPick(event, target) {
    const input = target?.closest?.('[data-custom-entry]')?.querySelector('input');
    const list = target?.dataset?.list;
    if (!input || !addTo(this, list, input.value, target)) return;
    input.value = '';
    await this.render({ parts: this._parts() });
  },
  /** A chip's remove link. */
  async removePick(event, target) {
    const list = target?.dataset?.list;
    const value = target?.dataset?.value;
    const taken = list === TAG_LIST ? this.draft.removeTag(value)
      : list === NATURE_LIST ? this.draft.removeNature(value)
      : list === ATTACK_TYPE_LIST ? this.draft.removeDamageType(attackIndex(target), value)
      : Object.hasOwn(REACTION_CONDITION_LISTS, list) ? this.draft.removeReactionTag(traitIndex(target), list, value)
      : Object.hasOwn(ATTACK_LOCK_LISTS, list) ? this.draft.removeLockTag(attackIndex(target), list, value)
      : this.draft.removeRider(attackIndex(target), list, value);
    if (!taken) return;
    await this.render({ parts: this._parts() });
  }
});
