/**
 * src/data/workbench/stat-radius-fields.mjs
 * The update that takes the Stat off a radius, shared by the part that puts it there and the parts whose removal clears it.
 */
import { STAT_SIZE_FORMS } from '../../utils/skill/stat-size.mjs';

/** @param {'area'|'aura'} block @returns {object} an update that stores "adds no Stat" */
export const clearStatSize = (block) => ({ [`system.${block}.radiusPlus.stat`]: '', [`system.${block}.radiusPlus.form`]: STAT_SIZE_FORMS.MOD });
