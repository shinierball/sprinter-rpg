/**
 * src/sourcery/maps/plan.mjs
 * What the import does with each book map (10.94 D2, D5, D7, D10): which pages to look at, what the world already holds,
 * the MapEntry of every recipe map and the lines the window shows. Pure; the Foundry side answers `presence` through an io.
 */
import { BOOKS } from '../canon.mjs';
import { placeholderName } from '../redacted.mjs';
import { hubTag } from '../../utils/hub/key.mjs';
import { mapLayout, uprightPx } from './layout.mjs';

/** The page search goes this many pages either side of the expected one. */
export const MAP_PAGE_SEARCH = 3;
/** A found picture is the recipe's when its fingerprint is within this many of 64 bits. */
export const MAP_DHASH_TOLERANCE = 10;
/** Stand-in name of a map whose hub has no name from the book. */
const MAP_PLACEHOLDER = 'Book map';
/** File extensions the import writes. */
const MAP_EXTENSIONS = ['.webp', '.jpg'];
const BYTES_PER_MB = 1024 * 1024;
const WORLD_STATES = ['made', 'kept', 'restored', 'failed'];

/**
 * The pages to try for a map, nearest the expected page first.
 * @param {{offset: number, pageHint: number}} map
 * @param {{hubPage?: number|null, shift?: number, numPages?: number}} where `hubPage` is the hub's resolved opening page
 *   (null when it did not resolve: `pageHint + shift` is used); `numPages` the file's page count
 * @returns {number[]}
 */
export function mapCandidatePages(map, { hubPage = null, shift = 0, numPages = Infinity } = {}) {
  const base = Number.isInteger(hubPage) ? hubPage + map.offset : map.pageHint + shift;
  const pages = [];
  for (let d = 0; d <= MAP_PAGE_SEARCH; d++) {
    for (const n of d === 0 ? [base] : [base + d, base - d]) if (n >= 1 && n <= numPages && !pages.includes(n)) pages.push(n);
  }
  return pages;
}

const basename = path => String(path).split('/').pop();

/** The map's own file in the maps folder, whatever its random suffix, or null. */
export function bookMapFile(id, files) {
  return [...files].sort().find(name => name.startsWith(`${id}-`) && MAP_EXTENSIONS.some(ext => name.endsWith(ext))) ?? null;
}

/** True when `src` is a picture the import made for this map. */
export function ownsSrc(src, id, dir) {
  return typeof src === 'string' && src.startsWith(`${dir}/${id}-`);
}

/**
 * @param {string} id the map id
 * @param {{scene: {src: string|null}|null, files: Set<string>, dir: string}} world what the io found
 * @returns {{need: boolean, file: string|null, restore: boolean}} `need`: extract this map; `restore`: the scene's own file is gone
 */
export function bookMapPresence(id, { scene, files, dir }) {
  const file = bookMapFile(id, files);
  const owns = scene !== null && ownsSrc(scene.src, id, dir);
  return { need: file === null && (scene === null || owns), file, restore: owns && !files.has(basename(scene.src)) };
}

/** The scene's name: the hub's own name from the owner's book, or a placeholder. */
export function bookMapName(map, hubResults) {
  return hubResults?.get(map.hub)?.parts?.get('name')?.name || placeholderName(MAP_PLACEHOLDER, map.id);
}

/**
 * One MapEntry per recipe map, in recipe order (D5).
 * @param {object} args
 * @param {Record<string, {maps: object[]}>} args.mapFiles `loadMapRecipes` results by book
 * @param {Record<string, {hubs: object[]}>} args.hubFiles `loadHubRecipes` results by book
 * @param {{books: object, files?: object[]}} args.recognition the plan's recognition (`books[id] = { own, fileIndex, shift }`, `files[i].pages`)
 * @param {Map<string, object>} args.hubResults `hydrateBookHubs` results by hub id
 * @param {(id: string) => {need: boolean, file: string|null, restore: boolean}} args.presence `bookMapPresence` bound to the io's answers
 * @param {boolean} args.canUpload
 * @returns {object[]}
 */
