/**
 * src/utils/skill/granted-skill-bearers.mjs
 * Which actors hold a Skill only through a grant, and re-preparing them. An actor's prepare snapshots the granted Skills'
 * rows into `system.grantedSkillSources` (`grantedSkillSources`), so a change to a Skill's definition, or to the catalog the
 * definitions come from, reaches a bearer only at its next prepare. These two functions find the bearers and run that prepare.
 */

const sourcesOf = (actor) => (Array.isArray(actor?.system?.grantedSkillSources) ? actor.system.grantedSkillSources : []);

/**
 * The actors whose granted sources name a Skill.
 * @param {Iterable<object>} actors
 * @param {string|null} [identifier] a Skill's `system.identifier`; null or empty = any granted source
 * @returns {object[]}
 */
function grantedSkillBearers(actors, identifier = null) {
  const id = typeof identifier === 'string' ? identifier.trim() : '';
  return Array.from(actors ?? []).filter((actor) => {
    const sources = sourcesOf(actor);
    return id ? sources.some((source) => source?.system?.identifier === id) : sources.length > 0;
  });
}

/**
 * Re-prepare the bearers and redraw their open sheets.
 * @param {Iterable<object>} actors the candidates (the caller's reach)
 * @param {string|null} [identifier] only the bearers of this Skill; null = every bearer
 * @returns {object[]} the actors re-prepared
 */
export function refreshGrantedSkillBearers(actors, identifier = null) {
  const bearers = grantedSkillBearers(actors, identifier);
  for (const actor of bearers) {
    try {
      if (typeof actor.reset === 'function') actor.reset();
      else actor.prepareData?.();
      actor.render?.(false);
    } catch (err) {
      console.warn('Sprinter RPG | Could not re-prepare an actor after a granted Skill changed:', err);
    }
  }
  return bearers;
}
