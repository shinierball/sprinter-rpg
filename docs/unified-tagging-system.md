# Sprinter RPG — Unified Tagging System Architecture & Taxonomy

## 1. Overview

Sprinter RPG has a comprehensive, data-driven **Unified Tagging System** that replaces legacy string matching, regex heuristics, and hardcoded mechanics with exact, namespaced keyword tags and set queries.

The tagging engine powers:
- Categorization and lookup across world items and compendium entries.
- Combat Technique applicability (e.g. *Mic Drop*, *Dirty Fighting*, *Toss*).
- Spell favored class detection and mana penalty calculation (+1 MP for non-favored classes).
- Structured Class and Race grants (skills, spells, choices, stat modifiers).
- Fast O(1) in-memory indexing and live mutation tracking.

---

## 2. Tag Taxonomy & Namespaces

Tags follow the lowercase dot-separated notation: `<namespace>.<identifier>`. A core tag's leaf is snake_case (`action.free_interrupt`); only `rule.*` leaves are kebab-case (`rule.no-redirect`). Every tag has its own label: two tags never share one.

A **descriptive** tag carries no rows or flags and the system applies nothing for it; a requirement or query may still match it like any tag, but a row condition never names one.

| Namespace | Purpose | Examples |
|---|---|---|
| `kind` | Core entity kind | `kind.spell`, `kind.skill`, `kind.attack`, `kind.gear`, `kind.class`, `kind.race` |
| `action` | Ability function | `action.attack`, `action.heal`, `action.passive`, `action.interrupt` |
| `element` | Damage types and schools | `element.fire`, `element.acid`, `element.bludgeoning`, `element.force` |
| `archetype` | Class archetypes | `archetype.mage`, `archetype.fighter`, `archetype.rogue`, `archetype.cleric` |
| `favored` | Spell favored archetype | `favored.mage`, `favored.bard`, `favored.cleric`, `favored.druid` |
| `weapon` | Weapon type (typed on a weapon and its Skill) | `weapon.longsword`, `weapon.dagger`, `weapon.bow`, `weapon.rapier` |
| `weaponGroup` | Optional weapon group (typed, never derived) | `weaponGroup.edge`, `weaponGroup.bashing`, `weaponGroup.reach` |
| `weaponClass` | Category | `weaponClass.melee`, `weaponClass.ranged`, `weaponClass.unarmed` |
| `weaponProp` | Handling properties | `weaponProp.reach`, `weaponProp.thrown` |
| `skillGroup` | Skill disciplines | `skillGroup.combat`, `skillGroup.knowledge`, `skillGroup.survival`, `skillGroup.crafting` |
| `technique` | Combat technique target | `technique.pugilism`, `technique.wrestling`, `technique.headbutt` |
| `rule` | Special mechanics the engine enforces: the tag carries rows or flags, or a named engine rule reads it | `rule.no-damage-effects`, `rule.no-redirect`, `rule.requires-weapon`, `rule.aiming-offset` |
| `perk` | Descriptive perks the engine cannot run: a label with its text, no rows or flags; the GM adjudicates it | `perk.coin_interest`, `perk.no_fall_damage`, `perk.cog.fire_breath` |
| `creature` | What a creature is, on a race, mob, pet or buff; a row can test it on the roller or the target | `creature.beast`, `creature.dog`, `creature.elf`, `creature.undead` |
| `situation` | Why a roll is easier or harder: stock reasons, engine facts and GM-made situations | `situation.cover`, `situation.darkness`, `situation.higher_ground` |
| `id` | Unique item identity | `id.skill.pugilism`, `id.spell.fireball`, `id.class.dcccls0000000032` |
| `custom` | User/Homebrew tags | `custom.quantum-flux`, `custom.infernal-brand` |

