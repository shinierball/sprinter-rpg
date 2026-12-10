/**
 * src/data/workbench/kinds/deity.mjs
 * The deity's kind (10.61 sections 4.1, 9, 10): its bin order, the shrine it is drawn as, what the draft says that changes the
 * drawing, its name, and what "Start from one like it" accepts. The window's
 * side (the signature Stat, title and Skills controls, the catalogs the gift parts read) is `src/apps/workbench/kinds/deity.mjs`.
 */
import { localiseKey as t } from '../../../utils/lang-text.mjs';
import { registerWorkbenchKind } from '../kinds.mjs';
import { SHRINE_SHAPE } from '../shapes/shrine.mjs';


registerWorkbenchKind({
  createType: 'deity',
  groups: ['gifts', 'offering', 'fields'],
  /** Every deity is drawn as the shrine until a module's shape is picked by a field of the draft. */
  fallbackShape: SHRINE_SHAPE,
  /** `frown`: a rival is listed (the mouth turns down). `bare`: the god asks for no offering (an empty plate). */
  drawOptions: (system) => ({ frown: Array.isArray(system?.rivals) && system.rivals.length > 0, bare: system?.offering?.required === false }),
  /** Gifts, offerings and rivals take no condition: a deity has no row arrays. */
  conditionArrays: [],
  nameNoun: () => t('COG.Workbench.Deity.Noun'),
  words: {
    title: 'COG.Workbench.Deity.Title',
    stageHint: 'COG.Workbench.Deity.StageHint',
    startHint: 'COG.Workbench.Deity.StartHint',
    startStarted: 'COG.Workbench.Deity.StartStarted',
    startNotItem: 'COG.Workbench.Deity.StartNotItem',
    noTarget: 'COG.Workbench.Deity.NoTarget',
    drawing: 'COG.Workbench.Deity.Drawing',
    nameFallback: 'COG.Workbench.Deity.NameFallback'
  },
  /** The deities picker opens in pick mode (`libraryOpeners.deities`) with the example set `upfronts` listed first; an item dropped on the bench also starts a draft. */
  startFrom: {
    library: 'deities',
    options: { listFirstSet: 'upfronts' },
    accepts: (data) => data?.type === 'deity'
  }
});
