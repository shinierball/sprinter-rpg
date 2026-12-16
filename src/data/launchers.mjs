/**
 * Sprinter RPG: the launcher registry.
 *
 * One frozen entry per window that has a launcher outside another window (the Tools sidebar tab, the Actors directory's
 * create buttons, Configure Settings, shipped macros, the public openers). A window class reads its own entry for `window.title`, `window.icon`
 * and `gmOnly` (`static LAUNCHER`), so the title, the icon and the permission are written once. Imports nothing above
 * the data layer (rail 1); the id-to-class table lives in `src/hooks/`.
 */

/** @typedef {'table'|'combat'|'create'|'libraries'|'setup'} ToolGroupId */

/**
 * @typedef {object} LauncherEntry
 * @property {string} id        kebab-case, unique; never stored (a macro's stored key is `macroKey`)
 * @property {string} titleKey  lang key of the window's title: the one name of the window
 * @property {string} icon      Font Awesome classes: the window's icon and every launcher's
 * @property {boolean} gmOnly   a player gets no launcher and `open()` warns them
 * @property {{ order: number, labelKey: string }} [sidebar]  a create button in the Actors directory's header
 * @property {{ group: ToolGroupId, order: number }} [tools]  a cell of the Tools sidebar tab
 * @property {{ key: string, hintKey: string }} [menu] a Configure Settings menu; `restricted` = `gmOnly`
 * @property {string} [macroKey] the stored `macroKey` flag value of the shipped macro that opens it
 * @property {string} [api]      the public opener a macro calls
 */

/** The Tools tab's groups, in the order the tab shows them; a group's heading key is `COG.Tools.Group.<id>`. */
const TOOL_GROUPS = Object.freeze(['table', 'combat', 'create', 'libraries', 'setup']);

const sidebar = (order, labelKey) => Object.freeze({ order, labelKey });
const tools = (group, order) => Object.freeze({ group, order });
const menu = (key) => Object.freeze({ key, hintKey: `COG.Launcher.MenuHint.${key}` });
const entry = (fields) => Object.freeze({ gmOnly: false, ...fields });

