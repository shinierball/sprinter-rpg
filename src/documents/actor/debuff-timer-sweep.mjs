/**
 * Debuffs that end after a set time while a buff in force says so (Regeneration's upgrades, core p. 199). The sweep is an expiry source of the clock sweep: `sweepTimedEffects` deletes what it collects and lists it
 * on the Dungeon Clock Expirations card. The time counts from `durationConfig.startedAt` (when the debuff was suffered); a
 * debuff with no stamp is never timed here. Reads are synchronous, as the expiry-source protocol needs.
 */
import { langText } from '../../utils/lang-text.mjs';
import { debuffTimerFor } from '../../utils/effects/debuff-timers.mjs';
import { debuffInForce, transformationBody } from '../../utils/effects/debuff-force.mjs';
import { publicDebuffName } from '../../utils/effects/debuff-mask.mjs';
import { isEffectPaused } from '../../utils/effects/gear-suppression.mjs';
import { getItemAllTags } from '../active-tags.mjs';
import { getActiveBuffs } from './actor-conditions.mjs';
import { heldSkillBuffs } from './held-buffs.mjs';
import { isDyingDebuff } from './dying.mjs';
import { registerExpirySource, sweepActors } from './duration-expiry.mjs';

const text = langText({ 'COG.DebuffTimer.Ended': '{debuff} ({source})' });

/** The buffs in force and the buffs held Skills keep, those with timer rows. */
function timerSources(actor) {
  return [...getActiveBuffs(actor), ...heldSkillBuffs(actor)]
    .filter((buff) => Array.isArray(buff?.system?.debuffTimers) && buff.system.debuffTimers.length);
}

/** The entries to end for the clock at `now`, with their source buff named. */
function collectEnded(now) {
  const time = Number(now) || 0;
  const entries = [];
  for (const actor of sweepActors()) {
    const sources = timerSources(actor);
    if (!sources.length) continue;
    const paused = isEffectPaused(actor);
    for (const debuff of Array.from(actor.items ?? [])) {
      if (debuff.type !== 'debuff' || isDyingDebuff(debuff) || transformationBody(debuff) || !debuffInForce(debuff, { paused })) continue;
      const startedAt = debuff.system?.durationConfig?.startedAt;
      if (!Number.isFinite(startedAt)) continue;
      const timer = debuffTimerFor(debuff.allTags instanceof Set ? debuff.allTags : getItemAllTags(debuff), sources);
      if (!timer || time - startedAt < timer.seconds) continue;
      const source = timer.source.sourceSkillName ?? timer.source.name ?? '';
      entries.push({
        label: text('COG.DebuffTimer.Ended', { debuff: publicDebuffName(debuff), source }),
        actorName: actor.name,
        expire: () => debuff.delete()
      });
    }
  }
  return entries;
}

let registered = false;
/** Register the 'debuff-timers' expiry source. Once, from the ready hook. */
export function registerDebuffTimers() {
  if (registered) return;
  registered = true;
  registerExpirySource('debuff-timers', {
    collect: (now) => collectEnded(now)
  });
}
