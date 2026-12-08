/**
 * src/data/workbench/parts/skill-boost.mjs
 * The buff's Skill boost (10.60 section 6.1, group `stats`): a `system.grants` row `{ kind: 'skill', identifier, value }`, the buff
 * sheet's fixed Skill grant. It has no signed pair (a Skill grant that lowers a Rank is the stat penalty's neighbour on the sheet),
 * so Question 4030 does not reach it. The Skill blank is the row's `identifier`.
 */
import { getPath } from '../../../utils/set-path.mjs';
import { registerWorkbenchPart } from '../registry.mjs';
import { amountIn, appendRow, removeRowAt, rowsWhere } from './stat-rows.mjs';

/** What a new Skill boost gives; the part's blank edits it. */
const SKILL_BOOST_START = 1;

const amount = amountIn('value');
const isFixedSkillGrant = (row) => row?.kind === 'skill' && row.mode !== 'choice';

registerWorkbenchPart({
  id: 'skill-boost',
  group: 'stats',
  createTypes: ['buff'],
  labelKey: 'COG.Workbench.Part.SkillBoost.Label',
  hintKey: 'COG.Workbench.Part.SkillBoost.Hint',
  slot: 'socket',
  mark: { kind: 'medal', colour: 'neutral' },
  nameWordKey: 'COG.Workbench.NameWord.SkillBoost',
  blanks: ['skill', 'amount'],
  blankValue: (system, place, key) => (key === 'skill' ? getPath({ system }, `${place}.identifier`) : amount.blankValue(system, place, key)),
  setBlank: (system, place, key, value) => (key === 'skill' ? { [`${place}.identifier`]: value } : amount.setBlank(system, place, key, value)),
  // The first Skill of this world in name order (`ctx.skills`).
  add: (system, ctx) => appendRow(system, 'grants', { kind: 'skill', identifier: String(ctx?.skills?.[0]?.value ?? ''), value: SKILL_BOOST_START }),
  addNote: (system, ctx) => (ctx?.skills?.[0]?.value ? '' : 'COG.Workbench.Note.NoSkillToBoost'),
  find: (system) => rowsWhere(system, 'grants', isFixedSkillGrant),
  remove: removeRowAt
});
