/**
 * The fixed wording of the Prize Writer skill and of its short system prompt. English on purpose: the text is read by
 * the model, not shown in the Foundry UI, so none of it is a lang key. Original wording, written for this system; it
 * describes the system's own data shapes and never quotes a rulebook. The reference files are generated from the
 * registries (`prize-writer-references.mjs`); only the frame lives here.
 */

/**
 * The skill's frontmatter description: third person, what it does and when to use it. Checked against the Skills API
 * rules (at most 1,024 characters, no XML tags) by `buildPrizeWriterSkill`.
 */
export const PRIZE_WRITER_SKILL_DESCRIPTION = 'Writes prizes for the sprinter-rpg Foundry VTT system: achievements, '
  + 'loot boxes, consumables, scrolls, wands, gear, weapons, buffs and debuffs, as one JSON bundle of specs that the game '
  + 'checks and the GM reviews before anything is made. Use when asked to invent an achievement, a loot box, a reward or '
  + 'a prize for that system.';

/** The body of `SKILL.md` above the reference index. `{kinds}` is filled with the prize kinds. */
export const PRIZE_WRITER_SKILL_INTRO = `# Prize Writer

Writes prizes for the sprinter-rpg system: an achievement, the loot boxes it pays out, and the prizes inside them, as one JSON bundle. The game reads the bundle, checks every field against its own rules and shows the result to the GM. Nothing in the bundle reaches a game until the GM presses Create, and the GM can edit everything afterwards.

## The bundle

- One JSON object with three keys: \`summary\` (one plain sentence about the whole bundle), \`documents\` (a list) and \`unexpressed\` (a list of short texts, often empty). \`bundle.schema.json\` holds the exact shape; \`examples/bundle.json\` is a worked example.
- Each document has \`type\`, \`name\`, \`description\`, \`identifier\` and its fields under \`system\`.
- \`type\` is one of: {kinds}. A loot box is a \`loot\` document whose \`system.lootType\` is \`box\`; a consumable, a scroll or a wand is a \`loot\` document with that \`lootType\`.
- \`identifier\`: lowercase words joined by hyphens, different for every document in the bundle. Documents point at each other by identifier.
- The order of \`documents\` does not matter: the game works out what to make first.

## Pointing at other documents

- A prize goes in a box as an \`item\` row of the box's \`system.box.contents\` whose \`identifier\` is the prize's identifier. A box may hold another box the same way.
- An achievement pays a box through a \`system.rewardBoxes\` row carrying the box's \`identifier\` and \`tier\`.
- A loot outcome of type \`buff\` or \`debuff\` names its effect in \`buffIdentifier\` or \`debuffIdentifier\`; a weapon lists the debuffs a hit lands in \`system.onHit.debuffs\`.
- Something that already exists in the GM's world (a skill, a spell, an effect, an item) is named by its identifier: look it up first (see Lookups). If the lookup finds nothing, write its plain name and the GM picks the match.

## Rules

- Use only the fields, row kinds, ids, tiers and tags the reference files list. Do not invent a field, a kind, a tier or a tag.
- Numbers come from the request. Do not add bonuses nobody asked for. Where the request leaves a choice open, choose something small and plain.
- Names and descriptions are your own, original words. Do not reproduce or paraphrase text from any published book, game or show; invent instead.
- A description is one to three plain sentences: no HTML, no markdown.
- Whatever the request asks for that no field can hold goes in \`unexpressed\`, in a few words. Never drop it silently, and never stand a different mechanic in for it.
- Fill in only the fields the prize needs; a field left out takes its default.
`;

/** The heading over the reference index; one line per file follows it. */
export const PRIZE_WRITER_SKILL_INDEX_HEADING = `## Reference files

Read only the ones this request needs; each is short.
`;

/** Both delivery paragraphs, in both forms of the skill: each says which surface it applies to. */
export const PRIZE_WRITER_SKILL_DELIVERY = `## Lookups and delivery

**When the request arrives through the game's API call** (the tools \`find_catalog\` and \`find_tags\` are offered):

- \`find_catalog\` with a \`kind\` (skills, spells, buffs, debuffs, items) and a few words finds existing documents in the GM's world: identifier, name and type. Look up every existing thing you name.
- \`find_tags\` with a \`namespace\` and a few words finds tag ids and their labels. \`reference/conditions.md\` lists the namespaces.
- Finish with the bundle as your final answer, in the required format: each document's fields go in \`system_json\` as one JSON string (not in \`system\`).

**When the request comes in a Claude Code session** (the folders \`catalogs/\` and \`tags/\` sit beside this file):

- \`catalogs/<kind>.tsv\` lists existing documents (identifier, name, type) and \`tags/<namespace>.tsv\` lists tag ids and labels; grep them instead of reading them whole. They are a snapshot from when the GM downloaded this skill.
- Write the bundle to \`prize-bundle.json\` in the current working folder, shaped as \`bundle.schema.json\` except that each document's fields go in \`system\` as a JSON object (no \`system_json\`).
- Then tell the GM to open the Prize Writer in Foundry and choose "Open a bundle".
`;

/** The prize kinds `SKILL.md` names, in the order it names them (the bundle schema's `type` enum). */
export const PRIZE_WRITER_PRIZE_KINDS = Object.freeze(['achievement', 'loot', 'gear', 'weapon', 'buff', 'debuff']);

/**
 * The short system prompt of the API call: fixed, no world data, no time. `{skill}` is the skill's name; `{finish}` is
 * one of the two `PRIZE_WRITER_FINISH` lines (structured output, or the submit tool fallback).
 */
export const PRIZE_WRITER_SYSTEM_TEXT = `You write prizes for a game master running the sprinter-rpg system in Foundry VTT, in a deadpan game-show register.
The GM's request is in the next message. Before writing, read SKILL.md of the {skill} skill and the reference files it points to that the request needs; use find_catalog and find_tags to look up anything the GM's world already holds.
Write original names and descriptions; never reproduce text from a published book, game or show.
Do not ask questions back: where the request leaves a choice open, choose, and say what you could not express in "unexpressed".
{finish}`;

/** The system prompt's last line, by how the bundle comes back. */
export const PRIZE_WRITER_FINISH = Object.freeze({
  format: 'Finish with the bundle as your final answer, in the required JSON format.',
  tool: 'Finish by calling submit_bundle once with the whole bundle; do not write the bundle as text.'
});

/** The client tools' descriptions. */
export const PRIZE_WRITER_TOOL_TEXT = Object.freeze({
  findCatalog: 'Find existing documents in the GM\'s world by kind and a few words of their name. Returns up to {limit} lines "identifier - name (type)". Use the identifier in the bundle.',
  findCatalogKind: 'Which catalog to search.',
  findCatalogQuery: 'A few words of the name; empty lists the first entries.',
  findTags: 'Find tag ids in one namespace by a few words of the id or label. Returns up to {limit} lines "id - label".',
  findTagsNamespace: 'The tag namespace, as reference/conditions.md lists it (for example "situation").',
  findTagsQuery: 'A few words of the id or label; empty lists the first tags.',
  submitBundle: 'Hand the finished bundle to the game. Call once, at the end.'
});
