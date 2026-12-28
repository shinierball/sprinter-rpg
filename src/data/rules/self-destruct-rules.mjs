/**
 * Self Destruct: the size and the dice of a Soul Crystal's explosion (core p. 328, Table 75). The blast is the same size at
 * every Rank; only the damage grows with it. Pure numbers: no document is read here.
 */

/** The full-damage radius of the explosion, in feet (core p. 328: "50 feet"). */
export const SOUL_CRYSTAL_RADIUS_FEET = 50;

/** The Splash ring beyond it, in feet, at half damage (core p. 328: "a further 50 feet"). */
export const SOUL_CRYSTAL_SPLASH_FEET = 50;

/** The blast's full reach from its user, in feet: the radius plus the Splash ring. The same at every Rank. */
export const SOUL_CRYSTAL_REACH_FEET = SOUL_CRYSTAL_RADIUS_FEET + SOUL_CRYSTAL_SPLASH_FEET;

/** The die of Table 75's `F d<n> + F` Force damage by Soul Crystal grade (core p. 328). */
export const SOUL_CRYSTAL_GRADE_FACES = Object.freeze({ A: 20, B: 12, C: 10, D: 8, E: 6 });

/** The grade a Self Destruct has when its author names none: the lowest. */
export const SELF_DESTRUCT_DEFAULT_GRADE = 'E';