The table lists the namespaces a content author meets first. The registry holds more: `delivery`, `shape`, `duration`, `target`, `contest`, `trigger`, `interrupt`, `condition`, `injury`, `usage`, `school`, `resource`, `stat`, `check`, `outcome`, `wield`, `ammo`, `mob`, `mark`, `heritage`, `material`, `crafting`, `trap`, `lock`, `vehicle`, `pet`, `space`, `upgrade`, `role`, `species`, `worship`, `access`, `sense` and others. The Tag Manager lists every registered one.

---

## 2a. Tag id changes since 8.0.0

Tag ids are stored data, so a world saved on 8.0.0 is converted when it loads (migration `rename-tag-ids`, map in `src/data/tag-rename-map.mjs`). It rewrites ids on items, actors, rows and queries. Two groups of change:

- **Descriptive `rule.*` tags moved.** The perk labels races and classes carry became `perk.*` (`rule.coin_interest` is now `perk.coin_interest`; `rule.cog.four_arms` is now `perk.cog.four_arms`; a `-` in the leaf became `_`). The labels skills and spells carry became `action.*`: `rule.mind-control` is `action.mind_control`, and `rule.summon`, `rule.barrier`, `rule.flight`, `rule.latch`, `rule.extra-attack`, `rule.disadvantage`, `rule.pet-skill` and `rule.taunt` are `action.summon`, `action.barrier` and so on. The `rule` namespace now holds only tags the engine reads.
- **Twins merged and case unified.** `shape.aura` is `delivery.aura`, `action.ignore_dr` is `action.armor_piercing`, `action.opposed` is `contest.opposed`. `rule.mounted_only` and `rule.extra_pet` are `rule.mounted-only` and `rule.extra-pet`; `resource.hp-bars` and `resource.temp-bars` are `resource.hp_bars` and `resource.temp_bars`. `kind.upgrade` is gone (it was never derived); `kind.space_upgrade` is the tag of a space upgrade.

A module that shipped content with an old id needs to move to the new one. Gates read rule flags, never tag ids, so a renamed tag keeps its rule.

## 2b. Creature types

A `creature.*` tag says what something is. Races, mobs, pets, and buffs that change what a creature is, carry them. The ids: `animal`, `dog`, `beast`, `feline`, `elf`, `fairy`, `dwarf`, `rat_kin`, `troll`, `undead`, `elemental`, `humanoid`, `orc`, `avian`, `goblin`, `reptile`, `ooze`, plus the sex tags (`creature.male`, `creature.female`, `creature.nonbinary`, `creature.sex_other`). A row tests one through the role prefix: `subject.creature.elf` is the target of a check, `attacker.creature.dog` is whoever hits the row's owner. A token's creature tags come from its race or mob, so a row that tests `subject.creature.elf` applies against an elf with no hand tick. `creature.animal` also gates animal skills: a crawler whose race lacks it cannot use `skillGroup.animal` skills. The example set Creature Feature shows the tags on mobs.

## 2c. Stock situation tags

Ten stock attack reasons are `situation.*` tags that carry their own rows and the `universal` rule flag, so they apply to everyone's rolls whether or not the roller carries the tag: `situation.in_melee_reach`, `cover`, `darkness`, `dim_light`, `severe_weather`, `shifting_ground`, `target_larger`, `target_smaller`, `unseen_attacker`, `unseen_target` (`situation.higher_ground` has the same kind of row). Each row is an ordinary Advantage or Disadvantage row conditioned on its own tag. The Attack Options window offers them; detectors (`registerSituationDetector`, `src/utils/attack/situation-detectors.mjs`) pre-tick the ones the scene shows (size gap, an unseen attacker or target, token distance, darkness and dim light from the scene) and mark them Suggested. The `unseen` flag says a bearer cannot be seen. A GM who does not want a stock reason removes its `universal` flag in the Tag Manager. `situation.in_combat` is true only for a roller in the running combat.

---

## 3. TagQuery Engine (`src/utils/tag/tag-query.mjs`)

The `matchesTagQuery(targetTags, query)` function supports three query forms:

1. **Exact String Match**:
   ```javascript
   matchesTagQuery(item.allTags, 'element.fire');
   ```

