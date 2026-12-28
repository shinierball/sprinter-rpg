/**
 * The Generator stage: the mob becomes a generator that spawns other mobs, can be shut off without
 * damage and explodes when destroyed. It edits the draft's `spec.generator` block (what it makes and where, `spawnMode`, the caps,
 * the trigger and disarm rows) and the two skills of "Explodes when destroyed" (Self Destruct at a grade, and the Contingency that
 * uses it). Each row shows the fields its kind reads; a kill trigger's and a skill disarm's tag query is refined on the mob sheet.
 */
import { GENERATOR_KILL_SCOPES, GENERATOR_ON_DISARM, GENERATOR_PRODUCE_MODES, GENERATOR_SPAWN_MODES } from '../../../data/rules/generator-rules.mjs';
import { SOUL_CRYSTAL_GRADE_FACES } from '../../../data/rules/self-destruct-rules.mjs';
import { GENERATOR_ROW_LISTS, SELF_DESTRUCT_GRADES } from '../../../data/mob-creator/generator-spec.mjs';
import { getRowKind, listRowKinds } from '../../../utils/row-kinds.mjs';
import { SKILL_MAX_RANK } from '../../../utils/skill/rank-limits.mjs';
import { readControl } from '../../crawler-creator/stage-context.mjs';
import { tr } from '../words.mjs';

const WORDS = 'COG.MobCreator.Generator';

/** The inputs a row field gets: its kind of control and bounds. Fields a kind lists that are not here (a tag query) are not edited in the creator. */
const ROW_FIELD_CONTROLS = Object.freeze({
  triggers: Object.freeze({
    count: { input: 'number', min: 0 },
    every: { input: 'number', min: 1 },
    startRound: { input: 'number', min: 1 },
    scope: { input: 'select', choices: GENERATOR_KILL_SCOPES },
    range: { input: 'number', min: 0 },
    includeOwn: { input: 'checkbox' }
  }),
  disarms: Object.freeze({
    checks: { input: 'number', min: 1 },
    dc: { input: 'number', min: 0, optional: true }
  })
});

const options = (ids, selected, label) => ids.map((id) => ({ value: id, label: label(id), selected: id === selected }));

/** The index and list of the row card a control sits in (`data-generator-row` with `data-list` and `data-index`). */
const rowOf = (target) => {
  const card = target?.closest?.('[data-generator-row]');
  return { list: card?.dataset?.list, index: Number(card?.dataset?.index) };
};

/** The view of one row: its kind select and the inputs its kind reads. */
function rowView(list, row, index) {
  const { array } = GENERATOR_ROW_LISTS[list];
  const def = getRowKind(array, row.kind);
  const controls = ROW_FIELD_CONTROLS[list];
  const fields = (def?.fields ?? []).filter((field) => Object.hasOwn(controls, field)).map((field) => {
    const control = controls[field];
    return {
      path: field,
      label: tr(`${WORDS}.Field.${field}`),
      isNumber: control.input === 'number',
      isSelect: control.input === 'select',
      isCheckbox: control.input === 'checkbox',
      min: control.min ?? '',
      value: row[field] ?? '',
      placeholder: control.optional ? tr(`${WORDS}.Field.${field}Auto`) : '',
      checked: row[field] === true,
      options: control.input === 'select' ? options(control.choices, row[field], (id) => tr(`${WORDS}.Scope.${id}`)) : []
    };
  });
  return {
    list,
    index,
    kindOptions: listRowKinds(array).map((kind) => ({ value: kind.id, label: tr(kind.label), selected: kind.id === row.kind })),
    hint: def?.hint ? tr(def.hint) : '',
    fields,
    // A skill disarm's tag query is shown as the skills it reads; the kinds without one show nothing
    readsQuery: Boolean(def?.fields?.includes('query'))
  };
}

/** One list of the stage: its title, its Add buttons (one per registered kind) and its rows. */
function listView(draft, list) {
  const { array } = GENERATOR_ROW_LISTS[list];
  const rows = draft.spec.generator[list];
  return {
    id: list,
    title: tr(`${WORDS}.List.${list}`),
    hint: tr(`${WORDS}.List.${list}Hint`),
    empty: tr(`${WORDS}.List.${list}Empty`),
    addButtons: listRowKinds(array).map((kind) => ({ kind: kind.id, label: tr(`${WORDS}.List.Add`, { kind: tr(kind.label) }) })),
    rows: rows.map((row, index) => rowView(list, row, index))
  };
}

/**
 * The explosion's readout: what Self Destruct will be on this mob (Table 75's `F d<n> + F` at the Floor the mob is designed for,
 * or at the chosen own Rank).
 */
function explosionLine(draft, generator) {
  const faces = SOUL_CRYSTAL_GRADE_FACES[generator.grade];
  const rank = generator.rankFollowsFloor ? draft.spec.designFloor : generator.rank;
  return tr(`${WORDS}.ExplosionLine`, { rank, faces, source: tr(`${WORDS}.${generator.rankFollowsFloor ? 'RankFromFloor' : 'RankOwn'}`) });
}