export function planBookMapJobs({ mapFiles = {}, hubFiles = {}, recognition, hubResults = new Map(), presence, canUpload = true }) {
  const entries = [];
  for (const [book, file] of Object.entries(mapFiles)) {
    const info = recognition?.books?.[book];
    for (const map of file.maps ?? []) {
      const hub = (hubFiles[book]?.hubs ?? []).find(h => h.id === map.hub);
      const entry = {
        id: map.id, book, hub: map.hub, tag: hubTag(hub?.kind, map.hub), name: bookMapName(map, hubResults),
        layout: layoutOf(map), walls: map.walls ?? [], state: 'no-book'
      };
      entries.push(entry);
      if (info?.own !== true) continue;
      const here = presence(map.id);
      if (!here.need) Object.assign(entry, { state: 'have', file: here.file, restore: false });
      else if (!canUpload) entry.state = 'no-permission';
      else {
        const result = hubResults.get(map.hub)?.resolution;
        const hubPage = result?.status === 'resolved' ? result.hit?.page : null;
        const numPages = recognition.files?.[info.fileIndex]?.pages;
        Object.assign(entry, {
          state: 'pending', fileIndex: info.fileIndex, restore: here.restore, recipe: { px: map.px, turn: map.turn, dhash: map.dhash },
          pages: mapCandidatePages(map, { hubPage, shift: info.shift ?? 0, numPages })
        });
      }
    }
  }
  return entries;
}

/** The layout every entry carries, from the recipe alone (D4). */
function layoutOf(map) {
  const [W, H] = uprightPx(map.px, map.turn);
  return mapLayout({ W, H }, map.grid);
}

/**
 * The hub's scene links for `bookHubSpecs`: a hub lists only maps that were found or already in the world.
 * @param {object[]} entries
 * @returns {(hubId: string) => {uuid: string}[]}
 */
export function sceneLinksOf(entries) {
  return hubId => entries.filter(e => e.hub === hubId && (e.state === 'found' || e.state === 'have')).map(e => ({ uuid: `Scene.${e.id}` }));
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * The window's Maps lines, one record per book that has maps (D7). Before the write: found, new and kept counts; after it
 * (any entry in a written state): made, kept and failed, with the megabytes uploaded.
 * @param {object[]} entries
 * @returns {{book: string, text: string, muted: string[]}[]}
 */
export function mapSummary(entries) {
  const written = entries.some(e => WORLD_STATES.includes(e.state));
  const lines = [];
  for (const { id: book, label } of BOOKS) {
    const own = entries.filter(e => e.book === book);
    if (!own.length) continue;
    const count = state => own.filter(e => e.state === state).length;
    if (count('no-book') === own.length) { lines.push({ book, text: `${label}: not provided.`, muted: [] }); continue; }
    const muted = [];
    if (count('no-permission')) {
      muted.push(`Maps need permission to upload files; ${plural(count('no-permission'), 'map', 'maps')} skipped, ${count('have')} already in the world.`);
      lines.push({ book, text: '', muted });
      continue;
    }
    if (written) {
      const uploaded = own.filter(e => (e.state === 'made' || e.state === 'restored') && e.bytes).reduce((sum, e) => sum + e.bytes, 0);
      const restored = count('restored') ? `, ${count('restored')} restored` : '';
      lines.push({ book, text: `${label}: ${plural(count('made'), 'scene', 'scenes')} made, ${count('kept')} kept${restored}, ${count('failed')} failed; ${(uploaded / BYTES_PER_MB).toFixed(1)} MB uploaded.`, muted });
      continue;
    }
    const found = count('found');
    const have = count('have');
    const withWalls = own.filter(e => (e.state === 'found' || e.state === 'have') && e.walls.length).length;
    const gone = [count('not-found') ? `${count('not-found')} not found on their pages` : '', count('mismatch') ? `${count('mismatch')} ${count('mismatch') === 1 ? 'is' : 'are'} different art from the edition the recipes expect` : '', count('error') ? `${count('error')} could not be read` : ''].filter(Boolean);
    if (gone.length) muted.push(`${gone.join(', ')}; those maps are skipped.`);
    lines.push({ book, text: `${label}: ${found + have} of ${own.length} maps found; ${plural(found, 'new scene', 'new scenes')}, ${have} already in the world${withWalls ? `; ${withWalls} with walls` : ''}.`, muted });
  }
  return lines;
}
