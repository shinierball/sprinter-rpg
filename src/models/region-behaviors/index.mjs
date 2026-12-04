import { ZeroZoneBehaviorType } from './zero-zone-behavior.mjs';
import { TrapBehaviorType } from './trap-behavior.mjs';
import { CacheBehaviorType } from './cache-behavior.mjs';

/** The Region behaviour data models by type, as `system.json` lists them: `init` registers them on `CONFIG.RegionBehavior.dataModels`. */
export const REGION_BEHAVIOR_MODELS = Object.freeze({
  zeroZone: ZeroZoneBehaviorType,
  trap: TrapBehaviorType,
  cache: CacheBehaviorType
});
