/**
 * World/client settings registration.
 */
import { refreshEnvironmentDisplays, onCurrentFloorChange, reprepareFloorReaders, CRAWLER_COUNT_SETTING, FLOOR_TIMER_SETTING } from '../documents/actor/actor-environment.mjs';
import { SYSTEM_ID } from '../constants.mjs';
import { AI_IMBALANCE_SETTING, DEFAULT_IMBALANCE, currentImbalance } from '../utils/imbalance/imbalance-setting.mjs';
import { OBSTACLES_FOR_PLAYERS_SETTING } from '../data/rules/obstacle-rules.mjs';
import { VIEWER_GAUGE_LEVEL_SETTING, VIEWER_GAUGE_LIVE_SETTING, VIEWER_GAUGE_TOP_SETTING, onViewerGaugeSettingChange } from '../utils/viewer-gauge/gauge-state.mjs';
import { VIEWER_GAUGE_TOPS, DEFAULT_VIEWER_GAUGE_TOP } from '../utils/viewer-gauge/gauge-scale.mjs';
import { HUD_HIDDEN_SETTING, VIEWER_GAUGE_HIDDEN_SETTING, refreshHudVisibility } from '../utils/effects/hud-visibility.mjs';
import { STOCK_SITUATIONS_OPEN_SETTING } from '../utils/attack/stock-situations.mjs';
import { EXPLORING_HAZARDS_SETTING, TRAVEL_PACE_SETTING, TRAVEL_LOG_SETTING } from '../utils/exploring/exploring-settings.mjs';
import { ZERO_ZONE_SETTING, onZeroZoneChange } from '../utils/effects/zero-zone.mjs';
import { PVP_COMBAT_SETTING } from '../documents/combat/pvp-rounds.mjs';
import { RULE_BREAK_MODES, RULE_BREAK_MODE_SETTING } from '../utils/rule-break.mjs';
import { WORSHIP_TRACKING, WORSHIP_TRACKING_SETTING } from '../utils/deity/devotion.mjs';
import { contentRegistry } from '../content/registry.mjs';
import { SPACE_PRICES_SETTING } from '../data/rules/space-rank-rules.mjs';
import { ITEM_PRICES_SETTING } from '../documents/item/item-value.mjs';
import { refreshOpenActorSheets } from '../utils/ui/related-sheets.mjs';
import { invalidateTagBehaviour, TAG_OVERRIDES_SETTING } from '../utils/tag/tag-behaviour.mjs';
import { PERCENT_STAT_SETTING, PERCENT_STAT_MODES } from '../utils/character/stat-percent.mjs';
import { AREA_TARGETING_SETTING, AREA_TARGETING_MODES } from '../utils/area/area-targeting.mjs';
import { PAID_DR_STAT_SETTING, PAID_DR_STAT_MODES } from '../utils/character/paid-dr-stat.mjs';
import { lockOwnedPercentRows } from '../documents/actor/percent-lock.mjs';
import { ACTION_HUD_POSITION_SETTING } from '../utils/ui/action-hud-position.mjs';
import { PAGE_ZERO_OPENING, PAGE_ZERO_OPENING_SETTING, PAGE_ZERO_SIZE_SETTING } from '../utils/ui/page-zero-window.mjs';
import { SMALL_SCREEN_MODES, SMALL_SCREEN_SETTING } from '../utils/ui/small-screen.mjs';
import { PENDING_SECRETS_SETTING } from '../documents/pending-secrets.mjs';
import { ACTIVE_SESSION_SETTING, SESSIONS_SETTING } from '../documents/session/session-store.mjs';
import { ARCHIVED_COMBATS_SETTING } from '../documents/combat/archive.mjs';
import { CURRENT_FLOOR_SETTING } from '../utils/floor/current-floor.mjs';
import { CURRENT_NEIGHBORHOOD_SETTING } from '../utils/hub/current-neighborhood.mjs';
import { SCENE_EPOCH_SETTING } from '../documents/actor/dungeon-time.mjs';
import { SHOW_GM_RULE_BREAKS_SETTING } from '../utils/rule-break-visibility.mjs';
import { CUSTOM_TAGS_SETTING } from '../data/tag-definitions.mjs';
import { GEAR_SETS_SETTING } from '../data/rules/gear-sets.mjs';
import { PRIMARY_THEME_SETTING, DISABLED_THEMES_SETTING } from '../content/registry/themes.mjs';
import { AI_CONTENT_SETTING } from '../content/registry/authorship.mjs';
import { PLAYER_PERMISSIONS_GRANTED_SETTING, ITEM_CREATE_GRANTED_SETTING } from './player-permissions-setting.mjs';
import { BACKLOT_OFFERED_SETTING } from './backlot-offered-setting.mjs';
import { THEME_CLEANUP_SEEN_SETTING } from '../content/theme-cleanup.mjs';
import { STANDING_DIFFICULTY_SETTING } from '../utils/roll/check-difficulty.mjs';
import { DELIBERATE_PAUSE_SETTING, UNPAUSE_BY_DEFAULT_SETTING } from '../utils/time/pause-settings.mjs';
import { XP_CONFIG_SETTING, DEFAULT_XP_WEIGHTS } from '../utils/combat/xp-config.mjs';
import { SHEET_PDF_SETTING } from '../utils/ui/sheet-pdf-setting.mjs';
import { SHEET_COLUMNS_SETTING } from '../utils/ui/sheet-columns.mjs';
import { HELP_PROMPT_SETTING } from '../utils/roll/help-dice.mjs';
import { GRIND_TABLES_SETTING } from '../content/grind-tables.mjs';
import { menuLaunchers } from '../data/launchers.mjs';
import { LIVE_FLAGS, registerLiveFlags } from '../utils/live-flags.mjs';
import { bookCollapseHours } from '../utils/floor/collapse-time.mjs';
import { POPULARITY_CHECKLIST_SETTING, emptyChecklistState } from '../documents/actor/popularity-checklist.mjs';
import { registerPrizeWriterSettings } from '../utils/item-from-words/prize-writer-settings.mjs';
import { MIGRATED_VERSION_SETTING, isMigrationWrite } from '../documents/migrations/world-migration.mjs';

