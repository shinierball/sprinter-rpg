/**
 * Core kinds of `generatorTriggers` (when a mob generator spawns; 10.99 D3.2), registered at import. A kind only reports:
 * `generatorFire(acc, row, ctx)` pushes `{ rowId, count, reason }` onto `acc.fires` and writes nothing.
 * ctx: { event, generatorUuid, key, scene, at: { x, y }, pixelsPerFoot, round, firstRound } (`scene` is the generator's scene id;
 * `event` is the plain event of `utils/generator/fire.mjs`).
 */
import { registerCoreKind } from './registry.mjs';
import { matchesTagQuery } from '../tag/tag-query.mjs';

const whole = (value, fallback) => (Number.isFinite(Number(value)) && value !== null && value !== '' ? Math.trunc(Number(value)) : fallback);

/** What a row asks for: `count`, a missing one reads 1, never below 0. */
const countOf = (row) => Math.max(0, whole(row?.count, 1));

const fire = (acc, row, count, reason) => {
  if (count <= 0) return false;
  acc.fires.push({ rowId: typeof row.id === 'string' ? row.id : '', count, reason });
  return true;
};

registerCoreKind('generatorTriggers', {
  id: 'round',
  label: 'COG.Rows.Kind.GeneratorTrigger.round.Label',
  hint: 'COG.Rows.Kind.GeneratorTrigger.round.Hint',
  fields: ['count', 'every', 'startRound'],
  apply: {
    // From `startRound` on, every `every`-th round (start 4, every 1: rounds 4, 5, 6 and on)
    generatorFire(acc, row, ctx) {
      const event = ctx?.event;
      if (event?.kind !== 'round') return false;
      const round = whole(event.round, 0);
      const start = Math.max(1, whole(row.startRound, 1));
      const every = Math.max(1, whole(row.every, 1));
      if (round < start || (round - start) % every !== 0) return false;
      return fire(acc, row, countOf(row), `round:${round}`);
    }
  }
});

registerCoreKind('generatorTriggers', {
  id: 'kill',
  label: 'COG.Rows.Kind.GeneratorTrigger.kill.Label',
  hint: 'COG.Rows.Kind.GeneratorTrigger.kill.Hint',
  fields: ['count', 'scope', 'range', 'query', 'includeOwn'],
  apply: {
    // `count` for each death in scope whose tags match the query; not the generator itself, and not its own spawn unless `includeOwn`
    generatorFire(acc, row, ctx) {
      const event = ctx?.event;
      const victim = event?.victim;
      if (event?.kind !== 'death' || !victim) return false;
      if (victim.uuid === ctx.generatorUuid) return false;
      if (row.includeOwn !== true && victim.spawnOf === ctx.generatorUuid) return false;
      const scope = row.scope || 'scene';
      if (scope === 'scene' && event.scene !== ctx.scene) return false;
      if (scope === 'radius') {
        const px = Number(ctx.pixelsPerFoot);
        if (event.scene !== ctx.scene || !victim.at || !ctx.at || !(px > 0)) return false;
        const feet = Math.hypot(victim.at.x - ctx.at.x, victim.at.y - ctx.at.y) / px;
        if (feet > Math.max(0, Number(row.range) || 0)) return false;
      }
      if (!matchesTagQuery(Array.isArray(victim.tags) ? victim.tags : [], row.query)) return false;
      return fire(acc, row, countOf(row), 'death');
    }
  }
});

registerCoreKind('generatorTriggers', {
  id: 'manual',
  label: 'COG.Rows.Kind.GeneratorTrigger.manual.Label',
  hint: 'COG.Rows.Kind.GeneratorTrigger.manual.Hint',
  fields: ['count'],
  apply: {
    // The sheet's "Spawn now" button and `game.cog.generators.fire`
    generatorFire(acc, row, ctx) {
      if (ctx?.event?.kind !== 'manual') return false;
      return fire(acc, row, countOf(row), 'manual');
    }
  }
});

registerCoreKind('generatorTriggers', {
  id: 'enter',
  label: 'COG.Rows.Kind.GeneratorTrigger.enter.Label',
  hint: 'COG.Rows.Kind.GeneratorTrigger.enter.Hint',
  fields: ['count'],
  apply: {
    // A crawler entered a `generatorLink` Region (role `trigger`) whose key is this generator's (`ctx.key`), on this generator's scene
    generatorFire(acc, row, ctx) {
      const event = ctx?.event;
      if (event?.kind !== 'enter' || !event.regionKey || event.regionKey !== ctx.key || event.scene !== ctx.scene) return false;
      return fire(acc, row, countOf(row), 'enter');
    }
  }
});
