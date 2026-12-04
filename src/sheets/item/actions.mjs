/** The item sheet's edit actions: every click action that changes the item (use actions are in `actions-use.mjs`). */
import { TIMING_ACTIONS } from './actions-timing.mjs';
import { DEITY_EFFECT_ACTIONS } from './deity-effects.mjs';
import { TAG_ACTIONS } from './actions-tags.mjs';
import { LIST_ACTIONS } from './actions-lists.mjs';
import { WEAPON_ACTIONS } from './actions-weapon.mjs';
import { FINDING_ACTIONS } from './context-findings.mjs';
import { TRANSFORM_ACTIONS } from './actions-transform.mjs';
import { APPLIED_BUFF_ACTIONS } from './actions-applied-buffs.mjs';
import { DEBUFF_TIMER_ACTIONS } from './actions-debuff-timers.mjs';
import { ROW_ACTIONS } from './actions-rows.mjs';
import { OUTCOME_ACTIONS } from './actions-outcomes.mjs';
import { SPECIALTY_ACTIONS } from './actions-specialty.mjs';
import { ADVANCEMENT_ACTIONS } from './actions-advancement.mjs';
import { AS_TRIGGER_ACTIONS } from './actions-as-triggers.mjs';
import { BLUEPRINT_ACTIONS } from './actions-blueprint.mjs';
import { LOOT_BOX_ACTIONS } from './actions-loot-box.mjs';
import { COPY_BLUEPRINT_ACTIONS } from './actions-copy-blueprint.mjs';
import { POOP_ACTIONS } from './actions-poop.mjs';
import { RANK_BREAK_ACTIONS } from './actions-rank-breaks.mjs';
import { TRAP_ACTIONS } from './actions-trap.mjs';
import { RECIPE_BOOK_ACTIONS } from './actions-recipe-book.mjs';
import { WRITE_RECIPE_ACTIONS } from './actions-write-recipe.mjs';

/** The patron sheet's one action: unlink the actor the patron is. */
const PATRON_ACTIONS = {
  async clearPatronActor() {
    if (this.isEditable) await this.item.update({ 'system.actorUuid': '' });
  }
};

/** The gold value's Auto button: the price goes back to being worked out. */
const VALUE_ACTIONS = {
  async resetItemValue() {
    if (this.isEditable && globalThis.game?.user?.isGM) await this.item.update({ 'system.value': 0, 'system.valueSet': false });
  }
};

export const ITEM_EDIT_ACTIONS = {
  ...TAG_ACTIONS, ...LIST_ACTIONS, ...WEAPON_ACTIONS, ...FINDING_ACTIONS, ...ROW_ACTIONS, ...OUTCOME_ACTIONS, ...AS_TRIGGER_ACTIONS,
  ...APPLIED_BUFF_ACTIONS, ...DEBUFF_TIMER_ACTIONS, ...SPECIALTY_ACTIONS, ...ADVANCEMENT_ACTIONS, ...COPY_BLUEPRINT_ACTIONS, ...POOP_ACTIONS, ...TIMING_ACTIONS,
  ...BLUEPRINT_ACTIONS, ...LOOT_BOX_ACTIONS, ...TRANSFORM_ACTIONS, ...DEITY_EFFECT_ACTIONS, ...PATRON_ACTIONS, ...RANK_BREAK_ACTIONS, ...TRAP_ACTIONS,
  ...RECIPE_BOOK_ACTIONS, ...VALUE_ACTIONS, ...WRITE_RECIPE_ACTIONS
};
