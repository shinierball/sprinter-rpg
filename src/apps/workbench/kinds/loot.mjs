/**
 * src/apps/workbench/kinds/loot.mjs
 * The loot windows' side of their Workbench kinds (10.60 sections 5, 6.2, 6.2.1): one controls entry per loot create type, from one
 * table. Each strip shows the loot type select first (the sheet's own input), a scroll's and a wand's also the spell control. Choosing
 * another loot type closes this window and opens that type's, with the draft whole (Question 4541 (a)): `onDraftChange` compares the
 * create type the draft's `lootType` names with the window's own and asks the window to `reopenAs` the other.
 */
import { SYSTEM_PATH } from '../../../constants.mjs';
import { lootCreateType, LOOT_CREATE_TYPES, lootTypeOfCreateType, BOX_CREATE_TYPE, TRAP_CREATE_TYPE } from '../../../data/builders/loot-create-types.mjs';
import { localiseKey as t } from '../../../utils/lang-text.mjs';
import { matchesTagQuery } from '../../../utils/tag/tag-query.mjs';
import { TRAP_TAGS } from '../../../data/tag-vocabulary.mjs';
import { trapMakerOf, trapSkillRanks } from '../../../documents/actor/trap-skills.mjs';
import { trapSettingLines } from './trap-settings.mjs';
import { registerWorkbenchControls } from '../kinds.mjs';
import { buffs, skills, deities } from '../catalogs.mjs';
import { outcomeCards } from './outcome-cards.mjs';

const OUTCOME_CARDS = outcomeCards({ rebalance: true });

const TYPE_CONTROL = `${SYSTEM_PATH}/templates/items/parts/workbench-loot-type-control.hbs`;
const SPELL_CONTROL = `${SYSTEM_PATH}/templates/items/parts/workbench-loot-spell-control.hbs`;
const BOX_CONTROL = `${SYSTEM_PATH}/templates/items/parts/workbench-loot-box-control.hbs`;
const BOX_CARD = `${SYSTEM_PATH}/templates/items/parts/workbench-loot-box-card.hbs`;
const TRAP_CONTROL = `${SYSTEM_PATH}/templates/items/parts/workbench-trap-control.hbs`;

/** The path of the box's prize rows; a sentence at `<prefix><index>` is one prize's card. */
const BOX_PREFIX = 'system.box.contents.';

/**
 * The prize card: the sheet's own prize row (`loot-box-row.hbs`) under the sentence of each `system.box.contents` row. The context's
 * rows are the sheet's decorated copy (`buildLootBoxContext`), which a draft's author sees whatever their role.
 */
const BOX_CARDS = Object.freeze([{
  prefix: BOX_PREFIX,
  partial: BOX_CARD,
  entries: (context) => (Array.isArray(context.lootBox?.rows) ? context.lootBox.rows : []).map((row) => ({ key: row.index, row })),
  /** The x of the sentence: the prize goes and the rows after it move up. */
  remove(system, path) {
    const at = Number(String(path).slice(BOX_PREFIX.length));
    return { 'system.box.contents': (Array.isArray(system?.box?.contents) ? system.box.contents : []).filter((row, index) => index !== at).map((row) => ({ ...row })) };
  }
}]);

/** The loot types whose strip holds the spell control: a scroll's inscribed spell and Rank, a wand's spell. */
const HOLDS_SPELL = Object.freeze(['scroll', 'wand']);

/**
 * The draft's `lootType` names another loot type's window: open it with the draft whole. Choosing the same type again is no change.
 * @param {object} app the window
 * @returns {Promise<boolean>} true when it handed the draft over (the window is closing)
 */
async function onDraftChange(app) {
  const target = lootCreateType(app.host.system?.lootType);
  if (target === app.createType) return false;
  await app.reopenAs(target);
  return true;
}

/**
 * The names of the world's trap-making Skills (the ones `TRAP_TAGS.makerSkillQuery` matches), for the reason a bin is empty. Read
 * from the Skills the sheet's context lists, by their tags, never by name.
 * @param {object} context the window's context
 * @returns {string} " (Trap Engineer, Improvised Explosive Device)" in the world's own words, '' when none
 */
