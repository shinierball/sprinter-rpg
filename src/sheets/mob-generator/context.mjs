/**
 * The mob sheet's Generator section: the stored configuration as 1-to-1 inputs with their option
 * lists precomputed, the derived readouts (alive, spawned, disarm progress, armed or disarmed, what happens when it is destroyed)
 * and the trigger and disarm row editors. Pure over the actor and its token: nothing is written here.
 */
import { generatorConfigOf } from '../../utils/generator/generator-config.mjs';
import { GENERATOR_ON_DISARM, GENERATOR_PRODUCE_MODES, GENERATOR_SKILL_DISARM, GENERATOR_SPAWN_MODES } from '../../data/rules/generator-rules.mjs';
import { aliveSpawns } from '../../documents/generator/generator-scene.mjs';
import { contingencyItemOf } from '../../utils/contingency/contingency-item.mjs';
import { getSkillDamageData } from '../../documents/actor/combat-skill-damage.mjs';
import { actingRank } from '../../utils/skill/rank-source.mjs';
import { localiseKey as t } from '../../utils/lang-text.mjs';
import { generatorRowEditors } from './rows-host.mjs';

const WORDS = 'COG.MobGenerator.Sheet';

const options = (ids, selected, key) => ids.map((id) => ({ value: id, label: t(`${WORDS}.${key}.${id}`), selected: id === selected }));
/** `{value}/{cap}`, or the value alone when there is no cap (a cap of 0 is none). */
const ofCap = (value, cap) => (cap > 0 ? `${value}/${cap}` : `${value}`);

/**
 * The first item a `use` event-trigger row on the actor names and the actor carries (its Contingency), with the row.
 * @param {Actor} actor
 * @returns {{ item: Item, row: object }|null}
 */
function contingencyTarget(actor) {
  for (const source of actor.items ?? []) {
    for (const row of source.system?.eventTriggers ?? []) {
      if (row?.kind !== 'use' || row.disabled === true) continue;
      const item = contingencyItemOf(actor, row.identifier);
      if (item) return { item, row };
    }
  }
  return null;
}

/** The flat damage a skill adds at its Rank: each add row once, a row scaled by Rank once per Rank. */
function flatDamageOf(item, rank) {
  return (item.system?.damageModifiers ?? []).reduce((sum, row) => {
    if (row?.mode !== 'add' || row.disabled === true) return sum;
    return sum + (Number(row.value) || 0) * (row.scaleBy?.source === 'rank' ? rank : 1);
  }, 0);
}

/**
 * What a generator does when its Health Bars run out, read from the carried item its Contingency names: `Self Destruct R4: 4d6+4
 * Force, 50 ft + 50 ft Splash, on 0 bars`, or "Does not explode" when no Contingency row names a carried item (D7.5).
 * @param {Actor} actor
 * @returns {string}
 */
function explosionLineOf(actor) {
  const target = contingencyTarget(actor);
  if (!target) return t(`${WORDS}.NoExplosion`);
  const { item, row } = target;
  const rank = actingRank(item);
  let damage = '';
  if (item.type === 'skill' && item.system?.hasDamage) {
    try {
      const data = getSkillDamageData(actor, item);
      const flat = flatDamageOf(item, rank);
      damage = `${data.baseDice}${flat ? `${flat > 0 ? '+' : ''}${flat}` : ''} ${data.damageType}`.trim();
    } catch (error) {
      console.warn('Sprinter RPG | The generator sheet could not read its explosion damage:', error);
    }
  }
  const area = item.system?.area?.hasArea ? t(`${WORDS}.ExplosionArea`, { radius: item.system.area.radius, splash: item.system.area.splash }) : '';
  const when = row.event === 'bars' ? t(`${WORDS}.AtBars`, { bars: Number(row.atBars) || 0 }) : t(`${WORDS}.OnEvent`, { event: row.event });
  return [`${item.name} R${rank}${damage ? `: ${damage}` : ''}`, area, when].filter(Boolean).join(', ');
}

/**
 * The Generator section of a generator mob's sheet.
 * @param {Actor} actor a mob carrying `mob.generator`
 * @param {object|null} token the generator's token (its scene counts what is alive), or null when the sheet has none
 */
export function generatorSectionContext(actor, token) {
  const config = generatorConfigOf(actor.system);
  const alive = token?.parent ? aliveSpawns(token.parent, { generator: token.uuid }).length : 0;
  const skillRow = config.disarms.find((row) => row.kind === GENERATOR_SKILL_DISARM);
  const armed = config.state.armed;
  const tiles = [
    { key: 'alive', label: t(`${WORDS}.Alive`), value: ofCap(alive, config.caps.maxAlive), tip: t(`${WORDS}.AliveTip`) },
    { key: 'spawned', label: t(`${WORDS}.Spawned`), value: ofCap(config.state.spawned, config.caps.budget), tip: t(`${WORDS}.SpawnedTip`) },
    ...(skillRow ? [{ key: 'disarm', label: t(`${WORDS}.Disarm`), value: `${config.state.disarmed}/${skillRow.checks}`, tip: t(`${WORDS}.DisarmTip`) }] : [])
  ];
  return {
    key: config.key,
    produceUuid: config.produce.uuid,
    produceTableUuid: config.produce.tableUuid,
    produceZone: config.produce.zone,
    caps: config.caps,
    armed,
    produceModeOptions: options(GENERATOR_PRODUCE_MODES, config.produce.mode, 'Produce'),
    spawnModeOptions: options(GENERATOR_SPAWN_MODES, config.spawnMode, 'SpawnMode'),
    onDisarmOptions: options(GENERATOR_ON_DISARM, config.onDisarm, 'OnDisarm'),
    tiles,
    badge: { text: t(`${WORDS}.${armed ? 'Armed' : 'Disarmed'}`), armed, tip: t(`${WORDS}.${armed ? 'ArmedTip' : 'DisarmedTip'}`) },
    explosion: explosionLineOf(actor),
    rowEditors: generatorRowEditors(actor)
  };
}
