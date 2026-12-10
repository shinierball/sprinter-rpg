/**
 * Rank-break card list actions of the item sheet (live flag `rank-break-any-rank`). The controls carry `data-action` and no
 * `name`, so none posts through the form: Add (`addRankBreak`, `data-rank` from a milestone chip, else the number input
 * `[data-rank-break-new]`), Delete (`deleteRankBreak`, `data-rank-break="<id>"`) and the card toggle (`toggleRankBreak`).
 * Every handler runs with `this` = the item sheet.
 */
import { rankBreakHasEffect } from '../../utils/skill/rank-breaks.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { forcedDeletion } from '../../utils/forced-deletion.mjs';

const OPEN_CLASS = 'cog-rank-break-open';

/** The Rank an Add control asks for: a whole number of 1 or more, else null. */
function requestedRank(sheet, target) {
  const raw = target.dataset.rank ?? sheet.element?.querySelector?.('[data-rank-break-new]')?.value;
  const rank = Math.trunc(Number(raw));
  return String(raw ?? '').trim() !== '' && Number.isFinite(rank) && rank >= 1 ? rank : null;
}

export const RANK_BREAK_ACTIONS = {
  /** Add one break at the chosen Rank under a new stable id; the schema fills the rest. */
  async addRankBreak(event, target) {
    if (!this.isEditable) return;
    const rank = requestedRank(this, target);
    if (rank === null) return;
    await this.item.update({ [`system.rankBreaks.${foundry.utils.randomID()}`]: { rank } });
  },

  /** Delete one stored break; a break that does something asks first. */
  async deleteRankBreak(event, target) {
    if (!this.isEditable) return;
    const id = target.dataset.rankBreak;
    const stored = this.item.system?.rankBreaks;
    if (!id || !stored || !Object.hasOwn(stored, id)) return;
    if (rankBreakHasEffect(stored[id])) {
      const yes = await foundry.applications.api.DialogV2.confirm({
        window: { title: game.i18n.localize('COG.AbilitySheet.RankBreaks.DeleteConfirmTitle') },
        content: `<p>${escapeAttr(game.i18n.localize('COG.AbilitySheet.RankBreaks.DeleteConfirm'))}</p>`,
        rejectClose: false
      });
      if (!yes) return;
    }
    this._rankBreaksOpen?.delete(id);
    await this.item.update({ [`system.rankBreaks.${id}`]: forcedDeletion() });
  },

  /** Show or hide one card's fields. The state lives on the sheet (per viewer, lost on close), never on the item. */
  toggleRankBreak(event, target) {
    const id = target.dataset.rankBreak;
    const stored = this.item.system?.rankBreaks;
    if (!id || !stored || !Object.hasOwn(stored, id)) return;
    this._rankBreaksOpen ??= new Map();
    const open = !(this._rankBreaksOpen.get(id) ?? !rankBreakHasEffect(stored[id]));
    this._rankBreaksOpen.set(id, open);
    const card = target.closest?.('[data-rank-break-card]');
    card?.querySelector('.cog-rank-break-body')?.toggleAttribute('hidden', !open);
    card?.querySelector('.cog-chevron')?.classList.toggle(OPEN_CLASS, open);
    target.setAttribute('aria-expanded', String(open));
  }
};