function makerSkillNames(context) {
  const names = (Array.isArray(context.availableSkills) ? context.availableSkills : [])
    .filter((skill) => matchesTagQuery(new Set(Array.isArray(skill?.system?.tags) ? skill.system.tags : []), TRAP_TAGS.makerSkillQuery))
    .map((skill) => String(skill.name ?? '').trim());
  const unique = [...new Set(names.filter(Boolean))];
  return unique.length ? ` (${unique.join(', ')})` : '';
}

/**
 * What the trap strip's "Who makes it" row shows (section 6.2.2): the crawler's best trap-making Skill, the bin's reason for a
 * user who cannot make traps, the maker the draft is signed with, and whether "Sign it" has a crawler to sign as. Read-only;
 * nothing is written by rendering. A GM never sees the reason.
 * @param {object} context the window's context
 * @param {object} host the draft
 * @param {object} viewer the window's `itemViewer`
 */
function trapMakerReadout(context, host, viewer) {
  const crawler = viewer.crawler ?? null;
  const skill = viewer.trapMaker;
  const signed = host.system?.trap?.maker;
  const signedName = String(signed?.name ?? '').trim();
  const skills = makerSkillNames(context);
  return {
    crawlerName: String(crawler?.name ?? ''),
    skillLine: skill ? t('COG.Workbench.Trap.MadeWith', { skill: skill.name, rank: skill.rank }) : '',
    reason: viewer.isGM || skill ? '' : t(crawler ? 'COG.Workbench.Trap.NoMakingSkill' : 'COG.Workbench.Trap.NoCrawler', { name: String(crawler?.name ?? ''), skills }),
    signedLine: signedName ? t(Number.isFinite(Number(signed?.intMod)) && signed.intMod !== null ? 'COG.Workbench.Trap.MadeBy' : 'COG.Workbench.Trap.MadeByNoInt', { name: signedName, mod: signed?.intMod }) : '',
    canSign: Boolean(crawler),
    settings: trapSettingLines(host.system?.trap, crawler, trapSkillRanks(crawler), context.availableSkills)
  };
}

/** The strip's partials for a create type: the type select, then its own type's controls. */
function partialsOf(createType) {
  if (createType === BOX_CREATE_TYPE) return [TYPE_CONTROL, BOX_CONTROL];
  if (createType === TRAP_CREATE_TYPE) return [TYPE_CONTROL, TRAP_CONTROL];
  return HOLDS_SPELL.includes(lootTypeOfCreateType(createType)) ? [TYPE_CONTROL, SPELL_CONTROL] : [TYPE_CONTROL];
}

for (const createType of LOOT_CREATE_TYPES) {
  registerWorkbenchControls(createType, {
    partials: partialsOf(createType),
    /**
     * The sheet's context already holds `lootTypeOptions`, `spellIdentifierOptions` and the box's `lootBox` (`prepareItemContext`).
     * A box adds the note a user who is not the GM reads: loot boxes come from the System (Question 4820 (a)).
     */
    context(context, host, app) {
      if (createType === BOX_CREATE_TYPE) context.boxSystemNote = globalThis.game?.user?.isGM !== true;
      if (createType === TRAP_CREATE_TYPE) context.trapMaker = trapMakerReadout(context, host, app.viewer);
    },
    /** "Sign it" (Question 4652 (a)): the maker the find rule reads, from the crawler of this window; the author's own act, never done by rendering. */
    actions: createType === TRAP_CREATE_TYPE ? {
      async signTrap(app) {
        const maker = trapMakerOf(app.viewer.crawler);
        if (maker) await app.host.update({ 'system.trap.maker': maker });
      }
    } : undefined,
    /** The lists the use parts read from `ctx`: the buffs, Skills and deities a use names (the debuffs and damage types are in every window's base). */
    catalogs: (context) => ({ buffs: buffs(context), skills: skills(context), deities: deities() }),
    cards: createType === BOX_CREATE_TYPE ? BOX_CARDS : OUTCOME_CARDS,
    onDraftChange
  });
}