/**
 * Register the system settings. `src/hooks` hands in what lives above this layer: the menu types by launcher id
 * (`launchers['theme-cleanup']`, one per menu entry of the launcher registry) and the `aiContent` `onChange` handler.
 */
export function registerSettings({ launchers, onAiContentChange }) {
  // Register System Settings
  registerPrizeWriterSettings(game.settings);

  game.settings.register(SYSTEM_ID, ARCHIVED_COMBATS_SETTING, {
    name: 'Archived Combats',
    hint: 'Stores permanently archived combat encounters and round-by-round action history.',
    scope: 'world',
    config: false,
    type: Array,
    default: []
  });

  game.settings.register(SYSTEM_ID, SESSIONS_SETTING, {
    name: 'Party Sessions',
    hint: 'Stores active and historical crawler party session records.',
    scope: 'world',
    config: false,
    type: Array,
    default: []
  });

  game.settings.register(SYSTEM_ID, POPULARITY_CHECKLIST_SETTING, {
    name: 'Popularity Checklist',
    hint: 'Stores the Popularity checklist records: applied checks, the floor last left, and Fan Box floors.',
    scope: 'world',
    config: false,
    type: Object,
    default: emptyChecklistState()
  });

  game.settings.register(SYSTEM_ID, PENDING_SECRETS_SETTING, {
    name: 'Pending Secrets',
    hint: 'Secret debuffs held GM-side until the GM reveals them or fires the change.',
    scope: 'world',
    config: false,
    type: Array,
    default: []
  });

  game.settings.register(SYSTEM_ID, ACTION_HUD_POSITION_SETTING, {
    name: 'Action HUD Position',
    hint: 'Where this client dragged the crawler Action HUD. Empty means docked below the scene navigation.',
    scope: 'client',
    config: false,
    type: Object,
    default: null
  });

  game.settings.register(SYSTEM_ID, PAGE_ZERO_SIZE_SETTING, {
    name: 'Play Page Size',
    hint: 'The window size this client last gave the character sheet on the play page.',
    scope: 'client',
    config: false,
    type: Object,
    default: null
  });

  game.settings.register(SYSTEM_ID, PAGE_ZERO_OPENING_SETTING, {
    name: 'Open character sheets on the play page',
    hint: 'Which page a crawler sheet opens on. The default follows your role: players open on the play page, the GM on the full sheet.',
    scope: 'client',
    config: true,
    type: String,
    choices: {
      [PAGE_ZERO_OPENING.DEFAULT]: 'Default (players: play page, GM: full sheet)',
      [PAGE_ZERO_OPENING.PLAY]: 'Play page',
      [PAGE_ZERO_OPENING.FULL]: 'Full sheet'
    },
    default: PAGE_ZERO_OPENING.DEFAULT
  });

  game.settings.register(SYSTEM_ID, SMALL_SCREEN_SETTING, {
    name: 'COG.SmallScreen.SettingName',
    hint: 'COG.SmallScreen.SettingHint',
    scope: 'client',
    config: true,
    requiresReload: true,
    type: String,
    choices: {
      [SMALL_SCREEN_MODES.AUTO]: 'COG.SmallScreen.Auto',
      [SMALL_SCREEN_MODES.ON]: 'COG.SmallScreen.On',
      [SMALL_SCREEN_MODES.OFF]: 'COG.SmallScreen.Off'
    },
    default: SMALL_SCREEN_MODES.AUTO
  });

  game.settings.register(SYSTEM_ID, HUD_HIDDEN_SETTING, {
    name: 'COG.Hud.SettingName',
    hint: 'COG.Hud.SettingHint',
    scope: 'client',
    config: true,
    type: Boolean,
    default: false,
    onChange: () => refreshHudVisibility()
  });

  game.settings.register(SYSTEM_ID, VIEWER_GAUGE_HIDDEN_SETTING, {
    name: 'COG.ViewerGauge.SettingName',
    hint: 'COG.ViewerGauge.SettingHint',
    scope: 'client',
    config: true,
    type: Boolean,
    default: false,
    onChange: () => refreshHudVisibility()
  });

  // The viewer gauge (10.98): the GM's level, whether players see it, and the top of its flavour count. All world scope.
  game.settings.register(SYSTEM_ID, VIEWER_GAUGE_LEVEL_SETTING, {
    scope: 'world', config: false, type: Number, default: 0, onChange: onViewerGaugeSettingChange
  });
  game.settings.register(SYSTEM_ID, VIEWER_GAUGE_LIVE_SETTING, {
    scope: 'world', config: false, type: Boolean, default: false, onChange: onViewerGaugeSettingChange
  });
  game.settings.register(SYSTEM_ID, VIEWER_GAUGE_TOP_SETTING, {
    name: 'COG.ViewerGauge.Top.Name',
    hint: 'COG.ViewerGauge.Top.Hint',
    scope: 'world',
    config: true,
    type: String,
    choices: Object.fromEntries(Object.values(VIEWER_GAUGE_TOPS).map((id) => [id, `COG.ViewerGauge.Top.${id}`])),
    default: DEFAULT_VIEWER_GAUGE_TOP,
    onChange: onViewerGaugeSettingChange
  });

  game.settings.register(SYSTEM_ID, HELP_PROMPT_SETTING, {
    name: 'COG.Assist.HelpPromptName',
    hint: 'COG.Assist.HelpPromptHint',
    scope: 'client',
    config: true,
    type: Boolean,
    default: true
  });

  game.settings.register(SYSTEM_ID, ZERO_ZONE_SETTING, {
    name: 'COG.Hud.ZeroZoneSettingName',
    hint: 'COG.Hud.ZeroZoneSettingHint',
    scope: 'world',
    config: true,
    type: Boolean,
    default: false,
    // A migration write re-renders only: the active GM's vision and aura reconcile would write mid-run.
    onChange: (_value, options) => onZeroZoneChange({ reconcile: !isMigrationWrite(options) })
  });

  game.settings.register(SYSTEM_ID, PVP_COMBAT_SETTING, {
    name: 'COG.PvpRounds.SettingName',
    hint: 'COG.PvpRounds.SettingHint',
    scope: 'world',
    config: true,
    type: Boolean,
    default: false
  });

  game.settings.register(SYSTEM_ID, STOCK_SITUATIONS_OPEN_SETTING, {
    name: 'COG.AttackSituation.OpenSettingName',
    hint: 'COG.AttackSituation.OpenSettingHint',
    scope: 'world',
    config: true,
    type: Boolean,
    default: true
  });

  game.settings.register(SYSTEM_ID, EXPLORING_HAZARDS_SETTING, {
    // The floor clock HUD shows its Harsh Conditions button only while hazards are on: redraw it on a change.
    onChange: refreshEnvironmentDisplays,
    name: 'COG.HarshConditions.SettingName',
    hint: 'COG.HarshConditions.SettingHint',
    scope: 'world',
    config: true,
    type: Boolean,
    default: true
  });

  game.settings.register(SYSTEM_ID, OBSTACLES_FOR_PLAYERS_SETTING, {
    name: 'COG.Obstacle.SettingName',
    hint: 'COG.Obstacle.SettingHint',
    scope: 'world',
    config: true,
    type: Boolean,
    default: true
  });

  game.settings.register(SYSTEM_ID, TRAVEL_PACE_SETTING, {
    name: 'COG.TravelPace.SettingName',
    scope: 'world',
    config: false,
    type: String,
    default: ''
  });

  game.settings.register(SYSTEM_ID, TRAVEL_LOG_SETTING, {
    name: 'COG.LongTravel.SettingName',
    scope: 'world',
    config: false,
    type: Object,
    default: { day: -1, hours: 0 }
  });

  game.settings.register(SYSTEM_ID, ACTIVE_SESSION_SETTING, {
    name: 'Active Session ID',
    hint: 'Current active session ID for live party progression.',
    scope: 'world',
    config: false,
    type: String,
    default: ''
  });

  game.settings.register(SYSTEM_ID, CURRENT_FLOOR_SETTING, {
    onChange: onCurrentFloorChange,
    name: 'Current Dungeon Floor',
    hint: 'The active dungeon floor (1-18) where all crawlers and encounters currently reside.',
    scope: 'world',
    config: true,
    type: Number,
    default: 1
  });

  // The AI Imbalance dial (house rule): a stage id and the drift mode, GM-written, shown by no player view.
  game.settings.register(SYSTEM_ID, AI_IMBALANCE_SETTING, {
    onChange: () => {
      reprepareFloorReaders();
      globalThis.Hooks?.callAll?.('cogImbalanceChanged', { imbalance: currentImbalance() });
    },
    scope: 'world',
    config: false,
    type: Object,
    default: { ...DEFAULT_IMBALANCE }
  });

  // The neighborhood the party is in (the key of a hub; '' = none). Open windows and the clock redraw, as for the floor.
  game.settings.register(SYSTEM_ID, CURRENT_NEIGHBORHOOD_SETTING, {
    onChange: refreshEnvironmentDisplays,
    scope: 'world',
    config: false,
    type: String,
    default: ''
  });

  game.settings.register(SYSTEM_ID, STANDING_DIFFICULTY_SETTING, {
    scope: 'world',
    config: false,
    type: Object,
    default: null
  });

  // The grinding tables the GM picked for the Grind app (a ref each; '' = the default for the current floor).
  game.settings.register(SYSTEM_ID, GRIND_TABLES_SETTING, {
    scope: 'world',
    config: false,
    type: Object,
    default: { floor: '', neighborhood: '' }
  });

  game.settings.register(SYSTEM_ID, FLOOR_TIMER_SETTING, {
    onChange: refreshEnvironmentDisplays,
    name: 'Floor Timer Clock',
    hint: 'Remaining in-game hours before Floor Collapse.',
    scope: 'world',
    config: true,
    type: Number,
    default: bookCollapseHours(1)
  });

  // How many scene (combat) boundaries have passed; "once per scene" cooldowns compare it. Bumped by the GM on combat
  // start, combat end and the floor clock's New Scene button (3.12). Not a Foundry scene.
  game.settings.register(SYSTEM_ID, SCENE_EPOCH_SETTING, {
    onChange: refreshEnvironmentDisplays,
    scope: 'world',
    config: false,
    type: Number,
    default: 0
  });

  game.settings.register(SYSTEM_ID, CRAWLER_COUNT_SETTING, {
    onChange: refreshEnvironmentDisplays,
    name: 'Surviving Crawler Count',
    hint: 'Total number of surviving crawlers in the dungeon.',
    scope: 'world',
    config: true,
    type: Number,
    default: 1000000
  });

  // The GM's own copy of the fillable character sheet; "Save to PDF" fills it (src/apps/pdf-exporter.mjs).
  game.settings.register(SYSTEM_ID, SHEET_PDF_SETTING, {
    name: 'COG.Content.SheetPdfName',
    hint: 'COG.Content.SheetPdfHint',
    scope: 'world',
    config: true,
    type: String,
    default: '',
    filePicker: 'any'
  });

  // Each user's column choices for the sheet tables: their own default plus one layout per actor (src/utils/ui/sheet-columns.mjs).
  game.settings.register(SYSTEM_ID, SHEET_COLUMNS_SETTING, {
    name: 'COG.SheetTables.SettingName',
    hint: 'COG.SheetTables.SettingHint',
    scope: 'user',
    config: false,
    type: Object,
    default: {}
  });

  // A tag definition changed (rows or flags): rebuild the behaviour index and re-prepare actors. Fires on every client.
  game.settings.register(SYSTEM_ID, CUSTOM_TAGS_SETTING, {
    name: 'Custom Tags',
    hint: 'Stores user-defined custom tag definitions across the world.',
    scope: 'world',
    config: false,
    type: Array,
    default: [],
    onChange: () => invalidateTagBehaviour()
  });

  // The world's own gear sets: definitions plus `editedBy`; a world entry replaces a registered set of its id.
  game.settings.register(SYSTEM_ID, GEAR_SETS_SETTING, {
    name: 'COG.GearSets.Setting.Name',
    hint: 'COG.GearSets.Setting.Hint',
    scope: 'world',
    config: false,
    type: Array,
    default: []
  });

  // World overrides of a tag's behaviour { [tagId]: { rows?, flags? } }; the Tag Manager edits them (E7.5), the engine only reads.
  game.settings.register(SYSTEM_ID, TAG_OVERRIDES_SETTING, {
    name: 'Tag Behaviour Overrides',
    hint: 'House-rule replacements for the rows and flags a tag carries. Wins over the system and modules.',
    scope: 'world',
    config: false,
    type: Object,
    default: {},
    onChange: () => invalidateTagBehaviour()
  });

  // The XP split the combat archive's "Save Defaults" stores; the tracker merges it over its own defaults.
  game.settings.register(SYSTEM_ID, XP_CONFIG_SETTING, {
    name: 'XP Weights',
    hint: 'How an encounter\'s XP pool is split between damage dealt, damage taken, defensive, tactical and support play.',
    scope: 'world',
    config: false,
    type: Object,
    default: { ...DEFAULT_XP_WEIGHTS }
  });

  game.settings.register(SYSTEM_ID, UNPAUSE_BY_DEFAULT_SETTING, {
    name: 'Unpause Game by Default',
    hint: 'Automatically unpause the game when loading into the world.',
    scope: 'world',
    config: true,
    type: Boolean,
    default: true
  });

  // How a worshipper's offerings are counted (see documents/actor/devotion.mjs).
  game.settings.register(SYSTEM_ID, WORSHIP_TRACKING_SETTING, {
    name: 'Worship Offerings',
    hint: 'How offerings to a deity are tracked. Each day: a missed day withholds the deity\'s benefits and the GM is prompted on the world clock. Each Floor: offerings are counted per Floor. By hand: the GM tracks the days and the system only records the Offering.',
    scope: 'world',
    config: true,
    type: String,
    choices: {
      [WORSHIP_TRACKING.day]: 'Each day',
      [WORSHIP_TRACKING.floor]: 'Each Floor',
      [WORSHIP_TRACKING.manual]: 'By hand'
    },
    default: WORSHIP_TRACKING.day
  });

  // How the system treats an action that exceeds a rulebook limit (see utils/rule-break.mjs).
  game.settings.register(SYSTEM_ID, RULE_BREAK_MODE_SETTING, {
    name: 'Rule Breaks',
    hint: 'What happens when an action exceeds an official rule (over-budget builds, insufficient mana, extra actions). '
      + 'Ask: players confirm each Rule Break in a dialog. Allow and flag: proceed at once, flag it as a Rule Break and show a warning. '
      + 'Refuse: enforce the limit and stop the action.',
    scope: 'world',
    config: true,
    type: String,
    choices: {
      [RULE_BREAK_MODES.ASK]: 'Ask before proceeding',
      [RULE_BREAK_MODES.ALLOW]: 'Allow and flag',
      [RULE_BREAK_MODES.REFUSE]: 'Refuse'
    },
    default: RULE_BREAK_MODES.ASK
  });

  // Whether players see the Rule Breaks a GM makes (utils/rule-break-visibility.mjs).
  game.settings.register(SYSTEM_ID, SHOW_GM_RULE_BREAKS_SETTING, {
    name: 'Show GM Rule Breaks to players',
    hint: 'On: the [RULE BREAK] badge on cards a GM produces is visible to everyone. Off: it shows to GMs only and Rule Break chat lines a GM produces are whispered to GMs. Players always see their own Rule Breaks.',
    scope: 'world',
    config: true,
    type: Boolean,
    default: true
  });

  // Set by the active GM when a user pauses the world, cleared on unpause. While set, the default
  // unpause on load is skipped so a reload or restart keeps a deliberate pause.
  game.settings.register(SYSTEM_ID, DELIBERATE_PAUSE_SETTING, {
    scope: 'world',
    config: false,
    type: Boolean,
    default: false
  });

  // When a percent Stat bonus (+10% STR) is worked out.
  game.settings.register(SYSTEM_ID, PERCENT_STAT_SETTING, {
    name: 'Percent Stat Bonuses',
    hint: 'Fixed (book): a percent bonus is worked out once, rounded down, when the item lands on a character, and kept. '
      + 'Live (house rule): it is recalculated from the current Stat every time. Buffs and debuffs are always live.',
    scope: 'world',
    config: true,
    type: String,
    choices: {
      [PERCENT_STAT_MODES.FIXED]: 'Fixed when the item is gained (book)',
      [PERCENT_STAT_MODES.LIVE]: 'Live (house rule)'
    },
    default: PERCENT_STAT_MODES.FIXED,
    onChange: (mode, options) => {
      if (isMigrationWrite(options)) return;
      lockOwnedPercentRows(mode).catch((err) => console.error('COG | locking percent Stat bonuses failed', err));
    }
  });

  // How an Area Attack's one roll is judged: against one chosen foe (core p. 83) or against each creature's own Evade (design 3.47).
  game.settings.register(SYSTEM_ID, AREA_TARGETING_SETTING, {
    name: 'COG.AreaTargeting.SettingName',
    hint: 'COG.AreaTargeting.SettingHint',
    scope: 'world',
    config: true,
    type: String,
    choices: {
      [AREA_TARGETING_MODES.BOOK]: 'COG.AreaTargeting.Modes.book',
      [AREA_TARGETING_MODES.EACH]: 'COG.AreaTargeting.Modes.each'
    },
    default: AREA_TARGETING_MODES.BOOK
  });

  // How much Damage Reduction one AI Favor buys for a crawler whose race lets them spend it when damaged (the `paidDrStat` scale source reads it).
  game.settings.register(SYSTEM_ID, PAID_DR_STAT_SETTING, {
    name: 'AI Favor Spent for DR',
    hint: 'How much Damage Reduction one AI Favor buys for a crawler whose race lets them spend it when damaged. '
      + 'Con Mod: the Constitution modifier. Con Stat (as printed): the full Constitution score.',
    scope: 'world',
    config: true,
    type: String,
    choices: {
      [PAID_DR_STAT_MODES.MOD]: 'Con Mod',
      [PAID_DR_STAT_MODES.STAT]: 'Con Stat (as printed)'
    },
    default: PAID_DR_STAT_MODES.MOD
  });

  game.settings.register(SYSTEM_ID, PRIMARY_THEME_SETTING, {
    name: 'Primary Content Theme',
    hint: "Every installed theme's content is in the pickers and compendiums. The primary theme supplies the crawler creator's species, backgrounds and story tables and the other setting data, and it comes first when two themes offer the same thing.",
    scope: 'world',
    config: true,
    requiresReload: true,
    type: String,
    choices: Object.fromEntries(
      Object.entries(contentRegistry.getThemes()).map(([id, theme]) => [id, theme.label || id])
    ),
    default: 'shiny'
  });

  // Themes turned off (classic mode): their content leaves the pickers, creators, managers and compendium sidebar. A set of
  // theme ids, so a theme a module adds later starts on. The primary is always on (the registry ignores it here).
  const { SetField, StringField } = foundry.data.fields;
  game.settings.register(SYSTEM_ID, DISABLED_THEMES_SETTING, {
    name: 'Themes Turned Off',
    hint: 'Content of a theme that is turned off leaves the pickers, creators, managers and compendium sidebar. The primary theme is always on. Documents already on actors are not changed.',
    scope: 'world',
    config: true,
    requiresReload: true,
    type: new SetField(new StringField({
      required: true,
      choices: Object.fromEntries(Object.entries(contentRegistry.getThemes()).map(([id, theme]) => [id, theme.label || id])),
    })),
    default: []
  });

  // AI-written content (7.16f): hides documents stamped with an AI authorship from every picker, creator, manager and
  // compendium directory, and offers the cleanup that replaces the AI-written documents on actors with Celestial AI Poop.
  game.settings.register(SYSTEM_ID, AI_CONTENT_SETTING, {
    name: 'AI-Written Content',
    hint: 'Show all content, hide content written with AI, or also hide AI-written content a person edited. Hidden documents leave the pickers, creators, managers and compendium lists, and the theme cleanup offers to replace those already on actors with Celestial AI Poop. With nothing human-written installed, the race and class lists are empty until you import your own books or make your own.',
    scope: 'world',
    config: true,
    requiresReload: false,
    type: String,
    choices: {
      show: 'Show all content',
      'hide-ai': 'Hide AI-written content',
      'hide-ai-edited': 'Hide AI-written and human-edited content'
    },
    default: 'show',
    onChange: onAiContentChange
  });

  // True once the default Player permissions were granted, so a GM's later removal of one stands.
  game.settings.register(SYSTEM_ID, PLAYER_PERMISSIONS_GRANTED_SETTING, {
    scope: 'world',
    config: false,
    type: Boolean,
    default: false
  });

  // True once the GM was offered the example Backlot scene, so the card is never posted twice.
  game.settings.register(SYSTEM_ID, BACKLOT_OFFERED_SETTING, {
    scope: 'world',
    config: false,
    type: Boolean,
    default: false
  });

  // True once Item create was granted to Players, so a GM's later removal stands.
  game.settings.register(SYSTEM_ID, ITEM_CREATE_GRANTED_SETTING, {
    scope: 'world',
    config: false,
    type: Boolean,
    default: false
  });

  // The sorted off list the theme cleanup last asked about (empty until it exists), so it asks again only when the list changes.
  game.settings.register(SYSTEM_ID, THEME_CLEANUP_SEEN_SETTING, {
    scope: 'world',
    config: false,
    type: Array,
    default: []
  });

  // The GM's personal space prices (coupon price per rank, connector, new table), edited in the Personal Space Prices menu and read by `spaceRules()`.
  game.settings.register(SYSTEM_ID, SPACE_PRICES_SETTING, {
    scope: 'world',
    config: false,
    type: Object,
    default: {},
    // Open space sheets show the prices on their buttons
    onChange: () => refreshOpenActorSheets('personal_space')
  });

  // The GM's overrides of the numbers an item's automatic worth is worked out from (the rulebooks do not give them), edited in the Item Prices menu and read by `itemValueContext()`.
  game.settings.register(SYSTEM_ID, ITEM_PRICES_SETTING, {
    scope: 'world',
    config: false,
    type: Object,
    default: {}
  });

  // One Configure Settings button per window with a menu in the launcher registry: the window's title is the row's name.
  for (const entry of menuLaunchers()) {
    game.settings.registerMenu?.(SYSTEM_ID, entry.menu.key, {
      name: entry.titleKey,
      label: 'COG.Launcher.Open',
      hint: entry.menu.hintKey,
      icon: entry.icon,
      type: launchers[entry.id],
      restricted: entry.gmOnly
    });
  }

  // One world Boolean per live flag in LIVE_FLAGS (empty while no change waits for a live check).
  // The release this world's data was last migrated to ('' = the oldest supported release). Hidden: the migration
  // runner reads and writes it.
  game.settings.register(SYSTEM_ID, MIGRATED_VERSION_SETTING, { scope: 'world', config: false, type: String, default: '' });

  registerLiveFlags(game.settings, LIVE_FLAGS);
}

