/**
 * src/data/workbench/parts/achievement-rewards.mjs
 * The achievement's reward parts (10.60 section 6.3, group `rewards`, create type `achievement`): a reward box (one row of
 * `system.rewardBoxes`, the shape the sheet's `addRewardBox` writes), XP and Favor (the two fields the award pays once). The box starts
 * at the trophy's own tier when that is a loot box tier, as the retired setup page's box did. A dropped box template becomes a row through the
 * sheet's own reward-box drop, not here.
 */
import { getPath } from '../../../utils/set-path.mjs';
import { DEFAULT_LOOT_BOX_TIER, lootBoxTierRegistry } from '../../loot-box-tiers.mjs';
import { registerWorkbenchPart } from '../registry.mjs';

/** What a new XP or Favor reward starts with (the author types the amount). */
const ACHIEVEMENT_XP_START = 1;
const ACHIEVEMENT_FAVOR_START = 1;

const BOXES = 'system.rewardBoxes';
const CREATE_TYPES = Object.freeze(['achievement']);
const rowsOf = (system) => (Array.isArray(system?.rewardBoxes) ? system.rewardBoxes : []);

/** The tier a new reward box gets: the trophy's own when it is a loot box tier, else the default one. */
const boxTierFor = (system) => (Object.hasOwn(lootBoxTierRegistry(), String(system?.tier ?? '')) ? String(system.tier) : DEFAULT_LOOT_BOX_TIER);

/** The row-field a box blank edits, for the two blanks whose key is not the field's name. */
const BOX_FIELDS = Object.freeze({ boxTier: 'tier', boxKind: 'kind' });

registerWorkbenchPart({
  id: 'reward-box',
  group: 'rewards',
  createTypes: CREATE_TYPES,
  labelKey: 'COG.Workbench.Achievement.Part.Box.Label',
  hintKey: 'COG.Workbench.Achievement.Part.Box.Hint',
  slot: 'grip',
  mark: { kind: 'gift', colour: 'gold' },
  blanks: ['boxTier', 'boxKind', 'quantity', 'whenEmpty'],
  blankValue: (system, place, key) => (BOX_FIELDS[key] ? (getPath({ system }, `${place}.${BOX_FIELDS[key]}`) ?? '') : undefined),
  setBlank(system, place, key, value) {
    // "This box's tier" (blank) means the trophy's own tier; a box is at least one.
    if (key === 'boxTier') return { [`${place}.tier`]: String(value ?? '').trim() || boxTierFor(system) };
    if (key === 'boxKind') return { [`${place}.kind`]: String(value ?? '').trim() };
    if (key === 'quantity') return { [`${place}.quantity`]: Math.max(1, Math.trunc(Number(value) || 0)) };
    return undefined;
  },
  add: (system) => ({ [BOXES]: [...rowsOf(system), { tier: boxTierFor(system), kind: '', quantity: 1, uuid: '', identifier: '', name: '', whenEmpty: '' }] }),
  find: (system) => rowsOf(system).map((row, index) => ({ path: `${BOXES}.${index}` })),
  remove(system, path) {
    const at = Number(String(path).split('.').at(-1));
    return { [BOXES]: rowsOf(system).filter((row, index) => index !== at).map((row) => ({ ...row })) };
  }
});

/**
 * One reward that is one number of the achievement (`xp`, `favor`): a second add changes nothing and says so. The blank is the field.
 * @param {object} spec
 */
function numberReward({ id, field, start, lang, slot, mark, present }) {
  const path = `system.${field}`;
  registerWorkbenchPart({
    id,
    group: 'rewards',
    createTypes: CREATE_TYPES,
    labelKey: `COG.Workbench.Achievement.Part.${lang}.Label`,
    hintKey: `COG.Workbench.Achievement.Part.${lang}.Hint`,
    slot,
    mark,
    blanks: ['amount'],
    blankValue: (system, place, key) => (key === 'amount' ? (getPath({ system }, place) ?? '') : undefined),
    setBlank: (system, place, key, value) => (key === 'amount' ? { [place]: value } : undefined),
    add: (system) => ({ [path]: present(system) ? system[field] : start }),
    addNote: (system) => (present(system) ? 'COG.Workbench.Note.OneField' : ''),
    find: (system) => (present(system) ? [{ path }] : []),
    remove: () => ({ [path]: 0 })
  });
}

numberReward({ id: 'reward-xp', field: 'xp', start: ACHIEVEMENT_XP_START, lang: 'Xp', slot: 'socket', mark: { kind: 'balloon', colour: 'gold' }, present: (system) => Number(system?.xp) > 0 });
numberReward({ id: 'reward-favor', field: 'favor', start: ACHIEVEMENT_FAVOR_START, lang: 'Favor', slot: 'tip', mark: { kind: 'sign', colour: 'gold' }, present: (system) => Number(system?.favor) !== 0 && Number.isFinite(Number(system?.favor)) });
