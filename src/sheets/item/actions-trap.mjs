/**
 * The Trap part's actions (`templates/items/parts/trap.hbs`): the kind and concealment selects and the magical switch, which
 * write tags, and "Fill from kind". The debuff lists and the avoid and disarm queries use the shared pick-list and tag-query
 * actions. Every handler runs with `this` = the item sheet.
 */
import { TRAP_KINDS, TRAP_CONCEALMENT } from '../../data/rules/obstacle-rules.mjs';
import { TRAP_TAGS } from '../../data/tag-vocabulary.mjs';
import { trapKindOf, trapStarterPatch } from './context-trap.mjs';

/** The tag families the selects write: the registry and tag prefix of each. */
const TAG_FAMILIES = Object.freeze({
  kind: { registry: TRAP_KINDS, prefix: TRAP_TAGS.kindPrefix },
  concealment: { registry: TRAP_CONCEALMENT, prefix: TRAP_TAGS.concealmentPrefix }
});

const tagsOf = (item) => (Array.isArray(item.system?.tags) ? [...item.system.tags] : []);

export const TRAP_ACTIONS = {
  /** Change action on the unnamed kind or concealment select (`data-trap-tag`): swap that family's tag for the chosen one. */
  async setTrapTag(event, target) {
    if (!this.isEditable) return;
    const family = Object.hasOwn(TAG_FAMILIES, target?.dataset?.trapTag) ? TAG_FAMILIES[target.dataset.trapTag] : null;
    const id = String(target?.value ?? '');
    if (!family || !Object.hasOwn(family.registry, id)) return;
    const tags = tagsOf(this.item).filter((tag) => !tag.startsWith(family.prefix));
    tags.push(`${family.prefix}${id}`);
    await this.item.update({ 'system.tags': tags });
  },

  /** Change action on the unnamed magical checkbox. */
  async toggleTrapMagical(event, target) {
    if (!this.isEditable) return;
    const tags = tagsOf(this.item).filter((tag) => tag !== TRAP_TAGS.magical);
    if (target?.checked) tags.push(TRAP_TAGS.magical);
    await this.item.update({ 'system.tags': tags });
  },

  /** Give the trap its kind's starting fields wherever it still has the default. */
  async fillTrapFromKind() {
    if (!this.isEditable) return;
    const patch = trapStarterPatch(this.item.system.trap, trapKindOf(this.item.system));
    if (Object.keys(patch).length) await this.item.update(patch);
  }
};
