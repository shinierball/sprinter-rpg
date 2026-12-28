/**
 * The mob generators' public API (`game.cog.generators`; docs/module-and-macro-api.md): spawn from a generator or an inline source,
 * list a scene's generators, count the live spawns of a key. The engine stays in `src/documents/generator/`; this module only
 * gates and joins it.
 */
import { spawn } from '../documents/generator/spawn.mjs';
import { aliveSpawns, listGenerators, sceneOf } from '../documents/generator/generator-scene.mjs';
import { evaluateGeneratorEvents, fireGenerator } from '../documents/generator/generator-events.mjs';
import { localiseKey } from '../utils/lang-text.mjs';

/** Run an entry that writes on the GM's client; a player's call gets the usual notice and null. */
const gmOnly = (run) => (...args) => {
  if (globalThis.game?.user?.isGM !== true) {
    globalThis.ui?.notifications?.warn?.(localiseKey('COG.MobGenerator.GmOnly'));
    return null;
  }
  return run(...args);
};

export const generatorsApi = Object.freeze({
  /** @see spawn in `documents/generator/spawn.mjs` */
  spawn: (source, options) => spawn(source, options),
  /**
   * Run an event against every armed generator on `event.scene`: each one's trigger rows give a count and it spawns (or, in
   * `ask` mode, posts its Spawn / Skip card). GM only.
   * @param {{ kind: string, scene: object|string, round?: number, combatId?: string, victim?: { uuid: string, tags: string[], spawnOf?: string, at?: { x: number, y: number } }, regionKey?: string, worldTime?: number, by?: string }} event
   *   `kind` selects the trigger rows that answer (a core kind or one a module registered); `scene` is a Scene or its id
   * @returns {Promise<Array<{ generator: string, count: number, mode: 'spawned'|'asked'|'shutdown', tokenIds: string[], over: number }>>|null}
   */
  emit: gmOnly((event) => evaluateGeneratorEvents([{ ...event, scene: sceneOf(event?.scene)?.id ?? '' }])),
  /**
   * The "Spawn now" press: `count` mobs from one generator at once (no `ask` card), whether or not it is armed. Without
   * `count` it takes its `manual` rows' sum, else 1. GM only.
   * @param {object|string} tokenRef a generator TokenDocument or its uuid
   * @param {{ count?: number }} [options]
   * @returns {Promise<{ tokenIds: string[], over: number, ruleBreak: boolean }|null>}
   */
  fire: gmOnly((tokenRef, options) => fireGenerator(tokenRef, options)),
  /**
   * @param {object|string} scene a Scene or its id
   * @returns {Array<{ token: object, key: string, armed: boolean, dead: boolean, alive: number, spawned: number, caps: object }>|null}
   */
  list: (scene) => listGenerators(sceneOf(scene)),
  /**
   * The tokens on a scene carrying a spawn key whose actor is not Dead.
   * @param {object|string} scene a Scene or its id
   * @param {{ key: string }} match
   * @returns {object[]|null}
   */
  aliveOf: (scene, { key = '' } = {}) => aliveSpawns(sceneOf(scene), { key: String(key ?? '').trim() })
});
