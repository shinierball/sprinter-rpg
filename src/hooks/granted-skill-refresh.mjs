/**
 * Granted Skills follow their definition. A Skill held only through gear or a buff carries a snapshot of its rows made when
 * the actor was prepared; this re-prepares the bearers when a world Skill item changes or is deleted, and every bearer when
 * the catalog the definitions come from is refreshed. These are
 * post-hooks and return nothing (a pre-hook returning false would cancel the operation).
 *
 * A world Skill item created later gives a bearer a definition it had none of; a bearer with no definition has no
 * snapshot to match, so that case waits for the bearer's next prepare.
 */
import { subjectActorsInView } from '../utils/effects/gear-offline-refresh.mjs';
import { refreshGrantedSkillBearers } from '../utils/skill/granted-skill-bearers.mjs';

/** A world Skill item (not one embedded on an actor). */
const isWorldSkill = (item) => item?.type === 'skill' && !item.parent;

/** updateItem: re-prepare the bearers of the Skill. A changed identifier may have moved a definition, so every bearer is re-prepared then. */
export function onWorldSkillUpdate(item, changes) {
  if (!isWorldSkill(item)) return;
  const moved = Boolean(changes) && ('identifier' in (changes.system ?? {}) || 'system.identifier' in changes);
  refreshGrantedSkillBearers(subjectActorsInView(), moved ? null : item.system?.identifier);
}

/** deleteItem: the bearers of the deleted Skill lose its definition. */
export function onWorldSkillDelete(item) {
  if (!isWorldSkill(item)) return;
  refreshGrantedSkillBearers(subjectActorsInView(), item.system?.identifier);
}

/** The catalogs were refreshed (an import or a content change): every bearer reads its definitions again. */
export function onCatalogChange() {
  refreshGrantedSkillBearers(subjectActorsInView());
}
