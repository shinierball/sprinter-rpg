/**
 * GM-only world bootstrap: background tables, journal, world macros, player permissions, mob token disposition, and
 * the first scene of an empty world.
 * The system's own compendiums are compiled at build time (`npm run build:packs`); nothing here writes to them.
 */
import { COG_MACROS } from '../data/macros.mjs';
import { macroKeyOf } from '../data/macro-key.mjs';
import { ensureBackgroundTables } from '../data/rules/background-table-rules.mjs';
import { ensureTagSystemJournal } from '../data/journal-tag-system.mjs';
import { SYSTEM_ID } from '../constants.mjs';
import { withFlags } from '../utils/flags.mjs';
import { DEFAULT_SCENE_FLAG } from '../utils/world/fresh-world.mjs';
import { offerBacklotImport } from '../documents/world/backlot-offer.mjs';
import { PLAYER_PERMISSIONS_GRANTED_SETTING, ITEM_CREATE_GRANTED_SETTING } from '../settings/player-permissions-setting.mjs';

export async function runGMWorldSetup() {
  // 0. Ensure default background RollTables (Tables 11, 12, 13) and Tag System Journal exist in the world
  await ensureBackgroundTables();
  await ensureTagSystemJournal();

  const MacroDocClass = CONFIG.Macro?.documentClass
    ?? globalThis.foundry?.documents?.Macro
    ?? globalThis.Macro;

  // 1. Ensure default macros exist in world with Observer ownership (default: 2) so all users can execute them
  if (game.macros && MacroDocClass) {
    for (const mData of COG_MACROS) {
      const existing = game.macros.find ? game.macros.find(m => macroKeyOf(m) === macroKeyOf(mData) || m.name === mData.name) : null;
      if (!existing) {
        try {
          await MacroDocClass.create({
            name: mData.name,
            type: mData.type,
            img: mData.img,
            command: mData.command,
            scope: mData.scope || 'global',
            ownership: { default: 2 },
            flags: mData.flags || {}
          });
        } catch (err) {
          console.warn(`Sprinter RPG | Could not create world macro "${mData.name}":`, err);
        }
      } else {
        // A world macro carrying the system macroKey follows the code: stale command/img are rewritten.
        // A GM's own macro that merely shares the name has no matching key and is left alone.
        const key = macroKeyOf(mData);
        const isSystemMacro = !!key && macroKeyOf(existing) === key;
        const changes = {};
        if (isSystemMacro && existing.command !== mData.command) changes.command = mData.command;
        if (isSystemMacro && existing.img !== mData.img) changes.img = mData.img;
        if (existing.ownership && existing.ownership.default < 2) changes['ownership.default'] = 2;
        if (Object.keys(changes).length) {
          try {
            await existing.update(changes);
          } catch (err) {
            console.warn(`Sprinter RPG | Could not update world macro "${mData.name}":`, err);
          }
        }
      }
    }
  }

  // 2. Ensure standard players have permissions to create crawlers, place tokens, and upload assets
  await ensurePlayerRolePermissions();
  await ensurePlayerItemCreate();

  // 3. Mobs must stay Hostile even when the world's default token configuration says Friendly
  await ensureMobTokenDisposition();

  // 4. A world with no scenes starts on Earth: Surface
  await ensureDefaultScene();

  // 5. The GM is offered the example Backlot scene once
  await offerBacklotImport();
}

/**
 * The scene an empty world starts on: Foundry's bundled ruins backdrop (`ui/backgrounds/setup.webp`), sized to the
 * image so it is not stretched. The grid is the system default (system.json `grid`).
 */
const DEFAULT_SCENE = Object.freeze({
  name: 'Earth: Surface',
  background: 'ui/backgrounds/setup.webp',
  width: 3840,
  height: 1920
});

/**
 * Create and activate the Earth: Surface scene when the world has no scenes at all. A world that has any scene, even
 * after the GM deleted this one, is left alone.
 * @returns {Promise<object|null>} the created scene, or null when nothing was created
 */
async function ensureDefaultScene() {
  const scenes = globalThis.game?.scenes;
  if (!scenes || (scenes.size ?? scenes.length ?? 0) > 0) return null;
  const SceneDocClass = CONFIG.Scene?.documentClass
    ?? globalThis.foundry?.documents?.Scene
    ?? globalThis.Scene;
  if (typeof SceneDocClass?.create !== 'function') return null;
  const { name, background, width, height } = DEFAULT_SCENE;
  try {
    // The flag marks this scene as the system's own, so a later offer can tell it from a scene the GM made.
    return await SceneDocClass.create(withFlags({
      name,
      width,
      height,
      active: true,
      navigation: true,
      levels: [{ name, background: { src: background } }]
    }, { [DEFAULT_SCENE_FLAG]: true }));
  } catch (err) {
    console.warn(`Sprinter RPG | Could not create the "${name}" scene:`, err);
    return null;
  }
}

