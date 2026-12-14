# Sprinter RPG — Gear Sets

A **gear set** is a group of pieces of gear that help each other when they are worn together. Each piece carries the set's
tag (`set.<id>`). Worn pieces are counted, and rows on the pieces can hold only at a given count (a **tier**). A set can
also name a **full-set buff** that the wearer holds while every piece is worn.

## For players and GMs

### Putting a piece in a set

On a gear item's sheet, the **Set** row holds one pill per set the item belongs to. **+ Set** adds one (the list is every
registered and world set), and the `x` on a pill takes it off. **Manage sets** opens the Gear Sets window (also in the **Tools** tab, **World Setup** group, and in Configure Settings).

### Tiers on a row

Stat, skill, spell and modifier rows that the item carries get a **Tier** select once the item has a set:

- **Always**: the row holds whatever is worn.
- **With n pieces of <set>**: the row holds while at least n pieces of that set are worn.
- **until next tier** (checkbox): the row stops at the next tier, so it is a replacement, not an addition.

Tiers are cumulative by default. With the Spokesmodel's Ensemble, Gloves giving "+2 Constitution" always, "+3" with two
pieces and "+5" with three give +2 with one piece worn, +5 with two and +10 with three.

A tier also works on an **immunity** row (immune to an effect) and a **reflection** row. On both, the row's plain tags are
still the incoming effect or the hit, and the tier is about the wearer: "With 2 pieces: Immune to effects: Charmed, Charm
Offensive" blocks those two Debuffs only while two pieces are worn. A tiered immunity with no effect tag stops every
effect while the tier holds ("Immune to every effect"), and the item check warns about it.

The sheet, the item card and the Workbench all say the same thing: "With 2 pieces of Spokesmodel's Ensemble: +3
Constitution", with **IN FORCE** on each line that holds on the wearer right now.

### What counts as a worn piece

- Only equipped pieces count. A piece in a zero zone counts only if it is tagged `rule.works-in-zero-zone`.
- A piece that names two sets counts toward both.
- Two copies of one item (the same identifier) count once.

The crawler sheet shows a **SETS** chip for each set with a piece worn, for example `SPOKESMODEL'S ENSEMBLE 3/4`. Its
tooltip lists the tiers in force and what the next piece adds.

### The full-set buff

When every piece of a set is worn (the set's size), the wearer holds the set's buff. It shows in the effects panel as
`[BUFF] <buff> (<set>, full set)`. It ends when a piece comes off, and a zero zone ends it while a piece is suppressed.
Two sets that name the same buff hold it once.

A percent row on a stat can be taken **after flat bonuses** (the row's **Percent of** select): the base is the stat's
unenhanced score plus every flat bonus in force on it. The Spokesmodel's full-set buff uses this, so "+10%" is worked out
from the score with its flats added, rounded down.

## For module authors

Register a set through the public API (`content.registerGearSet`, declared in `src/hooks/public-api.mjs`):

```js
game.cog.content.registerGearSet({
  id: 'game-night',            // lowercase letters, digits, '-' and '_'; no dot
  label: 'Game Night Kit',
  size: 3,                     // 2 to 12 pieces
  buff: 'game-night-buff',     // the buff's system.identifier, or '' for none
  description: 'Three pieces for a long evening.'
});
```

A set with a registered id is replaced by a world entry with that id. A set's pieces need no registration: each piece
carries the tag, and the tiers are the rows' own conditions (`self.set.<id>.pieces_<n>` in `all`, and in `none` to stop
the row at the next tier). The set definition only names the size and the full-set buff.

**Price.** A tier modifier row (a resistance, a reflect) is a conditioned row, so the appraiser prices it at the conditioned
share of the same row unconditioned. A tier grant row (a stat, a spell) is priced in full.

## Example

The example set **Spokesmodel's Ensemble** (`set.spokesmodel`, four pieces, full-set buff **Spokesmodel of the Week**) is
in the example content. Its Gloves show the cumulative tier rows, its Sash a row that a third piece replaces, and the buff a percent taken after
flats.
