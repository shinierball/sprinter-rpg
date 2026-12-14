/**
 * Sprinter RPG: the Create Pet modal (ApplicationV2). It drafts a pet spec in memory and hands it to `buildPetPayload`;
 * create-only, no reverse hydration (GEMINI Principle 3). Roles, Levels and links are edited on the pet sheet afterwards.
 */
import { COGToolApp } from './tool-app.mjs';
import { SYSTEM_PATH } from '../constants.mjs';
import { buildPetPayload } from '../data/pet-builder.mjs';
import { petAttitudeOptions, petOriginOptions, DEFAULT_PET_ATTITUDE, DEFAULT_PET_ORIGIN } from '../data/rules/pet-rules.mjs';
import { sizeOptions } from '../data/sizes.mjs';
import { chooseCreatureType, creatureTypeSelectOptions, creatureTypeTagOf } from '../data/mob-creator/draft.mjs';
import { companionSpec } from '../data/class-companions.mjs';
import { appliedRecordOf } from '../utils/character/race-class-flags.mjs';
import { confirmRuleBreak } from '../utils/rule-break.mjs';
import { companionRuleBreakReasons, companionSeed, companionText, createClassCompanion } from '../documents/actor/class-companions.mjs';
import { launcher } from '../data/launchers.mjs';
import { localiseKey } from '../utils/lang-text.mjs';
import { addCreatorFooter, cancelCreator, committing } from '../utils/ui/creator-footer.mjs';

const LAUNCHER = launcher('pet-creator');

export class COGPetCreatorApp extends COGToolApp {
  static LAUNCHER = LAUNCHER;
  static DEFAULT_OPTIONS = {
    id: 'cog-pet-creator',
    classes: ['cog-sheet-window', 'cog-pet-creator-window'],
    window: { title: LAUNCHER.titleKey, icon: LAUNCHER.icon, resizable: true },
    position: { width: 480, height: 'auto' },
    actions: {
      setField: COGPetCreatorApp.#onSetField,
      setCreatureType: COGPetCreatorApp.#onSetCreatureType,
      createPet: committing(COGPetCreatorApp.#onCreatePet),
      cancelCreator
    }
  };

  static PARTS = {
    form: { template: `${SYSTEM_PATH}/templates/apps/pet-creator/form.hbs` }
  };

  /**
   * Open the modal. With `companion` (`{ crawler, sourceKey, index }`, a class-companion card's Create button) it opens in
   * companion mode, seeded from the template the class's entry names; a plain open is the ordinary Create Pet modal.
   */
  static async open(options = {}) {
    if (!options.companion) return super.open(options);
    const { crawler, sourceKey, index } = options.companion;
    const seed = await companionSeed(crawler, sourceKey, index);
    if (!seed) {
      globalThis.ui?.notifications?.warn?.(companionText('COG.PetCreator.Companion.NoEntry'));
      return null;
    }
    return super.open({ companion: { crawler, sourceKey, index, seed } });
  }

  /** A class companion's Create button opens this window for the player who owns the crawler; the plain Pet Creator is the GM's. */
  static requiresGM(options = {}) {
    return !options.companion && super.requiresGM(options);
  }

  /** A companion window serves only its own request; a plain open and a companion open replace each other. */
  retarget(options = {}) {
    return !options.companion && !this.companion;
  }

  constructor(options = {}) {
    super(options);
    /** Companion mode: `{ crawler, sourceKey, index, seed }`, else null. */
    this.companion = options.companion ?? null;
    if (this.companion) {
      const { crawler, sourceKey, seed } = this.companion;
      this.spec = companionSpec(seed.spec, { kind: seed.kind, riderSize: seed.riderSize, crawlerId: crawler.id, sourceKey });
      return;
    }
    /** The draft spec. A blank size means the default of the kind: Large for a dedicated mount, else the schema default. */
    this.spec = { name: '', templateIdentifier: '', size: '', creatureType: 'Beast', tags: [], attitude: DEFAULT_PET_ATTITUDE, origin: DEFAULT_PET_ORIGIN, isMount: false, trample: false };
    // The default type is the registered one that carries the schema default's name.
    const named = creatureTypeSelectOptions('', '').find((o) => o.label === this.spec.creatureType);
    if (named) chooseCreatureType(this.spec, named.value);
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.spec = this.spec;
    context.companion = this.companionContext();
    context.sizeOptions = this.companion ? sizeOptions(this.spec.size) : [{ value: '', label: 'Default for the kind', selected: !this.spec.size }, ...sizeOptions(this.spec.size)];
    context.attitudeOptions = petAttitudeOptions(this.spec.attitude);
    context.originOptions = petOriginOptions(this.spec.origin);
    const tag = creatureTypeTagOf(this.spec.tags);
    context.creatureTypeOptions = creatureTypeSelectOptions(tag, 'Other (type it)');
    context.typedCreatureType = !tag && !this.companion;
    return addCreatorFooter(context, () => ({ primary: { action: 'createPet', label: localiseKey('COG.PetCreator.Create'), icon: 'fa-solid fa-plus' } }));
  }

  /** Companion mode's lines (where the pet is for, what the class fixes, the rider's size for a mount); null in plain mode. */
  companionContext() {
    if (!this.companion) return null;
    const { crawler, sourceKey, seed } = this.companion;
    const kind = sourceKey.slice(0, sourceKey.indexOf(':'));
    const source = crawler.items.get(appliedRecordOf(crawler, kind)?.itemId)?.name ?? '';
    return {
      forLine: companionText('COG.PetCreator.Companion.For', { crawler: crawler.name, source }),
      sizeHint: seed.kind === 'mount' ? companionText('COG.PetCreator.Companion.SizeHint', { crawler: crawler.name, size: seed.riderSize }) : '',
      templateLine: companionText('COG.PetCreator.Companion.Template', { attitude: this.spec.attitude, origin: this.spec.origin }),
      missingTemplate: !seed.template ? companionText('COG.PetCreator.Companion.MissingTemplate') : ''
    };
  }

  /** Store a control's value on the draft: a checkbox its state, anything else its text. */
  static async #onSetField(event, target) {
    const prop = target.dataset.prop;
    if (!prop) return;
    this.spec[prop] = target.type === 'checkbox' ? target.checked === true : target.value;
    await this.render({ parts: ['form'] });
  }

