/**
 * Region behavior "Generator Link": ties a Region to the mob generators carrying the same `key` on the scene. Role `switch`: the
 * Search window offers "Throw switch" to a crawler in reach, which shuts those generators off. Role `trigger`: a crawler-side token
 * moving in makes them spawn (an `enter` event). The Region does the geometry; the work is `documents/generator/generator-link.mjs`.
 */
import { GENERATOR_LINK_ROLES } from '../../data/rules/generator-rules.mjs';
import { onGeneratorLinkMoveIn } from '../../documents/generator/generator-link.mjs';

const BaseType = globalThis.foundry?.data?.regionBehaviors?.RegionBehaviorType ?? globalThis.foundry?.abstract?.TypeDataModel ?? class {};

export class GeneratorLinkBehaviorType extends BaseType {
  /** @override */
  static LOCALIZATION_PREFIXES = ['BEHAVIOR.TYPES.generatorLink', 'BEHAVIOR.TYPES.base'];

  /** @override */
  static defineSchema() {
    const fields = globalThis.foundry.data.fields;
    return {
      key: new fields.StringField({ initial: '' }),
      role: new fields.StringField({ initial: 'switch', choices: [...GENERATOR_LINK_ROLES] })
    };
  }

  /** @override Handlers run with the behaviour's data as `this`; its document is `this.behavior`. */
  static events = {
    tokenMoveIn: async function (event) { await onGeneratorLinkMoveIn(event, this.behavior ?? this.parent); }
  };
}
