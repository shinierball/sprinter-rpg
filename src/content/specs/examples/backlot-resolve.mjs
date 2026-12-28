/**
 * src/content/specs/examples/backlot-resolve.mjs
 * The `resolve(id)` an example scene or Adventure builds against (10.100c): the compiled payload of any example document by `_id`, compiled the
 * way its own pack compiles it (an actor through `exampleCrawlerBuildOptions`), so the Adventure's copy is the pack's document, same `_id`. Each
 * id is compiled once. `buildOptions` is the hook of the `examples-backlot` pack entry.
 */
import { buildPayload } from '../../../data/builders/item-payload.mjs';
import { exampleCrawlerBuildOptions } from './crawler-build.mjs';
import { EXAMPLE_SETS } from './index.mjs';

/** The kinds a scene or Adventure may name: a document of any of them is found by its spec's `_id`. */
const RESOLVABLE_KINDS = Object.freeze(['items', 'actors', 'mobs', 'guides', 'scenes']);

/**
 * @returns {(id: string) => object|null} the compiled example payload for an `_id`, or null
 */
export function createExampleResolver() {
  const specs = new Map(EXAMPLE_SETS.flatMap((set) => RESOLVABLE_KINDS.flatMap((kind) => set.kinds[kind] ?? [])).map((spec) => [spec._id, spec]));
  const compiled = new Map();
  const resolve = (id) => {
    if (compiled.has(id)) return compiled.get(id);
    const spec = specs.get(id);
    if (!spec) return null;
    const payload = buildPayload(spec.type, structuredClone(spec), { warnings: [], ...exampleCrawlerBuildOptions(spec), resolve });
    compiled.set(id, payload);
    return payload;
  };
  return resolve;
}

/** The one resolver the pack entry shares. */
const packResolver = createExampleResolver();

/** `buildOptions` of the `examples-backlot` pack entry. */
export const backlotBuildOptions = () => ({ resolve: packResolver });