/** @type {ReadonlyArray<Readonly<LauncherEntry>>} */
const LAUNCHERS = Object.freeze([
  entry({ id: 'crawler-creator', titleKey: 'COG.WindowTitle.CrawlerCreator', icon: 'fa-solid fa-skull-crossbones', sidebar: sidebar(10, 'COG.Launcher.NewCrawler'), tools: tools('create', 10), macroKey: 'crawler-creator', api: 'window.cog.openCrawlerCreator' }),
  entry({ id: 'mob-workbench', titleKey: 'COG.Workbench.Mob.Title', icon: 'fa-solid fa-dragon', gmOnly: true, sidebar: sidebar(20, 'COG.Directory.NewMob'), tools: tools('create', 20), api: 'window.cog.openMobWorkbench' }),
  entry({ id: 'mob-creator', titleKey: 'COG.MobCreator.Title', icon: 'fa-solid fa-dragon', gmOnly: true, api: 'game.cog.openMobCreator' }),
  entry({ id: 'pet-creator', titleKey: 'COG.WindowTitle.PetCreator', icon: 'fa-solid fa-paw', gmOnly: true, sidebar: sidebar(30, 'COG.Launcher.NewPet'), tools: tools('create', 30), api: 'window.cog.openPetCreator' }),
  entry({ id: 'hub-creator', titleKey: 'COG.HubCreator.Title', icon: 'fa-solid fa-map-location-dot', gmOnly: true, sidebar: sidebar(40, 'COG.Launcher.NewHub'), tools: tools('create', 60) }),
  entry({ id: 'hubs', titleKey: 'COG.Hub.Window.Title', icon: 'fa-solid fa-map', gmOnly: true, sidebar: sidebar(50, 'COG.Hub.Window.Launcher'), macroKey: 'hubs', api: 'window.cog.openHubs' }),
  entry({ id: 'session-manager', titleKey: 'COG.WindowTitle.SessionManager', icon: 'fa-solid fa-calendar-days', tools: tools('table', 10), macroKey: 'session-manager', api: 'window.cog.openSessionManager' }),
  entry({ id: 'grind-manager', titleKey: 'COG.WindowTitle.GrindManager', icon: 'fa-solid fa-dumbbell', tools: tools('table', 20), macroKey: 'grind-hub', api: 'window.cog.openGrindApp' }),
  entry({ id: 'contest-tracker', titleKey: 'COG.Contest.Tracker.Title', icon: 'fa-solid fa-flag-checkered', gmOnly: true, tools: tools('table', 30), api: 'window.cog.openContestTracker' }),
  entry({ id: 'mercenary-guild', titleKey: 'COG.WindowTitle.MercenaryGuild', icon: 'fa-solid fa-users-gear', tools: tools('table', 40), api: 'window.cog.openMercenaryGuild' }),
  entry({ id: 'item-library', titleKey: 'COG.WindowTitle.ItemLibrary', icon: 'fa-solid fa-shield-halved', tools: tools('libraries', 10), api: 'window.cog.openItemManager' }),
  entry({ id: 'spell-library', titleKey: 'COG.WindowTitle.SpellLibrary', icon: 'fa-solid fa-wand-magic-sparkles', tools: tools('libraries', 20), api: 'window.cog.openSpellManager' }),
  entry({ id: 'skill-library', titleKey: 'COG.WindowTitle.SkillLibrary', icon: 'fa-solid fa-book-bookmark', tools: tools('libraries', 30), api: 'window.cog.openSkillManager' }),
  entry({ id: 'buff-library', titleKey: 'COG.WindowTitle.BuffLibrary', icon: 'fa-solid fa-shield-virus', tools: tools('libraries', 40), api: 'window.cog.openBuffManager' }),
  entry({ id: 'achievement-library', titleKey: 'COG.WindowTitle.AchievementLibrary', icon: 'fa-solid fa-trophy', tools: tools('libraries', 50), api: 'window.cog.openAchievementManager' }),
  entry({ id: 'tag-manager', titleKey: 'COG.WindowTitle.TagManager', icon: 'fa-solid fa-tags', tools: tools('libraries', 60), api: 'window.cog.openTagManager' }),
  entry({ id: 'class-studio', titleKey: 'COG.WindowTitle.ClassStudio', icon: 'fa-solid fa-graduation-cap', tools: tools('create', 40), macroKey: 'class-creator', api: 'window.cog.openClassCreator' }),
  entry({ id: 'race-studio', titleKey: 'COG.WindowTitle.RaceStudio', icon: 'fa-solid fa-dna', tools: tools('create', 50), macroKey: 'race-creator', api: 'window.cog.openRaceCreator' }),
  entry({ id: 'combat-metrics', titleKey: 'COG.WindowTitle.CombatMetrics', icon: 'fa-solid fa-chart-line', tools: tools('combat', 10), macroKey: 'combat-metrics', api: 'window.cog.openCombatMetrics' }),
  entry({ id: 'combat-simulator', titleKey: 'COG.CombatSim.Window.Title', icon: 'fa-solid fa-dice-d20', gmOnly: true, tools: tools('combat', 20), api: 'game.cog.combatSim.open' }),
  entry({ id: 'combat-archive', titleKey: 'COG.WindowTitle.CombatArchive', icon: 'fa-solid fa-book-skull', tools: tools('combat', 30), api: 'window.cog.openCombatArchive' }),
  entry({ id: 'rapid-batch-import', titleKey: 'COG.WindowTitle.RapidBatchImport', icon: 'fa-solid fa-bolt', gmOnly: true, tools: tools('table', 50), api: 'window.cog.openRapidBatchImport' }),
  entry({ id: 'theme-cleanup', titleKey: 'COG.ThemeCleanup.Title', icon: 'fa-solid fa-broom', gmOnly: true, tools: tools('setup', 30), menu: menu('themeCleanup') }),
  entry({ id: 'space-prices', titleKey: 'COG.SpacePrices.Title', icon: 'fa-solid fa-coins', gmOnly: true, tools: tools('setup', 50), menu: menu('spacePrices') }),
  entry({ id: 'item-prices', titleKey: 'COG.ItemPrices.Title', icon: 'fa-solid fa-scale-balanced', gmOnly: true, tools: tools('setup', 40), menu: menu('itemPrices') }),
  entry({ id: 'sourcery-importer', titleKey: 'COG.WindowTitle.SourceryImporter', icon: 'fa-solid fa-file-import', gmOnly: true, tools: tools('setup', 20), menu: menu('sourceryImporter') }),
  entry({ id: 'gear-sets', titleKey: 'COG.GearSets.Window.Title', icon: 'fa-solid fa-shirt', tools: tools('setup', 10), menu: menu('gearSets') })
]);

