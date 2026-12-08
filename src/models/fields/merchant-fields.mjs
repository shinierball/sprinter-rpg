/**
 * The merchant settings of an NPC (`system.merchant`): off until the GM turns it on. Rates are whole percents of an item's gold value.
 */
import { DEFAULT_JUNK_PRICE } from '../../data/rules/merchant-rules.mjs';

const RATE_INITIAL = 100;

const wholeFrom = (fields, initial) => new fields.NumberField({ integer: true, min: 0, initial });

/** The haggles a shop holds, one entry per haggler: shared by an NPC's merchant block and a storefront upgrade's block. */
function haggleEntryField(fields) {
  return new fields.ArrayField(new fields.SchemaField({
    actorUuid: new fields.StringField({ initial: '' }),
    percent: wholeFrom(fields, 0),
    rank: wholeFrom(fields, 0),
    messageId: new fields.StringField({ initial: '' }),
    cardTime: wholeFrom(fields, 0),
    side: new fields.StringField({ initial: '' }),
    usedBy: new fields.ArrayField(new fields.StringField({ initial: '' }), { initial: () => [] })
  }), { initial: () => [] });
}

export function merchantField(fields) {
  return new fields.SchemaField({
    enabled: new fields.BooleanField({ initial: false }),
    sellRate: wholeFrom(fields, RATE_INITIAL),
    buyRate: wholeFrom(fields, RATE_INITIAL),
    acceptsHaggling: new fields.BooleanField({ initial: true }),
    junkPrice: wholeFrom(fields, DEFAULT_JUNK_PRICE),
    bulkFrom: wholeFrom(fields, 0),
    endlessStock: new fields.BooleanField({ initial: false }),
    tracksPurse: new fields.BooleanField({ initial: false }),
    restock: wholeFrom(fields, 0),
    restockedAt: wholeFrom(fields, 0),
    haggles: haggleEntryField(fields)
  });
}

/** The storefront settings of a space upgrade (`system.storefront`, a house rule): off until the owner turns it on. Rates are whole percents of an item's worth. */
export function storefrontField(fields) {
  return new fields.SchemaField({
    enabled: new fields.BooleanField({ initial: false }),
    sellRate: wholeFrom(fields, RATE_INITIAL),
    buyRate: wholeFrom(fields, RATE_INITIAL),
    buys: new fields.BooleanField({ initial: false }),
    acceptsHaggling: new fields.BooleanField({ initial: true }),
    // The stash items on sale: `itemId` is an embedded item of the same space; a null price asks the item's worth at the sell rate
    listings: new fields.ArrayField(new fields.SchemaField({
      itemId: new fields.StringField({ initial: '' }),
      price: new fields.NumberField({ integer: true, min: 0, nullable: true, initial: null })
    }), { initial: () => [] }),
    // NPC merchants the GM lists on the shop's market
    visitorUuids: new fields.ArrayField(new fields.StringField({ initial: '' }), { initial: () => [] }),
    haggles: haggleEntryField(fields)
  });
}
