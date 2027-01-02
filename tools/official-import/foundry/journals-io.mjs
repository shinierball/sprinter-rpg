/**
 * tools/official-import/foundry/journals-io.mjs
 * PLAN 17.10 (design D11). The Foundry side of the official journals: what `world.sourcery-rulebook` holds, whether
 * a document of ours a link would point at is in the world, and the writes. The pack is made the way Sourcery makes its world packs
 * (`CompendiumCollection.createCompendium({ name: 'sourcery-rulebook', type: 'JournalEntry', packageType: 'world' })`, as
 * src/apps/sourcery-importer.mjs does) and listed in the Sourcery catalog like them.
 */
import { SYSTEM_ID } from '#system/src/constants.mjs';
import { worldPackName, RULEBOOK_PACK } from '#system/src/sourcery/canon.mjs';
import { readCatalog } from '#system/src/sourcery/commit.mjs';
import { SOURCERY_CATALOG_SETTING, readStoredCatalog } from '#system/src/content/sourcery-content-provider.mjs';
import { RULEBOOK_PACK_ID, journalFingerprint, journalRecord } from '../engine/journals.mjs';
import { withUnlockedPack } from './pack-lock.mjs';
import { JOURNAL_FLAG, importerFlag, importerFlagPath } from '../engine/flags.mjs';

// Not a hand edit: keeps the hand-edit stamp off the entry.
const options = () => ({ cogAuthorship: false });
const compendiumCollection = () => globalThis.foundry?.documents?.collections?.CompendiumCollection ?? globalThis.CompendiumCollection;

/** @returns {Promise<(id: string) => object|null>} the entries of the rulebook pack as plain data, by `_id` */
export async function loadJournalWorld() {
  const pack = globalThis.game.packs.get(RULEBOOK_PACK_ID);
  const docs = new Map();
  if (pack) for (const doc of await pack.getDocuments()) docs.set(doc.id, doc.toObject());
  return (id) => docs.get(id) ?? null;
}

/**
 * @param {Iterable<string>} uuids the uuids of ours a link may take (`Compendium.<pack>.<Document>.<id>` or `Scene.<id>`)
 * @returns {Promise<(uuid: string) => boolean>} whether each is in this world
 */
export async function loadExistence(uuids) {
  const { game } = globalThis;
  const packs = new Map();
  for (const uuid of uuids) {
    const m = /^Compendium\.(world\.[^.]+)\./.exec(uuid);
    if (m && !packs.has(m[1])) packs.set(m[1], game.packs.get(m[1]) ? (await game.packs.get(m[1]).getIndex()) : null);
  }
  return (uuid) => {
    const parts = uuid.split('.');
    if (parts[0] === 'Scene') return !!game.scenes.get(parts[1]);
    return !!packs.get(`${parts[1]}.${parts[2]}`)?.has(parts[4]);
  };
}

/** The io of `writeOfficialJournals`. GM only. */
export function officialJournalsIO() {
  return {
    async replaceEntry(data) {
      const { game } = globalThis;
      let pack = game.packs.get(RULEBOOK_PACK_ID);
      if (!pack) {
        pack = await compendiumCollection().createCompendium({ name: worldPackName(RULEBOOK_PACK.pack), label: `Sourcery ${RULEBOOK_PACK.label}`, type: RULEBOOK_PACK.documentName, packageType: 'world' });
      }
      await withUnlockedPack(pack, async () => {
        const index = await pack.getIndex();
        if (index.has(data._id)) await pack.documentClass.deleteDocuments([data._id], { pack: pack.collection });
        const [created] = (await pack.documentClass.createDocuments([data], { pack: pack.collection, keepId: true, keepEmbeddedIds: true })) ?? [];
        // Record the document as STORED: if Foundry normalised anything the fingerprint reads, that is the baseline an edit is measured from.
        const built = importerFlag(data, JOURNAL_FLAG)?.built;
        const storedHash = created?.toObject ? journalFingerprint(created.toObject()) : '';
        if (storedHash && built && storedHash !== importerFlag(data, JOURNAL_FLAG)?.hash) await created.update({ [importerFlagPath(JOURNAL_FLAG)]: journalRecord(storedHash, built) }, options());
      });
    },
    /** Re-record an untouched entry an earlier build wrote (`{ hash }` only) as `{ hash: <stored>, built }`. Pages are not written. */
    async adoptEntry(row) {
      const pack = globalThis.game.packs.get(RULEBOOK_PACK_ID);
      const doc = await pack.getDocument(row.id);
      await withUnlockedPack(pack, () => doc.update({ [importerFlagPath(JOURNAL_FLAG)]: journalRecord(row.storedHash, journalFingerprint(row.data)) }, options()));
    },
    /** List the pack in the Sourcery catalog (one `packs[]` entry of the existing shape), so the sidebar and the content registry treat it like the others. */
    async registerPack() {
      const { game } = globalThis;
      const pack = game.packs.get(RULEBOOK_PACK_ID);
      const catalog = readStoredCatalog();
      const entry = {
        pack: RULEBOOK_PACK.pack, packId: RULEBOOK_PACK_ID, category: RULEBOOK_PACK.category, kind: RULEBOOK_PACK.kind,
        label: `Sourcery ${RULEBOOK_PACK.label}`, documentName: RULEBOOK_PACK.documentName, count: pack?.index?.size ?? 0,
      };
      const packs = [...catalog.packs.filter((p) => p.packId !== RULEBOOK_PACK_ID), entry];
      await game.settings.set(SYSTEM_ID, SOURCERY_CATALOG_SETTING, readCatalog({ ...catalog, packs }));
    },
  };
}
