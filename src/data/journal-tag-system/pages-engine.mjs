import { flagTableHtml } from './reference-tables.mjs';

export const ENGINE_PAGES = [
    {
      name: "7. Rule Breaking & Engine Principles",
      type: "text",
      title: { show: true, level: 1 },
      text: {
        format: 1,
        content: `
<div class="cog-journal-page">
  <h2>Rule Breaking & the Sprinter RPG Philosophy</h2>

  <div class="cog-journal-callout cog-journal-callout-alert">
    <h3>Rules will get broken. The show rewards the ones who do it with style.</h3>
    <p style="margin-bottom: 0;">
      Crawlers will find the loophole, stack the two abilities nobody thought to test together, and ruin the producers' afternoon. That is the show. The system keeps the numbers honest and leaves the ruling to the GM; it never stops the attempt.
    </p>
  </div>

  <h3>System Design Guidelines for GMs & Creators</h3>
  <ul>
    <li>
      <strong>No Artificial Hard Gates:</strong>
      If a player creates a custom Class with 100 stat points instead of the standard 30, the system calculates and honors the exact values without crashing or throwing blocking validation errors.
    </li>
    <li>
      <strong>Strict Sprinter RPG Math Only:</strong>
      Never use D&amp;D math <code>(stat - 10) / 2</code> or proficiency bonuses. The system always maps stat scores through its own stat modifier table (e.g., 10&ndash;19 &rarr; <code>+4</code>, 20&ndash;49 &rarr; <code>+5</code>, 50&ndash;99 &rarr; <code>+6</code>).
    </li>
    <li>
      <strong>No Negative Ability Modifiers:</strong>
      In Sprinter RPG, ability scores can never produce negative modifiers. Modifiers bottom out at <code>+0</code>.
    </li>
    <li>
      <strong>Evade DC:</strong>
      Evade is always calculated as <code>DEX Mod + Gear + Buffs</code>, and the target DC to hit a crawler is <code>10 + Foe DEX Mod + Floor Number</code>. It is never <code>10 + DEX Mod</code> as base armor class.
      <br><strong>Mobs:</strong> a mob does not roll Evade. Its difficulty is the stat block's base Evade difficulty (<code>10 + its DEX Mod</code> when the block leaves it blank) <code>+ Floor Number</code>, then shifted by 5 by the mob's own net Advantage on Evade: <code>+5</code> when it nets Advantage, <code>&minus;5</code> when it nets Disadvantage, <code>+0</code> when they cancel.
    </li>
    <li>
      <strong>Damage Bars:</strong>
      Crawlers have 10 separate damage bars of <code>CON Mod</code> HP each. Damage flows through bars sequentially, triggering bar break effects when exhausted.
    </li>
  </ul>

  <h3>Quick Reference API</h3>
  <table class="cog-journal-table">
    <tbody>
      <tr>
        <td><code>cog.openTagManager()</code></td>
        <td>Opens the interactive Tag Taxonomy and Management interface.</td>
      </tr>
      <tr>
        <td><code>cog.openTagGuide()</code></td>
        <td>Opens this in-game Tag System &amp; Content Creation Journal Entry.</td>
      </tr>
      <tr>
        <td><code>game.cog.tags.find('element.fire')</code></td>
        <td>Queries the in-memory TagIndex for all items matching a tag.</td>
      </tr>
    </tbody>
  </table>
</div>
`
      }
    },
    {
      name: "8. Modifier Rows, Scope & Conditions",
      type: "text",
      title: { show: true, level: 1 },
      text: {
        format: 1,
        content: `
<div class="cog-journal-page">
  <h2>Modifier Rows</h2>
  <p>
    Gear, buffs, debuffs, skills, spells, races, classes and rule tags carry <strong>modifier rows</strong>. A row does one thing (add damage, resist a type, grant a bonus) when its <strong>condition</strong> matches. Open any item sheet, press <strong>Add row</strong>, pick what it does, then set its condition in the pill editor. Each row shows a <em>Reads as &hellip;</em> line, and <strong>Preview against target</strong> shows which rows apply against your first targeted token without changing anything.
  </p>

  <h3>The Row Arrays</h3>
  <table class="cog-journal-table">
    <thead><tr><th>Array</th><th>What it changes</th><th>Roles</th></tr></thead>
    <tbody>
      <tr><td><code>damageModifiers</code></td><td>Outgoing damage</td><td>self, subject</td></tr>
      <tr><td><code>defenseModifiers</code></td><td>Incoming damage, Evade, reflection</td><td>self, attacker</td></tr>
      <tr><td><code>attackModifiers</code></td><td>Attack rolls only</td><td>self, subject</td></tr>
      <tr><td><code>checkModifiers</code></td><td>Every roll of a skill, attacks included</td><td>self, subject, attacker</td></tr>
      <tr><td><code>craftModifiers</code></td><td>Crafting limits and speed-ups: a skill's highest bonus level, hours, batch minutes</td><td>self</td></tr>
      <tr><td><code>vehicleModifiers</code></td><td>A vehicle's Move: feet added or a multiplier, from its upgrades and buffs and its driver's skill Ranks</td><td>self</td></tr>
      <tr><td><code>tradeModifiers</code></td><td>Trade perks: a percent off what is bought, a percent on what is sold, interest on held gold at each new floor</td><td>self</td></tr>
      <tr><td><code>reactions</code></td><td>How a Mob or NPC regards a crawler: an attitude, a targeting lean, Advantage or Disadvantage on social checks, a price, a note for the GM. Only the social-check row changes a roll</td><td>self, subject</td></tr>
      <tr><td><code>boxContents</code></td><td>The prizes in a loot box (not a modifier row): no condition or scale</td><td>self</td></tr>
      <tr><td><code>magicProperties</code></td><td>The properties of a generated magic item, read from a rolled table row (not a modifier row, not stored on items)</td><td>self</td></tr>
      <tr><td><code>requirements</code></td><td>What a race or class needs before a crawler takes it (not a modifier row): rows joined with AND; an unmet row asks a Rule Break</td><td>self</td></tr>
      <tr><td><code>generatorTriggers</code></td><td>When a mob generator spawns (not a modifier row): each round, on a death in reach, or by hand</td><td>self</td></tr>
      <tr><td><code>generatorDisarms</code></td><td>How a mob generator is shut off without damage (not a modifier row): a skill check like a trap's</td><td>self</td></tr>
      <tr><td><code>manaCostModifiers</code>, <code>recoveryModifiers</code></td><td>Spell MP cost, rest recovery</td><td>self</td></tr>
      <tr><td><code>popularityTriggers</code>, <code>aiFavorRatings</code>, <code>statSubstitutions</code></td><td>Popularity, AI Favor, using one stat for another</td><td>self, subject</td></tr>
      <tr><td><code>eventTriggers</code></td><td>What happens when an event does (a kill heals the killer or pays gold; a use gives the user a debuff)</td><td>self, subject</td></tr>
    </tbody>
  </table>
  <p>
    Optional fields on a row: <code>disabled</code> (kept but off), <code>minRank</code> (ignored below that Rank of the skill or spell), <code>maxRank</code> (a ceiling), <code>usesPer: 'floor'</code> (once per floor, offered as a toggle) and <code>option</code> (a kind's sub-choice, such as a Rank die that a Critical Hit does not double).
  </p>

  <h3>Scope: Whose Rolls a Row Touches</h3>
  <ul>
    <li>A row on a <strong>skill, spell, attack or weapon</strong> applies only when that item is the one being used. Set <em>Applies to: every roll of the owner</em> (<code>scope: 'owner'</code>) for a buff-style row that should ride on the owner's other attacks too.</li>
    <li>Armour, other gear, buffs, debuffs, races, classes and rule tags apply to <strong>every roll of their owner</strong>.</li>
    <li>To limit any row to one skill, spell or item, add its identity tag to the condition, e.g. <code>id.spell.fireball</code>.</li>
  </ul>

  <h3>Conditions and Roles</h3>
  <p>A condition has three lists: <code>all</code> (every tag present), <code>any</code> (at least one) and <code>none</code> (none present). An empty condition always matches. A tag's prefix says <em>whose</em> tag it is:</p>
  <table class="cog-journal-table">
    <thead><tr><th>Prefix</th><th>Whose tag</th><th>Example</th></tr></thead>
    <tbody>
      <tr><td>(none)</td><td>The action: the item used, its skill, and situations</td><td><code>weaponGroup.edge</code></td></tr>
      <tr><td><code>self.</code></td><td>The row's owner</td><td><code>self.condition.fatigued</code></td></tr>
      <tr><td><code>subject.</code></td><td>The target of a damage roll, attack or check</td><td><code>subject.creature.undead</code></td></tr>
      <tr><td><code>attacker.</code></td><td>Whoever is hitting you (defense rows)</td><td><code>attacker.mob.boss</code></td></tr>
    </tbody>
  </table>
  <p>
    What an actor <em>is</em> comes from its own tags (Tags tab on the actor sheet: owners edit <code>creature.*</code>, the GM edits the rest), its kind, and the items it carries. Not every item counts:
  </p>
  <ul>
    <li>Its <strong>race, class, deity, sponsor and skills</strong> always count.</li>
    <li><strong>Gear</strong> counts only while equipped.</li>
    <li><strong>Buffs</strong> count only while not suppressed.</li>
    <li><strong>Debuffs</strong> always count.</li>
    <li>Attacks, spells, loot and unequipped gear never add tags to the actor.</li>
    <li>How hurt it is adds <code>resource.health_N</code> tags (page 14), and a mob with a registered boss tier is a <code>mob.boss</code> (page 16).</li>
  </ul>

  <div class="cog-journal-callout cog-journal-callout-info">
    <strong>Situations.</strong> The engine sets <code>situation.in_combat</code>, <code>situation.disadvantaged</code>, <code>situation.critical_hit</code>, <code>situation.amazing_success</code>, <code>situation.damage_effect</code>, <code>situation.evade_major_fail</code> and <code>situation.evade_critical_fail</code> (a target's Evade failed by 10 or more, or was a Natural 1; damage and forced-movement rows only), <code>situation.specialty</code> (the item you make, or your target, carries the rolling skill's chosen specialty) <code>situation.same_size</code> and (on a defence row) <code>situation.intercepting</code>, a hit the holder caught for an ally, itself, and (on a heal row) <code>situation.single_target</code>, a heal that goes to one creature; rolls in a race, a chase or a skill challenge also carry <code>contest.race</code>, <code>contest.chase</code> or <code>contest.challenge</code>. Any other situation a row mentions (such as <code>situation.aiming</code>) appears as a toggle in the roll dialog. Press <strong>+ New situation</strong> in a condition editor to invent one for your table.
  </div>

  <h3>Once per Floor</h3>
  <p>
    A row set to <code>usesPer: 'floor'</code> can fire once per Floor. The roll dialog offers it as a toggle whose tag is <code>use.&lt;row key&gt;</code> (the <code>use</code> namespace, set only by the dialog, never carried by an item). Ticking it spends the row: the engine records the row's key in the actor's once-per-floor record, and the record clears when the Floor changes. Ticking a spent row asks for a Rule Break confirmation first; if you decline, the roll goes ahead without that row.
  </p>
</div>
`
      }
    },
    {
      name: "9. Per-Target Rows & Scalars",
      type: "text",
      title: { show: true, level: 1 },
      text: {
        format: 1,
        content: `
<div class="cog-journal-page">
  <h2>One Card, Many Targets</h2>
  <p>
    A damage row whose condition mentions a <code>subject.*</code> tag, a Critical Hit, an Amazing Success or <code>situation.same_size</code> is a <strong>per-target row</strong>. The roll keeps it aside on the damage card; when damage is applied, each target is judged on its own tags. One area attack can therefore hit every token differently. The card's <em>Per target</em> box lists those rows, and the breakdown names them for each target.
  </p>
  <ul>
    <li><strong>Areas:</strong> press <strong>Place Area</strong> on the card, then <strong>Apply</strong> with nothing targeted: every token inside the area is hit.</li>
    <li><strong>Critical Hits</strong> follow the apply button you press (crit or normal hit), not the original roll.</li>
    <li><strong>Ticked targets:</strong> with nothing targeted you may tick &ldquo;the target is undead&rdquo; in the roll dialog. When the card is later applied to a real token that already has a tag of the same family (e.g. another <code>creature.*</code> tag), the tick is dropped and the breakdown says so.</li>
  </ul>

  <h2>Scalars: &ldquo;This Much per Something&rdquo;</h2>
  <p>A row's number can scale with a count the engine works out:</p>
  <pre>
scaled = number &times; (base + per &times; n), kept between min and max
  </pre>
  <ul>
    <li><code>base</code> defaults to 0 for plain numbers and 1 for multipliers; <code>per</code> defaults to 1.</li>
    <li>Plain numbers round down; multipliers keep fractions and never drop below 0.</li>
    <li>Dice are never scaled. A scale on a row that has nothing to scale does nothing and shows a badge.</li>
  </ul>
  <table class="cog-journal-table">
    <thead><tr><th>Scalar</th><th>n is</th><th>Choices</th></tr></thead>
    <tbody>
      <tr><td><code>hpSlotsLost</code></td><td>Empty Health Bar slots</td><td>You, or the target (worked out per target)</td></tr>
      <tr><td><code>rank</code></td><td>A Rank</td><td>This item, the item used, the weapon skill, an owned item</td></tr>
      <tr><td><code>floor</code></td><td>The current Floor</td><td></td></tr>
      <tr><td><code>level</code></td><td>Your Level (per: 0.1 for "per 10 Levels")</td><td></td></tr>
      <tr><td><code>stat</code> / <code>statValue</code></td><td>Your modifier / score for a chosen stat</td><td></td></tr>
      <tr><td><code>paidDrStat</code></td><td>Your modifier or score for a chosen stat, as the world setting AI Favor Spent for DR says</td><td></td></tr>
      <tr><td><code>count</code></td><td>Creatures or items matching a tag query</td><td>Party, allies, enemies, owned items, targets hit at once (per target)</td></tr>
      <tr><td><code>move</code></td><td>Your Move in feet (per 0.1 = &ldquo;per 10 ft&rdquo;)</td><td></td></tr>
      <tr><td><code>size</code></td><td>Your size value (1 to 8), or the size of the mount you ride</td><td><code>self</code> (default), <code>mount</code></td></tr>
      <tr><td><code>moved</code></td><td>The feet your token, or your mount's, has moved since its movement history was cleared (per: 0.1 for "per 10 ft")</td><td><code>self</code> (default), <code>mount</code></td></tr>
      <tr><td><code>worshipTier</code></td><td>Your Tier of Devotion (1-3); 0 for a god you do not worship</td><td>The god of this gift, or the highest god you worship</td></tr>
    </tbody>
  </table>
  <div class="cog-journal-callout cog-journal-callout-alert">
    <strong>The party includes you.</strong> A <code>count</code> over the party counts every actor with the same Party field, the row's owner too. The query is written without a prefix: <code>creature.female</code>, not <code>subject.creature.female</code>.
  </div>
</div>
`
      }
    },
    {
      name: "10. Row Kinds, Moments & Rule Tags",
      type: "text",
      title: { show: true, level: 1 },
      text: {
        format: 1,
        get content() { return `
<div class="cog-journal-page">
  <h2>What a Row Can Do (Kinds)</h2>
  <p>
    Each kind is one thing a row does in play; the sentence beside it says what the kind's hint in the row editor says. Kinds are grouped by the array the row sits in (page 8).
  </p>

  <h3>Damage (<code>damageModifiers</code>)</h3>
  <table class="cog-journal-table">
    <thead><tr><th>Kind</th><th>In play</th></tr></thead>
    <tbody>
      <tr><td><code>add</code></td><td>Each matching hit deals more: dice, a flat amount, a stat, or a Rank die. A weapon's own <code>add</code> rows are its Bonus damage (page 3).</td></tr>
      <tr><td><code>multiply</code></td><td>Each matching hit's damage is multiplied, for one damage type or all of it; &times;0 is a real zero.</td></tr>
      <tr><td><code>suppress_stat</code></td><td>The matching hits add no stat bonus to their damage, for one damage type or all of it.</td></tr>
      <tr><td><code>retype</code></td><td>Every part of the damage the row matches takes the row's damage type, so Resistance and Vulnerability see it.</td></tr>
      <tr><td><code>forcedMove</code></td><td>A hit moves its target that many feet: the damage card says how far and which way (push away, pull toward, slide any way) and a Move button on the line moves the token. Two rows of one way: the farthest counts. A condition on <code>situation.evade_major_fail</code> or <code>situation.evade_critical_fail</code> limits the row to a target whose Evade failed by 10 or more, or was a Natural 1.</td></tr>
      <tr><td><code>healAdd</code></td><td>A heal of the holder's Skill or Spell restores that many more Health Bar slots; a condition on <code>situation.single_target</code> limits it to a heal that goes to one creature.</td></tr>
    </tbody>
  </table>

  <h3>Defense (<code>defenseModifiers</code>)</h3>
  <table class="cog-journal-table">
    <thead><tr><th>Kind</th><th>In play</th></tr></thead>
    <tbody>
      <tr><td><code>resistance</code></td><td>Each matching hit is halved, for one damage type or all of it.</td></tr>
      <tr><td><code>immunity</code></td><td>The holder takes no damage of the matching type, or of any type when none is named.</td></tr>
      <tr><td><code>vulnerability</code></td><td>The holder takes double damage from each matching hit (or the <code>multiplier</code> the row names), for one damage type or all of it.</td></tr>
      <tr><td><code>tempHp</code></td><td>The holder has extra Temp HP while the row's condition matches.</td></tr>
      <tr><td><code>reduction</code></td><td>Each matching hit is cut by a percentage, a flat amount, or both.</td></tr>
      <tr><td><code>dr</code></td><td>Damage Resist: each matching hit loses up to this much damage before it lands.</td></tr>
      <tr><td><code>evade</code></td><td>The holder's Evade is higher while the row's condition matches.</td></tr>
      <tr><td><code>suppress_dr</code></td><td>Damage Resist does not apply to the matching hits, for one damage type or all of it.</td></tr>
      <tr><td><code>effectImmunity</code></td><td>A Debuff, or a contested Skill or Spell, that the row's condition matches does not land on the holder.</td></tr>
      <tr><td><code>evadeOutcome</code></td><td>Sets what a successful Evade does against an area attack.</td></tr>
      <tr><td><code>attackerAdvantage</code></td><td>Whoever attacks the holder has Advantage (or Disadvantage) while the row's condition matches: a held or prone target.</td></tr>
      <tr><td><code>reflect</code></td><td>When one blow costs the holder at least this many Health Bar slots, the holder may make the attacker lose slots. A chance die makes it work only on a 1; Once per limits how often.</td></tr>
      <tr><td><code>paidDr</code></td><td>When the holder is hit, their player may spend AI Favor; each point buys the row's value in Damage Reduction against that one hit.</td></tr>
      <tr><td><code>retaliate</code></td><td>Every hit that lands and matches the row's condition lets the holder hit the attacker back for the row's dice plus its flat value. Once per limits how often.</td></tr>
      <tr><td><code>damageTaken</code></td><td>Each hit on the holder deals that much more damage, once per hit, added before Damage Reduction and Vulnerability; a row that scales by Floor adds the Floor number.</td></tr>
      <tr><td><code>forcedMoveResist</code></td><td>The holder is moved that many feet less by a push, pull or slide; a row that scales by Rank cuts one foot per Rank. Two rows: the largest counts.</td></tr>
      <tr><td><code>healthBarCount</code></td><td>Adds that many Health Bar slots to the ten (negative takes slots away, never below one); maximum Health is slots times Con Mod.</td></tr>
      <tr><td><code>topSlotAdd</code></td><td>The 100% Health Bar slot holds that many more HP; maximum Health rises by it, and the first that much damage taken at full health is part of that slot.</td></tr>
      <tr><td><code>healthBarAdd</code></td><td>Each Health Bar slot holds that many more HP for the hit being judged; maximum Health is not raised.</td></tr>
      <tr><td><code>spellBaseCap</code></td><td>A matching spell hit is taken only down to that spell's Rank 1 base (its die and Stat Mod); DR then applies.</td></tr>
      <tr><td><code>drScale</code></td><td>The Damage Resistance the holder has is multiplied by the row's factor (2 doubles it); two rows multiply together. DR bought for one hit is not multiplied.</td></tr>
      <tr><td><code>safeFall</code></td><td>From a fall of at least the row's feet (blank reads as 10), the fall card offers a Safe Fall button: pressed, the fall deals no damage and the holder does not land prone. A buff with an activation is Used by it.</td></tr>
      <tr><td><code>healthBarScale</code></td><td>Each Health Bar slot holds that many times its HP: damage reaching the bar is divided by it.</td></tr>
    </tbody>
  </table>

  <h3>Attack and check (<code>attackModifiers</code>, <code>checkModifiers</code>)</h3>
  <table class="cog-journal-table">
    <thead><tr><th>Kind</th><th>In play</th></tr></thead>
    <tbody>
      <tr><td><code>bonus</code></td><td>Each matching roll gets a flat value, dice or the stat's modifier added.</td></tr>
      <tr><td><code>advantage</code></td><td>Each matching roll gets one reason for Advantage or Disadvantage; reasons net out.</td></tr>
      <tr><td><code>assist</code></td><td>Changes the dice an assist skill (Call a Play, Intervene) rolls. Ordinary checks are never touched.</td></tr>
      <tr><td><code>reroll</code></td><td>After the check is rolled, its roller may roll it again and keep the new result. On an item, the item's cooldown gates each use.</td></tr>
      <tr><td><code>degreeShift</code></td><td>After the check is rolled, its roller may move the result's degree by Value steps; a Fail never shifts past Near Miss into a success. On an item, the item's cooldown gates each use.</td></tr>
      <tr><td><code>waive</code></td><td>The roll penalty the option names does not apply to the matching rolls.</td></tr>
      <tr><td><code>areaBonus</code></td><td>The holder's matching area attacks reach further: the option names what grows (Splash, radius, line length or width) and Value adds that many feet; an attack with no area shows the bonus as a line on its card. A Splash row with Advantage: a token standing in the placed Splash (not the core) Evades with Advantage.</td></tr>
      <tr><td><code>declare</code></td><td>Adds nothing to the roll. The roll window offers the situations its condition names, such as a maneuver (Double Tap).</td></tr>
    </tbody>
  </table>

  <h3>Mana cost, recovery, popularity, AI Favor, stat substitution</h3>
  <table class="cog-journal-table">
    <thead><tr><th>Array: kind</th><th>In play</th></tr></thead>
    <tbody>
      <tr><td><code>manaCostModifiers</code>: <code>add</code></td><td>A matching spell costs more (or less) Mana. Adds apply first, then multiplies, and the cost rounds up.</td></tr>
      <tr><td><code>manaCostModifiers</code>: <code>multiply</code></td><td>A matching spell's Mana cost is multiplied after the adds, and rounds up.</td></tr>
      <tr><td><code>recoveryModifiers</code></td><td>A matching rest restores more or less Mana or HP: the row multiplies the resource it names.</td></tr>
      <tr><td><code>popularityTriggers</code></td><td>The named event (a natural 20 or 1 on a roll, or a kill) awards or takes Popularity. A once-per limit asks for a Rule Break before the award.</td></tr>
      <tr><td><code>eventTriggers</code>: <code>heal</code></td><td>When the row's event happens (a kill), the holder heals the row's value (or its dice, rolled) in Health Bar slots; a Target other than Self Only heals the people it reaches instead. Once per and a limit cap it in a combat or a floor; past the cap a Rule Break is asked.</td></tr>
      <tr><td><code>eventTriggers</code>: <code>gold</code></td><td>When the row's event happens (a kill), the holder is paid the row's value in gold, under the same cap.</td></tr>
      <tr><td><code>eventTriggers</code>: <code>check</code></td><td>When the row's event happens (a kill), the holder is offered a roll of the skill the row names, with one button on a card, against the Unopposed Difficulty. An <code>amazing</code> Popularity row on <code>situation.after_kill</code> pays for an Amazing Success on it.</td></tr>
      <tr><td><code>eventTriggers</code>: <code>aiFavor</code></td><td>When the row's event happens (a kill, or each Level gained), the holder gains the row's value in AI Favor. A Level gained has no limit.</td></tr>
      <tr><td><code>eventTriggers</code>: <code>healFull</code></td><td>On the event <code>activate</code> (the Use of the activated buff the row is on), the holder's Health is restored to full; a holder who cannot be healed is asked first. The buff's activation cooldown is the limit.</td></tr>
      <tr><td><code>eventTriggers</code>: <code>use</code></td><td>When the row's event happens (a hit on the holder in a running combat, or Health Bars at or below the row's count), the holder uses the carried item the row names, as if they had used it by hand; the item's own range, cost and limits apply, and the Use is aimed at the holder or at whoever hit them.</td></tr>
      <tr><td><code>eventTriggers</code>: <code>die</code></td><td>When the row's event happens (the use of the skill that carries it), the holder is Dead at once, a crawler with no Dying. It is a self kill: nobody is credited with it, so no trophy, kill Popularity, kill trigger or kill rider follows.</td></tr>
      <tr><td><code>eventTriggers</code>: <code>manaFull</code></td><td>On the event <code>activate</code>, the holder's Mana is restored to its maximum.</td></tr>
      <tr><td><code>eventTriggers</code>: <code>debuff</code></td><td>When the row's event happens (a use of the skill, attack or spell that carries the row), the user gains the debuff the row names, with the usual immunity and repeat rules.</td></tr>
      <tr><td><code>eventTriggers</code>: <code>buff</code></td><td>When the row's event happens, the catalog buff the row names lands on the people its target reaches within its range, on the buff's own Duration, through the one buff landing rule. A recipient out of reach, of the wrong kind or immune is skipped and named on the trigger card; nothing is asked.</td></tr>
      <tr><td><code>aiFavorRatings</code></td><td>A matching weapon, weapon Skill or attack has this AI Favor rating. The highest matching rating applies; ratings do not stack.</td></tr>
      <tr><td><code>statSubstitutions</code></td><td>A roll uses another stat in place of its own, for the scope the row names. The matching row with the best modifier applies.</td></tr>
    </tbody>
  </table>

  <h3>Vehicle (<code>vehicleModifiers</code>)</h3>
  <table class="cog-journal-table">
    <thead><tr><th>Kind</th><th>In play</th></tr></thead>
    <tbody>
      <tr><td><code>moveAdd</code></td><td>The vehicle's Move gains this many feet. Rows add together, then the multipliers apply.</td></tr>
      <tr><td><code>moveSet</code></td><td>The creature has at least this Move in the mode named by the option (ground Move, swim, fly, burrow, climb or jump). A raised ground Move comes before the additions.</td></tr>
      <tr><td><code>moveMode</code></td><td>The creature has the mode named by the option (climb, swim, fly or burrow) at its own Move now, so a Move that is halved or raised carries over.</td></tr>
      <tr><td><code>moveMultiply</code></td><td>The vehicle's Move is multiplied after the additions (1.5 adds half again). Matching rows multiply.</td></tr>
    </tbody>
  </table>

  <h3>Trade (<code>tradeModifiers</code>)</h3>
  <table class="cog-journal-table">
    <thead><tr><th>Kind</th><th>In play</th></tr></thead>
    <tbody>
      <tr><td><code>discount</code></td><td>A whole percent off every line the holder buys from a merchant, added to the haggle and the GM's discount. A price stops at nothing.</td></tr>
      <tr><td><code>saleBonus</code></td><td>A whole percent on the gold from every line the holder sells to a merchant, added to the haggle and the GM's sale bonus.</td></tr>
      <tr><td><code>interest</code></td><td>A whole percent of the gold held, offered to the GM on a card when the floor goes up. The GM presses Pay for each crawler.</td></tr>
    </tbody>
  </table>

  <h3>Reactions (<code>reactions</code>)</h3>
  <table class="cog-journal-table">
    <thead><tr><th>Kind</th><th>In play</th></tr></thead>
    <tbody>
      <tr><td><code>attitude</code></td><td>Where the one reacting stands toward the other party, on the patron ladder from Opposed to Enthusiastic. It is shown to the GM and changes no roll.</td></tr>
      <tr><td><code>targeting</code></td><td>The one reacting is drawn to the other party (Enraged) or put off by it (Dissuaded). It is shown to the GM, who still picks the target.</td></tr>
      <tr><td><code>check</code></td><td>The other party's non-attack social Skill Checks against the one reacting roll with Advantage or Disadvantage, shown as a ticked line in the roll dialog; unticking a Disadvantage line is a Rule Break.</td></tr>
      <tr><td><code>price</code></td><td>A whole percent off what this merchant sells to the other party, pre-filled for the GM in the trade window.</td></tr>
      <tr><td><code>note</code></td><td>A line for the GM, named by the row's label.</td></tr>
    </tbody>
  </table>

  <h3>Craft (<code>craftModifiers</code>)</h3>
  <table class="cog-journal-table">
    <thead><tr><th>Kind</th><th>In play</th></tr></thead>
    <tbody>
      <tr><td><code>maxBonus</code></td><td>The highest bonus level this crafter can enchant at; above it the craft asks a Rule Break. The highest matching row wins; with none there is no limit.</td></tr>
      <tr><td><code>time</code></td><td>The hours a craft takes are multiplied (0.5 halves them). Matching rows multiply.</td></tr>
      <tr><td><code>batchTime</code></td><td>The minutes each extra unit adds to a batch are multiplied. Matching rows multiply.</td></tr>
      <tr><td><code>rebuild</code></td><td>A Repair check may rebuild a destroyed item without a Rule Break.</td></tr>
      <tr><td><code>tableTier</code></td><td>The crafting table's tier is multiplied for the matching checks; 0 means tables give no bonus.</td></tr>
      <tr><td><code>bonusValue</code></td><td>An enchantment writes numbers this much higher, with no extra Difficulty or time.</td></tr>
      <tr><td><code>materials</code></td><td>Every material line and the Misc. Junk a craft needs are multiplied, rounded up (0 asks for none). Matching rows multiply.</td></tr>
      <tr><td><code>batchAny</code></td><td>A blueprint that is not a batch recipe can be made in a batch.</td></tr>
      <tr><td><code>unlockRecipes</code></td><td>A blueprint locked behind a recipe tag can be crafted; an empty condition unlocks every recipe.</td></tr>
      <tr><td><code>salvage</code></td><td>A failed step returns more materials, each tier moving the result one step better. A Critical Failure still breaks the item.</td></tr>
      <tr><td><code>salvageCheck</code></td><td>After a failed craft the Skill carrying the row may be rolled Unopposed; it takes the row's minutes, and a Success keeps the row's share of each salvageable material, never less than Table 47 gave.</td></tr>
      <tr><td><code>craftReroll</code></td><td>After a crafting Failure or Near Miss the check may be rolled again with Advantage for the row's extra minutes, and the new roll stands.</td></tr>
    </tbody>
  </table>

  <h3>Box contents (<code>boxContents</code>)</h3>
  <table class="cog-journal-table">
    <thead><tr><th>Kind</th><th>In play</th></tr></thead>
    <tbody>
      <tr><td><code>item</code></td><td>Opening the box gives this item (gear, loot, a consumable or a skill potion).</td></tr>
      <tr><td><code>spell</code></td><td>Opening the box gives a Tome of this spell, read later to learn it at the listed Rank.</td></tr>
      <tr><td><code>gold</code></td><td>Opening the box adds gold: a whole number or a dice formula.</td></tr>
      <tr><td><code>table</code></td><td>Opening the box rolls the table and gives what it rolls, once or several times.</td></tr>
      <tr><td><code>magicItem</code></td><td>Opening the box generates a fresh magic item; a blank tier uses the box's own.</td></tr>
      <tr><td><code>choice</code></td><td>The opener picks one thing matching the tags: an item, a Tome of a spell, or a potion for a skill.</td></tr>
    </tbody>
  </table>

  <h3>Magic item properties (<code>magicProperties</code>)</h3>
  <table class="cog-journal-table">
    <thead><tr><th>Kind</th><th>In play</th></tr></thead>
    <tbody>
      <tr><td><code>stat</code></td><td>The item adds to one Stat, sized by the box tier.</td></tr>
      <tr><td><code>skill</code></td><td>The item adds Ranks to a skill the crawler owns, sized by the box tier.</td></tr>
      <tr><td><code>passiveSkill</code></td><td>The item grants a passive skill at the current floor's number.</td></tr>
      <tr><td><code>spell</code></td><td>The item grants a spell at a Rank sized by the box tier, with 2 hours of cooldown per Rank.</td></tr>
      <tr><td><code>dr</code></td><td>The item adds 1 Damage Reduction.</td></tr>
      <tr><td><code>resistance</code></td><td>The item gives Resistance to one of the listed damage types; with no list, the GM picks.</td></tr>
      <tr><td><code>buff</code></td><td>A benefit the GM decides, recorded on the item for the GM to finish.</td></tr>
      <tr><td><code>restore</code></td><td>A restoring effect the GM decides, recorded on the item for the GM to finish.</td></tr>
    </tbody>
  </table>

  <h3>Generator triggers (<code>generatorTriggers</code>)</h3>
  <table class="cog-journal-table">
    <thead><tr><th>Kind</th><th>In play</th></tr></thead>
    <tbody>
      <tr><td><code>round</code></td><td>The generator spawns at the end of a round (Step 5), from its start round on, every so many rounds.</td></tr>
      <tr><td><code>kill</code></td><td>The generator spawns the row's count for each death in reach whose creature matches the tags; its own spawn does not count unless the row says so.</td></tr>
      <tr><td><code>manual</code></td><td>The generator spawns when the GM presses Spawn now.</td></tr>
      <tr><td><code>enter</code></td><td>The generator spawns when a crawler walks into a Generator Link Region (role Trigger) that carries the generator's key.</td></tr>
    </tbody>
  </table>

  <h3>Generator disarms (<code>generatorDisarms</code>)</h3>
  <table class="cog-journal-table">
    <thead><tr><th>Kind</th><th>In play</th></tr></thead>
    <tbody>
      <tr><td><code>skill</code></td><td>Crawlers disarm the generator as they would a trap: successful checks with a matching skill, against the Difficulty.</td></tr>
      <tr><td><code>switch</code></td><td>A crawler in reach of a Generator Link Region (role Switch) with the generator's key throws it and the generator is off.</td></tr>
    </tbody>
  </table>

  <h3>Requirements (<code>requirements</code>)</h3>
  <table class="cog-journal-table">
    <thead><tr><th>Kind</th><th>In play</th></tr></thead>
    <tbody>
      <tr><td><code>stat</code></td><td>A Stat must be at least this high; only the unenhanced score counts.</td></tr>
      <tr><td><code>skillRank</code></td><td>A Skill must be at this Rank or higher: a named Skill, one of a list, or any Skill matching tags.</td></tr>
      <tr><td><code>popularity</code></td><td>The crawler's Popularity must be at least this.</td></tr>
      <tr><td><code>floor</code></td><td>The crawler must be on at least this Floor.</td></tr>
      <tr><td><code>race</code></td><td>The crawler must already have this Race, one of a list, or a Race matching tags.</td></tr>
      <tr><td><code>class</code></td><td>The crawler must already have this Class, one of a list, or a Class matching tags.</td></tr>
      <tr><td><code>achievement</code></td><td>The crawler must own this achievement, or one of a list.</td></tr>
      <tr><td><code>tags</code></td><td>The crawler's tags, with this race or class applied, must match: needs all, needs one of, cannot have.</td></tr>
      <tr><td><code>note</code></td><td>A condition the system cannot judge. It shows as GM decides and is never unmet.</td></tr>
      <tr><td><code>worship</code></td><td>The crawler must worship a deity: a named one, one of a list, one matching tags, or any, at a minimum tier.</td></tr>
      <tr><td><code>noWorship</code></td><td>The crawler must worship no deity.</td></tr>
      <tr><td><code>patron</code></td><td>The crawler must have this patron, a patron item or a god: named, one of a list, matching tags, or any.</td></tr>
      <tr><td><code>hasAction</code></td><td>The crawler must have an action matching a tag query: a Skill or Spell at Rank 1 or more, an attack item or gear (a gear's equip limit).</td></tr>
    </tbody>
  </table>
  <p>
    An unmet requirement asks a Rule Break; it never blocks.
  </p>
  <p>
    Unconditional resistance, immunity and DR rows, and every temp HP and Evade row, are folded into the sheet's derived numbers. Conditional defense rows are checked on each hit.
  </p>

  <h2>Moments: When Rows Are Read</h2>
  <p>
    Rows are read at the moments the engine already has: checks, to-hit, damage, defense, advancement, mana cost, recovery, popularity and derived stats, plus apply time (per target). Assists offered after an ally's check, a called bonus before an ally acts, the Evade result on an area card, Amazing Success effects and Playing to the Cameras are built-in moments too. A brand-new moment (&ldquo;at the start of my turn&rdquo;) needs a module or system code.
  </p>

  <h2>Rule Tags and Flags</h2>
  <p>
    A tag can carry <strong>rows</strong> and <strong>flags</strong>. Its rows act as rows on whatever carries the tag; its flags are yes/no switches the engine checks. Because the engine reads flags, never tag names, you can rename or replace a rule tag and keep its rule. The flags registered right now:
  </p>
${flagTableHtml()}
  <ul>
    <li>Open the Tag Manager and press <strong>Rules</strong> on a tag to see its rows and flags.</li>
    <li>The GM may edit them for this world; <strong>Reset to default</strong> removes the change.</li>
    <li>Order of precedence: built-in &lt; module &lt; world custom tag &lt; the GM's override.</li>
  </ul>
</div>
`; }
      }
    },
    {
      name: "11. Worked Example: One Cone, Three Targets",
      type: "text",
      title: { show: true, level: 1 },
      text: {
        format: 1,
        content: `
<div class="cog-journal-page">
  <h2>Worked Example: &ldquo;Wide Swing&rdquo;</h2>
  <p>
    A cone attack that does half damage to female targets and 10% more per female party member to male targets. Two rows, no code.
  </p>
  <ol>
    <li>Make three crawlers with the same Party field: the attacker and two allies. On each ally's Tags tab add <code>creature.female</code>.</li>
    <li>Make three mobs: one <code>creature.female</code>, one <code>creature.male</code>, one with neither. Put them in front of the attacker's token.</li>
    <li>On the attacker make a skill &ldquo;Wide Swing&rdquo; with a fixed 10 damage and a cone area, and a plain attack with the same damage.</li>
    <li>On Wide Swing press <strong>Add row</strong> (damage) twice:
      <ul>
        <li><strong>Multiply &times;0.5</strong>; condition: Target (subject) has <code>creature.female</code>.</li>
        <li><strong>Multiply</strong>, scale source <strong>Count</strong>, scope Party, where <code>creature.female</code>, per 0.1, base 1; condition: Target (subject) has <code>creature.male</code>.</li>
      </ul>
    </li>
    <li>Use Wide Swing, press <strong>Place Area</strong>, aim the cone over all three mobs. With nothing targeted, press <strong>Apply</strong>.</li>
  </ol>
  <div class="cog-journal-card">
    <h4>Result (before the mobs' DR):</h4>
    <ul>
      <li>Female mob: <strong>5</strong> (&times;0.5)</li>
      <li>Male mob: <strong>12</strong> (two female party members: &times;1.2)</li>
      <li>Untagged mob: <strong>10</strong></li>
    </ul>
    <p style="margin-bottom: 0; font-size: 13px;">
      The plain attack through the same cone does 10 to all three: Wide Swing's rows apply only to Wide Swing. If the attacker were also tagged <code>creature.female</code>, the party count would be 3 and the male mob would take 13.
    </p>
  </div>
  <p>The same two rows written as data:</p>
  <pre>
damageModifiers: [
  { mode: 'multiply', multiplier: 0.5,
    condition: { all: ['subject.creature.female'] } },
  { mode: 'multiply',
    scaleBy: { source: 'count', scope: 'party',
               where: { all: ['creature.female'] }, per: 0.1, base: 1 },
    condition: { all: ['subject.creature.male'] } }
]
  </pre>
</div>
`
      }
    }
];
