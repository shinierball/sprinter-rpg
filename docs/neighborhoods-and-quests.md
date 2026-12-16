# Neighborhoods and quests

A guide for the GM. A **neighborhood** is a place the crawlers can be in: its streets, people, mobs, boss, items and fights. A **quest** is a job the crawlers take on: its stages, people, mobs, boss and reward. Both are kept the same way, as one journal entry (a "hub"), and both are run from one window, **Neighborhoods & Quests**. Nothing here changes a rule. Every button is the GM's own, and nothing happens to a crawler, a token or a quest log until you press it.

The examples below use the shipped example set: the neighborhood The Night Market and the quest The Lost Prop. Import them from the **Compendium** list in the window if you want something to click on.

## Opening the window

Open **Neighborhoods & Quests** from the sidebar launcher (it is listed as "Neighborhoods") or from the macro key `hubs`. It is GM only. The left list holds your neighborhoods and quests, grouped by floor, plus the ones in a compendium. Pick one to see its overview and tabs. A hub in a compendium shows **Import**: play state (what you have ticked, who you have met) is kept on the world's copy, so import it before you run it.

The journal entry itself can be opened too. Its page shows the summary, the pitch and the lists as a read-only view, with **Open in the Neighborhoods & Quests window** at the top. Use **Edit** on the window to change it.

## Defining a hub

Press **New...** to open the **Neighborhood or Quest** creator. Choose the **Kind**, give it a **Name**, and a **Key** if you want your own (the key names the hub in tags and links; it is set at creation and not changed afterwards). **Floor** and **Theme** are optional. Press **Create**.

The creator only makes the empty hub. Scenes, mobs, people, the boss, items and fights are added afterwards on the hub's own page, where you can drop documents in.

- A neighborhood divides into **Quarters**. A quarter can be ticked done when the party has explored it.
- A quest divides into **Stages**, ticked done in any order. A quest has a type, **Individual Quest** or **Group Quest**, a **Goal**, a **Reward** and a status.
- **Summary** is for you. **What the players are told** (the pitch) is the text the players read when a neighborhood is entered or a quest is announced.

Edit tabs: **Identity**, **Scenes**, **Mobs**, **People**, **Boss**, **Items**, **Grinding**, **Fights**. Every row has a note field and move up, move down and remove controls. A row that points at a document shows it as a link with **Clear the link**.

## Tagging mobs, linking scenes and items

A hub has a tag: `neighborhood.<key>` or `quest.<key>`. A tag is how things belong to it.

- **Mobs.** Give a mob the hub's tag (in the mob's tag list) and it joins the hub's Mobs tab. The tab shows the tag query ("A mob must have all of these tags", "one of these tags", "none of these tags"), by default one of the hub's own tag. A mob you cannot edit, such as one in a compendium, is added as a row instead: drop its Actor on the tab. Rows carry an **Approach**, a note on how the mob deals with crawlers, and an optional recruiting check (see People).
- **Scenes.** Drop a Scene on the Scenes tab, and the hub's tag is written on the scene. A scene is in at most one neighborhood and any number of quests. If the scene is already in another neighborhood you are asked "This scene is in ... Move it here?". You can also set a scene's neighborhood from its own configuration: **Neighborhood**, below the safe-room field. That select offers neighborhoods only; link a scene to a quest from the quest.
- **Items.** Drop an Item on the Items tab. Each item row has a role: **Found here**, **Key items** or **Rewards**. Nothing is given to a crawler by listing an item.
- **Tags this brings.** A hub may list extra tags it uses, so they show up with the hub.

## The window, tab by tab

**Overview.** The summary and pitch, the quarters or stages with their done boxes, and (neighborhoods only) **Party is here**. Clicking it marks this neighborhood as the one the party is in; click again ("Party is here (click to clear)") to unmark it. Only one neighborhood is current. The floor clock then shows a chip, "Party is in <name>. Click to open it.", that opens the hub.

**Scenes.** Each scene with the quarter or stage it shows and **View scene**. A scene tagged to the hub but missing from the list shows "tagged, not listed" with **Add to the list**.

**Mobs.** The mobs the tag query finds and the pinned rows, with their approach text. Missing actors are marked "Missing".

**People.** One row per NPC (see below).

**Boss.** The boss rows, a **Defeated** box, and the boss's clues. Clues are notes for you. They are never shown to players, and ticking one changes no rule.

**Items.** The items by role.

**Grinding.** See Grinding below.

**Fights.** The scenarios, with **Run**.

## People

An NPC row has a **Name** (or a linked actor, whose name is then used), what they **Want**, what they **Offer**, and a **Status**: Not met, Met, Helping, Refused or Gone. The status is yours to set; nothing moves it for you.

