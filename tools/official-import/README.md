# Sprinter Module Transfer

Two small Foundry modules that carry the content of the publisher's Foundry modules, which you must own, into a Sprinter RPG
(`sprinter-rpg`) world: maps and walls, token placements, portrait and token art, the rulebook journals, and the modules' text
as a second source for the Sourcery Importer.

Not affiliated with or endorsed by the publisher. No module content is shipped here: everything the importer writes comes from
modules you have installed.

How to install and run them, for a GM: [docs/module-transfer.md](../../docs/module-transfer.md).

## Why there are two modules

The publisher's modules only run in a world on the publisher's own system, and their packs declare that system, so Foundry never
opens them in a Sprinter world. The content is therefore carried across in two halves:

| Module | Runs in | Does |
|---|---|---|
| Sprinter Module Transfer: Exporter (`sprinter-official-exporter`) | a world on the publisher's system | reads the installed modules' packs and writes one file (sealed on https or localhost, otherwise a plain download) |
| Sprinter Module Transfer: Importer (`sprinter-official-import`) | a `sprinter-rpg` world | reads that file and imports it |

The publisher's pictures are not in the file. They stay in the publisher's installed modules and the imported documents point at
them, so **the publisher's modules must stay installed on every server that runs an imported world**.

## Install

Install each module in Foundry from its manifest URL, as [the guide](../../docs/module-transfer.md) describes (section 2). The two
module zips are built by the project's release tooling and attached to each release of the system.

## Layout

```
engine/     pure: bundle, sealing, ticket, matching, scenes, tokens, art, journals, text blocks (no Foundry globals)
foundry/    the importer module: its window, the Foundry-side readers and writers, the text source
exporter/   the exporter module
recipes/    match recipes (ids and hashes only): recipes/README.md
```
