# Modifier rows

Gear, buffs, debuffs, skills, spells, races, classes and rule tags carry **modifier rows**. A row does one thing (add damage, resist a type, grant a bonus) when its **condition** matches. Mechanics read the structured fields and tags only, never names, descriptions or notes.

Every row is edited on the item sheet: **Add row** picks the array and kind, the pill editor sets the condition, the scale block sets a scalar, and each row shows a "Reads as …" line. "Preview against target" (owner actor + first targeted token) lists which rows apply and their numbers without writing anything.

Module authors: [engine-extension.md](engine-extension.md) registers new scalars, row kinds, rule tags and flags.

## 1. The arrays

| Array | Kind field | Roles it sees | Modules may add kinds |
|---|---|---|---|
| `damageModifiers` | `mode` | `self`, `subject` | yes |
| `defenseModifiers` | `kind` | `self`, `attacker` | yes |
| `attackModifiers` | `kind` | `self`, `subject` | yes (shared table with checks) |
| `checkModifiers` | `kind` | `self`, `subject`, `attacker` | yes (shared table with attacks) |
| `craftModifiers` | `kind` | `self` | yes |
| `vehicleModifiers` | `kind` | `self` | yes |
| `tradeModifiers` | `kind` | `self` | yes |
| `manaCostModifiers` | `mode` | `self` | no |
| `recoveryModifiers` | (none) | `self` | no |
| `popularityTriggers` | (none) | `self`, `subject` | no |
| `eventTriggers` | `kind` | `self`, `subject` | yes |
| `aiFavorRatings` | (none) | `self`, `subject` | no |
| `statSubstitutions` | (none) | `self`, `subject` | no |
| `reactions` | `kind` | `self`, `subject` | yes (how a Mob or NPC regards a crawler; a readout, not a roll) |
| `boxContents` | `kind` | `self` | yes (loot box prizes, not a modifier row; see below) |
| `magicProperties` | `property` | `self` | yes (magic item generator properties, not a modifier row; see below) |
| `requirements` | `kind` | `self` | yes (what a race or class needs, not a modifier row; see below) |
| `generatorTriggers` | `kind` | `self` | yes (when a mob generator spawns, not a modifier row; see below) |
| `generatorDisarms` | `kind` | `self` | yes (how a mob generator is shut off without damage, not a modifier row; see below) |

`attackModifiers` apply to attack rolls only; `checkModifiers` apply to every roll of a skill, attacks included, so a to-hit total is the check rows plus the attack rows. The two arrays share one kind table: a kind registered on one is available on both. The source of truth is `ROW_ARRAYS` in `src/utils/row-kinds/registry.mjs` (re-exported by `src/utils/row-kinds.mjs`); each array's built-in kinds register from the file beside it, `src/utils/row-kinds/<array>.mjs`.

Skills and spells also have `rankDamageParts`: extra typed damage that the skill or spell itself deals from a minimum Rank. They are not modifier rows.

### Fields every row may carry

