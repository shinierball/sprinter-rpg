/**
 * Sprinter RPG - Crawler Character Creation Dataset
 * Contains species data (content only). Background tables are not part of this dataset.
 * The creation rules (standard array, validation, rank resolution, generation) are in rules/crawler-creation-rules.mjs.
 */

export const COG_SPECIES_DATA = {
  human: {
    id: 'human',
    label: 'Human',
    aiFavor: 1,
    // Humans are typically Medium (core p. 112): a hint, never a limit
    typicalSize: 4,
    inherentSkill: {
      name: 'Unarmed Combat',
      ref: 'unarmed-combat',
      rank: 3,
      stat: 'str',
      source: 'Species Inherent'
    },
    tierLabels: {
      tier1: 'Childhood',
      tier2: 'Adolescence',
      tier3: 'Career / Profession',
      tier4: 'Hobby'
    },
    tierRanks: {
      tier1: 1,
      tier2: 1,
      tier3: 3,
      tier4: 2
    }
  },
  animal: {
    id: 'animal',
    label: 'Animal',
    aiFavor: 0,
    // An animal starts between Tiny (1) and Large (5): Table 21 (core p. 112)
    sizeRange: { min: 1, max: 5 },
    inherentSkill: {
      name: 'Slice Attack',
      ref: 'slice-attack',
      rank: 3,
      stat: 'dex',
      source: 'Species Inherent'
    },
    tierLabels: {
      tier1: 'Youth',
      tier2: 'Training',
      tier3: 'Adult',
      tier4: 'Quirk'
    },
    tierRanks: {
      tier1: 1,
      tier2: 1,
      tier3: 3,
      tier4: 2
    }
  }
};

/**
 * The species definition the content registry holds for a bundled species: its dataset entry, no creation matrices, and the
 * `species.<id>` tag. One shaping for the bundled provider and for a build with no registry (`characters-build.mjs`).
 * @param {string} [id]
 * @returns {object|null} null for an unknown id
 */
export function speciesDefinition(id) {
  const spec = COG_SPECIES_DATA[id];
  return spec ? { ...spec, matrices: {}, tags: [`species.${id}`] } : null;
}
