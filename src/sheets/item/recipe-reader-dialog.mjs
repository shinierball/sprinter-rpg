/**
 * The GM's "Readers need a Skill..." dialog of a recipe book row: one Skill and a minimum Rank, stored as a single
 * `skillRank` requirement row (`visibility.requires`). It edits only a gate of that simple shape; any other gate opens
 * read-only until the GM chooses to replace it. When readers have been recorded (`visibility.seenBy`), a checkbox forgets them.
 */
import { identityTag } from '../../data/tag-vocabulary.mjs';
import { summarizeRequirement } from '../../utils/character/requirements.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { skillPickOptions } from '../../utils/skill/skill-pick-options.mjs';
import { skillRefSlug } from '../../utils/skill/weapon-skill-options.mjs';
import { trimRequirementRow } from './context-requirements.mjs';

const text = langText({
  'COG.RecipeBook.Reader.Title': 'Who can read this recipe',
  'COG.RecipeBook.Reader.Intro': '{name} is shown only to a reader with this Skill. A crawler who has read it keeps seeing it but cannot use it.',
  'COG.RecipeBook.Reader.NoSkill': 'No Skill needed',
  'COG.RecipeBook.Reader.Skill': 'Skill',
  'COG.RecipeBook.Reader.Rank': 'Rank',
  'COG.RecipeBook.Reader.Forget': 'Forget who has read it ({count})',
  'COG.RecipeBook.Reader.Replace': 'Replace with a Skill gate',
  'COG.RecipeBook.Reader.OtherGate': 'This recipe has another kind of gate: {gate}',
  'COG.RecipeBook.Reader.Submit': 'Save'
});

const clean = (v) => String(v ?? '').trim();
const hasEntries = (list) => Array.isArray(list) && list.some(clean);
const hasQuery = (query) => Boolean(query) && typeof query === 'object' && ['all', 'any', 'none'].some((k) => hasEntries(query[k]));

/**
 * The one Skill row a simple gate holds, or null: exactly one `skillRank` row with an identifier and no `options`, `query` or `label`.
 * @param {object[]} requires
 * @returns {object|null}
 */
function simpleSkillGate(requires) {
  if (!Array.isArray(requires) || requires.length !== 1) return null;
  const [row] = requires;
  const plain = row?.kind === 'skillRank' && clean(row.identifier) && !hasEntries(row.options) && !hasQuery(row.query) && !clean(row.label);
  return plain ? row : null;
}

/** The Skill select's options: "No Skill needed" first, the catalog's Skills, and a stored identifier the catalog lacks as its own option. */
async function skillOptions(identifier) {
  const current = identityTag('skill', identifier);
  const options = await skillPickOptions(current, { first: '', firstLabel: text('COG.RecipeBook.Reader.NoSkill') });
  if (current && !options.some((o) => o.selected)) options.push({ value: current, label: identifier, selected: true });
  return options;
}

/**
 * Ask the GM who may read a recipe.
 * @param {object} entry the stored recipe
 * @returns {Promise<{ requires: object[]|null, forget: boolean }|null>} `requires` is the gate to store (`[]` for none), or null to leave it; null when cancelled
 */
export async function askRecipeReader(entry) {
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.prompt !== 'function') return null;
  const requires = Array.isArray(entry?.visibility?.requires) ? entry.visibility.requires : [];
  const seenBy = Array.isArray(entry?.visibility?.seenBy) ? entry.visibility.seenBy.filter(Boolean) : [];
  const simple = simpleSkillGate(requires);
  const editable = !requires.length || Boolean(simple);
  const options = (await skillOptions(clean(simple?.identifier))).map((o) => `<option value="${escapeAttr(o.value)}"${o.selected ? ' selected' : ''}>${escapeAttr(o.label)}</option>`).join('');
  const rank = Math.max(1, Math.floor(Number(simple?.value)) || 1);
  const label = (key) => escapeAttr(text(key));
  const gateLines = requires.map((row) => { try { return summarizeRequirement(row); } catch { return ''; } }).filter(Boolean).join(', ');
  const content = `<p>${escapeAttr(text('COG.RecipeBook.Reader.Intro', { name: clean(entry?.name) }))}</p>`
    + (editable ? '' : `<p>${escapeAttr(text('COG.RecipeBook.Reader.OtherGate', { gate: gateLines }))}</p>`
      + `<div class="form-group"><label><input type="checkbox" name="replace"> ${label('COG.RecipeBook.Reader.Replace')}</label></div>`)
    + '<div class="cog-recipe-reader">'
    + `<div class="form-group"><label>${label('COG.RecipeBook.Reader.Skill')}</label><select name="skill">${options}</select></div>`
    + `<div class="form-group"><label>${label('COG.RecipeBook.Reader.Rank')}</label><input class="cog-recipe-reader-rank" type="number" name="rank" min="1" step="1" value="${rank}"></div>`
    + '</div>'
    + (seenBy.length ? `<div class="form-group"><label><input type="checkbox" name="forget"> ${escapeAttr(text('COG.RecipeBook.Reader.Forget', { count: seenBy.length }))}</label></div>` : '');
  const answer = await DialogV2.prompt({
    window: { title: text('COG.RecipeBook.Reader.Title') },
    content,
    ok: {
      label: text('COG.RecipeBook.Reader.Submit'),
      callback: (event, button) => {
        const els = button.form?.elements;
        const replace = editable || Boolean(els?.replace?.checked);
        const identifier = skillRefSlug(els?.skill?.value);
        const value = Math.max(1, Math.floor(Number(els?.rank?.value)) || 1);
        let next = null;
        if (replace) next = identifier ? [trimRequirementRow({ kind: 'skillRank', identifier, value })] : [];
        return { requires: next, forget: Boolean(els?.forget?.checked) };
      }
    },
    rejectClose: false,
    modal: true
  });
  return answer && typeof answer === 'object' ? answer : null;
}
