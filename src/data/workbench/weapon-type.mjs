/**
 * src/data/workbench/weapon-type.mjs
 * The weapon type as the Workbench's Type select writes it. A weapon's type is the `weapon.*` tag (or a no-hands class tag) that
 * `weaponTypeTags` accepts; it picks the drawing and the suggested name, and the Skill that uses it shares the tag. Choosing a
 * type replaces the draft's type tag and keeps every other tag (a group, a property, a class). Pure.
 */
import { toStringList } from '../../utils/first-scalar.mjs';
import { weaponTypeTags, DEFAULT_TAG_LOOKUP } from '../../utils/item-check/weapon-type.mjs';
import { weaponTypeChoices } from '../item-setup/kinds/weapon.mjs';

/** The namespace of a weapon group tag (`weaponGroup.edge`): a group, never a type, so the Type select does not list it. */
const GROUP_PREFIX = 'weaponGroup.';

/** The check type of a Skill a weapon attacks with. */
const ATTACK_CHECK = 'attack';

/**
 * The update that makes `tagId` the draft's weapon type: every tag `weaponTypeTags` accepts is replaced by it, every other tag
 * stays in its place. An empty `tagId` removes the type.
 * @param {object} system the draft's `system`
 * @param {string} tagId the new type tag, or '' for none
 * @param {{ get: Function }} [tags] the tag lookup `weaponTypeTags` reads
 * @returns {{ 'system.tags': string[] }}
 */
export function setWeaponType(system, tagId, tags = DEFAULT_TAG_LOOKUP) {
  const have = Array.isArray(system?.tags) ? system.tags : [];
  const types = new Set(weaponTypeTags(have, tags));
  return { 'system.tags': [...have.filter((id) => !types.has(id)), ...(tagId ? [tagId] : [])] };
}

/**
 * The update that makes `tagId` the weapon type a technique applies to: the weapon type tags of `appliesToQuery.any` are replaced by it, the
 * other entries of `any` stay, and `all` and `none` are not touched. An empty `tagId` removes the type.
 * @param {object} system the draft's `system`
 * @param {string} tagId the new type tag, or '' for none
 * @param {{ get: Function }} [tags] the tag lookup `weaponTypeTags` reads
 * @returns {{ 'system.appliesToQuery.any': string[] }}
 */
export function setAppliesToType(system, tagId, tags = DEFAULT_TAG_LOOKUP) {
  const have = toStringList(system?.appliesToQuery?.any);
  const types = new Set(weaponTypeTags(have, tags));
  return { 'system.appliesToQuery.any': [...have.filter((id) => !types.has(id)), ...(tagId ? [tagId] : [])] };
}

/**
 * The type options of the Type select: the weapon types of the catalog and the world, and, apart, the no-hands class tags that
 * stand in as a type. A group tag is not a type and is not listed. Every entry says whether it is the draft's own type.
 * @param {Array<{ id: string, label: string, namespace: string, description?: string }>} catalog `tagCatalog()`
 * @param {object} system the draft's `system`
 * @param {{ get: Function }} [tags]
 * @returns {{ types: Array<{ value: string, label: string, selected: boolean }>, noHands: Array<{ value: string, label: string, selected: boolean }> }}
 */
export function weaponTypeOptions(catalog, system, tags = DEFAULT_TAG_LOOKUP) {
  const chosen = weaponTypeTags(system?.tags, tags)[0] ?? '';
  const entries = weaponTypeChoices(catalog, tags)
    .filter((tag) => !tag.id.startsWith(GROUP_PREFIX))
    .map((tag) => ({ value: tag.id, label: tag.label, selected: tag.id === chosen }));
  return { types: entries.filter((tag) => tag.value.startsWith('weapon.')), noHands: entries.filter((tag) => !tag.value.startsWith('weapon.')) };
}

/**
 * The attack Skills that carry a type tag: how a chosen type finds its Skill.
 * @param {object[]} skills Skill documents or catalog entries (`system.checkType`, `system.identifier`, `system.tags`)
 * @param {string} tagId
 * @returns {Array<{ identifier: string, name: string }>} one per identifier, in list order
 */
function skillsCarryingType(skills, tagId) {
  const seen = new Set();
  return (Array.isArray(skills) ? skills : []).flatMap((skill) => {
    const identifier = String(skill?.system?.identifier ?? '');
    const carries = toStringList(skill?.system?.tags).includes(tagId);
    if (!identifier || seen.has(identifier) || skill?.system?.checkType !== ATTACK_CHECK || !carries) return [];
    seen.add(identifier);
    return [{ identifier, name: String(skill.name ?? identifier) }];
  });
}

/**
 * What choosing a type writes: the type, and, for a draft with no Skill, the Skill that uses it when exactly one attack Skill does.
 * Nothing is refused: with none or several the type is written alone and the caller says so.
 * @param {object} system the draft's `system`
 * @param {string} tagId the chosen type, or ''
 * @param {object[]} skills the world's Skills (`skillsCarryingType` reads them)
 * @param {{ get: Function }} [tags]
 * @returns {{ update: object, skills: Array<{ identifier: string, name: string }>, written: { identifier: string, name: string }|null }}
 *   `skills` are those that carry the type when the draft had none listed (empty otherwise); `written` is the one added
 */
export function weaponTypeUpdate(system, tagId, skills, tags = DEFAULT_TAG_LOOKUP) {
  const update = setWeaponType(system, tagId, tags);
  const carrying = tagId && !toStringList(system?.associatedSkills).length ? skillsCarryingType(skills, tagId) : [];
  const written = carrying.length === 1 ? carrying[0] : null;
  if (written) update['system.associatedSkills'] = [written.identifier];
  return { update, skills: carrying, written };
}
