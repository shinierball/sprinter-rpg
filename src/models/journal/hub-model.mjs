/**
 * src/models/journal/hub-model.mjs
 * JournalEntryPage subtype `hub` (10.78 D1, 6.2): one neighborhood or one quest, read and run by the Neighborhoods &
 * Quests window. Only what code reads lives here (kind, key, lists, play state); prose is ordinary text pages beside it.
 * The paragraph-bearing fields are `HTMLField`s (Question 5512 b): `summary`, `pitch` (Question 5550 b), a quarter's or stage's `note`, a clue's `text` and
 * an NPC's or boss's `note`; every other field is plain text. `system.json` lists only `summary` and `pitch` in `htmlFields`: a field
 * inside a list has no document path to name. No field has `choices`: an id the lists do not
 * know is kept and shown as unknown (Principle 4). The whole schema ships at once so no later step changes a shape.
 */
const BaseType = globalThis.foundry?.abstract?.TypeDataModel ?? class {};

/** A String that is blank by default. */
const text = (fields, options = {}) => new fields.StringField({ blank: true, initial: '', ...options });
/** A paragraph field: rich text, stored as HTML (Question 5512 b). */
const html = (fields) => new fields.HTMLField({ initial: '' });
/** A row array: `rowFields` gives the row's own fields, every row has an `id`. */
const rows = (fields, rowFields) => new fields.ArrayField(new fields.SchemaField({ id: text(fields), ...rowFields }), { initial: () => [] });
/** `{ check, difficulty }`: a suggested Skill or Stat id and a Difficulty the GM may leave empty. */
const checkField = (fields) => new fields.SchemaField({
  check: text(fields),
  difficulty: new fields.NumberField({ nullable: true, initial: null })
});
/** A quarter or a stage: the same row shape in both lists. */
const divisionRows = (fields) => rows(fields, { name: text(fields), note: html(fields), done: new fields.BooleanField({ initial: false }) });
/** The two reference fields every referring row carries (D16): a `quarters[]` row id and a `stages[]` row id. */
const refFields = (fields) => ({ quarter: text(fields), stage: text(fields) });

export class HubPageModel extends BaseType {
  /** @override */
  static defineSchema() {
    const fields = globalThis.foundry.data.fields;
    const tagList = () => new fields.ArrayField(new fields.StringField(), { initial: () => [] });
    return {
      kind: text(fields, { initial: 'neighborhood' }),
      key: text(fields),
      floor: new fields.NumberField({ integer: true, min: 1, initial: 1 }),
      theme: text(fields),
      summary: html(fields),
      pitch: html(fields),
      tags: tagList(),
      vocabulary: tagList(),
      quarters: divisionRows(fields),
      stages: divisionRows(fields),
      scenes: rows(fields, { uuid: text(fields), name: text(fields), note: text(fields), ...refFields(fields) }),
      mobs: new fields.SchemaField({
        query: new fields.SchemaField({ all: tagList(), any: tagList(), none: tagList() }),
        rows: rows(fields, { uuid: text(fields), approach: text(fields), sway: checkField(fields) })
      }),
      npcs: rows(fields, {
        uuid: text(fields), name: text(fields), wants: text(fields), offers: text(fields), note: html(fields), ...refFields(fields),
        help: checkField(fields),
        boon: new fields.SchemaField({ buff: text(fields) }),
        status: text(fields, { initial: 'unmet' })
      }),
      bosses: rows(fields, {
        uuid: text(fields), name: text(fields), note: html(fields), ...refFields(fields), wants: text(fields),
        defeated: new fields.BooleanField({ initial: false }),
        clues: rows(fields, { text: html(fields) })
      }),
      items: rows(fields, { uuid: text(fields), name: text(fields), note: text(fields), ...refFields(fields), role: text(fields, { initial: 'found' }) }),
      traps: rows(fields, { uuid: text(fields), name: text(fields), note: text(fields), ...refFields(fields) }),
      grind: new fields.SchemaField({ table: text(fields) }),
      scenarios: rows(fields, {
        name: text(fields), text: text(fields), ...refFields(fields), scene: text(fields), band: text(fields),
        boss: new fields.BooleanField({ initial: false }),
        startCombat: new fields.BooleanField({ initial: false }),
        hidden: new fields.BooleanField({ initial: false }),
        side: text(fields, { initial: 'hostile' }),
        groups: rows(fields, {
          uuid: text(fields),
          roster: new fields.BooleanField({ initial: false }),
          count: text(fields), band: text(fields), side: text(fields), zone: text(fields),
          entry: text(fields), fixed: new fields.BooleanField({ initial: false })
        })
      }),
      quest: new fields.SchemaField({
        scope: text(fields), goal: text(fields), reward: text(fields), status: text(fields, { initial: 'unannounced' })
      }),
      handout: text(fields)
    };
  }
}
