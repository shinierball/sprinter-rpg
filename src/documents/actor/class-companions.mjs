/**
 * Class companions, the document half: a race or class whose starting items name a pet or a
 * mount (the Shepherd's Friendly pet, the Cavalier's Bonded mount; core pp. 150, 156, 228-229) offers it on a chat card; the
 * player then creates it, choosing the animal, and it is bonded to the crawler and recorded.
 *
 * - The offer card is `class-companion-offer.mjs` (a file of its own, so the applier reaches it without joining an import cycle).
 * - `createClassCompanion` makes the pet: locally when the user may create actors, else through the GM relay, which
 *   rebuilds it from documents. Nothing the client sends decides an attitude, origin, Move, DR, Trample or gear: those come
 *   from the template; the payload carries ids and the player's few choices (Principle 4, as `createSpaceForCrawler`).
 * - The record is `startingItemsGranted[sourceKey].companions[index] = { label, actorUuid, ruleBreak? }`.
 * Directive 2: a second companion for one entry, a mount not larger than its rider, a pet past the pet limit are Rule
 * Breaks, never blocks; the GM side stamps the pet whatever the client said.
 */
import { langText } from '../../utils/lang-text.mjs';
import { registerRelayAction, requestRelay } from '../../utils/gm-relay.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { firstScalar, proseText, toStringList } from '../../utils/first-scalar.mjs';
import { withRuleBreak } from '../../utils/rule-break.mjs';
import { buildPayload } from '../../data/builders/item-payload.mjs';
import { actorSizeNumber } from '../../data/sizes.mjs';
import { identityTag } from '../../data/tag-vocabulary.mjs';
import { companionKind, companionRuleBreaks, companionSpec, isCompanionEntry, petSpecOfTemplate } from '../../data/class-companions.mjs';
import { appliedRecordOf } from '../../utils/character/race-class-flags.mjs';
import { decodeSourceRef, startingEntriesOf, startingRecordsOf, writeStartingRecords } from '../../data/starting-items.mjs';
import { postCompanionCreated } from './class-companion-offer.mjs';
import { bondCompanion } from './actor-companions.mjs';
import { crawlerDoc, userOwnsActor } from './personal-space-links.mjs';

/** The strings the Create Pet modal's companion mode and the Rule Break reasons share. */
export const companionText = langText({
  'COG.PetCreator.Companion.For': 'For {crawler}, from {source}.',
  'COG.PetCreator.Companion.SizeHint': '{crawler} is size {size}. A mount is at least one size larger than its rider.',
  'COG.PetCreator.Companion.Template': 'Attitude, origin and kind come from the class: {attitude}, {origin}.',
  'COG.PetCreator.Companion.MissingTemplate': 'The class\'s template pet was not found; this companion starts from the base pet.',
  'COG.PetCreator.Companion.Created': 'Created {name}.',
    'COG.PetCreator.Companion.NotCreated': 'The companion could not be created.',
  'COG.PetCreator.Companion.NoEntry': 'This class no longer lists that companion.',
  'COG.PetCreator.Companion.RuleTitle': 'Rule Break',
  'COG.PetCreator.Companion.RuleAsk': 'This companion breaks a rule. Create it anyway as a Rule Break?',
  'COG.PetCreator.Companion.Second': 'A second companion for one class entry'
});

const RELAY_ACTION_CREATE_CLASS_COMPANION = 'createClassCompanion';
const KIND_TYPES = Object.freeze(['race', 'class']);
const MAX_CHOICE_LENGTH = 100;

function levels() {
  const l = globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS;
  return { NONE: l?.NONE ?? 0, OWNER: l?.OWNER ?? 3 };
}

/**
 * The starting-items entries of the crawler's own race or class item (the one its applied record names) that `sourceKey`
 * (`<kind>:<ref>`, `startingSourceKey`) names, else null. The item answers to the ref by its uuid, identifier, id or compendium
 * source; a ref that is a document uuid (a world item the class was applied from) also answers to that document's identifier.
 */
function entriesOfKindItem(crawler, sourceKey) {
  const at = sourceKey.indexOf(':');
  const kind = sourceKey.slice(0, at);
  const ref = decodeSourceRef(sourceKey.slice(at + 1));
  if (at < 1 || !ref || !KIND_TYPES.includes(kind)) return null;
  const item = crawler.items.get(appliedRecordOf(crawler, kind)?.itemId);
  if (!item) return null;
  let refDoc = null;
  try { refDoc = globalThis.fromUuidSync?.(ref); } catch (_) { /* a ref that is no uuid */ }
  const refIdentifier = (refDoc ?? Array.from(globalThis.game?.items ?? []).find((i) => i.uuid === ref))?.system?.identifier ?? '';
  const names = [item.uuid, item.system?.identifier, item._id, item.id, item._stats?.compendiumSource, item.flags?.core?.sourceId];
  if (!names.includes(ref) && !(refIdentifier && item.system?.identifier === refIdentifier)) return null;
  return startingEntriesOf({ def: { system: { startingItems: item.system?.startingItems } } });
}

