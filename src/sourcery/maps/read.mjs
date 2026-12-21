/**
 * src/sourcery/maps/read.mjs
 * Taking the map pictures out of the owner's PDF (10.94 D3): find each map on its page, check it is the recipe's art, draw it
 * upright onto a canvas and encode it. Never imports pdf.js (the caller hands over the loaded library) and holds the only
 * browser calls (`OffscreenCanvas`); the pure halves are in `image-ops.mjs`.
 */
import { openPdfJsDocument } from '../pdfjs-source.mjs';
import { imagePaints, pickMapImage, paintTurn, mapDrawMatrix, dhash64, hammingHex } from './image-ops.mjs';
import { BOOK_MAP_QUALITY } from './layout.mjs';
import { MAP_DHASH_TOLERANCE } from './plan.mjs';

const WEBP = 'image/webp';
const JPEG = 'image/jpeg';
/** pdf.js `ImageKind`: 2 is RGB_24 (3 bytes a pixel), 3 is RGBA_32 (4). */
const IMAGE_KIND_CHANNELS = Object.freeze({ 2: 3, 3: 4 });
/** An object id that pdf.js keeps shared across pages starts with this. */
const COMMON_OBJECT_PREFIX = 'g_';
/** A fingerprint that could not be taken differs from every recipe by every bit. */
const HASH_BITS = 64;

/** One pdf.js image object, waited for. */
const objectOf = (page, objId) => new Promise(resolve => {
  (objId.startsWith(COMMON_OBJECT_PREFIX) ? page.commonObjs : page.objs).get(objId, resolve);
});

/**
 * RGBA (or raw RGB) pixels of a pdf.js image object: an ImageBitmap (browser) is drawn onto an OffscreenCanvas; raw
 * `{ data, kind }` (Node) is read as is.
 * @returns {{data: ArrayLike<number>, width: number, height: number, channels: number}|null}
 */
export function objectPixels(obj) {
  if (obj?.bitmap) {
    const { width, height } = obj.bitmap;
    const ctx = new OffscreenCanvas(width, height).getContext('2d');
    ctx.drawImage(obj.bitmap, 0, 0);
    return { data: ctx.getImageData(0, 0, width, height).data, width, height, channels: 4 };
  }
  const channels = IMAGE_KIND_CHANNELS[obj?.kind];
  if (!channels || !obj.data || !obj.width || !obj.height) return null;
  return { data: obj.data, width: obj.width, height: obj.height, channels };
}

/**
 * Find and check one map in an open document. The found page is NOT cleaned up: the caller encodes, then calls
 * `found.pageProxy.cleanup()` (cleanup closes the bitmap).
 * @param {object} doc a pdf.js document
 * @param {object} OPS pdf.js's `OPS` table
 * @param {{px: number[], turn: number, dhash: string}} map
 * @param {number[]} pages candidates, best first
 * @returns {Promise<{page: number, pageProxy: object, paint: object, obj: object, distance: number}|{problem: 'not-found'|'mismatch', page?: number, distance?: number}>}
 */
export async function findBookMap(doc, OPS, map, pages) {
  let best = null;
  for (const n of pages) {
    const pageProxy = await doc.getPage(n);
    const paint = pickMapImage(imagePaints(await pageProxy.getOperatorList(), OPS), pageProxy.view, map.px);
    if (!paint) { pageProxy.cleanup(); continue; }
    const obj = await objectOf(pageProxy, paint.objId);
    const pixels = objectPixels(obj);
    const distance = pixels ? hammingHex(dhash64(pixels.data, pixels.width, pixels.height, pixels.channels), map.dhash) : HASH_BITS;
    if (paintTurn(paint) === map.turn && distance <= MAP_DHASH_TOLERANCE) return { page: n, pageProxy, paint, obj, distance };
    if (!best || distance < best.distance) best = { page: n, distance };
    pageProxy.cleanup();
  }
  return best ? { problem: 'mismatch', ...best } : { problem: 'not-found' };
}

/**
 * Draw the found image upright through `mapDrawMatrix` onto a canvas of the layout's size and encode it. Must run before
 * `found.pageProxy.cleanup()`.
 * @returns {Promise<Blob>} WebP, or JPEG when the browser cannot encode WebP
 */
export async function encodeBookMap(found, view, layout) {
  if (!found.obj?.bitmap) throw new Error('no-bitmap');
  const canvas = new OffscreenCanvas(layout.width, layout.height);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(...mapDrawMatrix(found.paint, view, layout));
  // The stored width and height, not the bitmap's: pdf.js may hand back a smaller bitmap for a very large image.
  ctx.drawImage(found.obj.bitmap, 0, 0, found.paint.w, found.paint.h);
  const blob = await canvas.convertToBlob({ type: WEBP, quality: BOOK_MAP_QUALITY });
  return blob.type === WEBP ? blob : canvas.convertToBlob({ type: JPEG, quality: BOOK_MAP_QUALITY });
}

/** Read one map of an open document into its entry. */
async function readOne(doc, OPS, entry) {
  const found = await findBookMap(doc, OPS, entry.recipe, entry.pages);
  if (found.problem) return { state: found.problem, ...(found.page ? { page: found.page } : {}), ...(found.distance === undefined ? {} : { distance: found.distance }) };
  try {
    const blob = await encodeBookMap(found, found.pageProxy.view, entry.layout);
    return { state: 'found', page: found.page, distance: found.distance, blob, bytes: blob.size, ext: blob.type === WEBP ? 'webp' : 'jpg' };
  } finally {
    found.pageProxy.cleanup();
  }
}

/**
 * Read every map job that needs extraction: reopen each file once, find, check, encode, clean up; report progress.
 * @param {object[]} jobs MapEntries; only `pending` ones are read. Each carries `recipe` (its recipe map: `px`, `turn`, `dhash`)
 * @param {{pdfjs: object, handles: object[], readBytes: (handle: any) => Promise<Uint8Array>, onProgress?: (done: number, total: number) => void, signal?: AbortSignal}} options
 *   `handles[fileIndex]` is the file the book was recognised in
 * @returns {Promise<object[]>} every entry, the read ones updated (copies; the input is not changed)
 */
export async function readBookMaps(jobs, { pdfjs, handles, readBytes, onProgress, signal }) {
  const out = jobs.map(job => ({ ...job }));
  const pending = out.filter(e => e.state === 'pending');
  const total = pending.length;
  let done = 0;
  const files = [...new Set(pending.map(e => e.fileIndex))];
  for (const fileIndex of files) {
    if (signal?.aborted) break;
    const mine = pending.filter(e => e.fileIndex === fileIndex).sort((a, b) => a.pages[0] - b.pages[0]);
    let doc = null;
    try {
      doc = await openPdfJsDocument(pdfjs, await readBytes(handles[fileIndex]));
      for (const entry of mine) {
        if (signal?.aborted) break;
        try {
          Object.assign(entry, await readOne(doc, pdfjs.OPS, entry));
        } catch (err) {
          Object.assign(entry, { state: 'error', reason: String(err?.message ?? err) });
        }
        onProgress?.(++done, total);
      }
    } catch (err) {
      for (const entry of mine.filter(e => e.state === 'pending')) { Object.assign(entry, { state: 'error', reason: String(err?.message ?? err) }); onProgress?.(++done, total); }
    } finally {
      await doc?.destroy();
    }
  }
  return out;
}