/**
 * The Generator stage's template data. An ordinary mob gets only the switch that makes it a generator.
 * @param {import('../../../data/mob-creator/draft.mjs').MobDraft} draft
 */
function stageContext(draft, { rootId }) {
  const generator = draft.spec.generator;
  if (!generator) return { rootId, enabled: false };
  return {
    rootId,
    enabled: true,
    key: generator.key,
    produceMode: generator.produce.mode,
    isActorMode: generator.produce.mode === 'actor',
    produceModeOptions: options(GENERATOR_PRODUCE_MODES, generator.produce.mode, (id) => tr(`${WORDS}.Produce.${id}`)),
    produceUuid: generator.produce.uuid,
    produceTableUuid: generator.produce.tableUuid,
    produceZone: generator.produce.zone,
    spawnModeOptions: options(GENERATOR_SPAWN_MODES, generator.spawnMode, (id) => tr(`${WORDS}.SpawnMode.${id}`)),
    spawnModeHint: tr(`${WORDS}.SpawnModeHint.${generator.spawnMode}`),
    caps: generator.caps,
    onDisarmOptions: options(GENERATOR_ON_DISARM, generator.onDisarm, (id) => tr(`${WORDS}.OnDisarm.${id}`)),
    lists: Object.keys(GENERATOR_ROW_LISTS).map((list) => listView(draft, list)),
    explodes: generator.explodes,
    gradeOptions: SELF_DESTRUCT_GRADES.map((id) => ({ value: id, label: tr(`${WORDS}.Grade`, { grade: id, faces: SOUL_CRYSTAL_GRADE_FACES[id] }), selected: id === generator.grade })),
    rankFollowsFloor: generator.rankFollowsFloor,
    rank: generator.rank,
    maxRank: SKILL_MAX_RANK,
    explosionLine: explosionLine(draft, generator)
  };
}

/** What a dropped document kind names: the produce mode it sets and the path holding its uuid. */
const PRODUCE_OF_DROP = Object.freeze({
  Actor: { mode: 'actor', path: 'produce.uuid' },
  RollTable: { mode: 'table', path: 'produce.tableUuid' }
});

/**
 * An Actor or a RollTable dropped on the window while the draft is a generator sets what it makes: the Actor's uuid (mode `actor`),
 * or the table's (mode `table`). Anything else is ignored.
 * @param {import('../../../data/mob-creator/draft.mjs').MobDraft} draft
 * @param {{ type?: string, uuid?: string }} dragData the parsed drag payload
 * @returns {boolean} whether the drop was taken
 */
export function dropProduce(draft, dragData) {
  const uuid = typeof dragData?.uuid === 'string' ? dragData.uuid : '';
  if (!draft.isGenerator || !uuid) return false;
  const produce = Object.hasOwn(PRODUCE_OF_DROP, dragData.type) ? PRODUCE_OF_DROP[dragData.type] : null;
  return Boolean(produce) && draft.setGeneratorField('produce.mode', produce.mode) && draft.setGeneratorField(produce.path, uuid);
}

/** The controls that are typed text: a change keeps the stage where it is (nothing shown depends on them). */
const TYPED_PATHS = new Set(['key', 'produce.uuid', 'produce.tableUuid', 'produce.zone']);

export const GENERATOR_STAGE = Object.freeze({
  id: 'generator',
  context: stageContext,
  actions: {
    /** The "This mob is a generator" switch. */
    async setGenerator(event, target) {
      if (!this.draft.setGenerator(readControl(target))) return;
      await this.render({ parts: this._parts() });
    },
    /** One control of the block itself: `data-path` is its key (`spawnMode`, `caps.budget`, `grade`, ...). */
    async setGeneratorField(event, target) {
      const path = target.dataset.path;
      if (!this.draft.setGeneratorField(path, readControl(target))) return;
      if (!TYPED_PATHS.has(path)) await this.render({ parts: this._parts() });
    },
    /** An Add button of a list (`data-list`, `data-kind`). */
    async addGeneratorRow(event, target) {
      if (this.draft.addGeneratorRow(target.dataset.list, target.dataset.kind) < 0) return;
      await this.render({ parts: this._parts() });
    },
    async removeGeneratorRow(event, target) {
      const { list, index } = rowOf(target);
      if (!this.draft.removeGeneratorRow(list, index)) return;
      await this.render({ parts: this._parts() });
    },
    /** One control of a row: `data-path` is its key inside the row (`kind`, `count`, `checks`, ...). */
    async setGeneratorRowField(event, target) {
      const { list, index } = rowOf(target);
      if (!this.draft.setGeneratorRow(list, index, target.dataset.path, readControl(target))) return;
      await this.render({ parts: this._parts() });
    }
  }
});
