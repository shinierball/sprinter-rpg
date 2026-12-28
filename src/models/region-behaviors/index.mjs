import { ZeroZoneBehaviorType } from './zero-zone-behavior.mjs';
import { TrapBehaviorType } from './trap-behavior.mjs';
import { CacheBehaviorType } from './cache-behavior.mjs';
import { SpawnZoneBehaviorType } from './spawn-zone-behavior.mjs';
import { EncounterBehaviorType } from './encounter-behavior.mjs';
import { GeneratorLinkBehaviorType } from './generator-link-behavior.mjs';

/** The Region behaviour data models by type, as `system.json` lists them: `init` registers them on `CONFIG.RegionBehavior.dataModels`. */
export const REGION_BEHAVIOR_MODELS = Object.freeze({
  zeroZone: ZeroZoneBehaviorType,
  trap: TrapBehaviorType,
  cache: CacheBehaviorType,
  spawnZone: SpawnZoneBehaviorType,
  encounter: EncounterBehaviorType,
  generatorLink: GeneratorLinkBehaviorType
});
