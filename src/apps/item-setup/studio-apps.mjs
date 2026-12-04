/**
 * The studios the item setup window and the item builder hand over to, by `essentialsFor(kind).studio`.
 * Its own module so both windows import it and neither imports the other for it.
 */
import { COGClassCreatorApp } from '../class-creator.mjs';
import { COGRaceCreatorApp } from '../race-creator.mjs';

export const STUDIO_APPS = Object.freeze({ race: COGRaceCreatorApp, class: COGClassCreatorApp });
