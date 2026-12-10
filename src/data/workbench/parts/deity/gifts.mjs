/**
 * src/data/workbench/parts/deity/gifts.mjs
 * The deity's gift parts (group `gifts`): a buff and a debuff the god hands to its worshippers. A gift is a frozen copy of the
 * record (`giftEntry`) in `signatureEffects` (the god's own boon and smite) or in `tierEffects` with a worship tier 1 to 3. The
 * parts give no mark of their own: each found place carries its whole mark, so a tier gift stands on the steps (one box each,
 * `each` on the lane of its tier's step, coloured by its tier) and a signature gift in the idol's hands (the altar's edge moved by an
 * offset). `giftZone` moves a copy between the two lists or retiers it, in one update, through the sheet's own pure helpers.
 */
import { getPath } from '../../../../utils/set-path.mjs';
import { WORSHIP_TIERS } from '../../../../utils/deity/worship-state.mjs';
import { giftEntry, withGift, withoutGift, withGiftTier } from '../../../../utils/deity/gift-entries.mjs';
import { registerWorkbenchPart } from '../../registry.mjs';
import { SOCKET_SPACING } from '../../bench-view.mjs';

/** The tier a new gift starts at; the `giftZone` blank moves it. */
const GIFT_START_TIER = WORSHIP_TIERS.acolyte;
/** How far apart tier gifts stand along the steps (the steps' line is 432 units long: eleven fit before the overflow rule). */
const GIFT_STEP_SPACING = 40;
/** A spacing longer than the altar's edge, so the edge gives one point: the signature gift's mark stands once. */
const SIGNATURE_GIFT_SPACING = 400;
/** From the altar's edge start (238, 244) to the idol's hands (320, 196). */
const SIGNATURE_GIFT_OFFSET = Object.freeze([82, -48]);
/** The colour of a tier gift's box, by worship tier. */
const TIER_COLOURS = Object.freeze({ [WORSHIP_TIERS.acolyte]: 'neutral', [WORSHIP_TIERS.devotee]: 'gold', [WORSHIP_TIERS.zealot]: 'holy' });

/** The `giftZone` blank's values: the god's own list, then one per worship tier (`tier<N>`). */
export const GIFT_ZONES = Object.freeze(['signature', ...Object.values(WORSHIP_TIERS).map((tier) => `tier${tier}`)]);
const SIGNATURE = GIFT_ZONES[0];

const SIGNATURE_PATH = 'system.signatureEffects';
const TIER_PATH = 'system.tierEffects';
const KINDS = Object.freeze({
  buff: { id: 'gift-buff', label: 'GiftBuff', records: 'buffRecords', pick: 'buff', mark: 'gift', colour: 'holy' },
  debuff: { id: 'gift-debuff', label: 'GiftDebuff', records: 'debuffRecords', pick: 'debuff', mark: 'bolt', colour: 'necrotic' }
});

/** The step a tier's gifts stand on: the lowest tier on the lowest step (a lane is a step of the shrine). */
const giftLane = (tier) => Math.max(Number(tier) - GIFT_START_TIER, 0);

const listOf = (system, key) => (Array.isArray(system?.[key]) ? system[key] : []);
/** The list a place is in and its index: `{ list: 'signature'|'tier', index }`, or null. */
function parsePlace(place) {
  const path = String(place);
  const list = path.startsWith(`${SIGNATURE_PATH}.`) ? 'signature' : path.startsWith(`${TIER_PATH}.`) ? 'tier' : '';
  const index = Number(path.slice((list === 'signature' ? SIGNATURE_PATH : TIER_PATH).length + 1));
  return list && Number.isInteger(index) ? { list, index } : null;
}
/** A `with*` helper's `{ signatureEffects?, tierEffects? }` as an update of the draft. */
const asUpdate = (change) => Object.fromEntries(Object.entries(change).map(([key, list]) => [`system.${key}`, list]));
const zoneOf = (place, entry) => (parsePlace(place)?.list === 'signature' ? SIGNATURE : `tier${entry?.tier}`);

