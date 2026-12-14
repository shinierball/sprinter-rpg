# Sprinter RPG — Combat Simulator

The **Combat Simulator** plays a fight many times with random dice and tells the GM the odds: how often the crawlers win,
how often one goes Dying or dies, how many rounds it takes, and which of the four Adversary Power bands (Weak, Moderate,
Strong, Overwhelming) the fight really behaves like. It never changes a document. A GM can also ask it to pick a group of
mobs for a band, and then add that group to a combat.

## Opening it

Open **Combat Simulator** from the **Tools** tab in the sidebar, **Combat** group (GM only). It opens the
window on the combat the tracker is showing. With no combat on view, the window starts from the tokens the GM controls on
the scene. Either way the roster is editable: drop an actor from the sidebar or a compendium to add it, then duplicate or
remove a row, set a row's starting zone, or pin a target ("Target this one first").

## What it measures

The simulator takes a snapshot of each combatant (stats, Health Bars, Mana, weapons, spells, skills, buffs, auras, pets and
minions) and plays the combat round by round in the order the book gives: Surprise, then Declare, Attack, Evade, Clean Up. It
rolls every attack, Evade, damage and tick with a seeded random source, so the same seed replays the same fights.

A run ends when one side is out, or at the 30-round cap (a draw). **Run** plays 500 runs by default (**Runs** changes it) and
reports:

- the chance the crawlers win, the chance of a total party kill, and the chance of a draw;
- the chance that any crawler goes Dying and the chance that any crawler dies, and the same per crawler;
- the mean Health Bars lost, Mana spent and potions drunk per crawler, and the Minor and Major Injuries;
- the rounds a fight takes (median, and the tenth to ninetieth percentile);
- **Table 49 beside the measured band**: for example "Table 49: Strong, 6 Mobs. Measured: Overwhelming";
- the **Not simulated** list for this roster;
- a **sample fight**, a median run replayed line by line.

A Crawler counts as dead in a run when it died, or when the mobs won and it had gone Dying (nobody is left to heal it). A
fight a mob wins is a total party kill. The sample log is how a GM checks that the simulator played what they expected.

### Crawler play

The crawlers are played by a policy, chosen with **Crawler play**. It decides who to hit, when to Evade, who to heal and
when to drink a potion. It is a model of players, not of any real table.

| Preset | How it plays |
|---|---|
| Coordinated (default) | One shared target, wounded mobs finished first, heals early, Taunts and guards, Intervenes. |
| Average | Splits its attacks, heals late, Taunts but never guards or Intervenes, and sometimes picks a poor target. |
| Sloppy | Evades and heals only the Dying, drinks only for itself when nearly dead, and often picks a poor target. |

Mobs always play to hurt. A mob finishes a Dying crawler only when that is its best move.

## The thresholds

The book gives Table 49's mob counts and describes each band in words. It gives no numbers for those words. **The
thresholds below are this system's reading of the band descriptions, not the book's**, and they are provisional: they are
named constants in `src/utils/combat-sim/outcome.mjs`, to be calibrated against real fights. The measured band is the first
test that holds, from the top:

| Band | It holds when |
|---|---|
| Overwhelming | a crawler dies in at least 5% of runs, or goes Dying in more than 40% of runs |
| Strong | a crawler goes Dying in at least 10% of runs |
| Weak | at least 95% of runs are clean: no crawler goes Dying, and none loses more than half of its Health Bars (gross: damage a temporary bar absorbed counts, healing is not subtracted) |
| Moderate | anything else |

Healing used does not decide Weak: the result shows how often any was used for information only. A fight with a boss in
the roster shows no band, because a boss fight is lethal by design.

### Tune

**Tune** changes the group until the measured band matches the band asked for. It adds or removes mobs one at a time (up to
four per crawler), then, when the count alone cannot get there, swaps a kind for the next one up or down the pool (by level,
then design floor), at most three times. It reports Table 49's count, the measured band and the tuned count side by side. **Fill** counts the mobs already in the fight: it adds Table 49's count for the band less those mobs, and its line says so ("Table 49: Strong, 6 Mobs (3 in the fight, 3 to add)"); a fight already at the band gets none. Tune measures the whole fight, and starts from the same remainder. A
group that cannot reach the band gets the nearest one found, marked as not matched.

### The balance report

`scripts/combat-sim-balance.mjs` fights each example mob against the stock party of the **Balance Check** example set
(four crawlers: a club, a dagger, a bow and a spell) at Table 49's count for each band, on a range of floors, and prints
the measured band beside the table's. It is a tool for calibrating the thresholds, not a test.

