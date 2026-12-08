import { tagQueryField } from './tag-fields.mjs';
import { damageModifiersField, asTriggersField, defenseModifiersField, rollModifiersField } from './modifier-fields.mjs';
import { grantsField } from './grant-fields.mjs';
import { requirementsField } from './requirement-fields.mjs';

/**
 * One prize row of a loot box (`system.box.contents[]`, 7.3a). `kind` is a `CONFIG.COG.rowKinds.boxContents` id (item, spell,
 * gold, table, magicItem, or a module's); a kind reads only the fields it lists, so the rest stay at their defaults.
 * `name` and `img` are display snapshots taken at drop time and never resolved. The tier is a `CONFIG.COG.lootBoxTiers`
 * id, sanitized on read, so there is no closed `choices` list.
 * @param {object} fields foundry.data.fields
 */
function lootBoxRowField(fields) {
  return new fields.SchemaField({
    kind: new fields.StringField({ initial: 'item' }),
    uuid: new fields.StringField({ initial: '' }),
    identifier: new fields.StringField({ initial: '' }),
    itemType: new fields.StringField({ initial: '' }),
    name: new fields.StringField({ initial: '' }),
    img: new fields.StringField({ initial: '' }),
    quantity: new fields.NumberField({ integer: true, min: 1, initial: 1 }),
    // gold: '25' or '2d6*10'; table: '' = the table's own formula
    formula: new fields.StringField({ initial: '' }),
    // table: flags.sprinter-rpg.tableKey, looked up before the uuid
    tableKey: new fields.StringField({ initial: '' }),
    // spell: the Rank taught (null = 1)
    rank: new fields.NumberField({ integer: true, min: 1, nullable: true, initial: null }),
    // magicItem: a CONFIG.COG.lootGenerators id ('' = the tier's)
    generator: new fields.StringField({ initial: '' }),
    // magicItem: a lootBoxTiers id ('' = the box's own tier)
    tier: new fields.StringField({ initial: '' }),
    // choice: the tag query the opener picks from (7.3i), as `startingItems[].query`
    query: tagQueryField(fields),
    // table: what each rolled row becomes ('' = its narrative and options | 'skillPotion' | 'item')
    as: new fields.StringField({ initial: '' }),
    // table: a dice formula for how many times to roll ('' = `quantity`)
    times: new fields.StringField({ initial: '' }),
    // any kind: the row counts only for a party of at least / at most this many crawlers; 0 = no bound
    partyMin: new fields.NumberField({ integer: true, min: 0, initial: 0 }),
    partyMax: new fields.NumberField({ integer: true, min: 0, initial: 0 }),
    label: new fields.StringField({ initial: '' })
  });
}

/**
 * The prize fields of one loot box: a loot item's `system.box` and a crawler's `system.lootBoxes[]` entry share this one
 * definition. The tier is a `CONFIG.COG.lootBoxTiers` id, sanitized on read, so there is no closed `choices` list.
 * @param {object} fields foundry.data.fields
 */
export function lootBoxSchemaFields(fields) {
  return {
    tier: new fields.StringField({ initial: 'bronze' }),
    // A `lootbox.<slug>` tag id ('' = a plain box of its tier); named in the entry, kept apart when stacking
    kind: new fields.StringField({ initial: '' }),
    contents: new fields.ArrayField(lootBoxRowField(fields), { initial: () => [] }),
    // What an unfilled box does: '' = the tier's default contents; 'keep' = not spent, the GM is warned
    whenEmpty: new fields.StringField({ initial: '' })
  };
}

/**
 * One unopened box stack a crawler holds (`system.lootBoxes[]`). `id` is the stable key (a random id, or the id of the
 * box item it replaced); `template` is the uuid of the template it was copied from ('' for a generic box); `quantity` is
 * the units left in the stack.
 * @param {object} fields foundry.data.fields
 * @param {string} defaultImg the tile icon of a box that names none
 */