/** One gift part for buffs or debuffs. */
function registerGiftPart(type) {
  const kind = KINDS[type];
  const entriesOf = (system, key) => listOf(system, key).map((entry, index) => ({ entry, index })).filter(({ entry }) => entry?.type === type);
  registerWorkbenchPart({
    id: kind.id,
    group: 'gifts',
    createTypes: ['deity'],
    labelKey: `COG.Workbench.Deity.Part.${kind.label}.Label`,
    hintKey: `COG.Workbench.Deity.Part.${kind.label}.Hint`,
    slot: 'strike',
    blanks: [kind.pick, 'giftZone'],
    blankValue: (system, place, key) => {
      const entry = getPath({ system }, place);
      if (key === 'giftZone') return zoneOf(place, entry);
      return key === kind.pick ? String(entry?.system?.identifier ?? '') : undefined;
    },
    setBlank: (system, place, key, to, ctx) => {
      const at = parsePlace(place);
      const entry = at ? listOf(system, at.list === 'signature' ? 'signatureEffects' : 'tierEffects')[at.index] : null;
      if (!entry) return {};
      if (key === kind.pick) {
        const record = (ctx?.[kind.records] ?? []).find((candidate) => candidate.identifier === to);
        if (!record) return {};
        const list = listOf(system, at.list === 'signature' ? 'signatureEffects' : 'tierEffects').map((e) => structuredClone(e));
        list[at.index] = { ...giftEntry({ type, ...record }), ...(at.list === 'tier' ? { tier: entry.tier } : {}) };
        return { [at.list === 'signature' ? SIGNATURE_PATH : TIER_PATH]: list };
      }
      if (key !== 'giftZone' || !GIFT_ZONES.includes(to) || to === zoneOf(place, entry)) return {};
      if (at.list === 'tier' && to !== SIGNATURE) return asUpdate(withGiftTier(system, at.index, Number(to.slice('tier'.length))));
      // Across the two lists: take it out of one, put it in the other, both in one update (a second signature gift of its type replaces the first).
      const removed = withoutGift(system, at.list, at.index);
      const moved = withGift({ ...system, ...removed }, giftEntry(entry), to === SIGNATURE ? SIGNATURE : Number(to.slice('tier'.length)));
      const update = asUpdate({ ...removed, ...moved });
      // The gift a move to Signature pushed out, named on the status line (the first of its type in the list the entry joined).
      const replaced = to === SIGNATURE ? listOf({ ...system, ...removed }, 'signatureEffects').find((gift) => gift?.type === type) : null;
      return replaced ? { update, note: { key: 'COG.Workbench.Deity.Note.GiftReplaced', data: { name: String(replaced.name ?? '') } } } : update;
    },
    // A copy of the first record in name order, at the start tier. A world with none has nothing to copy: nothing is written.
    add: (system, ctx) => {
      const record = ctx?.[kind.records]?.[0];
      return record ? asUpdate(withGift(system, giftEntry({ type, ...record }), GIFT_START_TIER)) : {};
    },
    addNote: (system, ctx) => (ctx?.[kind.records]?.[0] ? '' : `COG.Workbench.Deity.Note.No${kind.label}`),
    find: (system) => [
      ...entriesOf(system, 'tierEffects').map(({ entry, index }) => ({
        path: `${TIER_PATH}.${index}`,
        mark: { kind: kind.mark, colour: type === 'buff' ? (TIER_COLOURS[entry.tier] ?? TIER_COLOURS[GIFT_START_TIER]) : kind.colour, along: 'drip', each: true, spacing: GIFT_STEP_SPACING, lane: giftLane(entry.tier) }
      })),
      // The k-th signature gift of its type stands k sockets to the side of the hands.
      ...entriesOf(system, 'signatureEffects').map(({ index }, k) => ({
        path: `${SIGNATURE_PATH}.${index}`,
        mark: { kind: kind.mark, colour: kind.colour, spacing: SIGNATURE_GIFT_SPACING, offset: [SIGNATURE_GIFT_OFFSET[0] + k * SOCKET_SPACING, SIGNATURE_GIFT_OFFSET[1]] }
      }))
    ],
    remove: (system, path) => {
      const at = parsePlace(path);
      return at ? asUpdate(withoutGift(system, at.list, at.index)) : {};
    }
  });
}

registerGiftPart('buff');
registerGiftPart('debuff');