```
node --import ./scripts/lib/full-specs/register.mjs scripts/combat-sim-balance.mjs --runs 200 --floors 1,3 --set balance-check
```

The stock party is built from Level 1 sheets: it does not level up with the floor, so the report shows what the table's
counts do to a fixed party, not to a party at that depth.

## Not simulated

The simulator is a model of the rules it can read as structured data. It does not read words (Principle 2: names and
descriptions are for humans), and it leaves out a few choices that belong at the table. Whatever in the roster hits one
of these is listed under **Not simulated** in the result, with the combatants it came from, so the GM knows which way
the odds lean. A fight that leaves out something that helps the crawlers reads too hard; one that leaves out something
that helps the mobs reads too easy.

| Left out | What the simulator does |
|---|---|
| Forced movement (a push or pull), terrain, traps, vehicles, transformations | Not played. |
| Cover, darkness, high ground and size situations | Not played; a row that depends on a condition or situation is judged once, at the start of the fight. |
| Immunity to an effect, reflected and retaliating damage, Damage Resistance bought per hit, a cap on a spell's base damage | Not played. |
| Rerolls, shifting a degree of success, waived checks, declared riders, area bonuses | Choices made at the table; not played. |
| Triggers that fire on an event (a kill, a use) and the other effects of an Amazing Success | Not played; only the Floor bonus of an Amazing Success is. |
| A rider the attacker picks, a rider on a killing blow, lifesteal and dispel | Not played. |
| A debuff's other rows (Advantage, resistances, limbs, escape) | Only its round damage, length, Action limits and flat check bonus are played. |
| Damage Effects and techniques | Attacks are made with none. |
| Opposed effects (contests), being unseen, mind control, mounted-only rules | Not played. |
| Ammunition and reloading | Not counted. |
| A missed attack that scatters, and an area attack's one roll per target | A scatter lands nowhere; an area attack rolls once. |
| A ranged weapon with no range set | Treated as reaching the far band. |
| A cooldown that is not in rounds | Played as once per fight. |
| A damage formula the simulator cannot read | Left out, so the result is a lower bound. |
| Words only: an item or actor described in notes and not in fields | Not read; the GM judges it. |
| A Taunt's, guide's or command's dice rows and Advantage or Disadvantage | Its flat figure is used. |
| An aura's granted resistances, immunities and buffs, the debuffs it inflicts, its pulse conditions and its cleansing | Not played; its bonuses, temporary bars, healing and damage are. |
| A buff with a row that is not a plain flat bonus | Not played. |
| A rider moving at no Action cost on a mount | Not played: a mount is a pet with one Action. |
| A pet whose owner is not in the fight | Does nothing: nobody can guide it. |

## API

Macros and modules reach the simulator through `game.cog.combatSim`. Every entry is GM only: a player's call rejects (`snapshot`
throws) with a localized sentence. The full list is in `docs/module-and-macro-api.md`.

| Entry | Does |
|---|---|
| `game.cog.combatSim.simulate({ combat, actors, runs, seed, preset, fresh })` | Resolves to the report **Run** shows, without the window: the odds, the rounds, Table 49 beside the measured band, the Not simulated list and the sample fight. The roster is the Combat's combatants (when `combat` is given) then `actors`; it needs a crawler and a mob. Each Not simulated row (`notSimulated[]`: `entry`, `label`, `detail`, `actorIds`) carries a lang key as its `label`: pass it through `game.i18n.localize`, as the window does. |
| `game.cog.combatSim.pickChallenge({ partySize, band, query, kinds, actors })` | Resolves to `{ counts, report }`: the group Fill and Tune would pick for `band`, as `{ [mob uuid]: count }`. Without `actors` it is Table 49's plain count and `report` is `null`. With `actors` (the party: crawler actors or their uuids) it is Tuned against that party and `report` is that group's report. `query` filters the pool as the window's fields do; `kinds` names mob uuids to use. |
| `game.cog.combatSim.snapshot(actor, { fresh, floor, id, side, alliesCount })` | Returns the plain data the simulator reads for one actor. `fresh` starts it at full Health and Mana. |
| `game.cog.combatSim.open({ combat })` | Opens the window on `combat`, else on the active Combat. |

```js
// Odds for the Combat on view, 200 runs with a fixed seed.
const report = await game.cog.combatSim.simulate({ combat: game.combat, runs: 200, seed: 'session-3' });
console.log(report.party.winRate, report.measuredBand);
```