/**
 * Foundry v14's world setting `core.prototypeTokenOverrides` is re-applied every time a prototype
 * token loads, so it beats whatever disposition the mob data or `_preCreate` stored. New worlds ship
 * with a base disposition of Friendly, which filed mobs under the Crawler phase. Pin the `mob`
 * type to Hostile unless the GM already chose a disposition for mobs.
 * @returns {Promise<boolean>} True if the setting was updated
 */
export async function ensureMobTokenDisposition() {
  if (!globalThis.game?.settings) return false;
  let current;
  try {
    current = game.settings.get('core', 'prototypeTokenOverrides');
  } catch (err) {
    console.warn('Sprinter RPG | Could not read the default token configuration:', err);
    return false;
  }
  const plain = typeof current?.toObject === 'function' ? current.toObject() : current;
  const clone = JSON.parse(JSON.stringify(plain ?? {}));
  const existing = clone.mob?.disposition;
  if (existing !== undefined && existing !== null) return false;
  clone.mob = { ...(clone.mob ?? {}), disposition: globalThis.CONST?.TOKEN_DISPOSITIONS?.HOSTILE ?? -1 };
  try {
    await game.settings.set('core', 'prototypeTokenOverrides', clone);
    return true;
  } catch (err) {
    console.warn('Sprinter RPG | Could not pin mob token disposition to Hostile:', err);
    return false;
  }
}

export const REQUIRED_PLAYER_PERMISSIONS = [
  'ACTOR_CREATE',
  'ITEM_CREATE',
  'TOKEN_CREATE',
  'REGION_CREATE',
  'FILES_UPLOAD',
  'FILES_BROWSE'
];

/**
 * Grant the Player role each permission in `permissions` that it lacks, once per `marker` world setting.
 * @param {string} marker the world setting that records the grant was made
 * @param {string[]} permissions
 * @returns {Promise<boolean>} True if permissions were updated
 */
async function grantPlayerPermissionsOnce(marker, permissions) {
  if (!globalThis.game?.settings) return false;
  if (game.settings.get(SYSTEM_ID, marker)) return false;
  let currentPermissions;
  try {
    currentPermissions = game.settings.get('core', 'permissions') ?? {};
  } catch (err) {
    console.warn('Sprinter RPG | Could not read core permissions setting:', err);
    return false;
  }

  const playerRole = globalThis.CONST?.USER_ROLES?.PLAYER ?? 1;
  const clone = globalThis.foundry?.utils?.deepClone
    ? foundry.utils.deepClone(currentPermissions)
    : JSON.parse(JSON.stringify(currentPermissions));
  let modified = false;

  for (const perm of permissions) {
    const roles = Array.isArray(clone[perm]) ? [...clone[perm]] : [];
    if (!roles.includes(playerRole)) {
      roles.push(playerRole);
      clone[perm] = roles;
      modified = true;
    }
  }

  if (modified) {
    try {
      await game.settings.set('core', 'permissions', clone);
      console.log(`Sprinter RPG | Auto-configured player role permissions (${permissions.join(', ')}).`);
    } catch (err) {
      console.warn('Sprinter RPG | Failed to save core permissions setting:', err);
      return false;
    }
  }

  await game.settings.set(SYSTEM_ID, marker, true);
  return modified;
}

/**
 * Automatically configures world role permissions so standard players can
 * create crawlers, upload portrait/token artwork, and place tokens on scenes.
 * Runs once per world (recorded in a world setting) from the active GM's runGMWorldSetup; a permission a GM later
 * removes stays removed.
 * @returns {Promise<boolean>} True if permissions were updated, false if already granted or already configured
 */
export async function ensurePlayerRolePermissions() {
  return grantPlayerPermissionsOnce(PLAYER_PERMISSIONS_GRANTED_SETTING, REQUIRED_PLAYER_PERMISSIONS);
}

/**
 * One-time grant of Item create to the Player role in a world set up before players could create Items (a new world
 * already got it from `ensurePlayerRolePermissions`). Recorded in its own world setting, so a GM's later removal stands.
 * @returns {Promise<boolean>} True if permissions were updated
 */
async function ensurePlayerItemCreate() {
  return grantPlayerPermissionsOnce(ITEM_CREATE_GRANTED_SETTING, ['ITEM_CREATE']);
}

