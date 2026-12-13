/**
 * src/data/item-setup/answers.mjs
 * The answer readers every setup kind shares. An answer may arrive as anything the window or an import handed over, so each
 * reads through `firstScalar` / `toStringList` and falls back safely. Pure.
 */
import { firstScalar, proseText, toStringList } from '../../utils/first-scalar.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { htmlSnippet } from '../../utils/ui/html-snippet.mjs';

/** A trimmed string; anything unreadable is ''. */
export const text = (raw) => String(firstScalar(raw, '') ?? '').trim();

/** Free text a person typed (a name, a title, a gifts note): trimmed, kept whole, a comma is text and never a list delimiter. */
export const prose = (raw) => proseText(raw, '');

/** A list of identifiers in order, each once (compared case-insensitively). */
export function idList(raw) {
  const seen = new Set();
  return toStringList(raw).filter((id) => {
    const key = id.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** True only for `true`, `'true'` and `'on'`. */
export const checked = (raw) => raw === true || raw === 'true' || raw === 'on';

/**
 * What a choice that follows another field holds: its own answer, or while that answer is `null` the followed field's
 * answer when it is one of `values`, else ''. The achievement's "Reward box" follows its trophy tier this way.
 * @param {object} field a `choice` field with `follows`
 * @param {object} answers
 * @param {ReadonlyArray<string>} values every value the choice offers
 * @returns {string}
 */
export function followedChoice(field, answers, values) {
  const own = answers?.[field.id];
  if (own !== null && own !== undefined) return text(own);
  const followed = text(answers?.[field.follows]);
  return values.includes(followed) ? followed : '';
}

/** The name question every kind asks. Its words are shared, not per kind. */
export const NAME_FIELD = Object.freeze({
  id: 'name',
  type: 'text',
  labelKey: 'COG.ItemSetup.Field.Name',
  placeholder: 'COG.ItemSetup.Field.NamePlaceholder'
});

/** A name-only spec: a blank name is left out, so the builder's default name applies. */
export const nameSpec = (answers) => {
  const name = prose(answers?.name);
  return name ? { name } : {};
};

/** The description question a page may ask (13.4): a plain text area; its words are shared, not per kind. */
export const DESCRIPTION_FIELD = Object.freeze({
  id: 'description',
  type: 'textarea',
  labelKey: 'COG.ItemSetup.Field.Description',
  placeholder: 'COG.ItemSetup.Field.DescriptionPlaceholder'
});

/**
 * The typed description as the rich text `system.description` stores: each non-blank line a paragraph, typed markup characters kept as text.
 * @param {object} answers
 * @returns {{ description?: string }} the key to spread into `system`; empty for a blank answer
 */
export const descriptionSpec = (answers) => {
  const lines = prose(answers?.description).split('\n').map((line) => line.trim()).filter(Boolean);
  return lines.length ? { description: lines.map((line) => `<p>${escapeAttr(line)}</p>`).join('') } : {};
};

/**
 * What a draft's stored description reads as in the page's text area: its words (`htmlSnippet`, the one tag stripper), the paragraphs run together.
 * @param {unknown} stored a seed's `system.description`
 * @returns {string}
 */
export const descriptionAnswer = (stored) => htmlSnippet(stored);
