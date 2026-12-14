import { readFlag, withFlags } from '../utils/flags.mjs';

/** The flags that mark a world macro as one the system ships, by key (never by name). */
export const macroFlags = (macroKey) => withFlags({}, { macroKey }).flags;

/** The key a shipped macro is found by, as stored on a world macro or on `COG_MACROS` (undefined for a GM's own). */
export const macroKeyOf = (macro) => readFlag(macro, 'macroKey');