  /** Choose the creature type from the select: a `creature.*` tag (kept on the pet) or Other, whose name is typed. */
  static async #onSetCreatureType(event, target) {
    if (!chooseCreatureType(this.spec, target.value)) return;
    await this.render({ parts: ['form'] });
  }

  static async #onCreatePet() {
    return this.createPet();
  }

  /** Create the unlinked pet from the draft, open its sheet and close the modal. */
  async createPet() {
    if (this.companion) return this.createCompanion();
    const actor = await globalThis.Actor.create(buildPetPayload(this.spec));
    globalThis.ui?.notifications?.info?.(`Created Pet: ${actor?.name ?? this.spec.name}`);
    actor?.sheet?.render?.({ force: true });
    await this.close();
    return actor;
  }

  /** Create the class companion from the draft: the Rule Breaks it would be are confirmed here, then the pet is made and bonded. */
  async createCompanion() {
    const { crawler, sourceKey, index, seed } = this.companion;
    const reasons = companionRuleBreakReasons(crawler, { sourceKey, index }, this.spec, seed);
    let ruleBreak = false;
    if (reasons.length) {
      const res = await confirmRuleBreak({
        title: companionText('COG.PetCreator.Companion.RuleTitle'),
        message: companionText('COG.PetCreator.Companion.RuleAsk'),
        detailLines: reasons
      });
      if (!res.confirmed) return null;
      ruleBreak = true;
    }
    const choices = { name: this.spec.name, size: this.spec.size, creatureType: creatureTypeTagOf(this.spec.tags) || 'other', ...(this.spec.img ? { img: this.spec.img } : {}) };
    const pet = await createClassCompanion(crawler, { sourceKey, index, choices, ruleBreak });
    if (!pet) {
      globalThis.ui?.notifications?.warn?.(companionText('COG.PetCreator.Companion.NotCreated'));
      return null;
    }
    globalThis.ui?.notifications?.info?.(companionText('COG.PetCreator.Companion.Created', { name: pet.name }));
    if (pet.testUserPermission?.(globalThis.game?.user, 'OBSERVER')) pet.sheet?.render?.({ force: true });
    await this.close();
    return pet;
  }
}