/**
 * The pet carrying the entry's `id.pet.<identifier>` tag: the system's own packs first (Question 4522 a: a world copy is a
 * stale import, so the pack's template wins), then world pets, then the other Actor compendiums.
 */
async function findTemplateByIdentifier(identifier) {
  const tag = identityTag('pet', identifier);
  if (!tag) return null;
  const has = (doc) => doc?.type === 'pet' && toStringList(doc.system?.tags).includes(tag);
  const packs = Array.from(globalThis.game?.packs?.values?.() ?? []).filter((p) => p?.documentName === 'Actor');
  const inPacks = async (list) => {
    for (const pack of list) {
      const docs = await pack.getDocuments?.({ type: 'pet' });
      const hit = Array.from(docs ?? []).find(has);
      if (hit) return hit;
    }
    return null;
  };
  const isSystem = (p) => p.metadata?.packageType === 'system';
  return (await inPacks(packs.filter(isSystem)))
    ?? Array.from(globalThis.game?.actors ?? []).find(has)
    ?? (await inPacks(packs.filter((p) => !isSystem(p))));
}

/** The template pet an entry names: its `uuid` (a pet), else the pet carrying its identity tag. Null when there is none. */
async function resolveCompanionTemplate(entry) {
  const uuid = typeof entry?.uuid === 'string' ? entry.uuid.trim() : '';
  if (uuid && typeof globalThis.fromUuid === 'function') {
    let doc = null;
    try { doc = await globalThis.fromUuid(uuid); } catch (_) { /* falls through to the identifier */ }
    if (doc?.type === 'pet') return doc;
  }
  const identifier = String(firstScalar(entry?.identifier, '')).trim();
  return identifier ? findTemplateByIdentifier(identifier) : null;
}

/**
 * What a companion is made from: the entry on the crawler's own class or race, the template it names (never blocks: nothing
 * found seeds a plain pet or mount), and the rider's size.
 * @returns {Promise<{ spec: object, kind: 'pet'|'mount', riderSize: number, entry: object, template: object|null }|null>}
 *   null when the crawler's race or class has no companion entry at that index
 */
export async function companionSeed(crawler, sourceKey, index) {
  const entry = entriesOfKindItem(crawler, sourceKey)?.[Number(index)];
  if (!isCompanionEntry(entry)) return null;
  const kind = companionKind(entry);
  const template = await resolveCompanionTemplate(entry);
  const spec = template ? petSpecOfTemplate(template) : { name: proseText(entry.label), isMount: kind === 'mount' };
  return { spec, kind, riderSize: actorSizeNumber(crawler), entry, template };
}

/** The player's choices, as the relay carries them: a few short strings. Further sanitising is `companionSpec`'s. */
function cleanChoices(raw) {
  const picks = raw && typeof raw === 'object' ? raw : {};
  const text = (v) => String(firstScalar(v, '')).trim().slice(0, MAX_CHOICE_LENGTH);
  return { name: text(picks.name), img: text(picks.img), creatureType: text(picks.creatureType), size: text(picks.size) };
}


/**
 * The Rule Breaks creating this companion would be (Directive 2: each is confirmed, never a block): a second companion for an
 * entry whose record already names a living pet, and a mount not larger than its rider. The modal asks them on the client;
 * the GM side works them out again.
 * @param {Actor} crawler
 * @param {{ sourceKey: string, index: number }} entry
 * @param {{ size?: * }} spec the spec being built (its size)
 * @param {{ kind: 'pet'|'mount', riderSize: number }} seed
 * @returns {string[]}
 */
export function companionRuleBreakReasons(crawler, { sourceKey, index }, spec, seed) {
  const record = startingRecordsOf(crawler)[sourceKey]?.companions?.[index];
  return [
    ...(record?.actorUuid && resolveActorByUuid(record.actorUuid) ? [companionText('COG.PetCreator.Companion.Second')] : []),
    ...companionRuleBreaks(spec, { kind: seed.kind, riderSize: seed.riderSize })
  ];
}

/**
 * Build, create, bond and record one companion. `requester` owns the new pet until the bond syncs the crawler's owners.
 * @returns {Promise<Actor|null>} null when the entry does not exist or the bond was declined
 */