- Changing an NPC from Not met to Met writes the NPC's name and what they offer to the neighborhood's **handout** (below). What they want is never written there.
- **Call for the check.** An NPC can carry a help check, **Skill or Stat** with a **Difficulty**. The button posts a party check card at that Difficulty. The result moves nothing; you decide whether the NPC helps.
- **Boon.** An NPC may carry a boon, a buff they lend while helping. **Give boon** asks which crawlers receive it (tick them) and lands the buff on each. The row then reads "On N crawlers". **End boon** takes it off them again. A second copy of a buff a crawler already has asks first, as any buff does. **Offer a contract**, **Trade** and **Open sheet** open the NPC's linked actor where there is one.

## Quests

A quest has three buttons and a status.

- **Announce** posts a public card with the quest's name, the pitch and the reward, and sets the status to Active. It never prints the goal, the summary, the stages or the clues. If the quest is already active it asks "Announce it again?".
- **Complete** and **Fail** post a card ("Quest Complete", "Quest Failed") and set Completed or Failed. No Level, reward or item is given: the book leaves the reward to you.
- The status can also be set by hand in the select. Ticking stages out of order is allowed.
- **Add to quest logs.** Tick the crawlers who take the quest, and it is added to the quest list in each one's personal space (the terminal). **Complete** ticks the entries off. A crawler with no personal space cannot hold an entry and is named in a note.

### The player handout

Each hub can make one journal entry the players can read, "<hub name>: what you know". It is made the first time there is something to put in it, and it fills as play goes on: the neighborhood's pitch at the start, each NPC you mark Met (name and offers), and a quest's announcement, completion and failure. Players read it; they cannot open the hub. Nothing you have not released reaches it: no wants, goals, stages, summaries or clues.

## Grinding

A neighborhood's **Grinding** tab holds one grind table (a roll table of incidents). On a quest the same tab has **Use this table for grinding** and **Clear**.

- While the party is in a neighborhood (**Party is here**), the Grind window's neighborhood table reads "The Night Market: <table name>" as its default, and a grind with that default rolls on the neighborhood's table. The result card says "Grinding in The Night Market".
- Your own choice in the Grind window always wins over the default. "None" turns the neighborhood table off.
- **Open the Grind window** is on the tab.
- If a grind row offers a fight, the card carries a **Start the fight: <name>** button for you. It runs that scenario on the scene you are viewing.

## Fights

The **Fights** tab holds scenarios. A scenario has a name, setup text, a scene it is set on (blank means whichever scene you are viewing), an optional quarter or stage, an optional boss, **Start combat** and **Hidden** switches, and **Groups**. A group is either a pinned actor with a **Count**, or a draw from the hub's mob **Roster** at a **Band** (weak, moderate, strong or overwhelming), plus a **Side** and an optional **Zone**.

- **Run** opens "Run: <scenario>". It shows the roll already made for a party of the size it counts (the crawlers a player owns), each group's **Approach**, and a **Side** for each group: **Hostile**, **Neutral** or **Friendly**. Press **Place the fight**, then click the scene. The groups form up on grid cells around the click, one group after another. Friendly tokens are placed friendly so they fight beside the party.
- A group with a **Zone** is placed inside the matching spawn zone, with no click (below).
- If the scenario is set on another scene you are asked "View it" or "Place it here". If some actors cannot be found you are asked "Place the rest?". If a token of the fight is already on the scene you are asked before placing it again.
- With **Start combat** on, a combat is made with the placed tokens but not started.
- Placed tokens remember the fight. **Remove tokens** ("N on this scene") deletes only that fight's tokens.
- A player can never place a token. Only the GM's own click does.

### Spawn zones and encounter Regions

Two Region behaviors belong to this. Add them from a Region's configuration like any behavior.

- **Spawn Zone.** Give it a **Zone key**. A fight group whose zone is that key is placed inside the Region. When the Region has no free cell left, the rest form up around its centre.
- **Encounter.** Fill in the **Hub tag** (for example `neighborhood.<key>`), the **Scenario id** (s1, s2, ...) and **Only once** if it should fire a single time. When a player's crawler token walks into the Region, every GM gets one whispered card: "<token> walked into <scenario> (<hub>)." with **Run scenario**. Nothing is placed by the move itself. The behavior stamps when it last fired.

## Canon hubs

If you have run the Sourcery import of your own rulebook PDFs, the books' neighborhoods and quests arrive as hubs in the **Neighborhoods and Quests** compendium. They appear in the window under **Compendium**; **Import** one to play it. Each links the mobs, the boss and the grinding table the import already made, and the mobs it names are tagged with the hub, so a mob shows which neighborhood or quest it belongs to. They are ordinary hubs: edit, add rows, or run them as they are. Without the import, build your own with the creator.
