/**
 * Region behavior "Encounter" (10.78f): when a player's crawler token moves into the Region, the active GM is offered a hub's
 * fight scenario on a whispered card (the GM decides; nothing is placed by the move). The behavior holds which hub and
 * scenario, whether it fires once, and when it last fired. Region events reach every client; only the client of the user who
 * moved the token asks (documents/hub/encounter-relay.mjs).
 */
import { onEncounterTokenMoveIn } from '../../documents/hub/encounter-relay.mjs';

const BaseType = globalThis.foundry?.data?.regionBehaviors?.RegionBehaviorType ?? globalThis.foundry?.abstract?.TypeDataModel ?? class {};

export class EncounterBehaviorType extends BaseType {
  /** @override */
  static LOCALIZATION_PREFIXES = ['BEHAVIOR.TYPES.encounter', 'BEHAVIOR.TYPES.base'];

  /** @override */
  static defineSchema() {
    const fields = globalThis.foundry.data.fields;
    return {
      // A hub's tag (`neighborhood.<key>` or `quest.<key>`) and the scenario row id on its page
      hub: new fields.StringField({ initial: '' }),
      scenario: new fields.StringField({ initial: '' }),
      once: new fields.BooleanField({ initial: true }),
      // When it last fired (epoch milliseconds); 0 = never
      firedAt: new fields.NumberField({ integer: true, min: 0, initial: 0 })
    };
  }

  /** @override Handlers run with the behavior's data as `this`; its document is `this.behavior`. */
  static events = {
    tokenMoveIn: async function (event) { await onEncounterTokenMoveIn(event, this.behavior ?? this.parent); }
  };
}
