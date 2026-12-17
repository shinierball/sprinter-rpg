/**
 * Region behavior "Cache": a chest, vault or hidden spot on the map. A cache dropped from a loot box item keeps a copy of
 * the box's prize rows (`hasBox`); one added by hand has no box and is only a hidden spot (a passage, or a hidden door's
 * notice area), which can be found but not opened. The Region does the geometry; a hidden cache starts with the Region's
 * visibility set to the GM.
 *
 * Core's Region config renders only the scalar fields, so the prize rows are edited on the box item and copied again with
 * "Refresh from item".
 */
import { obstacleDifficultySpec } from '../../data/rules/obstacle-rules.mjs';
import { lootBoxSchemaFields } from '../fields/craft-fields.mjs';
import { LOCK_TAGS } from '../../data/tag-vocabulary.mjs';
import { registerStoredCopy } from '../../utils/migrations/stored-copies.mjs';
import { onCacheNoticeMoveIn } from '../../documents/obstacle/obstacle-detect.mjs';

// A cache keeps a copy of the prize rows of the box item it was dropped from: a later migration of `Item.loot` `system.box` converts these too.
registerStoredCopy({ of: 'Item.loot', at: 'field:RegionBehavior.cache:box' });

const BaseType = globalThis.foundry?.data?.regionBehaviors?.RegionBehaviorType ?? globalThis.foundry?.abstract?.TypeDataModel ?? class {};

export class CacheBehaviorType extends BaseType {
  /** @override */
  static LOCALIZATION_PREFIXES = ['BEHAVIOR.TYPES.cache', 'BEHAVIOR.TYPES.base'];

  /** @override */
  static defineSchema() {
    const fields = globalThis.foundry.data.fields;
    return {
      name: new fields.StringField({ initial: '' }),
      img: new fields.FilePathField({ categories: ['IMAGE'], blank: true, initial: '' }),
      // The box item's tags: its concealment and whether it is magical
      tags: new fields.ArrayField(new fields.StringField(), { initial: () => [] }),
      sourceUuid: new fields.StringField({ initial: '' }),
      // Only a box drop sets this; with it false the prize rows below are never read, so an empty box never means the tier's default
      hasBox: new fields.BooleanField({ initial: false }),
      box: new fields.SchemaField(lootBoxSchemaFields(fields)),
      // The Difficulty to find it, typed by the GM (p. 59); null works one out from `maker`, else the Unopposed formula
      dc: new fields.NumberField({ nullable: true, initial: null }),
      maker: new fields.SchemaField({
        name: new fields.StringField({ initial: '' }),
        intMod: new fields.NumberField({ nullable: true, initial: null })
      }),
      obviousBonus: new fields.NumberField({ integer: true, initial: 0 }),
      // The Perception penalties the GM sets for this spot (p. 196), each a whole number the GM types, normally 0 or below
      notice: new fields.SchemaField({
        light: new fields.NumberField({ integer: true, initial: 0 }),
        clutter: new fields.NumberField({ integer: true, initial: 0 }),
        window: new fields.NumberField({ integer: true, initial: 0 }),
        range: new fields.NumberField({ integer: true, initial: 0 })
      }),
      foundText: new fields.StringField({ initial: '' }),
      // What a lock needs and what it did, the shape a door's lock has too
      lock: new fields.SchemaField({
        tier: new fields.StringField({ initial: `${LOCK_TAGS.tierPrefix}standard` }),
        dc: new fields.NumberField({ nullable: true, initial: null }),
        maker: new fields.SchemaField({
          name: new fields.StringField({ initial: '' }),
          intMod: new fields.NumberField({ nullable: true, initial: null })
        }),
        keyId: new fields.StringField({ initial: '' }),
        state: new fields.StringField({ initial: `${LOCK_TAGS.statePrefix}locked` }),
        bashFailDebuffs: new fields.ArrayField(new fields.StringField(), { initial: () => [] }),
        pickedBy: new fields.StringField({ initial: '' }),
        trapUuid: new fields.StringField({ initial: '' })
      }),
      locked: new fields.BooleanField({ initial: false }),
      // A trap behavior that springs when this cache is opened unpicked
      trapUuid: new fields.StringField({ initial: '' }),
      // A hidden door this spot is the notice area of: finding the spot finds the door
      doorUuid: new fields.StringField({ initial: '' }),
      state: new fields.SchemaField({
        found: new fields.ArrayField(new fields.StringField(), { initial: () => [] }),
        opened: new fields.BooleanField({ initial: false }),
        openedBy: new fields.StringField({ initial: '' })
      })
    };
  }

  /**
   * @override Handlers run with the behaviour's data as `this` (the system model, which has no `system` of its own); the
   * behaviour document is `this.behavior`. A crawler entering a hidden spot tells the GM (the Region is the notice area).
   */
  static events = {
    tokenMoveIn: async function (event) { await onCacheNoticeMoveIn(event, this.behavior ?? this.parent); }
  };

  /** @override The spec a search settler reads. */
  prepareDerivedData() {
    super.prepareDerivedData?.();
    this.findSpec = obstacleDifficultySpec(this);
  }
}
