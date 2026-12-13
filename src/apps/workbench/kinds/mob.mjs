/**
 * src/apps/workbench/kinds/mob.mjs
 * The mob's side of its Workbench kind (10.62 sections 5, 7): the controls strip over the drawing (Level, Floor, Size, creature type, Fill)
 * and the row of library buttons, and the card rows (an attack, a trait, a trophy, a held item) whose card is the Mob Creator's own
 * card partial, opened under the sentence and acting through the creator's own actions (`mob-workbench-app.mjs` wires them). Every
 * strip control is a `data-action` or `data-change-action` with no `name` (Principle 5); a value is written through the host (D4).
 */
import { SYSTEM_PATH } from '../../../constants.mjs';
import { localiseKey as t } from '../../../utils/lang-text.mjs';
import { openPicker } from '../../mob-creator-v2/picks.mjs';
import { DEFAULT_FILL_FOCUS } from '../../mob-creator-v2/stages/stats.mjs';
import { FILL_FOCUSES, creatureTypeSelectOptions } from '../../../data/mob-creator/draft.mjs';
import { sizeOptions } from '../../../data/sizes.mjs';
import { MOB_BENCH_KEY } from '../../../data/workbench/kinds/mob.mjs';
import { MOB_WARD_TYPES } from '../../../data/workbench/parts/mob/defense.mjs';
import { MOB_MOMENTS } from '../../../data/workbench/parts/mob/attacks.mjs';
import { damageTypeOptions } from '../../mob-creator-v2/stages/attacks.mjs';
import { readControl } from '../../crawler-creator/stage-context.mjs';
import { registerWorkbenchControls } from '../kinds.mjs';

const TPL = `${SYSTEM_PATH}/templates/apps/workbench`;

/** The library buttons under the strip, in order: each opens the creator's own picker (`openPicker`), except `mobAttack`, which opens the attack picker of 10.59c2. */
const LIBRARIES = Object.freeze([
  { id: 'spell', label: 'COG.Workbench.Mob.Library.spell' },
  { id: 'skill', label: 'COG.Workbench.Mob.Library.skill' },
  { id: 'buff', label: 'COG.Workbench.Mob.Library.buff' },
  { id: 'weapon', label: 'COG.Workbench.Mob.Library.weapon' },
  { id: 'item', label: 'COG.Workbench.Mob.Library.item' },
  { id: 'mobAttack', label: 'COG.Workbench.Mob.Library.mobAttack' }
]);

/** The libraries the creator's own `openPicker` opens (the sixth, `mobAttack`, opens the attack picker). */
const PICKER_KINDS = Object.freeze(['spell', 'skill', 'buff', 'weapon', 'item']);

/** The picker the attacks of other mobs are taken from (a key of the window's `libraryOpeners`), and the set it lists first. */
const MOB_ATTACK_LIBRARY = 'mobAttacks';
const MOB_ATTACK_FIRST_SET = 'rehearsal-room';

/** The whole list `system.<key>` without the element at `path`'s index (D4: the host applies a whole-list write). */
const withoutElement = (key) => (system, path) => {
  const at = Number(String(path).slice(`system.${key}.`.length));
  return { [`system.${key}`]: (system[key] ?? []).filter((_, index) => index !== at) };
};

/** The card rows (10.57 section 6.7 rule 3): the cards of `context.mobCards` (the open one only; the window fills it). */
const card = (prefix, key, partial, extra = {}) => ({
  prefix,
  partial: partial ? `${TPL}/mob-cards/${partial}.hbs` : '',
  entries: (context) => context.mobCards?.[key] ?? [],
  remove: withoutElement(key),
  ...extra
});

const MOB_CARDS = Object.freeze([
  card('system.attacks.', 'attacks', 'attack', { chips: true }),
  card('system.traits.', 'traits', 'trait'),
  card('system.loot.', 'loot', 'trophy'),
  card('system.items.', 'items', 'held-item'),
  // The nature has no card: its sentence is a plain row with its x.
  card('system.nature.', 'nature', '')
]);

registerWorkbenchControls(MOB_BENCH_KEY, {
  partials: [`${TPL}/mob-strip.hbs`],
  /** The strip's option lists, built here and not in the template (Principle 5). */
  context(context, host, app) {
    const { draft } = app;
    const { spec } = draft;
    // The stat block is headed by the name the bench shows (typed, else the suggestion), not the draft's default.
    context.block = { ...context.block, name: context.name };
    context.mobStrip = {
      level: spec.level,
      floor: spec.designFloor,
      creatureType: spec.creatureType,
      description: spec.description,
      typedCreatureType: !draft.creatureTypeTag,
      sizeOptions: sizeOptions(spec.size),
      creatureTypeOptions: creatureTypeSelectOptions(draft.creatureTypeTag, t('COG.MobCreator.CreatureType.Other')),
      focusOptions: Object.keys(FILL_FOCUSES).map((value) => ({ value, label: t(`COG.MobCreator.Stats.Focus.${value}`), selected: value === app.fillFocus })),
      libraries: LIBRARIES.filter(({ id }) => id !== 'mobAttack' || app.constructor.libraryOpeners[MOB_ATTACK_LIBRARY]).map(({ id, label }) => ({ id, label: t(label) }))
    };
  },
  cards: MOB_CARDS,
  blankOptions: {
    // The creator's own list: Physical first, then the built-in damage types (`damageTypeOptions`).
    damageTypes: () => damageTypeOptions('').map(({ value, label }) => ({ value, label })),
    // Where a rider lands: the five rider lists of an attack, in the creator's order.
    moments: () => MOB_MOMENTS.map((value) => ({ value, label: t(`COG.Workbench.Mob.Moment.${value}`) })),
    // A ward row is a resistance or an immunity (a weakness is not a mob trait).
    wards: () => MOB_WARD_TYPES.map((value) => ({ value, label: t(`COG.Workbench.Ward.${value}`) }))
  },
  actions: {
    /** Level, Floor, Size, the typed creature type and the name: one spec path written through the host (the draft coerces it). */
    async setMobField(app, event, target) {
      const path = String(target.dataset.path ?? '');
      await app._writeDraft({ [path === 'name' ? 'name' : `system.${path}`]: readControl(target) });
    },
    /** The creature type select: the tag and the shown type change together (`MobDraft#setCreatureType`). */
    async setCreatureType(app, event, target) {
      if (app.draft.setCreatureType(target.value)) await app.render();
    },
    /** The focus Fill spends on; nothing is spent until Fill is pressed. */
    setFillFocus(app, event, target) {
      app.fillFocus = Object.hasOwn(FILL_FOCUSES, target.value) ? target.value : DEFAULT_FILL_FOCUS;
    },
    async fillBudget(app) {
      app.draft.fillToBudget(app.fillFocus);
      await app.render();
    },
    /** A library button: the creator's picker over the draft (it stays open for more), or the attacks of other mobs. */
    async openLibrary(app, event, target) {
      const library = String(target.dataset.library ?? '');
      if (library === 'mobAttack') {
        const open = app.constructor.libraryOpeners[MOB_ATTACK_LIBRARY];
        if (open) await open({ listFirstSet: MOB_ATTACK_FIRST_SET, onPick: (data) => app.addHeldItem(data) });
        return;
      }
      if (PICKER_KINDS.includes(library)) await openPicker(library, app.draft, () => app.render());
    }
  }
});
