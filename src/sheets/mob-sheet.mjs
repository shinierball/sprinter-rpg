import { COGCrawlerSheet } from './crawler-sheet.mjs';
import { isGeneratorActor } from '../utils/generator/generator-config.mjs';
import { fireGenerator } from '../documents/generator/generator-events.mjs';
import { localiseKey } from '../utils/lang-text.mjs';
import { generatorSectionContext } from './mob-generator/context.mjs';
import { GENERATOR_ROW_ACTIONS, mergeSubmittedGeneratorRows } from './mob-generator/rows-host.mjs';

/** The header control that spawns from a generator at once; only a generator mob's sheet lists it, for a GM. */
const SPAWN_NOW_CONTROL = Object.freeze({ icon: 'fa-solid fa-seedling', label: 'COG.MobGenerator.Ask.SpawnNow', action: 'generatorSpawnNow' });

/** The token a generator's sheet stands for: its own (an unlinked token's sheet), else one of its tokens on a scene. */
const tokenOfSheet = (actor) => actor.token ?? actor.getActiveTokens?.(false, true)?.[0] ?? null;

/** "Spawn now": the sheet's generator spawns its manual count at once. */
async function spawnNow() {
  const token = tokenOfSheet(this.actor);
  if (!token) {
    globalThis.ui?.notifications?.warn?.(localiseKey('COG.MobGenerator.Ask.NoToken'));
    return;
  }
  await fireGenerator(token);
}

/**
 * Sheet for mobs. Renders the crawler parts (health bar -/+/Auto, boss tier, passive Stat Budget
 * and Boss Action Budget readouts) without the story and achievements tabs.
 */
export class COGMobSheet extends COGCrawlerSheet {
  static OMIT_TABS = { primary: ['story', 'achievements'] };

  static DEFAULT_OPTIONS = {
    classes: ['mob'],
    actions: { generatorSpawnNow: spawnNow, ...GENERATOR_ROW_ACTIONS }
  };

  /** @override A generator mob's sheet gets its Generator section; any other mob's gets none. */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.generator = globalThis.game?.user?.isGM && isGeneratorActor(this.actor) ? generatorSectionContext(this.actor, tokenOfSheet(this.actor)) : null;
    return context;
  }

  /** @override The generator's rows come back laid over the stored ones, so a field with no input (a tag query) keeps its value. */
  _processFormData(event, form, formData) {
    const data = super._processFormData(event, form, formData);
    mergeSubmittedGeneratorRows(this.actor, data);
    return data;
  }

  /** @override "Spawn now" is listed for a GM on a generator mob's sheet. */
  _getHeaderControls() {
    const controls = super._getHeaderControls();
    if (globalThis.game?.user?.isGM && isGeneratorActor(this.actor)) controls.push({ ...SPAWN_NOW_CONTROL });
    return controls;
  }
}