export function lootBoxEntryField(fields, defaultImg) {
  return new fields.SchemaField({
    id: new fields.StringField({ required: true, blank: false }),
    name: new fields.StringField({ initial: '' }),
    img: new fields.StringField({ initial: defaultImg }),
    identifier: new fields.StringField({ initial: '' }),
    template: new fields.StringField({ initial: '' }),
    ...lootBoxSchemaFields(fields),
    quantity: new fields.NumberField({ integer: true, min: 1, initial: 1 }),
    // The template's description (rich text, a stored copy of the box item's `system.description`); read by the GM only
    description: new fields.HTMLField({ initial: '' }),
    awardedBy: new fields.StringField({ initial: '' })
  });
}

/**
 * One material line of a blueprint or an enchantment step (3.15). `identifier` or `query` selects the loot; the loot's
 * own `material.unsalvageable` tag also makes a line unsalvageable.
 * @param {object} fields foundry.data.fields
 */
function craftMaterialsField(fields) {
  return new fields.ArrayField(new fields.SchemaField({
    label: new fields.StringField({ initial: '' }),
    identifier: new fields.StringField({ initial: '' }),
    query: tagQueryField(fields, { nullable: true, initial: null }),
    quantity: new fields.NumberField({ integer: true, min: 1, initial: 1 }),
    salvageable: new fields.BooleanField({ initial: true })
  }), { initial: () => [] });
}

/**
 * What one enchantment adds before it is applied: existing row shapes under `rows`. `category` is a
 * `CONFIG.COG.enchantmentCategories` id (no `choices`: a module may register more); `property` '' means derived from the rows.
 * @param {object} fields foundry.data.fields
 */
export function enchantmentTemplateField(fields) {
  return new fields.SchemaField({
    id: new fields.StringField({ initial: '' }),
    label: new fields.StringField({ initial: '' }),
    property: new fields.StringField({ initial: '' }),
    category: new fields.StringField({ initial: 'other', blank: false }),
    bonusLevel: new fields.NumberField({ integer: true, min: 0, initial: 1 }),
    skills: tagQueryField(fields, { nullable: true, initial: null }),
    tables: tagQueryField(fields, { nullable: true, initial: null }),
    // The crafter's Skill Rank and table tier this step needs (0 = none). Short of either, Craft asks a Rule Break.
    minSkillRank: new fields.NumberField({ integer: true, min: 0, nullable: false, initial: 0 }),
    minTableTier: new fields.NumberField({ integer: true, min: 0, nullable: false, initial: 0 }),
    materials: craftMaterialsField(fields),
    rows: new fields.SchemaField({
      grants: grantsField(fields),
      damageModifiers: damageModifiersField(fields),
      defenseModifiers: defenseModifiersField(fields),
      attackModifiers: rollModifiersField(fields),
      checkModifiers: rollModifiersField(fields),
      asTriggers: asTriggersField(fields)
    })
  });
}

/**
 * The crafting recipe of a blueprint loot item (`system.blueprint`), and of every recipe in a recipe book: one definition.
 * @param {object} fields foundry.data.fields
 */
export function blueprintSchemaField(fields) {
  return new fields.SchemaField({
  // Engine flow, like rowScopeField: 'enchant' adds enchantments to a target, 'item' makes the output item
  mode: new fields.StringField({ initial: 'enchant', choices: ['enchant', 'item'] }),
  // item mode: the template item (dropped onto the sheet)
  output: new fields.SchemaField({
    uuid: new fields.StringField({ initial: '' }),
    identifier: new fields.StringField({ initial: '' }),
    name: new fields.StringField({ initial: '' })
  }),
  // Units made by one success
  quantity: new fields.NumberField({ integer: true, min: 1, initial: 1 }),
  batchable: new fields.BooleanField({ initial: false }),
  // The steps sum into one check
  oneRoll: new fields.BooleanField({ initial: false }),
  // enchant mode: the items it may go on (empty = any gear)
  target: tagQueryField(fields),
  // item mode: a size id gives a mundane base step; '' = none
  size: new fields.StringField({ initial: '' }),
  // Mundane step Difficulty override
  dc: new fields.NumberField({ integer: true, min: 0, nullable: true, initial: null }),
  // Misc. Junk beyond the size cost
  junk: new fields.NumberField({ integer: true, min: 0, initial: 0 }),
  skills: tagQueryField(fields),
  // `all`: each type is needed and the lowest tier applies; `any`: the best one
  tables: tagQueryField(fields),
  // The crafter's Skill Rank and table tier this blueprint needs (0 = none). Short of either, Craft asks a Rule Break.
  minSkillRank: new fields.NumberField({ integer: true, min: 0, nullable: false, initial: 0 }),
  minTableTier: new fields.NumberField({ integer: true, min: 0, nullable: false, initial: 0 }),
  // The base step's materials
  materials: craftMaterialsField(fields),
  enchantments: new fields.ArrayField(enchantmentTemplateField(fields), { initial: () => [] })
});
}

