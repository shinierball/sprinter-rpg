/**
 * src/data/workbench/kinds/patron.mjs
 * The patron's kind (10.61 sections 4.2, 9, 10): its bin order, the stage it is drawn as, what the draft says that changes the
 * drawing, its name, and what "Start from one like it" accepts. The window's
 * side (the Skills pick lists and the advice control) is `src/apps/workbench/kinds/patron.mjs`.
 */
import { localiseKey as t } from '../../../utils/lang-text.mjs';
import { skillOrSpellName } from '../../../utils/deity/deity-names.mjs';
import { patronProfileOf } from '../../../utils/patron/patron-profile.mjs';
import { registerWorkbenchKind } from '../kinds.mjs';
import { STAGE_SHAPE } from '../shapes/stage.mjs';


/** The draft read as a patron item (its sanitised profile; a Skill listed as performance counts once, as performance). */
const profileOf = (system) => patronProfileOf({ type: 'patron', system });

registerWorkbenchKind({
  createType: 'patron',
  groups: ['access'],
  /** Every patron is drawn as the stage until a module's shape is picked by a field of the draft. */
  fallbackShape: STAGE_SHAPE,
  /** The counts the full stage draws (a cone per performance Skill, a cue card per mentored one), the fairy and the linked headshot. */
  drawOptions(system) {
    const profile = profileOf(system);
    return { spotlights: profile.performanceSkills.length, cues: profile.skills.length, fairy: profile.messaging === 'fairy', linked: Boolean(profile.actorUuid) };
  },
  /** Access passes take no condition: a patron has no row arrays. */
  conditionArrays: [],
  /** The first performance Skill's name and "Coach", else "Patron". */
  nameNoun(system) {
    const [first] = profileOf(system).performanceSkills;
    const name = first ? (skillOrSpellName(first) ?? '') : '';
    return name ? t('COG.Workbench.Patron.NounCoach', { name }) : t('COG.Workbench.Patron.Noun');
  },
  words: {
    title: 'COG.Workbench.Patron.Title',
    stageHint: 'COG.Workbench.Patron.StageHint',
    startHint: 'COG.Workbench.Patron.StartHint',
    startStarted: 'COG.Workbench.Patron.StartStarted',
    startNotItem: 'COG.Workbench.Patron.StartNotItem',
    noTarget: 'COG.Workbench.Patron.NoTarget',
    drawing: 'COG.Workbench.Patron.Drawing',
    nameFallback: 'COG.Workbench.Patron.NameFallback'
  },
  /** The patron picker opens in pick mode (`libraryOpeners.patrons`) with the example set `upfronts` listed first; an item dropped on the bench also starts a draft. */
  startFrom: {
    library: 'patrons',
    options: { listFirstSet: 'upfronts' },
    accepts: (data) => data?.type === 'patron'
  }
});