2. **Array Conjunction (All Required)**:
   ```javascript
   matchesTagQuery(item.allTags, ['kind.spell', 'element.fire']);
   ```

3. **Structured Boolean Query Object**:
   ```javascript
   matchesTagQuery(item.allTags, {
     all: ['kind.skill'],
     any: ['weaponClass.unarmed', 'weapon.dagger'],
     none: ['rule.no-damage-effects']
   });
   ```

### Reference Expansion (`expandTagReferences`)

The `expandTagReferences(tags)` helper maps referencing tags to their counterparts. For instance, `favored.mage` automatically references `archetype.mage`, enabling caster archetype comparisons without string manipulation.

---

## 4. Tag Index Service (`src/utils/tag/tag-index.mjs`)

The system initializes a global `TagIndex` singleton accessible via `game.cog.tags` and `game.sprinterRpg.tags`.

- **In-Memory Set Indexing**: Maps tag IDs to item UUIDs for instantaneous lookups.
- **Filtering by Source and Type**: `game.cog.tags.find('element.fire', { type: 'spell', source: 'world' })`. `source` is `'all'` (default), `'world'` or `'pack'`; `type` (or `types`) takes an item type or a list; `packs` limits it to named packs; `documents: true` resolves full documents (a promise).
- **Live Mutation Tracking**: Reactively updates the index via Foundry lifecycle hooks (`createItem`, `updateItem`, `deleteItem`) for world items; an item embedded in an actor is not indexed.

---

## 5. Structured Grants (`src/data/race-class-applier.mjs`)

Classes and Races define structured `system.grants` arrays. A row's `kind` is one of `stat`, `skill`, `spell`, `rank_bonus`, `rank_cap`, `rank_raise` or `skill_use`; `mode` is `fixed` (default), `choice` or `pool`:

```json
[
  { "kind": "stat", "stat": "str", "value": -2 },
  { "kind": "stat", "stat": "cha", "value": 5 },
  { "kind": "skill", "identifier": "lore", "rank": 2 },
  { "kind": "spell", "mode": "choice", "count": 1, "query": { "all": ["kind.spell", "element.fire"] }, "rank": 3 }
]
```

A skill or spell row names its document by `uuid` or `identifier`, or, in `choice` mode, by a `query` (or `options`, or a `category`). A `stat` row names one of `str`, `dex`, `con`, `int`, `cha`. `src/models/items/grant-validation.mjs` lists what each kind needs.

---

## 6. Favored Spell Mechanics

When an actor casts a spell (`actor.rollSpell(item)`):
1. Reads the spell's `favored.*` tags and the caster's archetype tags (`actor.getArchetypeTags()`: the `archetype.*` tags of its embedded class item and of its race item while that race is in force).
2. If the spell has `favored.*` tags, the caster has archetype tags, and none of them match, a **+1 MP penalty** is added to the Mana cost (the cast card shows "+1 non-favored").
3. A caster with no archetype tag (a crawler with no class yet, a pet) pays no penalty, and neither does a spell with no `favored.*` tag.

---

## 7. Tag Manager UI (`COGTagManager`)

Anyone can open the Tag Manager (window title "Tag Manager & Taxonomy") from the Items Directory sidebar via the **Tag Taxonomy** button, or in code via `window.cog.openTagManager()`. Only a GM can save or delete world custom tags and change what a tag carries.

Features:
- Filter tags by namespace tab (`kind`, `action`, `element`, `archetype`, etc.).
- Search tags by tag id or label.
- View live usage counts across world and compendium items (the Usage Count column).
- Register (the **Register Tag** button) and delete custom world tags persisted in world settings (`sprinter-rpg.customTags`).
- See which tags carry rows or flags the engine reads (a `[RULE]` badge), open them with **Rules**, and override them for this world; **Reset to default** removes the override.
- Open the Tag System guide journal with the **Tag Guide** button.

---

## 8. Item Sheet Binding & Weapon Attack Synthesis

