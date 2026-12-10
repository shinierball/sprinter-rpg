/**
 * src/data/workbench/kinds/loot.mjs
 * The twelve loot kinds (10.60 sections 6.2, 6.2.1; Questions 3960 (c), 4540 (a)): one Workbench kind per loot create type, all
 * registered from the one table below. Every one has the same drawing options, noun, "Start from" and `redirect`; what differs is its bin
 * (`groups`) and its drawing (`fallbackShape`), so no loot drawing needs a `matches`. The window's side (the strip's type select and
 * spell control) is `src/apps/workbench/kinds/loot.mjs`.
 */
import { TRAP_LOOT_TYPE } from '../../tag-vocabulary.mjs';
import { itemCategoryOf } from '../../../utils/gear/item-category.mjs';
import { LOOT_TYPE_CHOICES, lootTypeLabel, isScratchLootType, isBlueprintLootType } from '../../../models/items/loot-model.mjs';
import { lootCreateType, LOOT_CREATE_TYPES, lootTypeOfCreateType } from '../../builders/loot-create-types.mjs';
import { registerWorkbenchKind } from '../kinds.mjs';
import { BOTTLE } from '../shapes/loot/bottle.mjs';
import { SACK } from '../shapes/loot/sack.mjs';
import { SCROLL } from '../shapes/loot/scroll.mjs';
import { WAND } from '../shapes/loot/wand.mjs';
import { TICKET } from '../shapes/loot/ticket.mjs';
import { LOOT_BOX } from '../shapes/loot/box.mjs';
import { TRAP } from '../shapes/loot/trap.mjs';
import { BOOK } from '../shapes/loot/book.mjs';

/** The example set whose loot "Start from one like it" lists first (`src/content/specs/examples/sets.mjs`; 10.60g adds it). */
const STARTING_POINT_SET = 'prop-bench';

/** The most charges notches or dots a drawing shows, and the most stars on a scroll's seal. */
const MAX_CHARGE_MARKS = 9;
const MAX_RANK_STARS = 5;
/** The most scratch panels a ticket draws (one per outcome). */
const MAX_TICKET_PANELS = 6;

/**
 * Each loot type's bin (section 6.2's table): the groups its parts are listed in, and the drawing. The box's and the trap's groups
 * are filled by 10.60e, the use parts' by 10.60d1b. Every loot type not listed has no part: the empty bin, and the sack unless the
 * table below names its drawing.
 */
const USES_BIN = Object.freeze(['uses', 'fields']);
const BINS = Object.freeze({
  consumable: { groups: USES_BIN, shape: BOTTLE },
  potion: { groups: USES_BIN, shape: BOTTLE },
  scroll: { groups: USES_BIN, shape: SCROLL },
  wand: { groups: USES_BIN, shape: WAND },
  scratch_ticket: { groups: ['uses'], shape: TICKET },
  box: { groups: ['rewards'], shape: LOOT_BOX },
  trap: { groups: ['springs'], shape: TRAP },
  blueprint: { groups: [], shape: BOOK },
  recipe_book: { groups: [], shape: BOOK }
});

/**
 * What a draft says that changes a loot drawing, one function for every loot kind (a kind's drawing reads only the keys it draws):
 * `random` (a random pick, or a ticket), `charges` and `rank` (capped), `tier` and `sealed` (a box), `potion`, `outcomes`
 * (a ticket's panels) and `blueprint` (the book is one rolled sheet).
 * @param {object} system the draft's `system`
 * @returns {{ random: boolean, charges: number, rank: number, tier: string, potion: boolean, sealed: boolean, outcomes: number, blueprint: boolean }}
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
    sealed: lootType === 'box' && system?.box?.whenEmpty === 'keep',
    outcomes: isScratchLootType(lootType) ? whole(Array.isArray(system?.outcomes) ? system.outcomes.length : 0, MAX_TICKET_PANELS) : 0,
    blueprint: isBlueprintLootType(lootType)
  };
}

/**
 * The trap bin's groups for a viewer (Question 4650 (b), section 6.2.2): the springs for a GM and for a viewer whose crawler makes
 * traps (`viewer.trapMaker`, precomputed by `itemViewer`), nothing for anyone else. No Rule Break; the strip says why.
 * @param {{ isGM?: boolean, trapMaker?: object|null }} viewer
 * @returns {string[]}
 */
const trapBinGroups = (viewer) => (viewer?.isGM || viewer?.trapMaker ? BINS.trap.groups : []);

for (const createType of LOOT_CREATE_TYPES) {
  const lootType = lootTypeOfCreateType(createType);
  const { labelKey } = LOOT_TYPE_CHOICES.find((choice) => choice.value === lootType);
  const bin = BINS[lootType] ?? { groups: [], shape: SACK };
  registerWorkbenchKind({
    createType,
    typeLabel: labelKey,
    /** Every loot window hands Advanced the setup kind `loot`; the way back is redirected by `lootType`. */
    setupKind: 'loot',
    groups: bin.groups,
    // Only the trap's bin depends on who is looking (section 6.2: no other loot kind gives `binGroups`).
    ...(lootType === TRAP_LOOT_TYPE ? { binGroups: trapBinGroups } : {}),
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
