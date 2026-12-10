/**
 * src/apps/workbench/kinds/rank-break-cards.mjs
 * The Rank-break card of the spell, Skill and attack windows (`cards` of the glue, 10.57a4): the sheet's own Rank-break card
 * (`rank-break-item.hbs`) under the sentence of each entry of `system.rankBreaks`. One list for the three kinds, so the card and its
 * x are written once. The sheet's context already holds `rankBreakCards` (`buildRankBreakCards`), so the card reads what the sheet's
 * card reads.
 */
import { SYSTEM_PATH } from '../../../constants.mjs';
import { forcedDeletion } from '../../../utils/forced-deletion.mjs';

const RANK_BREAK_CARD = `${SYSTEM_PATH}/templates/items/parts/workbench-rank-break-card.hbs`;

/** The map's path; a sentence at `<prefix><id>` is one break's card. */
const RANK_BREAKS_PREFIX = 'system.rankBreaks.';

/** The glue's `cards` for a kind that stores Rank breaks. */
export const RANK_BREAK_CARDS = Object.freeze([{
  prefix: RANK_BREAKS_PREFIX,
  partial: RANK_BREAK_CARD,
  /** A break with several effects is several Rank parts: each is a chip under its sentence. */
  chips: true,
  entries: (context) => (Array.isArray(context.rankBreakCards) ? context.rankBreakCards : []),
  /** The x of the sentence: the break goes, as the sheet's own delete writes it. */
  remove: (system, path) => ({ [String(path)]: forcedDeletion() })
}]);
