/**
 * src/data/workbench/kinds/loot.mjs
 * The twelve loot kinds (10.60 sections 6.2, 6.2.1; Questions 3960 (c), 4540 (a)): one Workbench kind per loot create type, all
 * registered from the one table below. Every one has the same drawing options, noun, "Start from" and `redirect`; what differs is its bin
 * (`groups`) and its drawing (`fallbackShape`), so no loot drawing needs a `matches`. Offered only while the live flag
 * `workbench-effects` is on. The window's side (the strip's type select and spell control) is `src/apps/workbench/kinds/loot.mjs`.
 */
import { liveFlag } from '../../../utils/live-flags.mjs';
import { itemCategoryOf } from '../../../utils/gear/item-category.mjs';
import { LOOT_TYPE_CHOICES, lootTypeLabel, isScratchLootType } from '../../../models/items/loot-model.mjs';
import { lootCreateType, LOOT_CREATE_TYPES, lootTypeOfCreateType } from '../../builders/loot-create-types.mjs';
import { registerWorkbenchKind } from '../kinds.mjs';
import { BOTTLE } from '../shapes/loot/bottle.mjs';
import { SACK } from '../shapes/loot/sack.mjs';

/** The example set whose loot "Start from one like it" lists first (`src/content/specs/examples/sets.mjs`; 10.60g adds it). */
const STARTING_POINT_SET = 'prop-bench';

/** The most charges notches or dots a drawing shows, and the most stars on a scroll's seal. */
const MAX_CHARGE_MARKS = 9;
const MAX_RANK_STARS = 5;

/** The only reader of the flag for the loot kinds (rail 13: one flag, read in one small function). */
function effectsFlagOn() {
  return liveFlag('workbench-effects');
}

/**
 * Each loot type's bin (section 6.2's table): the groups its parts are listed in, and the drawing. The box's and the trap's groups
 * are filled by 10.60e, the use parts' by 10.60d1b. Every loot type not listed has no part: the empty bin. Drawings other than the
 * bottle are the sack until 10.60d2.
 */
const USES_BIN = Object.freeze(['uses', 'fields']);
const BINS = Object.freeze({
  consumable: { groups: USES_BIN, shape: BOTTLE },
  potion: { groups: USES_BIN, shape: BOTTLE },
  scroll: { groups: USES_BIN, shape: SACK },
  wand: { groups: USES_BIN, shape: SACK },
  scratch_ticket: { groups: ['uses'], shape: SACK },
  box: { groups: ['rewards'], shape: SACK },
  trap: { groups: ['springs'], shape: SACK }
});

/**
 * What a draft says that changes a loot drawing, one function for every loot kind (a kind's drawing reads only the keys it draws):
 * `random` (a random pick, or a ticket), `charges` and `rank` (capped), `tier` and `sealed` (a box), `potion`.
 * @param {object} system the draft's `system`
 * @returns {{ random: boolean, charges: number, rank: number, tier: string, potion: boolean, sealed: boolean }}
 */
function lootDrawOptions(system) {
  const lootType = String(system?.lootType ?? '').trim();
  const whole = (value, cap) => Math.min(cap, Math.max(0, Math.trunc(Number(value)) || 0));
  return {
    random: isScratchLootType(lootType) || String(system?.executionMode ?? '').toLowerCase().trim() === 'random',
    charges: whole(system?.charges?.max, MAX_CHARGE_MARKS),
    rank: lootType === 'scroll' ? whole(system?.spellRank, MAX_RANK_STARS) : 0,
    tier: lootType === 'box' ? String(system?.box?.tier ?? '') : '',
    potion: lootType === 'potion',
    sealed: lootType === 'box' && system?.box?.whenEmpty === 'keep'
  };
}

for (const createType of LOOT_CREATE_TYPES) {
  const lootType = lootTypeOfCreateType(createType);
  const { labelKey } = LOOT_TYPE_CHOICES.find((choice) => choice.value === lootType);
  const bin = BINS[lootType] ?? { groups: [], shape: SACK };
  registerWorkbenchKind({
    createType,
    typeLabel: labelKey,
    /** Every loot window hands Advanced the setup kind `loot`; the way back is redirected by `lootType`. */
    setupKind: 'loot',
    available: effectsFlagOn,
    groups: bin.groups,
    fallbackShape: bin.shape,
    drawOptions: lootDrawOptions,
    /** The loot type's word ("Potion", "Wand", "Loot box") is the suggested name's last word. */
    nameNoun: (system) => lootTypeLabel(system?.lootType),
    /**
     * A seed that names another loot type opens that type's window (a hand-back from Advanced, a copy of another loot item). A seed
     * with no loot type has no opinion, so a new draft keeps the window it was opened on.
     */
    redirect(seed) {
      const named = String(seed?.system?.lootType ?? '').trim();
      const target = named ? lootCreateType(named) : createType;
      return target === createType ? null : target;
    },
    words: {
      title: 'COG.Workbench.Loot.Title',
      stageHint: 'COG.Workbench.Loot.StageHint',
      startHint: 'COG.Workbench.Loot.StartHint',
      startStarted: 'COG.Workbench.Loot.StartStarted',
      startNotItem: 'COG.Workbench.Loot.StartNotItem',
      noTarget: 'COG.Workbench.Loot.NoTarget',
      drawing: 'COG.Workbench.Loot.Drawing',
      nameFallback: 'COG.Workbench.Loot.NameFallback'
    },
    /** One rule for every loot window: any loot starts a draft, whatever its type (the switch then moves it to its own window). */
    startFrom: {
      library: 'items',
      options: { activeCategory: itemCategoryOf({ type: 'loot', system: { lootType } }), listFirstSet: STARTING_POINT_SET },
      accepts: (data) => data?.type === 'loot'
    }
  });
}
