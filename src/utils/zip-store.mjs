/**
 * A store-only zip writer: local file headers, a central directory and CRC-32, no compression and no dependency.
 * Names and contents are UTF-8 (the language-encoding flag is set). Pure: the same files and time give the same bytes.
 */

const LOCAL_HEADER_SIGNATURE = 0x04034b50;
const CENTRAL_HEADER_SIGNATURE = 0x02014b50;
const END_RECORD_SIGNATURE = 0x06054b50;
/** Fixed byte sizes of the three records, before their variable-length name. */
const ZIP_LOCAL_HEADER_BYTES = 30;
const ZIP_CENTRAL_HEADER_BYTES = 46;
const ZIP_END_RECORD_BYTES = 22;
/** The version needed to extract (2.0: the lowest that allows the UTF-8 flag and stored entries). */
const ZIP_VERSION = 20;
/** General purpose bit 11: the name and comment are UTF-8. */
const FLAG_UTF8 = 0x0800;
const METHOD_STORED = 0;
/** MS-DOS dates count from 1980 and times in two-second steps. */
const DOS_EPOCH_YEAR = 1980;
const DOS_MAX_YEAR = 2107;
const DOS_YEAR_SHIFT = 9;
const DOS_MONTH_SHIFT = 5;
const DOS_HOUR_SHIFT = 11;
const DOS_MINUTE_SHIFT = 5;
const DOS_SECOND_STEP = 2;
/** The default stamp: 1980-01-01 00:00:00 UTC, so two builds of the same files are byte-identical. */
const ZIP_DEFAULT_MODIFIED = new Date(Date.UTC(DOS_EPOCH_YEAR, 0, 1));
/** A zip32 count or size field holds 16 or 32 bits. */
const MAX_ENTRIES = 0xffff;
const MAX_BYTES = 0xffffffff;

const CRC_POLYNOMIAL = 0xedb88320;
const CRC_TABLE_SIZE = 256;
const BITS_PER_BYTE = 8;
const CRC_TABLE = Uint32Array.from({ length: CRC_TABLE_SIZE }, (_, n) => {
  let c = n;
  for (let k = 0; k < BITS_PER_BYTE; k += 1) c = c & 1 ? CRC_POLYNOMIAL ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

/** CRC-32 (the zip and zlib checksum) of bytes, as an unsigned integer. */
export function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> BITS_PER_BYTE);
  return (c ^ 0xffffffff) >>> 0;
}

/** `{ time, date }` as the 16-bit MS-DOS fields of a UTC moment, clamped to the range they can hold. */
function dosStamp(moment) {
  const year = Math.min(Math.max(moment.getUTCFullYear(), DOS_EPOCH_YEAR), DOS_MAX_YEAR);
  return {
    date: ((year - DOS_EPOCH_YEAR) << DOS_YEAR_SHIFT) | ((moment.getUTCMonth() + 1) << DOS_MONTH_SHIFT) | moment.getUTCDate(),
    time: (moment.getUTCHours() << DOS_HOUR_SHIFT) | (moment.getUTCMinutes() << DOS_MINUTE_SHIFT) | Math.floor(moment.getUTCSeconds() / DOS_SECOND_STEP)
  };
}

/**
 * Pack files into a store-only zip.
 * @param {Array<{ path: string, text: string }>} files path with forward slashes; text is written as UTF-8
 * @param {{ modified?: Date }} [options] the timestamp of every entry (default `ZIP_DEFAULT_MODIFIED`)
 * @returns {Uint8Array}
 */
export function zipStore(files, { modified = ZIP_DEFAULT_MODIFIED } = {}) {
  const encoder = new TextEncoder();
  const { time, date } = dosStamp(modified);
  if (files.length > MAX_ENTRIES) throw new Error('zipStore: too many files for a zip32 archive');
  const entries = files.map((f) => ({ name: encoder.encode(f.path), data: encoder.encode(f.text) }));
  const localBytes = entries.reduce((n, e) => n + ZIP_LOCAL_HEADER_BYTES + e.name.length + e.data.length, 0);
  const centralBytes = entries.reduce((n, e) => n + ZIP_CENTRAL_HEADER_BYTES + e.name.length, 0);
  const total = localBytes + centralBytes + ZIP_END_RECORD_BYTES;
  if (total > MAX_BYTES) throw new Error('zipStore: archive too large for zip32');

  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  let at = 0;
  const u16 = (v) => { view.setUint16(at, v, true); at += 2; };
  const u32 = (v) => { view.setUint32(at, v, true); at += 4; };
  const bytes = (b) => { out.set(b, at); at += b.length; };

  const offsets = [];
  for (const e of entries) {
    offsets.push(at);
    e.crc = crc32(e.data);
    u32(LOCAL_HEADER_SIGNATURE); u16(ZIP_VERSION); u16(FLAG_UTF8); u16(METHOD_STORED); u16(time); u16(date);
    u32(e.crc); u32(e.data.length); u32(e.data.length); u16(e.name.length); u16(0);
    bytes(e.name); bytes(e.data);
  }
  const centralStart = at;
  entries.forEach((e, i) => {
    u32(CENTRAL_HEADER_SIGNATURE); u16(ZIP_VERSION); u16(ZIP_VERSION); u16(FLAG_UTF8); u16(METHOD_STORED); u16(time); u16(date);
    u32(e.crc); u32(e.data.length); u32(e.data.length); u16(e.name.length); u16(0); u16(0); u16(0); u16(0); u32(0); u32(offsets[i]);
    bytes(e.name);
  });
  u32(END_RECORD_SIGNATURE); u16(0); u16(0); u16(entries.length); u16(entries.length); u32(centralBytes); u32(centralStart); u16(0);
  return out;
}