const BY_ID = new Map(LAUNCHERS.map((l) => [l.id, l]));

/**
 * The entry of an id.
 * @param {string} id
 * @returns {Readonly<LauncherEntry>}
 * @throws {Error} on an unknown id (a programming error)
 */
export function launcher(id) {
  const found = BY_ID.get(id);
  if (!found) throw new Error(`Unknown launcher "${id}"`);
  return found;
}

/**
 * The entries with a create button in the Actors directory's header, in `sidebar.order`. `launcherCells` filters `gmOnly` by user.
 * @returns {Readonly<LauncherEntry>[]}
 */
export function sidebarLaunchers() {
  return LAUNCHERS.filter((l) => l.sidebar).sort((a, b) => a.sidebar.order - b.sidebar.order);
}

/**
 * The entries with a Configure Settings menu.
 * @returns {Readonly<LauncherEntry>[]}
 */
export function menuLaunchers() {
  return LAUNCHERS.filter((l) => l.menu);
}

/**
 * The cells of a launcher grid, written once for every renderer: the `gmOnly` entries dropped unless the user is a GM,
 * labels localized (an entry with a `sidebar.labelKey` by that label unless `titles` is set, any other by the window
 * title), the title as tooltip.
 * @param {Readonly<LauncherEntry>[]} entries
 * @param {{ isGM: boolean, titles?: boolean }} options `titles`: every label is the window title
 * @returns {{ id: string, label: string, icon: string, tooltip: string }[]}
 */
export function launcherCells(entries, { isGM, titles = false }) {
  const localize = (key) => globalThis.game?.i18n?.localize?.(key) ?? key;
  return entries
    .filter((l) => isGM || !l.gmOnly)
    .map((l) => {
      const tooltip = localize(l.titleKey);
      return { id: l.id, label: !titles && l.sidebar?.labelKey ? localize(l.sidebar.labelKey) : tooltip, icon: l.icon, tooltip };
    });
}

/**
 * The Tools tab's groups for a user: each group's heading and cells (window titles, in `tools.order`), in `TOOL_GROUPS`
 * order; a group with no cell for this user is dropped.
 * @param {{ isGM: boolean }} options
 * @returns {{ id: ToolGroupId, label: string, cells: { id: string, label: string, icon: string, tooltip: string }[] }[]}
 */
export function toolGroups({ isGM }) {
  const localize = (key) => globalThis.game?.i18n?.localize?.(key) ?? key;
  return TOOL_GROUPS
    .map((id) => {
      const entries = LAUNCHERS.filter((l) => l.tools?.group === id).sort((a, b) => a.tools.order - b.tools.order);
      return { id, label: localize(`COG.Tools.Group.${id}`), cells: launcherCells(entries, { isGM, titles: true }) };
    })
    .filter((group) => group.cells.length);
}
