/**
 * Region behavior "Spawn Zone" (10.78f): a named place on a scene where a fight's group stands when its scenario row names
 * the same `zone` key. The Region does the geometry; this behavior holds only the key. Nothing happens when a token moves
 * in: `runScenario` reads `sceneSpawnZones(scene)` (documents/hub/spawn-zone.mjs).
 */

/** The behavior type id, as `system.json` lists it. */
export const SPAWN_ZONE_BEHAVIOR_TYPE = 'spawnZone';

const BaseType = globalThis.foundry?.data?.regionBehaviors?.RegionBehaviorType ?? globalThis.foundry?.abstract?.TypeDataModel ?? class {};

export class SpawnZoneBehaviorType extends BaseType {
  /** @override */
  static LOCALIZATION_PREFIXES = ['BEHAVIOR.TYPES.spawnZone', 'BEHAVIOR.TYPES.base'];

  /** @override */
  static defineSchema() {
    const fields = globalThis.foundry.data.fields;
    return { key: new fields.StringField({ initial: '' }) };
  }

  /** @override No events: the zone is only read. */
  static events = {};
}