/**
 * One recipe of a recipe book (`system.book.recipes[]`): what a blueprint item means (name, picture, identifier, tags,
 * description and the blueprint), without the rest of a loot item. A blank `id` is allowed so a macro or an import never
 * invalidates the whole book; the compiler and every write fill it.
 * @param {object} fields foundry.data.fields
 */
function recipeEntryField(fields) {
  return new fields.SchemaField({
    id: new fields.StringField({ initial: '' }),
    name: new fields.StringField({ initial: '' }),
    img: new fields.StringField({ initial: '' }),
    identifier: new fields.StringField({ initial: '' }),
    tags: new fields.ArrayField(new fields.StringField(), { initial: () => [] }),
    description: new fields.HTMLField({ initial: '' }),
    blueprint: blueprintSchemaField(fields),
    visibility: new fields.SchemaField({
      hidden: new fields.BooleanField({ initial: false }),
      requires: requirementsField(fields),
      seenBy: new fields.ArrayField(new fields.StringField(), { initial: () => [] })
    })
  });
}

/**
 * The fields of a recipe book (a loot item's `system.book`). `discipline` is a `crafting.table.<type>` tag id, or '' for a
 * mixed book; it is the default table query of a new recipe.
 * @param {object} fields foundry.data.fields
 */
export function recipeBookSchemaFields(fields) {
  return {
    discipline: new fields.StringField({ initial: '' }),
    recipes: new fields.ArrayField(recipeEntryField(fields), { initial: () => [] })
  };
}

/**
 * What a gear or loot item has been enchanted with. The rows each entry wrote carry `enchantment: <id>`. `method` is
 * descriptive (craft, outcome, floor-sim, loot-box, gm), except `coat` (`COAT_METHOD`), which the enchantment count and Copy
 * as blueprint skip; an `expiresAt` set means the entry ends on the dungeon clock.
 * @param {object} fields foundry.data.fields
 */
export function enchantmentLedgerField(fields) {
  return new fields.ArrayField(new fields.SchemaField({
    id: new fields.StringField({ initial: '' }),
    label: new fields.StringField({ initial: '' }),
    property: new fields.StringField({ initial: '' }),
    category: new fields.StringField({ initial: 'other', blank: false }),
    bonusLevel: new fields.NumberField({ integer: true, min: 0, initial: 1 }),
    method: new fields.StringField({ initial: 'craft' }),
    // the world time this entry ends (the dungeon clock sweeps it); null means permanent
    expiresAt: new fields.NumberField({ nullable: true, initial: null }),
    ruleBreak: new fields.BooleanField({ initial: false }),
    tags: new fields.ArrayField(new fields.StringField(), { initial: () => [] }),
    // 7.3 D15: a generated magic item's property the GM is still to finish (recorded with the table row's words, no rows)
    pending: new fields.BooleanField({ initial: false }),
    // The name the item had just before this enchantment renamed it; '' = this entry did not rename (the compendium sync keeps a renamed item's name)
    renamedFrom: new fields.StringField({ initial: '' })
  }), { initial: () => [] });
}
