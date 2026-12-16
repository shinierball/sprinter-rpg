import { macroFlags } from './macro-key.mjs';
import { launcher } from './launchers.mjs';
import './migrate-macro-names.mjs';

/**
 * System Macros
 * Available to all players and administrators.
 */

export const COG_MACROS = [
  {
    _id: "dccmacro00000001",
    name: "Crawler Induction Terminal",
    type: "script",
    img: "icons/svg/skull.svg",
    scope: "global",
    command: `// Open the Crawler Induction Terminal
if (typeof window.cog?.openCrawlerCreator === 'function') window.cog.openCrawlerCreator();
else ui.notifications?.warn('Crawler Induction Terminal is not available.');`,
    ownership: {
      default: 2 // Observer: available to all users to view and execute
    },
    flags: macroFlags(launcher('crawler-creator').macroKey)
  },
  {
    _id: "dccmacro00000002",
    name: "Combat Metrics",
    type: "script",
    img: "icons/svg/combat.svg",
    scope: "global",
    command: `// Open Combat Metrics
if (typeof window.cog?.openCombatMetrics === 'function') window.cog.openCombatMetrics();
else ui.notifications?.warn('Combat Metrics is not available.');`,
    ownership: {
      default: 2 // Observer: available to all users to view and execute
    },
    flags: macroFlags(launcher('combat-metrics').macroKey)
  },
  {
    _id: "dccmacro00000003",
    name: "Session Manager",
    type: "script",
    img: "icons/svg/village.svg",
    scope: "global",
    command: `// Open the Session Manager
if (typeof window.cog?.openSessionManager === 'function') window.cog.openSessionManager();
else ui.notifications?.warn('Session Manager is not available.');`,
    ownership: {
      default: 2 // Observer: available to all users to view and execute
    },
    flags: macroFlags(launcher('session-manager').macroKey)
  },
  {
    _id: "dccmacro00000004",
    name: "Grind Manager",
    type: "script",
    img: "icons/svg/combat.svg",
    scope: "global",
    command: `// Open the Grind Manager
if (typeof window.cog?.openGrindApp === 'function') window.cog.openGrindApp();
else ui.notifications?.warn('Grind Manager is not available.');`,
    ownership: {
      default: 2
    },
    flags: macroFlags(launcher('grind-manager').macroKey)
  },
  {
    _id: "dccmacro00000005",
    name: "Class Studio",
    type: "script",
    img: "icons/svg/book.svg",
    scope: "global",
    command: `// Open the Class Studio
if (typeof window.cog?.openClassCreator === 'function') window.cog.openClassCreator();
else ui.notifications?.warn('Class Studio is not available.');`,
    ownership: {
      default: 2 // Observer: available to all users to view and execute
    },
    flags: macroFlags(launcher('class-studio').macroKey)
  },
  {
    _id: "dccmacro00000006",
    name: "Race Studio",
    type: "script",
    img: "icons/svg/pawprint.svg",
    scope: "global",
    command: `// Open the Race Studio
if (typeof window.cog?.openRaceCreator === 'function') window.cog.openRaceCreator();
else ui.notifications?.warn('Race Studio is not available.');`,
    ownership: {
      default: 2 // Observer: available to all users to view and execute
    },
    flags: macroFlags(launcher('race-studio').macroKey)
  },
  {
    _id: "dccmacro00000007",
    name: "Neighborhoods & Quests",
    type: "script",
    img: "icons/svg/castle.svg",
    scope: "global",
    command: `// Open the Neighborhoods & Quests window
if (typeof window.cog?.openHubs === 'function') window.cog.openHubs();
else ui.notifications?.warn('Neighborhoods & Quests is not available.');`,
    ownership: {
      default: 2 // Observer: available to all users to view and execute (the window itself is GM-only)
    },
    flags: macroFlags(launcher('hubs').macroKey)
  }
];
