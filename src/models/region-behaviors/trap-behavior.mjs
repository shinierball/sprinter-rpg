/**
 * Region behavior "Trap": a placed trap (core book pp. 258, 268-269). The Region does the geometry, the elevation and who
 * is inside; this behavior holds a copy of the trap item's fields (so a placement survives its template's deletion), the
 * item's name, picture and tags, and the placement's state: armed, who found it, how many disarm checks are done, who is owed
 * the Detect Trap Rank 15 Advantage and when it last sprang. Region events reach every client; what a trap does when a token
 * moves in is the springing code's, not this model's.
 *
 * Core's Region config renders only the scalar fields, so the arrays (tags, debuff rows, the avoid and disarm queries) are
 * authored on the item and copied again with "Refresh from item".
 */
import { obstacleDifficultySpec } from '../../data/rules/obstacle-rules.mjs';
import { trapSchemaFields } from '../fields/trap-fields.mjs';
import { registerStoredCopy } from '../../utils/migrations/stored-copies.mjs';
import { onTrapTokenMoveIn } from '../../documents/obstacle/trap-spring.mjs';

// A placement keeps a copy of the trap fields of the item it was dropped from: a later migration of `Item.loot` `system.trap` converts these too.
registerStoredCopy({ of: 'Item.loot', at: 'field:RegionBehavior.trap:trap' });

const BaseType = globalThis.foundry?.data?.regionBehaviors?.RegionBehaviorType ?? globalThis.foundry?.abstract?.TypeDataModel ?? class {};

/**
 * The Difficulty to avoid a trap on a Floor: a typed `avoid.dc` wins; else a Stat avoid is the Stat Check formula (p. 59), an
 * Evade is against the trap's own find Difficulty, and a Skill avoid is Unopposed (p. 59); a trap with no avoid check has none.
 * @param {{ avoid?: { mode?: string, dc?: number|null } }} trap
 * @param {object} findSpec the trap's find spec
 * @returns {object|null} a `difficultyFor` spec
 */
function avoidSpecOf(trap, findSpec) {
  const avoid = trap?.avoid ?? {};
  if (avoid.mode === 'none') return null;
  if (avoid.dc !== null && avoid.dc !== undefined && Number.isFinite(Number(avoid.dc))) return { mode: 'typed', value: Number(avoid.dc) };
  if (avoid.mode === 'evade') return findSpec;
  if (avoid.mode === 'skill') return { mode: 'unopposed' };
  return { mode: 'stat' };
}

export class TrapBehaviorType extends BaseType {
  /** @override */
  static LOCALIZATION_PREFIXES = ['BEHAVIOR.TYPES.trap', 'BEHAVIOR.TYPES.base'];

  /** @override */
  static defineSchema() {
    const fields = globalThis.foundry.data.fields;
    return {
      name: new fields.StringField({ initial: '' }),
      img: new fields.FilePathField({ categories: ['IMAGE'], blank: true, initial: '' }),
      tags: new fields.ArrayField(new fields.StringField(), { initial: () => [] }),
      sourceUuid: new fields.StringField({ initial: '' }),
      trap: new fields.SchemaField(trapSchemaFields(fields)),
      // Mobs and NPCs spring a trap only when this is ticked
      springsOnMobs: new fields.BooleanField({ initial: false }),
      // A uuid: the one creature that springs it (Trap Engineer Rank 10, p. 201); '' means anyone
      onlyTarget: new fields.StringField({ initial: '' }),
      placedBy: new fields.SchemaField({
        userId: new fields.StringField({ initial: '' }),
        actorUuid: new fields.StringField({ initial: '' })
      }),
      state: new fields.SchemaField({
        armed: new fields.BooleanField({ initial: true }),
        found: new fields.ArrayField(new fields.StringField(), { initial: () => [] }),
        disarmed: new fields.NumberField({ integer: true, min: 0, initial: 0 }),
        warned: new fields.ArrayField(new fields.StringField(), { initial: () => [] }),
        sprungAt: new fields.NumberField({ integer: true, min: 0, initial: 0 })
      })
    };
  }

  /** @override Handlers run with the behaviour's data as `this`; its document is `this.behavior`. */
  static events = {
    tokenMoveIn: async function (event) { await onTrapTokenMoveIn(event, this.behavior ?? this.parent); }
  };

  /** @override The specs a settler reads: nothing re-derives a formula. */
  prepareDerivedData() {
    super.prepareDerivedData?.();
    this.findSpec = obstacleDifficultySpec(this.trap);
    this.avoidSpec = avoidSpecOf(this.trap, this.findSpec);
  }
}
