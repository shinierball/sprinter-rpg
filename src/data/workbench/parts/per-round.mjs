/**
 * src/data/workbench/parts/per-round.mjs
 * The buff's two per-round fields (10.60 section 6.1, group `perRound`): healing every round (`healingPerRound`) and Mana every round
 * (`manaPerRound`). Each is one field of the buff: a second add changes nothing and says so. The blank is the field itself, a dice
 * formula as the sheet takes it.
 */
import { getPath } from '../../../utils/set-path.mjs';
import { registerWorkbenchPart } from '../registry.mjs';

/** What a new per-round field starts with: the sheet's own placeholder example. */
const HEAL_PER_ROUND_START = '1d4';
const MANA_PER_ROUND_START = '1d4';

/** A buff's per-round part over one field of its `system`. */
function perRound({ id, field, start, mark, lang }) {
  const path = `system.${field}`;
  const has = (system) => Boolean(String(system?.[field] ?? '').trim());
  registerWorkbenchPart({
    id,
    group: 'perRound',
    createTypes: ['buff'],
    labelKey: `COG.Workbench.Part.${lang}.Label`,
    hintKey: `COG.Workbench.Part.${lang}.Hint`,
    slot: 'tip',
    mark,
    nameWordKey: `COG.Workbench.NameWord.${lang}`,
    blanks: ['dice'],
    // The blank is the field itself (`<place>.dice` is not a path of the buff).
    blankValue: (system, place, key) => (key === 'dice' ? (getPath({ system }, place) ?? '') : undefined),
    setBlank: (system, place, key, value) => (key === 'dice' ? { [place]: value } : undefined),
    // A field already set is kept: a second add adds nothing.
    add: (system) => ({ [path]: has(system) ? system[field] : start }),
    addNote: (system) => (has(system) ? 'COG.Workbench.Note.OneField' : ''),
    find: (system) => (has(system) ? [{ path }] : []),
    remove: () => ({ [path]: '' })
  });
}

perRound({ id: 'heal-per-round', field: 'healingPerRound', start: HEAL_PER_ROUND_START, mark: { kind: 'heart', colour: 'heal' }, lang: 'HealPerRound' });
perRound({ id: 'mana-per-round', field: 'manaPerRound', start: MANA_PER_ROUND_START, mark: { kind: 'sparkle', colour: 'mana' }, lang: 'ManaPerRound' });