### Item Sheet Tag Manager Binding
When opening `COGTagManager` from an item sheet (the **Tag Manager** button in the sheet's Tags section):
- The manager binds to `options.item`, displaying a "Managing Tags for" banner with the item's name.
- An interactive `Apply` checkbox column indicates tags currently assigned to `item.system.tags`.
- Checking or unchecking immediately updates the item document's tags via `item.update({'system.tags': [...]})`.
- The custom tag creation form includes an "Apply to <item name>" checkbox to immediately assign newly registered custom tags to the item.

### Weapon Attack Synthesis & Associated Skills
- A weapon Skill carries a `weapon.*` type tag (or `rule.requires-weapon`). `getSynthesizedAttacks()` never lists such a Skill as a standalone attack: it attacks only through an equipped weapon that uses it. Standalone attacks are for Skills with a no-hands tag (`weaponClass.unarmed`, `weaponClass.natural`) or no weapon type.
- A weapon lists its Skills in order (`system.associatedSkills`). `actor._resolveWeaponSkills()` offers the listed Skills, then owned Skills that share a `weapon.*` or `weaponGroup.*` tag but are not listed; the first listed Skill the attacker is trained in is the default, and the Attack Options window lets the attacker pick another. Passive Skills (Aiming) are never the weapon's Skill; their rule-tag rows apply on their own.
- `actor.getAttackDamageParts()` rolls the chosen Skill's Base Damage once, with the weapon's `baseDamage` replacing only the sub-fields it fills, grown by the Skill's rank breaks. The weapon's own `add` rows are bonus damage on top (they do not grow with Rank). Nothing on the weapon copies the Skill's dice. The in-game Tag System journal, page 3, works this through on the Weapon Workshop examples.



---

## 9. Mechanic Tags (aura, interrupt, free interrupt, trigger)

Aura, interrupt, free-interrupt and reactive-trigger behavior is decided only from an item's tag set (`item.allTags`). Item names, `notes`, `description` and the free-text `checkType` are never read for these decisions. The predicates live in `src/utils/tag/tag-mechanics.mjs` (`isAuraItem`, `isInterruptItem`, `isFreeInterruptItem`, `getInterruptTriggers`, `getFreeInterruptRankBreak`).

| Mechanic | Tag(s) | Meaning |
|---|---|---|
| Aura | `delivery.aura` | Token-following, caster-centred, toggled on and off, cleared on expiry. `delivery: 'aura'` derives it. |
| Interrupt-capable | `action.interrupt` | Listed by `getAvailableInterrupts` (costs 1 Action). Only spell, skill, gear and attack items are listed. |
| Free interrupt | `action.free_interrupt` | Costs 0 Actions. Implies interrupt-capable. |
| Interrupt trigger | `trigger.on_attack`, `trigger.on_damage`, `trigger.on_foe_leave_reach`, `trigger.on_foe_enter_reach`, `trigger.on_ally_attack`, `trigger.on_ally_hit`, `trigger.on_ally_check`, `trigger.before_ally_action`, `trigger.before_ally_check` | Picks when the interrupt is offered. An item may carry several; the first match in that order is its display trigger; no trigger tag means `any` ("Anytime"). Labels come from the tag registry. |
| Interrupt effect | `interrupt.redirect_attack`, `interrupt.intercept_hit`, `interrupt.not_vs_area` | Redirect moves the attack to the interrupter and re-checks the hit against the interrupter's Evade. Intercept makes the interrupter take the hit. `not_vs_area` hides the interrupt when the source attack is an area attack (`shape.aoe`). |
| No redirect | `rule.no-redirect` (on the attack) | No interrupt with a redirect or intercept effect is offered against this attack. |

### Interrupt offers on attack cards

Offers are chosen only by trigger tags (`INTERRUPT_TRIGGERS` in `src/utils/tag/tag-mechanics.mjs`, `collectInterruptOffers` in `src/utils/combat/interrupts.mjs`):

| Trigger | Offered to | Needs the attack to hit |
|---|---|---|
| `trigger.on_attack`, no trigger (`any`) | the attacked actor | no |
| `trigger.on_damage` | the attacked actor | yes |
| `trigger.on_ally_attack` | an ally of the attacked actor | no |
| `trigger.on_ally_hit` | an ally of the attacked actor | yes |
| `trigger.on_foe_leave_reach`, `trigger.on_foe_enter_reach` | offered when a foe's token moves out of or into reach, not on attack cards | n/a |
| `trigger.on_ally_check` | offered on an ally's d20 check card, not on attack cards | n/a |
| `trigger.before_ally_action` | offered on the assisting actor's own turn, not on attack cards | n/a |
| `trigger.before_ally_check` | offered in an ally's pre-roll dialog before a Skill Check outside combat (Help), not on attack or check cards | n/a |

Ally means a living combatant on the same side as the attacked actor, other than the attacker. Side comes from the single rule `isMobSide` in `src/utils/combat/combat-sides.mjs` (crawlers and pets are crawler side; mounts, vehicles and mercenaries follow token disposition and default to the crawler side; npcs are mob side). Each button is shown only to the interrupter's owners and the GM.

Ally offers are range limited by `system.interrupt.range` (feet, 0 = no limit) measured from `system.interrupt.rangeFrom` (`defender` or `attacker`). Skills and spells add `rankBreaks.rankN.interrupt.rangeBonus` once the rank break is reached. If a token cannot be found the distance is unknown and the interrupt is offered.

Built-in interrupts are tag data in `src/data/core-interrupts.mjs` (currently Evade only). Taunt, Catcher and Intervene are not built-ins; they are skills that must be acquired.

### Rank-gated tags

Skills and spells (and, through their free-form `rankBreaks`, attacks and gear) accept `system.rankBreaks.rankN.tags`. When the item's rank reaches a break (`rankBreaks.rankN.rank`, or 5/10/15/20 for the fixed slots), every tag in that break joins the item's derived tags. This is how "at Rank 10 this becomes a free interrupt" is expressed. Edit them on the item sheet in the rank break's "Tags from this Rank" field. Unknown tag ids are allowed.

Because the derivation depends on rank, a compendium entry (rank 0/1) does not show rank-gated tags in the Tag Index.

### Skill and spell roles

Skills and spells have no type or category fields. `checkType` derives `action.attack` (`attack`) and `action.passive` (`passive`); `system.healing.hasHealing` derives `action.heal`; a spell's interrupt role is its stored `action.interrupt` / `action.free_interrupt` tag. `spellRole(spell)` in `src/utils/tag/tag-mechanics.mjs` reads those tags (first match: attack, heal, free interrupt, interrupt, passive, else none).

A skill's weapon group and discipline are stored tags: `weaponGroup.*` (`edge`, `bashing`, `reach`, `ranged`, `hand_to_hand`, ...) and `skillGroup.*` (`combat`, `strike`, `defensive`, `utility`, `social`, `movement`, ...). `skillGroupLabel(skill)` picks the label to show: the first `weaponGroup.*` tag, else the first `skillGroup.*` tag other than combat and utility, else combat, else utility. A spell's descriptive school is a `school.*` tag, read only by the catalog, the cast card line and the Spell Manager search.

### Race heritage and size

A race's `system.heritage` is a `CONFIG.COG.heritages` id (`earth`, `alien`, `pet`; `ContentRegistry.registerHeritage` adds more). It derives a `heritage.<id>` tag that is never stored, so a class can `require` a heritage. Size is a lowercase `CONFIG.COG.sizes` id (`medium`) in every size field; the registry holds the order number, label, token size and Race Creator cost (`ContentRegistry.registerSize` adds more).

### Item usage

An item's `usage.*` tags (`usage.consumable`, `usage.reusable`, `usage.rechargeable`, `usage.restorable`) say how it is spent.

### Removed flags

`system.trigger`, `system.isInterrupt`, `system.isFreeInterrupt`, `system.isAura`, `system.area.isAura`, `techniqueConfig.isInterrupt` and `rankBreaks.*.isFreeInterrupt` are not schema fields and are no longer read. Use tags.