async function makeCompanion(crawler, requester, { sourceKey, index, choices, ruleBreak }, { bondRuleBreak }) {
  const seed = await companionSeed(crawler, sourceKey, index);
  if (!seed) return null;
  const spec = companionSpec(seed.spec, { kind: seed.kind, riderSize: seed.riderSize, crawlerId: crawler.id, sourceKey, choices: cleanChoices(choices) });
  const record = startingRecordsOf(crawler)[sourceKey]?.companions?.[index];
  const reasons = companionRuleBreakReasons(crawler, { sourceKey, index }, spec, seed);
  const broken = ruleBreak === true || reasons.length > 0;
  let data = buildPayload('pet', spec, { warnings: [] });
  if (broken) data = withRuleBreak(data, reasons.join('; ') || undefined);
  const { NONE, OWNER } = levels();
  data.ownership = { default: NONE, ...(requester?.isGM ? {} : { [requester.id]: OWNER }) };
  const ActorDoc = globalThis.CONFIG?.Actor?.documentClass ?? globalThis.Actor;
  const pet = await ActorDoc.create(data);
  if (!pet) return null;
  if (!(await bondCompanion(crawler, pet, { ruleBreak: bondRuleBreak }))) return pet;
  const records = startingRecordsOf(crawler);
  const kept = records[sourceKey] ?? {};
  await writeStartingRecords(crawler, {
    ...records,
    [sourceKey]: {
      ...kept,
      companions: { ...(kept.companions ?? {}), [index]: { label: record?.label ?? seed.spec.name ?? '', actorUuid: pet.uuid, ...(broken ? { ruleBreak: true } : {}) } }
    }
  });
  await postCompanionCreated(crawler, { label: record?.label ?? seed.spec.name ?? '', name: pet.name });
  return pet;
}

/**
 * Create the companion a crawler's race or class entry offers, bond it to the crawler and record it.
 * @param {Actor} crawler
 * @param {{ sourceKey: string, index: number, choices?: { name?: string, img?: string, creatureType?: string, size?: string }, ruleBreak?: boolean }} options
 *   `ruleBreak`: the client confirmed a Rule Break (the pet-limit question is then not asked again)
 * @returns {Promise<Actor|null>} null when nothing could be made (no such entry, no GM reached, a bond declined is still the pet)
 */
export async function createClassCompanion(crawler, { sourceKey, index, choices = {}, ruleBreak = false } = {}) {
  const doc = crawlerDoc(crawler);
  if (!doc) return null;
  const user = globalThis.game?.user;
  if (user?.isGM || user?.hasPermission?.('ACTOR_CREATE')) {
    return makeCompanion(doc, user, { sourceKey, index, choices, ruleBreak }, { bondRuleBreak: ruleBreak === true });
  }
  const reply = await requestRelay(RELAY_ACTION_CREATE_CLASS_COMPANION, {
    crawlerUuid: doc.uuid, sourceKey, index, choices: cleanChoices(choices), ruleBreak: ruleBreak === true
  });
  return resolveActorByUuid(reply.result?.uuid);
}

registerRelayAction(RELAY_ACTION_CREATE_CLASS_COMPANION, {
  authorize: (payload, requester) => {
    if (!requester?.id) return false;
    const crawler = resolveActorByUuid(payload?.crawlerUuid);
    return crawler?.type === 'crawler' && userOwnsActor(crawler, requester);
  },
  apply: async (payload, requester) => {
    const crawler = resolveActorByUuid(payload?.crawlerUuid);
    if (!crawler) return null;
    // Nothing but the ids and the few choices is read from the payload; the GM client asks no dialog (a Rule Break is stamped, never asked).
    const pet = await makeCompanion(crawler, requester, {
      sourceKey: String(payload.sourceKey ?? ''), index: Number(payload.index), choices: payload.choices, ruleBreak: payload.ruleBreak === true
    }, { bondRuleBreak: true });
    return pet ? { uuid: pet.uuid, id: pet.id, name: pet.name } : null;
  }
});

let opener = null;

/** The hooks layer sets the Create Pet modal's opener here, so this layer never imports `src/apps` (rail 1). */
export function setCompanionCreatorOpener(fn) {
  opener = typeof fn === 'function' ? fn : null;
}

/**
 * Open the Create Pet modal in companion mode for one entry of a crawler's race or class.
 * @param {{ crawler: Actor, sourceKey: string, index: number }} args
 * @returns {Promise<*>} what the opener returns; null when none is set
 */
export async function openCompanionCreator(args) {
  return opener ? opener(args) : null;
}