| Field | Meaning |
|---|---|
| `label` | Text on the card and in breakdowns. Humans only. |
| `mode` / `kind` | The row kind (section 5). |
| `option` | A kind's sub-choice, e.g. `add` rows: `standard` or `rank` (a Rank die, not doubled on a crit). Blank means the kind's default. |
| `condition` | `{ all, any, none }` tag lists (section 3). Empty matches everything. |
| `scaleBy` | A scalar (section 4). |
| `scope` | Damage, attack and check rows on a skill, spell, attack item or weapon: `item` (default) or `owner` (section 2). |
| `disabled` | The row is kept but never applies. |
| `minRank` | On a skill or spell: the row is ignored while its Rank is below this. |
| `maxRank` | A ceiling against the skill the roll is for (or the spell or technique's own Rank). |
| `usesPer: 'floor'` | Once per floor: the roll dialog offers a `use.<row>` toggle, and the row applies only when it is ticked. |

## 2. Scope: whose rolls a row touches

A row on any active source (equipped gear, an active buff, an owned skill, the race, the class, a rule tag) is collected for every roll of its owner. Two things narrow that:

- **Scope.** A damage, attack or check row on a **skill, spell, attack item or weapon** applies only when that item is the action being rolled. Set `scope: 'owner'` ("Applies to: every roll of the owner" in the editor) for a buff-style row that should ride on the owner's other attacks too. Armour and other gear, buffs, debuffs, races, classes, rank breaks and rule tags are always owner-wide and have no "Applies to" control.
- **Conditions.** `id.<type>.<identifier>` in `condition.all` limits any row to one skill, spell or item, e.g. `id.spell.fireball`. Items are matched by `system.identifier`, never by name.

## 3. Conditions, contexts and roles

Every roll builds one context (`buildRollContext`, `src/utils/roll/roll-context.mjs`). A row's condition is matched against its tags:

| Prefix | Means | Example |
|---|---|---|
| none | the **action**: the item used and its skill (`kind.*`, `weaponGroup.*`, `element.*`, `shape.*`, `id.*`, …) and situations | `weaponGroup.edge` |
| `self.` | the row's **owner**: identity tags, `condition.*` debuffs, health fraction | `self.condition.fatigued` |
| `subject.` | the **other party** for damage, to-hit and checks (the target) | `subject.creature.undead` |
| `attacker.` | the **hitter**, for defense rows and Evade | `attacker.mob.tier.neighborhood` |

The roles an array sees are listed in section 1; the editor only offers those. What an actor **is**: its `system.tags`, `kind.<type>`, `mob.boss` for a boss tier, archetype tags and the tags of its race, class, deity and sponsor, plus `condition.*` debuffs and health-fraction tags. `system.tags` is edited on the actor sheet's Tags tab: the owner may change tags in identity namespaces (`creature`, and any namespace a module flags `identity: true`), the GM any tag that is not derived.

**Situations** are unprefixed tags in the `situation.` namespace:

- The engine sets these itself: `situation.in_combat`, `situation.disadvantaged` (the net roll is Disadvantage), `situation.critical_hit`, `situation.amazing_success` (not on a Critical Hit), `situation.damage_effect` (the attack uses a Damage Effect), `situation.specialty` (the item you make, or your target, carries the rolling skill's chosen specialty), `situation.intercepting` (a defence row only: the holder caught the hit for an ally), `situation.single_target` (a `healAdd` row only: the heal goes to one creature, the user or one target, with no area) and `situation.evade_major_fail` / `situation.evade_critical_fail` (damage and forced-movement rows only: the target's Evade failed by 10 or more, or was a Natural 1; a Critical Fail carries both). The size of the two parties adds one of `situation.same_size` (a roll may also tick it by hand), `situation.larger_foe` (the other party is larger) or `situation.smaller_foe` (smaller). A kill context also carries `situation.foe_half_level` when the victim's Level times 2 is at least the killer's. A roll inside a racing or chasing contest also carries `contest.race` or `contest.chase`, and the travel pace sets a situation on every roll (see exploring.md).
- Any other situation a row mentions is offered in the roll dialog as a toggle (e.g. `situation.aiming`). A situation flagged `maneuver` is listed under Maneuvers in the Attack Options pop-up.
- "+ New situation" in any condition editor creates a world situation tag on the spot.

The roll dialog also lets the roller tick `subject.*` tags when nothing is targeted ("the thing I'm hitting is undead").

## 4. Per target

A damage row whose condition mentions `subject.*`, `situation.critical_hit`, `situation.amazing_success` or `situation.same_size` is a **target row**. The roll leaves it out of the frozen numbers, stores it on the damage card and rolls its dice once as a standby part. When damage is applied, each target is judged on its own tags, so one card can hit every token in an area differently. The card's "Per target" box lists those rows, and the breakdown names each row per target.

- **Crit** is decided by the apply button pressed (the card has a crit / normal-hit pair), not by the original roll; crit-conditioned rows follow the button.
- **Area targets** come from the placed area's Region: Apply with nothing targeted hits the tokens inside it.
- **Ticked subjects** (an untargeted roll's ticked `subject.<ns>.<tag>`) are kept at apply only when the real target has no tag in the same namespace (everything before the last dot, e.g. `creature`). A ticked `subject.creature.female` applied to a `creature.male` token is dropped, and the breakdown says "Ticked … dropped". The same tick on an untagged token is kept.
- To-hit rows with target tags are judged per target in the same way.

## 5. Kinds

The kind decides what a row does. Built-ins (labels as in the editor):

| Array | Kind | Fields | Notes |
|---|---|---|---|
| damage | `add` | value, dice, stat, damageType, option | `damageType` blank = the action's own type; option `rank` = a Rank die |
| damage | `multiply` | multiplier, damageType | Multiplies the whole damage, flat bonuses included; stacks multiplicatively with other multipliers and crits; x0 is a real zero |
| damage | `suppress_stat` | damageType | Zeroes the stat modifier on matching parts |
| damage | `retype` | damageType | Every part of the damage the row matches takes this type, so Resistance and Vulnerability see it; the last row wins; a blank type does nothing |
| damage | `forcedMove` | value (feet), option (`push`, `pull`, `slide`) | A hit moves its target that many feet: the damage card names the distance and the way (away from the attacker, toward the attacker, any way) for each target and the Game Master moves the token; two rows of one way count the farthest; a target carrying `rule.immovable` has its line say it cannot be moved; the damage total never reads it; a condition on `situation.evade_major_fail` or `situation.evade_critical_fail` limits it to a target whose Evade failed that badly |
| damage | `healAdd` | value (scalable) | Adds this many Health Bar slots to a heal of the owner's Skill or Spell; condition it on `situation.single_target` for a heal that goes to one creature |
| defense | `resistance`, `immunity` | damageType | |
| defense | `vulnerability` | damageType, multiplier | 2 by default; two rows do not stack, the larger counts |
| defense | `tempHp` | value | |
| defense | `reduction` | percent, flat, rounding, damageType | Reduction % and/or flat, typed or not |
| defense | `dr` | value | Damage Resistance; reduces every type |
| defense | `evade` | value | Evade bonus |
| defense | `suppress_dr` | damageType | |
| defense | `effectImmunity` | none (the row's condition names the effect) | A Debuff or contested Skill or Spell the condition matches does not land; an empty condition is immune to nothing |
| defense | `evadeOutcome` | option (`full`, `half`, `none`) | What a successful Evade does against an area attack |
| defense | `reflect` | value, flat, dice, oncePer | When one blow costs the holder at least `value` Health Bar slots, the attacker may lose `flat` slots; `dice` is a chance die (it works on a 1), `oncePer` a combat or floor limit a click asks a Rule Break to pass |
| defense | `retaliate` | value, dice, damageType, oncePer | Every landed hit the condition matches offers the holder a hit back for `dice` plus `value` (scalable); `oncePer` limits it |
| defense | `attackerAdvantage` | option (`advantage`, `disadvantage`) | Whoever attacks the holder rolls with Advantage (or Disadvantage); a mob attacker's Difficulty on the holder moves 5 per net step. Debuffs that leave their bearer open to attack carry it |
| defense | `damageTaken` | value (scalable), damageType | Each hit on the holder deals `value` more damage, once per hit: added to the first damage-type bucket the hit reached, before Damage Reduction and Vulnerability (core p. 494, "+F damage against you"); never cuts damage |
| defense | `forcedMoveResist` | value (scalable) | A push, pull or slide moves the holder this many feet less (one foot per Rank when the row scales by Rank); two rows: the largest counts |
| defense | `healthBarCount` | value | Adds this many Health Bar slots to the ten (negative allowed, never below one); maximum Health is slots times Con Mod |
| defense | `topSlotAdd` | value | The 100% slot holds this much more HP; maximum Health rises by it and the first that much damage at full health is part of that slot |
| defense | `healthBarAdd` | value (scalable) | Each Health Bar slot holds this many more HP for the hit being judged; maximum Health is not raised |
| defense | `paidDr` | value (scalable), option (`aiFavor`) | When the holder is hit and has AI Favor, their player (or the GM) is asked how many points to spend; each buys `value` Damage Reduction against that one hit (Armor-Piercing ignores it) |
| defense | `spellBaseCap` | none (the row's condition, `kind.spell`, names the hits) | A matching hit from a spell is taken only down to that spell's Rank 1 base (its die and Stat Mod, no Upgrades or bonuses), after the multiplier and before DR |
| defense | `drScale` | value (default 2) | The Damage Resistance the holder has is multiplied by `value` (2 doubles it), rounded down; the factors in force multiply (two doublers make x4). An unconditioned row folds into `attributes.dr.scale`; a conditioned one counts only for a hit that matches it. DR bought for one hit and the interrupt's DR are not multiplied |
| defense | `safeFall` | value (feet; blank or 0 reads as 10) | When a fall of at least `value` feet is posted for the holder, the fall card offers a Safe Fall button (the holder's player or the GM presses it). Pressed, the fall deals no damage and the holder does not land prone; if the buff that carries the row has an activation, pressing it Uses the buff (its cooldown asks the usual Rule Break). The GM can still press Apply on the card |
| defense | `healthBarScale` | value (default 2) | Each Health Bar slot holds `value` times its HP: damage reaching the bar is divided by it, rounded down; the highest factor wins |
| event | `heal` | value, oncePer, limit | When the row's event happens (a kill by the holder, judged on the kill's tags and the victim's `subject.*` tags), the holder heals `value` Health Bar slots (scalable); `oncePer` and `limit` cap it in a combat or a floor, and past the cap a Rule Break is asked. A kill heal that heals one party member has no ally targeted at the moment of the kill (the target is the victim), so the holder's owner is asked on their own client to pick the party member (a Nobody choice, a closed dialog or a player who is not connected heals nobody, and says so). |
| event | `gold` | value, oncePer, limit | The same moment pays the holder `value` gold (scalable), under the same cap |
| event | `aiFavor` | value, oncePer, limit | The same moment gives the holder `value` AI Favor; the event `levelUp` (each Level gained, no limit) is an event of this array too |
| event | `healFull` | (none) | On the event `activate` (the Use of the activated buff the row is on), the holder's Health is restored to full; a holder who cannot be healed is asked first. The buff's activation cooldown is the limit, so the row has no `oncePer` or `limit` |
| event | `die` | (none) | When the row's event happens (the use of the skill that carries it), the holder is Dead at once, a crawler with no Dying, as a self kill nobody is credited with |
| event | `manaFull` | (none) | On the event `activate`, the holder's Mana is restored to its maximum (a holder with no Mana is skipped) |
| event | `debuff` | debuff, oncePer, limit | When the row's event happens (a use of the skill, attack or spell that carries it: event `use`), the debuff the row names by identifier lands on the user at once, through the one debuff writer (immunity, repeat rule and secret debuffs hold). A row on a skill or spell fires only for a use of that item unless its `scope` is `owner`. |
| event | `buff` | identifier, target, range, oncePer, limit | When the row's event happens (a use of the skill, attack or spell that carries it, or a kill), the catalog buff named by `identifier` lands on the people `target` and `range` reach, as a row of a skill's Applied Buffs does (see buffs-conditions.md). Nobody is asked: a recipient that would need a Rule Break is skipped and named on the trigger's card. A blank identifier fires nothing. |
| event | `check` | skill, oncePer, limit | When the event happens (a kill), the holder is offered a roll of the skill named by its identifier: one card with one button, posted to the holder's owners and the GM. The click rolls the skill against the Unopposed Difficulty with `situation.after_kill` ticked. A blank skill fires nothing. |
| attack / check | `bonus` | value, dice, stat | |
| attack / check | `advantage` | advantage | One Advantage or Disadvantage reason; reasons net out (more Advantage → 2d20kh, more Disadvantage → 2d20kl, equal → 1d20) |
| check | `assist` | dice, option (`replace`, `add`) | Changes the dice an assist skill rolls; never touches ordinary checks |
| check | `reroll` | none | After the roll the roller may roll the check again and keep the new result; the source item's cooldown gates each use (3.44) |
| check | `degreeShift` | value, option (`failOnly`, `any`) | After the roll the roller may move the result's degree `value` steps (default 1); a Fail never shifts past Near Miss into a success |
| attack / check | `waive` | option (a `rollPenalties` id; `driver` and `rider` are built in) | The named engine roll penalty does not apply to the rolls the row matches |
| attack | `areaBonus` | option (`splash`, `radius`, `lineLength`, `lineWidth`), value, advantage | The holder's matching area attacks grow by `value` feet in the named dimension (`area` stage; `collectAreaBonus` feeds `resolveAreaGeometry`); an attack with no area shows the bonus as a card line |
| attack / check | `declare` | none | Adds nothing to the roll: the roll window offers the situations its condition names, such as a maneuver (Double Tap carries `rule.double-tap`, whose row offers `situation.double_tap`). Its option (the "Marks the Skill" select; the attack options model carries it as `markOn`) is `always` (*Whenever ticked*, the default) or `amazing` (*On an Amazing Success or better*): the ticked maneuver then marks the Skill that carries the row only when the Attack is an Amazing Success or better against its first target (Double Tap's row) |
| vehicle | `moveAdd` | value | Adds feet to a Move. A vehicle's is read by `vehicleMoveOf` from its installed gear and active buffs and its driver's skills; a creature's by `creatureMoveOf` from its debuffs in force, buffs, gear and skills |
| vehicle | `moveMode` | option (`climb`, `swim`, `fly`, `burrow`) | The creature has that Move mode at its own Move now (a halved or raised Move carries over); `creatureMoveOf(actor).modes` reads it, as do a contest leg in that mode and the Move tooltip of the crawler sheet. A stored speed in the mode or a higher `moveSet` row still wins |
| vehicle | `moveSet` | value, option (`move`, `swim`, `fly`, `burrow`, `climb`, `jump`) | The creature has at least `value` feet of Move in the mode named by the option (a pet's special ability). A raised ground Move comes before the additions; the other modes are read by `creatureMoveOf` as `modes`, the higher of the stored speed and the highest row |
| vehicle | `moveMultiply` | multiplier | Multiplies a Move after the additions; matching rows multiply, so two halving debuffs leave a quarter. A creature's stored Move is never changed; the sheet shows the Move now beside it |
| trade | `discount` | value | A whole percent off every line the holder buys from a merchant. Added to the haggle and the GM's discount (a price never goes below nothing); read by `tradeRowsFor` |
| trade | `saleBonus` | value | A whole percent on the gold from every line the holder sells to a merchant. Added to the haggle and the GM's sale bonus |
| trade | `interest` | value | A whole percent of the gold held, offered to the GM on a card each time the floor goes up; the GM presses Pay for each crawler |
| reactions | `attitude` | option (`opposed`, `reluctant`, `willing`, `enthusiastic`) | Where the one reacting stands toward the other party, on the patron ladder. A GM readout; it changes no roll |
| reactions | `targeting` | option (`enraged`, `dissuaded`) | The one reacting is drawn to the other party or put off by it. A GM readout; the GM still picks the target |
| reactions | `price` | value | A whole percent off what this merchant sells to the other party |
| reactions | `note` | none | A line for the GM, named by the row's label |
| craft | `maxBonus` | value | The highest enchantment bonus level the holder crafts; the highest matching row wins, no matching row is no limit, and a craft above it asks a Rule Break |
| craft | `time` | multiplier | Multiplies the hours of a craft; matching rows multiply |
| craft | `batchTime` | multiplier | Multiplies the minutes a batch adds for each extra unit; matching rows multiply |
| craft | `rebuild` | none | A Repair check can rebuild a destroyed item without a Rule Break; condition it on `item.destroyed` |
| craft | `tableTier` | multiplier | Multiplies the crafting table's tier for the step; matching rows multiply, `0` means tables give no bonus (the step still needs a table and a space) |
| craft | `bonusValue` | value | Adds to every number an enchantment writes (grants `stat`/`skill`/`rank_bonus` `value`, and each row kind's `scaled: 'whole'` field), with no extra Difficulty or time; matching rows add |
| craft | `materials` | multiplier | Multiplies each material line and the Misc. Junk of a step, rounded up; matching rows multiply, `0` means none |
| craft | `batchAny` | none | Any blueprint may be batched at the step, even one not marked batchable |
| craft | `unlockRecipes` | none | Crafts a blueprint tagged `crafting.recipe.<id>`; the row's condition names the recipes it unlocks, and a locked recipe with no such row asks a Rule Break |
| craft | `salvage` | value | A failed step salvages `value` tiers better; matching rows add |
| craft | `salvageCheck` | value, multiplier | On a Skill: after a failed craft the Skill may be rolled Unopposed for `value` minutes; a Success keeps `multiplier` (0 to 1) of each salvageable material, never less than Table 47. Per Skill the best share and fewest minutes win; a row on gear is ignored (nothing to roll). Offered as a Rule Break when only its condition (for instance `item.explosive`) fails |
| craft | `craftReroll` | value | After a crafting Failure or Near Miss the check may be rolled again with Advantage for `value` more minutes; the new roll stands. Any source may carry it |

An `eventTriggers` row names its `event`: `kill` (lethal damage the holder applied; the default), `use` (a posted use card of a skill, attack or spell) or `levelUp` (each Level a crawler gains). A fourth, `checkOutcome`, is read when a check card's outcome is known (see "Check outcomes, marks and Rank rules" below). A fifth, `activate`, fires when the activated buff the row is on is Used (`healFull` and `manaFull` rows); it fires only that buff's own rows, and the buff's activation cooldown is its limit. `oncePer` (`combat` or `floor`) and `limit` say how many times a row fires in that scope before a Rule Break is asked; a player who is not the holder's owner applying the kill asks the GM through the relay. Undoing the killing damage does not take back what was given.

`craftModifiers` rows sit on skills, worn gear and the space upgrades of a personal space (a crafting table, or an attachment tagged `crafting.attachment.<id>`). Their conditions read the craft check's tags (`check.crafting`, `crafting.mode.*`, the table type, the output's tags). A skill's rows apply only when that skill rolls the step, unless `scope: 'owner'`.

`boxContents` is not a modifier array: it is the list of prizes in a loot box (`system.box.contents[]` on a box template, a loot item whose `lootType` is `box`; `contents[]` on each unopened box a crawler holds in `system.lootBoxes[]`), so it has no condition, scope or scale, and no editor of the modifier family. Its kinds are `item` (an item by uuid or identifier), `spell` (a Tome of the spell), `gold` (a number or a dice formula), `table` (rolls a RollTable) `magicItem` (a generated magic item) and `choice` (the opener picks one candidate of a tag `query`, of an `itemType`: an item, a Tome for a spell, a potion for a skill); a module adds a kind with `registerRowKind('boxContents', def)` and an `apply.boxOpen` handler (and `apply.boxChoose` when the opener must pick first). The kinds are descriptors until the open engine reads them.

`magicProperties` is not a modifier array either: each "row" is the `magic` option (`{ kind: 'magic', property, damageTypes? }`) of a rolled property table row, read by the magic item generator (`src/utils/crafting/magic-item.mjs`) and never stored on a document. Its kinds are `stat`, `skill`, `passiveSkill`, `spell`, `dr`, `resistance`, `buff` and `restore`. A kind's `apply.magicItem(option, ctx)` returns `{ template, line }` (an enchantment template and the reveal's one-liner) or `null`, which records the row's own words as a pending ledger entry for the GM to finish; `buff` and `restore` always do. A module adds a kind with `registerRowKind('magicProperties', def)`.

`requirements` is not a modifier array either: it is what a Race or Class needs before a crawler takes it (`system.requirements[]`), so it has no condition, scope or scale and no editor of the modifier family. Rows are joined with AND; inside a row, `options` and `query` mean any one. Its kinds are `stat` (a Stat's unenhanced score is at least `value`; gear and buffs never count), `skillRank` (an owned Skill, one of a list, or any Skill matching a tag query is at least Rank `value`), `popularity`, `floor`, `race` and `class` (a reference, a list or a tag query on the held one), `achievement` (an owned achievement), `tags` (the actor's tags with the candidate applied match a tag query: needs, needs one of, cannot have) `note` (a condition the system cannot judge: the GM decides, never unmet), `worship` (a worshipped god, any, named, one of a list or matching a tag query, at tier at least `value`: 2 is Devotee, 3 is Zealot), `noWorship` (the crawler worships no god) `patron` (a god, any or named, is the crawler's patron) and `hasAction` (the crawler has a Skill or Spell at Rank 1 or more, an attack item or gear matching a tag query; gear's `system.requirements[]` uses it for an equip limit). Starting or leaving worship asks a Rule Break when it would break a race or class row of these kinds. A kind's `apply.require(row, ctx)` is pure and reads only `ctx.subject`; it returns `{ status: 'met'|'unmet'|'unchecked', have?, need?, shortfall? }`. An unmet row asks a Rule Break and never blocks. A module adds a kind with `registerRowKind('requirements', def)` and `apply.require`.

`generatorTriggers` and `generatorDisarms` are not modifier arrays either: they are the rows of a mob generator (`system.generator.triggers[]` and `.disarms[]` on a mob carrying the tag `mob.generator`), so they have no condition, scope or scale. A trigger kind only reports (`generatorFire` pushes `{ rowId, count, reason }` and writes nothing): `round` (from `startRound`, every `every` rounds), `kill` (`count` for each death in `scope` whose tags match `query`; its own spawn counts only with `includeOwn`) `manual` (the Spawn now button) and `enter` (a crawler walks into a Generator Link Region of role trigger that carries the generator's key). The disarm kind `skill` is the trap's skill-check disarm; `switch` opts the generator in to being shut off by a Generator Link Region of role switch with its key.

Mana cost (`add`, `multiply`), recovery, popularity, AI Favor and stat-substitution rows each have one fixed shape.

**Static policy (defense kinds).** `prepareDerivedData` is synchronous, so some defense rows are folded into the bearer's derived stats:

- `unconditional` (`resistance`, `immunity`, `dr`): folded in when the row has no condition, checked per hit otherwise.
- `derived` (`tempHp`, `evade`): always derived-stat rows.
- `never` (everything else): checked per hit, against the attack's tags.

**Stages.** At roll time, damage rows feed the `damage` stage and target rows the `target` stage; defense rows feed `defense` (per hit), `derived`, `evade` and `reflect`; roll rows feed `rollBonus`, `rollAdvantage`, `assist`, `afterRoll` (reroll, degree shift), `waive` and `area` (area bonus); vehicle rows feed `move`; trade rows feed `trade`.

A row whose kind is not registered (a removed module) does nothing, logs one warning and shows a badge in the editor.

## 6. Scalars: "this much per something"

`scaleBy` multiplies a row's number by a count the engine works out:

```
scaled = number × (base + per × n), then clamped to [min, max]
```

- `base` defaults to 0 for whole numbers and 1 for factors (multipliers). `per` defaults to 1.
- Whole numbers round down; factors keep 6 decimals and never go below 0.
- Only the fields a kind marks as scalable change: `add` value, `multiply` multiplier, `healAdd` value, `reduction` flat, `dr` value, `retaliate` value, `healthBarAdd` value, `paidDr` value, `damageTaken` value, `forcedMoveResist` value, `heal`, `gold` and `aiFavor` value, `bonus` value, mana-cost value and multiplier, recovery multiplier, popularity value. Dice on an `add` row are not scaled (the editor warns). A `scaleBy` on a kind with nothing to scale is inert and badged.

| Scalar | n is | Scopes |
|---|---|---|
| `hpSlotsLost` | empty Health Bar slots | `self` (default), `subject` (at apply, per target) |
| `rank` | a Rank | `source` (this item, default), `item` (the item used), `skill` (the weapon skill), `owned` |
| `floor` | the current Floor | |
| `level` | the owner's Level (`per: 0.1` = per 10 Levels, rounded down) | |
| `stat` | the owner's modifier for a chosen stat | |
| `statValue` | the owner's score for a chosen stat | |
| `paidDrStat` | the owner's modifier, or full score, for a chosen stat, as the world setting `aiFavorDrStat` says | |
| `count` | creatures or items matching a `where` query | `party` (default), `allies`, `enemies`, `items`, `targets` (at apply: targets hit at once) |
| `move` | the owner's Move in feet (`per: 0.1` = per 10 ft) | |
| `size` | the owner's size value (1 to 8, as on the size table) | `self` (default), `mount` (the size of the mount the owner rides; 0 with none) |
| `moved` | the feet the owner's token has moved since its movement history was cleared (`per: 0.1` = per 10 ft) | `self` (default), `mount` (the mount's token; 0 with none) |
| `worshipTier` | the Tier of Devotion (1-3) of a worshipped god; 0 when the god is not worshipped | `source` (default: the god whose gift carries the row), `highest` (the highest god worshipped) |

- **Party includes the owner.** `count` with scope `party` counts every actor sharing `details.party` with the owner, the owner too. There is no "party minus me" scope yet; if the owner matches `where`, they are counted.
- `where` is matched against what each actor **is** (identity tags, `condition.*`, health fraction), unprefixed: write `creature.female`, not `subject.creature.female`.
- **Roll time vs apply time.** Most scopes resolve when the roll is made. Scopes listed in a scalar's `applyScopes` (`hpSlotsLost` `subject`, `count` `targets`) wait for each target at apply; the card shows the recipe and the number appears per target. "Preview against target" shows "Target a token to see the number" until one is targeted.

## 7. Moments: when rows are read

Rows hook only moments the engine already has. The roll context phases (`ROLL_PHASES`): `check`, `toHit`, `damage`, `defense`, `advancement`, `manaCost`, `recovery`, `popularity`, `vehicle`, `reaction`, `derived`. On top of those:

- **Apply time**, per target: target rows, apply-time scalars, conditional defense rows, the Evade link (an area damage card applies the target's Evade result through `evadeOutcome`) and Amazing Success effects.
- **After a d20 check** (`trigger.on_ally_check`): allies with an `action.interrupt` skill carrying the trigger are offered an assist that amends the card.
- **Before an ally acts** (`trigger.before_ally_action`): a called bonus stored on the ally, offered as a toggle on their next roll.
- **Playing to the Cameras**: a crawler's per-roll choice that adds one Disadvantage reason; the Popularity and AI Favor award is worked out once the result is known.

A new moment ("when a template is placed", "at the start of my turn") is engine code, not a row.

## 8. Rule tags and flags

A tag may carry `rows` and `flags`. Its rows behave as rows on whatever carries the tag (equipped gear, an active buff, an owned skill, the actor) and are owner-wide. Its flags are yes/no gates the engine reads with `hasRuleFlag(subject, flag)`; code never matches a `rule.*` id, so a renamed or replaced tag keeps the rule.

The core flags (`RULE_FLAGS`, `src/utils/tag/tag-behaviour.mjs`): `no-damage-effects`, `requires-weapon`, `no-standalone-attack`, `no-redirect`, `area`, `ignores-dr`, `anti-piercing`, `no-hands`, `worn` (gear in a held slot that is worn, such as gloves: it takes no hand; carried by `rule.worn`), `uncounted-ally`, `no-ranks`, `emits-light`, `zone`, `maneuver`, `mount`, `mounted-only`, `extra-pet` (the bearer keeps one more pet than the limit), `self-directed` (a minion buff carrying it needs no command from its controller), `command-check` (a minion buff carrying it is commanded one creature at a time: an Action and an Unopposed handling check for each new command; carried by `rule.command-check`, the split spell's copies), `command-together` (a Success commanding one creature carrying it commands every copy from the same cast; carried by `rule.command-together`), `works-in-zero-zone`, `area-each` (an Area Attack carrying it is judged against each creature's own Evade whatever the Area Attack targeting setting; carried by `rule.area-each`, Web), `no-actions` (acting is a Rule Break confirm; Dying and Dead carry it), `no-healing` (healing the bearer is a Rule Break confirm), `imbalance-proof` (house rule: a mob carrying it takes no Floor bonus from the AI Imbalance dial), `no-reward` (house rule: a defeated mob carrying it adds no experience to the fight and leaves no body for the loot card; carried by `mob.stream`), `forfeits-action` (the next Action is lost: a "Forfeited" slot is recorded and the debuff ends), `no-move` (a Move Action is a Rule Break confirm), `dying-move` (a Dying bearer's Move Action asks no Rule Break; every other Action, and a Move held back by another source of no Actions, still does; carried by `rule.dying-move`), `no-interrupt` (an Evade, or an interrupt Skill or Spell, is a Rule Break confirm; carried by `rule.no-interrupt`), `no-magic-base` (the magic item generator never picks the item as the plain item a loot box's magic item is made from; carried by `rule.no-magic-base`), `no-step` (the movement ruler counts no free Step for the bearer, and the over-budget warning names the cause; carried by `rule.no-step`), `no-cast` (casting a Spell is one), `only-attack-move` (any Action but an Attack or a Move is one) and `universal` (the tag's rows apply to every creature's rolls, carried or not: the stock attack reasons such as cover) `unseen` (others cannot see the bearer: its attacks are offered "Target cannot see you", attacks on it "You cannot see the target"; carried by `rule.unseen`) and `mind-control` (a spell carrying it takes control of its target; a buff whose immunity row names `rule.mind-control-effect`, Clear Head, refuses it) and `immovable` (the bearer cannot be pushed, pulled or slid: a forced-movement line on a damage card says so for it; carried by `rule.immovable`), `scatter` (a failed Check or Attack lands off target: a 1d8 direction and the feet missed by; carried by `rule.scatter`), `scatter-aimed` (on a reached Rank Upgrade the thrower chooses the direction; carried by `rule.scatter-aimed`), `reload` (after a Major Fail (or worse), reloading the weapon takes an Action; carried by `rule.reload`), `endless-ammunition` (the weapon takes no ammunition; carried by `rule.endless-ammunition`), `endless-basic-ammunition` (basic ammunition is never spent, special is; carried by `rule.endless-basic-ammunition`) and `extra-attack` (on a reached Rank Upgrade the Attack card offers a free extra Attack with Disadvantage; carried by `action.extra_attack`) and `trample` (a pet attack carrying it rolls one d6 Bludgeoning, no stat, for each point of its bearer's size value at the time it rolls; carried by `rule.trample`). and `no-evade-fail-extras` (a Major Fail or a Natural 1 on the bearer's Evade adds no Floor bonus and no doubling to the damage it takes; carried by `rule.no-evade-fail-extras`).

Example: `rule.aiming-offset` carries rows conditioned on `situation.aiming` and a ranged attack: Disadvantage, a to-hit bonus of the carrier's Rank (scalar `rank`), and `1d4` damage at Ranks 1, 5, 10 and 15 (four `add` rows with `minRank`). A skill that carries the tag gets the whole behaviour with no code.

**Precedence.** core (priority 0) < module (default 10) < world custom tag < the `tagOverrides` world setting. In the Tag Manager, **Rules** on a tag shows its rows and flags; the GM may edit them (stored as an override for this world) and **Reset to default** removes the override.

## 9. Worked example: a cone that treats targets differently

A skill whose area damage is halved against female targets and gets 10% more per female party member against male targets. Two rows, no code.

```js
damageModifiers: [
  { label: 'Half vs females', mode: 'multiply', multiplier: 0.5,
    condition: { all: ['subject.creature.female'] } },
  { label: '+10% per female in the party vs males', mode: 'multiply',
    scaleBy: { source: 'count', scope: 'party', where: { all: ['creature.female'] }, per: 0.1, base: 1 },
    condition: { all: ['subject.creature.male'] } }
]
```

In the UI on a fresh world:

1. Make three crawlers with the same Party field: the caster and two allies. On each ally's sheet, Tags tab, add `creature.female`.
2. Make three mobs: one `creature.female`, one `creature.male`, one untagged. Place them in front of the caster's token.
3. On the caster, make a skill "Wide Swing" with a fixed 10 damage and a cone area, and a plain attack with the same damage.
4. On Wide Swing, **Add row** twice (damage):
   - Multiply, x0.5, condition "Target (subject)" has `creature.female`.
   - Multiply, scale source Count, scope Party, where `creature.female`, per 0.1, base 1; condition "Target (subject)" has `creature.male`.
5. Use Wide Swing, press **Place Area**, aim the cone over the three mobs. With nothing targeted, press **Apply**.
6. The female mob loses 5, the male mob 12 (two female party members: ×1.2), the untagged mob 10, before the mobs' DR. The breakdown names each row per target.
7. Use the plain attack through the same cone: all three lose 10. The rows are scoped to Wide Swing (section 2).

If the caster were also tagged `creature.female`, the party count would be 3 and the male mob would lose 13.

## 10. More examples

| Want | Where | Row |
|---|---|---|
| +2 to all damage | ring (gear) | `add`, value 2, empty condition |
| +2 to edged weapons | gear or buff | `add`, value 2, `all: ['weaponGroup.edge']` |
| +5 to one spell | gear or buff | `add`, value 5, `all: ['id.spell.<identifier>']` |
| x2 while wielding two-handed | stance buff | `multiply`, 2, `all: ['wield.two_handed']` |
| No stat bonus with edged weapons | race | `suppress_stat`, `all: ['weaponGroup.edge']` |
| +1 damage per Floor | buff | `add`, value 1, scale `floor` |
| Resist fire from bosses only | armour | `resistance`, fire, `all: ['attacker.mob.boss']` |
| Advantage while not Fatigued | buff | `advantage`, `none: ['self.condition.fatigued']` |

Tags often used in conditions: `weaponGroup.*` (typed on the weapon or its Skill; never derived), `wield.one_handed` / `wield.two_handed` (from the wield mode for that roll), `weaponClass.*` (`melee`, `ranged`, `natural`, `unarmed`), `element.*`, `shape.*`, `kind.*`, `id.<type>.<identifier>`.

## 11. Check outcomes, marks and Rank rules

- **Check outcome side effects**: an `eventTriggers` row with the event `checkOutcome` and kind `debuff` is read when a check card's outcome is known, matched against the outcome tag (`outcome.<id>`). The card then offers an Apply line for the debuff, which lands once per card.
- **Mark tags**: skulls, gold skulls, boss stars and a Top Ten place become tags a row's condition can name, on the holder and on the actor in a roll's context.
- **Granted skills carry their rows**: a Skill the bearer has only through equipped gear or a buff carries its rows at the granted Rank.
- **Skill Rank order**: an owned Skill is ranked before its Rank-gated Evade and DR rows are read, so gear that raises its Rank counts at once.
- **Rank cap**: below the Sixth Floor a Skill or Spell Rank acts at 15 at most, whatever gear, buffs or Rank raises add.
- **Stacking identical Rank bonuses**: the same Skill bonus taken twice on one class, race or item adds up; different overlapping bonuses still give only the largest.
