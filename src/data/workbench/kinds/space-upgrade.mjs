/**
 * src/data/workbench/kinds/space-upgrade.mjs
 * The space upgrade's kind (10.61 sections 4.3, 9, 10): its bin order, the room it is drawn as, what the draft says that changes
 * the drawing, its name, and what the own-type drop accepts. The window's
 * side (the strip, the catalogs and table types the parts read) is `src/apps/workbench/kinds/space-upgrade.mjs`. It has no library
 * to open, so the bench draws no "Start from" button.
 */
import { localiseKey as t } from '../../../utils/lang-text.mjs';
import { registerWorkbenchKind } from '../kinds.mjs';
import { ROOM_SHAPE } from '../shapes/room.mjs';


/** The facility blocks that name a draft, in the order the first one enabled gives the name's noun (its lang name `COG.Workbench.Space.Noun.<name>`). */
const FACILITY_NOUNS = Object.freeze([['training', 'TrainingRoom'], ['craftingTable', 'CraftingTable'], ['studio', 'Studio'], ['storefront', 'Storefront']]);

/** The facility a draft carries (a block with `enabled`), first of the four in that order. */
const firstFacility = (system) => FACILITY_NOUNS.find(([key]) => system?.[key]?.enabled === true);

registerWorkbenchKind({
  createType: 'space_upgrade',
  groups: ['facilities', 'comforts'],
  /** Every space upgrade is drawn as the room. */
  fallbackShape: ROOM_SHAPE,
  /** The tier, which the full room reads as wallpaper stripes. */
  drawOptions: (system) => ({ tier: Math.max(1, Math.trunc(Number(system?.tier)) || 1) }),
  /** Facilities and comforts take no condition chip: the crafting and check rows take theirs on their row card. */
  conditionArrays: [],
  /** The first facility's word ("Training Room", "Crafting Table", "Studio", "Storefront"), else "Room". */
  nameNoun(system) {
    const facility = firstFacility(system);
    return t(facility ? `COG.Workbench.Space.Noun.${facility[1]}` : 'COG.Workbench.Space.Noun.Room');
  },
  words: {
    title: 'COG.Workbench.Space.Title',
    stageHint: 'COG.Workbench.Space.StageHint',
    startHint: 'COG.Workbench.Space.StartHint',
    startStarted: 'COG.Workbench.Space.StartStarted',
    startNotItem: 'COG.Workbench.Space.StartNotItem',
    noTarget: 'COG.Workbench.Space.NoTarget',
    drawing: 'COG.Workbench.Space.Drawing',
    nameFallback: 'COG.Workbench.Space.NameFallback'
  },
  /** No library lists space upgrades: an item of the same type dropped on the bench is the only start. */
  startFrom: {
    library: null,
    accepts: (data) => data?.type === 'space_upgrade'
  }
});
