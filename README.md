# Sprinter RPG

A Foundry VTT system for crawler-style dungeon roleplaying games. It has crawler, mob, pet, mercenary and vehicle sheets, a combat tracker built around a five-step round, a tag-driven rules engine, content creators (crawler, race and class, mob, pet, items), and a set of original example content. Content is built from tags, so a module or a GM can add tiers, damage types and conditions without touching the code.

Requires Foundry VTT v14 or later, and the [socketlib](https://github.com/farling42/foundryvtt-socketlib) module (version 1.1.0 or later).

**[Feature tour, with screenshots and how-tos](https://htmlpreview.github.io/?https://gist.githubusercontent.com/shinierball/803d63a47509be3db1365a809a2cc1da/raw/index.html)** ([gist](https://gist.github.com/shinierball/803d63a47509be3db1365a809a2cc1da)): every feature below, step by step with the UI's own labels, as of release 8.14.0. The tour is a contents page and eight parts, one linked gist each.

## Features

- **Set up a world:** a settings page, content themes with a badge on each document saying who wrote it, an optional importer for the books you own, and automatic upgrades of worlds saved on 8.0.0 or later.
- **Crawlers:** the Crawler Induction Terminal (point-buy or rolled stats, starting on a later Floor), a play page, skills and spells, equipment and gear slots, buffs, debuffs and conditions, companions and sponsors, achievements, boss stars and skulls, resting, and export to a fillable PDF sheet.
- **At the table:** token overlays (action panel, hot bar, clocks, effects), skill and stat checks, AI Favor rerolls, help and party checks, attack options, hit and damage cards, incoming-attack handling, spellcasting (touch spells and creature reach included), and a combat tracker built around the five-step round.
- **Around combat:** a Combat Simulator, Rule Breaks (the system shows every limit but never blocks; the GM adjudicates), loot and loot boxes, the floor clock with travel and harsh conditions, movement on the map with the book's climbing, swimming, crawling, darkness and stand-up costs, transformations, PvP and NPC-against-NPC rounds, minions, and a battle archive with AI awards.
- **Mobs, companions and places:** a Mob Workbench with boss sheets, NPCs, pets and mounts, mercenaries and the guild, vehicles, personal spaces with a stash, and races, chases and skill challenges.
- **The Workbench:** one place to build gear, spells, skills, attacks, buffs, debuffs, loot, achievements, traps, gods, patrons, space upgrades and mobs, starting from an example or from scratch.
- **Items and the tag engine:** weapons, plain carried gear (ladders, rope), gear sets, containers, consumables, charges and recharging, loot box templates, transformation forms, race and class studios, deities and sponsors, crafting and blueprints, library browsers, item values, and a Tag Manager.
- **Neighborhoods and quests:** a place or a job kept as one page (quarters or stages, scenes, mobs, people, a boss, items, traps, a grinding table) and run from one window: NPC status, checks and boons, quest announcements and logs, a player handout, and fights placed on a scene from spawn zones and encounter Regions. A fight runs at the difficulty band you choose (Weak, Moderate, Strong, Overwhelming) and its groups resize; a group can also place a person, a boss, an item or a trap as written. Guide: [`docs/neighborhoods-and-quests.md`](https://github.com/shinierball/sprinter-rpg/blob/main/docs/neighborhoods-and-quests.md).
- **Running a campaign:** a Session Manager, merchants, traps, locks and caches, situations and hunger, advancement and award levels, popularity and the cameras, grinding and downtime, a Rapid Batch Import, and macros. The **Tools** tab in the sidebar lists every window in five groups (At the Table, Combat, Create, Libraries, World Setup); players see the ones they may use.
- **For module and macro authors:** a declared public API and tag registries (see [For module authors](#for-module-authors)).

## What ships, and what you bring

The package holds the rules engine, the sheets, the creators and original content written for this system: a base set of ten classes, two races, and the skills, spells and debuffs they use, plus the example sets. Its compendiums show none of the source books' entries. If you own the books as PDFs, the Sourcery importer reads them in your browser and writes their skills, spells, races, classes, mobs and the rest, with the books' own names and text, into compendiums in your own world. It also builds their neighborhoods and quests, with each printed map as a scene (grid, walls and doors), each printed encounter as a fight, and the printed characters as crawlers. The PDFs are never uploaded. Without them the system works with the base set and the examples.

The base set and the examples were written with AI, and each document is marked as AI-written, human-written or AI-written and edited by a person. A table that wants none of it sets **AI-Written Content** in Configure Settings to hide them.

The PDF export of a crawler sheet needs a fillable sheet that the GM supplies; see [`docs/pdf-export.md`](https://github.com/shinierball/sprinter-rpg/blob/main/docs/pdf-export.md).

## Install

In Foundry's setup screen, open **Game Systems**, choose **Install System**, and paste this manifest URL:

```
https://github.com/shinierball/sprinter-rpg/releases/latest/download/system.json
```

Install socketlib too if it is not already installed, and enable it in the world. Release zips are on the [releases page](https://github.com/shinierball/sprinter-rpg/releases).

To install by hand, unzip a release zip into `Data/systems/sprinter-rpg/` in your Foundry user data folder and restart Foundry.

To run on The Forge, see [`docs/hosting-on-the-forge.md`](https://github.com/shinierball/sprinter-rpg/blob/main/docs/hosting-on-the-forge.md).

## Add the book text (optional)

1. As GM, open **Sourcery Importer** from the **Tools** tab (**World Setup** group), or open **Configure Settings** and, on the **Sourcery Importer** row, click **Open**.
2. Pick your PDFs. They are read in your browser.
3. Review the summary of what was found, then click **Import**. The importer writes world compendiums, and asks before it replaces ones it made earlier.
4. Optionally, make **Rulebook Content** the **Primary Content Theme** and reload. The imported documents are in the pickers and compendiums either way, each with its book's badge. The primary theme supplies the crawler creator's species, backgrounds and story tables, so this switch makes the creator use the books' tables. The importer offers to switch after an import; if you decline, set it later in Configure Settings.
5. Optionally, for classic mode, add **Shiny** to **Themes Turned Off** and reload. Its sample skills, spells and items leave the pickers, creators and compendiums, and a Theme Cleanup offers to replace those already on actors.

A world saved on an earlier release (from 8.0.0) is upgraded on load: the system converts its documents once, and a GM can preview the changes with `window.cog.migrations.run({ dryRun: true })` in the console.

Importing again after an update, with the same PDFs, brings what the new release reads (in 8.14.0: the books' achievements and their loot boxes, more gear and characters, and a seventh book, the Almanac) and can refresh the world items and mobs you already have, matched by their compendium id; the importer asks first and changes nothing if you decline. It keeps your scenes, and leaves a scene alone once you have given it your own picture. The pre-generated characters need their own PDF, and the adventure's crawler the adventure's.

If you own the publisher's Foundry modules for this game, two optional helper modules, published with each release, move their maps, art, journals and text into your world. Nothing of that content is in this repository or its releases. See [`docs/module-transfer.md`](https://github.com/shinierball/sprinter-rpg/blob/main/docs/module-transfer.md).

## For module authors

The rules this code is built to are in [`CONTRIBUTING.md`](https://github.com/shinierball/sprinter-rpg/blob/main/CONTRIBUTING.md). Five guides cover extending the system:

- [`docs/unified-tagging-system.md`](https://github.com/shinierball/sprinter-rpg/blob/main/docs/unified-tagging-system.md): tags, the way content is extended.
- [`docs/content-themes.md`](https://github.com/shinierball/sprinter-rpg/blob/main/docs/content-themes.md): content themes, source stamps and badges.
- [`docs/engine-extension.md`](https://github.com/shinierball/sprinter-rpg/blob/main/docs/engine-extension.md): the extension API.
- [`docs/conditional-modifiers.md`](https://github.com/shinierball/sprinter-rpg/blob/main/docs/conditional-modifiers.md): the modifier row format.
- [`docs/module-and-macro-api.md`](https://github.com/shinierball/sprinter-rpg/blob/main/docs/module-and-macro-api.md): what macros and modules may call (`game.cog`, `CONFIG.COG` and the content registry), and what stays stable between releases.

Each release is also published here as one commit, `Release vX.Y.Z`. See [`CHANGELOG.md`](CHANGELOG.md) for what changed.

## Not affiliated

This work is based on the Dungeon Crawler Carl Roleplaying Game created by Renegade Game Studios, which is based on the
Dungeon Crawler Carl book series by Matt Dinniman. This project does not own that material, and all rights belong to the
original creators. It is not officially endorsed by or affiliated with Renegade Game Studios, Matt
Dinniman, Matt Dinniman LLC, or Veriluxx, LLC.

The game's books credit it as "© 2026 Renegade Game Studios. All Rights Reserved." with "© and TM Matt Dinniman LLC"; the Core
Rulebook prints "© Matt Dinniman and TM Veriluxx, LLC".

This is a fan work created for personal use and shared for educational and non-commercial purposes only. Foundry Virtual
Tabletop is a trademark of Foundry Gaming LLC. This project is not affiliated with or endorsed by Foundry Gaming LLC.

## License

The original work here is licensed under CC BY-NC-SA 4.0 (see [`LICENSE`](LICENSE)). [`NOTICE.md`](NOTICE.md) lists what the license does not cover and the third-party software bundled in `lib/`; the license texts for those are in [`licenses/`](licenses/).
