/**
 * src/data/builders/adventure-payload.mjs
 * `buildAdventurePayload(spec, { resolve })`: the Adventure document an example scene ships in (10.100c). Reached as
 * `buildPayload('adventure', spec, { resolve })`. Pure: no Foundry globals.
 *
 * Spec: `{ type: 'adventure', _id, name, img?, caption?, description?, actorFolder?: { _id, name }, scenes: [sceneSpec], journals: [journalId], flags? }`.
 * An `actorFolder` is an Actor folder the Adventure carries, and every actor it holds sits in it.
 * The Adventure carries the scenes, the journals, and exactly the actors the scenes' tokens name (`sceneActorIds`), each copied from the
 * payload `resolve(id)` returns, with its `_id` kept: the importer keeps ids, so tokens and Notes resolve in the world (D1.2).
 * An unknown reference throws.
 */
import { buildScenePayload, sceneActorIds, sceneJournalIds } from './scene-payload.mjs';

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * @param {object} spec
 * @param {{ resolve?: (id: string) => object|null }} [options]
 * @returns {{ _id: string, name: string, img: string, caption: string, description: string, scenes: object[], journal: object[], actors: object[], items: object[], tables: object[], folders: object[], flags: object }}
 */
export function buildAdventurePayload(spec, { resolve = () => null } = {}) {
  const input = isPlain(spec) ? spec : {};
  const need = (cond, message) => { if (!cond) throw new Error(`adventure "${input.name ?? input._id}": ${message}`); };
  need(/^[A-Za-z0-9]{16}$/.test(String(input._id)), '_id must be 16 letters or digits');
  const sceneSpecs = Array.isArray(input.scenes) ? input.scenes : [];
  need(sceneSpecs.length > 0, 'it needs at least one scene');
  const scenes = sceneSpecs.map((sceneSpec) => buildScenePayload(sceneSpec, { resolve }));
  const journalIds = [...new Set([...(Array.isArray(input.journals) ? input.journals : []), ...sceneSpecs.flatMap(sceneJournalIds)])];
  const folder = input.actorFolder;
  if (folder) need(/^[A-Za-z0-9]{16}$/.test(String(folder._id)) && String(folder.name ?? '').trim(), 'actorFolder needs a 16 character _id and a name');
  const fetch = (id, what) => { const doc = resolve(id); need(doc, `unknown ${what} "${id}"`); return structuredClone(doc); };
  return {
    _id: input._id,
    name: input.name,
    img: input.img ?? 'icons/svg/city.svg',
    caption: input.caption ?? '',
    description: input.description ?? '',
    scenes,
    journal: journalIds.map((id) => fetch(id, 'journal')),
    actors: [...new Set(sceneSpecs.flatMap(sceneActorIds))].map((id) => ({ ...fetch(id, 'actor'), ...(folder ? { folder: folder._id } : {}) })),
    items: [],
    tables: [],
    folders: folder ? [{ _id: folder._id, name: folder.name, type: 'Actor', folder: null, sorting: 'a', sort: 0, color: null, description: '', flags: {} }] : [],
    flags: isPlain(input.flags) ? structuredClone(input.flags) : {}
  };
}
