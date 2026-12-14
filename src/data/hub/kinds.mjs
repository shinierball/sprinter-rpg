/**
 * src/data/hub/kinds.mjs
 * What a hub's `kind` decides (10.78 D15, D16): the membership tag family, which hub list holds its divisions (a
 * neighborhood's quarters, a quest's stages), which field on a referring row points into that list, its labels, and
 * whether it can be where the party is. Code asks this table; nobody tests the kind to pick a field.
 */
import { NEIGHBORHOOD_TAG_PREFIX, QUEST_TAG_PREFIX } from '../tag-vocabulary.mjs';

export const HUB_KINDS = Object.freeze({
  neighborhood: Object.freeze({
    id: 'neighborhood',
    tagPrefix: NEIGHBORHOOD_TAG_PREFIX,
    list: 'quarters',
    ref: 'quarter',
    labelKey: 'COG.Hub.Kind.neighborhood',
    listLabelKey: 'COG.Hub.List.quarters',
    rowLabelKey: 'COG.Hub.Row.quarter',
    place: true,
    defaultRows: 4
  }),
  quest: Object.freeze({
    id: 'quest',
    tagPrefix: QUEST_TAG_PREFIX,
    list: 'stages',
    ref: 'stage',
    labelKey: 'COG.Hub.Kind.quest',
    listLabelKey: 'COG.Hub.List.stages',
    rowLabelKey: 'COG.Hub.Row.stage',
    place: false,
    defaultRows: 3
  })
});

/**
 * The kinds-table entry for a kind id; an id it does not know reads as a neighborhood (Principle 4).
 * @param {string} id
 * @returns {typeof HUB_KINDS.neighborhood}
 */
export function hubKind(id) {
  return Object.hasOwn(HUB_KINDS, id) ? HUB_KINDS[id] : HUB_KINDS.neighborhood;
}
